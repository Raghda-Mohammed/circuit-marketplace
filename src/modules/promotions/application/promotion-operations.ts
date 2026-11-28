import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, payments, products, promotions, users } from "@/db/schema";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { visibleIds } from "@/modules/products/infrastructure/visibility";
import { businessFor, requireActor, type Writer } from "@/lib/forms/guards";
import { Fields } from "@/lib/forms/fields";
import { notify, notifyAdmins } from "@/modules/notifications/application/notify";
import { record } from "@/lib/security/audit";
import { storeImage } from "@/lib/storage/uploads";
import { rootPath } from "@/lib/market";

type Store = typeof businesses.$inferSelect;
type Placement = {
  id?: string;
  kind: "sponsored" | "offer" | "banner";
  productId: string | null;
  startsAt: Date;
  endsAt: Date;
};
// reasonMessage
/** Peak number of approved homepage banners live at any instant within [startsAt, endsAt), excluding one placement. */
export async function bannerPeak(
  tx: Writer,
  startsAt: Date,
  endsAt: Date,
  excludeId?: string,
) {
  const result = await tx.execute(sql`with live as (
      select ${promotions.startsAt} as starts_at, ${promotions.endsAt} as ends_at from ${promotions}
      where ${promotions.kind} = 'banner' and ${promotions.status} = 'approved' and ${promotions.endsAt} > ${startsAt} and ${promotions.startsAt} < ${endsAt}
        and ${promotions.id} <> coalesce(${excludeId ?? null}::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
    ), points as (select ${startsAt}::timestamptz as t union select starts_at from live where starts_at > ${startsAt})
    select coalesce(max((select count(*) from live where live.starts_at <= p.t and live.ends_at > p.t)), 0)::int as peak from points p`);
  return Number((result.rows[0] as { peak?: number } | undefined)?.peak ?? 0);
}

/** A placement may only be approved (or kept approved) when buyers will actually see it. */
export async function assertDeliverable(
  tx: Writer,
  f: Fields,
  placement: Placement,
  store: Store,
  bannerSlots: number,
) {
  const [owner] = await tx
    .select({ enabled: users.enabled })
    .from(users)
    .where(eq(users.id, store.ownerId));
  f.need(
    store.status === "active" && owner?.enabled && !store.demo,
    "The storefront must be active and its account enabled before a placement can run.",
    "يجب أن يكون المتجر نشطاً وحسابه مفعّلاً قبل تشغيل الترويج.",
  );
  f.need(
    placement.endsAt > new Date(),
    "The placement end date has already passed.",
    "انتهى تاريخ هذا الترويج بالفعل.",
  );
  if (placement.kind === "banner") {
    const peak = await bannerPeak(
      tx,
      placement.startsAt,
      placement.endsAt,
      placement.id,
    );
    f.need(
      peak < bannerSlots,
      `All ${bannerSlots} homepage banner slot(s) are taken for part of those dates. Choose other dates or increase the inventory in Settings.`,
      `جميع خانات إعلانات الصفحة الرئيسية (${bannerSlots}) محجوزة في جزء من تلك الفترة. اختر تواريخ أخرى أو زد المخزون من الإعدادات.`,
    );
    return;
  }
  f.need(
    placement.productId,
    "Choose a listing for this placement.",
    "اختر إعلاناً لهذا الترويج.",
  );
  const [visible] = await tx
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.id, placement.productId),
        eq(products.businessId, store.id),
        eq(products.status, "active"),
        inArray(products.id, visibleIds()),
      ),
    )
    .limit(1);
  f.need(
    visible,
    "Only a published listing that buyers can currently see may be promoted. Drafts, moderated listings, and listings beyond the plan limit are not eligible.",
    "يمكن ترويج الإعلانات المنشورة والظاهرة للمشترين فقط. المسودات والإعلانات المحجوبة أو المتجاوزة لحد الخطة غير مؤهلة.",
  );
}

