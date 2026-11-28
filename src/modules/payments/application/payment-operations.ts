import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, passwordResets, payments, plans, products, promotions, reports, sessions, settings, subscriptions, users } from "@/db/schema";
import { randomBytes } from "node:crypto";
import { otpAvailable } from "@/modules/auth/infrastructure/otp";
import { sha256 } from "@/lib/security/secrets";
import { hashPassword } from "@/modules/auth/infrastructure/session";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { Fields } from "@/lib/forms/fields";
import { notify, notifyAdmins } from "@/modules/notifications/application/notify";
import { record } from "@/lib/security/audit";
import { requireActor, businessFor } from "@/lib/forms/guards";
import { storeImage } from "@/lib/storage/uploads";
import { cleanSlug, currencyDigits, MONEY, rootPath } from "@/lib/market";
import { icons } from "@/modules/categories/domain/category-defaults";
import { currentPlan } from "@/modules/payments/infrastructure/plan.repository";
import { PAYMENT_ADMIN_INTENTS } from "@/modules/payments/validation/payment-intents";

type Op = { path?: string; message?: string };

export async function sellerPaymentOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (intent === "payment.request") {
    const actor = await requireActor(f, "seller"),
      brand = await getSettings();
    await db.transaction(async (tx) => {
      const store = await businessFor(f, actor.id, tx, true);
      f.need(
        store.status === "active" && !store.demo,
        "This storefront cannot request a subscription.",
        "لا يمكن لهذا المتجر طلب اشتراك.",
      );
      const [plan] = await tx
        .select()
        .from(plans)
        .where(
          and(
            eq(plans.id, f.id("planId")!),
            eq(plans.enabled, true),
            ne(plans.key, "free"),
          ),
        )
        .limit(1);
      f.need(plan, "Choose an available paid tier.", "اختر باقة متاحة.");
      f.need(
        plan.price === 0 ||
          brand.paymentInstructions ||
          brand.paymentInstructionsAr,
        "Manual payment details are not configured. Contact the marketplace owner.",
        "لم تُضبط تعليمات الدفع. تواصل مع مالك السوق.",
      );
      const [payment] = await tx
        .insert(payments)
        .values({
          businessId: store.id,
          businessName: store.name,
          planId: plan.id,
          kind: "subscription",
          label: plan.name,
          amount: plan.price,
          currency: brand.currency,
          durationDays: plan.durationDays,
          productLimit: plan.productLimit,
          reference: plan.price
            ? f.text("reference", 3, 180, "Transfer reference")
            : "No transfer required",
        })
        .returning({ id: payments.id });
      await record(
        tx,
        actor.id,
        "seller.payment.requested",
        `${payment.id} subscription ${plan.key} ${plan.price} ${brand.currency}`,
      );
      await notifyAdmins(
        tx,
        `Manual payment submitted by ${store.name}.`,
        `أرسل ${store.name} طلب دفع يدوي.`,
      );
    });
    return { path: rootPath(f.lang, "/dashboard/payments") };
  }
  if (intent === "payment.cancel") {
    const actor = await requireActor(f, "seller"),
      store = await businessFor(f, actor.id);
    const id = f.id()!;
    const [row] = await db
      .update(payments)
      .set({ status: "cancelled", reviewedAt: new Date() })
      .where(
        and(
          eq(payments.id, id),
          eq(payments.businessId, store.id),
          eq(payments.status, "pending"),
        ),
      )
      .returning({
        id: payments.id,
        kind: payments.kind,
        amount: payments.amount,
        currency: payments.currency,
      });
    f.need(
      row,
      "This payment request cannot be cancelled.",
      "لا يمكن إلغاء طلب الدفع هذا.",
    );
    await record(
      db,
      actor.id,
      "seller.payment.cancelled",
      `${row.id} ${row.kind} ${row.amount} ${row.currency}`,
    );
    return {};
  }}

