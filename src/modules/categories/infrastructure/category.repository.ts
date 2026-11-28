import { cache } from "react";
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, favorites, images, plans, products, promotions, settings, subscriptions, users } from "@/db/schema";
import { defaultSettings, type Brand } from "@/modules/settings/domain/settings-types";
import { imagePath, PAGE_SIZE } from "@/lib/market";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";

export const getCategories = cache(async () =>
  db
    .select({ ...categoriesFields(), total: count(products.id) })
    .from(categories)
    .leftJoin(
      products,
      and(eq(categories.id, products.categoryId), publicVisibility()),
    )
    .where(eq(categories.enabled, true))
    .groupBy(categories.id)
    .orderBy(asc(categories.position), asc(categories.name)),
);
function categoriesFields() {
  return {
    id: categories.id,
    slug: categories.slug,
    name: categories.name,
    nameAr: categories.nameAr,
    icon: categories.icon,
    position: categories.position,
    enabled: categories.enabled,
  };
}
export type Category = Awaited<ReturnType<typeof getCategories>>[number];
