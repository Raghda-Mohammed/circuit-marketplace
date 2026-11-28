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
import { ActionForm } from "@/components/ui/action-form";
import { Area, Save } from "@/components/ui/dashboard";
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

export function Contacts({
  locale,
  product,
  phone,
  whatsapp,
  demo,
}: {
  locale: Locale;
  product?: string;
  phone: string;
  whatsapp: string;
  demo: boolean;
}) {
  if (demo)
    return (
      <p className="market-note">
        {tr(
          locale,
          "Demo storefront. This listing is an example and is not for sale.",
          "متجر تجريبي. هذا إعلان نموذجي وغير متاح للبيع.",
        )}
      </p>
    );
  if (!phone && !whatsapp)
    return (
      <p className="market-note">
        {tr(
          locale,
          "This store hasn’t published contact details yet.",
          "لم ينشر هذا المتجر تفاصيل التواصل بعد.",
        )}
      </p>
    );
  return (
    <div className="contact-actions">
      {whatsapp && (
        <ContactLink
          product={product}
          kind="whatsapp"
          className="button button-dark"
          href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`}
        >
          <MessageCircle size={18} />
          {tr(locale, "WhatsApp seller", "تواصل عبر واتساب")}
        </ContactLink>
      )}
      {phone && (
        <ContactLink
          product={product}
          kind="phone"
          className="button button-outline"
          href={`tel:${phone}`}
        >
          <Phone size={17} />
          {tr(locale, "Call seller", "اتصل بالبائع")}
        </ContactLink>
      )}
    </div>
  );
}

function BuyNowBox({
  locale,
  brand,
  product,
  isOwner,
}: {
  locale: Locale;
  brand: Brand;
  product: {
    id: string;
    slug: string;
    title: string;
    titleAr: string;
    price: number;
    oldPrice: number | null;
    code: string;
    offerPrice: number | null;
    condition: "new" | "like_new" | "used" | "refurbished";
    phone: string;
    whatsapp: string;
    demo: boolean;
  };
  isOwner: boolean;
}) {
  const t = (en: string, ar: string) => tr(locale, en, ar);
  if (isOwner)
    return (
      <p className="market-note">
        {t(
          "This is your own listing, so buying is disabled here. Share it instead.",
          "هذا إعلانك، لذا تم تعطيل الشراء هنا. شاركه بدلاً من ذلك.",
        )}
      </p>
    );
  // There is no cart or checkout: Buy Now opens a direct conversation with the seller. Nothing is ordered, charged or reserved.
  if (product.demo) return null;
  const title = localized(locale, product.title, product.titleAr);
  const priceText = money(
    product.offerPrice ?? product.price,
    brand.currency,
    locale,
  );
  const conditionText = labelOf(locale, itemCondition, product.condition);
  const path = rootPath(locale, `/products/${product.slug}`);
  const base = brand.domain
    ? `https://${brand.domain}`
    : (process.env.PUBLIC_ORIGIN ?? "").replace(/\/$/, "");
  const link = `${base}${path}`;
  const message =
    locale === "ar"
      ? `\u0645\u0631\u062d\u0628\u0627\u064b\u060c \u0623\u0631\u063a\u0628 \u0628\u0634\u0631\u0627\u0621 "${title}" (${conditionText}) \u0628\u0633\u0639\u0631 ${priceText} \u0639\u0628\u0631 ${link}`
      : `Hello, I would like to buy "${title}" (${conditionText}) listed at ${priceText}. ${link}`;
  const digits = product.whatsapp.replace(/\D/g, "");
  if (/^\d{7,15}$/.test(digits))
    return (
      <div className="buy-now">
        <ContactLink
          product={product.id}
          kind="whatsapp"
          className="button button-dark buy-now-button"
          href={`https://wa.me/${digits}?text=${encodeURIComponent(message)}`}
        >
          <MessageCircle size={18} />
          {t("Buy Now", "شراء الآن")}
        </ContactLink>
        <small>
          {t(
            "No online checkout: this opens a WhatsApp chat with the seller. Nothing is ordered or charged.",
            "لا يوجد دفع إلكتروني: سيؤدي هذا إلى فتح محادثة واتساب مع البائع. لن يتم طلب أو خصم أي مبلغ.",
          )}
        </small>
      </div>
    );
  if (product.phone.trim())
    return (
      <div className="buy-now">
        <ContactLink
          product={product.id}
          kind="phone"
          className="button button-dark buy-now-button"
          href={`tel:${product.phone.trim()}`}
        >
          <Phone size={17} />
          {t("Buy Now — call seller", "اشترِ الآن — اتصل بالبائع")}
        </ContactLink>
        <small>
          {t(
            "No online checkout: this calls the seller directly. Nothing is ordered or charged.",
            "لا يوجد دفع إلكتروني: سيؤدي هذا إلى الاتصال بالبائع مباشرة. لن يتم طلب أو خصم أي مبلغ.",
          )}
        </small>
      </div>
    );
  return (
    <p className="market-note">
      {t(
        "This seller has not published a contact method, so buying is not available for this listing.",
        "لم ينشر هذا البائع وسيلة تواصل، لذا لا يتوفر الشراء لهذا الإعلان.",
      )}
    </p>
  );
}

export async function ProductPage({
  locale,
  brand,
  actor,
  slug,
}: MarketPage & { slug: string }) {
  const p = await getProduct(slug);
  if (!p) notFound();
  const t = (en: string, ar: string) => tr(locale, en, ar);
  const title = localized(locale, p.title, p.titleAr),
    storeName = localized(locale, p.businessName, p.businessNameAr),
    url = rootPath(locale, `/products/${p.slug}`);
  const related = await listProducts({
    category: p.categorySlug,
    limit: 4,
    exclude: p.id,
  });
  const saved = await savedIds(actor?.id, [p.id, ...related.map((r) => r.id)]);
  const specs = localized(locale, p.specs, p.specsAr)
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <main className="frame interior" id="main-content">
      <TrackView id={p.id} />
      <Breadcrumb
        locale={locale}
        parts={[
          {
            title: t("Products", "المنتجات"),
            href: rootPath(locale, "/products"),
          },
          {
            title: localized(locale, p.category, p.categoryAr),
            href: rootPath(locale, `/products?category=${p.categorySlug}`),
          },
          { title },
        ]}
      />
      <div className="detail-layout">
        <Gallery title={title} photos={p.photos} locale={locale} />
        <div className="detail-copy">
          <div className="detail-tags">
            {(p.sponsored || p.offerPrice !== null) && (
              <span
                className={`listing-badge ${p.sponsored ? "sponsored" : "offer"}`}
              >
                <Tag size={13} />
                {p.sponsored
                  ? t("Sponsored", "مموّل")
                  : t("Special offer", "عرض خاص")}
              </span>
            )}
            <span className={`stock-badge ${p.stock}`}>
              {labelOf(locale, stockLabel, p.stock)}
            </span>
            <span className="stock-badge neutral">
              {labelOf(locale, itemCondition, p.condition)}
            </span>
            <span className="stock-badge neutral">
              {labelOf(locale, shippingLabel, p.shipping)}
            </span>
          </div>
          <h1>{title}</h1>
          {p.code && (
            <p className="muted">
              {tr(locale, "Product code", "كود المنتج")}: {p.code}
            </p>
          )}
          <div className="detail-price">
            <strong>
              {money(p.offerPrice ?? p.price, brand.currency, locale)}
            </strong>
            {(p.offerPrice !== null || p.oldPrice !== null) && (
              <del>{money(p.oldPrice ?? p.price, brand.currency, locale)}</del>
            )}
          </div>
          <p className="detail-description">
            {localized(locale, p.description, p.descriptionAr)}
          </p>
          <div className="store-box">
            <Link
              href={rootPath(locale, `/stores/${p.businessSlug}`)}
              className="store-box-link"
            >
              <span className="store-avatar">
                {p.storeLogo ? (
                  <img src={imagePath(p.storeLogo)} alt="" />
                ) : (
                  <Store size={22} />
                )}
              </span>
              <span>
                <small>{t("Listed by", "متوفر لدى")}</small>
                <strong>
                  {storeName}{" "}
                  {p.verified && <BadgeCheck size={17} className="verified" />}
                </strong>
                {p.city && <span>{localized(locale, p.city, p.cityAr)}</span>}
              </span>
              <DirectionArrow locale={locale} diagonal />
            </Link>
            <Contacts
              locale={locale}
              product={p.id}
              phone={p.phone}
              whatsapp={p.whatsapp}
              demo={p.demo}
            />
            <BuyNowBox
              locale={locale}
              brand={brand}
              product={p}
              isOwner={!!actor && actor.id === p.ownerId}
            />
            {!p.demo && !(actor && actor.id === p.ownerId) &&
              (actor ? (
                <ActionForm
                  locale={locale}
                  intent="purchase.request"
                  className="dash-form"
                >
                  <input type="hidden" name="id" value={p.id} />
                  <Area
                    name="note"
                    label={t("A note to the seller (optional)", "ملاحظة للبائع (اختياري)")}
                    rows={2}
                    max={500}
                  />
                  <Save locale={locale}>
                    {t("Send a purchase request", "أرسل طلب شراء")}
                  </Save>
                  <small>
                    {t(
                      "The seller and the marketplace team are notified, and the seller receives your WhatsApp number to contact you.",
                      "يُبلَّغ البائع وفريق السوق، ويتلقى البائع رقم واتساب الخاص بك للتواصل معك.",
                    )}
                  </small>
                </ActionForm>
              ) : (
                <p className="market-note">
                  <Link
                    className="text-link"
                    href={`${rootPath(locale, "/auth/sign-in")}?next=${encodeURIComponent(url)}`}
                  >
                    {t(
                      "Sign in to send a purchase request to the seller.",
                      "سجّل الدخول لإرسال طلب شراء إلى البائع.",
                    )}
                  </Link>
                </p>
              ))}
          </div>
          <div className="detail-actions">
            <FavoriteButton
              locale={locale}
              id={p.id}
              initial={saved.has(p.id)}
              signedIn={!!actor}
              returnTo={url}
              label
            />
            <ShareButton locale={locale} title={title} />
          </div>
          <ReportBox
            locale={locale}
            id={p.id}
            signedIn={!!actor}
            returnTo={url}
          />
        </div>
      </div>
      {specs.length > 0 && (
        <section className="specs">
          <SectionHead
            locale={locale}
            title={t("Specifications", "المواصفات")}
          />
          <ul>
            {specs.map((s, i) => (
              <li key={i}>
                <span />
                <bdi>{s}</bdi>
              </li>
            ))}
          </ul>
        </section>
      )}
      {related.length > 0 && (
        <section className="related">
          <SectionHead
            locale={locale}
            eyebrow={t("KEEP EXPLORING", "واصل الاستكشاف")}
            title={t("More like this", "منتجات مشابهة")}
          />
          <ProductGrid
            products={related}
            currency={brand.currency}
            locale={locale}
            actor={actor}
            favorites={saved}
          />
        </section>
      )}
    </main>
  );
}
