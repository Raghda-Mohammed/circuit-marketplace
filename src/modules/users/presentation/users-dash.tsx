 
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
const accountFields = {
  id: users.id,
  name: users.name,
  phone: users.phone,
  role: users.role,
  enabled: users.enabled,
  createdAt: users.createdAt,
  phoneVerifiedAt: users.phoneVerifiedAt,
  mfaEnabledAt: users.mfaEnabledAt,
};

export async function UsersDash({ dash, id }: { dash: Dash; id?: string }) {
  const { locale, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  if (id) {
    if (id !== "new" && !validId(id)) notFound();
    const row =
      id === "new"
        ? undefined
        : (
            await db
              .select(accountFields)
              .from(users)
              .where(eq(users.id, id))
              .limit(1)
          )[0];
    if (id !== "new" && !row) notFound();
    const [shop] = row
      ? await db
          .select({ id: businesses.id, demo: businesses.demo })
          .from(businesses)
          .where(eq(businesses.ownerId, row.id))
          .limit(1)
      : [];
    const managed = row?.role !== "admin" && !shop?.demo;
    return (
      <>
        <Back locale={locale} to="users" label={t("Users", "المستخدمون")} />
        <DashHead
          title={row?.name ?? t("New user", "مستخدم جديد")}
          note={t(
            "Manage customer accounts and authorized administrators. Create seller accounts via Businesses.",
            "أدر حسابات العملاء والمديرين المصرّح لهم. أنشئ حسابات البائعين من قسم المتاجر.",
          )}
        >
          {row && <Status locale={locale} status={row.role} />}
        </DashHead>
        <Panel className="dash-edit">
          {managed ? (
            <ActionForm
              locale={locale}
              intent="user.save"
              className="stack-form"
            >
              {row && <input name="id" value={row.id} type="hidden" />}
              <div className="field-grid">
                <Input
                  name="name"
                  label={t("Name", "الاسم")}
                  value={row?.name}
                  required
                  minLength={2}
                  maxLength={100}
                />
                <Input
                  name="phone"
                  label={t("Account phone", "هاتف الحساب")}
                  value={row?.phone}
                  type="tel"
                  dir="ltr"
                  required
                  maxLength={30}
                />
              </div>
              <Input
                name="password"
                type="password"
                dir="ltr"
                label={
                  row
                    ? t("New password (optional)", "كلمة مرور جديدة (اختيارية)")
                    : t("Initial password", "كلمة المرور الأولية")
                }
                minLength={10}
                maxLength={128}
                required={!row}
              />
              {!row && (
                <Select
                  name="role"
                  label={t("Role", "الدور")}
                  choices={[
                    ["customer", t("Customer", "متسوّق")],
                    [
                      "admin",
                      t(
                        "Super Admin (full access)",
                        "مدير عام (صلاحيات كاملة)",
                      ),
                    ],
                  ]}
                />
              )}
              <CheckField
                name="enabled"
                label={t("Allow sign in", "السماح بتسجيل الدخول")}
                checked={row?.enabled ?? true}
              />
              <div>
                <Save locale={locale} />
              </div>
            </ActionForm>
          ) : (
            <p className="market-note">
              {shop?.demo
                ? t(
                    "Demo accounts cannot sign in. Remove the associated demo storefront before deleting its account.",
                    "لا يمكن للحسابات التجريبية تسجيل الدخول. أزل المتجر التجريبي قبل حذف حسابه.",
                  )
                : t(
                    "Administrator credentials can only be changed by the account owner.",
                    "لا يمكن تغيير بيانات المدير إلا من قِبل صاحب الحساب.",
                  )}
            </p>
          )}
          {row && (
            <div className="danger-line dashboard-inline">
              <span
                className={`status-pill ${row.phoneVerifiedAt ? "status-approved" : "status-pending"}`}
              >
                <i />
                {row.phoneVerifiedAt
                  ? t("Phone verified", "الهاتف موثّق")
                  : t("Phone not verified", "الهاتف غير موثّق")}
              </span>
              {row.role === "admin" && (
                <span
                  className={`status-pill ${row.mfaEnabledAt ? "status-approved" : "status-pending"}`}
                >
                  <i />
                  {row.mfaEnabledAt
                    ? t("MFA enrolled", "المصادقة الثنائية مفعّلة")
                    : t("MFA not enrolled", "المصادقة الثنائية غير مفعّلة")}
                </span>
              )}
            </div>
          )}
          {row && managed && (
            <div className="danger-line decision-forms">
              {row.enabled && (
                <div className="review-card">
                  <strong>
                    {t("Password recovery", "استعادة كلمة المرور")}
                  </strong>
                  <p className="dash-legal">
                    {t(
                      "Confirm the person’s identity first. The link works once, expires after 60 minutes, and is shown only once. Issuing it is recorded in the audit log.",
                      "تحقّق من هوية الشخص أولاً. يعمل الرابط مرة واحدة وتنتهي صلاحيته بعد ٦٠ دقيقة ويظهر مرة واحدة فقط. يُسجّل إصداره في سجل التدقيق.",
                    )}
                  </p>
                  <ActionForm
                    locale={locale}
                    intent="user.resetLink"
                    className="inline-action"
                    confirm={t(
                      "Issue a one-time password reset link for this account?",
                      "إصدار رابط إعادة تعيين لمرة واحدة لهذا الحساب؟",
                    )}
                  >
                    <input type="hidden" name="id" value={row.id} />
                    <button
                      type="submit"
                      className="button button-outline button-small"
                    >
                      {t(
                        "Create one-time reset link",
                        "إنشاء رابط إعادة تعيين لمرة واحدة",
                      )}
                    </button>
                  </ActionForm>
                </div>
              )}
              {!row.phoneVerifiedAt && (
                <div className="review-card">
                  <strong>
                    {t("Verify phone out of band", "توثيق الهاتف خارج المنصة")}
                  </strong>
                  <p className="dash-legal">
                    {t(
                      "Only after confirming that this person controls the number (for example by calling it). Recorded in the audit log.",
                      "فقط بعد التأكد من أن الشخص يملك الرقم (مثلاً بالاتصال به). يُسجّل في سجل التدقيق.",
                    )}
                  </p>
                  <ActionForm
                    locale={locale}
                    intent="user.verifyPhone"
                    className="inline-action"
                    confirm={t(
                      "Mark this phone number as verified?",
                      "تعليم رقم الهاتف كموثّق؟",
                    )}
                  >
                    <input type="hidden" name="id" value={row.id} />
                    <button
                      type="submit"
                      className="button button-outline button-small"
                    >
                      {t("Mark phone as verified", "تعليم الهاتف كموثّق")}
                    </button>
                  </ActionForm>
                </div>
              )}
            </div>
          )}
          {shop && (
            <div className="danger-line">
              <Link
                href={dashUrl(locale, `businesses/${shop.id}`)}
                className="text-link"
              >
                {t("Manage associated storefront", "إدارة المتجر المرتبط")}
              </Link>
            </div>
          )}
          {row && managed && !shop && (
            <div className="danger-line">
              <DeleteForm locale={locale} id={row.id} intent="user.delete" />
            </div>
          )}
        </Panel>
      </>
    );
  }
  const { page, offset } = bounds(params),
    q = params.get("q")?.trim().slice(0, 90),
    pattern = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : "";
  const where = q
    ? or(ilike(users.name, pattern), ilike(users.phone, pattern))
    : undefined;
  const [rows, [total]] = await Promise.all([
    db
      .select(accountFields)
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(DASH_SIZE)
      .offset(offset),
    db.select({ n: count() }).from(users).where(where),
  ]);
  return (
    <>
      <DashHead
        title={t("Users", "المستخدمون")}
        note={t(
          "Manage marketplace access and account status.",
          "أدر الوصول إلى السوق وحالة الحسابات.",
        )}
      >
        <NewLink locale={locale} to="users/new">
          {t("New user", "مستخدم جديد")}
        </NewLink>
      </DashHead>
      <Panel>
        <form
          method="get"
          action={dashUrl(locale, "users")}
          className="table-filters"
        >
          <Input
            name="q"
            value={q}
            label={t("Find a user", "ابحث عن مستخدم")}
          />
          <button className="button button-outline" type="submit">
            <Search size={15} />
            {t("Search", "بحث")}
          </button>
        </form>
        <Table
          locale={locale}
          head={[
            t("Name", "الاسم"),
            t("Phone", "الهاتف"),
            t("Role", "الدور"),
            t("Status", "الحالة"),
            t("Actions", "الإجراءات"),
          ]}
          rows={rows.map((r) => ({
            id: r.id,
            cells: [
              <strong key="cell-188">{r.name}</strong>,
              <bdi key="cell-215">{r.phone}</bdi>,
              <Status key="cell-237" locale={locale} status={r.role} />,
              <Status
                key="cell-280"
                locale={locale}
                status={r.enabled ? "enabled" : "disabled"}
              />,
              r.role === "admin" ? (
                <Link
                  href={dashUrl(locale, `users/${r.id}`)}
                  className="button button-outline button-small"
                >
                  {t("View", "عرض")}
                </Link>
              ) : (
                <EditLink locale={locale} to={`users/${r.id}`} />
              ),
            ],
          }))}
        />
        <DashPages dash={dash} page={page} total={total.n} route="users" />
      </Panel>
    </>
  );
}
