 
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
export async function PlansDash({ dash, id }: { dash: Dash; id?: string }) {
  const { locale, brand, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  if (id) {
    if (id !== "new" && !validId(id)) notFound();
    const row =
      id === "new"
        ? undefined
        : (await db.select().from(plans).where(eq(plans.id, id)).limit(1))[0];
    if (id !== "new" && !row) notFound();
    const free = row?.key === "free";
    return (
      <>
        <Back locale={locale} to="plans" label={t("Plans", "الباقات")} />
        <DashHead
          title={
            row ? t("Edit plan", "تعديل الباقة") : t("New plan", "باقة جديدة")
          }
          note={t(
            "Changes apply to new requests. The Free plan is the default after expiry and must remain enabled.",
            "تُطبّق التغييرات على الطلبات الجديدة. تبقى الباقة المجانية مفعّلة وهي الافتراضية بعد الانتهاء.",
          )}
        />
        <Panel className="dash-edit">
          <ActionForm locale={locale} intent="plan.save" className="stack-form">
            {row && <input name="id" value={row.id} type="hidden" />}
            <div className="field-grid">
              <Input
                name="name"
                label={t("Name (English)", "الاسم بالإنجليزية")}
                value={row?.name}
                required
                minLength={2}
                maxLength={60}
              />
              <Input
                name="nameAr"
                label={t("Name (Arabic)", "الاسم بالعربية")}
                dir="rtl"
                value={row?.nameAr}
                required
                minLength={2}
                maxLength={60}
              />
            </div>
            {!row && (
              <Input
                name="key"
                label={t(
                  "Internal key (optional)",
                  "المفتاح الداخلي (اختياري)",
                )}
                maxLength={70}
              />
            )}
            <div className="field-grid">
              <Input
                name="price"
                label={`${t("Price", "السعر")} (${brand.currency})`}
                value={amountValue(row?.price ?? 0, brand.currency)}
                type="number"
                step="any"
                min={0}
                disabled={free}
                required={!free}
              />
              <Input
                name="durationDays"
                label={t("Duration in days", "المدّة بالأيام")}
                value={row?.durationDays ?? 30}
                type="number"
                min={1}
                max={730}
                required
              />
            </div>
            <div className="field-grid">
              <Input
                name="productLimit"
                label={t("Active listing limit", "حد الإعلانات النشطة")}
                value={row?.productLimit ?? 3}
                type="number"
                min={0}
                max={10000}
                required
              />
              <Input
                name="position"
                label={t("Display order", "ترتيب الظهور")}
                value={row?.position ?? 0}
                type="number"
                min={0}
                max={999}
                required
              />
            </div>
            {!free && (
              <CheckField
                name="enabled"
                label={t("Available for new requests", "متاح للطلبات الجديدة")}
                checked={row?.enabled ?? true}
              />
            )}
            <div>
              <Save locale={locale} />
            </div>
          </ActionForm>
          {row && !free && (
            <div className="danger-line">
              <DeleteForm locale={locale} id={row.id} intent="plan.delete" />
            </div>
          )}
        </Panel>
      </>
    );
  }
  const { page, offset } = bounds(params),
    [rows, [total]] = await Promise.all([
      db
        .select()
        .from(plans)
        .orderBy(asc(plans.position), asc(plans.id))
        .limit(DASH_SIZE)
        .offset(offset),
      db.select({ n: count() }).from(plans),
    ]);
  return (
    <>
      <DashHead
        title={t("Seller plans", "باقات البائعين")}
        note={t(
          "Set seller pricing, durations, and listing limits for this installation.",
          "اضبط أسعار البائعين والمدد وحدود الإعلانات لهذا التثبيت.",
        )}
      >
        <NewLink locale={locale} to="plans/new">
          {t("New plan", "باقة جديدة")}
        </NewLink>
      </DashHead>
      <Panel>
        <Table
          locale={locale}
          head={[
            t("Plan", "الباقة"),
            t("Price", "السعر"),
            t("Duration", "المدّة"),
            t("Active listings", "الإعلانات النشطة"),
            t("Status", "الحالة"),
            t("Actions", "الإجراءات"),
          ]}
          rows={rows.map((r) => ({
            id: r.id,
            cells: [
              <strong key="cell-538">
                {localized(locale, r.name, r.nameAr)}
              </strong>,
              money(r.price, brand.currency, locale),
              r.key === "free"
                ? t("No expiry", "دون انتهاء")
                : t(`${r.durationDays} days`, `${r.durationDays} يوماً`),
              r.productLimit,
              <Status
                key="cell-756"
                locale={locale}
                status={r.enabled ? "enabled" : "disabled"}
              />,
              <EditLink key="cell-827" locale={locale} to={`plans/${r.id}`} />,
            ],
          }))}
        />
        <DashPages dash={dash} page={page} total={total.n} route="plans" />
      </Panel>
    </>
  );
}

