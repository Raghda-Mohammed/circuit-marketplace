export type Locale = "en" | "ar";
export const tr = (locale: Locale, en: string, ar: string) => locale === "ar" ? ar : en;
export const localized = (locale: Locale, en: string, ar?: string | null) => locale === "ar" && ar ? ar : en;
export const rootPath = (locale: Locale, path = "/") => `/${locale}${path === "/" ? "" : path}`;
export const imagePath = (id?: string | null, asset?: string | null) => id ? `/api/media/${id}` : asset || undefined;
export const MONEY = ["AED", "SAR", "QAR", "KWD", "BHD", "OMR", "JOD", "EGP", "IQD", "LYD", "TND", "MAD", "DZD", "LBP", "TRY", "USD", "EUR", "GBP", "INR", "PKR", "CAD", "AUD", "CHF"] as const;
export type Currency = (typeof MONEY)[number];
/** ISO 4217 minor-unit exponents. Three-decimal currencies store 1000 minor units per major unit. */
export const THREE_DECIMAL = ["JOD", "KWD", "BHD", "OMR", "IQD", "LYD", "TND"] as const;
export const currencyDigits = (currency: string) => (THREE_DECIMAL as readonly string[]).includes(currency) ? 3 : 2;
/** Convert a major-unit amount (e.g. 49) to stored minor units for the given currency. */
export const toMinor = (major: number, currency: string) => Math.round(major * 10 ** currencyDigits(currency));
/** Keep the same numeric major-unit amount when the installation currency changes (49.00 AED → 49.000 JOD). Never a market conversion. */
export const rescaleMinor = (amount: number, from: string, to: string) => Math.round(amount * 10 ** (currencyDigits(to) - currencyDigits(from)));
export const money = (amount: number, currency: string, lang: Locale) => {
  const unit = 10 ** currencyDigits(currency);
  const value = new Intl.NumberFormat(lang === "ar" ? "ar-AE" : "en-GB", { minimumFractionDigits: 0, maximumFractionDigits: currencyDigits(currency) }).format(amount / unit);
  return lang === "ar" ? `${value} ${currency}` : `${currency} ${value}`;
};
export const amountValue = (amount: number, currency: string) => amount / (10 ** currencyDigits(currency));
export const dateText = (value: Date, locale: Locale) => new Intl.DateTimeFormat(locale === "ar" ? "ar-AE" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(value);
export const itemCondition = { new: ["New", "جديد"], like_new: ["Like new", "كالجديد"], used: ["Used", "مستعمل"], refurbished: ["Refurbished", "مجدّد"] } as const;
export const stockLabel = { in_stock: ["In stock", "متوفر"], limited: ["Limited stock", "كمية محدودة"], out_of_stock: ["Out of stock", "تم نفاذ الكمية"] } as const;
export const shippingLabel = { available: ["Shipping available", "الشحن متوفر"], not_available: ["Shipping not available", "الشحن غير متوفر"] } as const;
export const promoLabel = { sponsored: ["Sponsored product", "منتج مموّل"], banner: ["Homepage banner", "إعلان الصفحة الرئيسية"], offer: ["Special offer", "عرض خاص"] } as const;
export const statesLabel: Record<string, readonly [string, string]> = { active: ["Active", "نشط"], suspended: ["Suspended", "موقوف"], draft: ["Draft", "مسودة"], hidden: ["Moderated", "محجوب"], pending: ["Pending review", "قيد المراجعة"], approved: ["Approved", "معتمد"], rejected: ["Rejected", "مرفوض"], cancelled: ["Cancelled", "ملغى"], refunded: ["Refunded", "مستردّ"], open: ["Open", "مفتوح"], resolved: ["Resolved", "تم الحل"], dismissed: ["Dismissed", "مستبعد"], new: ["New", "جديد"], under_review: ["Under review", "قيد المراجعة"], admin: ["Super Admin", "مدير عام"], seller: ["Seller", "بائع"], customer: ["Customer", "متسوّق"], enabled: ["Enabled", "مفعّل"], disabled: ["Disabled", "معطّل"] };
export const labelOf = (lang: Locale, map: Record<string, readonly [string, string]>, key: string) => map[key]?.[lang === "ar" ? 1 : 0] || key;
export const PAGE_SIZE = 24;
export const cleanSlug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u0621-\u064A]+/g, "-").replace(/^-|-$/g, "").slice(0, 70).replace(/-$/, "");
