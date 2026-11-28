import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { events, products } from "@/db/schema";
import { rate, requestIdentifier } from "@/modules/auth/infrastructure/session";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";

const payload = z.object({ product: z.uuid(), visit: z.uuid(), kind: z.enum(["view", "phone", "whatsapp"]) });
export async function POST(req: Request) {
  try {
    if (req.headers.get("sec-fetch-site") !== "same-origin" || !req.headers.get("content-type")?.includes("application/json")) return new Response(null, { status: 403 });
    const reader = req.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    const decoder = new TextDecoder();
    let body = "", bytes = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 180) { await reader.cancel(); return new Response(null, { status: 413 }); }
      body += decoder.decode(part.value, { stream: true });
    }
    body += decoder.decode();
    const parsed = payload.safeParse(JSON.parse(body));
    if (!parsed.success) return new Response(null, { status: 400 });
    const { product, visit, kind } = parsed.data;
    const origin = await requestIdentifier();
    if (!await rate("events", origin, origin === "unattributed" ? 1400 : 120, 5) || !await rate("event-dedupe", `${visit}:${product}:${kind}`, 1, 20)) return new Response(null, { status: 204 });
    const [row] = await db.select({ id: products.id }).from(products).where(and(eq(products.id, product), publicVisibility())).limit(1);
    if (row) await db.insert(events).values({ productId: product, kind });
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 400 }); }
}
