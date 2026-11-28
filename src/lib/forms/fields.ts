import { z } from "zod";
import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { audit, businesses, media, notifications, plans, settings, subscriptions, users } from "@/db/schema";
import { getActor, normalizePhone, rate, requestIdentifier } from "@/modules/auth/infrastructure/session";
import { cleanSlug, currencyDigits, tr, type Locale } from "@/lib/market";
import { randomBytes } from "node:crypto";

export type FormState = { ok: boolean; message: string } | null;
export class FormProblem extends Error {}
/** Upload limits shared by the server validator and the client pre-check. */
export const UPLOAD_LIMITS = {
  fileBytes: 4 * 1024 * 1024,
  requestBytes: 16 * 1024 * 1024,
  storedBytes: 3 * 1024 * 1024,
  dailyUploadsPerStore: 200,
} as const;
export class Fields {
  lang: Locale;
  constructor(public data: FormData) {
    this.lang = data.get("_locale") === "ar" ? "ar" : "en";
  }
  t(en: string, ar: string) {
    return tr(this.lang, en, ar);
  }
  need(check: unknown, en: string, ar: string): asserts check {
    if (!check) throw new FormProblem(this.t(en, ar));
  }
  raw(key: string) {
    const value = this.data.get(key);
    return typeof value === "string" ? value.trim() : "";
  }
  text(key: string, min = 0, max = 160, title?: string) {
    const s = this.raw(key);
    this.need(
      s.length >= min && s.length <= max,
      title
        ? `${title} must contain ${min}–${max} characters.`
        : `A field must contain ${min}–${max} characters.`,
      `يجب أن يتراوح طول الحقل بين ${min} و${max} حرفاً.`,
    );
    return s;
  }
  password(key = "password", min = 10) {
    const value = this.data.get(key);
    this.need(
      typeof value === "string" && value.length >= min && value.length <= 128,
      `Enter a password between ${min} and 128 characters.`,
      `أدخل كلمة مرور من ${min} إلى 128 حرفاً.`,
    );
    return value as string;
  }
  phone(key: string, required = false) {
    const raw = this.raw(key),
      phone = normalizePhone(raw);
    this.need(
      (!required && !raw) || !!phone,
      "Use an international phone number, including the + country code.",
      "أدخل رقم الهاتف الدولي مع رمز الدولة وعلامة +.",
    );
    return phone;
  }
  id(key = "id", optional = false) {
    const s = this.raw(key);
    if (!s && optional) return undefined;
    this.need(
      z.uuid().safeParse(s).success,
      "Select a valid record.",
      "اختر سجلاً صالحاً.",
    );
    return s;
  }
  number(key: string, min: number, max: number) {
    const raw = this.raw(key),
      n = Number(raw);
    this.need(
      /^\d+$/.test(raw) && Number.isSafeInteger(n) && n >= min && n <= max,
      `Enter a whole number between ${min} and ${max}.`,
      `أدخل عدداً صحيحاً من ${min} إلى ${max}.`,
    );
    return n;
  }
  price(key: string, currency: string) {
    const value = this.raw(key),
      decimals = currencyDigits(currency);
    const minor = Math.round(Number(value) * 10 ** decimals);
    this.need(
      new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(value) &&
        Number.isSafeInteger(minor) &&
        minor <= 2_000_000_000,
      "Enter a valid non-negative price.",
      "أدخل سعراً صحيحاً غير سالب.",
    );
    return minor;
  }
  choice<T extends string>(key: string, values: readonly T[]): T {
    const v = this.raw(key) as T;
    this.need(
      values.includes(v),
      "Choose an available option.",
      "اختر أحد الخيارات المتاحة.",
    );
    return v;
  }
  date(key: string) {
    const val = this.raw(key),
      date = new Date(`${val}T00:00:00Z`);
    this.need(
      /^\d{4}-\d{2}-\d{2}$/.test(val) &&
        !Number.isNaN(+date) &&
        date.toISOString().slice(0, 10) === val,
      "Select a valid date.",
      "اختر تاريخاً صالحاً.",
    );
    return date;
  }
  async picture(key: string) {
    const val = await this.pictures(key, 1);
    return val[0];
  }
  async pictures(key: string, max = 4) {
    const items = this.data
      .getAll(key)
      .filter((x): x is File => typeof x !== "string" && x.size > 0);
    const declared = items.reduce((sum, file) => sum + file.size, 0);
    this.need(
      items.length <= max &&
        items.every((x) => x.size <= UPLOAD_LIMITS.fileBytes) &&
        declared <= UPLOAD_LIMITS.requestBytes,
      `Upload at most ${max} photo(s), no larger than 4 MB each.`,
      `الحد الأقصى ${max} صور، لا يتجاوز حجم الواحدة ٤ ميغابايت.`,
    );
    const result: Buffer[] = [];
    let received = 0;
    for (const file of items) {
      let data: Buffer;
      try {
        data = Buffer.from(await file.arrayBuffer());
      } catch {
        throw new FormProblem(
          this.t(
            "The upload could not be read. Please try again.",
            "تعذّرت قراءة الملف المرفوع. حاول مرة أخرى.",
          ),
        );
      }
      received += data.byteLength;
      // Never trust the declared size: check the bytes actually received, per file and per request.
      this.need(
        data.byteLength === file.size &&
          data.byteLength <= UPLOAD_LIMITS.fileBytes &&
          received <= UPLOAD_LIMITS.requestBytes,
        "Each photo must be no larger than 4 MB.",
        "يجب ألا يتجاوز حجم الصورة ٤ ميغابايت.",
      );
      try {
        const jpeg =
          data.length >= 3 &&
          data[0] === 0xff &&
          data[1] === 0xd8 &&
          data[2] === 0xff;
        const png = data
          .subarray(0, 8)
          .equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          );
        const webp =
          data.length >= 12 &&
          data.toString("ascii", 0, 4) === "RIFF" &&
          data.toString("ascii", 8, 12) === "WEBP";
        if (!jpeg && !png && !webp) throw new Error("signature");
        const img = sharp(data, {
          limitInputPixels: 24_000_000,
          pages: 1,
          failOn: "warning",
        });
        const m = await img.metadata();
        if (
          !m.format ||
          !["jpeg", "png", "webp"].includes(m.format) ||
          (m.pages ?? 1) > 1 ||
          (m.width ?? 0) < 32 ||
          (m.height ?? 0) < 32
        )
          throw new Error("format");
        const output = await img
          .rotate()
          .resize(1500, 1500, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 85 })
          .toBuffer();
        if (output.byteLength > UPLOAD_LIMITS.storedBytes)
          throw new Error("output");
        result.push(output);
      } catch {
        throw new FormProblem(
          this.t(
            "Use a valid JPEG, PNG, or WebP photograph.",
            "استخدم صورة صالحة بصيغة JPEG أو PNG أو WebP.",
          ),
        );
      }
    }
    return result;
  }
}

export function problem(e: unknown, f: Fields): string {
  if (e instanceof FormProblem) return e.message;
  const err = e as {
    code?: string;
    cause?: { code?: string; constraint?: string };
  };
  const code = err?.cause?.code ?? err?.code;
  if (code === "23505")
    return f.t(
      "This record already exists, or a matching request is pending.",
      "السجل موجود بالفعل، أو هناك طلب مماثل قيد المراجعة.",
    );
  if (code === "23503")
    return f.t(
      "This record is in use and cannot be removed.",
      "هذا السجل قيد الاستخدام ولا يمكن حذفه.",
    );
  console.error("Marketplace operation failed", {
    name: e instanceof Error ? e.name : "unknown",
    code,
  });
  return f.t(
    "Couldn’t complete the action. Please try again.",
    "تعذّر إكمال الإجراء. حاول مرة أخرى.",
  );
}
