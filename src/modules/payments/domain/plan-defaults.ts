import { toMinor } from "@/lib/market";

export const planDefaults = [
  { key: "free", name: "Free", nameAr: "مجانية", price: 0, productLimit: 3, imageLimit: 1, durationDays: 30, position: 1 },
  { key: "starter", name: "Starter", nameAr: "انطلاقة", price: 49, productLimit: 30, imageLimit: 3, durationDays: 30, position: 2 },
  { key: "business", name: "Business", nameAr: "أعمال", price: 119, productLimit: 100, imageLimit: 3, durationDays: 30, position: 3 },
  { key: "professional", name: "Professional", nameAr: "احترافية", price: 199, productLimit: 150, imageLimit: 3, durationDays: 30, position: 4 },
];
export const planRows = (currency: string) => planDefaults.map(p => ({ ...p, price: toMinor(p.price, currency) }));
/** Default placement fees in MAJOR units; converted per currency at installation. */
export const feeDefaults = { sponsored: 79, banner: 149, offer: 0 };
export const feeRows = (currency: string) => ({ sponsoredFee: toMinor(feeDefaults.sponsored, currency), bannerFee: toMinor(feeDefaults.banner, currency), offerFee: toMinor(feeDefaults.offer, currency) });
