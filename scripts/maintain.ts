import "dotenv/config";
import { and, count, eq, lt, notExists } from "drizzle-orm";
import { db, pool } from "../src/db";
import { businesses, images, media, promotions, rateLimits, sessions, settings } from "../src/db/schema";

async function main() {
  const mode = process.argv[2];
  if (mode !== "preview" && mode !== "prune") throw new Error("Choose preview or prune explicitly.");
  const now = new Date(), old = new Date(+now - 7 * 86_400_000);
  const orphan = and(lt(media.createdAt, old),
    notExists(db.select({ id: images.id }).from(images).where(eq(images.mediaId, media.id))),
    notExists(db.select({ id: businesses.id }).from(businesses).where(eq(businesses.logoId, media.id))),
    notExists(db.select({ id: promotions.id }).from(promotions).where(eq(promotions.mediaId, media.id))),
    notExists(db.select({ id: settings.id }).from(settings).where(eq(settings.logoId, media.id))));
  const [s, r, m] = await Promise.all([
    db.select({ n: count() }).from(sessions).where(lt(sessions.expiresAt, now)),
    db.select({ n: count() }).from(rateLimits).where(lt(rateLimits.resetsAt, now)),
    db.select({ n: count() }).from(media).where(orphan),
  ]);
  console.log({ expiredSessions: s[0].n, expiredRateCounters: r[0].n, oldOrphanMedia: m[0].n, mode });
  if (mode === "prune") await db.transaction(async tx => {
    await tx.delete(sessions).where(lt(sessions.expiresAt, now));
    await tx.delete(rateLimits).where(lt(rateLimits.resetsAt, now));
    await tx.delete(media).where(orphan);
  });
}
main().catch((e) => { console.error(e instanceof Error ? e.message : "Maintenance failed"); process.exitCode = 1; }).finally(() => pool.end());
