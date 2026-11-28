import Link from "next/link";
import { headers } from "next/headers";
import { CircuitBoard } from "lucide-react";
import { EmptyState } from "@/components/ui/feedback";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { rootPath, tr } from "@/lib/market";

export default async function NotFound() {
  const [head, brand] = await Promise.all([headers(), getSettings()]);
  const hint = head.get("x-market-locale"), locale = hint === "ar" || (hint !== "en" && brand.defaultLocale === "ar") ? "ar" : "en";
  return <main className="frame interior" id="main-content"><EmptyState icon={<CircuitBoard size={24}/>} title={tr(locale, "We couldn’t find that page", "لم نتمكّن من العثور على الصفحة")} text={tr(locale, "It may have moved or the listing may no longer be public.", "ربما انتقلت الصفحة أو لم يعد الإعلان متاحاً.")}><Link className="button button-dark" href={rootPath(locale, "/products")}>{tr(locale, "Explore electronics", "استكشف الإلكترونيات")}</Link></EmptyState></main>;
}
