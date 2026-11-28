import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { db, pool } from "../src/db";
import { businesses, settings, users, verificationCodes } from "../src/db/schema";
import { base32Decode, base32Encode, hashRecovery, hotp, newRecoveryCodes, normalizeRecovery, stepAt, verifyTotp } from "../src/modules/auth/infrastructure/totp";
import { SecretKeyMissing, seal, unseal } from "../src/lib/security/secrets";
import { checkCode, issueCode, MAX_CODE_ATTEMPTS, OtpDeliveryFailed, OtpUnavailable, otpProvider } from "../src/modules/auth/infrastructure/otp";
import { Fields, FormProblem } from "../src/lib/forms/fields";
import { storeImage } from "../src/lib/storage/uploads";
import { clearRate, overLimit, rate } from "../src/modules/auth/infrastructure/session";
import { initialStoreStatus } from "../src/modules/stores/application/store-lifecycle";

/**
 * Security unit tests. Run against a DISPOSABLE migrated database:
 *   DATABASE_URL=postgres://…/scratch npx tsx scripts/unit-security.ts
 * Covers TOTP (RFC 6238 vectors, replay), secret sealing, recovery codes, OTP providers (signed webhook and Twilio Verify,
 * both against local stub servers — no real SMS is sent), upload validation, storage quotas and rate limiters.
 */















let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; console.log(`✓ ${name}`); }
  catch (error) { console.error(`✗ ${name}`); throw error; }
}
const body = (req: IncomingMessage) => new Promise<string>(resolve => { let s = ""; req.on("data", c => s += c); req.on("end", () => resolve(s)); });
function listen(handler: (req: IncomingMessage, raw: string) => [number, string]) {
  const seen: { headers: IncomingMessage["headers"]; url: string; raw: string }[] = [];
  const server: Server = createServer(async (req, res) => {
    const raw = await body(req);
    seen.push({ headers: req.headers, url: req.url ?? "", raw });
    const [status, out] = handler(req, raw);
    res.writeHead(status, { "content-type": "application/json" }); res.end(out);
  });
  return new Promise<{ url: string; seen: typeof seen; close: () => void }>(resolve => server.listen(0, "127.0.0.1", () => {
    const address = server.address() as { port: number };
    resolve({ url: `http://127.0.0.1:${address.port}`, seen, close: () => server.close() });
  }));
}
const fileOf = (data: Buffer, name: string, type = "image/jpeg") => new File([new Uint8Array(data)], name, { type });
const fields = (entries: [string, File | string][]) => { const form = new FormData(); for (const [k, v] of entries) form.append(k, v); return new Fields(form); };

