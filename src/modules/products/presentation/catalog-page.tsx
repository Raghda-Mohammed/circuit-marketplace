 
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
import { brands as brandsTable, plans } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { type MarketPage, marketPage } from "@/components/shared/market-page";
const clean = (value: string | null, n = 100) =>
  value?.trim().slice(0, n) || "";

export async function CatalogPage({
  locale,
  brand,
  actor,
  params,
  mode,
}: MarketPage & {
  params: URLSearchParams;
  mode: "products" | "offers" | "favorites";
}) {
  const t = (en: string, ar: string) => tr(locale, en, ar),
    url = `/${mode}`;
  const isFav = mode === "favorites",
    offers = mode === "offers",
    digits = currencyDigits(brand.currency);
  if (isFav && !actor)
    redirect(
      `${rootPath(locale, "/auth/sign-in")}?next=${encodeURIComponent(rootPath(locale, "/favorites"))}`,
    );
  const q = clean(params.get("q")),
    category = clean(params.get("category")),
    brandFilter = clean(params.get("brand"), 100),
    condition = clean(params.get("condition"), 20),
    stock = clean(params.get("stock"), 20),
    shipping = clean(params.get("shipping"), 20),
    sort = clean(params.get("sort"), 30);
  const parsePrice = (v: string) =>
    v &&
    /^\d+(\.\d{1,3})?$/.test(v) &&
    Number(v) * 10 ** digits <= 2_000_000_000
      ? Math.round(Number(v) * 10 ** digits)
      : undefined;
  const min = parsePrice(clean(params.get("min"), 15)),
    max = parsePrice(clean(params.get("max"), 15));
  const page = marketPage(params);
  const filters: Filters = {
    q,
    category,
    brand: brandFilter,
    condition,
    stock,
    shipping,
    min,
    max,
    sort,
    page,
    savedBy: isFav ? actor!.id : undefined,
    offers,
  };
  const [items, total, categories, brandOptions] = await Promise.all([
    listProducts(filters),
    countProducts(filters),
    getCategories(),
    db.select({ id: brandsTable.id, slug: brandsTable.slug, name: brandsTable.name, nameAr: brandsTable.nameAr }).from(brandsTable).where(eq(brandsTable.enabled, true)).orderBy(asc(brandsTable.name)),
  ]);
  const saved = isFav
    ? new Set(items.map((i) => i.id))
    : await savedIds(
        actor?.id,
        items.map((i) => i.id),
      );
  const cat = categories.find((c) => c.slug === category);
  const title = isFav
    ? t("Saved listings", "الإعلانات المحفوظة")
    : offers
      ? t("Special offers", "عروض خاصة")
      : cat
        ? localized(locale, cat.name, cat.nameAr)
        : t("Explore electronics", "استكشف الإلكترونيات");
  const any = !!(
    q ||
    category ||
    brandFilter ||
    condition ||
    stock ||
    shipping ||
    min !== undefined ||
    max !== undefined ||
    sort
  );
  const chip = (key: string, name: string) => {
    const p = new URLSearchParams(params);
    p.delete(key);
    p.delete("page");
    return (
      <Link
        className="filter-chip"
        key={key}
        href={`${rootPath(locale, url)}${p.size ? `?${p}` : ""}`}
      >
        {name}
        <X size={13} />
      </Link>
    );
  };
  return (
    <main className="frame interior" id="main-content">
      <Breadcrumb
        locale={locale}
        parts={[
          {
            title: isFav
              ? t("Favorites", "المفضلة")
              : offers
                ? t("Offers", "العروض")
                : t("All products", "كل المنتجات"),
            href: cat ? rootPath(locale, url) : undefined,
          },
          ...(cat ? [{ title }] : []),
        ]}
      />
      <div className="catalog-heading">
        <p className="eyebrow">
          <i />
          {isFav
            ? t("YOUR COLLECTION", "مجموعتك")
            : offers
              ? t("GOOD TECH, BETTER PRICES", "تقنية جيدة بأسعار أفضل")
              : t("THE CATALOG", "الكتالوج")}
        </p>
        <h1>{title}</h1>
        <p>
          {q
            ? t(`Search results for “${q}”`, `نتائج البحث عن «${q}»`)
            : isFav
              ? t(
                  "Find the products you’ve saved, all in one place.",
                  "اعثر على منتجاتك المحفوظة كلها في مكان واحد.",
                )
              : offers
                ? t(
                    "Limited-time prices and special offers from independent stores.",
                    "أسعار لفترة محدودة وعروض خاصة من المتاجر المستقلة.",
                  )
                : t(
                    "Find the right gear from independent electronics stores.",
                    "اعثر على الأجهزة المناسبة من متاجر الإلكترونيات المستقلة.",
                  )}
        </p>
      </div>
      <div className={`catalog-layout ${isFav && !any ? "no-filters" : ""}`}>
        {(!isFav || any) && (
          <aside className="filter-aside">
            <div className="filters-heading">
              <strong>
                <Filter size={16} />
                {t("Filters", "التصفية")}
              </strong>
              {any && (
                <Link href={rootPath(locale, url)}>{t("Reset", "مسح")}</Link>
              )}
            </div>
            <form
              action={rootPath(locale, url)}
              method="get"
              className="filter-form"
            >
              {q && <input type="hidden" name="q" value={q} />}
              <label className="field">
                {t("Category", "التصنيف")}
                <select name="category" defaultValue={category}>
                  <option value="">
                    {t("All categories", "كل التصنيفات")}
                  </option>
                  {categories.map((c) => (
                    <option value={c.slug} key={c.id}>
                      {localized(locale, c.name, c.nameAr)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t("Brand", "العلامة التجارية")}
                <select name="brand" defaultValue={brandFilter}>
                  <option value="">{t("All brands", "كل العلامات التجارية")}</option>
                  {brandOptions.map((b) => <option value={b.slug} key={b.id}>{localized(locale, b.name, b.nameAr)}</option>)}
                </select>
              </label>
              <label className="field">
                {t("Condition", "الحالة")}
                <select name="condition" defaultValue={condition}>
                  <option value="">{t("Any condition", "كل الحالات")}</option>
                  {Object.entries(itemCondition).map(([key, l]) => (
                    <option value={key} key={key}>
                      {t(l[0], l[1])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t("Availability", "التوفر")}
                <select name="stock" defaultValue={stock}>
                  <option value="">{t("Any availability", "الكل")}</option>
                  {Object.entries(stockLabel).map(([key, l]) => (
                    <option value={key} key={key}>
                      {t(l[0], l[1])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t("Shipping", "الشحن")}
                <select name="shipping" defaultValue={shipping}>
                  <option value="">
                    {t("Any shipping", "كل خيارات الشحن")}
                  </option>
                  {Object.entries(shippingLabel).map(([key, l]) => (
                    <option value={key} key={key}>
                      {t(l[0], l[1])}
                    </option>
                  ))}
                </select>
              </label>
              <div className="price-filter">
                <p>
                  {t("Price", "السعر")} ({brand.currency})
                </p>
                <div>
                  <input
                    type="number"
                    name="min"
                    step="any"
                    min="0"
                    placeholder={t("Min", "الأدنى")}
                    defaultValue={
                      min === undefined ? "" : amountValue(min, brand.currency)
                    }
                    aria-label={t("Minimum price", "السعر الأدنى")}
                  />
                  <input
                    type="number"
                    name="max"
                    step="any"
                    min="0"
                    placeholder={t("Max", "الأعلى")}
                    defaultValue={
                      max === undefined ? "" : amountValue(max, brand.currency)
                    }
                    aria-label={t("Maximum price", "السعر الأعلى")}
                  />
                </div>
              </div>
              <input type="hidden" name="sort" value={sort} />
              <button className="button button-dark" type="submit">
                {t("Apply filters", "تطبيق التصفية")}
              </button>
            </form>
          </aside>
        )}
        <section
          className="catalog-results"
          aria-label={t("Listings", "الإعلانات")}
        >
          <div className="results-toolbar">
            <p>
              <strong>{total}</strong>{" "}
              {t(total === 1 ? "listing" : "listings", "إعلان")}
            </p>
            {!isFav && (
              <form
                action={rootPath(locale, url)}
                method="get"
                className="sort-form"
              >
                {[
                  "q",
                  "category",
                  "brand",
                  "condition",
                  "stock",
                  "shipping",
                  "min",
                  "max",
                ].map(
                  (k) =>
                    params.get(k) && (
                      <input
                        key={k}
                        name={k}
                        value={params.get(k)!}
                        type="hidden"
                      />
                    ),
                )}
                <label>
                  {t("Sort by", "الترتيب")}{" "}
                  <select name="sort" defaultValue={sort}>
                    <option value="">{t("Recommended", "مقترحة")}</option>
                    <option value="newest">{t("Newest", "الأحدث")}</option>
                    <option value="price-low">
                      {t("Price: low to high", "السعر: تصاعدي")}
                    </option>
                    <option value="price-high">
                      {t("Price: high to low", "السعر: تنازلي")}
                    </option>
                  </select>
                </label>
                <button
                  type="submit"
                  className="button button-outline button-small"
                >
                  {t("Sort", "ترتيب")}
                </button>
              </form>
            )}
          </div>
          {(q ||
            cat ||
            brandFilter ||
            condition ||
            stock ||
            shipping ||
            min !== undefined ||
            max !== undefined) && (
            <div className="filter-chips">
              {q && chip("q", q)}
              {cat && chip("category", localized(locale, cat.name, cat.nameAr))}
              {brandFilter && chip("brand", localized(locale, brandOptions.find((b) => b.slug === brandFilter)?.name ?? brandFilter, brandOptions.find((b) => b.slug === brandFilter)?.nameAr ?? brandFilter))}
              {condition &&
                itemCondition[condition as keyof typeof itemCondition] &&
                chip("condition", labelOf(locale, itemCondition, condition))}
              {stock &&
                stockLabel[stock as keyof typeof stockLabel] &&
                chip("stock", labelOf(locale, stockLabel, stock))}
              {shipping &&
                shippingLabel[shipping as keyof typeof shippingLabel] &&
                chip("shipping", labelOf(locale, shippingLabel, shipping))}
              {min !== undefined &&
                chip("min", `≥ ${money(min, brand.currency, locale)}`)}
              {max !== undefined &&
                chip("max", `≤ ${money(max, brand.currency, locale)}`)}
            </div>
          )}
          {items.length ? (
            <ProductGrid
              locale={locale}
              products={items}
              actor={actor}
              currency={brand.currency}
              favorites={saved}
              isFavorites={isFav}
            />
          ) : (
            <EmptyState
              icon={isFav ? <Heart size={27} /> : <Search size={26} />}
              title={
                isFav
                  ? t("Nothing saved yet", "لا إعلانات محفوظة بعد")
                  : t("No matching listings", "لا إعلانات مطابقة")
              }
              text={
                isFav
                  ? t(
                      "Tap the heart on any listing to keep it here.",
                      "اضغط على رمز القلب لحفظ أي إعلان هنا.",
                    )
                  : t(
                      "Try a different search or clear your filters.",
                      "جرّب بحثاً مختلفاً أو امسح التصفية.",
                    )
              }
            >
              <Link
                className="button button-dark"
                href={rootPath(locale, isFav || !any ? "/products" : url)}
              >
                {t("Browse products", "تصفّح المنتجات")}
                <DirectionArrow locale={locale} />
              </Link>
            </EmptyState>
          )}
          <Pagination
            locale={locale}
            current={page}
            total={total}
            path={url}
            params={params}
            pageSize={PAGE_SIZE}
          />
        </section>
      </div>
    </main>
  );
}
