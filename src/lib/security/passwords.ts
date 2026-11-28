import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key)));
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `s1:${salt}:${(await derive(password, salt)).toString("hex")}`;
}
export async function matchesPassword(password: string, stored?: string) {
  const parts = stored?.match(/^s1:([\da-f]{32}):([\da-f]{128})$/);
  const key = await derive(password, parts?.[1] ?? "00000000000000000000000000000000");
  return timingSafeEqual(key, Buffer.from(parts?.[2] ?? "0".repeat(128), "hex")) && !!parts;
}
export function normalizePhone(value: string) {
  const phone = value.trim().replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 1776)).replace(/[\s().-]/g, "").replace(/^00/, "+");
  return /^\+[1-9][0-9]{7,14}$/.test(phone) ? phone : "";
}
