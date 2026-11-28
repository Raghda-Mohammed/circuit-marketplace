 
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { CalendarDays, Megaphone, Package, ReceiptText } from "lucide-react";
import { db } from "@/db";
import { businesses, payments, plans, products, promotions } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { DirectionArrow } from "@/components/ui/icons";
import { validId, type StoreRow } from "@/components/shared/dash-utils";
import { Area, Back, bounds, DASH_SIZE, DashHead, DashPages, dashUrl, DeleteForm, EditLink, Input, NewLink, Panel, Save, Select, Status, Table, type Dash } from "@/components/ui/dashboard";
import { PromoFields } from "@/modules/promotions/presentation/promo-fields";
import { currentPlan } from "@/modules/payments/infrastructure/plan.repository";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";
import { amountValue, dateText, imagePath, labelOf, localized, money, promoLabel, statesLabel, tr } from "@/lib/market";
export async function PaymentsDash({
  dash,
  store,
  id,
}: {
  dash: Dash;
  store: StoreRow | null;
  id?: string;
}) {
  const { locale, actor, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b),
    admin = actor.role === "admin";
  if (id) {
    if (!validId(id)) notFound();
    const [p] = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.id, id),
          store ? eq(payments.businessId, store.id) : undefined,
        ),
      )
      .limit(1);
    if (!p) notFound();
    return (
      <>
        <Back
          locale={locale}
          to="payments"
          label={t("Payments", "المدفوعات")}
        />
        <DashHead
          title={p.label}
          note={t("Manual payment request", "طلب دفع يدوي")}
        >
          <Status locale={locale} status={p.status} />
        </DashHead>
        <Panel title={t("Transfer details", "تفاصيل التحويل")}>
          <dl className="payment-facts">
            <div>
              <dt>{t("Amount", "المبلغ")}</dt>
              <dd>{money(p.amount, p.currency, locale)}</dd>
            </div>
            <div>
              <dt>{t("Storefront", "المتجر")}</dt>
              <dd>{p.businessName}</dd>
            </div>
            <div>
              <dt>{t("Reference", "المرجع")}</dt>
              <dd>
                <bdi>{p.reference}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t("Submitted", "تاريخ الإرسال")}</dt>
              <dd>{dateText(p.createdAt, locale)}</dd>
            </div>
            {p.reviewedAt && (
              <div>
                <dt>{t("Reviewed", "تاريخ المراجعة")}</dt>
                <dd>{dateText(p.reviewedAt, locale)}</dd>
              </div>
            )}
            {p.note && (
              <div>
                <dt>{t("Review note", "ملاحظة المراجعة")}</dt>
                <dd className="long-copy">{p.note}</dd>
              </div>
            )}
          </dl>
          {p.status === "pending" && (
            <div className="danger-line">
              {admin ? (
                <>
                  <p className="market-note">
                    {t(
                      "Verify the actual transfer in your bank account before approving. This action records your decision; it does not process or refund money.",
                      "تحقّق من التحويل الفعلي في حسابك البنكي قبل الاعتماد. يسجّل هذا الإجراء قرارك ولا يعالج أو يرد الأموال.",
                    )}
                  </p>
                  <div className="decision-forms">
                    {(["approved", "rejected"] as const).map((status) => (
                      <div className="review-card" key={status}>
                        <strong>
                          {status === "approved"
                            ? t("Approve transfer", "اعتماد التحويل")
                            : t("Reject transfer", "رفض التحويل")}
                        </strong>
                        <ActionForm
                          locale={locale}
                          intent="payment.review"
                          confirm={t(
                            "Confirm this review decision?",
                            "تأكيد قرار المراجعة؟",
                          )}
                        >
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="status" value={status} />
                          <Input
                            name="note"
                            label={t(
                              "Note for the seller (optional)",
                              "ملاحظة للبائع (اختيارية)",
                            )}
                            maxLength={500}
                          />
                          <div>
                            <button
                              type="submit"
                              className={`button button-small ${status === "approved" ? "button-dark" : "button-danger"}`}
                            >
                              {status === "approved"
                                ? t("Confirm approval", "تأكيد الاعتماد")
                                : t("Confirm rejection", "تأكيد الرفض")}
                            </button>
                          </div>
                        </ActionForm>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <ActionForm
                  locale={locale}
                  intent="payment.cancel"
                  className="inline-action"
                  confirm={t(
                    "Cancel the pending request? Contact the operator directly if you already transferred money.",
                    "إلغاء الطلب المعلّق؟ تواصل مع المشغّل مباشرة إذا كنت قد حوّلت المبلغ.",
                  )}
                >
                  <input type="hidden" name="id" value={p.id} />
                  <button className="button button-danger" type="submit">
                    {t("Cancel request", "إلغاء الطلب")}
                  </button>
                </ActionForm>
              )}
            </div>
          )}
          {p.status === "approved" && admin && (
            <div className="danger-line">
              <div className="review-card">
                <strong>{t("Record a refund", "تسجيل استرداد")}</strong>
                <p className="market-note">
                  {t(
                    "Use this only after the money has been returned through your own banking channel. It marks the transfer as refunded and cancels any linked placement; it does not move funds.",
                    "استخدم هذا فقط بعد إعادة المبلغ عبر قناتك المصرفية. يسجّل التحويل كمستردّ ويلغي أي ترويج مرتبط، ولا يحرّك أموالاً.",
                  )}
                </p>
                <ActionForm
                  locale={locale}
                  intent="payment.refund"
                  confirm={t(
                    "Record this payment as refunded?",
                    "تسجيل هذه الدفعة كمستردّة؟",
                  )}
                >
                  <input type="hidden" name="id" value={p.id} />
                  <Input
                    name="note"
                    label={t(
                      "Refund reference or reason",
                      "مرجع الاسترداد أو سببه",
                    )}
                    required
                    minLength={3}
                    maxLength={500}
                  />
                  <div>
                    <button
                      type="submit"
                      className="button button-danger button-small"
                    >
                      {t("Mark as refunded", "تعليم كمستردّ")}
                    </button>
                  </div>
                </ActionForm>
              </div>
            </div>
          )}
        </Panel>
      </>
    );
  }
  const { page, offset } = bounds(params),
    state = params.get("status") || "";
  const where = and(
    store ? eq(payments.businessId, store.id) : undefined,
    ["pending", "approved", "rejected", "cancelled", "refunded"].includes(state)
      ? eq(payments.status, state as typeof payments.$inferSelect.status)
      : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(payments)
      .where(where)
      .orderBy(desc(payments.createdAt), desc(payments.id))
      .limit(DASH_SIZE)
      .offset(offset),
    db.select({ n: count() }).from(payments).where(where),
  ]);
  return (
    <>
      <DashHead
        title={t("Payments", "المدفوعات")}
        note={t(
          "Offline transfer requests and their review history. This marketplace does not operate a payment gateway.",
          "طلبات التحويل خارج المنصة وسجل مراجعتها. لا يشغّل السوق بوابة دفع.",
        )}
      >
        {!admin && (
          <Link
            className="button button-dark"
            href={dashUrl(locale, "billing")}
          >
            {t("View plans", "عرض الباقات")}
            <DirectionArrow locale={locale} />
          </Link>
        )}
      </DashHead>
      <Panel>
        <form
          method="get"
          action={dashUrl(locale, "payments")}
          className="table-filters"
        >
          <Select
            name="status"
            label={t("Status", "الحالة")}
            value={state}
            choices={[
              ["", t("All statuses", "كل الحالات")],
              ...[
                "pending",
                "approved",
                "rejected",
                "cancelled",
                "refunded",
              ].map((k) => [k, labelOf(locale, statesLabel, k)] as const),
            ]}
          />
          <button type="submit" className="button button-outline">
            {t("Filter", "تصفية")}
          </button>
        </form>
        <Table
          locale={locale}
          empty={t("No payment requests", "لا طلبات دفع")}
          head={[
            t("Request", "الطلب"),
            t("Amount", "المبلغ"),
            t("Submitted", "الإرسال"),
            t("Status", "الحالة"),
            t("Open", "فتح"),
          ]}
          rows={rows.map((p) => ({
            id: p.id,
            cells: [
              <div key="cell-239">
                <strong>{p.label}</strong>
                {admin && <small>{p.businessName}</small>}
              </div>,
              money(p.amount, p.currency, locale),
              dateText(p.createdAt, locale),
              <Status key="cell-388" locale={locale} status={p.status} />,
              <Link
                key="cell-433"
                href={dashUrl(locale, `payments/${p.id}`)}
                className="button button-outline button-small"
              >
                {admin && p.status === "pending"
                  ? t("Review", "مراجعة")
                  : t("Details", "التفاصيل")}
              </Link>,
            ],
          }))}
        />
        <DashPages dash={dash} page={page} total={total.n} route="payments" />
      </Panel>
    </>
  );
}
