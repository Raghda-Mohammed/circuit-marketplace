import { cache } from "react";
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, favorites, images, plans, products, promotions, settings, subscriptions, users } from "@/db/schema";
import { defaultSettings, type Brand } from "@/modules/settings/domain/settings-types";
import { imagePath, PAGE_SIZE } from "@/lib/market";

export const getSettings = cache(
  async (): Promise<Brand> =>
    (await db.select().from(settings).where(eq(settings.id, 1)).limit(1))[0] ??
    defaultSettings,
);
