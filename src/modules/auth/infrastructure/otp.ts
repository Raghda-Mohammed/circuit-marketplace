import { randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { verificationCodes } from "@/db/schema";
import { hmacHex, sha256, equalHex } from "@/lib/security/secrets";

/**
 * One-time passcodes for phone verification and password reset.
 *
 * No message is ever simulated. A provider must be configured explicitly:
 *  - OTP_PROVIDER=webhook        → Circuit generates the code and POSTs it, HMAC-signed, to OTP_WEBHOOK_URL. The buyer's own
 *                                   SMS/WhatsApp gateway (or middleware) receives the request and delivers the message.
 *  - OTP_PROVIDER=twilio-verify  → Twilio Verify generates, delivers and checks the code (TWILIO_* credentials).
 * Without a configured provider every OTP feature is disabled and the UI says so.
 */
export type OtpPurpose = "phone_verify" | "password_reset";
export const CODE_TTL_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;

export class OtpUnavailable extends Error {}
export class OtpDeliveryFailed extends Error {}

type Provider = {
  id: "webhook" | "twilio-verify";
  /** True when Circuit generates the code and stores only its hash. */
  localCodes: boolean;
  deliver(to: string, purpose: OtpPurpose, code: string | null): Promise<void>;
  check?(to: string, code: string): Promise<boolean>;
};

function localOrHttps(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  } catch { return false; }
}
const timeout = () => AbortSignal.timeout(8000);

