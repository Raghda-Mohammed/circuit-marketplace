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
import { SIGNIN_LIMITS, OTP_LIMITS, MFA_LIMITS, RESET_LINK_MINUTES, safeNext } from "@/modules/auth/domain/auth-rules";
import { initialStoreStatus, assertStoreCapacity, afterPhoneVerified } from "@/modules/stores/application/store-lifecycle";

/**
 * Sign-in throttling designed so attackers cannot lock legitimate users out:
 *  - per network address: all attempts (needs TRUST_PROXY_IP_HEADER for attribution);
 *  - per (network, phone): failures only;
 *  - per phone across all networks: failures only, skipped for devices that signed in successfully before;
 *  - per known device: its own failure budget.
 */


type Op = { path?: string; message?: string };

function otpFailure(f: Fields, error: unknown): never {
  if (error instanceof OtpUnavailable) throw new FormProblem(f.t("Text-message codes are not available on this marketplace yet.", "رموز الرسائل النصية غير متاحة في هذا السوق بعد."));
  if (error instanceof OtpDeliveryFailed) throw new FormProblem(f.t("The code could not be sent right now. Please try again in a few minutes.", "تعذّر إرسال الرمز الآن. حاول مرة أخرى بعد دقائق."));
  throw error;
}
async function sendLimits(f: Fields, target: string) {
  const ip = await requestIdentifier();
  f.need(await rate("otp-send-ip", ip, ip === "unattributed" ? 200 : OTP_LIMITS.sendPerIp, 60), "Too many code requests from your network. Try again later.", "طلبات رموز كثيرة من شبكتك. حاول لاحقاً.");
  return await rate("otp-send", target, OTP_LIMITS.sendPerPhone, 15) && await rate("otp-send-day", target, OTP_LIMITS.sendPerPhoneDay, 24 * 60);
}

