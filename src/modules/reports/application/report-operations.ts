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

export async function reportOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (intent === "report") {
    switch (intent) {
    case "report": {
      const actor = await requireActor(f);
      f.need(await rate("report", actor.id, 5, 60), "Too many reports. Please try later.", "بلاغات كثيرة. حاول لاحقاً.");
      const reason = f.choice("reason", reportReasons);
      const details = f.text("details", 0, 1000);
      const [product] = await db.select({ id: products.id, title: products.title, ownerId: businesses.ownerId }).from(products)
        .innerJoin(businesses, eq(products.businessId, businesses.id)).where(and(eq(products.id, f.id()!), publicVisibility())).limit(1);
      f.need(product, "This listing is no longer available.", "لم يعد هذا الإعلان متاحاً.");
      f.need(product.ownerId !== actor.id, "You cannot report your own listing. Edit it from your dashboard instead.", "لا يمكنك الإبلاغ عن إعلانك. عدّله من لوحة التحكم.");
      // The database also enforces this with a partial unique index; the check here produces a clear message.
      const [existing] = await db.select({ id: reports.id }).from(reports)
        .where(and(eq(reports.productId, product.id), eq(reports.userId, actor.id), or(eq(reports.status, "new"), eq(reports.status, "under_review")))).limit(1);
      f.need(!existing, "You already have an open report for this listing. The marketplace team is reviewing it.", "لديك بلاغ مفتوح لهذا الإعلان. يراجعه فريق السوق.");
      // Only the product reference, reason and details come from the client. Status, reviewer and notes are server-controlled.
      await db.transaction(async tx => {
        const [row] = await tx.insert(reports).values({ productId: product.id, productTitle: product.title, reason, details, userId: actor.id }).returning({ id: reports.id });
        await record(tx, actor.id, "report.submitted", `${row.id} ${reason}`);
        await notifyAdmins(tx, `A listing was reported (${reason}): ${product.title}.`, `ورد بلاغ عن إعلان (${reason}): ${product.title}.`);
      });
      return { message: f.t("Report received. The marketplace team will review this listing. Thank you.", "استلمنا البلاغ. سيراجع فريق السوق هذا الإعلان. شكراً لك.") };
    }
    }
    return;
  }
  if (intent !== "report.review") return;
  const a = await requireActor(f, "admin");
  const path = (section: string) => ({
    path: rootPath(f.lang, `/dashboard/${section}`),
  });
    const id = f.id()!,
      next = f.choice("status", [
        "new",
        "under_review",
        "resolved",
        "rejected",
      ] as const);
    const notes = f.text("adminNotes", 0, 2000);
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(reports)
        .set({
          status: next,
          adminNotes: notes,
          reviewedBy: a.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(reports.id, id))
        .returning({ id: reports.id, userId: reports.userId });
      f.need(row, "Report not found.", "البلاغ غير موجود.");
      if (row.userId && (next === "resolved" || next === "rejected"))
        await notify(
          tx,
          row.userId,
          `Your report was ${next}. Thank you for helping keep the marketplace safe.`,
          "تم البت في بلاغك. شكراً لمساعدتك في الحفاظ على سلامة السوق.",
        );
      // Moderation of the listing itself stays a separate, deliberate step in Products. A report never auto-suspends.
      await record(tx, a.id, `report.${next}`, `${id}${notes ? " noted" : ""}`);
    });
    return {};}
