/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { BadgeCheck, ImageIcon, Package, Search, Store } from "lucide-react";
import { z } from "zod";
import { db } from "@/db";
import { brands, businesses, categories, images, products, users } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { DirectionArrow } from "@/components/ui/icons";
import { Area, Back, bounds, CheckField, DASH_SIZE, DashHead, DashPages, dashUrl, DeleteForm, EditLink, FileField, Input, NewLink, Panel, Save, Select, Status, Table, type Dash } from "@/components/ui/dashboard";
import { currentPlan } from "@/modules/payments/infrastructure/plan.repository";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";
import { amountValue, dateText, imagePath, itemCondition, labelOf, localized, money, rootPath, statesLabel, stockLabel, shippingLabel, tr } from "@/lib/market";
import { type StoreRow, validId, searchTerm } from "@/components/shared/dash-utils";
export async function StoreDash({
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
  if (admin && !id) {
    const { page, offset } = bounds(params),
      q = params.get("q")?.trim() ?? "";
    const where = q
      ? or(
          ilike(businesses.name, searchTerm(q)),
          ilike(businesses.nameAr, searchTerm(q)),
        )
      : undefined;
    const [rows, [total]] = await Promise.all([
      db
        .select({ row: businesses, owner: users.name })
        .from(businesses)
        .innerJoin(users, eq(businesses.ownerId, users.id))
        .where(where)
        .orderBy(desc(businesses.createdAt), desc(businesses.id))
        .limit(DASH_SIZE)
        .offset(offset),
      db.select({ n: count() }).from(businesses).where(where),
    ]);
    return (
      <>
        <DashHead
          title={t("Businesses", "المتاجر")}
          note={t(
            "Manage marketplace storefronts, verification and visibility.",
            "أدر متاجر السوق والتحقّق منها وظهورها.",
          )}
        >
          <NewLink locale={locale} to="businesses/new">
            {t("New business", "متجر جديد")}
          </NewLink>
        </DashHead>
        <Panel>
          <form
            method="get"
            action={dashUrl(locale, "businesses")}
            className="table-filters"
          >
            <Input
              name="q"
              label={t("Find a business", "ابحث عن متجر")}
              value={q}
            />
            <button className="button button-outline" type="submit">
              <Search size={15} />
              {t("Search", "بحث")}
            </button>
          </form>
          <Table
            locale={locale}
            head={[
              t("Storefront", "المتجر"),
              t("Account", "الحساب"),
              t("Joined", "الانضمام"),
              t("Status", "الحالة"),
              t("Actions", "الإجراءات"),
            ]}
            rows={rows.map(({ row, owner }) => ({
              id: row.id,
              cells: [
                <span key="cell-221" className="table-brand">
                  {localized(locale, row.name, row.nameAr)}
                  {row.verified && (
                    <BadgeCheck size={16} className="verified" />
                  )}
                  {row.demo && <small>{t("Demo", "تجريبي")}</small>}
                </span>,
                owner,
                dateText(row.createdAt, locale),
                <Status key="cell-453" locale={locale} status={row.status} />,
                <EditLink
                  key="cell-500"
                  locale={locale}
                  to={`businesses/${row.id}`}
                />,
              ],
            }))}
          />
          <DashPages
            dash={dash}
            page={page}
            total={total.n}
            route="businesses"
          />
        </Panel>
      </>
    );
  }
  if (admin && id === "new")
    return (
      <>
        <Back
          locale={locale}
          to="businesses"
          label={t("Businesses", "المتاجر")}
        />
        <DashHead
          title={t("Create a business", "إنشاء متجر")}
          note={t(
            "Create a storefront and its separate seller account. Share the initial password securely; the seller can change it after signing in.",
            "أنشئ متجراً وحساب بائع منفصلاً. شارك كلمة المرور الأولية بأمان، ويمكن للبائع تغييرها بعد تسجيل الدخول.",
          )}
        />
        <Panel className="dash-edit">
          <ActionForm
            className="stack-form"
            locale={locale}
            intent="store.create"
          >
            <div className="field-grid">
              <Input
                label={t("Seller name", "اسم البائع")}
                name="ownerName"
                required
                minLength={2}
                maxLength={100}
              />
              <Input
                label={t("Seller account phone", "هاتف حساب البائع")}
                name="ownerPhone"
                type="tel"
                dir="ltr"
                required
                maxLength={30}
              />
            </div>
            <Input
              label={t("Initial password", "كلمة المرور الأولية")}
              name="password"
              type="password"
              dir="ltr"
              required
              minLength={10}
              maxLength={128}
            />
            <div className="field-grid">
              <Input
                label={t("Business name (English)", "اسم المتجر بالإنجليزية")}
                name="name"
                required
                minLength={2}
                maxLength={100}
              />
              <Input
                label={t("Business name (Arabic)", "اسم المتجر بالعربية")}
                name="nameAr"
                dir="rtl"
                maxLength={100}
              />
            </div>
            <div>
              <Save locale={locale}>
                {t("Create storefront", "إنشاء المتجر")}
              </Save>
            </div>
          </ActionForm>
        </Panel>
      </>
    );
  if (admin && (!id || !validId(id))) notFound();
  const row =
    store ??
    (
      await db.select().from(businesses).where(eq(businesses.id, id!)).limit(1)
    )[0];
  if (!row) notFound();
  const tier = admin ? await currentPlan(db, row.id) : null;
  return (
    <>
      {admin && (
        <Back
          locale={locale}
          to="businesses"
          label={t("Businesses", "المتاجر")}
        />
      )}
      <DashHead
        title={
          admin
            ? localized(locale, row.name, row.nameAr)
            : t("My storefront", "متجري")
        }
        note={t(
          "The public profile and contact information buyers see.",
          "الملف العام وبيانات التواصل التي يراها المشترون.",
        )}
      >
        {row.status === "active" && (
          <Link
            href={rootPath(locale, `/stores/${row.slug}`)}
            className="button button-outline"
          >
            <Store size={17} />
            {t("View storefront", "عرض المتجر")}
            <DirectionArrow locale={locale} diagonal size={15} />
          </Link>
        )}
      </DashHead>
      <Panel className="dash-edit" title={t("Store profile", "ملف المتجر")}>
        <ActionForm locale={locale} intent="store.save" className="stack-form">
          <input type="hidden" name="id" value={row.id} />
          <div className="field-grid">
            <Input
              label={t("Business name (English)", "اسم المتجر بالإنجليزية")}
              name="name"
              value={row.name}
              required
              maxLength={100}
            />
            <Input
              label={t("Business name (Arabic)", "اسم المتجر بالعربية")}
              name="nameAr"
              value={row.nameAr}
              dir="rtl"
              maxLength={100}
            />
          </div>
          <div className="field-grid">
            <Area
              label={t("Description (English)", "الوصف بالإنجليزية")}
              name="description"
              value={row.description}
              max={1500}
            />
            <Area
              label={t("Description (Arabic)", "الوصف بالعربية")}
              name="descriptionAr"
              value={row.descriptionAr}
              max={1500}
              dir="rtl"
            />
          </div>
          <div className="field-grid">
            <Input
              label={t("City (English)", "المدينة بالإنجليزية")}
              name="city"
              value={row.city}
              maxLength={100}
            />
            <Input
              label={t("City (Arabic)", "المدينة بالعربية")}
              name="cityAr"
              value={row.cityAr}
              dir="rtl"
              maxLength={100}
            />
          </div>
          <div className="field-grid">
            <Input
              label={t("Public phone number", "رقم الهاتف العام")}
              name="phone"
              value={row.phone}
              type="tel"
              dir="ltr"
              maxLength={30}
              hint={t(
                "Include + and the country code. Leave blank to hide it.",
                "أضف رمز الدولة وعلامة +. اتركه فارغاً لإخفائه.",
              )}
            />
            <Input
              label={t("Public WhatsApp number", "رقم واتساب العام")}
              name="whatsapp"
              value={row.whatsapp}
              type="tel"
              dir="ltr"
              maxLength={30}
            />
          </div>
          <div className="dash-form-group">
            {row.logoId && (
              <img className="edit-logo" src={imagePath(row.logoId)} alt="" />
            )}
            <FileField
              label={t("Storefront logo", "شعار المتجر")}
              name="logo"
              hint="JPEG / PNG / WebP · 4 MB"
            />
            {row.logoId && (
              <CheckField
                name="removeLogo"
                label={t("Remove logo", "إزالة الشعار")}
              />
            )}
          </div>
          {admin && (
            <div className="field-grid">
              <Select
                label={t("Store status", "حالة المتجر")}
                name="status"
                value={row.status}
                choices={[
                  [
                    "pending",
                    t("Pending review — not public", "قيد المراجعة — غير عام"),
                  ],
                  ["active", t("Approved — active", "معتمد — نشط")],
                  ["suspended", t("Suspended", "موقوف")],
                ]}
              />
              <CheckField
                name="verified"
                checked={row.verified}
                label={t("Verified business", "متجر موثّق")}
              />
            </div>
          )}
          <div>
            <Save locale={locale} />
          </div>
        </ActionForm>
        {admin && (
          <div className="danger-line">
            <DeleteForm
              id={row.id}
              locale={locale}
              intent="store.delete"
              text={t("Delete storefront", "حذف المتجر")}
            />
          </div>
        )}
      </Panel>
      {tier && (
        <Panel
          title={t("Effective subscription", "الاشتراك الفعّال")}
          note={
            localized(locale, tier.name, tier.nameAr) +
            ` · ${tier.limit} ` +
            t("active slots", "خانات نشطة")
          }
        >
          {tier.expiresAt && (
            <div className="dashboard-inline">
              <span>
                {t("Expires", "ينتهي")} {dateText(tier.expiresAt, locale)}
              </span>
              <ActionForm
                locale={locale}
                intent="subscription.end"
                className="inline-action"
                confirm={t(
                  "End the subscription now? The store will return to the Free limit.",
                  "إنهاء الاشتراك الآن؟ سيعود المتجر إلى حد الباقة المجانية.",
                )}
              >
                <input type="hidden" name="id" value={row.id} />
                <button
                  className="button button-outline button-small"
                  type="submit"
                >
                  {t("End subscription", "إنهاء الاشتراك")}
                </button>
              </ActionForm>
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
