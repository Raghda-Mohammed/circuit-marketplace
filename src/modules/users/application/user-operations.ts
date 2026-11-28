import { and, count, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { randomBytes } from "node:crypto";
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
import { RESET_LINK_MINUTES } from "@/modules/auth/domain/auth-rules";
import { USER_ADMIN_INTENTS } from "@/modules/users/validation/user-intents";
import { initialStoreStatus, assertStoreCapacity, afterPhoneVerified } from "@/modules/stores/application/store-lifecycle";

type Op = { path?: string; message?: string };

export async function userOperation(intent: string, f: Fields): Promise<Op | undefined> {
  switch (intent) {
    case "session.revoke": {
      const actor = await requireActor(f), current = await getSession(), target = f.raw("session");
      f.need(/^[\da-f]{64}$/.test(target) && target !== current?.digest, "Choose another session to sign out.", "اختر جلسة أخرى لتسجيل خروجها.");
      const removed = await db.delete(sessions).where(and(eq(sessions.digest, target), eq(sessions.userId, actor.id))).returning({ digest: sessions.digest });
      f.need(removed.length, "That session has already ended.", "انتهت تلك الجلسة بالفعل.");
      await record(db, actor.id, "account.session.revoked", "1");
      return { message: f.t("The session was signed out.", "تم تسجيل خروج الجلسة.") };
    }
    case "session.revokeOthers": {
      const actor = await requireActor(f), current = await getSession();
      const removed = await revokeSessions(actor.id, current?.digest);
      await record(db, actor.id, "account.session.revoked", String(removed));
      return { message: f.t(`Signed out of ${removed} other session(s).`, `تم تسجيل الخروج من ${removed} جلسة أخرى.`) };
    }
    case "profile.becomeSeller": {
      const actor = await requireActor(f), businessName = f.text("businessName", 2, 100, "Business name");
      f.need(actor.role === "customer", "Only customer accounts can open their first storefront.", "يمكن لحسابات المتسوّقين فقط فتح متجرها الأول.");
      const brand = await getSettings();
      await db.transaction(async tx => {
        await assertStoreCapacity(tx, f, brand);
        const [user] = await tx.update(users).set({ role: "seller" }).where(and(eq(users.id, actor.id), eq(users.role, "customer"))).returning({ id: users.id });
        f.need(user, "Your account already has a storefront.", "يوجد متجر مرتبط بحسابك بالفعل.");
        const status = initialStoreStatus(brand);
        const [store] = await tx.insert(businesses).values({ ownerId: actor.id, name: businessName, slug: newSlug(businessName, "store"), status }).returning({ id: businesses.id });
        await notifyAdmins(tx, `New storefront ${status === "pending" ? "awaiting review" : "joined"}: ${businessName}.`, `متجر جديد ${status === "pending" ? "بانتظار المراجعة" : "انضم"}: ${businessName}.`);
        await record(tx, actor.id, "store.registered", `${store.id} status=${status}`);
      });
      return { path: rootPath(f.lang, "/dashboard") };
    }
    case "profile.account": {
      const actor = await requireActor(f);
      const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
      f.need(user && await matchesPassword(f.password("currentPassword", 1), user.passwordHash), "Your current password is incorrect.", "كلمة مرورك الحالية غير صحيحة.");
      const name = f.text("name", 2, 100, "Name"), phone = f.phone("phone", true);
      const passwordHash = f.data.get("password") ? await hashPassword(f.password()) : undefined;
      const phoneChanged = phone !== user.phone;
      await db.transaction(async tx => {
        await tx.update(users).set({ name, phone, passwordHash, passwordChangedAt: passwordHash ? new Date() : undefined, phoneVerifiedAt: phoneChanged ? null : undefined }).where(eq(users.id, actor.id));
        if (passwordHash) await tx.delete(sessions).where(eq(sessions.userId, actor.id));
        await record(tx, actor.id, passwordHash ? "account.password.changed" : "account.updated", phoneChanged ? "phone changed; verification reset" : "");
      });
      // The administrator already proved the second factor for this session, so the replacement session keeps that state.
      if (passwordHash) await startSession(actor.id, { mfaVerified: actor.role === "admin" });
      return {};
    }
  }
}

export async function userAdminOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (!(USER_ADMIN_INTENTS as readonly string[]).includes(intent)) return;
  const a = await requireActor(f, "admin");
  const path = (section: string) => ({
    path: rootPath(f.lang, `/dashboard/${section}`),
  });
  if (intent === "user.resetLink") {
    const id = f.id()!;
    const token = randomBytes(32).toString("hex");
    await db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, id))
        .for("update");
      f.need(
        user && user.role !== "admin" && user.enabled,
        "Reset links can only be issued for enabled seller or customer accounts. Administrators recover access with the local owner-recovery tool.",
        "تُصدر روابط إعادة التعيين لحسابات البائعين والمتسوّقين المفعّلة فقط. يستعيد المدير الوصول بأداة استرداد المالك المحلية.",
      );
      await tx
        .update(passwordResets)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(passwordResets.userId, id),
            sql`${passwordResets.usedAt} is null`,
          ),
        );
      await tx.insert(passwordResets).values({
        digest: sha256(token),
        userId: id,
        createdBy: a.id,
        expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * 60_000),
      });
      await record(tx, a.id, "user.reset_link.issued", id);
    });
    const brand = await getSettings();
    const origin = brand.domain
      ? `https://${brand.domain}`
      : (process.env.PUBLIC_ORIGIN ?? "").replace(/\/$/, "");
    const link = `${origin}${rootPath(f.lang, "/auth/reset")}?token=${token}`;
    return {
      message: f.t(
        `One-time reset link (valid ${RESET_LINK_MINUTES} minutes, shown only now — send it to the account holder through a channel you trust): ${link}`,
        `رابط إعادة تعيين لمرة واحدة (صالح ${RESET_LINK_MINUTES} دقيقة ويظهر الآن فقط — أرسله لصاحب الحساب عبر قناة موثوقة): ${link}`,
      ),
    };
  }
  if (intent === "user.verifyPhone") {
    const id = f.id()!,
      brand = await getSettings();
    await db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, id))
        .for("update");
      f.need(
        user && user.role !== "admin",
        "Account not found.",
        "لم يتم العثور على الحساب.",
      );
      f.need(
        !user.phoneVerifiedAt,
        "This phone number is already verified.",
        "رقم الهاتف موثّق بالفعل.",
      );
      await tx
        .update(users)
        .set({ phoneVerifiedAt: new Date() })
        .where(eq(users.id, id));
      await afterPhoneVerified(tx, id, brand);
      await record(tx, a.id, "user.phone.verified_manually", id);
    });
    return {
      message: f.t(
        "Phone marked as verified. This decision is recorded in the audit log.",
        "تم تعليم الهاتف كموثّق. سُجّل هذا القرار في سجل التدقيق.",
      ),
    };
  }
  if (intent === "user.save" || intent === "user.delete") {
    const id = f.id("id", intent === "user.save");
    f.need(
      id !== a.id,
      "Use Account settings to update your own profile.",
      "عدّل حسابك من إعدادات الحساب.",
    );
    const passwordHash = f.data.get("password")
      ? await hashPassword(f.password())
      : undefined;
    await db.transaction(async (tx) => {
      const [user] = id
        ? await tx
            .select()
            .from(users)
            .where(eq(users.id, id))
            .limit(1)
            .for("update")
        : [];
      f.need(!id || user, "Account not found.", "لم يتم العثور على الحساب.");
      f.need(
        user?.role !== "admin",
        "Another administrator’s account cannot be changed here.",
        "لا يمكن تغيير حساب مدير آخر من هنا.",
      );
      const [demoStore] = id
        ? await tx
            .select({ id: businesses.id })
            .from(businesses)
            .where(and(eq(businesses.ownerId, id), eq(businesses.demo, true)))
            .limit(1)
        : [];
      f.need(
        !demoStore || intent === "user.delete",
        "Demo storefront accounts cannot be activated.",
        "لا يمكن تفعيل حسابات المتاجر التجريبية.",
      );
      if (intent === "user.delete") {
        const [ownedStore] = await tx
          .select({ id: businesses.id })
          .from(businesses)
          .where(eq(businesses.ownerId, id!))
          .limit(1);
        f.need(
          !ownedStore,
          "This account still owns a storefront. Remove or reassign the storefront before deleting the account.",
          "لا يزال هذا الحساب يمتلك متجراً. احذف المتجر أو انقل ملكيته قبل حذف الحساب.",
        );
        await tx
          .delete(users)
          .where(and(eq(users.id, id!), ne(users.role, "admin")));
      } else {
        const values = {
          name: f.text("name", 2, 100),
          phone: f.phone("phone", true),
          enabled: f.raw("enabled") === "on",
        };
        if (id) {
          await tx
            .update(users)
            .set({ ...values, passwordHash })
            .where(eq(users.id, id));
          if (!values.enabled || passwordHash)
            await tx.delete(sessions).where(eq(sessions.userId, id));
        } else {
          f.need(
            passwordHash,
            "A strong password is required.",
            "كلمة مرور قوية مطلوبة.",
          );
          await tx.insert(users).values({
            ...values,
            passwordHash,
            role: f.choice("role", ["admin", "customer"] as const),
          });
        }
      }
      await record(tx, a.id, intent, id || f.raw("name"));
    });
    return path("users");
  }
}
