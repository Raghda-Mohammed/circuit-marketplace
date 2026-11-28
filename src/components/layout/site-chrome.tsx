/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Compass, Cpu, Globe2, Heart, ImageOff, LayoutDashboard, LayoutGrid, MapPin, Menu, RadioTower, SatelliteDish, Speaker, Sparkles, Store, Tag, TvMinimal, UserRound, LaptopMinimal, Zap } from "lucide-react";
import { FavoriteButton } from "@/modules/products/presentation/favorite-button";
import { TopSearch } from "@/components/layout/top-search";
import { getCategories, type Category } from "@/modules/categories/infrastructure/category.repository";
import { type Listing } from "@/modules/products/infrastructure/catalog.repository";
import { type Actor } from "@/modules/auth/infrastructure/session";
import { imagePath, itemCondition, labelOf, localized, money, rootPath, shippingLabel, stockLabel, tr, type Locale } from "@/lib/market";
import { type Brand } from "@/modules/settings/domain/settings-types";
import { DirectionArrow, CategoryIcon } from "@/components/ui/icons";
export function Wordmark({
  locale,
  brand,
  footer = false,
}: {
  locale: Locale;
  brand: Brand;
  footer?: boolean;
}) {
  const name = localized(locale, brand.brand, brand.brandAr);
  const logo = imagePath(brand.logoId);
  return (
    <Link
      href={rootPath(locale)}
      className={`wordmark ${footer ? "wordmark-footer" : ""} ${name.length > 11 ? "wordmark-long" : ""}`}
      aria-label={`${name} — ${tr(locale, "home", "الرئيسية")}`}
      title={name}
    >
      {logo ? (
        <img className="custom-logo" src={logo} alt="" />
      ) : (
        <span className="brand-glyph" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="28" height="28" fill="none">
            <path
              d="M17.5 4.8 8.4 17.4h7l-1 9.8 9.3-13.1h-7.1l.9-9.3Z"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinejoin="round"
            />
            <path
              d="M6 10.8h3M23.2 21.4H26M5.1 21.4h2.5M24.4 10.8H27"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
            />
          </svg>
        </span>
      )}
      <span>
        {brand.brand === "Circuit" && locale === "en" ? "circuit" : name}
        {!name.endsWith(".") && <b>.</b>}
      </span>
    </Link>
  );
}

