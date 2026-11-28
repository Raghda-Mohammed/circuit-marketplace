import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { heroSlides } from "@/db/schema";
import { type HeroSlide } from "@/modules/hero/domain/hero-types";

/** Active hero slides ordered for the homepage carousel. Returns [] until the admin adds slides; the Hero component falls back to its built-in slides then. */
export async function getHeroSlides(): Promise<HeroSlide[]> {
  const rows = await db
    .select({
      id: heroSlides.id,
      image: sql<string>`coalesce('/api/media/' || ${heroSlides.mediaId}::text, ${heroSlides.asset})`,
      title: heroSlides.title,
      titleAr: heroSlides.titleAr,
      subtitle: heroSlides.subtitle,
      subtitleAr: heroSlides.subtitleAr,
      link: heroSlides.link,
    })
    .from(heroSlides)
    .where(eq(heroSlides.enabled, true))
    .orderBy(asc(heroSlides.position), asc(heroSlides.createdAt));
  return rows.map((row) => ({
    key: row.id,
    image: row.image,
    category: row.link,
    tag: [row.title, row.titleAr || row.title],
    headline: [row.title, row.titleAr || row.title],
    accent: [row.subtitle, row.subtitleAr || row.subtitle],
    description: [row.subtitle, row.subtitleAr || row.subtitle],
    alt: [row.title, row.titleAr || row.title],
    link: row.link,
  }));
}
