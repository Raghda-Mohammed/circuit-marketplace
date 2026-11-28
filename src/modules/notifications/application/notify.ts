import { z } from "zod";
import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { audit, businesses, media, notifications, plans, settings, subscriptions, users } from "@/db/schema";
import { getActor, normalizePhone, rate, requestIdentifier } from "@/modules/auth/infrastructure/session";
import { cleanSlug, currencyDigits, tr, type Locale } from "@/lib/market";
import { randomBytes } from "node:crypto";
import { type Writer } from "@/lib/forms/guards";

export async function notify(
  tx: Writer,
  userId: string,
  message: string,
  messageAr: string,
) {
  await tx.insert(notifications).values({ userId, message, messageAr });
}
export async function notifyAdmins(
  tx: Writer,
  message: string,
  messageAr: string,
) {
  const admins = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.enabled, true)));
  if (admins.length)
    await tx
      .insert(notifications)
      .values(admins.map((x) => ({ userId: x.id, message, messageAr })));
}
/** Append-only audit trail. `actorId` is null for unauthenticated or system events; the client address is stored when attributable. */