export async function promotionOperation(
  intent: string,
  f: Fields,
): Promise<{ path?: string; message?: string } | undefined> {
  if (!intent.startsWith("promotion.")) return;
  const a = await requireActor(f),
    admin = a.role === "admin",
    brand = await getSettings();
  f.need(
    a.role !== "customer",
    "Only sellers can create promotions.",
    "العروض متاحة للبائعين فقط.",
  );
  const id = f.id("id", intent === "promotion.save");
  const photo =
    intent === "promotion.save" ? await f.picture("photo") : undefined;
  let message: string | undefined;
  await db.transaction(async (tx) => {
    const peek = id
      ? (
          await tx
            .select()
            .from(promotions)
            .where(eq(promotions.id, id))
            .limit(1)
        )[0]
      : undefined;
    f.need(!id || peek, "Promotion not found.", "لم يتم العثور على العرض.");
    const store = admin
      ? (
          await tx
            .select()
            .from(businesses)
            .where(eq(businesses.id, peek?.businessId || f.id("businessId")!))
            .for("update")
        )[0]
      : await businessFor(f, a.id, tx, true);
    f.need(
      store && (!peek || peek.businessId === store.id),
      "Promotion not found.",
      "لم يتم العثور على العرض.",
    );
    const [existing] = id
      ? await tx
          .select()
          .from(promotions)
          .where(
            and(eq(promotions.id, id), eq(promotions.businessId, store.id)),
          )
          .for("update")
      : [];
    f.need(!id || existing, "Promotion not found.", "لم يتم العثور على العرض.");
    const pendingPayment = existing
      ? (
          await tx
            .select({ id: payments.id })
            .from(payments)
            .where(
              and(
                eq(payments.promotionId, existing.id),
                eq(payments.status, "pending"),
              ),
            )
            .limit(1)
        )[0]
      : undefined;

    if (intent === "promotion.review") {
      f.need(
        admin && existing,
        "Only the marketplace team can review promotions.",
        "مراجعة العروض متاحة لفريق السوق فقط.",
      );

      const status = f.choice("status", [
          "approved",
          "pending",
          "rejected",
          "cancelled",
        ] as const),
        note = f.text("note", 0, 300),
        rejectionReason = f.text("rejectionReason", 0, 300),
        rejectionReasonEn = f.text("rejectionReasonEn", 0, 300);

      f.need(
        existing.status !== "cancelled" || status === "cancelled",
        "A cancelled placement cannot be reactivated. Create a new promotion instead.",
        "لا يمكن إعادة تفعيل ترويج ملغى. أنشئ ترويجاً جديداً بدلاً منه.",
      );

      f.need(
        status !== "rejected" ||
          (rejectionReason.trim().length > 0 &&
            rejectionReasonEn.trim().length > 0),
        "Rejection reasons in Arabic and English are required.",
        "سبب الرفض بالعربية والإنجليزية إلزامي.",
      );

      if (status === "approved") {
        f.need(
          !existing.fee || existing.paid,
          "Record the approved transfer before approving a paid placement.",
          "سجّل اعتماد التحويل قبل اعتماد ترويج مدفوع.",
        );
        await assertDeliverable(tx, f, existing, store, brand.bannerSlots);
      }

      await tx
        .update(promotions)
        .set({
          status,
          ...(status === "rejected"
            ? {
                rejectionReason: rejectionReason.trim(),
                rejectionReasonEn: rejectionReasonEn.trim(),
              }
            : {}),
        })
        .where(eq(promotions.id, existing.id));

      if ((status === "rejected" || status === "cancelled") && pendingPayment) {
        await tx
          .update(payments)
          .set({
            status: status === "rejected" ? "rejected" : "cancelled",
            reviewedAt: new Date(),
            reviewedBy: a.id,
            note: note || `Promotion ${status}`,
          })
          .where(eq(payments.id, pendingPayment.id));
      }

      if (status === "cancelled" && existing.paid)
        message = f.t(
          "Placement cancelled. The approved transfer is still recorded; open the payment to record a refund if one was issued.",
          "تم إلغاء الترويج. ما يزال التحويل المعتمد مسجلاً؛ افتح الدفعة لتسجيل الاسترداد إن تم.",
        );

      const ar = {
        approved: "معتمد",
        pending: "قيد المراجعة",
        rejected: "مرفوض",
        cancelled: "ملغى",
      }[status];

      const reasonMessage =
        status === "rejected"
          ? ` Rejection reason: ${rejectionReasonEn.trim()}`
          : "";

      const reasonMessageAr =
        status === "rejected" ? ` سبب الرفض: ${rejectionReason.trim()}` : "";

      await notify(
        tx,
        store.ownerId,
        `Your promotion “${existing.title}” is ${status}.${note ? ` ${note}` : ""}${reasonMessage}`,
        `حالة عرضك «${existing.title}»: ${ar}.${note ? ` ${note}` : ""}${reasonMessageAr}`,
      );

      await record(
        tx,
        a.id,
        `promotion.${status}`,
        `${existing.id}${note ? ` ${note}` : ""}${
          status === "rejected"
            ? ` Rejection reason (AR): ${rejectionReason.trim()} | Rejection reason (EN): ${rejectionReasonEn.trim()}`
            : ""
        }`,
      );

      return;
    }

    if (intent === "promotion.cancel") {
      f.need(
        existing && existing.status !== "cancelled",
        "This promotion is already cancelled.",
        "هذا الترويج ملغى بالفعل.",
      );
      await tx
        .update(promotions)
        .set({ status: "cancelled" })
        .where(eq(promotions.id, existing.id));
      if (pendingPayment)
        await tx
          .update(payments)
          .set({
            status: "cancelled",
            reviewedAt: new Date(),
            note: admin
              ? "Promotion cancelled by the marketplace"
              : "Promotion cancelled by the seller",
          })
          .where(eq(payments.id, pendingPayment.id));
      if (existing.paid)
        await notifyAdmins(
          tx,
          `${store.name} cancelled the paid promotion “${existing.title}”. Decide on a refund and record it on the payment.`,
          `ألغى ${store.name} الترويج المدفوع «${existing.title}». قرّر بشأن الاسترداد وسجّله على الدفعة.`,
        );
      if (admin)
        await notify(
          tx,
          store.ownerId,
          `The marketplace cancelled your promotion “${existing.title}”.`,
          `ألغت إدارة السوق ترويجك «${existing.title}».`,
        );
      await record(
        tx,
        a.id,
        admin ? intent : "seller.promotion.cancelled",
        `${existing.id} ${existing.kind} fee=${existing.fee} paid=${existing.paid}`,
      );
      message = existing.paid
        ? f.t(
            "Promotion cancelled. The approved payment remains on record; the marketplace will contact you about any refund.",
            "تم إلغاء الترويج. تبقى الدفعة المعتمدة مسجّلة وستتواصل معك إدارة السوق بشأن أي استرداد.",
          )
        : f.t("Promotion cancelled.", "تم إلغاء الترويج.");
      return;
    }
    if (intent === "promotion.delete") {
      f.need(existing, "Promotion not found.", "لم يتم العثور على العرض.");
      f.need(
        !pendingPayment,
        "Cancel or review the linked payment before deleting the promotion.",
        "ألغِ طلب الدفع المرتبط أو راجعه قبل حذف العرض.",
      );
      f.need(
        !existing.paid,
        "A placement with an approved payment is kept for the records. Cancel it instead of deleting it.",
        "يُحتفظ بالترويج الذي له دفعة معتمدة في السجلات. ألغِه بدلاً من حذفه.",
      );
      await tx.delete(promotions).where(eq(promotions.id, existing.id));
      await record(
        tx,
        a.id,
        admin ? intent : "seller.promotion.deleted",
        `${existing.id} ${existing.kind}`,
      );
      return;
    }
    if (intent === "promotion.repay") {
      f.need(
        !admin &&
          existing &&
          existing.status !== "cancelled" &&
          existing.fee > 0 &&
          !existing.paid &&
          existing.endsAt > new Date() &&
          !pendingPayment,
        "This promotion cannot accept another transfer request.",
        "لا يمكن لهذا الترويج قبول طلب تحويل آخر.",
      );
      f.need(
        brand.paymentInstructions || brand.paymentInstructionsAr,
        "Manual payment details are not configured.",
        "لم تُضبط تعليمات الدفع اليدوي.",
      );
      await tx
        .update(promotions)
        .set({ status: "pending" })
        .where(eq(promotions.id, existing.id));
      const [payment] = await tx
        .insert(payments)
        .values({
          businessId: store.id,
          businessName: store.name,
          promotionId: existing.id,
          kind: existing.kind,
          label: existing.title,
          amount: existing.fee,
          currency: brand.currency,
          reference: f.text("reference", 3, 180),
        })
        .returning({ id: payments.id });
      await record(
        tx,
        a.id,
        "seller.payment.requested",
        `${payment.id} ${existing.kind} ${existing.fee} ${brand.currency} resubmitted`,
      );
      await notifyAdmins(
        tx,
        `A new transfer reference was submitted by ${store.name}.`,
        `أضاف ${store.name} مرجع تحويل جديداً.`,
      );
      return;
    }
    f.need(intent === "promotion.save", "Unknown action.", "إجراء غير معروف.");
    f.need(
      admin || (store.status === "active" && !store.demo),
      "This store cannot request a promotion.",
      "لا يمكن لهذا المتجر طلب عرض.",
    );
    f.need(
      existing?.status !== "cancelled",
      "A cancelled promotion cannot be edited. Create a new one.",
      "لا يمكن تعديل ترويج ملغى. أنشئ ترويجاً جديداً.",
    );
    if (existing && !admin)
      f.need(
        !existing.fee && existing.status !== "approved",
        "A paid or approved promotion cannot be edited by the seller.",
        "لا يمكن للبائع تعديل عرض مدفوع أو معتمد.",
      );
    const kind =
      existing?.kind ??
      f.choice("kind", ["sponsored", "offer", "banner"] as const);
    const productId = kind === "banner" ? null : f.id("productId")!;
    const [product] = productId
      ? await tx
          .select()
          .from(products)
          .where(
            and(eq(products.id, productId), eq(products.businessId, store.id)),
          )
          .limit(1)
      : [];
    f.need(
      kind === "banner" || product,
      "Choose a listing from this storefront.",
      "اختر إعلاناً من هذا المتجر.",
    );
    const offerPrice =
      kind === "offer" ? f.price("offerPrice", brand.currency) : null;
    f.need(
      offerPrice === null || (product && offerPrice < product.price),
      "The offer must be below the regular price.",
      "يجب أن يكون سعر العرض أقل من السعر العادي.",
    );
    const startsAt = f.date("startsAt"),
      endsAt = f.date("endsAt");
    f.need(
      endsAt > startsAt &&
        endsAt > new Date() &&
        +endsAt - +startsAt <= 366 * 86_400_000,
      "Choose a future end date within one year of the start date.",
      "اختر تاريخ انتهاء مستقبلياً خلال سنة من تاريخ البداية.",
    );
    const fee =
      existing?.fee ??
      (admin
        ? 0
        : kind === "banner"
          ? brand.bannerFee
          : kind === "sponsored"
            ? brand.sponsoredFee
            : brand.offerFee);
    f.need(
      !fee ||
        existing ||
        brand.paymentInstructions ||
        brand.paymentInstructionsAr,
      "Manual payment details are not configured.",
      "لم تُضبط تعليمات الدفع اليدوي.",
    );
    // Never accept (or charge for) a placement that cannot be delivered right now: hidden/draft/over-limit listings and sold-out banner windows are rejected up front.
    await assertDeliverable(
      tx,
      f,
      { id: existing?.id, kind, productId, startsAt, endsAt },
      store,
      brand.bannerSlots,
    );
    const mediaId =
      kind === "banner"
        ? photo
          ? await storeImage(tx, photo, store.id, f)
          : existing?.mediaId
        : null;
    const title = f.text("title", 2, 100),
      titleAr = f.text("titleAr", 0, 100);
    const values = {
      businessId: store.id,
      productId,
      kind,
      title,
      titleAr,
      offerPrice,
      startsAt,
      endsAt,
      fee,
      mediaId,
      status: admin
        ? (existing?.status ?? ("pending" as const))
        : ("pending" as const),
    };
    const promoId =
      existing?.id ??
      (
        await tx
          .insert(promotions)
          .values(values)
          .returning({ id: promotions.id })
      )[0].id;
    if (existing)
      await tx.update(promotions).set(values).where(eq(promotions.id, promoId));
    if (!existing && fee) {
      const [payment] = await tx
        .insert(payments)
        .values({
          businessId: store.id,
          businessName: store.name,
          promotionId: promoId,
          kind,
          label: title,
          amount: fee,
          currency: brand.currency,
          reference: f.text("reference", 3, 180, "Transfer reference"),
        })
        .returning({ id: payments.id });
      await record(
        tx,
        a.id,
        "seller.payment.requested",
        `${payment.id} ${kind} ${fee} ${brand.currency}`,
      );
    }
    if (admin) await record(tx, a.id, intent, promoId);
    else {
      await record(
        tx,
        a.id,
        existing ? "seller.promotion.updated" : "seller.promotion.requested",
        `${promoId} ${kind} fee=${fee}`,
      );
      await notifyAdmins(
        tx,
        `${store.name} requested a promotion.`,
        `طلب متجر ${store.name} إضافة عرض.`,
      );
    }
  });
  if (["promotion.delete", "promotion.save"].includes(intent))
    return { path: rootPath(f.lang, "/dashboard/promotions") };
  return message ? { message } : {};
}
