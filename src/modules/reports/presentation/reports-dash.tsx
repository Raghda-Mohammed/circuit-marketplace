 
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
export async function ReportsDash({ dash }: { dash: Dash }) {
  const { locale, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const { page, offset } = bounds(params);
  const status = params.get("status") ?? "",
    reason = params.get("reason") ?? "",
    q = params.get("q")?.trim() ?? "";
  const from = params.get("from") ?? "",
    to = params.get("to") ?? "";
  const day = (v: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : undefined;
  const fromDate = day(from),
    toDate = day(to);
  const pattern = `%${q.slice(0, 90).replace(/[\\%_]/g, "\\$&")}%`;
  const where = and(
    (reportStatuses as readonly string[]).includes(status)
      ? eq(reports.status, status as typeof reports.$inferSelect.status)
      : undefined,
    (reportReasons as readonly string[]).includes(reason)
      ? eq(reports.reason, reason as typeof reports.$inferSelect.reason)
      : undefined,
    q ? ilike(reports.productTitle, pattern) : undefined,
    fromDate ? gte(reports.createdAt, fromDate) : undefined,
    toDate ? lt(reports.createdAt, new Date(+toDate + 86400000)) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({
        report: reports,
        reporter: users.name,
        reporterPhone: users.phone,
        business: businesses.name,
        businessId: businesses.id,
      })
      .from(reports)
      .leftJoin(users, eq(reports.userId, users.id))
      .leftJoin(products, eq(reports.productId, products.id))
      .leftJoin(businesses, eq(products.businessId, businesses.id))
      .where(where)
      .orderBy(desc(reports.createdAt), desc(reports.id))
      .limit(DASH_SIZE)
      .offset(offset),
    db.select({ n: count() }).from(reports).where(where),
  ]);
  const ids = rows
    .map((r) => r.report.productId)
    .filter((x): x is string => !!x);
  const history = new Map<string, number>();
  if (ids.length)
    for (const h of await db
      .select({ id: reports.productId, n: count() })
      .from(reports)
      .where(inArray(reports.productId, ids))
      .groupBy(reports.productId))
      if (h.id) history.set(h.id, h.n);
  return (
    <>
      <DashHead
        title={t("Product reports", "بلاغات المنتجات")}
        note={t(
          "Review buyer reports and moderate listings as needed. Reports never suspend a listing automatically.",
          "راجع بلاغات المشترين وأشرف على الإعلانات حسب الحاجة. لا توقف البلاغات أي إعلان تلقائياً.",
        )}
      />
      <Panel>
        <form
          method="get"
          action={dashUrl(locale, "reports")}
          className="table-filters"
        >
          <Select
            name="status"
            label={t("Status", "الحالة")}
            value={status}
            choices={[
              ["", t("All statuses", "كل الحالات")],
              ...reportStatuses.map(
                (k) => [k, t(...reportStatusLabel[k])] as const,
              ),
            ]}
          />
          <Select
            name="reason"
            label={t("Reason", "السبب")}
            value={reason}
            choices={[
              ["", t("All reasons", "كل الأسباب")],
              ...reportReasons.map(
                (k) => [k, t(...reportReasonLabel[k])] as const,
              ),
            ]}
          />
          <Input name="q" label={t("Listing", "الإعلان")} value={q} />
          <Input
            name="from"
            label={t("From date", "من تاريخ")}
            value={from}
            type="date"
          />
          <Input
            name="to"
            label={t("To date", "إلى تاريخ")}
            value={to}
            type="date"
          />
          <button type="submit" className="button button-outline">
            {t("Filter", "تصفية")}
          </button>
        </form>
        <Table
          locale={locale}
          empty={t("No reports to review", "لا بلاغات للمراجعة")}
          head={[
            t("Report", "البلاغ"),
            t("Listing", "الإعلان"),
            t("Review", "المراجعة"),
            t("Decision", "القرار"),
          ]}
          rows={rows.map(
            ({ report: r, reporter, reporterPhone, business, businessId }) => ({
              id: r.id,
              cells: [
                <div key="cell-r">
                  <strong>{t(...reportReasonLabel[r.reason])}</strong>
                  {r.details ? (
                    <span className="long-copy">{r.details}</span>
                  ) : (
                    <small>
                      {t("No additional details.", "لا تفاصيل إضافية.")}
                    </small>
                  )}
                  <small>
                    {dateText(r.createdAt, locale)} ·{" "}
                    {reporter ? (
                      <>
                        {reporter} <bdi>{reporterPhone}</bdi>
                      </>
                    ) : (
                      t("Removed account", "حساب محذوف")
                    )}
                  </small>
                </div>,
                <div key="cell-l">
                  <strong>{r.productTitle}</strong>
                  {r.productId ? (
                    <>
                      <Link
                        className="text-link"
                        href={dashUrl(locale, `products/${r.productId}`)}
                      >
                        {t("Moderate listing", "الإشراف على الإعلان")}
                      </Link>
                      {businessId && (
                        <Link
                          className="text-link"
                          href={dashUrl(locale, `businesses/${businessId}`)}
                        >
                          {business}
                        </Link>
                      )}
                    </>
                  ) : (
                    <small>{t("Listing removed", "أُزيل الإعلان")}</small>
                  )}
                  <small>
                    {r.productId
                      ? t(
                          `${history.get(r.productId) ?? 1} report(s) for this listing`,
                          `${history.get(r.productId) ?? 1} بلاغ لهذا الإعلان`,
                        )
                      : ""}
                  </small>
                </div>,
                <div key="cell-v">
                  {r.reviewedAt ? (
                    <small>
                      {t("Reviewed", "روجِع")} {dateText(r.reviewedAt, locale)}
                    </small>
                  ) : (
                    <small>{t("Not reviewed yet.", "لم يُراجَع بعد.")}</small>
                  )}
                  {r.adminNotes && (
                    <span className="long-copy">{r.adminNotes}</span>
                  )}
                </div>,
                <ActionForm key="cell-d" locale={locale} intent="report.review">
                  <input type="hidden" name="id" value={r.id} />
                  <div className="form-pair">
                    <Select
                      name="status"
                      label={t("Set status", "تعيين الحالة")}
                      value={r.status}
                      choices={reportStatuses.map(
                        (k) => [k, labelOf(locale, statesLabel, k)] as const,
                      )}
                    />
                    <Save locale={locale}>{t("Update", "تحديث")}</Save>
                  </div>
                  <Input
                    name="adminNotes"
                    label={t(
                      "Internal moderation notes",
                      "ملاحظات الإشراف الداخلية",
                    )}
                    value={r.adminNotes}
                    maxLength={2000}
                  />
                </ActionForm>,
              ],
            }),
          )}
        />
        <DashPages dash={dash} page={page} total={total.n} route="reports" />
      </Panel>
    </>
  );
}