async function main() {
  process.env.APP_SECRET_KEY = "unit-test-key-0123456789abcdefghijklmnop";
  await test("base32 round-trips arbitrary bytes", () => {
    for (const size of [0, 1, 5, 10, 20, 33]) { const data = Buffer.from(Array.from({ length: size }, (_, i) => (i * 37) & 255)); assert.deepEqual(base32Decode(base32Encode(data)), data); }
  });
  await test("TOTP matches RFC 6238 SHA-1 test vectors", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    for (const [t, code] of [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2000000000, "69279037"]] as const) assert.equal(hotp(secret, Math.floor(t / 30), 8), code);
  });
  await test("TOTP accepts ±1 step, rejects replays and malformed codes", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890")), now = 1_700_000_000_000, step = stepAt(now);
    assert.equal(verifyTotp(secret, hotp(secret, step), null, now), step);
    assert.equal(verifyTotp(secret, hotp(secret, step - 1), null, now), step - 1);
    assert.equal(verifyTotp(secret, hotp(secret, step + 1), null, now), step + 1);
    assert.equal(verifyTotp(secret, hotp(secret, step + 2), null, now), null);
    assert.equal(verifyTotp(secret, hotp(secret, step), step, now), null, "same step must not be accepted twice");
    assert.equal(verifyTotp(secret, hotp(secret, step - 1), step - 1, now), null);
    assert.equal(verifyTotp(secret, "12345", null, now), null);
    assert.equal(verifyTotp(secret, "abcdef", null, now), null);
  });
  await test("recovery codes are unique, unambiguous and hashed per user", () => {
    const codes = newRecoveryCodes(8);
    assert.equal(new Set(codes).size, 8);
    for (const code of codes) assert.match(code, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    assert.equal(hashRecovery("u1", codes[0]), hashRecovery("u1", normalizeRecovery(codes[0]).toLowerCase()));
    assert.notEqual(hashRecovery("u1", codes[0]), hashRecovery("u2", codes[0]));
  });
  await test("sealed secrets round-trip and detect tampering or a wrong key", () => {
    const sealed = seal("JBSWY3DPEHPK3PXP");
    assert.match(sealed, /^v1\./); assert.ok(!sealed.includes("JBSWY3DP"));
    assert.equal(unseal(sealed), "JBSWY3DPEHPK3PXP");
    const raw = Buffer.from(sealed.slice(3), "base64url"); raw[raw.length - 1] ^= 1;
    assert.throws(() => unseal(`v1.${raw.toString("base64url")}`));
    const original = process.env.APP_SECRET_KEY;
    process.env.APP_SECRET_KEY = "a-completely-different-key-0123456789abcdef"; assert.throws(() => unseal(sealed));
    process.env.APP_SECRET_KEY = "short"; assert.throws(() => seal("x"), SecretKeyMissing);
    process.env.APP_SECRET_KEY = original;
  });
  await test("OTP is unavailable unless a provider is configured correctly", async () => {
    process.env.OTP_PROVIDER = ""; assert.equal(otpProvider().ok, false);
    await assert.rejects(issueCode("+12025550000", "phone_verify", null), OtpUnavailable);
    process.env.OTP_PROVIDER = "webhook"; process.env.OTP_WEBHOOK_URL = "http://example.com/otp"; process.env.OTP_WEBHOOK_SECRET = "x".repeat(40);
    assert.equal(otpProvider().ok, false, "plain http to a remote host must be refused");
    process.env.OTP_WEBHOOK_URL = "https://gateway.example.com/otp"; process.env.OTP_WEBHOOK_SECRET = "short";
    assert.equal(otpProvider().ok, false, "short signing secrets must be refused");
    process.env.OTP_PROVIDER = "sms-magic"; assert.equal(otpProvider().ok, false);
  });
  const secret = "webhook-signing-secret-0123456789abcdefgh";
  const hook = await listen(() => [200, "{}"]);
  await test("webhook provider delivers a signed payload and verifies the code once", async () => {
    Object.assign(process.env, { OTP_PROVIDER: "webhook", OTP_WEBHOOK_URL: `${hook.url}/otp`, OTP_WEBHOOK_SECRET: secret });
    await issueCode("+12025550001", "phone_verify", null);
    const call = hook.seen.at(-1)!, payload = JSON.parse(call.raw);
    assert.equal(payload.to, "+12025550001"); assert.equal(payload.purpose, "phone_verify"); assert.match(payload.code, /^\d{6}$/);
    const expected = `sha256=${createHmac("sha256", secret).update(`${call.headers["x-circuit-timestamp"]}.${call.raw}`).digest("hex")}`;
    assert.equal(call.headers["x-circuit-signature"], expected);
    assert.ok(Math.abs(Number(call.headers["x-circuit-timestamp"]) - Date.now() / 1000) < 60);
    const [row] = await db.select().from(verificationCodes).where(eq(verificationCodes.phone, "+12025550001"));
    assert.ok(row.codeHash && !row.codeHash.includes(payload.code), "only a hash of the code is stored");
    const wrong = payload.code === "000000" ? "111111" : "000000";
    assert.equal(await checkCode("+12025550001", "phone_verify", wrong), null);
    assert.ok(await checkCode("+12025550001", "phone_verify", payload.code));
    assert.equal(await checkCode("+12025550001", "phone_verify", payload.code), null, "a code works only once");
  });
  await test("a new code invalidates the previous one and repeated failures burn the code", async () => {
    await issueCode("+12025550002", "password_reset", null); const first = JSON.parse(hook.seen.at(-1)!.raw).code;
    await issueCode("+12025550002", "password_reset", null); const second = JSON.parse(hook.seen.at(-1)!.raw).code;
    if (first !== second) assert.equal(await checkCode("+12025550002", "password_reset", first), null);
    const wrong = second === "000000" ? "111111" : "000000";
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) assert.equal(await checkCode("+12025550002", "password_reset", wrong), null);
    assert.equal(await checkCode("+12025550002", "password_reset", second), null, "after the attempt limit even the right code fails");
  });
  await test("delivery failures are reported and leave no usable code", async () => {
    const failing = await listen(() => [503, "{}"]);
    process.env.OTP_WEBHOOK_URL = `${failing.url}/otp`;
    const quiet = console.error; console.error = () => {};
    await assert.rejects(issueCode("+12025550003", "phone_verify", null), OtpDeliveryFailed);
    console.error = quiet; failing.close();
    const [row] = await db.select().from(verificationCodes).where(eq(verificationCodes.phone, "+12025550003"));
    assert.ok(row.consumedAt, "failed deliveries are consumed immediately");
  });
  hook.close();
  await test("Twilio Verify provider sends and checks through the documented REST calls", async () => {
    const sid = `AC${"a".repeat(32)}`, token = "twilio-auth-token-123456", service = `VA${"b".repeat(32)}`;
    const stub = await listen((req, raw) => {
      const form = new URLSearchParams(raw);
      if (req.url === `/v2/Services/${service}/Verifications`) return [201, JSON.stringify({ status: "pending", to: form.get("To") })];
      if (req.url === `/v2/Services/${service}/VerificationCheck`) return [200, JSON.stringify({ status: form.get("Code") === "424242" ? "approved" : "pending" })];
      return [404, "{}"];
    });
    Object.assign(process.env, { OTP_PROVIDER: "twilio-verify", TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_VERIFY_SERVICE_SID: service, TWILIO_VERIFY_API_BASE: stub.url });
    await issueCode("+12025550004", "phone_verify", null);
    const send = stub.seen[0];
    assert.equal(send.headers.authorization, `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`);
    assert.equal(new URLSearchParams(send.raw).get("To"), "+12025550004"); assert.equal(new URLSearchParams(send.raw).get("Channel"), "sms");
    assert.equal(await checkCode("+12025550004", "phone_verify", "111111"), null);
    assert.ok(await checkCode("+12025550004", "phone_verify", "424242"));
    stub.close();
    process.env.OTP_PROVIDER = "";
  });
  const photo = readFileSync(new URL("../public/images/headphones.webp", import.meta.url));
  await test("uploads: valid photos pass; oversize, spoofed and excess files are refused", async () => {
    const ok = await fields([["photos", fileOf(photo, "a.webp", "image/webp")]]).pictures("photos");
    assert.equal(ok.length, 1); assert.equal(ok[0].subarray(8, 12).toString("ascii"), "WEBP");
    await assert.rejects(fields([["photos", fileOf(Buffer.alloc(4 * 1024 * 1024 + 1, 1), "big.jpg")]]).pictures("photos"), FormProblem);
    await assert.rejects(fields([["photos", fileOf(Buffer.from("<?php echo 'not an image'; ?>".repeat(10)), "shell.jpg")]]).pictures("photos"), FormProblem);
    const svgAsPng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("<svg onload=alert(1)>")]);
    await assert.rejects(fields([["photos", fileOf(svgAsPng, "x.png", "image/png")]]).pictures("photos"), FormProblem);
    await assert.rejects(fields(Array.from({ length: 5 }, (_, i) => ["photos", fileOf(photo, `${i}.webp`, "image/webp")] as [string, File])).pictures("photos"), FormProblem);
  });
  await test("storefront photo quota is enforced on referenced media", async () => {
    await db.insert(settings).values({ id: 1, storeMediaQuotaMb: 1 }).onConflictDoUpdate({ target: settings.id, set: { storeMediaQuotaMb: 1 } });
    const [owner] = await db.insert(users).values({ name: "Quota Owner", phone: "+12025550005", passwordHash: "disabled:x", role: "seller" }).returning({ id: users.id });
    const [store] = await db.insert(businesses).values({ ownerId: owner.id, name: "Quota Store", slug: `quota-${Date.now()}` }).returning({ id: businesses.id });
    const small = (await fields([["photos", fileOf(photo, "a.webp", "image/webp")]]).pictures("photos"))[0];
    const logo = await storeImage(db, small, store.id);
    await db.update(businesses).set({ logoId: logo }).where(eq(businesses.id, store.id));
    const side = 1500, raw = Buffer.alloc(side * side * 3); for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0;
    const noisy = await sharp(raw, { raw: { width: side, height: side, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
    const big = (await fields([["photos", fileOf(noisy, "noise.jpg")]]).pictures("photos"))[0];
    assert.ok(big.byteLength > 1024 * 1024, "the test image must exceed the 1 MB quota");
    await assert.rejects(storeImage(db, big, store.id), (error: unknown) => error instanceof FormProblem && /photo storage quota/.test(error.message));
    assert.ok(await storeImage(db, big), "uploads without a storefront (marketplace logo) are not counted against store quotas");
  });
  await test("rate limiter counts hits, reports failures-only budgets, and clears", async () => {
    const id = `unit-${Date.now()}`;
    assert.equal(await overLimit("unit-scope", id, 2), false);
    assert.equal(await rate("unit-scope", id, 2, 5), true);
    assert.equal(await rate("unit-scope", id, 2, 5), true);
    assert.equal(await overLimit("unit-scope", id, 2), true);
    assert.equal(await rate("unit-scope", id, 2, 5), false);
    await clearRate("unit-scope", id);
    assert.equal(await overLimit("unit-scope", id, 2), false);
  });
  await test("new storefront status follows the approval and verification settings", () => {
    assert.equal(initialStoreStatus({ storeApproval: true, phoneVerification: "off" }), "pending");
    assert.equal(initialStoreStatus({ storeApproval: false, phoneVerification: "required" }), "pending");
    assert.equal(initialStoreStatus({ storeApproval: false, phoneVerification: "off" }), "active");
  });
  console.log(`unit-security: ${passed} passed`);
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