function webhookProvider(): Provider | string {
  const url = process.env.OTP_WEBHOOK_URL ?? "", secret = process.env.OTP_WEBHOOK_SECRET ?? "";
  if (!url || !localOrHttps(url)) return "OTP_WEBHOOK_URL must be an https:// URL (http is accepted only for localhost).";
  if (secret.length < 32) return "OTP_WEBHOOK_SECRET must contain at least 32 characters.";
  return {
    id: "webhook", localCodes: true,
    async deliver(to, purpose, code) {
      const body = JSON.stringify({ to, code, purpose, expiresInSeconds: CODE_TTL_MINUTES * 60, sentAt: new Date().toISOString() });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const response = await fetch(url, { method: "POST", signal: timeout(), redirect: "error", headers: {
        "content-type": "application/json", "x-circuit-timestamp": timestamp, "x-circuit-signature": `sha256=${hmacHex(secret, `${timestamp}.${body}`)}`,
      }, body });
      if (!response.ok) throw new OtpDeliveryFailed(`webhook responded ${response.status}`);
    },
  };
}
function twilioProvider(): Provider | string {
  const sid = process.env.TWILIO_ACCOUNT_SID ?? "", token = process.env.TWILIO_AUTH_TOKEN ?? "", service = process.env.TWILIO_VERIFY_SERVICE_SID ?? "";
  const base = (process.env.TWILIO_VERIFY_API_BASE || "https://verify.twilio.com").replace(/\/$/, "");
  if (!/^AC[0-9a-fA-F]{32}$/.test(sid) || token.length < 16 || !/^VA[0-9a-fA-F]{32}$/.test(service)) return "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID are required.";
  if (!localOrHttps(base)) return "TWILIO_VERIFY_API_BASE must use https.";
  const auth = `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;
  const call = (path: string, form: Record<string, string>) => fetch(`${base}/v2/Services/${service}/${path}`, {
    method: "POST", signal: timeout(), redirect: "error", headers: { authorization: auth, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString(),
  });
  return {
    id: "twilio-verify", localCodes: false,
    async deliver(to) {
      const response = await call("Verifications", { To: to, Channel: "sms" });
      if (!response.ok) throw new OtpDeliveryFailed(`twilio verify responded ${response.status}`);
    },
    async check(to, code) {
      const response = await call("VerificationCheck", { To: to, Code: code });
      if (response.status === 404) return false;
      if (!response.ok) throw new OtpDeliveryFailed(`twilio verify check responded ${response.status}`);
      return ((await response.json()) as { status?: string }).status === "approved";
    },
  };
}
export function otpProvider(): { ok: true; provider: Provider } | { ok: false; reason: string } {
  const choice = (process.env.OTP_PROVIDER ?? "").trim();
  if (!choice) return { ok: false, reason: "No OTP provider is configured (OTP_PROVIDER is empty)." };
  const result = choice === "webhook" ? webhookProvider() : choice === "twilio-verify" ? twilioProvider() : `Unknown OTP_PROVIDER "${choice}".`;
  return typeof result === "string" ? { ok: false, reason: result } : { ok: true, provider: result };
}
export const otpAvailable = () => otpProvider().ok;
const codeHash = (id: string, phone: string, code: string) => sha256(`otp:v1:${id}:${phone}:${code}`);

/** Creates a fresh code (invalidating earlier ones for the same phone and purpose) and hands it to the provider. */
export async function issueCode(phone: string, purpose: OtpPurpose, userId: string | null) {
  const status = otpProvider();
  if (!status.ok) throw new OtpUnavailable(status.reason);
  const provider = status.provider;
  const code = provider.localCodes ? String(randomInt(0, 1_000_000)).padStart(6, "0") : null;
  const row = await db.transaction(async tx => {
    await tx.update(verificationCodes).set({ consumedAt: new Date() }).where(and(eq(verificationCodes.phone, phone), eq(verificationCodes.purpose, purpose), isNull(verificationCodes.consumedAt)));
    const [created] = await tx.insert(verificationCodes).values({ phone, purpose, userId, provider: provider.id, expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60_000) }).returning({ id: verificationCodes.id });
    if (code) await tx.update(verificationCodes).set({ codeHash: codeHash(created.id, phone, code) }).where(eq(verificationCodes.id, created.id));
    return created;
  });
  try { await provider.deliver(phone, purpose, code); }
  catch (error) {
    await db.update(verificationCodes).set({ consumedAt: new Date() }).where(eq(verificationCodes.id, row.id));
    console.error("OTP delivery failed", { provider: provider.id, reason: error instanceof Error ? error.message : "unknown" });
    throw new OtpDeliveryFailed("delivery failed");
  }
}

/** Checks a submitted code against the newest live code; returns the code record on success. Each record allows MAX_CODE_ATTEMPTS tries. */
export async function checkCode(phone: string, purpose: OtpPurpose, code: string) {
  const status = otpProvider();
  if (!status.ok) throw new OtpUnavailable(status.reason);
  if (!/^\d{4,10}$/.test(code)) return null;
  const [row] = await db.select().from(verificationCodes).where(and(eq(verificationCodes.phone, phone), eq(verificationCodes.purpose, purpose), isNull(verificationCodes.consumedAt), gt(verificationCodes.expiresAt, new Date()))).orderBy(desc(verificationCodes.createdAt)).limit(1);
  if (!row) return null;
  const [counted] = await db.update(verificationCodes).set({ attempts: row.attempts + 1, consumedAt: row.attempts + 1 >= MAX_CODE_ATTEMPTS ? new Date() : null })
    .where(and(eq(verificationCodes.id, row.id), eq(verificationCodes.attempts, row.attempts), isNull(verificationCodes.consumedAt))).returning({ id: verificationCodes.id });
  if (!counted) return null;
  let ok = false;
  if (row.provider === "webhook") ok = !!row.codeHash && equalHex(row.codeHash, codeHash(row.id, phone, code));
  else if (row.provider === "twilio-verify" && status.provider.check) ok = await status.provider.check(phone, code);
  if (!ok) return null;
  const [consumed] = await db.update(verificationCodes).set({ consumedAt: new Date() }).where(and(eq(verificationCodes.id, row.id), eq(verificationCodes.attempts, row.attempts + 1))).returning({ id: verificationCodes.id, userId: verificationCodes.userId });
  return consumed ?? null;
}
