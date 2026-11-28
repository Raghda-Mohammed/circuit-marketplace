/* eslint-disable @next/next/no-img-element */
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
export async function PromotionsDash({
  dash,
  store,
  id,
}: {
  dash: Dash;
  store: StoreRow | null;
  id?: string;
}) {
  const { locale, brand, actor, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b),
    admin = actor.role === "admin";
  if (id) {
    if (id !== "new" && !validId(id)) notFound();
    const row =
      id === "new"
        ? undefined
        : (
            await db
              .select()
              .from(promotions)
              .where(
                and(
                  eq(promotions.id, id),
                  store ? eq(promotions.businessId, store.id) : undefined,
                ),
              )
              .limit(1)
          )[0];
    if (id !== "new" && !row) notFound();
    const canEdit =
      row?.status !== "cancelled" &&
      (!row ||
        admin ||
        (!row.fee && row.status !== "approved" && row.endsAt > new Date()));
    const [listings, shops, transfers] = await Promise.all([
      canEdit
        ? db
            .select({
              id: products.id,
              name: products.title,
              ar: products.titleAr,
              store: products.businessId,
            })
            .from(products)
            .where(
              and(
                eq(products.status, "active"),
                store?.id || row?.businessId
                  ? eq(products.businessId, (store?.id || row?.businessId)!)
                  : undefined,
              ),
            )
            .orderBy(asc(products.title))
        : [],
      admin && !row
        ? db
            .select({ id: businesses.id, name: businesses.name })
            .from(businesses)
            .where(eq(businesses.status, "active"))
            .orderBy(asc(businesses.name))
        : [],
      row
        ? db
            .select({ id: payments.id, status: payments.status })
            .from(payments)
            .where(eq(payments.promotionId, row.id))
            .orderBy(desc(payments.createdAt))
            .limit(1)
        : [],
    ]);
    const directions =
      localized(
        locale,
        brand.paymentInstructions,
        brand.paymentInstructionsAr,
      ) || brand.paymentInstructionsAr;
    const today = new Date(),
      after = new Date(+today + 7 * 86_400_000),
      dateValue = (x: Date) => x.toISOString().slice(0, 10);
    return (
      <>
        <Back
          locale={locale}
          to="promotions"
          label={t("Promotions", "الترويج")}
        />
        <DashHead
          title={
            row
              ? localized(locale, row.title, row.titleAr)
              : t("New promotion", "ترويج جديد")
          }
          note={t(
            "Approve content and offline payment separately. Placements are visible only within their approved dates.",
            "تُعتمد المحتويات والمدفوعات خارج المنصة بشكل منفصل. يظهر الترويج خلال التواريخ المعتمدة فقط.",
          )}
        >
          {row && <Status locale={locale} status={row.status} />}
        </DashHead>
        {!admin && !row && (
          <Panel
            title={t(
              "Promotion fees and transfer details",
              "رسوم الترويج وبيانات التحويل",
            )}
          >
            <p className="market-note long-copy">
              {directions ||
                t(
                  "The operator hasn’t configured transfer details. Only no-fee promotions can be requested.",
                  "لم يضبط المشغّل بيانات التحويل. يمكن طلب الترويج المجاني فقط.",
                )}
            </p>
          </Panel>
        )}
        {row && (
          <Panel title={t("Placement details", "تفاصيل الترويج")}>
            <div className="dashboard-inline">
              <Megaphone size={17} />
              {labelOf(locale, promoLabel, row.kind)}
              <CalendarDays size={17} />
              {dateText(row.startsAt, locale)} – {dateText(row.endsAt, locale)}
              {row.fee > 0 && (
                <strong>
                  {money(row.fee, brand.currency, locale)} ·{" "}
                  {row.paid
                    ? t("Transfer approved", "التحويل معتمد")
                    : t("Awaiting payment approval", "بانتظار اعتماد الدفع")}
                </strong>
              )}
              {transfers[0] && (
                <Link
                  href={dashUrl(locale, `payments/${transfers[0].id}`)}
                  className="text-link"
                >
                  {t("View transfer request", "عرض طلب التحويل")}
                  <DirectionArrow locale={locale} />
                </Link>
              )}
            </div>
            {row.mediaId && (
              <img className="edit-logo" src={imagePath(row.mediaId)} alt="" />
            )}
            {!admin &&
              row.status === "rejected" &&
              (locale === "en"
                ? row.rejectionReasonEn
                : row.rejectionReason
              ).trim() && (
                <p className="market-note">
                  <strong>{t("Reason for rejection:", "سبب الرفض:")}</strong>{" "}
                  {locale === "en"
                    ? row.rejectionReasonEn
                    : row.rejectionReason}
                </p>
              )}
            {admin && (
              <div className="danger-line">
                <ActionForm locale={locale} intent="promotion.review">
                  <input type="hidden" name="id" value={row.id} />
                  <div className="form-pair">
                    <Select
                      name="status"
                      label={t("Moderation status", "حالة المراجعة")}
                      value={row.status}
                      choices={[
                        "pending",
                        "approved",
                        "rejected",
                        "cancelled",
                      ].map(
                        (k) => [k, labelOf(locale, statesLabel, k)] as const,
                      )}
                    />
                    <Input
                      name="note"
                      label={t(
                        "Note for the seller (optional)",
                        "ملاحظة للبائع (اختيارية)",
                      )}
                      maxLength={300}
                    />
                    <Input
                      name="rejectionReason"
                      label={t(
                        "Rejection reason (required when rejecting)",
                        "سبب الرفض بالعربية (إلزامي)",
                      )}
                      maxLength={300}
                    />
                    <Input
                      name="rejectionReasonEn"
                      label={t(
                        "Rejection reason in English (required when rejecting)",
                        "سبب الرفض بالإنجليزية (إلزامي)",
                      )}
                      maxLength={300}
                    />
                    <Save locale={locale}>
                      {t("Set status", "تعيين الحالة")}
                    </Save>
                  </div>
                  <p className="dash-legal">
                    {t(
                      "Approval re-checks delivery: the listing must be public, the store active, and banner inventory free for the whole window.",
                      "يعيد الاعتماد التحقق من التسليم: يجب أن يكون الإعلان عاماً والمتجر نشطاً ومخزون الإعلانات متاحاً طوال الفترة.",
                    )}
                  </p>
                </ActionForm>
              </div>
            )}
            {!admin &&
              row.status !== "cancelled" &&
              row.fee > 0 &&
              !row.paid &&
              directions &&
              row.endsAt > today &&
              transfers[0]?.status !== "pending" && (
                <div className="danger-line">
                  <ActionForm locale={locale} intent="promotion.repay">
                    <input type="hidden" name="id" value={row.id} />
                    <p className="market-note long-copy">{directions}</p>
                    <div className="form-pair">
                      <Input
                        name="reference"
                        label={t("New transfer reference", "مرجع تحويل جديد")}
                        required
                        minLength={3}
                        maxLength={180}
                      />
                      <Save locale={locale}>
                        {t("Resubmit transfer", "أعد إرسال التحويل")}
                      </Save>
                    </div>
                  </ActionForm>
                </div>
              )}
          </Panel>
        )}
        {canEdit &&
          (admin && !row && !shops.length ? (
            <p className="market-note">
              {t(
                "Create an active storefront first.",
                "أنشئ متجراً نشطاً أولاً.",
              )}
            </p>
          ) : (
            <Panel
              title={t("Promotion content", "محتوى الترويج")}
              className="dash-edit"
            >
              <ActionForm
                locale={locale}
                intent="promotion.save"
                className="stack-form"
              >
                {row && <input type="hidden" name="id" value={row.id} />}
                <div className="field-grid">
                  <Input
                    name="title"
                    value={row?.title}
                    required
                    minLength={2}
                    maxLength={100}
                    label={t(
                      "Promotion title (English)",
                      "عنوان الترويج بالإنجليزية",
                    )}
                  />
                  <Input
                    name="titleAr"
                    value={row?.titleAr}
                    dir="rtl"
                    maxLength={100}
                    label={t(
                      "Promotion title (Arabic)",
                      "عنوان الترويج بالعربية",
                    )}
                  />
                </div>
                <PromoFields
                  locale={locale}
                  edit={!!row}
                  currency={brand.currency}
                  stores={shops}
                  listings={listings.map((p) => ({
                    id: p.id,
                    name: localized(locale, p.name, p.ar),
                    store: p.store,
                  }))}
                  initialKind={row?.kind}
                  initialStore={row?.businessId || store?.id}
                  initialProduct={row?.productId}
                  initialPrice={
                    row?.offerPrice != null
                      ? amountValue(row.offerPrice, brand.currency)
                      : undefined
                  }
                  fees={
                    admin
                      ? { banner: 0, sponsored: 0, offer: 0 }
                      : {
                          banner: brand.bannerFee,
                          sponsored: brand.sponsoredFee,
                          offer: brand.offerFee,
                        }
                  }
                />
                <div className="field-grid">
                  <Input
                    name="startsAt"
                    value={dateValue(row?.startsAt ?? today)}
                    type="date"
                    required
                    label={t("Starts (UTC)", "البداية (UTC)")}
                  />
                  <Input
                    name="endsAt"
                    value={dateValue(row?.endsAt ?? after)}
                    type="date"
                    required
                    label={t(
                      "Ends (exclusive, UTC)",
                      "الانتهاء (غير شامل، UTC)",
                    )}
                  />
                </div>
                <div>
                  <Save locale={locale}>
                    {row
                      ? t("Save promotion", "حفظ الترويج")
                      : t("Submit promotion", "إرسال الترويج")}
                  </Save>
                </div>
              </ActionForm>
            </Panel>
          ))}
        {row?.status === "cancelled" && (
          <p className="market-note" role="status">
            {t(
              "This placement was cancelled and no longer appears to buyers.",
              "أُلغي هذا الترويج ولم يعد يظهر للمشترين.",
            )}{" "}
            {row.paid
              ? t(
                  "The approved payment remains on record; the marketplace decides and records any refund on the payment itself.",
                  "تبقى الدفعة المعتمدة مسجّلة؛ تقرّر إدارة السوق أي استرداد وتسجّله على الدفعة نفسها.",
                )
              : t(
                  "No approved payment was attached to it.",
                  "لم تكن مرتبطة بدفعة معتمدة.",
                )}
          </p>
        )}
        {row && row.status !== "cancelled" && (
          <Panel
            title={t("Stop this placement", "إيقاف هذا الترويج")}
            note={
              row.paid
                ? t(
                    "This placement has an approved payment, so it stays on record and can only be cancelled. Refunds are decided and recorded by the marketplace.",
                    "لهذا الترويج دفعة معتمدة، لذا يبقى في السجلات ويمكن إلغاؤه فقط. تقرّر إدارة السوق الاسترداد وتسجّله.",
                  )
                : t(
                    "Unpaid placements can be cancelled or deleted.",
                    "يمكن إلغاء الترويج غير المدفوع أو حذفه.",
                  )
            }
          >
            <div className="dash-form-actions">
              <ActionForm
                locale={locale}
                intent="promotion.cancel"
                className="inline-action"
                confirm={t(
                  "Cancel this promotion? It will stop appearing to buyers and cannot be reactivated.",
                  "إلغاء هذا الترويج؟ سيتوقف ظهوره للمشترين ولا يمكن إعادة تفعيله.",
                )}
              >
                <input type="hidden" name="id" value={row.id} />
                <button
                  className="button button-outline button-small"
                  type="submit"
                >
                  {t("Cancel promotion", "إلغاء الترويج")}
                </button>
              </ActionForm>
              {!row.paid && transfers[0]?.status !== "pending" && (
                <DeleteForm
                  locale={locale}
                  id={row.id}
                  intent="promotion.delete"
                  text={t("Delete promotion", "حذف الترويج")}
                />
              )}
            </div>
          </Panel>
        )}
      </>
    );
  }
  const { page, offset } = bounds(params),
    where = store ? eq(promotions.businessId, store.id) : undefined;
  const [rows, [total]] = await Promise.all([
    db
      .select({ row: promotions, shop: businesses.name })
      .from(promotions)
      .innerJoin(businesses, eq(businesses.id, promotions.businessId))
      .where(where)
      .orderBy(desc(promotions.createdAt), desc(promotions.id))
      .limit(DASH_SIZE)
      .offset(offset),
    db.select({ n: count() }).from(promotions).where(where),
  ]);
  const promoted = rows
    .map((x) => x.row.productId)
    .filter((x): x is string => !!x);
  const visible = new Set(
    promoted.length
      ? (
          await db
            .select({ id: products.id })
            .from(products)
            .where(and(inArray(products.id, promoted), publicVisibility()))
        ).map((x) => x.id)
      : [],
  );
  return (
    <>
      <DashHead
        title={t("Promotions", "الترويج")}
        note={t(
          "Manage sponsored products, homepage banners and special offers.",
          "أدر المنتجات المموّلة وإعلانات الصفحة الرئيسية والعروض الخاصة.",
        )}
      >
        <NewLink locale={locale} to="promotions/new">
          {t("New promotion", "ترويج جديد")}
        </NewLink>
      </DashHead>
      <Panel>
        <Table
          locale={locale}
          empty={t("No promotions yet", "لا ترويج بعد")}
          head={[
            t("Placement", "الترويج"),
            t("Type", "النوع"),
            t("End date", "تاريخ الانتهاء"),
            t("Status", "الحالة"),
            t("Actions", "الإجراءات"),
          ]}
          rows={rows.map(({ row: r, shop }) => ({
            id: r.id,
            cells: [
              <div key="cell-270">
                <strong>{localized(locale, r.title, r.titleAr)}</strong>
                {admin && <small>{shop}</small>}
              </div>,
              labelOf(locale, promoLabel, r.kind),
              dateText(r.endsAt, locale),
              <div key="cell-436">
                <Status locale={locale} status={r.status} />
                {r.endsAt <= new Date() && (
                  <small>{t("Expired", "منتهٍ")}</small>
                )}
                {r.fee > 0 && !r.paid && r.status !== "cancelled" && (
                  <small>{t("Transfer not approved", "الدفع غير معتمد")}</small>
                )}
                {r.productId &&
                  r.status === "approved" &&
                  r.endsAt > new Date() &&
                  !visible.has(r.productId) && (
                    <small className="delivery-warning">
                      {t(
                        "Not delivering: listing is not public",
                        "لا يُعرض: الإعلان غير عام",
                      )}
                    </small>
                  )}
              </div>,
              <Link
                key="cell-646"
                href={dashUrl(locale, `promotions/${r.id}`)}
                className="button button-outline button-small"
              >
                {t("Manage", "إدارة")}
              </Link>,
            ],
          }))}
        />
        <DashPages dash={dash} page={page} total={total.n} route="promotions" />
      </Panel>
    </>
  );
}
