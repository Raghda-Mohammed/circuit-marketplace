import { z } from "zod";
import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { audit, businesses, media, notifications, plans, settings, subscriptions, users } from "@/db/schema";
import { getActor, normalizePhone, rate, requestIdentifier } from "@/modules/auth/infrastructure/session";
import { cleanSlug, currencyDigits, tr, type Locale } from "@/lib/market";
import { randomBytes } from "node:crypto";
import { type Writer } from "@/lib/forms/guards";

export async function currentPlan(tx: Writer, businessId: string) {
  const [sub] = await tx
    .select({
      name: plans.name,
      nameAr: plans.nameAr,
      key: plans.key,
      price: plans.price,
      limit: subscriptions.productLimit,
      imageLimit: plans.imageLimit,
      expiresAt: subscriptions.expiresAt,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(subscriptions.planId, plans.id))
    .where(
      and(
        eq(subscriptions.businessId, businessId),
        sql`${subscriptions.expiresAt} > now()`,
      ),
    )
    .limit(1);
  if (sub) return sub;
  const [free] = await tx
    .select()
    .from(plans)
    .where(eq(plans.key, "free"))
    .limit(1);
  return {
    key: "free",
    name: free?.name ?? "Free",
    nameAr: free?.nameAr ?? "مجانية",
    limit: free?.productLimit ?? 3,
    imageLimit: free?.imageLimit ?? 1,
    expiresAt: null,
    price: 0,
  };
}
