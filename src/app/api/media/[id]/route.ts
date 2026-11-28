import { and, eq, exists, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { businesses, images, media, products, promotions, settings, users } from "@/db/schema";
import { getActor } from "@/modules/auth/infrastructure/session";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });
  const user = await getActor();
  const own = user?.role === "seller" ? eq(businesses.ownerId, user.id) : undefined;
  const openStore = and(eq(businesses.status, "active"), or(eq(users.enabled, true), eq(businesses.demo, true)));
  const liveBanner = and(openStore, eq(promotions.kind, "banner"), eq(promotions.status, "approved"),
    sql`(${promotions.paid} or ${promotions.fee} = 0) and now() >= ${promotions.startsAt} and now() < ${promotions.endsAt}`);
  const inSettings = db.select({ x: settings.id }).from(settings).where(eq(settings.logoId, id));
  const inStore = db.select({ x: businesses.id }).from(businesses).innerJoin(users, eq(users.id, businesses.ownerId)).where(and(eq(businesses.logoId, id), or(openStore, own)));
  const inProduct = db.select({ x: images.id }).from(images).innerJoin(products, eq(images.productId, products.id))
    .innerJoin(businesses, eq(products.businessId, businesses.id)).where(and(eq(images.mediaId, id), or(publicVisibility(), own)));
  const inBanner = db.select({ x: promotions.id }).from(promotions).innerJoin(businesses, eq(promotions.businessId, businesses.id))
    .innerJoin(users, eq(users.id, businesses.ownerId)).where(and(eq(promotions.mediaId, id), or(liveBanner, own)));
  const allowed = user?.role === "admin" ? undefined : or(exists(inSettings), exists(inStore), exists(inProduct), exists(inBanner));
  const [row] = await db.select({ data: media.data }).from(media).where(and(eq(media.id, id), allowed)).limit(1);
  if (!row) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(row.data), { headers: { "Content-Type": "image/webp", "Cache-Control": user ? "private, no-store" : "public, max-age=180", "X-Content-Type-Options": "nosniff" } });
}
