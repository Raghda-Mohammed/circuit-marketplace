import type { Actor } from "@/modules/auth/infrastructure/session";
import type { Locale } from "@/lib/market";
import type { Brand } from "@/modules/settings/domain/settings-types";

export type MarketPage = { locale: Locale; brand: Brand; actor: Actor | null };
export function marketPage(params: URLSearchParams) {
  return Math.min(
    10000,
    Math.max(1, Math.trunc(Number(params.get("page"))) || 1),
  );
}
