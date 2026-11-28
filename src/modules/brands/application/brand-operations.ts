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

type Op = { path?: string; message?: string };

export async function brandOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (!["brand.save"].includes(intent)) return;
  const a = await requireActor(f, "admin");
  const path = (section: string) => ({
    path: rootPath(f.lang, `/dashboard/${section}`),
  });
    const id = f.id("id", true);

    await db.transaction(async (tx) => {
      const [old] = id
        ? await tx
            .select()
            .from(brands)
            .where(eq(brands.id, id))
            .limit(1)
            .for("update")
        : [];

      f.need(
        !id || old,
        "Brand not found.",
        "لم يتم العثور على العلامة التجارية.",
      );

      const name = f.text("name", 2, 100);
      const slug = cleanSlug(f.raw("slug") || name);

      f.need(
        slug.length >= 2,
        "Enter a valid brand URL slug.",
        "أدخلي اسمًا صالحًا لرابط العلامة التجارية.",
      );

      const values = {
        name,
        nameAr: f.text("nameAr", 2, 100),
        slug,
        enabled: f.raw("enabled") === "on",
      };

      if (id) {
        await tx.update(brands).set(values).where(eq(brands.id, id));
      } else {
        await tx.insert(brands).values(values);
      }

      await record(tx, a.id, intent, id || name);
    });

    return path("brands");

}
