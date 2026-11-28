 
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
export function CategoryTiles({
  locale,
  categories,
}: {
  locale: Locale;
  categories: Category[];
}) {
  return (
    <div className="category-grid">
      {categories.map((c) => (
        <Link
          className={`category-tile category-${c.icon}`}
          key={c.id}
          href={rootPath(
            locale,
            `/products?category=${encodeURIComponent(c.slug)}`,
          )}
        >
          <span className="category-icon">
            <CategoryIcon icon={c.icon} />
          </span>
          <div>
            <strong>{localized(locale, c.name, c.nameAr)}</strong>
            <small>
              {locale === "ar"
                ? `${c.total} إعلان`
                : `${c.total} ${c.total === 1 ? "listing" : "listings"}`}
            </small>
          </div>
          <DirectionArrow locale={locale} diagonal size={15} />
        </Link>
      ))}
    </div>
  );
}
