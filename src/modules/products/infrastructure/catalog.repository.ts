import { cache } from "react";
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, favorites, images, plans, products, promotions, settings, subscriptions, users } from "@/db/schema";
import { defaultSettings, type Brand } from "@/modules/settings/domain/settings-types";
import { imagePath, PAGE_SIZE } from "@/lib/market";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";

const livePromotion = (kind: "offer" | "sponsored") =>
  sql`from ${promotions} where ${promotions.productId} = ${products.id} and ${promotions.kind} = ${kind} and ${promotions.status} = 'approved' and (${promotions.fee} = 0 or ${promotions.paid}) and ${promotions.startsAt} <= now() and ${promotions.endsAt} > now()`;
const offerPrice = sql<
  number | null
>`(select min(${promotions.offerPrice}) ${livePromotion("offer")} and ${promotions.offerPrice} < ${products.price})`;
const shownPrice = sql<number>`coalesce(${offerPrice}, ${products.price})`;
const sponsored = sql<boolean>`exists(select 1 ${livePromotion("sponsored")})`;
const cardFields = {
  id: products.id,
  slug: products.slug,
  title: products.title,
  titleAr: products.titleAr,
  price: products.price,
  oldPrice: products.oldPrice,
  code: products.code,
  offerPrice,
  condition: products.condition,
  stock: products.stock,
  shipping: products.shipping,
  createdAt: products.createdAt,
  sponsored,
  businessId: businesses.id,
  businessSlug: businesses.slug,
  businessName: businesses.name,
  businessNameAr: businesses.nameAr,
  city: businesses.city,
  cityAr: businesses.cityAr,
  verified: businesses.verified,
  demo: businesses.demo,
  category: categories.name,
  categoryAr: categories.nameAr,
  categorySlug: categories.slug,
  cover: sql<
    string | null
  >`(select coalesce('/api/media/' || ${images.mediaId}::text, ${images.asset}) from ${images} where ${images.productId} = ${products.id} order by ${images.position}, ${images.id} limit 1)`,
};
export type Filters = {
  q?: string;
  category?: string;
  brand?: string;
  condition?: string;
  stock?: string;
  shipping?: string;
  min?: number;
  max?: number;
  sort?: string;
  storeId?: string;
  savedBy?: string;
  offers?: boolean;
  featured?: boolean;
  exclude?: string;
  slug?: string;
  page?: number;
  limit?: number;
};
function productWhere(f: Filters) {
  const clauses: (SQL | undefined)[] = [publicVisibility()];
  if (f.q) {
    const word = `%${f.q.slice(0, 100).replace(/[\\%_]/g, "\\$&")}%`;
    clauses.push(
      or(
        ilike(products.title, word),
        ilike(products.titleAr, word),
        ilike(products.description, word),
        ilike(products.descriptionAr, word),
        ilike(products.code, word),
        ilike(businesses.name, word),
        ilike(businesses.nameAr, word),
        ilike(brands.name, word),
        ilike(brands.nameAr, word),
      ),
    );
  }
  if (f.category) clauses.push(eq(categories.slug, f.category));
  if (f.brand) clauses.push(eq(brands.slug, f.brand));
  if (
    f.condition &&
    ["new", "like_new", "used", "refurbished"].includes(f.condition)
  )
    clauses.push(
      eq(
        products.condition,
        f.condition as typeof products.$inferSelect.condition,
      ),
    );
  if (f.stock && ["in_stock", "limited", "out_of_stock"].includes(f.stock))
    clauses.push(
      eq(products.stock, f.stock as typeof products.$inferSelect.stock),
    );
  if (f.shipping && ["available", "not_available"].includes(f.shipping))
    clauses.push(
      eq(
        products.shipping,
        f.shipping as typeof products.$inferSelect.shipping,
      ),
    );
  if (f.min !== undefined) clauses.push(gte(shownPrice, f.min));
  if (f.max !== undefined) clauses.push(lte(shownPrice, f.max));
  if (f.storeId) clauses.push(eq(businesses.id, f.storeId));
  if (f.exclude) clauses.push(sql`${products.id} <> ${f.exclude}`);
  if (f.slug) clauses.push(eq(products.slug, f.slug));
  if (f.savedBy)
    clauses.push(
      exists(
        db
          .select({ x: favorites.userId })
          .from(favorites)
          .where(
            and(
              eq(favorites.productId, products.id),
              eq(favorites.userId, f.savedBy),
            ),
          ),
      ),
    );
  if (f.offers) clauses.push(sql`${offerPrice} is not null`);
  if (f.featured) clauses.push(or(sponsored, sql`${offerPrice} is not null`));
  return and(...clauses);
}
function sortBy(f: Filters) {
  if (f.sort === "price-low")
    return [asc(shownPrice), desc(products.createdAt), desc(products.id)];
  if (f.sort === "price-high")
    return [desc(shownPrice), desc(products.createdAt), desc(products.id)];
  if (f.sort === "newest") return [desc(products.createdAt), desc(products.id)];
  return [desc(sponsored), desc(products.createdAt), desc(products.id)];
}
export async function listProducts(f: Filters = {}) {
  return db
    .select(cardFields)
    .from(products)
    .innerJoin(businesses, eq(products.businessId, businesses.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(brands, eq(products.brandId, brands.id))
    .where(productWhere(f))
    .orderBy(...sortBy(f))
    .limit(f.limit ?? PAGE_SIZE)
    .offset(((f.page ?? 1) - 1) * (f.limit ?? PAGE_SIZE));
}
export type Listing = Awaited<ReturnType<typeof listProducts>>[number];
export async function countProducts(f: Filters = {}) {
  const [total] = await db
    .select({ value: count() })
    .from(products)
    .innerJoin(businesses, eq(products.businessId, businesses.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(brands, eq(products.brandId, brands.id))
    .where(productWhere(f));
  return total?.value ?? 0;
}
export const getProduct = cache(async (slug: string) => {
  const [row] = await db
    .select({
      ...cardFields,
      description: products.description,
      descriptionAr: products.descriptionAr,
      specs: products.specs,
      specsAr: products.specsAr,
      phone: businesses.phone,
      whatsapp: businesses.whatsapp,
      storeLogo: businesses.logoId,
      ownerId: businesses.ownerId,
    })
    .from(products)
    .innerJoin(businesses, eq(products.businessId, businesses.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(brands, eq(products.brandId, brands.id))
    .where(productWhere({ slug }))
    .limit(1);
  if (!row) return null;
  const photos = await db
    .select({ media: images.mediaId, asset: images.asset })
    .from(images)
    .where(eq(images.productId, row.id))
    .orderBy(asc(images.position), asc(images.id));
  return {
    ...row,
    photos: photos
      .map((p) => imagePath(p.media, p.asset))
      .filter((p): p is string => !!p),
  };
});

export async function savedIds(userId?: string, ids: string[] = []) {
  if (!userId || !ids.length) return new Set<string>();
  const rows = await db
    .select({ id: favorites.productId })
    .from(favorites)
    .where(
      and(eq(favorites.userId, userId), inArray(favorites.productId, ids)),
    );
  return new Set(rows.map((x) => x.id));
}
