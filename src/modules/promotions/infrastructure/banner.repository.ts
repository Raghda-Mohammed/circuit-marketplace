import { cache } from "react";
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, favorites, images, plans, products, promotions, settings, subscriptions, users } from "@/db/schema";
import { defaultSettings, type Brand } from "@/modules/settings/domain/settings-types";
import { imagePath, PAGE_SIZE } from "@/lib/market";

export async function listBanners(limit = 4) {
  return db
    .select({
      id: promotions.id,
      title: promotions.title,
      titleAr: promotions.titleAr,
      image: promotions.mediaId,
      slug: businesses.slug,
      brand: businesses.name,
      brandAr: businesses.nameAr,
    })
    .from(promotions)
    .innerJoin(businesses, eq(promotions.businessId, businesses.id))
    .innerJoin(users, eq(users.id, businesses.ownerId))
    .where(
      and(
        eq(promotions.kind, "banner"),
        eq(promotions.status, "approved"),
        or(eq(promotions.paid, true), eq(promotions.fee, 0)),
        lte(promotions.startsAt, new Date()),
        sql`${promotions.endsAt} > now()`,
        eq(businesses.status, "active"),
        or(eq(users.enabled, true), eq(businesses.demo, true)),
      ),
    )
    .orderBy(asc(promotions.startsAt), asc(promotions.createdAt))
    .limit(Math.min(12, Math.max(1, limit)));
}
