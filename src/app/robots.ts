import type { MetadataRoute } from "next";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";

export const dynamic = "force-dynamic";
export default async function robots(): Promise<MetadataRoute.Robots> {
  const brand = await getSettings(), origin = brand.domain ? `https://${brand.domain}` : process.env.PUBLIC_ORIGIN;
  const paths = ["/api/activity", ...["", "/en", "/ar"].flatMap(lang => ["/dashboard", "/auth", "/setup", "/favorites"].map(p => lang + p))];
  return { rules: { userAgent: "*", disallow: brand.installedAt ? paths : "/" }, sitemap: brand.installedAt && origin ? new URL("/sitemap.xml", origin).href : undefined };
}
