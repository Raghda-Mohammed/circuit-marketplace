 
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { CalendarDays, Megaphone, Package, ReceiptText } from "lucide-react";
import { db } from "@/db";
import { businesses, payments, plans, products, promotions } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { DirectionArrow } from "@/components/ui/icons";
import { validId } from "@/components/shared/dash-utils";
import { Area, Back, bounds, DASH_SIZE, DashHead, DashPages, dashUrl, DeleteForm, EditLink, Input, NewLink, Panel, Save, Select, Status, Table, type Dash } from "@/components/ui/dashboard";
import { PromoFields } from "@/modules/promotions/presentation/promo-fields";
import { currentPlan } from "@/modules/payments/infrastructure/plan.repository";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";
import type { StoreRow } from "@/components/shared/dash-utils";
import { amountValue, dateText, imagePath, labelOf, localized, money, promoLabel, statesLabel, tr } from "@/lib/market";
export async function BillingDash({
  dash,
  store,
}: {
  dash: Dash;
  store: StoreRow;
}) {
  const { locale, brand } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const [tier, available, pending, [active]] = await Promise.all([
    currentPlan(db, store.id),
    db
      .select()
      .from(plans)
      .where(eq(plans.enabled, true))
      .orderBy(asc(plans.position)),
    db
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.businessId, store.id),
          eq(payments.status, "pending"),
          eq(payments.kind, "subscription"),
        ),
      )
      .limit(1),
    db
      .select({ n: count() })
      .from(products)
      .where(
        and(eq(products.businessId, store.id), eq(products.status, "active")),
      ),
  ]);
  const directions =
    localized(locale, brand.paymentInstructions, brand.paymentInstructionsAr) ||
    brand.paymentInstructionsAr;
  return (
    <>
      <DashHead
        title={t("Subscription", "الاشتراك")}
        note={t(
          "Your seller plan controls the number of published listings. It is separate from the operator’s software license.",
          "تحدّد باقة البائع عدد الإعلانات المنشورة، وهي منفصلة عن ترخيص البرنامج للمشغّل.",
        )}
      >
        <Link
          href={dashUrl(locale, "payments")}
          className="button button-outline"
        >
          <ReceiptText size={17} />
          {t("Payment history", "سجل المدفوعات")}
        </Link>
      </DashHead>
      <Panel title={t("Current plan", "الباقة الحالية")}>
        <div className="plan-usage">
          <strong>{localized(locale, tier.name, tier.nameAr)}</strong>
          <small>
            {t(
              `${active.n} active listings of ${tier.limit} allowed`,
              `${active.n} إعلانات نشطة من ${tier.limit} متاحاً`,
            )}
          </small>
          <progress
            value={Math.min(active.n, tier.limit)}
            max={tier.limit || 1}
          />
          <span>
            {tier.expiresAt
              ? `${t("Expires", "ينتهي")} ${dateText(tier.expiresAt, locale)}`
              : t("Free plan does not expire.", "الباقة المجانية لا تنتهي.")}
          </span>
        </div>
      </Panel>
      <Panel
        title={t("Manual payment instructions", "تعليمات الدفع اليدوي")}
        note={t(
          "Confirm the amount and transfer details before paying. The marketplace does not charge your card or initiate a transfer.",
          "تحقّق من المبلغ وبيانات التحويل قبل الدفع. لا تخصم المنصة مبلغاً من بطاقتك ولا تبدأ التحويل.",
        )}
      >
        <p className="market-note long-copy">
          {directions ||
            t(
              "The operator has not configured transfer details. Contact the marketplace before sending any funds.",
              "لم يضبط المشغّل تفاصيل التحويل. تواصل مع إدارة السوق قبل إرسال أي مبالغ.",
            )}
        </p>
        {pending.length > 0 && (
          <p className="form-message ok">
            {t(
              "A plan request is awaiting review. See your payment history for details.",
              "طلب الاشتراك قيد المراجعة. راجع سجل الدفع للتفاصيل.",
            )}
          </p>
        )}
      </Panel>
      <Panel title={t("Available plans", "الباقات المتاحة")}>
        <div className="desk-plans">
          {available.map((p) => (
            <article
              key={p.id}
              className={`plan-card ${p.key === tier.key ? "current" : ""}`}
            >
              <h2>{localized(locale, p.name, p.nameAr)}</h2>
              <strong>{money(p.price, brand.currency, locale)}</strong>
              <p>
                {p.key === "free"
                  ? t("No expiry", "دون انتهاء")
                  : t(
                      `For ${p.durationDays} days`,
                      `لمدة ${p.durationDays} يوماً`,
                    )}
              </p>
              <div>
                <Package size={16} />
                {t(
                  `${p.productLimit} active listings`,
                  `${p.productLimit} إعلانات نشطة`,
                )}
              </div>
              {p.key === "free" ? (
                <small className="muted">
                  {t("Automatic fallback", "الخيار الافتراضي التلقائي")}
                </small>
              ) : !pending.length &&
                (!p.price || directions) &&
                store.status === "active" ? (
                <ActionForm locale={locale} intent="payment.request">
                  <input type="hidden" name="planId" value={p.id} />
                  {p.price > 0 && (
                    <Input
                      name="reference"
                      label={t("Transfer reference", "مرجع التحويل")}
                      required
                      minLength={3}
                      maxLength={180}
                    />
                  )}
                  <Save locale={locale}>
                    {tier.key === p.key
                      ? t("Request renewal", "اطلب التجديد")
                      : t("Submit for review", "أرسل للمراجعة")}
                  </Save>
                </ActionForm>
              ) : (
                <small className="muted">
                  {pending.length
                    ? t(
                        "Wait for your pending request.",
                        "انتظر مراجعة طلبك المعلق.",
                      )
                    : t(
                        "Requests are currently unavailable.",
                        "الطلبات غير متاحة حالياً.",
                      )}
                </small>
              )}
            </article>
          ))}
        </div>
      </Panel>
    </>
  );
}