export async function SiteHeader({
  locale,
  brand,
  actor,
  current,
  query,
  minimal = false,
}: {
  locale: Locale;
  brand: Brand;
  actor: Actor | null;
  current: string;
  query?: string;
  minimal?: boolean;
}) {
  const alt = locale === "ar" ? "en" : "ar";
  const categoryList = minimal ? [] : await getCategories();
  const nav = [
    { to: "/", en: "Discover", ar: "اكتشف", icon: Compass },
    { to: "/products", en: "All products", ar: "كل المنتجات" },
    { to: "/stores", en: "Storefronts", ar: "المتاجر" },
    { to: "/offers", en: "Offers", ar: "العروض", icon: Tag },
  ];
  const langSwitch = `${rootPath(alt, current)}${query ? `?${query}` : ""}`;
  return (
    <header className={`site-header ${minimal ? "minimal-header" : ""}`}>
      {!minimal && (
        <div className="announcement">
          <span />
          <p>
            {tr(
              locale,
              "The independent marketplace for electronics.",
              "السوق المستقل للإلكترونيات.",
            )}
          </p>
        </div>
      )}
      <div className="header-main frame">
        <Wordmark locale={locale} brand={brand} />
        {!minimal && (
          <TopSearch
            locale={locale}
            value={
              current === "/products"
                ? (new URLSearchParams(query).get("q") ?? "")
                : ""
            }
          />
        )}
        <div className="header-tools">
          {!minimal && (
            <Link
              className="header-icon"
              href={rootPath(locale, "/favorites")}
              aria-label={tr(locale, "Favorites", "المفضلة")}
              title={tr(locale, "Favorites", "المفضلة")}
            >
              <Heart size={21} strokeWidth={1.65} />
            </Link>
          )}
          <a
            className="header-lang"
            href={langSwitch}
            hrefLang={alt}
            lang={alt}
          >
            <Globe2 size={17} strokeWidth={1.7} />
            <span>{alt === "ar" ? "العربية" : "English"}</span>
          </a>
          {!minimal && <span className="header-divider" />}
          <Link
            className="header-account"
            href={rootPath(locale, actor ? "/dashboard" : "/auth/sign-in")}
            aria-label={
              actor
                ? tr(locale, "Dashboard", "لوحة التحكم")
                : tr(locale, "Sign in", "تسجيل الدخول")
            }
          >
            {actor ? (
              <LayoutDashboard size={19} strokeWidth={1.7} />
            ) : (
              <UserRound size={20} strokeWidth={1.7} />
            )}
            <span>
              {actor
                ? tr(locale, "Dashboard", "لوحة التحكم")
                : tr(locale, "Sign in", "تسجيل الدخول")}
            </span>
          </Link>
          {!minimal && (!actor || actor.role === "seller") && (
            <Link
              className="button button-dark sell-button"
              href={rootPath(
                locale,
                actor ? "/dashboard/products/new" : "/auth/sell",
              )}
            >
              {tr(
                locale,
                actor ? "New listing" : "Start selling",
                actor ? "إعلان جديد" : "ابدأ البيع",
              )}
              <DirectionArrow locale={locale} size={15} diagonal />
            </Link>
          )}
        </div>
      </div>
      {!minimal && (
        <div className="nav-wrap">
          <div className="frame nav-row">
            <nav
              className="nav-links"
              aria-label={tr(locale, "Marketplace", "السوق")}
            >
              {nav.map(({ to, en, ar, icon: Icon }, i) => (
                <div className="nav-item" key={to}>
                  {i === 2 && (
                    <details className="category-menu" key={current}>
                      <summary>
                        {tr(locale, "Categories", "التصنيفات")}{" "}
                        <ChevronDown size={14} />
                      </summary>
                      <div className="dropdown-panel">
                        {categoryList.map((c) => (
                          <Link
                            key={c.id}
                            href={rootPath(
                              locale,
                              `/products?category=${encodeURIComponent(c.slug)}`,
                            )}
                          >
                            <CategoryIcon icon={c.icon} size={17} />
                            {localized(locale, c.name, c.nameAr)}
                          </Link>
                        ))}
                        <Link href={rootPath(locale, "/products")}>
                          <LayoutGrid size={17} />
                          {tr(locale, "All categories", "كل التصنيفات")}
                        </Link>
                      </div>
                    </details>
                  )}
                  <Link
                    href={rootPath(locale, to)}
                    className={`${current === to || (to !== "/" && current.startsWith(`${to}/`)) ? "selected" : ""} ${to === "/offers" ? "offers-nav" : ""}`}
                    aria-current={current === to ? "page" : undefined}
                  >
                    {Icon && <Icon size={16} strokeWidth={1.8} />}{" "}
                    {tr(locale, en, ar)}
                  </Link>
                </div>
              ))}
            </nav>
            <details className="mobile-menu" key={current}>
              <summary className="button button-outline button-small">
                <Menu size={17} />
                {tr(locale, "Browse", "تصفّح")}
              </summary>
              <div className="dropdown-panel">
                {nav.map(({ to, en, ar }) => (
                  <Link key={to} href={rootPath(locale, to)}>
                    {tr(locale, en, ar)}
                  </Link>
                ))}
                <Link href={rootPath(locale, "/auth/sell")}>
                  {tr(locale, "Start selling", "ابدأ البيع")}
                </Link>
              </div>
            </details>
            <Link href={rootPath(locale, "/contact")} className="nav-help">
              <CircleHelp size={16} />
              {tr(locale, "Help & contact", "المساعدة والتواصل")}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function SiteFooter({
  locale,
  brand,
  demo = false,
}: {
  locale: Locale;
  brand: Brand;
  demo?: boolean;
}) {
  const go = (path: string) => rootPath(locale, path);
  return (
    <footer className="site-footer">
      <div className="frame footer-main">
        <div>
          <Wordmark locale={locale} brand={brand} footer />
          <p>
            {tr(
              locale,
              "An independent marketplace for electronics, built around the people who know them best.",
              "سوق إلكترونيات مستقل، صُمّم للناس الذين يعرفون التقنية جيداً.",
            )}
          </p>
        </div>
        <div>
          <h2>{tr(locale, "Marketplace", "السوق")}</h2>
          <Link href={go("/products")}>
            {tr(locale, "All products", "كل المنتجات")}
          </Link>
          <Link href={go("/stores")}>
            {tr(locale, "Storefronts", "المتاجر")}
          </Link>
          <Link href={go("/offers")}>{tr(locale, "Offers", "العروض")}</Link>
        </div>
        <div>
          <h2>{tr(locale, "For businesses", "للأعمال")}</h2>
          <Link href={go("/auth/sell")}>
            {tr(locale, "Start selling", "ابدأ البيع")}
          </Link>
          <Link href={go("/plans")}>
            {tr(locale, "Seller plans", "باقات البائعين")}
          </Link>
          <Link href={go("/dashboard")}>
            {tr(locale, "Seller dashboard", "لوحة البائع")}
          </Link>
        </div>
        <div>
          <h2>{tr(locale, "About", "حول السوق")}</h2>
          <Link href={go("/contact")}>
            {tr(locale, "Help & contact", "المساعدة والتواصل")}
          </Link>
          <Link href={go("/terms")}>
            {tr(locale, "Terms of use", "شروط الاستخدام")}
          </Link>
          <Link href={go("/privacy")}>{tr(locale, "Privacy", "الخصوصية")}</Link>
          {!brand.installedAt && (
            <Link href={go("/setup")}>
              {tr(locale, "Install marketplace", "تهيئة السوق")}
            </Link>
          )}
        </div>
      </div>
      <div className="frame footer-bottom">
        <span>
          © {new Date().getUTCFullYear()}{" "}
          {localized(locale, brand.brand, brand.brandAr)}.
        </span>
        {demo && (
          <span>
            {tr(
              locale,
              "Demo catalog · example listings are not for sale.",
              "كتالوج تجريبي · الإعلانات النموذجية غير متاحة للبيع.",
            )}
          </span>
        )}
        <span>
          <Globe2 size={15} /> {tr(locale, "English", "العربية")} <i />{" "}
          {brand.currency}
        </span>
      </div>
    </footer>
  );
}
