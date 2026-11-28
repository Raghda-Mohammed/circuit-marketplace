import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, products, purchaseRequests, users } from "@/db/schema";
import { Fields } from "@/lib/forms/fields";
import { requireActor } from "@/lib/forms/guards";
import { notify, notifyAdmins } from "@/modules/notifications/application/notify";
import { record } from "@/lib/security/audit";
import { rootPath } from "@/lib/market";
import { rate } from "@/modules/auth/infrastructure/session";

type Op = { path?: string; message?: string };

/**
 * Purchase requests. There is no cart or checkout: the marketplace only
 * introduces buyer and seller, who complete the deal themselves (WhatsApp).
 * A request notifies the admins and the seller; the seller sees the buyer's
 * WhatsApp, the buyer already sees the seller's.
 */
export async function purchaseOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (intent === "purchase.request") {
    const actor = await requireActor(f);
    f.need(
      await rate("purchase-request", actor.id, 20, 60),
      "You sent too many requests. Please wait a while.",
      "أرسلت طلبات كثيرة. انتظر قليلاً.",
    );
    const id = f.id("id")!;
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          productId: products.id,
          title: products.title,
          titleAr: products.titleAr,
          status: products.status,
          businessId: businesses.id,
          store: businesses.name,
          sellerId: businesses.ownerId,
          demo: businesses.demo,
        })
        .from(products)
        .innerJoin(businesses, eq(products.businessId, businesses.id))
        .where(eq(products.id, id))
        .limit(1);
      f.need(
        row && row.status === "active" && !row.demo,
        "This listing is not available.",
        "هذا الإعلان غير متاح.",
      );
      f.need(
        row.sellerId !== actor.id,
        "This is your own listing.",
        "هذا إعلانك.",
      );
      const note = f.text("note", 0, 500);
      const [request] = await tx
        .insert(purchaseRequests)
        .values({
          productId: row.productId,
          businessId: row.businessId,
          buyerId: actor.id,
          sellerId: row.sellerId,
          note,
        })
        .returning({ id: purchaseRequests.id });
      await notifyAdmins(
        tx,
        `Purchase request: customer ${actor.name} (${actor.phone}) requested "${row.title}" from seller ${row.store}.`,
        `طلب شراء: العميل ${actor.name} (${actor.phone}) طلب "${row.titleAr || row.title}" من البائع ${row.store}.`,
      );
      await notify(
        tx,
        row.sellerId,
        `Purchase request: ${actor.name} wants "${row.title}". Reach the buyer on WhatsApp: ${actor.whatsapp || actor.phone}.${note ? ` Note: ${note}` : ""}`,
        `طلب شراء: ${actor.name} يريد "${row.titleAr || row.title}". تواصل مع المشتري عبر واتساب: ${actor.whatsapp || actor.phone}.${note ? ` ملاحظة: ${note}` : ""}`,
      );
      await record(tx, actor.id, "purchase.requested", `${request.id} ${row.productId}`.slice(0, 200));
    });
    return {
      message: f.t(
        "Your request was sent to the seller and the marketplace team. The seller will contact you on WhatsApp.",
        "أُرسل طلبك إلى البائع وفريق السوق. سيتواصل معك البائع عبر واتساب.",
      ),
    };
  }
  if (intent === "purchase.status") {
    const actor = await requireActor(f);
    const id = f.id("id")!;
    const status = f.choice("status", ["contacted", "closed"] as const);
    await db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(purchaseRequests)
        .where(eq(purchaseRequests.id, id))
        .limit(1)
        .for("update");
      f.need(request, "Request not found.", "لم يتم العثور على الطلب.");
      f.need(
        actor.role === "admin" || request.sellerId === actor.id,
        "Only the seller can update this request.",
        "يمكن للبائع فقط تحديث هذا الطلب.",
      );
      await tx
        .update(purchaseRequests)
        .set({ status })
        .where(eq(purchaseRequests.id, id));
      await record(tx, actor.id, intent, `${id} ${status}`);
    });
    return { path: rootPath(f.lang, "/dashboard/requests") };
  }
  return;
}
