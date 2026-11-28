import { cache } from "react";
import { cookies, headers } from "next/headers";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { knownDevices, rateLimits, sessions, users } from "@/db/schema";

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/**
 * Session policy. Administrators get short absolute and idle lifetimes and must pass TOTP before their session is usable.
 * Every session can be listed and revoked by its owner; password changes, resets and account disablement revoke all sessions.
 */
export const SESSION_POLICY = {
  admin: { absolute: 12 * HOUR, idle: 2 * HOUR },
  member: { absolute: 14 * DAY, idle: 7 * DAY },
} as const;
const TOUCH_EVERY = 5 * MINUTE;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const policyFor = (role: string) => role === "admin" ? SESSION_POLICY.admin : SESSION_POLICY.member;
export { hashPassword, matchesPassword, normalizePhone } from "@/lib/security/passwords";
export const secureEqual = (a: string, b: string) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));

async function secureTransport() {
  const host = (await headers()).get("host") ?? "";
  return process.env.NODE_ENV === "production" && !(process.env.ALLOW_INSECURE_LOCAL_HTTP === "1" && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host));
}
/** `__Host-` cookies are bound to the exact origin (Secure, Path=/, no Domain) and cannot be set by sibling subdomains. */
async function cookieName(base: "market_session" | "market_device") {
  return (await secureTransport()) ? `__Host-${base}` : base;
}
async function readToken(base: "market_session" | "market_device") {
  const jar = await cookies();
  const token = jar.get(`__Host-${base}`)?.value ?? jar.get(base)?.value;
  return token && /^[\da-f]{64}$/.test(token) ? token : null;
}

export const getSession = cache(async () => {
  const token = await readToken("market_session");
  if (!token) return null;
  const key = digest(token);
  const [row] = await db.select({ digest: sessions.digest, userId: users.id, name: users.name, phone: users.phone, whatsapp: users.whatsapp, role: users.role, enabled: users.enabled,
    mfaVerified: sessions.mfaVerified, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt, expiresAt: sessions.expiresAt })
    .from(sessions).innerJoin(users, eq(sessions.userId, users.id)).where(eq(sessions.digest, key)).limit(1);
  if (!row) return null;
  const now = Date.now(), policy = policyFor(row.role);
  const expired = !row.enabled || +row.expiresAt <= now || now - +row.createdAt > policy.absolute || now - +row.lastSeenAt > policy.idle;
  if (expired) { await db.delete(sessions).where(eq(sessions.digest, key)); return null; }
  if (now - +row.lastSeenAt > TOUCH_EVERY) await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.digest, key));
  return row;
});
/** The signed-in principal. Administrator sessions that have not completed MFA are NOT actors: they can only reach the MFA screen. */
export const getActor = cache(async () => {
  const session = await getSession();
  if (!session || (session.role === "admin" && !session.mfaVerified)) return null;
  return { id: session.userId, name: session.name, phone: session.phone, whatsapp: session.whatsapp, role: session.role };
});
export type Actor = NonNullable<Awaited<ReturnType<typeof getActor>>>;
/** An administrator who passed the password step but still owes a TOTP or recovery code (or must enroll). */
export const getMfaChallenge = cache(async () => {
  const session = await getSession();
  return session && session.role === "admin" && !session.mfaVerified ? { userId: session.userId, name: session.name, phone: session.phone } : null;
});

export async function endSession() {
  const jar = await cookies();
  const token = await readToken("market_session");
  if (token) await db.delete(sessions).where(eq(sessions.digest, digest(token)));
  jar.delete("market_session");
  jar.delete("__Host-market_session");
}
export async function startSession(userId: string, options: { mfaVerified?: boolean } = {}) {
  await endSession();
  const [user] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + policyFor(user?.role ?? "customer").absolute);
  const h = await headers();
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  await db.insert(sessions).values({ digest: digest(token), userId, expiresAt: expires, mfaVerified: options.mfaVerified === true,
    userAgent: (h.get("user-agent") ?? "").slice(0, 200), ip: (await requestIdentifier()).slice(0, 80) });
  (await cookies()).set(await cookieName("market_session"), token, { httpOnly: true, secure: await secureTransport(), sameSite: "lax", path: "/", expires });
}
export async function revokeSessions(userId: string, keepDigest?: string) {
  const removed = await db.delete(sessions).where(and(eq(sessions.userId, userId), keepDigest ? ne(sessions.digest, keepDigest) : undefined)).returning({ digest: sessions.digest });
  return removed.length;
}
export async function listSessions(userId: string) {
  return db.select({ digest: sessions.digest, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt, userAgent: sessions.userAgent, ip: sessions.ip, mfaVerified: sessions.mfaVerified })
    .from(sessions).where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date()))).orderBy(sql`${sessions.lastSeenAt} desc`);
}

/** A device that has signed in successfully before keeps its own failure budget, so attackers cannot lock its owner out. */
export async function isKnownDevice(userId: string) {
  const token = await readToken("market_device");
  if (!token) return false;
  const [row] = await db.select({ userId: knownDevices.userId }).from(knownDevices).where(and(eq(knownDevices.digest, digest(token)), eq(knownDevices.userId, userId))).limit(1);
  return !!row;
}
export async function deviceKey() {
  const token = await readToken("market_device");
  return token ? digest(token) : null;
}
export async function rememberDevice(userId: string) {
  const existing = await readToken("market_device");
  const token = existing ?? randomBytes(32).toString("hex");
  await db.insert(knownDevices).values({ digest: digest(token), userId }).onConflictDoUpdate({ target: knownDevices.digest, set: { userId, lastUsedAt: new Date() } });
  if (!existing) (await cookies()).set(await cookieName("market_device"), token, { httpOnly: true, secure: await secureTransport(), sameSite: "lax", path: "/", expires: new Date(Date.now() + 180 * DAY) });
}

export async function requestIdentifier() {
  const trusted = process.env.TRUST_PROXY_IP_HEADER;
  if (!trusted || !/^[a-zA-Z0-9-]+$/.test(trusted)) return "unattributed";
  return (await headers()).get(trusted)?.split(",")[0]?.trim().slice(0, 80) || "unattributed";
}
/** Counts one hit and reports whether the caller is still within `max` hits for the window. */
export async function rate(scope: string, identifier: string, max: number, minutes: number) {
  const key = digest(`${scope}:${identifier}`);
  const until = new Date(Date.now() + minutes * 60_000);
  const [row] = await db.insert(rateLimits).values({ key, resetsAt: until }).onConflictDoUpdate({ target: rateLimits.key, set: {
    hits: sql`case when ${rateLimits.resetsAt} <= now() then 1 else least(${rateLimits.hits} + 1, 1000000) end`,
    resetsAt: sql`case when ${rateLimits.resetsAt} <= now() then excluded.resets_at else ${rateLimits.resetsAt} end`,
  } }).returning({ hits: rateLimits.hits });
  return (row?.hits ?? max + 1) <= max;
}
/** Read-only check: true when `max` hits have already been recorded in the live window (used for failure-only counters). */
export async function overLimit(scope: string, identifier: string, max: number) {
  const [row] = await db.select({ hits: rateLimits.hits }).from(rateLimits).where(and(eq(rateLimits.key, digest(`${scope}:${identifier}`)), gt(rateLimits.resetsAt, new Date()))).limit(1);
  return (row?.hits ?? 0) >= max;
}
export async function clearRate(scope: string, identifier: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, digest(`${scope}:${identifier}`)));
}
