/* eslint-disable @next/next/no-img-element */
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
import { Contacts } from "@/modules/products/presentation/product-page";
import { countProducts, getProduct, listProducts, savedIds, type Filters } from "@/modules/products/infrastructure/catalog.repository";
import { countStores, listStores } from "@/modules/stores/infrastructure/store.repository";
import { getCategories } from "@/modules/categories/infrastructure/category.repository";
import { type Actor } from "@/modules/auth/infrastructure/session";
import { amountValue, currencyDigits, imagePath, itemCondition, labelOf, localized, money, PAGE_SIZE, rootPath, shippingLabel, stockLabel, tr, type Locale } from "@/lib/market";
import { type Brand } from "@/modules/settings/domain/settings-types";
import { db } from "@/db";
import { plans } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { type MarketPage, marketPage } from "@/components/shared/market-page";
const clean = (value: string | null, n = 100) =>
  value?.trim().slice(0, n) || "";

export async function StoresPage({
  locale,
  brand,
  actor,
  slug,
  params,
}: MarketPage & { slug?: string; params: URLSearchParams }) {
  const page = marketPage(params),
    t = (en: string, ar: string) => tr(locale, en, ar);
  if (!slug) {
    const [stores, total] = await Promise.all([
      listStores(undefined, page),
      countStores(),
    ]);
    return (
      <main className="frame interior" id="main-content">
        <Breadcrumb
          locale={locale}
          parts={[{ title: t("Storefronts", "المتاجر") }]}
        />
        <div className="catalog-heading">
          <p className="eyebrow">
            <i />
            {t("THE PEOPLE BEHIND THE TECH", "أصحاب المتاجر")}
          </p>
          <h1>{t("Independent storefronts", "متاجر مستقلة")}</h1>
          <p>
            {t(
              "Meet the stores and specialists behind the marketplace.",
              "تعرّف إلى المتاجر والمتخصصين في السوق.",
            )}
          </p>
        </div>
        {stores.length ? (
          <div className="store-grid">
            {stores.map(({ store: s, total }) => (
              <Link
                href={rootPath(locale, `/stores/${s.slug}`)}
                className="store-card"
                key={s.id}
              >
                <span className="store-avatar">
                  {s.logoId ? (
                    <img src={imagePath(s.logoId)} alt="" loading="lazy" />
                  ) : (
                    <Store size={24} />
                  )}
                </span>
                <h2>
                  {localized(locale, s.name, s.nameAr)}{" "}
                  {s.verified && <BadgeCheck size={20} className="verified" />}
                </h2>
                <p>
                  {localized(locale, s.description, s.descriptionAr) ||
                    t(
                      "Independent electronics storefront.",
                      "متجر إلكترونيات مستقل.",
                    )}
                </p>
                <div>
                  {s.city && (
                    <span>
                      <MapPin size={15} />
                      {localized(locale, s.city, s.cityAr)}
                    </span>
                  )}
                  <span>
                    <Package size={15} />
                    {t(
                      `${total} listing${total === 1 ? "" : "s"}`,
                      `${total} إعلان`,
                    )}
                  </span>
                  <DirectionArrow locale={locale} diagonal />
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Store size={25} />}
            title={t("No storefronts here yet", "لا متاجر هنا بعد")}
            text={t(
              "New businesses will appear as they join.",
              "ستظهر المتاجر الجديدة عند انضمامها.",
            )}
          />
        )}
        <Pagination
          locale={locale}
          current={page}
          total={total}
          path="/stores"
          pageSize={PAGE_SIZE}
        />
      </main>
    );
  }
  const [row] = await listStores(slug);
  if (!row) notFound();
  const { store: s, total } = row,
    name = localized(locale, s.name, s.nameAr);
  const items = await listProducts({ storeId: s.id, page });
  const saved = await savedIds(
    actor?.id,
    items.map((p) => p.id),
  );
  return (
    <main className="frame interior" id="main-content">
      <Breadcrumb
        locale={locale}
        parts={[
          {
            title: t("Storefronts", "المتاجر"),
            href: rootPath(locale, "/stores"),
          },
          { title: name },
        ]}
      />
      <div className="storefront-hero">
        <div>
          <span className="store-avatar">
            {s.logoId ? (
              <img src={imagePath(s.logoId)} alt="" />
            ) : (
              <Store size={29} />
            )}
          </span>
          <p className="eyebrow">
            <i />
            {t("INDEPENDENT STOREFRONT", "متجر مستقل")}
          </p>
          <h1>
            {name} {s.verified && <BadgeCheck size={28} className="verified" />}
          </h1>
          <p>{localized(locale, s.description, s.descriptionAr)}</p>
          {s.city && (
            <span>
              <MapPin size={17} />
              {localized(locale, s.city, s.cityAr)}
            </span>
          )}
        </div>
        <Contacts
          locale={locale}
          phone={s.phone}
          whatsapp={s.whatsapp}
          demo={s.demo}
        />
      </div>
      <section className="store-listings">
        <SectionHead
          locale={locale}
          title={t("Store listings", "إعلانات المتجر")}
        />
        {items.length ? (
          <ProductGrid
            products={items}
            locale={locale}
            currency={brand.currency}
            actor={actor}
            favorites={saved}
          />
        ) : (
          <EmptyState
            icon={<LayoutGrid size={24} />}
            title={t("No listings on this page", "لا إعلانات في هذه الصفحة")}
            text={t(
              "Check back for new products from this storefront.",
              "عُد لاحقاً للاطّلاع على أحدث منتجات هذا المتجر.",
            )}
          />
        )}
      </section>
      <Pagination
        locale={locale}
        current={page}
        total={total}
        path={`/stores/${slug}`}
        pageSize={PAGE_SIZE}
      />
    </main>
  );
}
