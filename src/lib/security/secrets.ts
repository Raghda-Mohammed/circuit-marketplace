import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Server-side secret handling. APP_SECRET_KEY (≥32 characters, generated per installation, never shared between buyers)
 * derives the AES-256-GCM key used to seal TOTP secrets at rest. Losing the key only invalidates enrolled authenticators;
 * the local owner-recovery script can reset MFA so the owner re-enrolls.
 */
export class SecretKeyMissing extends Error {
  constructor() { super("APP_SECRET_KEY is not configured (minimum 32 characters)."); }
}
export function secretKeyConfigured() {
  return (process.env.APP_SECRET_KEY ?? "").length >= 32;
}
function key() {
  const raw = process.env.APP_SECRET_KEY ?? "";
  if (raw.length < 32) throw new SecretKeyMissing();
  return createHash("sha256").update(`circuit:seal:v1:${raw}`).digest();
}
export function seal(plain: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")}`;
}
export function unseal(sealed: string) {
  const match = /^v1\.([A-Za-z0-9_-]+)$/.exec(sealed);
  if (!match) throw new Error("Unrecognised sealed value");
  const raw = Buffer.from(match[1], "base64url");
  if (raw.length < 29) throw new Error("Sealed value is truncated");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const hmacHex = (secret: string, value: string) => createHmac("sha256", secret).update(value).digest("hex");
export function equalHex(a: string, b: string) {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
