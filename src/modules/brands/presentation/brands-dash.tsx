 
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
export async function BrandsDash({ dash, id }: { dash: Dash; id?: string }) {
  const { locale, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b);

  if (id) {
    if (id !== "new" && !validId(id)) notFound();

    const row =
      id === "new"
        ? undefined
        : (await db.select().from(brands).where(eq(brands.id, id)).limit(1))[0];

    if (id !== "new" && !row) notFound();

    return (
      <>
        <Back
          locale={locale}
          to="brands"
          label={t("Brands", "العلامات التجارية")}
        />

        <DashHead
          title={
            row
              ? t("Edit brand", "تعديل العلامة التجارية")
              : t("New brand", "علامة تجارية جديدة")
          }
          note={t(
            "Inactive brands cannot be selected for new listings. Existing listings keep their brand.",
            "العلامات التجارية المعطّلة لا يمكن اختيارها للإعلانات الجديدة، مع الاحتفاظ بها في الإعلانات الحالية.",
          )}
        />

        <Panel className="dash-edit">
          <ActionForm
            locale={locale}
            intent="brand.save"
            className="stack-form"
          >
            {row && <input name="id" value={row.id} type="hidden" />}

            <div className="field-grid">
              <Input
                name="name"
                label={t("Name (English)", "الاسم بالإنجليزية")}
                value={row?.name}
                required
                minLength={2}
                maxLength={100}
              />

              <Input
                name="nameAr"
                label={t("Name (Arabic)", "الاسم بالعربية")}
                dir="rtl"
                value={row?.nameAr}
                required
                minLength={2}
                maxLength={100}
              />
            </div>

            <Input
              name="slug"
              label={t("URL slug", "اسم الرابط")}
              value={row?.slug}
              maxLength={100}
              hint={t(
                "Leave blank to generate from the English name.",
                "اتركه فارغاً لتوليده من الاسم الإنجليزي.",
              )}
            />

            <CheckField
              name="enabled"
              label={t("Active on the marketplace", "نشطة في السوق")}
              checked={row?.enabled ?? true}
            />

            <div>
              <Save locale={locale} />
            </div>
          </ActionForm>
        </Panel>
      </>
    );
  }

  const { page, offset } = bounds(params),
    [rows, [total]] = await Promise.all([
      db
        .select()
        .from(brands)
        .orderBy(asc(brands.name), asc(brands.id))
        .limit(DASH_SIZE)
        .offset(offset),

      db.select({ n: count() }).from(brands),
    ]);

  return (
    <>
      <DashHead
        title={t("Brands", "العلامات التجارية")}
        note={t(
          "Manage the global brands available when sellers create product listings.",
          "إدارة العلامات التجارية العامة المتاحة للبائعين عند إضافة المنتجات.",
        )}
      >
        <NewLink locale={locale} to="brands/new">
          {t("New brand", "علامة تجارية جديدة")}
        </NewLink>
      </DashHead>

      <Panel>
        <Table
          locale={locale}
          head={[
            t("Brand", "العلامة التجارية"),
            t("URL slug", "الرابط"),
            t("Status", "الحالة"),
            t("Actions", "الإجراءات"),
          ]}
          rows={rows.map((r) => ({
            id: r.id,
            cells: [
              <span key="cell-801" className="table-brand">
                {localized(locale, r.name, r.nameAr)}
              </span>,
              <bdi key="cell-802">{r.slug}</bdi>,
              <Status
                key="cell-803"
                locale={locale}
                status={r.enabled ? "enabled" : "disabled"}
              />,
              <EditLink key="cell-804" locale={locale} to={`brands/${r.id}`} />,
            ],
          }))}
        />

        <DashPages dash={dash} page={page} total={total.n} route="brands" />
      </Panel>
    </>
  );
}
