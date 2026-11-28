import { cache } from "react";
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, favorites, images, plans, products, promotions, settings, subscriptions, users } from "@/db/schema";
import { defaultSettings, type Brand } from "@/modules/settings/domain/settings-types";
import { imagePath, PAGE_SIZE } from "@/lib/market";

export const freeLimit = sql<number>`coalesce((select ${plans.productLimit} from ${plans} where ${plans.key} = 'free'), 3)`;
// search
export function visibleIds() {
  const ranked = db
    .select({
      id: products.id,
      position:
        sql<number>`row_number() over (partition by ${products.businessId} order by ${products.createdAt} desc, ${products.id} desc)`.as(
          "listing_rank",
        ),
      cap: sql<number>`case when ${subscriptions.expiresAt} > now() then ${subscriptions.productLimit} else ${freeLimit} end`.as(
        "listing_cap",
      ),
    })
    .from(products)
    .innerJoin(businesses, eq(products.businessId, businesses.id))
    .innerJoin(users, eq(users.id, businesses.ownerId))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(subscriptions, eq(subscriptions.businessId, businesses.id))
    .where(
      and(
        eq(products.status, "active"),
        eq(businesses.status, "active"),
        eq(categories.enabled, true),
        or(eq(users.enabled, true), eq(businesses.demo, true)),
      ),
    )
    .as("store_rankings");
  return db
    .select({ id: ranked.id })
    .from(ranked)
    .where(sql`${ranked.position} <= ${ranked.cap}`);
}
export const publicVisibility = () => inArray(products.id, visibleIds());
