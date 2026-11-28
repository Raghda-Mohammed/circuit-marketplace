import { z } from "zod";
import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { audit, businesses, media, notifications, plans, settings, subscriptions, users } from "@/db/schema";
import { getActor, normalizePhone, rate, requestIdentifier } from "@/modules/auth/infrastructure/session";
import { cleanSlug, currencyDigits, tr, type Locale } from "@/lib/market";
import { randomBytes } from "node:crypto";
import type { Writer } from "@/lib/forms/guards";

export async function record(
  tx: Writer,
  actorId: string | null,
  action: string,
  target: string,
) {
  let ip = "";
  try {
    ip = (await requestIdentifier()).slice(0, 80);
  } catch {
    /* outside a request (scripts) */
  }
  await tx
    .insert(audit)
    .values({
      actorId,
      action,
      target: target.slice(0, 500),
      ip: ip === "unattributed" ? "" : ip,
    });
}
