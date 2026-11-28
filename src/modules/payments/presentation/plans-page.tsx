 
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BadgeCheck, CircleHelp, Filter, Heart, LayoutGrid, Mail, MapPin, MessageCircle, Package, Phone, Search, Store, Tag, X } from "lucide-react";
import { ContactLink, TrackView } from "@/modules/products/presentation/contact-tracking";
import { FavoriteButton } from "@/modules/products/presentation/favorite-button";
import { Gallery } from "@/modules/products/presentation/gallery";
import { ReportBox } from "@/modules/reports/presentation/report-box";
import { ShareButton } from "@/components/shared/share-button";
import { Breadcrumb, EmptyState, Pagination, SectionHead } from "@/components/ui/feedback";
import { DirectionArrow } from "@/components/ui/icons";
import { ProductGrid } from "@/modules/products/presentation/product-grid";
import { countProducts, getProduct, listProducts, savedIds, type Filters } from "@/modules/products/infrastructure/catalog.repository";
import { countStores, listStores } from "@/modules/stores/infrastructure/store.repository";
import { getCategories } from "@/modules/categories/infrastructure/category.repository";
import { type Actor } from "@/modules/auth/infrastructure/session";
import { amountValue, currencyDigits, imagePath, itemCondition, labelOf, localized, money, PAGE_SIZE, rootPath, shippingLabel, stockLabel, tr, type Locale } from "@/lib/market";
import { type Brand } from "@/modules/settings/domain/settings-types";
import { db } from "@/db";
import { plans } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { type MarketPage } from "@/components/shared/market-page";
const clean = (value: string | null, n = 100) =>
  value?.trim().slice(0, n) || "";

export async function PlansPage({ locale, brand, actor }: MarketPage) {
  const tiers = await db
    .select()
    .from(plans)
    .where(eq(plans.enabled, true))
    .orderBy(asc(plans.position));
  return (
    <main className="frame interior" id="main-content">
      <Breadcrumb
        locale={locale}
        parts={[{ title: tr(locale, "Seller plans", "باقات البائعين") }]}
      />
      <div className="catalog-heading">
        <p className="eyebrow">
          <i />
          {tr(locale, "GROW YOUR STOREFRONT", "طوّر متجرك")}
        </p>
        <h1>{tr(locale, "Seller plans", "باقات البائعين")}</h1>
        <p>
          {tr(
            locale,
            "Start free and upgrade as your catalog grows. Paid plans are confirmed by the marketplace after an offline payment.",
            "ابدأ مجاناً، ثم رقِّ باقتك مع نمو الكتالوج. تعتمد إدارة السوق الاشتراكات المدفوعة بعد الدفع خارج الموقع.",
          )}
        </p>
      </div>
      {tiers.length ? (
        <div className="plan-grid">
          {tiers.map((p) => (
            <article className="plan-card" key={p.id}>
              <h2>{localized(locale, p.name, p.nameAr)}</h2>
              <strong>{money(p.price, brand.currency, locale)}</strong>
              <p>
                {p.key === "free"
                  ? tr(locale, "No expiry", "دون انتهاء")
                  : tr(
                      locale,
                      `Per ${p.durationDays} days`,
                      `لكل ${p.durationDays} يوماً`,
                    )}
              </p>
              <div>
                <Package size={17} />{" "}
                {tr(
                  locale,
                  `${p.productLimit} active listings`,
                  `${p.productLimit} إعلانات نشطة`,
                )}
              </div>
              <Link
                className="button button-dark"
                href={rootPath(
                  locale,
                  actor?.role === "seller"
                    ? "/dashboard/billing"
                    : "/auth/sell",
                )}
              >
                {tr(locale, "Seller dashboard", "لوحة البائع")}{" "}
                <DirectionArrow locale={locale} />
              </Link>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title={tr(locale, "Plans are coming soon", "الباقات قريباً")}
          text={tr(
            locale,
            "The operator hasn’t set up seller plans yet.",
            "لم يُهيّئ المشغّل باقات البائعين بعد.",
          )}
        />
      )}
    </main>
  );
}
