import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { brands, businesses, categories, passwordResets, payments, plans, products, promotions, reports, sessions, settings, subscriptions, users } from "@/db/schema";
import { randomBytes } from "node:crypto";
import { otpAvailable } from "@/modules/auth/infrastructure/otp";
import { sha256 } from "@/lib/security/secrets";
import { hashPassword } from "@/modules/auth/infrastructure/session";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { Fields } from "@/lib/forms/fields";
import { notify } from "@/modules/notifications/application/notify";
import { record } from "@/lib/security/audit";
import { requireActor } from "@/lib/forms/guards";
import { storeImage } from "@/lib/storage/uploads";
import { cleanSlug, currencyDigits, MONEY, rootPath } from "@/lib/market";
import { icons } from "@/modules/categories/domain/category-defaults";
import { SETTINGS_INTENTS } from "@/modules/settings/validation/settings-intents";

type Op = { path?: string; message?: string };

export async function settingsOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (!(SETTINGS_INTENTS as readonly string[]).includes(intent)) return;
  const a = await requireActor(f, "admin");
  const path = (section: string) => ({
    path: rootPath(f.lang, `/dashboard/${section}`),
  });
    const brand = await getSettings();
    const currency = f.choice("currency", MONEY),
      defaultLocale = f.choice("defaultLocale", ["en", "ar"]);
    const currencyChange = currency !== brand.currency;
    f.need(
      !currencyChange || f.raw("confirmCurrency") === "on",
      "Tick the confirmation box to change the marketplace currency.",
      "علّم خانة التأكيد لتغيير عملة السوق.",
    );
    const domain = f
      .text("domain", 0, 254)
      .toLowerCase()
      .replace(/^https:\/\//, "")
      .replace(/\/$/, "");
    f.need(
      !domain ||
        /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(
          domain,
        ),
      "Enter a domain such as shop.example.com, without a path.",
      "أدخل نطاقاً مثل shop.example.com دون مسار.",
    );
    const email = f.text("email", 0, 160);
    f.need(
      !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      "Enter a valid email.",
      "أدخل بريداً إلكترونياً صالحاً.",
    );
    const color = (key: string) => {
      const val = f.raw(key);
      if (!/^#[a-f\d]{6}$/i.test(val))
        f.need(
          false,
          "Use six-digit hex colors.",
          "استخدم رموز ألوان سداسية من ست خانات.",
        );
      return val;
    };
    const phoneVerification = f.choice("phoneVerification", [
      "off",
      "required",
    ] as const);
    f.need(
      phoneVerification === "off" || otpAvailable(),
      "Phone verification needs a configured OTP provider (OTP_PROVIDER). Configure the provider on the server first.",
      "يتطلب التحقق من الهاتف مزوّد رموز مضبوطاً (OTP_PROVIDER). اضبط المزوّد على الخادم أولاً.",
    );
    const onboarding = {
      storeApproval: f.raw("storeApproval") === "on",
      phoneVerification,
      dailyStoreLimit: f.number("dailyStoreLimit", 1, 10000),
      storeMediaQuotaMb: f.number("storeMediaQuotaMb", 1, 5000),
    };
    const photo = await f.picture("logo");
    const converted: string[] = [];
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(6714629)`);
      if (currencyChange) {
        const [used] = await tx
          .select({ id: products.id })
          .from(products)
          .innerJoin(businesses, eq(products.businessId, businesses.id))
          .where(eq(businesses.demo, false))
          .limit(1);
        const [billed] = await tx
          .select({ id: payments.id })
          .from(payments)
          .limit(1);
        const [subscribed] = await tx
          .select({ id: subscriptions.businessId })
          .from(subscriptions)
          .where(sql`${subscriptions.expiresAt} > now()`)
          .limit(1);
        f.need(
          !used && !billed && !subscribed,
          "Currency cannot be changed after real inventory, payment records, or active subscriptions exist.",
          "لا يمكن تغيير العملة بعد إضافة منتجات فعلية أو سجلات دفع أو اشتراكات نشطة.",
        );
      }
      const values = {
        brand: f.text("brand", 2, 60),
        brandAr: f.text("brandAr", 2, 60),
        domain,
        email,
        phone: f.phone("phone"),
        whatsapp: f.phone("whatsapp"),
        currency,
        defaultLocale,
        forest: color("forest"),
        coral: color("coral"),
        olive: color("olive"),
        ivory: color("ivory"),
        parchment: color("parchment"),
        graphite: color("graphite"),
        terms: f.text("terms", 0, 18000),
        termsAr: f.text("termsAr", 0, 18000),
        privacy: f.text("privacy", 0, 18000),
        privacyAr: f.text("privacyAr", 0, 18000),
        paymentInstructions: f.text("paymentInstructions", 0, 4000),
        paymentInstructionsAr: f.text("paymentInstructionsAr", 0, 4000),
        sponsoredFee: f.price("sponsoredFee", currency),
        bannerFee: f.price("bannerFee", currency),
        offerFee: f.price("offerFee", currency),
        bannerSlots: f.number("bannerSlots", 1, 12),
        ...onboarding,
        logoId: photo
          ? await storeImage(tx, photo)
          : f.raw("removeLogo")
            ? null
            : brand.logoId,
      };
      await tx
        .insert(settings)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: settings.id, set: values });
      if (currencyChange) {
        // Stored amounts are minor units. Keep every numeric major-unit amount identical in the new currency (49.00 → 49.000) and say so explicitly; this is not an exchange-rate conversion.
        const factor =
          10 ** (currencyDigits(currency) - currencyDigits(brand.currency));
        if (factor !== 1) {
          const scale = sql`round(${plans.price}::numeric * ${factor})::integer`;
          const changedPlans = await tx
            .update(plans)
            .set({ price: scale })
            .returning({ id: plans.id });
          const changedProducts = await tx
            .update(products)
            .set({
              price: sql`round(${products.price}::numeric * ${factor})::integer`,
            })
            .returning({ id: products.id });
          const changedOffers = await tx
            .update(promotions)
            .set({
              offerPrice: sql`round(${promotions.offerPrice}::numeric * ${factor})::integer`,
            })
            .where(sql`${promotions.offerPrice} is not null`)
            .returning({ id: promotions.id });
          converted.push(
            `${changedPlans.length} plan(s)`,
            `${changedProducts.length} demo listing price(s)`,
            `${changedOffers.length} offer price(s)`,
          );
        }
        await record(
          tx,
          a.id,
          "settings.currency",
          `${brand.currency}->${currency} numeric amounts preserved; ${converted.join(", ") || "no stored amounts rescaled"}`,
        );
      }
      const changed = (
        [
          "storeApproval",
          "phoneVerification",
          "dailyStoreLimit",
          "storeMediaQuotaMb",
          "bannerSlots",
        ] as const
      )
        .filter((k) => String(brand[k]) !== String(values[k]))
        .map((k) => `${k}=${values[k]}`);
      await record(tx, a.id, intent, changed.length ? changed.join(" ") : "1");
    });
    return currencyChange
      ? {
          message: f.t(
            `Currency changed from ${brand.currency} to ${currency}. Plan prices and fees keep the same numeric amounts in the new currency; review Plans and Settings before accepting payments.`,
            `تم تغيير العملة من ${brand.currency} إلى ${currency}. تحتفظ أسعار الباقات والرسوم بالقيم الرقمية نفسها بالعملة الجديدة؛ راجع الباقات والإعدادات قبل قبول المدفوعات.`,
          ),
        }
      : {};

}
