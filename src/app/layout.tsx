import "@fontsource-variable/manrope";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "./globals.css";
import "./dashboard.css";
import type { Metadata } from "next";
import { headers } from "next/headers";
import type { CSSProperties, ReactNode } from "react";
import { getSettings } from "@/modules/settings/infrastructure/settings.repository";
import { tr } from "@/lib/market";

export const metadata: Metadata = { applicationName: "Circuit Marketplace", icons: { icon: "/icon.svg" } };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [head, brand] = await Promise.all([headers(), getSettings()]);
  const pathLocale = head.get("x-market-locale");
  const locale = pathLocale === "ar" || pathLocale === "en" ? pathLocale : brand.defaultLocale === "ar" ? "ar" : "en";
  const theme = { "--forest": brand.forest, "--coral": brand.coral, "--olive": brand.olive, "--ivory": brand.ivory, "--parchment": brand.parchment, "--graphite": brand.graphite } as CSSProperties;
  return <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} style={theme}>
    <body><a href="#main-content" className="skip-link">{tr(locale, "Skip to content", "الانتقال إلى المحتوى")}</a>{children}</body>
  </html>;
}
