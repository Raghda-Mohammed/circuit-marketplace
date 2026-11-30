import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  audit,
  businesses,
  media,
  notifications,
  plans,
  settings,
  subscriptions,
  users,
} from "@/db/schema";
import {
  getActor,
  normalizePhone,
  rate,
  requestIdentifier,
} from "@/modules/auth/infrastructure/session";
import { cleanSlug, currencyDigits, tr, type Locale } from "@/lib/market";
import { randomBytes } from "node:crypto";
import { Fields, FormProblem, UPLOAD_LIMITS } from "@/lib/forms/fields";
import type { Writer } from "@/lib/forms/guards";

export async function storeMediaBytes(tx: Writer, businessId: string) {
  const result =
    await tx.execute(sql`select coalesce(sum(m.byte_size), 0)::bigint as bytes from media m where m.id in (
    select pi.media_id from product_images pi join products p on p.id = pi.product_id where p.business_id = ${businessId} and pi.media_id is not null
    union select b.logo_id from businesses b where b.id = ${businessId} and b.logo_id is not null
    union select pr.media_id from promotions pr where pr.business_id = ${businessId} and pr.media_id is not null)`);
  return Number(
    (result.rows[0] as { bytes?: string | number } | undefined)?.bytes ?? 0,
  );
}
/**
 * Persists a processed image. When a storefront is given, its storage quota (settings.store_media_quota_mb) and daily upload
 * cap are enforced first, so one seller cannot exhaust the database.
 */

export async function storeImage(
  tx: Writer,
  data?: Buffer,
  businessId?: string,
  f?: Fields,
) {
  if (!data) return undefined;
  if (businessId) {
    const say = (en: string, ar: string) => (f ? f.t(en, ar) : en);
    const [config] = await tx
      .select({ quota: settings.storeMediaQuotaMb })
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);
    const quota = (config?.quota ?? 100) * 1024 * 1024,
      used = await storeMediaBytes(tx, businessId);
    if (used + data.byteLength > quota)
      throw new FormProblem(
        say(
          `This storefront has reached its ${Math.round(quota / 1048576)} MB photo storage quota. Remove unused photos or listings first.`,
          `بلغ هذا المتجر حد تخزين الصور (${Math.round(quota / 1048576)} ميغابايت). احذف الصور أو الإعلانات غير المستخدمة أولاً.`,
        ),
      );
    if (
      !(await rate(
        "uploads-per-store",
        businessId,
        UPLOAD_LIMITS.dailyUploadsPerStore,
        24 * 60,
      ))
    )
      throw new FormProblem(
        say(
          "This storefront has reached today’s photo upload limit. Try again tomorrow.",
          "بلغ هذا المتجر حد رفع الصور اليومي. حاول غداً.",
        ),
      );
  }
  return (
    await tx
      .insert(media)
      .values({ data, byteSize: data.byteLength })
      .returning({ id: media.id })
  )[0].id;
}