export async function paymentOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (!(PAYMENT_ADMIN_INTENTS as readonly string[]).includes(intent)) return;
  const a = await requireActor(f, "admin");
  const path = (section: string) => ({
    path: rootPath(f.lang, `/dashboard/${section}`),
  });
  if (intent === "subscription.end") {
    const id = f.id()!;
    await db.transaction(async (tx) => {
      const [store] = await tx
        .select()
        .from(businesses)
        .where(eq(businesses.id, id))
        .for("update");
      f.need(store, "Storefront not found.", "لم يتم العثور على المتجر.");
      const [updated] = await tx
        .update(subscriptions)
        .set({ expiresAt: new Date() })
        .where(
          and(
            eq(subscriptions.businessId, id),
            sql`${subscriptions.expiresAt} > now()`,
          ),
        )
        .returning({ id: subscriptions.businessId });
      f.need(
        updated,
        "There is no active paid subscription.",
        "لا يوجد اشتراك مدفوع نشط.",
      );
      await notify(
        tx,
        store.ownerId,
        "The marketplace ended your paid plan. Your store is now on Free.",
        "أنهت إدارة السوق باقتك المدفوعة. متجرك الآن على الباقة المجانية.",
      );
      await record(tx, a.id, intent, id);
    });
    return {};
  }
  if (intent === "payment.review") {
    const id = f.id()!,
      next = f.choice("status", ["approved", "rejected"] as const),
      note = f.text("note", 0, 500);
    await db.transaction(async (tx) => {
      const peek = (
        await tx.select().from(payments).where(eq(payments.id, id)).limit(1)
      )[0];
      f.need(
        peek?.businessId,
        "Payment or store not found.",
        "لم يتم العثور على طلب الدفع أو المتجر.",
      );
      const [store] = await tx
        .select()
        .from(businesses)
        .where(eq(businesses.id, peek.businessId))
        .for("update");
      const [payment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, id))
        .for("update");
      f.need(
        store && payment?.status === "pending",
        "This request has already been reviewed.",
        "تمت مراجعة هذا الطلب مسبقاً.",
      );
      if (next === "approved") {
        f.need(
          store.status === "active",
          "Restore the storefront before approving payment.",
          "فعّل المتجر قبل اعتماد الدفع.",
        );
        if (payment.kind === "subscription") {
          const [plan] = payment.planId
            ? await tx
                .select()
                .from(plans)
                .where(eq(plans.id, payment.planId))
                .limit(1)
            : [];
          f.need(
            plan?.enabled &&
              payment.durationDays &&
              payment.productLimit !== null,
            "The requested plan is no longer available.",
            "الخطة المطلوبة لم تعد متاحة.",
          );
          const [current] = await tx
            .select()
            .from(subscriptions)
            .where(eq(subscriptions.businessId, store.id))
            .limit(1);
          const now = new Date();
          const same = current?.planId === plan.id && current.expiresAt > now;
          const expiresAt = new Date(
            (same ? +current.expiresAt : +now) +
              payment.durationDays * 86_400_000,
          );
          const values = {
            planId: plan.id,
            expiresAt,
            startedAt: same ? current.startedAt : now,
            productLimit: payment.productLimit,
          };
          await tx
            .insert(subscriptions)
            .values({ businessId: store.id, ...values })
            .onConflictDoUpdate({
              target: subscriptions.businessId,
              set: values,
            });
        } else {
          const [promo] = payment.promotionId
            ? await tx
                .select()
                .from(promotions)
                .where(
                  and(
                    eq(promotions.id, payment.promotionId),
                    eq(promotions.businessId, store.id),
                  ),
                )
                .limit(1)
                .for("update")
            : [];
          f.need(
            promo &&
              promo.status !== "rejected" &&
              promo.status !== "cancelled" &&
              promo.endsAt > new Date(),
            "The promotion is expired, rejected or cancelled. Confirm with the seller offline before recording this transfer.",
            "العرض منتهٍ أو مرفوض أو ملغى. تواصل مع البائع خارج المنصّة قبل تسجيل هذا التحويل.",
          );
          await tx
            .update(promotions)
            .set({ paid: true })
            .where(eq(promotions.id, promo.id));
        }
      }
      await tx
        .update(payments)
        .set({ status: next, note, reviewedAt: new Date(), reviewedBy: a.id })
        .where(eq(payments.id, id));
      await notify(
        tx,
        store.ownerId,
        `Your payment request for ${payment.label} was ${next}.${note ? ` ${note}` : ""}`,
        `تم ${next === "approved" ? "اعتماد" : "رفض"} طلب الدفع الخاص بـ ${payment.label}.${note ? ` ${note}` : ""}`,
      );
      await record(tx, a.id, `payment.${next}`, id);
    });
    return {};
  }
  if (intent === "payment.refund") {
    const id = f.id()!,
      note = f.text("note", 3, 500, "Refund note");
    await db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, id))
        .for("update");
      f.need(
        payment?.status === "approved",
        "Only approved payments can be recorded as refunded.",
        "يمكن تسجيل الاسترداد للمدفوعات المعتمدة فقط.",
      );
      await tx
        .update(payments)
        .set({
          status: "refunded",
          note,
          reviewedAt: new Date(),
          reviewedBy: a.id,
        })
        .where(eq(payments.id, id));
      if (payment.kind === "subscription" && payment.businessId) {
        const [activeSubscription] = await tx
          .select({
            planId: subscriptions.planId,
            expiresAt: subscriptions.expiresAt,
          })
          .from(subscriptions)
          .where(
            and(
              eq(subscriptions.businessId, payment.businessId),
              sql`${subscriptions.expiresAt} > now()`,
            ),
          )
          .for("update");
        f.need(
          !activeSubscription || activeSubscription.planId !== payment.planId,
          "End the matching active subscription before recording this refund. This prevents a refunded plan from remaining active.",
          "أنه الاشتراك النشط المرتبط بهذه الدفعة قبل تسجيل الاسترداد، حتى لا تظل باقة مستردة نشطة.",
        );
      }
      if (payment.promotionId) {
        const [promo] = await tx
          .select()
          .from(promotions)
          .where(eq(promotions.id, payment.promotionId))
          .for("update");
        if (promo && promo.status !== "rejected")
          await tx
            .update(promotions)
            .set({ status: "cancelled", paid: false })
            .where(eq(promotions.id, promo.id));
      }
      const [store] = payment.businessId
        ? await tx
            .select({ ownerId: businesses.ownerId })
            .from(businesses)
            .where(eq(businesses.id, payment.businessId))
        : [];
      if (store)
        await notify(
          tx,
          store.ownerId,
          `A refund was recorded for ${payment.label}: ${note}`,
          `تم تسجيل استرداد لـ ${payment.label}: ${note}`,
        );
      await record(
        tx,
        a.id,
        "payment.refunded",
        `${id} ${payment.kind} ${payment.amount} ${payment.currency}`,
      );
    });
    return {
      message: f.t(
        "Refund recorded. No money moves through this software; reconcile the transfer in your own banking channel.",
        "تم تسجيل الاسترداد. لا تمرّ الأموال عبر هذا البرنامج؛ سوّ التحويل عبر قناتك المصرفية.",
      ),
    };
  }
  if (intent === "plan.save" || intent === "plan.delete") {
    const id = f.id("id", intent === "plan.save"),
      brand = await getSettings();
    await db.transaction(async (tx) => {
      const [old] = id
        ? await tx
            .select()
            .from(plans)
            .where(eq(plans.id, id))
            .limit(1)
            .for("update")
        : [];
      f.need(!id || old, "Plan not found.", "لم يتم العثور على الخطة.");
      if (intent === "plan.delete") {
        f.need(
          old?.key !== "free",
          "The fallback Free plan cannot be removed.",
          "لا يمكن حذف الخطة المجانية الافتراضية.",
        );
        const [linkedPayment] = await tx
          .select({ id: payments.id })
          .from(payments)
          .where(eq(payments.planId, id!))
          .limit(1);
        const [linkedSubscription] = await tx
          .select({ businessId: subscriptions.businessId })
          .from(subscriptions)
          .where(eq(subscriptions.planId, id!))
          .limit(1);
        f.need(
          !linkedPayment && !linkedSubscription,
          "This plan has payment or subscription history and cannot be deleted. Disable it instead; historical records must remain intact.",
          "لهذه الباقة سجل مدفوعات أو اشتراكات ولا يمكن حذفها. عطّلها بدلاً من ذلك للحفاظ على السجلات التاريخية.",
        );
        await tx.delete(plans).where(eq(plans.id, id!));
      } else {
        const name = f.text("name", 2, 60);
        const values = {
          name,
          nameAr: f.text("nameAr", 2, 60),
          price: old?.key === "free" ? 0 : f.price("price", brand.currency),
          enabled: old?.key === "free" || f.raw("enabled") === "on",
          position: f.number("position", 0, 999),
          productLimit: f.number("productLimit", 0, 10000),
          durationDays: f.number("durationDays", 1, 730),
        };
        if (id) await tx.update(plans).set(values).where(eq(plans.id, id));
        else {
          const key = cleanSlug(f.raw("key") || name);
          f.need(
            key !== "free" && key.length >= 2,
            "Choose a distinct plan key.",
            "اختر مفتاحاً مختلفاً للخطة.",
          );
          await tx.insert(plans).values({ ...values, key });
        }
      }
      await record(tx, a.id, intent, id || f.raw("name"));
    });
    return path("plans");
  }
}
