import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, products, purchaseRequests, users } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { DashHead, Panel, Save, Select, Table, type Dash } from "@/components/ui/dashboard";
import { dateText, localized, rootPath, tr } from "@/lib/market";

const statusLabel = {
  new: ["New", "جديد"],
  contacted: ["Contacted", "تم التواصل"],
  closed: ["Closed", "مغلق"],
} as const;

/** Purchase requests inbox: admins see everything, sellers their store's requests (with the buyer's WhatsApp), buyers their own requests. */
export async function RequestsDash({ dash }: { dash: Dash }) {
  const { locale, actor } = dash,
    t = (a: string, b: string) => tr(locale, a, b),
    admin = actor.role === "admin";
  const rows = await db
    .select({
      request: purchaseRequests,
      title: products.title,
      titleAr: products.titleAr,
      slug: products.slug,
      code: products.code,
      store: businesses.name,
      storeSlug: businesses.slug,
      sellerWhatsapp: businesses.whatsapp,
      buyerName: users.name,
      buyerWhatsapp: users.whatsapp,
      buyerPhone: users.phone,
    })
    .from(purchaseRequests)
    .innerJoin(products, eq(purchaseRequests.productId, products.id))
    .innerJoin(businesses, eq(purchaseRequests.businessId, businesses.id))
    .innerJoin(users, eq(purchaseRequests.buyerId, users.id))
    .where(
      admin
        ? undefined
        : actor.role === "seller"
          ? eq(purchaseRequests.sellerId, actor.id)
          : eq(purchaseRequests.buyerId, actor.id),
    )
    .orderBy(desc(purchaseRequests.createdAt));
  const canUpdate = admin || actor.role === "seller";
  return (
    <>
      <DashHead
        title={t("Purchase requests", "طلبات الشراء")}
        note={
          admin
            ? t(
                "Every buyer request across the marketplace. Deals close directly between buyer and seller over WhatsApp.",
                "كل طلبات المشترين في السوق. تتم الصفقات مباشرة بين المشتري والبائع عبر واتساب.",
              )
            : actor.role === "seller"
              ? t(
                  "Buyers who asked for your listings. Contact them on WhatsApp to close the deal.",
                  "المشترون المهتمون بإعلاناتك. تواصل معهم عبر واتساب لإتمام الصفقة.",
                )
              : t(
                  "Your requests. The seller contacts you on WhatsApp; you can also reach the seller directly.",
                  "طلباتك. يتواصل معك البائع عبر واتساب، ويمكنك أيضاً مراسلة البائع مباشرة.",
                )
        }
      />
      <Panel>
        <Table
          locale={locale}
          empty={t("No purchase requests yet", "لا طلبات شراء بعد")}
          head={[
            t("Listing", "الإعلان"),
            actor.role === "customer" ? t("Seller", "البائع") : t("Buyer", "المشتري"),
            t("Status", "الحالة"),
            ...(canUpdate ? [t("Update", "تحديث")] : []),
          ]}
          rows={rows.map((row) => ({
            id: row.request.id,
            cells: [
              <div key="cell-p">
                <Link
                  className="text-link"
                  href={rootPath(locale, `/products/${row.slug}`)}
                >
                  <strong>{localized(locale, row.title, row.titleAr)}</strong>
                </Link>
                {row.code && <small>{row.code}</small>}
                <small>
                  {row.store} · {dateText(row.request.createdAt, locale)}
                </small>
                {row.request.note && (
                  <span className="long-copy">{row.request.note}</span>
                )}
              </div>,
              <div key="cell-c">
                {actor.role === "customer" ? (
                  <>
                    <strong>{row.store}</strong>
                    {row.sellerWhatsapp && (
                      <a
                        className="text-link"
                        dir="ltr"
                        href={`https://wa.me/${row.sellerWhatsapp.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {row.sellerWhatsapp}
                      </a>
                    )}
                  </>
                ) : (
                  <>
                    <strong>{row.buyerName}</strong>
                    <a
                      className="text-link"
                      dir="ltr"
                      href={`https://wa.me/${(row.buyerWhatsapp || row.buyerPhone).replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {row.buyerWhatsapp || row.buyerPhone}
                    </a>
                  </>
                )}
              </div>,
              <small key="cell-s">
                {t(...((statusLabel[row.request.status as keyof typeof statusLabel] ?? statusLabel.new) as [string, string]))}
              </small>,
              ...(canUpdate
                ? [
                    <ActionForm key="cell-u" locale={locale} intent="purchase.status">
                      <input type="hidden" name="id" value={row.request.id} />
                      <div className="form-pair">
                        <Select
                          name="status"
                          label={t("Set status", "تعيين الحالة")}
                          value={row.request.status}
                          choices={(["contacted", "closed"] as const).map(
                            (k) => [k, t(...(statusLabel[k] as [string, string]))] as const,
                          )}
                        />
                        <Save locale={locale}>{t("Update", "تحديث")}</Save>
                      </div>
                    </ActionForm>,
                  ]
                : []),
            ],
          }))}
        />
      </Panel>
    </>
  );
}
