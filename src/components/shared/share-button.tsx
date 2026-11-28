"use client";
 
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flag, Heart, ImageOff, LoaderCircle, Search, Share2 } from "lucide-react";
import { mutate, setFavorite } from "@/lib/actions";
import { reportReasonLabel, reportReasons } from "@/modules/reports/domain/report-labels";
import { rootPath, tr, type Locale } from "@/lib/market";
export function ShareButton({
  locale,
  title,
}: {
  locale: Locale;
  title: string;
}) {
  const [shared, setShared] = useState(0);
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title, url: window.location.href });
        return;
      }
      await navigator.clipboard.writeText(window.location.href);
      setShared(1);
    } catch (e) {
      if (!(e instanceof Error) || e.name !== "AbortError") setShared(2);
    }
  }
  return (
    <>
      <button type="button" className="button button-outline" onClick={share}>
        {shared === 1 ? <Check size={17} /> : <Share2 size={17} />}{" "}
        {shared === 1
          ? tr(locale, "Copied", "تم النسخ")
          : tr(locale, "Share", "مشاركة")}
      </button>
      {shared === 2 && (
        <input
          className="share-fallback"
          readOnly
          value={window.location.href}
          aria-label={tr(locale, "Listing link", "رابط الإعلان")}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </>
  );
}
