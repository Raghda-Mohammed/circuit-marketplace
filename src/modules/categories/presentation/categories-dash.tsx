 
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
export async function CategoriesDash({
  dash,
  id,
}: {
  dash: Dash;
  id?: string;
}) {
  const { locale, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  if (id) {
    if (id !== "new" && !validId(id)) notFound();
    const row =
      id === "new"
        ? undefined
        : (
            await db
              .select()
              .from(categories)
              .where(eq(categories.id, id))
              .limit(1)
          )[0];
    if (id !== "new" && !row) notFound();
    return (
      <>
        <Back
          locale={locale}
          to="categories"
          label={t("Categories", "التصنيفات")}
        />
        <DashHead
          title={
            row
              ? t("Edit category", "تعديل التصنيف")
              : t("New category", "تصنيف جديد")
          }
          note={t(
            "Disabling a category hides its listings without deleting them.",
            "يخفي تعطيل التصنيف إعلاناته دون حذفها.",
          )}
        />
        <Panel className="dash-edit">
          <ActionForm
            locale={locale}
            intent="category.save"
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
            <div className="field-grid">
              <Input
                name="slug"
                label={t("URL slug", "اسم الرابط")}
                value={row?.slug}
                maxLength={70}
                hint={t(
                  "Leave blank to generate from the name.",
                  "اتركه فارغاً لتوليده من الاسم.",
                )}
              />
              <Input
                name="position"
                label={t("Display order", "ترتيب الظهور")}
                type="number"
                min={0}
                max={999}
                value={row?.position ?? 0}
                required
              />
            </div>
            <Select
              name="icon"
              label={t("Icon", "الأيقونة")}
              value={row?.icon ?? "chip"}
              choices={icons.map(
                (k, i) =>
                  [
                    k,
                    [
                      t("Satellite", "قمر صناعي"),
                      t("Audio", "صوت"),
                      t("Screen", "شاشة"),
                      t("Computer", "حاسوب"),
                      t("Component", "مكوّن"),
                    ][i],
                  ] as const,
              )}
            />
            <CheckField
              name="enabled"
              label={t("Visible on the marketplace", "ظاهر في السوق")}
              checked={row?.enabled ?? true}
            />
            <div>
              <Save locale={locale} />
            </div>
          </ActionForm>
          {row && (
            <div className="danger-line">
              <DeleteForm
                locale={locale}
                id={row.id}
                intent="category.delete"
              />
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
        .from(categories)
        .orderBy(asc(categories.position), asc(categories.id))
        .limit(DASH_SIZE)
        .offset(offset),
      db.select({ n: count() }).from(categories),
    ]);
  return (
    <>
      <DashHead
        title={t("Categories", "التصنيفات")}
        note={t(
          "Organize the public catalog with localized category names and icons.",
          "نظّم الكتالوج العام بأسماء تصنيفات مترجمة وأيقونات.",
        )}
      >
        <NewLink locale={locale} to="categories/new">
          {t("New category", "تصنيف جديد")}
        </NewLink>
      </DashHead>
      <Panel>
        <Table
          locale={locale}
          head={[
            t("Category", "التصنيف"),
            t("URL slug", "الرابط"),
            t("Order", "الترتيب"),
            t("Status", "الحالة"),
            t("Actions", "الإجراءات"),
          ]}
          rows={rows.map((r) => ({
            id: r.id,
            cells: [
              <span key="cell-496" className="table-brand">
                <CategoryIcon icon={r.icon} size={17} />
                {localized(locale, r.name, r.nameAr)}
              </span>,
              <bdi key="cell-611">{r.slug}</bdi>,
              r.position,
              <Status
                key="cell-644"
                locale={locale}
                status={r.enabled ? "enabled" : "disabled"}
              />,
              <EditLink
                key="cell-715"
                locale={locale}
                to={`categories/${r.id}`}
              />,
            ],
          }))}
        />
        <DashPages dash={dash} page={page} total={total.n} route="categories" />
      </Panel>
    </>
  );
}
