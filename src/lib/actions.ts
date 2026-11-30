"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { favorites, products } from "@/db/schema";
import {
  getActor,
  getMfaChallenge,
  rate,
  requestIdentifier,
} from "@/modules/auth/infrastructure/session";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";
import { Fields, problem, type FormState } from "@/lib/forms/fields";
import { processImageWithCloudflare } from "@/lib/storage/image-processor";
import { authOperation } from "@/modules/auth/application/auth-operations";
import {
  userOperation,
  userAdminOperation,
} from "@/modules/users/application/user-operations";
import { notificationOperation } from "@/modules/notifications/application/notification-operations";
import { reportOperation } from "@/modules/reports/application/report-operations";
import { productOperation } from "@/modules/products/application/product-operations";
import { storeOperation } from "@/modules/stores/application/store-operations";
import {
  sellerPaymentOperation,
  paymentOperation,
} from "@/modules/payments/application/payment-operations";
import { promotionOperation } from "@/modules/promotions/application/promotion-operations";
import { settingsOperation } from "@/modules/settings/application/settings-operations";
import { categoryOperation } from "@/modules/categories/application/category-operations";
import { brandOperation } from "@/modules/brands/application/brand-operations";
import { heroOperation } from "@/modules/hero/application/hero-operations";
import { purchaseOperation } from "@/modules/orders/application/purchase-operations";
import { favoriteInput } from "@/modules/products/validation/favorite";

/**
 * Per-account budgets for every authenticated mutation, per hour. Authentication, OTP and MFA flows apply their own
 * failure-aware limits inside account-ops. MUTATION_RATE_LIMIT_SCALE (0 < x ≤ 1) lets an operator tighten all budgets.
 */
const MUTATION_LIMITS: Record<string, number> = {
  "product.save": 60,
  "product.delete": 60,
  "store.save": 30,
  "store.create": 30,
  "store.delete": 20,
  "payment.request": 10,
  "payment.cancel": 20,
  "payment.review": 200,
  "payment.refund": 30,
  "promotion.save": 20,
  "promotion.repay": 10,
  "promotion.cancel": 20,
  "promotion.delete": 20,
  "promotion.review": 200,
  "settings.save": 30,
  "subscription.end": 30,
  "category.save": 60,
  "category.delete": 30,
  "brand.save": 60,
  "hero.save": 30,
  "hero.delete": 30,
  "plan.save": 60,
  "plan.delete": 30,
  "user.save": 60,
  "user.delete": 30,
  "user.resetLink": 20,
  "user.verifyPhone": 30,
  "report.review": 200,
  "profile.account": 10,
  "profile.becomeSeller": 3,
  "notification.read": 60,
  "session.revoke": 30,
  "session.revokeOthers": 10,
  report: 20,
  "purchase.request": 20,
  "purchase.status": 60,
  "mfa.recovery": 5,
  "phone.verify.confirm": 30,
  "phone.verify.send": 20,
};
const GLOBAL_PER_IP = 600;
function scaled(max: number) {
  const scale = Number(process.env.MUTATION_RATE_LIMIT_SCALE ?? 1);
  return Math.max(
    2,
    Math.ceil(
      max * (Number.isFinite(scale) && scale > 0 && scale <= 1 ? scale : 1),
    ),
  );
}
async function withinBudget(intent: string) {
  const ip = await requestIdentifier();
  if (
    ip !== "unattributed" &&
    !(await rate("mutations-ip", ip, GLOBAL_PER_IP, 10))
  )
    return false;
  const limit = MUTATION_LIMITS[intent];
  if (!limit) return true;
  const who =
    (await getActor())?.id ?? (await getMfaChallenge())?.userId ?? `ip:${ip}`;
  return rate(`mutation:${intent}`, who, scaled(limit), 60);
}

export async function mutate(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const f = new Fields(data, processImageWithCloudflare),
    intent = f.raw("_intent");
  let result: { path?: string; message?: string } | undefined;
  try {
    if (
      intent !== "setup" &&
      intent !== "signout" &&
      !(await getSettings()).installedAt
    ) {
      return {
        ok: false,
        message: f.t(
          "This marketplace has not been installed yet. The owner must complete setup first.",
          "لم تتم تهيئة هذا السوق بعد. يجب على المالك إكمال الإعداد أولاً.",
        ),
      };
    }
    if (!(await withinBudget(intent)))
      return {
        ok: false,
        message: f.t(
          "You’re doing that too often. Please wait a few minutes and try again.",
          "تقوم بهذا الإجراء بشكل متكرر جداً. انتظر بضع دقائق ثم حاول مجدداً.",
        ),
      };
    result =
      (await authOperation(intent, f)) ??
      (await userOperation(intent, f)) ??
      (await notificationOperation(intent, f)) ??
      (await reportOperation(intent, f)) ??
      (await productOperation(intent, f)) ??
      (await storeOperation(intent, f)) ??
      (await sellerPaymentOperation(intent, f)) ??
      (await promotionOperation(intent, f)) ??
      (await settingsOperation(intent, f)) ??
      (await categoryOperation(intent, f)) ??
      (await brandOperation(intent, f)) ??
      (await heroOperation(intent, f)) ??
      (await purchaseOperation(intent, f)) ??
      (await paymentOperation(intent, f)) ??
      (await userAdminOperation(intent, f));
    if (!result)
      return {
        ok: false,
        message: f.t("This action isn’t available.", "هذا الإجراء غير متاح."),
      };
  } catch (e) {

    return { ok: false, message: problem(e, f) };
  }
  revalidatePath("/", "layout");
  if (result.path) redirect(result.path);
  return {
    ok: true,
    message: result.message ?? f.t("Changes saved.", "تم حفظ التغييرات."),
  };
}

export async function setFavorite(id: string, saved: boolean) {
  const actor = await getActor();
  if (!actor || !favoriteInput.safeParse({ id, saved }).success) return false;
  if (!(await rate("favorites", actor.id, 120, 10))) return false;
  try {
    if (saved) {
      const [product] = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, id), publicVisibility()))
        .limit(1);
      if (!product) return false;
      await db
        .insert(favorites)
        .values({ userId: actor.id, productId: id })
        .onConflictDoNothing();
    } else
      await db
        .delete(favorites)
        .where(
          and(eq(favorites.userId, actor.id), eq(favorites.productId, id)),
        );
    revalidatePath("/en/favorites");
    revalidatePath("/ar/favorites");
    return true;
  } catch {
    return false;
  }
}
