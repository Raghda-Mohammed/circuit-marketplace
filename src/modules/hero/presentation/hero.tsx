"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flag, Heart, ImageOff, LoaderCircle, Search, Share2 } from "lucide-react";
import { mutate, setFavorite } from "@/lib/actions";
import { reportReasonLabel, reportReasons } from "@/modules/reports/domain/report-labels";
import { rootPath, tr, type Locale } from "@/lib/market";
import { type HeroSlide } from "@/modules/hero/domain/hero-types";
const defaultSlides: HeroSlide[] = [
  {
    key: "audio", link: "",
    image: "/images/hero-audio.svg",
    category: "speakers-subwoofers",
    tag: ["THE AUDIO EDIT", "مختارات الصوت"],
    headline: ["Good tech.", "تقنية ممتازة."],
    accent: ["Better finds.", "واكتشافات أجمل."],
    description: [
      "Discover electronics worth plugging in, from independent shops that know their tech.",
      "اكتشف إلكترونيات تستحق التجربة، من متاجر مستقلة تعرف التقنية جيداً.",
    ],
    alt: [
      "Graphite headphones on a deep green fluted pedestal",
      "سماعات فحمية على قاعدة خضراء",
    ],
  },
  {
    key: "visual", link: "",
    image: "/images/hero-visual.svg",
    category: "tvs-screens",
    tag: ["THE SCREEN EDIT", "مختارات الشاشات"],
    headline: ["Bigger picture.", "صورة أكبر."],
    accent: ["Better nights.", "وأمسيات أجمل."],
    description: [
      "Find your next screen, from desk-ready displays to the centerpiece of your home cinema.",
      "اعثر على شاشتك التالية، من شاشات المكتب إلى قلب السينما المنزلية.",
    ],
    alt: [
      "A television displaying a warm desert landscape",
      "شاشة تعرض منظراً صحراوياً دافئاً",
    ],
  },
  {
    key: "compute", link: "",
    image: "/images/hero-compute.svg",
    category: "computers-accessories",
    tag: ["THE DESK EDIT", "مختارات المكتب"],
    headline: ["Work smarter.", "اعمل بذكاء."],
    accent: ["Build better.", "وأبدع أكثر."],
    description: [
      "Thoughtful upgrades for work, play, and whatever you’re building next.",
      "ترقيات مدروسة للعمل والترفيه ولمشروعك المقبل.",
    ],
    alt: [
      "A silver laptop against an understated forest green background",
      "حاسوب فضي أمام خلفية خضراء هادئة",
    ],
  },
];
export function Hero({ locale, slides: custom }: { locale: Locale; slides?: HeroSlide[] }) {
  const slides = custom && custom.length ? custom : defaultSlides;
  const [index, setIndex] = useState(0),
    slide = slides[index],
    n = locale === "ar" ? 1 : 0;
  const Prev = n ? ChevronRight : ChevronLeft,
    Next = n ? ChevronLeft : ChevronRight;
  const go = (delta: number) =>
    setIndex((index + delta + slides.length) % slides.length);
  return (
    <section
      className={`hero hero-${index}`}
      aria-roledescription={tr(locale, "carousel", "عرض شرائح")}
      aria-label={tr(locale, "Marketplace highlights", "أبرز ما في السوق")}
    >
      <div className="hero-photo">
        <img
          key={slide.image}
          src={slide.image}
          alt={slide.alt[n]}
          fetchPriority={index === 0 ? "high" : "auto"}
        />
      </div>
      <div className="hero-copy" aria-live="polite">
        <span className="hero-kicker">
          <i />
          {tr(
            locale,
            "THE ELECTRONICS MARKETPLACE",
            "سوق الإلكترونيات المستقل",
          )}
        </span>
        <h1>
          {slide.headline[n]}
          <br />
          <em>{slide.accent[n]}</em>
        </h1>
        <p>{slide.description[n]}</p>
        <div className="hero-actions">
          <Link
            className="button button-olive"
            href={rootPath(
              locale,
              slide.link ||
                (index === 0
                  ? "/products"
                  : `/products?category=${slide.category}`),
            )}
          >
            {tr(locale, "Explore products", "استكشف المنتجات")}{" "}
            {n ? <ArrowLeft size={18} /> : <ArrowRight size={18} />}
          </Link>
          <Link className="hero-secondary" href={rootPath(locale, "/stores")}>
            {tr(locale, "Meet the sellers", "تعرّف إلى البائعين")}{" "}
            {n ? <ArrowUpLeft size={16} /> : <ArrowUpRight size={16} />}
          </Link>
        </div>
      </div>
      <div className="hero-edition">
        <span>{String(index + 1).padStart(2, "0")}</span>
        <i />
        {slide.tag[n]}
      </div>
      <div className="hero-controls">
        <div
          className="slide-progress"
          aria-label={tr(locale, "Select a slide", "اختر شريحة")}
        >
          {slides.map((s, i) => (
            <button
              key={s.key ?? s.category}
              type="button"
              className={i === index ? "current" : ""}
              onClick={() => setIndex(i)}
              aria-label={s.tag[n]}
              aria-pressed={i === index}
            >
              <span />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label={tr(locale, "Previous slide", "الشريحة السابقة")}
        >
          <Prev size={19} />
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          aria-label={tr(locale, "Next slide", "الشريحة التالية")}
        >
          <Next size={19} />
        </button>
      </div>
    </section>
  );
}
