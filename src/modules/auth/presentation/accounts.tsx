/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import {
  ArrowRight,
  BadgeCheck,
  Boxes,
  KeyRound,
  ShieldCheck,
  Smartphone,
  Store,
} from "lucide-react";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { DirectionArrow } from "@/components/ui/icons";
import type { MarketPage } from "@/components/shared/market-page";
import {
  getActor,
  getMfaChallenge,
} from "@/modules/auth/infrastructure/session";
import { localized, MONEY, rootPath, tr } from "@/lib/market";
import { otpAvailable } from "@/modules/auth/infrastructure/otp";
import { secretKeyConfigured, unseal } from "@/lib/security/secrets";
import { otpauthUri } from "@/modules/auth/infrastructure/totp";
import { PasswordInput } from "@/components/ui/password-input";
// Installation
type Mode = "sign-in" | "register" | "sell" | "setup" | "reset" | "mfa";

export async function Accounts({
  locale,
  brand,
  actor,
  mode,
  params,
}: MarketPage & { mode: Mode; params: URLSearchParams }) {
  const t = (en: string, ar: string) => tr(locale, en, ar),
    go = (s: string) => rootPath(locale, s);
  const setup = mode === "setup",
    seller = mode === "sell",
    login = mode === "sign-in",
    upgrade = seller && actor?.role === "customer";
  const locked =
    setup && (!process.env.SETUP_TOKEN || process.env.SETUP_TOKEN.length < 24);
  if ((login || mode === "register" || seller) && actor && !upgrade)
    redirect(go(actor.role === "customer" ? "/" : "/dashboard"));
  if (!setup && !brand.installedAt)
    return (
      <main className="frame interior" id="main-content">
        <div className="info-panel">
          <h2>
            <ShieldCheck size={23} />
            {t(
              "This marketplace is not installed yet",
              "لم تتم تهيئة هذا السوق بعد",
            )}
          </h2>
          <p>
            {t(
              "Accounts, storefronts and dashboards become available after the owner completes the one-time installation. Until then only the public catalog is served.",
              "تتاح الحسابات والمتاجر ولوحات التحكم بعد إكمال المالك للتهيئة لمرة واحدة. حتى ذلك الحين يُعرض الكتالوج العام فقط.",
            )}
          </p>
          <Link className="button button-dark" href={go("/setup")}>
            {t("Open installation", "فتح التهيئة")}
          </Link>
        </div>
      </main>
    );
  const name = localized(locale, brand.brand, brand.brandAr);
  const next = params.get("next")?.slice(0, 300) ?? "";
  const visual = (
    heading: string,
    copy: string,
    points: [typeof Store, string][],
  ) => (
    <div className="account-visual">
      <div>
        <p className="eyebrow">
          <i />
          {setup || mode === "mfa"
            ? t("INDEPENDENT INSTALLATION", "تثبيت مستقل")
            : t("THE INDEPENDENT TECH MARKET", "السوق المستقل للتقنية")}
        </p>
        <h2>{heading}</h2>
        <p>{copy}</p>
        <div className="account-points">
          {points.map(([Icon, text]) => (
            <span key={text}>
              <Icon size={19} />
              {text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );

  if (mode === "mfa")
    return (
      <MfaScreen
        locale={locale}
        brandName={name}
        next={next}
        visual={visual(
          t("Two steps. One owner.", "خطوتان. ومالك واحد."),
          t(
            "Administrator access always needs your password and a code from your authenticator app.",
            "يتطلب دخول المدير دائماً كلمة المرور ورمزاً من تطبيق المصادقة.",
          ),
          [
            [
              ShieldCheck,
              t("Required for every administrator", "مطلوب لكل مدير"),
            ],
            [
              KeyRound,
              t("Single-use recovery codes", "رموز استرداد لمرة واحدة"),
            ],
          ],
        )}
      />
    );
  if (mode === "reset")
    return (
      <main className="frame account-page" id="main-content">
        {visual(
          t("Locked out? Let’s fix that.", "لا تستطيع الدخول؟ لنصلح ذلك."),
          t(
            "Reset your password with a code sent to your phone, or with a one-time link from the marketplace team.",
            "أعد تعيين كلمة المرور برمز يُرسل إلى هاتفك أو برابط لمرة واحدة من فريق السوق.",
          ),
          [
            [
              Smartphone,
              t(
                "Codes expire after 10 minutes",
                "تنتهي صلاحية الرموز بعد ١٠ دقائق",
              ),
            ],
            [ShieldCheck, t("All sessions are signed out", "تُغلق كل الجلسات")],
          ],
        )}
        <section className="account-box">
          <ResetForms locale={locale} params={params} />
        </section>
      </main>
    );

  const title = setup
    ? t("Set up your marketplace", "هيّئ سوقك")
    : login
      ? t("Welcome back.", "مرحباً بعودتك.")
      : seller
        ? t("Open your storefront.", "افتح متجرك.")
        : t("Create your account.", "أنشئ حسابك.");
  const sellerNote =
    seller && (brand.storeApproval || brand.phoneVerification === "required")
      ? t(
          `New storefronts start in review${brand.phoneVerification === "required" ? " and need a verified phone number" : ""}; you can prepare your profile and draft listings meanwhile.`,
          `تبدأ المتاجر الجديدة قيد المراجعة${brand.phoneVerification === "required" ? " وتحتاج إلى رقم هاتف موثّق" : ""}؛ يمكنك تجهيز ملفك ومسودات إعلاناتك خلال ذلك.`,
        )
      : "";
  return (
    <main className="frame account-page" id="main-content">
      {setup
        ? visual(
            t("Your marketplace. Your rules.", "سوقك. وقواعدك."),
            t(
              "One domain, one database, one owner. Everything belongs to this installation.",
              "نطاق واحد وقاعدة بيانات واحدة ومالك واحد. كل شيء ملك لهذا التثبيت.",
            ),
            [
              [
                ShieldCheck,
                t("No built-in administrator account", "لا حساب مدير مضمّن"),
              ],
              [
                KeyRound,
                t("Single-use owner setup", "تهيئة المالك لمرة واحدة"),
              ],
            ],
          )
        : visual(
            t("Good tech. Better finds.", "تقنية ممتازة. واكتشافات أجمل."),
            t(
              "A better place to discover and sell electronics, straight from independent stores.",
              "مكان أفضل لاكتشاف وبيع الإلكترونيات مباشرةً من المتاجر المستقلة.",
            ),
            [
              [Store, t("Independent storefronts", "متاجر مستقلة")],
              [Boxes, t("Browse without a buyer account", "تصفّح دون حساب")],
              [
                BadgeCheck,
                t("Contact sellers directly", "تواصل مباشرة مع البائعين"),
              ],
            ],
          )}
      <section className="account-box">
        <h1>{title}</h1>
        <p>
          {setup
            ? t(
                "Create the owner account and choose the storefront defaults. You will enroll an authenticator app right after.",
                "أنشئ حساب المالك واختر إعدادات السوق الأولية. ستسجّل تطبيق مصادقة بعد ذلك مباشرة.",
              )
            : login
              ? t(
                  `Sign in to ${name} with your phone number.`,
                  `سجّل الدخول إلى ${name} برقم هاتفك.`,
                )
              : seller
                ? t(
                    "Give your electronics business an independent storefront.",
                    "امنح نشاطك في الإلكترونيات متجراً مستقلاً.",
                  )
                : t(
                    "Save your favorite listings and keep track of what you find.",
                    "احفظ إعلاناتك المفضلة وتابع ما تجده.",
                  )}
        </p>
        {login && params.get("reset") === "done" && (
          <p className="form-message ok" role="status">
            {t(
              "Your password was updated and every session was signed out. Sign in with your new password.",
              "تم تحديث كلمة المرور وتسجيل الخروج من كل الجلسات. سجّل الدخول بكلمة المرور الجديدة.",
            )}
          </p>
        )}
        {sellerNote && <p className="market-note">{sellerNote}</p>}
        {setup && brand.installedAt ? (
          <div className="market-note">
            {t(
              "The marketplace has already been installed.",
              "السوق مُثبّت بالفعل.",
            )}{" "}
            <Link href={go("/auth/sign-in")}>
              {t("Sign in", "سجّل الدخول")}
            </Link>
          </div>
        ) : locked ? (
          <div className="market-note">
            <ShieldCheck size={20} />
            <span>
              {t(
                "Owner setup is locked. Set a strong SETUP_TOKEN in the server environment, restart, and reopen this page.",
                "تهيئة المالك مُغلقة. اضبط رمز SETUP_TOKEN قوياً في بيئة الخادم، أعد التشغيل، ثم افتح الصفحة مجدداً.",
              )}
            </span>
          </div>
        ) : (
          <ActionForm
            locale={locale}
            intent={
              setup
                ? "setup"
                : login
                  ? "signin"
                  : upgrade
                    ? "profile.becomeSeller"
                    : "register"
            }
          >
            {login && <input type="hidden" name="next" value={next} />}
            {!login && !setup && !upgrade && (
              <input
                type="hidden"
                name="role"
                value={seller ? "seller" : "customer"}
              />
            )}
            {setup && (
              <>
                <label className="field">
                  {t("Installation token", "رمز التهيئة")}
                  <PasswordInput
                    name="token"
                    dir="ltr"
                    autoComplete="off"
                    required
                    maxLength={250}
                  />
                </label>
                <div className="field-grid">
                  <label className="field">
                    {t("Marketplace name (English)", "اسم السوق بالإنجليزية")}
                    <input
                      name="brand"
                      defaultValue={brand.brand}
                      minLength={2}
                      maxLength={60}
                      required
                    />
                  </label>
                  <label className="field">
                    {t("Marketplace name (Arabic)", "اسم السوق بالعربية")}
                    <input
                      name="brandAr"
                      dir="rtl"
                      defaultValue={brand.brandAr}
                      maxLength={60}
                    />
                  </label>
                </div>
                <div className="field-grid">
                  <label className="field">
                    {t("Currency", "العملة")}
                    <select name="currency" defaultValue={brand.currency}>
                      {MONEY.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    {t("Default language", "اللغة الافتراضية")}
                    <select name="defaultLocale" defaultValue={locale}>
                      <option value="en">English</option>
                      <option value="ar">العربية</option>
                    </select>
                  </label>
                </div>
              </>
            )}
            {!login && !upgrade && (
              <label className="field">
                {setup ? t("Owner name", "اسم المالك") : t("Your name", "اسمك")}
                <input
                  name="name"
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  required
                />
              </label>
            )}
            {seller && (
              <label className="field">
                {t("Business name", "اسم النشاط التجاري")}
                <input
                  name="businessName"
                  minLength={2}
                  maxLength={100}
                  autoComplete="organization"
                  required
                />
              </label>
            )}
            {!upgrade && (
              <>
                <label className="field">
                  {t("Phone number", "رقم الهاتف")}
                  <input
                    type="tel"
                    name="phone"
                    dir="ltr"
                    placeholder="+971 …"
                    autoComplete={login ? "username" : "tel"}
                    maxLength={30}
                    required
                  />
                  <small>
                    {t(
                      "Include the international country code.",
                      "أدخل رمز الدولة الدولي.",
                    )}
                  </small>
                </label>
                <label className="field">
                  {t("Password", "كلمة المرور")}
                  <PasswordInput
                    name="password"
                    dir="ltr"
                    minLength={login ? 1 : 10}
                    maxLength={128}
                    autoComplete={login ? "current-password" : "new-password"}
                    required
                  />
                  {!login && (
                    <small>
                      {t("At least 10 characters.", "10 أحرف على الأقل.")}
                    </small>
                  )}
                </label>
                {!login && !setup && (
                  <>
                    <label className="field">
                      {t("WhatsApp number", "رقم الواتساب")}
                      <input
                        type="tel"
                        name="whatsapp"
                        dir="ltr"
                        placeholder="+20 …"
                        autoComplete="tel"
                        maxLength={30}
                        required
                      />
                      <small>
                        {t(
                          "Buyers and sellers reach each other on WhatsApp. Include the country code.",
                          "يتواصل المشترون والبائعون عبر واتساب. أدخل رمز الدولة.",
                        )}
                      </small>
                    </label>
                    <label className="check-field">
                      <input type="checkbox" name="terms" required />
                      <span>
                        {t("I accept the", "أوافق على")}{" "}
                        <Link href={go("/info/terms")}>
                          {t("terms of use", "شروط الاستخدام")}
                        </Link>
                      </span>
                    </label>
                  </>
                )}
              </>
            )}
            <button type="submit" className="button button-dark account-submit">
              {setup
                ? t("Install marketplace", "تهيئة السوق")
                : login
                  ? t("Sign in", "تسجيل الدخول")
                  : seller
                    ? t("Create storefront", "إنشاء المتجر")
                    : t("Create account", "إنشاء الحساب")}{" "}
              <DirectionArrow locale={locale} />
            </button>
          </ActionForm>
        )}
        {!setup && !upgrade && (
          <div className="account-links">
            {login ? (
              <>
                <p>
                  {t("New here?", "جديد هنا؟")}{" "}
                  <Link href={go("/auth/register")}>
                    {t("Create an account", "أنشئ حساباً")}
                  </Link>
                </p>
                <Link href={go("/auth/reset")}>
                  {t("Forgot your password?", "نسيت كلمة المرور؟")}
                </Link>
              </>
            ) : (
              <p>
                {t("Already registered?", "لديك حساب بالفعل؟")}{" "}
                <Link href={go("/auth/sign-in")}>
                  {t("Sign in", "سجّل الدخول")}
                </Link>
              </p>
            )}
            {login && (
              <Link href={go("/auth/sell")}>
                {t("Register a business", "سجّل نشاطاً تجارياً")}
                <ArrowRight size={15} />
              </Link>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

function ResetForms({
  locale,
  params,
}: {
  locale: MarketPage["locale"];
  params: URLSearchParams;
}) {
  const t = (en: string, ar: string) => tr(locale, en, ar);
  const token = params.get("token") ?? "",
    phone = params.get("phone") ?? "";
  const passwordField = (
    <label className="field">
      {t("New password", "كلمة المرور الجديدة")}
      <PasswordInput
        name="password"
        dir="ltr"
        minLength={10}
        maxLength={128}
        autoComplete="new-password"
        required
      />
      <small>
        {t(
          "At least 10 characters. Every signed-in session will be signed out.",
          "10 أحرف على الأقل. سيتم تسجيل الخروج من كل الجلسات.",
        )}
      </small>
    </label>
  );
  const submit = (label: string) => (
    <button type="submit" className="button button-dark account-submit">
      {label} <DirectionArrow locale={locale} />
    </button>
  );
  if (token)
    return (
      <>
        <h1>{t("Choose a new password", "اختر كلمة مرور جديدة")}</h1>
        <p>
          {t(
            "This one-time link was issued by the marketplace team.",
            "أصدر فريق السوق هذا الرابط لمرة واحدة.",
          )}
        </p>
        <ActionForm locale={locale} intent="password.reset.token">
          <input type="hidden" name="token" value={token.slice(0, 64)} />
          {passwordField}
          {submit(t("Save new password", "حفظ كلمة المرور"))}
        </ActionForm>
      </>
    );
  if (!otpAvailable())
    return (
      <>
        <h1>{t("Reset your password", "إعادة تعيين كلمة المرور")}</h1>
        <p className="market-note">
          {t(
            "Self-service password reset is not available on this marketplace because no text-message provider is configured. Contact the marketplace team: they can issue a one-time reset link after confirming your identity.",
            "إعادة التعيين الذاتية غير متاحة في هذا السوق لعدم ضبط مزوّد رسائل نصية. تواصل مع فريق السوق: يمكنه إصدار رابط إعادة تعيين لمرة واحدة بعد التحقق من هويتك.",
          )}
        </p>
        <Link
          className="button button-outline"
          href={rootPath(locale, "/contact")}
        >
          {t("Help & contact", "المساعدة والتواصل")}
        </Link>
      </>
    );
  if (params.get("step") === "code" && phone)
    return (
      <>
        <h1>{t("Enter your code", "أدخل الرمز")}</h1>
        <p>
          {t(
            "If an account exists for this number, we sent it a 6-digit code. It expires in 10 minutes.",
            "إذا كان هناك حساب لهذا الرقم فقد أرسلنا إليه رمزاً من ٦ أرقام تنتهي صلاحيته خلال ١٠ دقائق.",
          )}
        </p>
        <ActionForm locale={locale} intent="password.reset.complete">
          <input type="hidden" name="phone" value={phone.slice(0, 30)} />
          <label className="field">
            {t("6-digit code", "الرمز من ٦ أرقام")}
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              dir="ltr"
              required
            />
          </label>
          {passwordField}
          {submit(t("Reset password", "إعادة التعيين"))}
        </ActionForm>
        <div className="account-links">
          <Link href={`${rootPath(locale, "/auth/reset")}`}>
            {t("Request a new code", "اطلب رمزاً جديداً")}
          </Link>
        </div>
      </>
    );
  return (
    <>
      <h1>{t("Reset your password", "إعادة تعيين كلمة المرور")}</h1>
      <p>
        {t(
          "Enter the phone number you sign in with. We will text you a code.",
          "أدخل رقم الهاتف الذي تسجّل الدخول به وسنرسل إليك رمزاً.",
        )}
      </p>
      <ActionForm locale={locale} intent="password.reset.request">
        <label className="field">
          {t("Phone number", "رقم الهاتف")}
          <input
            type="tel"
            name="phone"
            dir="ltr"
            placeholder="+971 …"
            autoComplete="tel"
            maxLength={30}
            required
          />
        </label>
        {submit(t("Send code", "إرسال الرمز"))}
      </ActionForm>
    </>
  );
}

async function MfaScreen({
  locale,
  brandName,
  next,
  visual,
}: {
  locale: MarketPage["locale"];
  brandName: string;
  next: string;
  visual: React.ReactNode;
}) {
  const t = (en: string, ar: string) => tr(locale, en, ar);
  const challenge = await getMfaChallenge();
  if (!challenge)
    redirect(
      rootPath(locale, (await getActor()) ? "/dashboard" : "/auth/sign-in"),
    );
  const [user] = await db
    .select({ secret: users.totpSecret, pending: users.totpPending })
    .from(users)
    .where(eq(users.id, challenge.userId));
  const signOut = (
    <ActionForm locale={locale} intent="signout" className="inline-action">
      <button type="submit" className="text-link">
        {t("Sign out", "تسجيل الخروج")}
      </button>
    </ActionForm>
  );
  const nextField = next ? (
    <input type="hidden" name="next" value={next} />
  ) : null;
  let body: React.ReactNode;
  if (user?.secret) {
    body = (
      <>
        <h1>{t("Enter your security code", "أدخل رمز الأمان")}</h1>
        <p>
          {t(
            "Open your authenticator app and enter the current 6-digit code for this marketplace. Lost your phone? Enter one of your recovery codes instead.",
            "افتح تطبيق المصادقة وأدخل الرمز الحالي المكوّن من ٦ أرقام لهذا السوق. فقدت هاتفك؟ أدخل أحد رموز الاسترداد بدلاً منه.",
          )}
        </p>
        <ActionForm locale={locale} intent="mfa.verify">
          {nextField}
          <label className="field">
            {t(
              "Authenticator or recovery code",
              "رمز المصادقة أو رمز الاسترداد",
            )}
            <input
              name="code"
              autoComplete="one-time-code"
              dir="ltr"
              maxLength={20}
              required
            />
          </label>
          <button type="submit" className="button button-dark account-submit">
            {t("Verify", "تحقّق")} <DirectionArrow locale={locale} />
          </button>
        </ActionForm>
      </>
    );
  } else if (!secretKeyConfigured()) {
    body = (
      <>
        <h1>{t("Secure your administrator account", "أمّن حساب المدير")}</h1>
        <p className="market-note" role="alert">
          {t(
            "Administrator MFA is mandatory, but APP_SECRET_KEY is not configured on this server, so an authenticator cannot be enrolled. Ask the operator to set APP_SECRET_KEY (at least 32 random characters) and restart the application.",
            "التحقق الثنائي للمدير إلزامي، لكن APP_SECRET_KEY غير مضبوط على هذا الخادم لذا لا يمكن تسجيل تطبيق مصادقة. اطلب من المشغّل ضبط APP_SECRET_KEY (٣٢ حرفاً عشوائياً على الأقل) وإعادة تشغيل التطبيق.",
          )}
        </p>
      </>
    );
  } else if (!user?.pending) {
    body = (
      <>
        <h1>{t("Secure your administrator account", "أمّن حساب المدير")}</h1>
        <p>
          {t(
            "Administrator access requires a second factor. Install an authenticator app (such as Google Authenticator, Microsoft Authenticator, 1Password or Aegis), then generate your setup key.",
            "يتطلب دخول المدير عاملاً ثانياً. ثبّت تطبيق مصادقة (مثل Google Authenticator أو Microsoft Authenticator أو 1Password أو Aegis) ثم أنشئ مفتاح الإعداد.",
          )}
        </p>
        <ActionForm locale={locale} intent="mfa.begin">
          <button type="submit" className="button button-dark account-submit">
            {t("Generate setup key", "إنشاء مفتاح الإعداد")}{" "}
            <DirectionArrow locale={locale} />
          </button>
        </ActionForm>
      </>
    );
  } else {
    let pending: { secret: string; codes: string[] } | null = null;
    try {
      pending = JSON.parse(unseal(user.pending));
    } catch {
      pending = null;
    }
    if (!pending)
      body = (
        <>
          <h1>{t("Secure your administrator account", "أمّن حساب المدير")}</h1>
          <p className="market-note" role="alert">
            {t(
              "The setup key can no longer be read. Generate a new one.",
              "لم يعد بالإمكان قراءة مفتاح الإعداد. أنشئ مفتاحاً جديداً.",
            )}
          </p>
          <ActionForm locale={locale} intent="mfa.begin">
            <button type="submit" className="button button-dark">
              {t("Generate a new setup key", "إنشاء مفتاح إعداد جديد")}
            </button>
          </ActionForm>
        </>
      );
    else {
      const qr = await QRCode.toDataURL(
        otpauthUri(brandName, challenge.phone, pending.secret),
        { margin: 1, width: 220, errorCorrectionLevel: "M" },
      );
      body = (
        <>
          <h1>{t("Scan, save, confirm", "امسح، احفظ، أكّد")}</h1>
          <ol className="mfa-steps">
            <li>
              {t(
                "Scan this QR code with your authenticator app, or type the key manually.",
                "امسح رمز QR بتطبيق المصادقة أو اكتب المفتاح يدوياً.",
              )}
              <img
                className="mfa-qr"
                src={qr}
                alt={t("Authenticator setup QR code", "رمز QR لإعداد المصادقة")}
                width={220}
                height={220}
              />
              <code className="mfa-secret" dir="ltr">
                {pending.secret.replace(/(.{4})/g, "$1 ").trim()}
              </code>
            </li>
            <li>
              {t(
                "Store these single-use recovery codes somewhere safe. Each one signs you in once if you lose your phone. They will not be shown again after you confirm.",
                "احفظ رموز الاسترداد هذه في مكان آمن. يُستخدم كل رمز مرة واحدة لتسجيل الدخول إذا فقدت هاتفك، ولن تظهر مجدداً بعد التأكيد.",
              )}
              <ul className="recovery-codes" dir="ltr">
                {pending.codes.map((code) => (
                  <li key={code}>
                    <code>{code}</code>
                  </li>
                ))}
              </ul>
            </li>
            <li>
              {t(
                "Enter the 6-digit code your app shows now.",
                "أدخل الرمز المكوّن من ٦ أرقام الذي يعرضه التطبيق الآن.",
              )}
            </li>
          </ol>
          <ActionForm locale={locale} intent="mfa.confirm">
            {nextField}
            <label className="field">
              {t("6-digit code", "الرمز من ٦ أرقام")}
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,7}"
                maxLength={7}
                dir="ltr"
                required
              />
            </label>
            <button type="submit" className="button button-dark account-submit">
              {t("Confirm and continue", "تأكيد ومتابعة")}{" "}
              <DirectionArrow locale={locale} />
            </button>
          </ActionForm>
        </>
      );
    }
  }
  return (
    <main className="frame account-page" id="main-content">
      {visual}
      <section className="account-box">
        {body}
        <div className="account-links">{signOut}</div>
      </section>
    </main>
  );
}
