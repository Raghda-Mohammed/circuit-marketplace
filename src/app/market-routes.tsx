import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getActor } from "@/modules/auth/infrastructure/session";
import { getProduct } from "@/modules/products/infrastructure/catalog.repository";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { listStores } from "@/modules/stores/infrastructure/store.repository";
import { localized, rootPath, tr, type Locale } from "@/lib/market";
import { type Brand } from "@/modules/settings/domain/settings-types";
import { SiteFooter, SiteHeader } from "@/components/layout/site-chrome";
import { Homepage } from "@/components/shared/homepage";
import { Accounts } from "@/modules/auth/presentation/accounts";
import { CatalogPage } from "@/modules/products/presentation/catalog-page";
import { InfoPage } from "@/components/shared/info-page";
import { PlansPage } from "@/modules/payments/presentation/plans-page";
import { ProductPage } from "@/modules/products/presentation/product-page";
import { StoresPage } from "@/modules/stores/presentation/stores-page";
import { Dashboard } from "@/components/layout/dashboard";

export type Props = {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
function locate(
  segments: string[] | undefined,
  brand: Brand,
): { locale: Locale; rest: string[]; current: string } {
  const paths = segments ?? [],
    first = paths[0];
  const hasLocale = first === "ar" || first === "en";
  const rest = hasLocale ? paths.slice(1) : paths;
  const locale = hasLocale ? first : brand.defaultLocale === "ar" ? "ar" : "en";
  return { locale, rest, current: rest.length ? `/${rest.join("/")}` : "/" };
}
function queryOf(values: Awaited<Props["searchParams"]>) {
  const parsed = new URLSearchParams();
  for (const [key, val] of Object.entries(values))
    if (typeof val === "string")
      parsed.set(key.slice(0, 50), val.slice(0, 300));
  return parsed;
}
export async function marketMetadata(
  segments: string[] | undefined,
  searchParams: Props["searchParams"],
): Promise<Metadata> {
  const [brand, query] = await Promise.all([getSettings(), searchParams]);
  const { locale, rest, current } = locate(segments, brand),
    [area, detail] = rest;
  const name = localized(locale, brand.brand, brand.brandAr);
  let title = tr(
    locale,
    "Independent electronics marketplace",
    "سوق الإلكترونيات المستقل",
  );
  let description = tr(
      locale,
      `Explore electronics and direct offers from independent sellers on ${name}.`,
      `استكشف الإلكترونيات والعروض المباشرة من المتاجر المستقلة على ${name}.`,
    ),
    cover: string | null = null,
    demo = false;
  if (area === "products" && detail) {
    const product = await getProduct(detail);
    // Resolving here (before the streamed shell) makes hidden, draft, over-limit or deleted listings a real HTTP 404 instead of a soft 404.
    if (!product) notFound();
    title = localized(locale, product.title, product.titleAr);
    description = localized(
      locale,
      product.description,
      product.descriptionAr,
    ).slice(0, 170);
    cover = product.cover;
    demo = product.demo;
  } else if (area === "stores" && detail) {
    const [row] = await listStores(detail);
    if (!row) notFound();
    title = localized(locale, row.store.name, row.store.nameAr);
    description = (
      localized(locale, row.store.description, row.store.descriptionAr) ||
      description
    ).slice(0, 170);
    demo = row.store.demo;
  } else {
    const titles: Record<string, [string, string]> = {
      products: ["Explore electronics", "استكشف الإلكترونيات"],
      offers: ["Special offers", "عروض خاصة"],
      stores: ["Independent storefronts", "متاجر مستقلة"],
      plans: ["Seller plans", "باقات البائعين"],
      terms: ["Terms of use", "شروط الاستخدام"],
      privacy: ["Privacy", "الخصوصية"],
      contact: ["Help & contact", "المساعدة والتواصل"],
      dashboard: ["Dashboard", "لوحة التحكم"],
      setup: ["Marketplace setup", "تهيئة السوق"],
      favorites: ["Saved listings", "الإعلانات المحفوظة"],
      auth: ["Your account", "حسابك"],
    };
    if (titles[area]) title = tr(locale, titles[area][0], titles[area][1]);
  }
  let origin: URL | undefined;
  try {
    const value = brand.domain
      ? `https://${brand.domain}`
      : process.env.PUBLIC_ORIGIN;
    if (value) origin = new URL(value);
  } catch {
    /* No canonical origin configured */
  }
  const suffix =
    typeof query.category === "string" && !detail
      ? `?category=${encodeURIComponent(query.category)}`
      : "";
  const canonicalPath = `${rootPath(locale, current)}${suffix}`;
  const index =
    !demo &&
    !!brand.installedAt &&
    !["auth", "setup", "dashboard", "favorites"].includes(area) &&
    !["q", "min", "max", "stock", "condition"].some((k) => query[k]);
  return {
    title: `${title} | ${name}`,
    description,
    applicationName: name,
    metadataBase: origin,
    robots: {
      index,
      follow: index || !["auth", "dashboard", "setup"].includes(area),
    },
    alternates:
      origin && index
        ? {
            canonical: canonicalPath,
            languages: {
              en: rootPath("en", current) + suffix,
              ar: rootPath("ar", current) + suffix,
            },
          }
        : undefined,
    openGraph: {
      title,
      description,
      siteName: name,
      locale: locale === "ar" ? "ar_AE" : "en_GB",
      type: "website",
      url: origin ? canonicalPath : undefined,
      images: cover && origin ? [cover] : undefined,
    },
  };
}
export async function MarketPage({
  segments,
  searchParams,
}: {
  segments: string[] | undefined;
  searchParams: Props["searchParams"];
}) {
  const [rawQuery, brand, actor] = await Promise.all([
    searchParams,
    getSettings(),
    getActor(),
  ]);
  const { locale, rest, current } = locate(segments, brand),
    [area, detail] = rest;
  const app = { locale, brand, actor },
    query = queryOf(rawQuery);
  if (area === "dashboard")
    return (
      <Dashboard
        {...app}
        rest={rest.slice(1)}
        params={query}
        current={current}
      />
    );
  if (rest.length > 2) notFound();
  let content: React.ReactNode;
  if (!area) content = <Homepage {...app} />;
  else if (area === "products" && detail)
    content = <ProductPage {...app} slug={detail} />;
  else if (
    (area === "products" || area === "offers" || area === "favorites") &&
    !detail
  )
    content = <CatalogPage {...app} mode={area} params={query} />;
  else if (area === "stores")
    content = <StoresPage {...app} slug={detail} params={query} />;
  else if (area === "plans" && !detail) content = <PlansPage {...app} />;
  else if (
    (area === "terms" || area === "contact" || area === "privacy") &&
    !detail
  )
    content = <InfoPage {...app} mode={area} />;
  else if (
    area === "auth" &&
    (detail === "sign-in" ||
      detail === "register" ||
      detail === "sell" ||
      detail === "reset" ||
      detail === "mfa")
  )
    content = <Accounts {...app} mode={detail} params={query} />;
  else if (area === "setup" && !detail)
    content = <Accounts {...app} mode="setup" params={query} />;
  else notFound();
  const minimal = area === "auth" || area === "setup";
  const [demo] = await db
    .select({ id: businesses.id })
    .from(businesses)
    .where(eq(businesses.demo, true))
    .limit(1);
  return (
    <>
      <SiteHeader
        {...app}
        current={current}
        query={query.toString()}
        minimal={minimal}
      />
      {content}
      <SiteFooter locale={locale} brand={brand} demo={!!demo} />
    </>
  );
}
