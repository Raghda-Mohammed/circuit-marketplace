 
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

export function InfoPage({
  locale,
  brand,
  mode,
}: MarketPage & { mode: "terms" | "privacy" | "contact" }) {
  const t = (en: string, ar: string) => tr(locale, en, ar),
    name = localized(locale, brand.brand, brand.brandAr);
  const title =
    mode === "terms"
      ? t("Terms of use", "شروط الاستخدام")
      : mode === "privacy"
        ? t("Privacy", "الخصوصية")
        : t("Help & contact", "المساعدة والتواصل");
  const copy =
    mode === "terms"
      ? localized(locale, brand.terms, brand.termsAr) ||
        t(
          "This site connects customers with independent sellers. The marketplace does not take orders or handle the purchase of listed goods. Confirm the condition, price, warranty and delivery arrangements directly with the seller before paying. Use the report control on a listing to flag a concern.",
          "يربط هذا الموقع المشترين بالبائعين المستقلين. لا تعالج المنصة طلبات الشراء أو مدفوعات السلع المعروضة. تحقّق من الحالة والسعر والضمان والتسليم مباشرة مع البائع قبل الدفع. يمكنك استخدام زر الإبلاغ في صفحة الإعلان.",
        )
      : localized(locale, brand.privacy, brand.privacyAr) ||
        t(
          "Account data and favorites are stored in this marketplace’s own database. Listing views and contact clicks are counted for marketplace analytics. Storefront contact details are public only when the business supplies them. This marketplace uses a session cookie to keep you signed in.",
          "تُخزّن بيانات الحساب والمفضلة في قاعدة بيانات هذا السوق المستقلة. تُحصى مشاهدات الإعلانات ونقرات التواصل لأغراض التحليل. تُنشر تفاصيل تواصل المتجر فقط عندما يضيفها صاحبه. يستخدم السوق ملف تعريف ارتباط لإبقاء تسجيل الدخول نشطاً.",
        );
  return (
    <main className="frame interior" id="main-content">
      <Breadcrumb locale={locale} parts={[{ title }]} />
      <div className="catalog-heading">
        <p className="eyebrow">
          <i />
          {name}
        </p>
        <h1>{title}</h1>
      </div>
      <div className="info-panel">
        {mode !== "contact" ? (
          <p className="long-copy">{copy}</p>
        ) : (
          <>
            <h2>
              <CircleHelp size={23} />
              {t("How can we help?", "كيف يمكننا مساعدتك؟")}
            </h2>
            <p>
              {t(
                "For a product, contact the seller from its listing. To flag a listing, use the report link on the product page.",
                "للاستفسار عن منتج، تواصل مع البائع من صفحة الإعلان. للإبلاغ، استخدم رابط الإبلاغ عن الإعلان.",
              )}
            </p>
            <div className="contact-actions">
              {brand.email && (
                <a
                  className="button button-outline"
                  href={`mailto:${brand.email}`}
                >
                  <Mail size={17} />
                  {brand.email}
                </a>
              )}
              {brand.phone && (
                <a
                  className="button button-outline"
                  href={`tel:${brand.phone}`}
                >
                  <Phone size={17} />
                  <bdi>{brand.phone}</bdi>
                </a>
              )}
              {!brand.email && !brand.phone && (
                <p className="market-note">
                  {t(
                    "Marketplace support details have not been configured.",
                    "لم تُضبط بيانات دعم السوق بعد.",
                  )}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
