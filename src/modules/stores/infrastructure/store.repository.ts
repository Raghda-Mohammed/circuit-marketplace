import { cache } from "react";
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, favorites, images, plans, products, promotions, settings, subscriptions, users } from "@/db/schema";
import { defaultSettings, type Brand } from "@/modules/settings/domain/settings-types";
import { imagePath, PAGE_SIZE } from "@/lib/market";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";

export async function listStores(slug?: string, page = 1) {
  const where = and(
    eq(businesses.status, "active"),
    or(eq(users.enabled, true), eq(businesses.demo, true)),
    slug ? eq(businesses.slug, slug) : undefined,
  );
  return db
    .select({ store: businesses, total: count(products.id) })
    .from(businesses)
    .innerJoin(users, eq(users.id, businesses.ownerId))
    .leftJoin(
      products,
      and(eq(products.businessId, businesses.id), publicVisibility()),
    )
    .where(where)
    .groupBy(businesses.id)
    .orderBy(desc(businesses.verified), asc(businesses.name))
    .limit(slug ? 1 : PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
}
export async function countStores() {
  const [row] = await db
    .select({ value: count() })
    .from(businesses)
    .innerJoin(users, eq(users.id, businesses.ownerId))
    .where(
      and(
        eq(businesses.status, "active"),
        or(eq(users.enabled, true), eq(businesses.demo, true)),
      ),
    );
  return row?.value ?? 0;
}
