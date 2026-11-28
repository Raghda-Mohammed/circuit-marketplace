 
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
import { DirectionArrow } from "@/components/ui/icons";
export function EmptyState({
  icon,
  title,
  text,
  children,
}: {
  icon?: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        {icon ?? <LayoutGrid size={25} strokeWidth={1.5} />}
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function SectionHead({
  locale,
  eyebrow,
  title,
  action,
  href,
}: {
  locale: Locale;
  eyebrow?: string;
  title: string;
  action?: string;
  href?: string;
}) {
  return (
    <div className="section-head">
      <div>
        {eyebrow && (
          <p className="eyebrow">
            <i />
            {eyebrow}
          </p>
        )}
        <h2>{title}</h2>
      </div>
      {action && href && (
        <Link className="text-link" href={href}>
          {action} <DirectionArrow locale={locale} size={16} />
        </Link>
      )}
    </div>
  );
}
export function Breadcrumb({
  locale,
  parts,
}: {
  locale: Locale;
  parts: { title: string; href?: string }[];
}) {
  const Chevron = locale === "ar" ? ChevronLeft : ChevronRight;
  return (
    <nav
      aria-label={tr(locale, "Breadcrumb", "مسار التنقّل")}
      className="breadcrumb"
    >
      <Link href={rootPath(locale)}>{tr(locale, "Home", "الرئيسية")}</Link>
      {parts.map((p, i) => (
        <span key={i}>
          <Chevron size={14} />
          {p.href ? (
            <Link href={p.href}>{p.title}</Link>
          ) : (
            <span aria-current="page">{p.title}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
export function Pagination({
  locale,
  current,
  total,
  path,
  params,
  pageSize,
}: {
  locale: Locale;
  current: number;
  total: number;
  path: string;
  params?: URLSearchParams;
  pageSize: number;
}) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1 && current === 1) return null;
  const href = (page: number) => {
    const p = new URLSearchParams(params);
    if (page > 1) p.set("page", String(page));
    else p.delete("page");
    return `${rootPath(locale, path)}${p.size ? `?${p}` : ""}`;
  };
  return (
    <nav
      className="pagination"
      aria-label={tr(locale, "Results pages", "صفحات النتائج")}
    >
      {current > 1 && (
        <Link
          className="button button-outline button-small"
          href={href(current > pages ? Math.max(pages, 1) : current - 1)}
        >
          {tr(locale, "Previous", "السابق")}
        </Link>
      )}
      <span>
        {tr(
          locale,
          `Page ${current} of ${Math.max(pages, 1)}`,
          `الصفحة ${current} من ${Math.max(pages, 1)}`,
        )}
      </span>
      {current < pages && (
        <Link
          className="button button-outline button-small"
          href={href(current + 1)}
        >
          {tr(locale, "Next", "التالي")}{" "}
          <DirectionArrow locale={locale} size={15} />
        </Link>
      )}
    </nav>
  );
}
export const lightning = <Zap size={24} strokeWidth={1.7} />;
