import { and, asc, count, eq, ne, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, images, payments, plans, products, promotions, users } from "@/db/schema";
import { notify, notifyAdmins } from "@/modules/notifications/application/notify";
import { hashPassword } from "@/modules/auth/infrastructure/session";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { businessFor, newSlug, requireActor } from "@/lib/forms/guards";
import { currentPlan } from "@/modules/payments/infrastructure/plan.repository";
import { Fields } from "@/lib/forms/fields";
import { record } from "@/lib/security/audit";
import { storeImage } from "@/lib/storage/uploads";
import { rootPath } from "@/lib/market";

// product.save product.delete
type Op = { path?: string; message?: string };

export async function storeOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (intent === "store.create") {
    const actor = await requireActor(f, "admin");
    const name = f.text("name", 2, 100, "Business name"),
      passwordHash = await hashPassword(f.password());
    await db.transaction(async (tx) => {
      // Stores created by an administrator are vouched for by that administrator and start active; the decision is audited.
      const [owner] = await tx
        .insert(users)
        .values({
          name: f.text("ownerName", 2, 100),
          phone: f.phone("ownerPhone", true),
          passwordHash,
          role: "seller",
        })
        .returning({ id: users.id });
      const [store] = await tx
        .insert(businesses)
        .values({
          ownerId: owner.id,
          name,
          nameAr: f.text("nameAr", 0, 100),
          slug: newSlug(name, "store"),
        })
        .returning({ id: businesses.id });
      await record(tx, actor.id, intent, store.id);
    });
    return { path: rootPath(f.lang, "/dashboard/businesses") };
  }
  if (intent === "store.save") {
    const actor = await requireActor(f);
    f.need(
      actor.role !== "customer",
      "Storefront owners only.",
      "متاح لأصحاب المتاجر فقط.",
    );
    const photo = await f.picture("logo");
    const admin = actor.role === "admin";
    await db.transaction(async (tx) => {
      const id = admin
        ? f.id()!
        : (await businessFor(f, actor.id, tx, true)).id;
      const [row] = await tx
        .select()
        .from(businesses)
        .where(eq(businesses.id, id))
        .limit(1);
      f.need(row, "Storefront not found.", "لم يتم العثور على المتجر.");
      const nextStatus = admin
        ? f.choice("status", ["active", "suspended", "pending"] as const)
        : undefined;
      if (admin && nextStatus === "active" && row.status !== "active") {
        const brand = await getSettings();
        const [owner] = await tx
          .select({ verified: users.phoneVerifiedAt })
          .from(users)
          .where(eq(users.id, row.ownerId));
        f.need(
          brand.phoneVerification !== "required" || owner?.verified,
          "Phone verification is required on this marketplace and this seller has not verified their phone yet. Verify it out of band from the Users page first.",
          "التحقق من الهاتف مطلوب في هذا السوق ولم يتحقق البائع من هاتفه بعد. وثّقه من صفحة المستخدمين أولاً.",
        );
      }
      const values = {
        name: f.text("name", 2, 100, "Business name"),
        nameAr: f.text("nameAr", 0, 100),
        description: f.text("description", 0, 1500),
        descriptionAr: f.text("descriptionAr", 0, 1500),
        city: f.text("city", 0, 100),
        cityAr: f.text("cityAr", 0, 100),
        phone: f.phone("phone"),
        whatsapp: f.phone("whatsapp"),
        logoId: photo
          ? await storeImage(tx, photo, id, f)
          : f.raw("removeLogo")
            ? null
            : undefined,
        status: nextStatus,
        verified: admin ? f.raw("verified") === "on" : undefined,
      };
      await tx.update(businesses).set(values).where(eq(businesses.id, id));
      if (admin && nextStatus && nextStatus !== row.status) {
        const words = {
          active: ["approved and is now active", "معتمد وأصبح نشطاً"],
          suspended: ["suspended", "موقوف"],
          pending: ["back under review", "قيد المراجعة مجدداً"],
        }[nextStatus];
        await notify(
          tx,
          row.ownerId,
          `Your storefront is ${words[0]}.`,
          `متجرك ${words[1]}.`,
        );
      }
      await record(
        tx,
        actor.id,
        admin ? intent : "seller.store.updated",
        admin && nextStatus !== row.status
          ? `${id} status ${row.status}->${nextStatus}`
          : id,
      );
    });
    return admin ? { path: rootPath(f.lang, "/dashboard/businesses") } : {};
  }
  if (intent === "store.delete") {
    const actor = await requireActor(f, "admin"),
      id = f.id()!;
    await db.transaction(async (tx) => {
      const [store] = await tx
        .select()
        .from(businesses)
        .where(eq(businesses.id, id))
        .for("update");
      f.need(store, "Storefront not found.", "لم يتم العثور على المتجر.");
      const [pending] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.businessId, id), eq(payments.status, "pending")))
        .limit(1);
      f.need(
        !pending,
        "Resolve outstanding payments before removing the store.",
        "أغلق طلبات الدفع المعلقة قبل حذف المتجر.",
      );
      await tx.delete(businesses).where(eq(businesses.id, id));
      await tx.execute(
        sql`update users set role = 'customer' where id = ${store.ownerId} and role = 'seller'`,
      );
      await record(tx, actor.id, intent, id);
    });
    return { path: rootPath(f.lang, "/dashboard/businesses") };
  }
}
