import type { MetadataRoute } from "next";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { businesses, products, users } from "@/db/schema";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";
import { rootPath } from "@/lib/market";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const brand = await getSettings(), origin = brand.domain ? `https://${brand.domain}` : process.env.PUBLIC_ORIGIN;
  if (!brand.installedAt || !origin) return [];
  const [items, stores] = await Promise.all([
    db.select({ slug: products.slug, updated: products.updatedAt }).from(products).innerJoin(businesses, eq(products.businessId, businesses.id)).where(and(publicVisibility(), eq(businesses.demo, false))).limit(23000),
    db.select({ slug: businesses.slug }).from(businesses).innerJoin(users, eq(businesses.ownerId, users.id)).where(and(eq(businesses.demo, false), eq(businesses.status, "active"), eq(users.enabled, true))).limit(1900),
  ]);
  return ["en", "ar"].flatMap(lang => {
    const locale = lang === "ar" ? "ar" : "en", url = (path: string) => new URL(rootPath(locale, path), origin).href;
    return [...["/", "/products", "/stores", "/offers", "/plans", "/contact"].map(p => ({ url: url(p) })), ...items.map(p => ({ url: url(`/products/${p.slug}`), lastModified: p.updated })), ...stores.map(s => ({ url: url(`/stores/${s.slug}`) }))];
  });
}
