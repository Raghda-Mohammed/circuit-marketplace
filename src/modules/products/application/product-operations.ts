import { randomUUID } from "node:crypto";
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
import { productCodeFromId } from "@/modules/products/domain/product-code";

// product.save product.delete
type Op = { path?: string; message?: string };

export async function productOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (intent === "product.save" || intent === "product.delete") {
    const actor = await requireActor(f);
    f.need(
      actor.role !== "customer",
      "Only businesses can manage listings.",
      "إدارة الإعلانات متاحة للمتاجر فقط.",
    );
    const isAdmin = actor.role === "admin";
    const id = f.id("id", intent === "product.save");
    const photoBuffers =
      intent === "product.save" ? await f.pictures("photos") : [];
    const brand = await getSettings();
    await db.transaction(async (tx) => {
      const sellerStore = isAdmin
        ? null
        : await businessFor(f, actor.id, tx, true);
      const [peek] =
        isAdmin && id
          ? await tx
              .select({ businessId: products.businessId })
              .from(products)
              .where(eq(products.id, id))
              .limit(1)
          : [];
      f.need(
        !isAdmin || !id || peek,
        "Listing not found.",
        "لم يتم العثور على الإعلان.",
      );
      const businessId =
        sellerStore?.id || peek?.businessId || f.id("businessId")!;
      const store =
        sellerStore ??
        (
          await tx
            .select()
            .from(businesses)
            .where(eq(businesses.id, businessId))
            .limit(1)
            .for("update")
        )[0];
      f.need(store, "Storefront not found.", "لم يتم العثور على المتجر.");
      const [existing] = id
        ? await tx
            .select()
            .from(products)
            .where(and(eq(products.id, id), eq(products.businessId, store.id)))
            .limit(1)
            .for("update")
        : [];
      f.need(
        !id || existing,
        "Listing not found.",
        "لم يتم العثور على الإعلان.",
      );
      if (intent === "product.delete") {
        // Payments are retained even when their product or promotion is removed.
        const [pending] = await tx
          .select({ id: payments.id })
          .from(payments)
          .innerJoin(promotions, eq(payments.promotionId, promotions.id))
          .where(
            and(eq(promotions.productId, id!), eq(payments.status, "pending")),
          )
          .limit(1);
        f.need(
          !pending,
          "Resolve the linked payment before deleting this listing.",
          "أغلق طلب الدفع المرتبط قبل حذف الإعلان.",
        );
        await tx.delete(products).where(eq(products.id, id!));
        await record(
          tx,
          actor.id,
          isAdmin ? intent : "seller.product.deleted",
          `${id} ${existing!.title}`.slice(0, 200),
        );
        return;
      }
      const categoryId = f.id("categoryId")!;
      const [category] = await tx
        .select()
        .from(categories)
        .where(eq(categories.id, categoryId))
        .limit(1);
      f.need(
        category && (category.enabled || existing?.categoryId === categoryId),
        "Choose an active category.",
        "اختر تصنيفاً نشطاً.",
      );

      const requestedBrandId = f.id("brandId", true);
      let selectedBrandId: string | null = null;

      if (requestedBrandId) {
        const [selectedBrand] = await tx
          .select({
            id: brands.id,
            enabled: brands.enabled,
          })
          .from(brands)
          .where(eq(brands.id, requestedBrandId))
          .limit(1);

        f.need(
          selectedBrand &&
            (selectedBrand.enabled || existing?.brandId === requestedBrandId),
          "Choose an active brand.",
          "اختر علامة تجارية نشطة.",
        );

        selectedBrandId = selectedBrand.id;
      }

      const title = f.text("title", 2, 140, "Title");
      const requestedStatus = isAdmin
        ? f.choice("status", ["active", "draft", "hidden"] as const)
        : f.choice("status", ["active", "draft"] as const);
      const status =
        !isAdmin && existing?.status === "hidden" ? "hidden" : requestedStatus;
      const prior = existing
        ? await tx
            .select()
            .from(images)
            .where(eq(images.productId, existing.id))
            .orderBy(asc(images.position), asc(images.id))
        : [];
      const remove = new Set(f.data.getAll("removeImage"));
      const kept = prior.filter((x) => !remove.has(x.id));
      const quota = await currentPlan(tx, store.id);
      // Images per listing follow the plan (free 1, paid 3, hard cap 8); listings that already exceed their plan keep their current images but cannot add more.
      const imageCap = Math.min(8, Math.max(quota.imageLimit, kept.length));
      f.need(
        kept.length + photoBuffers.length <= imageCap,
        `Your plan allows ${quota.imageLimit} image(s) per listing. Upgrade to add more.`,
        `تسمح خطتك بـ ${quota.imageLimit} صور لكل إعلان. رقِّ الخطة لإضافة المزيد.`,
      );
      if (status === "active") {
        f.need(
          kept.length + photoBuffers.length > 0,
          "Upload a photo before publishing.",
          "أضف صورة قبل النشر.",
        );
        if (existing?.status !== "active") {
          f.need(
            store.status === "active" && category.enabled,
            "The store and category must be active to publish.",
            "يجب أن يكون المتجر والتصنيف نشطَين قبل النشر.",
          );
          const [total] = await tx
            .select({ value: count() })
            .from(products)
            .where(
              and(
                eq(products.businessId, store.id),
                eq(products.status, "active"),
                id ? ne(products.id, id) : undefined,
              ),
            );
          f.need(
            total.value < quota.limit,
            `Your plan allows ${quota.limit} active listings. Unpublish a listing or upgrade.`,
            `تسمح الخطة بـ ${quota.limit} إعلانات نشطة. أوقف نشر إعلان أو رقِّ الخطة.`,
          );
        }
      }
      const specs = f.text("specs", 0, 4000),
        specsAr = f.text("specsAr", 0, 4000);
      if (status === "active")
        f.need(
          specs.trim() || specsAr.trim(),
          "Add the specifications before publishing.",
          "أضف المواصفات قبل النشر.",
        );
      const price = f.price("price", brand.currency),
        oldPrice = f.raw("oldPrice").trim()
          ? f.price("oldPrice", brand.currency)
          : null;
      f.need(
        oldPrice === null || oldPrice > price,
        "The discounted price must be lower than the original price.",
        "يجب أن يكون السعر بعد الخصم أقل من السعر الأصلي.",
      );
      const props = {
        categoryId,
        brandId: selectedBrandId,
        businessId,
        title,
        titleAr: f.text("titleAr", 0, 140),
        description: f.text("description", 8, 5000, "Description"),
        descriptionAr: f.text("descriptionAr", 0, 5000),
        specs,
        specsAr,
        price,
        oldPrice,
        condition: f.choice("condition", [
          "new",
          "like_new",
          "used",
          "refurbished",
        ] as const),
        stock: f.choice("stock", [
          "in_stock",
          "limited",
          "out_of_stock",
        ] as const),
        shipping: f.choice("shipping", ["available", "not_available"] as const),
        status,
        updatedAt: new Date(),
      };
      const productId = existing?.id ?? randomUUID();
      if (!existing) {
        const productCode = productCodeFromId(productId);
        await tx.insert(products).values({
          ...props,
          id: productId,
          code: productCode,
          slug: newSlug(title, "listing"),
        });
      }
      if (existing)
        await tx.update(products).set(props).where(eq(products.id, productId));
      const removeIds = prior.filter((x) => remove.has(x.id)).map((x) => x.id);
      if (removeIds.length)
        await tx.delete(images).where(inArray(images.id, removeIds));
      const coverId = f.raw("coverId");
      const order = [
        ...kept.filter((x) => x.id === coverId),
        ...kept.filter((x) => x.id !== coverId),
      ];
      for (const [position, image] of order.entries())
        if (image.position !== position)
          await tx
            .update(images)
            .set({ position })
            .where(eq(images.id, image.id));
      for (const [position, data] of photoBuffers.entries()) {
        await tx.insert(images).values({
          productId,
          mediaId: (await storeImage(tx, data, store.id, f))!,
          position: order.length + position,
        });
      }
      if (isAdmin) await record(tx, actor.id, intent, productId);
      else if (!existing || existing.status !== status)
        await record(
          tx,
          actor.id,
          "seller.product.status",
          `${productId} ${existing?.status ?? "new"}->${status}`,
        );
    });
    return { path: rootPath(f.lang, "/dashboard/products") };
  }
}
