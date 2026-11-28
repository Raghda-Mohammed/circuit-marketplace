/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { BadgeCheck, Cable, RadioTower, Store, Tag } from "lucide-react";
import { Hero } from "@/modules/hero/presentation/hero";
import { getHeroSlides } from "@/modules/hero/infrastructure/hero.repository";
import { CategoryTiles } from "@/modules/categories/presentation/category-tiles";
import { DirectionArrow } from "@/components/ui/icons";
import { EmptyState, SectionHead } from "@/components/ui/feedback";
import { ProductGrid } from "@/modules/products/presentation/product-grid";
import { getCategories } from "@/modules/categories/infrastructure/category.repository";
import { listBanners } from "@/modules/promotions/infrastructure/banner.repository";
import { listProducts, savedIds } from "@/modules/products/infrastructure/catalog.repository";
import { type Actor } from "@/modules/auth/infrastructure/session";
import { imagePath, localized, rootPath, tr, type Locale } from "@/lib/market";
import { type Brand } from "@/modules/settings/domain/settings-types";
export async function Homepage({ locale, brand, actor }: { locale: Locale; brand: Brand; actor: Actor | null }) {
  const [categories, spotlight, recent, banners, heroSlides] = await Promise.all([getCategories(), listProducts({ featured: true, limit: 4 }), listProducts({ sort: "newest", limit: 8 }), listBanners(brand.bannerSlots), getHeroSlides()]);
  const feature = spotlight.length ? spotlight : recent.slice(0, 4);
  const fresh = recent.filter(p => !feature.some(s => s.id === p.id)).slice(0, 4);
  const saved = await savedIds(actor?.id, [...feature, ...fresh].map(x => x.id));
  return <main className="frame homepage" id="main-content">
    <Hero locale={locale} slides={heroSlides}/>
    <section className="home-categories" id="categories">
      <SectionHead locale={locale} eyebrow={tr(locale, "THE DIRECTORY", "دليل الإلكترونيات")} title={tr(locale, "Shop by category", "تسوّق حسب التصنيف")} action={tr(locale, "View all categories", "عرض كل التصنيفات")} href={rootPath(locale, "/products")}/>
      {categories.length > 0 ? <CategoryTiles locale={locale} categories={categories}/> : <p className="market-note">{tr(locale, "Categories will appear once the owner completes marketplace setup.", "تظهر التصنيفات بعد اكتمال تهيئة السوق.")}</p>}
    </section>
    <section className="home-listings">
      <SectionHead locale={locale} eyebrow={tr(locale, "IN THE SPOTLIGHT", "في دائرة الضوء")} title={tr(locale, "Featured listings", "إعلانات مميّزة")} action={tr(locale, "View all listings", "عرض كل الإعلانات")} href={rootPath(locale, "/products")}/>
      {feature.length ? <ProductGrid products={feature} locale={locale} currency={brand.currency} actor={actor} favorites={saved}/> : <EmptyState icon={<Cable size={27}/>} title={tr(locale, "The first listings are on their way", "الإعلانات الأولى في الطريق")} text={tr(locale, "Independent stores will appear here as they publish their products.", "ستظهر منتجات المتاجر المستقلة هنا بعد نشرها.")}/>} 
    </section>
    {banners.length > 0 && <section className="home-banners" aria-label={tr(locale, "Marketplace advertising", "إعلانات السوق")}>{banners.map(b => <Link className="promotion-banner" key={b.id} href={rootPath(locale, `/stores/${b.slug}`)}>
      {b.image && <img src={imagePath(b.image)} alt="" loading="lazy"/>}<span><small>{tr(locale, "PAID ADVERTISEMENT", "إعلان مدفوع")} · {localized(locale, b.brand, b.brandAr)}</small><strong>{localized(locale, b.title, b.titleAr)}</strong></span><DirectionArrow locale={locale} diagonal size={24}/>
    </Link>)}</section>}
    {fresh.length > 0 && <section className="home-listings fresh-listings"><SectionHead locale={locale} eyebrow={tr(locale, "JUST PLUGGED IN", "وصل حديثاً")} title={tr(locale, "Fresh on the market", "الجديد في السوق")} action={tr(locale, "Explore what’s new", "استكشف الجديد")} href={rootPath(locale, "/products?sort=newest")}/><ProductGrid products={fresh} locale={locale} currency={brand.currency} actor={actor} favorites={saved}/></section>}
    <section className="market-principles" aria-label={tr(locale, "Why shop here", "لماذا تتسوّق هنا")}>
      <div><Store size={22}/><span><strong>{tr(locale, "Independent storefronts", "متاجر مستقلة")}</strong><small>{tr(locale, "Connect with stores that specialize in electronics.", "تواصل مع متاجر متخصصة في الإلكترونيات.")}</small></span></div>
      <div><Tag size={22}/><span><strong>{tr(locale, "Clear prices, direct contact", "أسعار واضحة وتواصل مباشر")}</strong><small>{tr(locale, "Discuss availability and delivery with the seller.", "ناقش التوفر والتوصيل مباشرةً مع البائع.")}</small></span></div>
      <div><BadgeCheck size={22}/><span><strong>{tr(locale, "Know who you’re buying from", "اعرف ممّن تشتري")}</strong><small>{tr(locale, "Check the storefront before making a deal.", "اطّلع على المتجر قبل الاتفاق.")}</small></span></div>
    </section>
    <section className="seller-callout">
      <div><p className="eyebrow"><i/>{tr(locale, "FOR ELECTRONICS BUSINESSES", "لمتاجر الإلكترونيات")}</p><h2>{tr(locale, "Give your shop a bigger signal.", "امنح متجرك حضوراً أقوى.")}</h2><p>{tr(locale, "Open your own storefront, publish your gear, and let buyers find you.", "افتح متجرك، انشر منتجاتك، واجعل المشترين يعثرون عليك.")}</p></div>
      <RadioTower className="callout-mark" aria-hidden="true"/>
      <Link className="button button-olive" href={rootPath(locale, actor?.role === "seller" ? "/dashboard" : "/auth/sell")}>{tr(locale, actor?.role === "seller" ? "Manage storefront" : "Start selling", actor?.role === "seller" ? "إدارة المتجر" : "ابدأ البيع")} <DirectionArrow locale={locale} diagonal/></Link>
    </section>
  </main>;
}
