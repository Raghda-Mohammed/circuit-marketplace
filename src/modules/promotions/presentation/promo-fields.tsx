"use client";
import { useState } from "react";
import { money, promoLabel, tr, type Locale } from "@/lib/market";
type Kind = keyof typeof promoLabel;
export function PromoFields({ locale, currency, initialKind, initialStore, initialProduct, initialPrice, stores, listings, fees, edit }: { locale: Locale; currency: string; initialKind?: Kind; initialStore?: string; initialProduct?: string | null; initialPrice?: number; stores: { id: string; name: string }[]; listings: { id: string; name: string; store: string }[]; fees: Record<Kind, number>; edit: boolean }) {
  const [kind, setKind] = useState<Kind>(initialKind ?? "offer"), [store, setStore] = useState(initialStore ?? "");
  const t = (a: string, b: string) => tr(locale, a, b);
  return <div className="promo-fields">
    {stores.length > 0 && !edit && <label className="field">{t("Storefront", "المتجر")}<select name="businessId" value={store} onChange={e => setStore(e.target.value)} required><option value="">{t("Select a storefront", "اختر متجراً")}</option>{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    {!edit && <label className="field">{t("Placement", "نوع الترويج")}<select name="kind" value={kind} onChange={e => setKind(e.target.value as Kind)}>{Object.entries(promoLabel).map(([k, p]) => <option key={k} value={k}>{t(p[0], p[1])}</option>)}</select></label>}
    {kind !== "banner" && <label className="field">{t("Listing", "الإعلان")}<select key={store} name="productId" defaultValue={initialProduct || ""} required><option value="">{t("Select a listing", "اختر إعلاناً")}</option>{listings.filter(p => p.store === store).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    {kind === "offer" && <label className="field">{t("Offer price", "سعر العرض")} ({currency})<input name="offerPrice" type="number" step="any" min={0} defaultValue={initialPrice} required/></label>}
    {kind === "banner" && <label className="field">{t("Banner artwork (optional)", "صورة الإعلان (اختيارية)")}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"/><small>JPEG / PNG / WebP · 4 MB</small></label>}
    {!edit && fees[kind] > 0 && <><p className="market-note">{t("Manual placement fee", "رسوم الترويج اليدوية")}: <strong>{money(fees[kind], currency, locale)}</strong></p><label className="field">{t("Transfer reference", "مرجع التحويل")}<input name="reference" minLength={3} maxLength={180} required/></label></>}
  </div>;
}
