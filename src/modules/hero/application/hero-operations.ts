import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { heroSlides } from "@/db/schema";
import { Fields } from "@/lib/forms/fields";
import { requireActor } from "@/lib/forms/guards";
import { record } from "@/lib/security/audit";
import { storeImage } from "@/lib/storage/uploads";
import { rootPath } from "@/lib/market";
import { HERO_INTENTS, slideLink } from "@/modules/hero/validation/hero-intents";

type Op = { path?: string; message?: string };

// hero.save hero.delete — admin-managed homepage slider.
export async function heroOperation(intent: string, f: Fields): Promise<Op | undefined> {
  if (!(HERO_INTENTS as readonly string[]).includes(intent)) return;
  const a = await requireActor(f, "admin");
  const id = f.id("id", intent === "hero.save");
  await db.transaction(async (tx) => {
    if (intent === "hero.delete") {
      await tx.delete(heroSlides).where(eq(heroSlides.id, id!));
      await record(tx, a.id, intent, id!);
      return;
    }
    const [existing] = id
      ? await tx.select().from(heroSlides).where(eq(heroSlides.id, id)).limit(1).for("update")
      : [];
    f.need(!id || existing, "Slide not found.", "لم يتم العثور على الشريحة.");
    const photo = await f.picture("photo");
    f.need(existing || photo, "Upload a slide image.", "أرفق صورة الشريحة.");
    const title = f.text("title", 2, 90, "Title");
    const link = f.text("link", 0, 200);
    f.need(!link || slideLink.test(link), "Use an internal link starting with /.", "استخدم رابطاً داخلياً يبدأ بـ /.");
    const values = {
      title,
      titleAr: f.text("titleAr", 0, 90),
      subtitle: f.text("subtitle", 0, 200),
      subtitleAr: f.text("subtitleAr", 0, 200),
      link,
      position: Math.max(0, Math.trunc(Number(f.raw("position"))) || 0),
      enabled: f.raw("enabled") === "on",
    };
    if (existing) {
      await tx.update(heroSlides).set({
        ...values,
        ...(photo ? { mediaId: await storeImage(tx, photo), asset: null } : {}),
      }).where(eq(heroSlides.id, existing.id));
    } else {
      await tx.insert(heroSlides).values({
        ...values,
        mediaId: await storeImage(tx, photo!),
      });
    }
    await record(tx, a.id, intent, `${id ?? "new"} ${title}`.slice(0, 200));
  });
  return { path: rootPath(f.lang, "/dashboard/hero") };
}

export async function listHeroSlides() {
  return db.select().from(heroSlides).orderBy(desc(heroSlides.position));
}
