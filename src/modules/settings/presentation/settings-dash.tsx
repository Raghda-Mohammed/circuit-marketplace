/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or } from "drizzle-orm";
import { Globe2, Palette, Search } from "lucide-react";
import { db } from "@/db";
import { audit, brands, businesses, categories, plans, products, reports, users } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { CategoryIcon } from "@/components/ui/icons";
import { validId } from "@/components/shared/dash-utils";
import { Area, Back, bounds, CheckField, DASH_SIZE, DashHead, DashPages, dashUrl, DeleteForm, EditLink, FileField, Input, NewLink, Panel, Save, Select, Status, Table, type Dash } from "@/components/ui/dashboard";
import { amountValue, dateText, imagePath, labelOf, localized, MONEY, money, statesLabel, tr } from "@/lib/market";
import { icons } from "@/modules/categories/domain/category-defaults";
import { reportReasonLabel, reportReasons, reportStatusLabel, reportStatuses } from "@/modules/reports/domain/report-labels";
import { otpAvailable } from "@/modules/auth/infrastructure/otp";
import { PRODUCT_VERSION, PRODUCT_VERSION_DISPLAY } from "@/config/version";
export function SettingsDash({ dash }: { dash: Dash }) {
  const { locale, brand } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const colors = [
    ["forest", t("Forest", "أخضر داكن")],
    ["olive", t("Olive", "زيتوني")],
    ["coral", t("Coral", "مرجاني")],
    ["ivory", t("Ivory", "عاجي")],
    ["parchment", t("Parchment", "رقّي")],
    ["graphite", t("Graphite", "غرافيت")],
  ] as const;
  return (
    <>
      <DashHead
        title={t("Marketplace settings", "إعدادات السوق")}
        note={t(
          "Brand, domain, legal text and billing rules belong to this independent installation.",
          "العلامة والنطاق والنصوص القانونية وقواعد الفوترة تخص هذا التثبيت المستقل.",
        )}
      />
      <Panel className="dash-edit">
        <ActionForm
          locale={locale}
          intent="settings.save"
          className="stack-form"
        >
          <div className="dash-form-group">
            <h3>
              <Palette size={17} />
              {t("Brand identity", "هوية العلامة")}
            </h3>
            <div className="field-grid">
              <Input
                name="brand"
                label={t("Marketplace name (English)", "اسم السوق بالإنجليزية")}
                value={brand.brand}
                required
                minLength={2}
                maxLength={60}
              />
              <Input
                name="brandAr"
                label={t("Marketplace name (Arabic)", "اسم السوق بالعربية")}
                value={brand.brandAr}
                dir="rtl"
                required
                minLength={2}
                maxLength={60}
              />
            </div>
            {brand.logoId && (
              <img className="edit-logo" src={imagePath(brand.logoId)} alt="" />
            )}
            <FileField
              name="logo"
              label={t("Marketplace logo", "شعار السوق")}
              hint="JPEG / PNG / WebP · 4 MB"
            />
            {brand.logoId && (
              <CheckField
                name="removeLogo"
                label={t("Remove custom logo", "إزالة الشعار المخصّص")}
              />
            )}
            <div className="settings-colors">
              {colors.map(([k, name]) => (
                <Input
                  key={k}
                  label={name}
                  name={k}
                  value={brand[k]}
                  type="color"
                />
              ))}
            </div>
          </div>
          <div className="dash-form-group">
            <h3>
              <Globe2 size={17} />
              {t("Domain and region", "النطاق والمنطقة")}
            </h3>
            <Input
              name="domain"
              label={t("Canonical domain", "النطاق الأساسي")}
              value={brand.domain}
              maxLength={254}
              dir="ltr"
              placeholder="shop.example.com"
              hint={t(
                "Configure DNS and HTTPS on your hosting platform first.",
                "اضبط DNS وHTTPS لدى الاستضافة أولاً.",
              )}
            />
            <div className="field-grid">
              <Select
                name="defaultLocale"
                label={t("Default language", "اللغة الافتراضية")}
                choices={[
                  ["en", "English"],
                  ["ar", "العربية"],
                ]}
                value={brand.defaultLocale}
              />
              <Select
                name="currency"
                label={t("Currency", "العملة")}
                choices={MONEY.map((c) => [c, c] as const)}
                value={brand.currency}
              />
            </div>
            <CheckField
              name="confirmCurrency"
              label={t(
                `Confirm currency change (current: ${brand.currency}). Stored plan prices and fees keep the same numeric amounts in the new currency; no exchange-rate conversion is applied, and the change is blocked once real listings, payments, or subscriptions exist.`,
                `تأكيد تغيير العملة (الحالية: ${brand.currency}). تحتفظ أسعار الباقات والرسوم بالقيم الرقمية نفسها بالعملة الجديدة دون تحويل بسعر صرف، ويُمنع التغيير بعد وجود إعلانات أو مدفوعات أو اشتراكات فعلية.`,
              )}
            />
            <div className="field-grid">
              <Input
                name="email"
                label={t("Support email", "بريد الدعم")}
                type="email"
                value={brand.email}
                dir="ltr"
              />
              <Input
                name="phone"
                label={t("Support phone", "هاتف الدعم")}
                type="tel"
                value={brand.phone}
                dir="ltr"
                maxLength={30}
              />
              <Input
                name="whatsapp"
                label={t("Support WhatsApp", "واتساب الدعم")}
                type="tel"
                value={brand.whatsapp}
                dir="ltr"
                maxLength={30}
              />
            </div>
          </div>
          <div className="dash-form-group">
            <h3>
              {t(
                "Manual billing and placement fees",
                "الفوترة اليدوية ورسوم الترويج",
              )}
            </h3>
            <div className="field-grid">
              <Area
                name="paymentInstructions"
                value={brand.paymentInstructions}
                label={t(
                  "Payment instructions (English)",
                  "تعليمات الدفع بالإنجليزية",
                )}
                max={4000}
              />
              <Area
                name="paymentInstructionsAr"
                value={brand.paymentInstructionsAr}
                label={t(
                  "Payment instructions (Arabic)",
                  "تعليمات الدفع بالعربية",
                )}
                dir="rtl"
                max={4000}
              />
            </div>
            <div className="field-grid">
              <Input
                name="sponsoredFee"
                type="number"
                min={0}
                step="any"
                required
                value={amountValue(brand.sponsoredFee, brand.currency)}
                label={t("Sponsored product fee", "رسوم المنتج المموّل")}
              />
              <Input
                name="bannerFee"
                type="number"
                min={0}
                step="any"
                required
                value={amountValue(brand.bannerFee, brand.currency)}
                label={t("Homepage banner fee", "رسوم إعلان الصفحة الرئيسية")}
              />
              <Input
                name="offerFee"
                type="number"
                min={0}
                step="any"
                required
                value={amountValue(brand.offerFee, brand.currency)}
                label={t("Special offer fee", "رسوم العرض الخاص")}
              />
            </div>
            <Input
              name="bannerSlots"
              type="number"
              min={1}
              max={12}
              required
              value={brand.bannerSlots}
              label={t(
                "Homepage banner inventory (simultaneous slots)",
                "مخزون إعلانات الصفحة الرئيسية (الخانات المتزامنة)",
              )}
              hint={t(
                "Approval is refused when every slot is taken for any part of the requested dates.",
                "يُرفض الاعتماد عندما تكون كل الخانات محجوزة في أي جزء من الفترة المطلوبة.",
              )}
            />
          </div>
          <div className="dash-form-group">
            <h3>
              {t(
                "Seller onboarding and abuse controls",
                "تسجيل البائعين وضوابط إساءة الاستخدام",
              )}
            </h3>
            <CheckField
              name="storeApproval"
              checked={brand.storeApproval}
              label={t(
                "New storefronts need administrator approval before they become visible",
                "تحتاج المتاجر الجديدة إلى اعتماد المدير قبل ظهورها",
              )}
            />
            <div className="field-grid">
              <Select
                name="phoneVerification"
                label={t("Seller phone verification", "التحقق من هاتف البائع")}
                value={brand.phoneVerification}
                choices={[
                  ["off", t("Not required", "غير مطلوب")],
                  [
                    "required",
                    otpAvailable()
                      ? t(
                          "Required before a storefront goes live",
                          "مطلوب قبل تفعيل المتجر",
                        )
                      : t(
                          "Required (needs an OTP provider — not configured)",
                          "مطلوب (يحتاج مزوّد رموز — غير مضبوط)",
                        ),
                  ],
                ]}
              />
              <Input
                name="dailyStoreLimit"
                type="number"
                min={1}
                max={10000}
                required
                value={brand.dailyStoreLimit}
                label={t(
                  "Maximum new self-service storefronts per 24 hours",
                  "الحد الأقصى للمتاجر الجديدة الذاتية خلال ٢٤ ساعة",
                )}
              />
            </div>
            <Input
              name="storeMediaQuotaMb"
              type="number"
              min={1}
              max={5000}
              required
              value={brand.storeMediaQuotaMb}
              label={t(
                "Photo storage quota per storefront (MB)",
                "حصة تخزين الصور لكل متجر (ميغابايت)",
              )}
              hint={t(
                "Each account phone can own one storefront. Uploads are limited to 4 MB per photo and 200 photos per storefront per day.",
                "يمكن لكل هاتف حساب امتلاك متجر واحد. الرفع محدود بـ ٤ ميغابايت للصورة و٢٠٠ صورة لكل متجر يومياً.",
              )}
            />
            {!otpAvailable() && (
              <p className="dash-legal">
                {t(
                  "No text-message provider is configured (OTP_PROVIDER), so phone verification and self-service password reset are unavailable. Administrator approval and manual phone verification remain available.",
                  "لا يوجد مزوّد رسائل نصية مضبوط (OTP_PROVIDER)، لذا التحقق من الهاتف وإعادة التعيين الذاتية غير متاحين. يبقى اعتماد المدير والتوثيق اليدوي متاحين.",
                )}
              </p>
            )}
          </div>
          <div className="dash-form-group">
            <h3>{t("Legal pages", "الصفحات القانونية")}</h3>
            <div className="field-grid">
              <Area
                name="terms"
                value={brand.terms}
                max={18000}
                label={t("Terms (English)", "الشروط بالإنجليزية")}
              />
              <Area
                name="termsAr"
                value={brand.termsAr}
                dir="rtl"
                max={18000}
                label={t("Terms (Arabic)", "الشروط بالعربية")}
              />
              <Area
                name="privacy"
                value={brand.privacy}
                max={18000}
                label={t("Privacy (English)", "الخصوصية بالإنجليزية")}
              />
              <Area
                name="privacyAr"
                value={brand.privacyAr}
                dir="rtl"
                max={18000}
                label={t("Privacy (Arabic)", "الخصوصية بالعربية")}
              />
            </div>
          </div>
          <div>
            <Save locale={locale} />
          </div>
        </ActionForm>
      </Panel>
      <Panel
        title={t("Software release", "إصدار البرنامج")}
        note={t(
          `${PRODUCT_VERSION_DISPLAY} · Independent installation`,
          `${PRODUCT_VERSION_DISPLAY} · تثبيت مستقل`,
        )}
      >
        <p className="dash-legal">
          {t(
            "Software licensing and updates are handled by the installation owner or contracted hosting operator, not through seller payments. No external license service is contacted.",
            "يتولى مالك التثبيت أو مشغّل الاستضافة المتعاقد معه إدارة ترخيص البرنامج وتحديثاته، وليس عبر مدفوعات البائعين. لا يتصل البرنامج بخدمة تراخيص خارجية.",
          )}
        </p>
        <dl className="payment-facts">
          <div>
            <dt>{t("Installation identity", "معرّف التثبيت")}</dt>
            <dd>
              <bdi>{brand.installationId}</bdi>
            </dd>
          </div>
          <div>
            <dt>{t("Release", "الإصدار")}</dt>
            <dd>
              <bdi>{PRODUCT_VERSION}</bdi>
            </dd>
          </div>
          <div>
            <dt>{t("Installed", "تاريخ التثبيت")}</dt>
            <dd>
              {brand.installedAt ? dateText(brand.installedAt, locale) : "—"}
            </dd>
          </div>
        </dl>
        <p className="dash-legal">
          {t(
            "Record this identity in the installation handover notes. It identifies this buyer’s independent installation; it is not a license key or a credential.",
            "سجّل هذا المعرّف في ملاحظات تسليم التثبيت. يميّز هذا المعرّف هذا التثبيت المستقل؛ ولا يُعدّ مفتاح ترخيص أو بيانات اعتماديّة.",
          )}
        </p>
      </Panel>
    </>
  );
}
