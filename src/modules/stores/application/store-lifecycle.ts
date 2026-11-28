import { and, count, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { audit, businesses, categories, events, favorites, media, notifications, passwordResets, payments, plans, products, promotions, recoveryCodes, reports, sessions, settings, subscriptions, users } from "@/db/schema";
import { clearRate, deviceKey, endSession, getActor, getMfaChallenge, getSession, hashPassword, isKnownDevice, matchesPassword, overLimit, rate, rememberDevice, requestIdentifier, revokeSessions, secureEqual, startSession } from "@/modules/auth/infrastructure/session";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";
import { Fields, FormProblem } from "@/lib/forms/fields";
import { newSlug, requireActor, type Tx, type Writer } from "@/lib/forms/guards";
import { notify, notifyAdmins } from "@/modules/notifications/application/notify";
import { record } from "@/lib/security/audit";
import { categoryDefaults } from "@/modules/categories/domain/category-defaults";
import { feeRows, planRows } from "@/modules/payments/domain/plan-defaults";
import { MONEY, rootPath } from "@/lib/market";
import { reportReasons } from "@/modules/reports/domain/report-labels";
import { type Brand } from "@/modules/settings/domain/settings-types";
import { checkCode, issueCode, otpAvailable, OtpDeliveryFailed, OtpUnavailable } from "@/modules/auth/infrastructure/otp";
import { secretKeyConfigured, seal, sha256, unseal } from "@/lib/security/secrets";
import { hashRecovery, looksLikeRecoveryCode, newRecoveryCodes, newTotpSecret, verifyTotp } from "@/modules/auth/infrastructure/totp";

type Op = { path?: string; message?: string };

export const initialStoreStatus = (brand: Pick<Brand, "storeApproval" | "phoneVerification">) => brand.storeApproval || brand.phoneVerification === "required" ? "pending" as const : "active" as const;

/** Caps how many self-service storefronts may be created per rolling 24 hours (settings.daily_store_limit). */
export async function assertStoreCapacity(tx: Tx, f: Fields, brand: Brand) {
  await tx.execute(sql`select pg_advisory_xact_lock(6714631)`);
  const [row] = await tx.select({ n: count() }).from(businesses).where(and(eq(businesses.demo, false), gt(businesses.createdAt, sql`now() - interval '24 hours'`)));
  f.need(row.n < brand.dailyStoreLimit, "New storefront registrations are paused for today. Please try again tomorrow or contact the marketplace team.", "تم إيقاف تسجيل المتاجر الجديدة مؤقتاً لهذا اليوم. حاول غداً أو تواصل مع فريق السوق.");
}
/** After a phone is verified, a pending storefront activates automatically only when admin approval is switched off. */
export async function afterPhoneVerified(tx: Writer, userId: string, brand: Brand) {
  const [store] = await tx.select().from(businesses).where(eq(businesses.ownerId, userId)).limit(1);
  if (!store || store.status !== "pending") return;
  if (!brand.storeApproval) {
    await tx.update(businesses).set({ status: "active" }).where(eq(businesses.id, store.id));
    await notify(tx, userId, "Your phone number is verified and your storefront is now active.", "تم التحقق من رقم هاتفك وأصبح متجرك نشطاً.");
  } else await notifyAdmins(tx, `${store.name} verified its phone number and is awaiting approval.`, `تحقق ${store.name} من رقم الهاتف وينتظر الاعتماد.`);
}
