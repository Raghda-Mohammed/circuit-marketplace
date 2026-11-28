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

export async function notificationOperation(intent: string, f: Fields): Promise<Op | undefined> {
  switch (intent) {
    case "notification.read": {
      const actor = await requireActor(f);
      await db.update(notifications).set({ read: true }).where(eq(notifications.userId, actor.id));
      return {};
    }
  }
}
