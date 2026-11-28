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
export function ProductGrid({
  products,
  locale,
  currency,
  actor,
  favorites,
  isFavorites = false,
}: {
  products: Listing[];
  locale: Locale;
  currency: string;
  actor: Actor | null;
  favorites: Set<string>;
  isFavorites?: boolean;
}) {
  return (
    <div className="product-grid">
      {products.map((p) => {
        const url = rootPath(locale, `/products/${p.slug}`),
          name = localized(locale, p.title, p.titleAr);
        return (
          <article className="product-card" key={p.id}>
            <div className="product-media">
              <Link href={url} aria-label={name}>
                {p.cover ? (
                  <img src={p.cover} alt={name} loading="lazy" />
                ) : (
                  <ImageOff size={34} strokeWidth={1.3} />
                )}
              </Link>
              {p.sponsored || p.offerPrice !== null ? (
                <span
                  className={`listing-badge ${p.sponsored ? "sponsored" : "offer"}`}
                >
                  {p.sponsored ? <Sparkles size={13} /> : <Tag size={12} />}{" "}
                  {p.sponsored
                    ? tr(locale, "Sponsored", "مموّل")
                    : tr(locale, "Special offer", "عرض خاص")}
                </span>
              ) : null}
              <FavoriteButton
                locale={locale}
                id={p.id}
                initial={favorites.has(p.id)}
                signedIn={!!actor}
                returnTo={url}
                refresh={isFavorites}
              />
            </div>
            <div className="product-content">
              <div className="product-meta">
                <span>{localized(locale, p.category, p.categoryAr)}</span>
                <i />
                <span>{labelOf(locale, itemCondition, p.condition)}</span>
                <i />
                <span>{labelOf(locale, shippingLabel, p.shipping)}</span>
              </div>
              <h3>
                <Link href={url}>{name}</Link>
              </h3>
              <div className="product-price">
                <strong>
                  {money(p.offerPrice ?? p.price, currency, locale)}
                </strong>
                {(p.offerPrice !== null || p.oldPrice !== null) && (
                  <del>{money(p.oldPrice ?? p.price, currency, locale)}</del>
                )}
                {p.stock === "out_of_stock" && (
                  <span className="muted">
                    {labelOf(locale, stockLabel, p.stock)}
                  </span>
                )}
              </div>
              <div className="product-seller">
                <Link href={rootPath(locale, `/stores/${p.businessSlug}`)}>
                  <Store size={14} />
                  <span>
                    {localized(locale, p.businessName, p.businessNameAr)}
                  </span>
                  {p.verified && (
                    <BadgeCheck
                      className="verified"
                      size={15}
                      aria-label={tr(locale, "Verified store", "متجر موثّق")}
                    />
                  )}
                </Link>
                {p.city && (
                  <span>
                    <MapPin size={13} />
                    {localized(locale, p.city, p.cityAr)}
                  </span>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