export async function authOperation(intent: string, f: Fields): Promise<Op | undefined> {
  switch (intent) {
    case "signin": {
      const L = SIGNIN_LIMITS, ip = await requestIdentifier(), attributed = ip !== "unattributed";
      const phone = f.phone("phone", true), next = safeNext(f.raw("next"));
      f.need(await rate("signin-ip", ip, attributed ? L.perIp : 600, L.windowMinutes), "Too many sign-in attempts from your network. Try again in 15 minutes.", "محاولات دخول كثيرة من شبكتك. حاول بعد ١٥ دقيقة.");
      const [user] = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
      const device = await deviceKey(), known = !!user && !!device && await isKnownDevice(user.id), pair = `${ip}|${phone}`;
      if (known) f.need(!await overLimit("signin-fail-device", device!, L.deviceFailures), "Too many failed attempts on this device. Try again in 15 minutes.", "محاولات فاشلة كثيرة على هذا الجهاز. حاول بعد ١٥ دقيقة.");
      else {
        f.need(!(attributed && await overLimit("signin-fail-pair", pair, L.pairFailures)), "Too many failed attempts for this account from your network. Try again in 15 minutes or reset your password.", "محاولات فاشلة كثيرة لهذا الحساب من شبكتك. حاول بعد ١٥ دقيقة أو أعد تعيين كلمة المرور.");
        f.need(!await overLimit("signin-fail-phone", phone, L.phoneFailures), "This account is temporarily protected after repeated failed sign-ins. Sign in from a device you have used before, wait an hour, or reset your password.", "هذا الحساب محمي مؤقتاً بعد محاولات دخول فاشلة متكررة. سجّل الدخول من جهاز استخدمته سابقاً أو انتظر ساعة أو أعد تعيين كلمة المرور.");
      }
      const valid = await matchesPassword(f.password("password", 1), user?.passwordHash);
      if (!valid || !user?.enabled) {
        if (known) await rate("signin-fail-device", device!, L.deviceFailures, L.windowMinutes);
        else {
          if (attributed) await rate("signin-fail-pair", pair, L.pairFailures, L.windowMinutes);
          await rate("signin-fail-phone", phone, L.phoneFailures, L.phoneWindowMinutes);
        }
      }
      f.need(valid && user?.enabled, "Incorrect phone number or password.", "رقم الهاتف أو كلمة المرور غير صحيح.");
      if (attributed) await clearRate("signin-fail-pair", pair);
      if (known) await clearRate("signin-fail-device", device!);
      await rememberDevice(user.id);
      await startSession(user.id, { mfaVerified: false });
      if (user.role === "admin") {
        await record(db, user.id, "auth.signin.password", "awaiting second factor");
        return { path: `${rootPath(f.lang, "/auth/mfa")}${next ? `?next=${encodeURIComponent(next)}` : ""}` };
      }
      return { path: next || rootPath(f.lang, user.role === "customer" ? "/" : "/dashboard") };
    }
    case "signout":
      await endSession();
      return { path: rootPath(f.lang) };
    case "register": {
      const ip = await requestIdentifier();
      f.need(await rate("register", ip, ip === "unattributed" ? 100 : 10, 60), "Too many registrations. Please try later.", "طلبات التسجيل كثيرة. حاول لاحقاً.");
      const role = f.choice("role", ["seller", "customer"]);
      const name = f.text("name", 2, 100, "Name"), phone = f.phone("phone", true);
      const whatsapp = f.phone("whatsapp", true);
      f.need(
        f.raw("terms") === "on",
        "You must accept the terms of use to register.",
        "يجب الموافقة على شروط الاستخدام للتسجيل.",
      );
      const businessName = role === "seller" ? f.text("businessName", 2, 100, "Business name") : "";
      const passwordHash = await hashPassword(f.password());
      const brand = await getSettings();
      const user = await db.transaction(async (tx) => {
        if (role === "seller") await assertStoreCapacity(tx, f, brand);
        const [created] = await tx.insert(users).values({ name, phone, whatsapp, termsAcceptedAt: new Date(), passwordHash, role }).returning({ id: users.id });
        if (role === "seller") {
          const status = initialStoreStatus(brand);
          const [store] = await tx.insert(businesses).values({ ownerId: created.id, name: businessName, slug: newSlug(businessName, "store"), status }).returning({ id: businesses.id });
          await notifyAdmins(tx, status === "pending" ? `New storefront awaiting review: ${businessName}.` : `A new business joined: ${businessName}.`, status === "pending" ? `متجر جديد بانتظار المراجعة: ${businessName}.` : `انضم متجر جديد: ${businessName}.`);
          await record(tx, created.id, "store.registered", `${store.id} status=${status}`);
        }
        return created;
      });
      await rememberDevice(user.id);
      await startSession(user.id);
      return { path: rootPath(f.lang, role === "seller" ? "/dashboard" : "/") };
    }
    case "setup": {
      const token = process.env.SETUP_TOKEN;
      f.need(token && token.length >= 24, "Setup is locked until the operator sets SETUP_TOKEN.", "الإعداد مغلق حتى يضبط المشغّل رمز التهيئة.");
      const ip = await requestIdentifier();
      f.need(await rate("setup", ip, 12, 30), "Too many attempts. Please try later.", "محاولات كثيرة. حاول لاحقاً.");
      f.need(secureEqual(f.text("token", 1, 250), token), "Invalid installation token.", "رمز التهيئة غير صحيح.");
      const brand = f.text("brand", 2, 60, "Marketplace name"), brandAr = f.text("brandAr", 0, 60) || brand;
      const name = f.text("name", 2, 100, "Owner name"), phone = f.phone("phone", true);
      const passwordHash = await hashPassword(f.password());
      const currency = f.choice("currency", MONEY), defaultLocale = f.choice("defaultLocale", ["en", "ar"]);
      const id = await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(6714629)`);
        const [existing] = await tx.select().from(settings).where(eq(settings.id, 1));
        f.need(!existing?.installedAt, "This marketplace is already installed.", "هذا السوق مُثبّت بالفعل.");
        const occupied = await installationBlockers(tx);
        f.need(occupied.length === 0, `This database already contains data (${occupied.join(", ")}). Installation only runs on an empty database; remove demo records or point DATABASE_URL at a fresh database.`, `تحتوي قاعدة البيانات على بيانات مسبقة (${occupied.join("، ")}). تعمل التهيئة على قاعدة بيانات فارغة فقط؛ أزل السجلات التجريبية أو استخدم قاعدة بيانات جديدة.`);
        const [admin] = await tx.insert(users).values({ name, phone, passwordHash, role: "admin" }).returning({ id: users.id });
        await tx.insert(categories).values(categoryDefaults).onConflictDoNothing();
        await tx.insert(plans).values(planRows(currency)).onConflictDoNothing();
        const values = { installedAt: new Date(), brand, brandAr, currency, defaultLocale, ...feeRows(currency) };
        if (existing) await tx.update(settings).set(values).where(and(eq(settings.id, 1), isNull(settings.installedAt)));
        else await tx.insert(settings).values({ id: 1, ...values });
        await record(tx, admin.id, "installation.completed", `currency=${currency}`);
        return admin.id;
      });
      await rememberDevice(id);
      // The owner must enroll an authenticator before the administrator session becomes usable.
      await startSession(id, { mfaVerified: false });
      return { path: rootPath(f.lang, "/auth/mfa") };
    }
    case "mfa.begin": {
      const challenge = await getMfaChallenge();
      f.need(challenge, "Your sign-in expired. Sign in again to continue.", "انتهت جلسة الدخول. سجّل الدخول مجدداً للمتابعة.");
      f.need(secretKeyConfigured(), "Administrator MFA cannot be set up because APP_SECRET_KEY is not configured on the server. Ask the operator to set it (32+ random characters) and restart.", "لا يمكن إعداد التحقق الثنائي لأن APP_SECRET_KEY غير مضبوط على الخادم. اطلب من المشغّل ضبطه (٣٢ حرفاً عشوائياً على الأقل) وإعادة التشغيل.");
      const [user] = await db.select({ totpSecret: users.totpSecret }).from(users).where(eq(users.id, challenge.userId));
      f.need(!user?.totpSecret, "An authenticator is already enrolled. Enter its current code.", "تم تسجيل تطبيق مصادقة بالفعل. أدخل رمزه الحالي.");
      f.need(await rate("mfa-begin", challenge.userId, 10, 60), "Too many setup attempts. Try again later.", "محاولات إعداد كثيرة. حاول لاحقاً.");
      await db.update(users).set({ totpPending: seal(JSON.stringify({ secret: newTotpSecret(), codes: newRecoveryCodes() })) }).where(eq(users.id, challenge.userId));
      return {};
    }
    case "mfa.confirm": {
      const challenge = await getMfaChallenge();
      f.need(challenge, "Your sign-in expired. Sign in again to continue.", "انتهت جلسة الدخول. سجّل الدخول مجدداً للمتابعة.");
      f.need(!await overLimit("mfa-fail", challenge.userId, MFA_LIMITS.failures), "Too many incorrect codes. Wait 15 minutes and try again.", "رموز خاطئة كثيرة. انتظر ١٥ دقيقة وحاول مجدداً.");
      const [user] = await db.select({ pending: users.totpPending, totpSecret: users.totpSecret }).from(users).where(eq(users.id, challenge.userId));
      f.need(user?.pending && !user.totpSecret, "Generate a setup key first.", "أنشئ مفتاح الإعداد أولاً.");
      let pending: { secret: string; codes: string[] };
      try { pending = JSON.parse(unseal(user.pending)); } catch { throw new FormProblem(f.t("The setup key can no longer be read. Generate a new one.", "لم يعد بالإمكان قراءة مفتاح الإعداد. أنشئ مفتاحاً جديداً.")); }
      const step = verifyTotp(pending.secret, f.raw("code").replace(/\s/g, ""), null);
      if (step === null) await rate("mfa-fail", challenge.userId, MFA_LIMITS.failures, MFA_LIMITS.windowMinutes);
      f.need(step !== null, "That code does not match. Check the time on your phone and try the newest code.", "الرمز غير مطابق. تحقق من وقت هاتفك وجرّب أحدث رمز.");
      await db.transaction(async tx => {
        await tx.update(users).set({ totpSecret: seal(pending.secret), totpPending: null, totpLastStep: step, mfaEnabledAt: new Date() }).where(eq(users.id, challenge.userId));
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, challenge.userId));
        await tx.insert(recoveryCodes).values(pending.codes.map(code => ({ userId: challenge.userId, codeHash: hashRecovery(challenge.userId, code) })));
        await record(tx, challenge.userId, "mfa.enabled", "totp");
      });
      await clearRate("mfa-fail", challenge.userId);
      await startSession(challenge.userId, { mfaVerified: true });
      return { path: safeNext(f.raw("next")) || rootPath(f.lang, "/dashboard") };
    }
    case "mfa.verify": {
      const challenge = await getMfaChallenge();
      f.need(challenge, "Your sign-in expired. Sign in again to continue.", "انتهت جلسة الدخول. سجّل الدخول مجدداً للمتابعة.");
      f.need(!await overLimit("mfa-fail", challenge.userId, MFA_LIMITS.failures), "Too many incorrect codes. Wait 15 minutes and try again.", "رموز خاطئة كثيرة. انتظر ١٥ دقيقة وحاول مجدداً.");
      const [user] = await db.select({ totpSecret: users.totpSecret, lastStep: users.totpLastStep }).from(users).where(eq(users.id, challenge.userId));
      f.need(user?.totpSecret, "No authenticator is enrolled yet.", "لم يتم تسجيل تطبيق مصادقة بعد.");
      const code = f.text("code", 6, 20, "Code").replace(/\s/g, "");
      let method = "";
      if (looksLikeRecoveryCode(code)) {
        const [used] = await db.update(recoveryCodes).set({ usedAt: new Date() }).where(and(eq(recoveryCodes.userId, challenge.userId), eq(recoveryCodes.codeHash, hashRecovery(challenge.userId, code)), isNull(recoveryCodes.usedAt))).returning({ id: recoveryCodes.id });
        if (used) method = "recovery code";
      } else {
        let secret: string | null = null;
        try { secret = unseal(user.totpSecret); } catch { throw new FormProblem(f.t("The stored authenticator secret cannot be decrypted (was APP_SECRET_KEY changed?). Use a recovery code, or ask the operator to run the owner recovery script.", "تعذّر فك تشفير سر المصادقة (هل تغيّر APP_SECRET_KEY؟). استخدم رمز استرداد أو اطلب من المشغّل تشغيل أداة استرداد المالك.")); }
        const step = verifyTotp(secret, code, user.lastStep);
        if (step !== null) {
          // Conditional update closes the race where the same code is submitted twice concurrently.
          const [claimed] = await db.update(users).set({ totpLastStep: step }).where(and(eq(users.id, challenge.userId), or(isNull(users.totpLastStep), lt(users.totpLastStep, step)))).returning({ id: users.id });
          if (claimed) method = "authenticator";
        }
      }
      if (!method) {
        await rate("mfa-fail", challenge.userId, MFA_LIMITS.failures, MFA_LIMITS.windowMinutes);
        await record(db, challenge.userId, "auth.mfa.failed", "");
      }
      f.need(method, "That code is not valid. Codes can be used only once.", "الرمز غير صالح. يمكن استخدام كل رمز مرة واحدة فقط.");
      await clearRate("mfa-fail", challenge.userId);
      await record(db, challenge.userId, "auth.signin.mfa", method);
      await startSession(challenge.userId, { mfaVerified: true });
      return { path: safeNext(f.raw("next")) || rootPath(f.lang, "/dashboard") };
    }
    case "mfa.recovery": {
      const actor = await requireActor(f, "admin");
      const [user] = await db.select({ totpSecret: users.totpSecret, lastStep: users.totpLastStep }).from(users).where(eq(users.id, actor.id));
      f.need(user?.totpSecret, "No authenticator is enrolled.", "لا يوجد تطبيق مصادقة مسجّل.");
      f.need(!await overLimit("mfa-fail", actor.id, MFA_LIMITS.failures), "Too many incorrect codes. Wait 15 minutes and try again.", "رموز خاطئة كثيرة. انتظر ١٥ دقيقة وحاول مجدداً.");
      const step = verifyTotp(unseal(user.totpSecret), f.raw("code").replace(/\s/g, ""), user.lastStep);
      if (step === null) await rate("mfa-fail", actor.id, MFA_LIMITS.failures, MFA_LIMITS.windowMinutes);
      f.need(step !== null, "That code does not match.", "الرمز غير مطابق.");
      const codes = newRecoveryCodes();
      await db.transaction(async tx => {
        await tx.update(users).set({ totpLastStep: step }).where(eq(users.id, actor.id));
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, actor.id));
        await tx.insert(recoveryCodes).values(codes.map(code => ({ userId: actor.id, codeHash: hashRecovery(actor.id, code) })));
        await record(tx, actor.id, "mfa.recovery.regenerated", "");
      });
      return { message: f.t(`New recovery codes (shown once, previous codes no longer work): ${codes.join("  ")}`, `رموز استرداد جديدة (تظهر مرة واحدة، والرموز السابقة لم تعد صالحة): ${codes.join("  ")}`) };
    }
    case "password.reset.request": {
      f.need(otpAvailable(), "Self-service password reset is not available on this marketplace. Contact support: the marketplace team can issue a one-time reset link.", "إعادة تعيين كلمة المرور الذاتية غير متاحة في هذا السوق. تواصل مع الدعم: يمكن لفريق السوق إصدار رابط إعادة تعيين لمرة واحدة.");
      const phone = f.phone("phone", true);
      const [user] = await db.select({ id: users.id, role: users.role }).from(users).where(and(eq(users.phone, phone), eq(users.enabled, true))).limit(1);
      const allowed = await sendLimits(f, `password_reset:${phone}`);
      // The response is identical whether or not the number is registered, so the form cannot be used to discover accounts.
      if (user && allowed) {
        try { await issueCode(phone, "password_reset", user.id); await record(db, user.id, "auth.reset.code_sent", ""); }
        catch (error) { await record(db, user.id, "auth.reset.delivery_failed", error instanceof Error ? error.name : "error"); }
      }
      return { path: `${rootPath(f.lang, "/auth/reset")}?step=code&phone=${encodeURIComponent(phone)}` };
    }
    case "password.reset.complete": {
      f.need(otpAvailable(), "Self-service password reset is not available on this marketplace.", "إعادة تعيين كلمة المرور الذاتية غير متاحة في هذا السوق.");
      const phone = f.phone("phone", true), target = `password_reset:${phone}`;
      f.need(!await overLimit("otp-fail", target, OTP_LIMITS.failuresPerTarget), "Too many incorrect codes. Request a new code later.", "رموز خاطئة كثيرة. اطلب رمزاً جديداً لاحقاً.");
      const password = f.password();
      let found: Awaited<ReturnType<typeof checkCode>> = null;
      try { found = await checkCode(phone, "password_reset", f.raw("code")); } catch (error) { otpFailure(f, error); }
      if (!found?.userId) await rate("otp-fail", target, OTP_LIMITS.failuresPerTarget, 60);
      f.need(found?.userId, "That code is invalid or has expired.", "الرمز غير صالح أو منتهي الصلاحية.");
      const userId = found.userId;
      const passwordHash = await hashPassword(password);
      await db.transaction(async tx => {
        const [updated] = await tx.update(users).set({ passwordHash, passwordChangedAt: new Date() }).where(and(eq(users.id, userId), eq(users.enabled, true))).returning({ id: users.id });
        f.need(updated, "This account cannot be reset.", "لا يمكن إعادة تعيين هذا الحساب.");
        await tx.delete(sessions).where(eq(sessions.userId, userId));
        await record(tx, userId, "auth.password.reset", "otp");
      });
      await clearRate("signin-fail-phone", phone);
      return { path: `${rootPath(f.lang, "/auth/sign-in")}?reset=done` };
    }
    case "password.reset.token": {
      const ip = await requestIdentifier();
      f.need(await rate("reset-token-ip", ip, ip === "unattributed" ? 200 : 20, 60), "Too many attempts. Try again later.", "محاولات كثيرة. حاول لاحقاً.");
      const token = f.raw("token");
      f.need(/^[\da-f]{64}$/.test(token), "This reset link is invalid.", "رابط إعادة التعيين غير صالح.");
      const passwordHash = await hashPassword(f.password());
      await db.transaction(async tx => {
        const [link] = await tx.select().from(passwordResets).where(and(eq(passwordResets.digest, sha256(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date()))).for("update");
        f.need(link, "This reset link is invalid, already used, or expired. Ask the marketplace team for a new one.", "رابط إعادة التعيين غير صالح أو مستخدم أو منتهي. اطلب رابطاً جديداً من فريق السوق.");
        const [updated] = await tx.update(users).set({ passwordHash, passwordChangedAt: new Date() }).where(and(eq(users.id, link.userId), eq(users.enabled, true), ne(users.role, "admin"))).returning({ id: users.id, phone: users.phone });
        f.need(updated, "This account cannot be reset with a link.", "لا يمكن إعادة تعيين هذا الحساب برابط.");
        await tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.digest, link.digest));
        await tx.delete(sessions).where(eq(sessions.userId, link.userId));
        await record(tx, link.userId, "auth.password.reset", "admin link");
        await clearRate("signin-fail-phone", updated.phone);
      });
      return { path: `${rootPath(f.lang, "/auth/sign-in")}?reset=done` };
    }
    case "phone.verify.send": {
      const actor = await requireActor(f);
      f.need(otpAvailable(), "Text-message codes are not available on this marketplace yet.", "رموز الرسائل النصية غير متاحة في هذا السوق بعد.");
      const [user] = await db.select({ verified: users.phoneVerifiedAt }).from(users).where(eq(users.id, actor.id));
      f.need(!user?.verified, "Your phone number is already verified.", "تم التحقق من رقم هاتفك بالفعل.");
      f.need(await sendLimits(f, `phone_verify:${actor.phone}`), "You have requested too many codes. Wait 15 minutes and try again.", "طلبت رموزاً كثيرة. انتظر ١٥ دقيقة وحاول مجدداً.");
      try { await issueCode(actor.phone, "phone_verify", actor.id); } catch (error) { otpFailure(f, error); }
      await record(db, actor.id, "account.phone.code_sent", "");
      return { message: f.t(`We sent a 6-digit code to ${actor.phone}. It expires in 10 minutes.`, `أرسلنا رمزاً من ٦ أرقام إلى ${actor.phone}. تنتهي صلاحيته خلال ١٠ دقائق.`) };
    }
    case "phone.verify.confirm": {
      const actor = await requireActor(f), target = `phone_verify:${actor.id}`;
      f.need(!await overLimit("otp-fail", target, OTP_LIMITS.failuresPerTarget), "Too many incorrect codes. Request a new code later.", "رموز خاطئة كثيرة. اطلب رمزاً جديداً لاحقاً.");
      let found: Awaited<ReturnType<typeof checkCode>> = null;
      try { found = await checkCode(actor.phone, "phone_verify", f.raw("code")); } catch (error) { otpFailure(f, error); }
      const ok = !!found && found.userId === actor.id;
      if (!ok) await rate("otp-fail", target, OTP_LIMITS.failuresPerTarget, 60);
      f.need(ok, "That code is invalid or has expired.", "الرمز غير صالح أو منتهي الصلاحية.");
      const brand = await getSettings();
      await db.transaction(async tx => {
        await tx.update(users).set({ phoneVerifiedAt: new Date() }).where(eq(users.id, actor.id));
        await afterPhoneVerified(tx, actor.id, brand);
        await record(tx, actor.id, "account.phone.verified", "otp");
      });
      return { message: f.t("Your phone number is verified.", "تم التحقق من رقم هاتفك.") };
  }
}
}

/** Tables that must be empty before the one-time owner installation may run. Configuration tables (categories, plans) and operational counters are allowed. */
export async function installationBlockers(tx: Tx) {
  const checks = [["users", users], ["businesses", businesses], ["products", products], ["payments", payments], ["promotions", promotions], ["subscriptions", subscriptions], ["media", media], ["reports", reports], ["listing_events", events], ["favorites", favorites], ["notifications", notifications], ["audit_log", audit]] as const;
  const found: string[] = [];
  for (const [label, table] of checks) {
    const [row] = await tx.select({ n: count() }).from(table);
    if ((row?.n ?? 0) > 0) found.push(label);
  }
  return found;
}
