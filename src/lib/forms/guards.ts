import { z } from "zod";
import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { audit, businesses, media, notifications, plans, settings, subscriptions, users } from "@/db/schema";
import { getActor, normalizePhone, rate, requestIdentifier } from "@/modules/auth/infrastructure/session";
import { cleanSlug, currencyDigits, tr, type Locale } from "@/lib/market";
import { randomBytes } from "node:crypto";
import { Fields, FormProblem } from "@/lib/forms/fields";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Writer = Tx | typeof db;

export async function requireActor(f: Fields, role?: "admin" | "seller") {
  const a = await getActor();
  if (!a || (role && a.role !== role))
    throw new FormProblem(
      f.t(
        "You don’t have permission for this action.",
        "لا تملك صلاحية تنفيذ هذا الإجراء.",
      ),
    );
  return a;
}
export async function businessFor(
  f: Fields,
  actorId: string,
  tx: Writer = db,
  lock = false,
) {
  const query = tx
    .select()
    .from(businesses)
    .where(eq(businesses.ownerId, actorId))
    .limit(1);
  const [store] = lock ? await query.for("update") : await query;
  if (!store)
    throw new FormProblem(
      f.t("Storefront not found.", "لم يتم العثور على المتجر."),
    );
  return store;
}
export const newSlug = (value: string, fallback: string) =>
  `${cleanSlug(value) || fallback}-${randomBytes(4).toString("hex")}`;
/** Bytes of stored media currently referenced by a storefront (product photos, logo, banner artwork). */
