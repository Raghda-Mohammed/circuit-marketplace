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
export async function ProductsDash({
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
              .from(products)
              .where(
                and(
                  eq(products.id, id),
                  store ? eq(products.businessId, store.id) : undefined,
                ),
              )
              .limit(1)
          )[0];

    if (id !== "new" && !row) notFound();

    const [cats, shops, pictures, availableBrands] = await Promise.all([
      db
        .select()
        .from(categories)
        .where(
          or(
            eq(categories.enabled, true),
            row ? eq(categories.id, row.categoryId) : undefined,
          ),
        )
        .orderBy(asc(categories.position)),

      admin && !row
        ? db
            .select({ id: businesses.id, name: businesses.name })
            .from(businesses)
            .where(eq(businesses.status, "active"))
            .orderBy(asc(businesses.name))
        : [],

      row
        ? db
            .select()
            .from(images)
            .where(eq(images.productId, row.id))
            .orderBy(asc(images.position), asc(images.id))
        : [],

      db
        .select()
        .from(brands)
        .where(
          or(
            eq(brands.enabled, true),
            row?.brandId ? eq(brands.id, row.brandId) : undefined,
          ),
        )
        .orderBy(asc(brands.name)),
    ]);

    const options = <T extends Record<string, readonly [string, string]>>(
      m: T,
    ) => Object.entries(m).map(([key, v]) => [key, t(v[0], v[1])] as const);

    return (
      <>
        <Back locale={locale} to="products" label={t("Products", "المنتجات")} />

        <DashHead
          title={
            row
              ? t("Edit listing", "تعديل الإعلان")
              : t("New listing", "إعلان جديد")
          }
          note={t(
            "Add the information buyers need to contact the store with confidence.",
            "أضف المعلومات التي يحتاجها المشترون للتواصل بثقة.",
          )}
        />

        {!cats.length || (admin && !row && !shops.length) ? (
          <p className="market-note">
            {t(
              "An active category and storefront are required to create a listing.",
              "يلزم وجود تصنيف ومتجر نشطَين لإنشاء إعلان.",
            )}
          </p>
        ) : (
          <Panel className="dash-edit">
            <ActionForm
              locale={locale}
              intent="product.save"
              className="stack-form"
            >
              {row && <input type="hidden" name="id" value={row.id} />}

              {admin && !row && (
                <Select
                  label={t("Storefront", "المتجر")}
                  name="businessId"
                  choices={[
                    ["", t("Select a store", "اختر متجراً")],
                    ...shops.map((s) => [s.id, s.name] as const),
                  ]}
                  required
                />
              )}

              {/* Product names */}
              <div className="field-grid">
                <Input
                  label={t("Product name (English)", "اسم المنتج بالإنجليزية")}
                  name="title"
                  value={row?.title}
                  required
                  minLength={2}
                  maxLength={140}
                />

                <Input
                  label={t("Product name (Arabic)", "اسم المنتج بالعربية")}
                  name="titleAr"
                  value={row?.titleAr}
                  dir="rtl"
                  maxLength={140}
                />
              </div>

              {/* Category and price */}
              <div className="field-grid">
                <Select
                  label={t("Category", "التصنيف")}
                  name="categoryId"
                  value={row?.categoryId}
                  choices={[
                    ["", t("Select a category", "اختر تصنيفاً")],
                    ...cats.map(
                      (c) =>
                        [c.id, localized(locale, c.name, c.nameAr)] as const,
                    ),
                  ]}
                  required
                />

                <Input
                  label={`${t("Price", "السعر")} (${brand.currency})`}
                  name="price"
                  value={
                    row ? amountValue(row.price, brand.currency) : undefined
                  }
                  type="number"
                  min={0}
                  step="any"
                  required
                />

                <Input
                  hint={t(
                    "Optional. Shown struck through when it is higher than the price.",
                    "اختياري. يظهر مشطوباً عندما يكون أعلى من السعر.",
                  )}
                  label={`${t("Price before discount", "السعر قبل الخصم")} (${brand.currency})`}
                  name="oldPrice"
                  value={
                    row?.oldPrice
                      ? amountValue(row.oldPrice, brand.currency)
                      : undefined
                  }
                  type="number"
                  min={0}
                  step="any"
                />
              </div>

              {/* Brand */}
              <div className="field-grid">
                <Select
                  label={t("Brand", "العلامة التجارية")}
                  name="brandId"
                  value={row?.brandId ?? ""}
                  choices={[
                    ["", t("No brand", "بدون علامة تجارية")],
                    ...availableBrands.map(
                      (b) =>
                        [b.id, localized(locale, b.name, b.nameAr)] as const,
                    ),
                  ]}
                />
              </div>

              {/* Condition and availability */}
              <div className="field-grid">
                <Select
                  label={t("Condition", "الحالة")}
                  name="condition"
                  value={row?.condition ?? "new"}
                  choices={options(itemCondition)}
                />

                <Select
                  label={t("Availability", "التوفر")}
                  name="stock"
                  value={row?.stock}
                  choices={options(stockLabel)}
                />
              </div>

              {/* Shipping */}
              <div className="field-grid">
                <Select
                  label={t("Shipping", "الشحن")}
                  name="shipping"
                  value={row?.shipping ?? "not_available"}
                  choices={options(shippingLabel)}
                />

                <p className="market-note">
                  {t(
                    "Shipping is shown as unavailable unless you confirm it. Only choose “available” if you can actually ship this product.",
                    "يظهر الشحن كغير متوفر ما لم تؤكده. اختر “متوفر” فقط إذا كنت تستطيع شحن هذا المنتج فعلاً.",
                  )}
                </p>
              </div>

              {/* Descriptions */}
              <div className="field-grid">
                <Area
                  label={t("Description (English)", "الوصف بالإنجليزية")}
                  name="description"
                  value={row?.description}
                  required
                />

                <Area
                  label={t("Description (Arabic)", "الوصف بالعربية")}
                  name="descriptionAr"
                  value={row?.descriptionAr}
                  dir="rtl"
                />
              </div>

              {/* Specifications */}
              <div className="field-grid">
                <Area
                  label={t("Specifications (English)", "المواصفات بالإنجليزية")}
                  name="specs"
                  value={row?.specs}
                  max={4000}
                  hint={t(
                    "One specification per line.",
                    "مواصفة واحدة في كل سطر.",
                  )}
                />

                <Area
                  label={t("Specifications (Arabic)", "المواصفات بالعربية")}
                  name="specsAr"
                  value={row?.specsAr}
                  max={4000}
                  dir="rtl"
                />
              </div>

              {/* Photos */}
              <div className="dash-form-group">
                <h3>
                  <ImageIcon size={17} />
                  {t("Listing photos", "صور الإعلان")}
                </h3>

                <FileField
                  name="photos"
                  label={t("Add images", "أضف صوراً")}
                  multiple
                  hint={t(
                    "Up to 4 per save, 8 total. JPEG, PNG or WebP, up to 4 MB each.",
                    "حتى ٤ صور في كل حفظ، و٨ إجمالاً. JPEG أو PNG أو WebP، حتى ٤ ميغابايت للصورة.",
                  )}
                />

                {pictures.length > 0 && (
                  <div className="manage-photos">
                    {pictures.map((p, i) => (
                      <div key={p.id}>
                        <img
                          src={imagePath(p.mediaId, p.asset)}
                          alt={`${t("Listing photo", "صورة الإعلان")} ${i + 1}`}
                          loading="lazy"
                        />

                        <label className="check-field">
                          <input
                            type="radio"
                            name="coverId"
                            value={p.id}
                            defaultChecked={i === 0}
                          />
                          {t("Cover", "غلاف")}
                        </label>

                        <label className="check-field">
                          <input
                            type="checkbox"
                            name="removeImage"
                            value={p.id}
                          />
                          {t("Remove", "حذف")}
                        </label>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Publishing status */}
              {!admin && row?.status === "hidden" ? (
                <>
                  <input name="status" value="draft" type="hidden" />

                  <p className="market-note">
                    {t(
                      "This listing was moderated. Only the marketplace team can restore it.",
                      "هذا الإعلان محجوب. يمكن لفريق السوق وحده إعادته.",
                    )}
                  </p>
                </>
              ) : (
                <Select
                  label={t("Publishing status", "حالة النشر")}
                  name="status"
                  value={row?.status ?? "draft"}
                  choices={[
                    ["draft", t("Draft — not public", "مسودة — غير منشورة")],
                    [
                      "active",
                      t("Publish — public listing", "نشر — إعلان عام"),
                    ],
                    ...(admin
                      ? [
                          [
                            "hidden",
                            t("Moderate — hide listing", "إشراف — حجب الإعلان"),
                          ] as const,
                        ]
                      : []),
                  ]}
                />
              )}

              <div className="dash-form-actions">
                <Save locale={locale} />

                <Link
                  className="button button-outline"
                  href={dashUrl(locale, "products")}
                >
                  {t("Cancel", "إلغاء")}
                </Link>
              </div>
            </ActionForm>

            {row && (
              <div className="danger-line">
                <DeleteForm
                  id={row.id}
                  locale={locale}
                  intent="product.delete"
                />
              </div>
            )}
          </Panel>
        )}
      </>
    );
  }

  const { page, offset } = bounds(params),
    q = params.get("q")?.trim() ?? "",
    status = params.get("status") ?? "";

  const where = and(
    store ? eq(products.businessId, store.id) : undefined,
    q
      ? or(
          ilike(products.title, searchTerm(q)),
          ilike(products.titleAr, searchTerm(q)),
          ilike(products.code, searchTerm(q)),
        )
      : undefined,
    status === "active" || status === "draft" || status === "hidden"
      ? eq(products.status, status)
      : undefined,
  );

  const [rows, [total], tier, [active]] = await Promise.all([
    db
      .select({
        row: products,
        store: businesses.name,
        category: categories.name,
        categoryAr: categories.nameAr,
        cover: sql<
          string | null
        >`(select coalesce('/api/media/' || ${images.mediaId}::text, ${images.asset}) from ${images} where ${images.productId} = ${products.id} order by ${images.position}, ${images.id} limit 1)`,
      })
      .from(products)
      .innerJoin(businesses, eq(products.businessId, businesses.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(where)
      .orderBy(desc(products.createdAt), desc(products.id))
      .limit(DASH_SIZE)
      .offset(offset),

    db.select({ n: count() }).from(products).where(where),

    store ? currentPlan(db, store.id) : null,

    store
      ? db
          .select({ n: count() })
          .from(products)
          .where(
            and(
              eq(products.businessId, store.id),
              eq(products.status, "active"),
            ),
          )
      : [{ n: 0 }],
  ]);

  const activeIds = rows
    .filter((x) => x.row.status === "active")
    .map((x) => x.row.id);

  const visible = new Set(
    activeIds.length
      ? (
          await db
            .select({ id: products.id })
            .from(products)
            .where(and(inArray(products.id, activeIds), publicVisibility()))
        ).map((x) => x.id)
      : [],
  );

  return (
    <>
      <DashHead
        title={t("Products", "المنتجات")}
        note={
          tier
            ? t(
                `${active.n} of ${tier.limit} active slots used. Drafts don’t count toward the limit.`,
                `استخدمت ${active.n} من ${tier.limit} خانات نشطة. لا تُحتسب المسودات.`,
              )
            : t(
                "Manage and moderate listings across all storefronts.",
                "أدر إعلانات كل المتاجر وراجعها.",
              )
        }
      >
        <NewLink locale={locale} to="products/new">
          {t("New listing", "إعلان جديد")}
        </NewLink>
      </DashHead>

      {tier && active.n > tier.limit && (
        <p className="market-note">
          {t(
            "Only your newest listings within the current limit are visible to buyers. Upgrade or move older listings to draft.",
            "تظهر للمشترين أحدث إعلاناتك ضمن الحد الحالي فقط. رقِّ الخطة أو حوّل الإعلانات الأقدم إلى مسودات.",
          )}
        </p>
      )}

      <Panel>
        <form
          method="get"
          action={dashUrl(locale, "products")}
          className="table-filters"
        >
          <Input
            name="q"
            label={t("Find a listing", "ابحث عن إعلان")}
            value={q}
            placeholder={t("Search titles…", "ابحث في العناوين…")}
          />

          <Select
            name="status"
            label={t("Status", "الحالة")}
            value={status}
            choices={[
              ["", t("All statuses", "كل الحالات")],
              ...["active", "draft", "hidden"].map(
                (k) => [k, labelOf(locale, statesLabel, k)] as const,
              ),
            ]}
          />

          <button type="submit" className="button button-outline">
            <Search size={16} />
            {t("Search", "بحث")}
          </button>
        </form>

        <Table
          locale={locale}
          empty={t("No listings match", "لا توجد إعلانات مطابقة")}
          head={[
            t("Listing", "الإعلان"),
            t("Category", "التصنيف"),
            t("Price", "السعر"),
            t("Status", "الحالة"),
            t("Actions", "الإجراءات"),
          ]}
          rows={rows.map(
            ({ row, store: shop, category, categoryAr, cover }) => ({
              id: row.id,
              cells: [
                <div key="cell-307" className="table-product">
                  <span>
                    {cover ? (
                      <img src={cover} alt="" loading="lazy" />
                    ) : (
                      <Package size={17} />
                    )}
                  </span>

                  <div>
                    <strong>{localized(locale, row.title, row.titleAr)}</strong>
                    {row.code && <small>{row.code}</small>}
                    {admin && <small>{shop}</small>}
                  </div>
                </div>,

                localized(locale, category, categoryAr),

                money(row.price, brand.currency, locale),

                <div key="cell-619">
                  <Status locale={locale} status={row.status} />

                  <small>
                    {labelOf(locale, itemCondition, row.condition)} ·{" "}
                    {labelOf(locale, shippingLabel, row.shipping)}
                  </small>

                  {row.status === "active" && !visible.has(row.id) && (
                    <small className="delivery-warning">
                      {t(
                        "Not public: over plan limit or store unavailable",
                        "غير عام: تجاوز حد الخطة أو المتجر غير متاح",
                      )}
                    </small>
                  )}
                </div>,

                <div key="cell-666" className="row-actions">
                  <EditLink locale={locale} to={`products/${row.id}`} />

                  {visible.has(row.id) && (
                    <Link
                      className="text-link"
                      href={rootPath(locale, `/products/${row.slug}`)}
                    >
                      {t("View", "عرض")}
                      <DirectionArrow locale={locale} diagonal size={14} />
                    </Link>
                  )}
                </div>,
              ],
            }),
          )}
        />

        <DashPages dash={dash} page={page} total={total.n} route="products" />
      </Panel>
    </>
  );
}
