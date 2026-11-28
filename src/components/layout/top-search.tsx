"use client";
 
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flag, Heart, ImageOff, LoaderCircle, Search, Share2 } from "lucide-react";
import { mutate, setFavorite } from "@/lib/actions";
import { reportReasonLabel, reportReasons } from "@/modules/reports/domain/report-labels";
import { rootPath, tr, type Locale } from "@/lib/market";
export function TopSearch({
  locale,
  value = "",
}: {
  locale: Locale;
  value?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  return (
    <form
      className="top-search"
      method="get"
      action={rootPath(locale, "/products")}
      role="search"
    >
      <button type="submit" aria-label={tr(locale, "Search", "بحث")}>
        <Search size={18} strokeWidth={1.8} />
      </button>
      <input
        ref={input}
        type="search"
        name="q"
        defaultValue={value}
        placeholder={tr(
          locale,
          "Search products, brands, and more…",
          "ابحث عن المنتجات والعلامات التجارية…",
        )}
        aria-label={tr(locale, "Search electronics", "ابحث عن الإلكترونيات")}
        maxLength={100}
      />
      <kbd aria-hidden="true" dir="ltr">
        ⌘ K
      </kbd>
    </form>
  );
}
