 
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
export function DirectionArrow({
  locale,
  diagonal = false,
  size = 17,
}: {
  locale: Locale;
  diagonal?: boolean;
  size?: number;
}) {
  const C =
    locale === "ar"
      ? diagonal
        ? ArrowUpLeft
        : ArrowLeft
      : diagonal
        ? ArrowUpRight
        : ArrowRight;
  return <C size={size} strokeWidth={1.8} aria-hidden="true" />;
}
export function CategoryIcon({
  icon,
  size = 23,
}: {
  icon: string;
  size?: number;
}) {
  const Icon =
    {
      satellite: SatelliteDish,
      audio: Speaker,
      tv: TvMinimal,
      computer: LaptopMinimal,
      chip: Cpu,
    }[icon] ?? RadioTower;
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
}
