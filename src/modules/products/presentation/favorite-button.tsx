"use client";
 
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flag, Heart, ImageOff, LoaderCircle, Search, Share2 } from "lucide-react";
import { mutate, setFavorite } from "@/lib/actions";
import { reportReasonLabel, reportReasons } from "@/modules/reports/domain/report-labels";
import { rootPath, tr, type Locale } from "@/lib/market";
export function FavoriteButton({
  locale,
  id,
  initial,
  signedIn,
  returnTo,
  label = false,
  refresh = false,
}: {
  locale: Locale;
  id: string;
  initial: boolean;
  signedIn: boolean;
  returnTo: string;
  label?: boolean;
  refresh?: boolean;
}) {
  const [override, setOverride] = useState<boolean | null>(null);
  const [error, setError] = useState(false),
    [pending, start] = useTransition(),
    router = useRouter();
  const saved = override ?? initial;
  const message = saved
    ? tr(locale, "Remove from favorites", "إزالة من المفضلة")
    : tr(locale, "Save to favorites", "حفظ في المفضلة");
  const icon = (
    <Heart
      size={19}
      strokeWidth={1.75}
      fill={saved ? "currentColor" : "none"}
    />
  );
  const className = label
    ? `button button-outline save-button ${saved ? "saved" : ""}`
    : `heart-button ${saved ? "saved" : ""}`;
  if (!signedIn)
    return (
      <Link
        className={className}
        href={`${rootPath(locale, "/auth/sign-in")}?next=${encodeURIComponent(returnTo)}`}
        aria-label={message}
        title={message}
      >
        {icon}
        {label && tr(locale, "Save", "حفظ")}
      </Link>
    );
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={message}
        aria-pressed={saved}
        title={message}
        disabled={pending}
        onClick={() => {
          setOverride(!saved);
          setError(false);
          start(async () => {
            if (!(await setFavorite(id, !saved).catch(() => false))) {
              setOverride(saved);
              setError(true);
            } else if (refresh) router.refresh();
          });
        }}
      >
        {icon}
        {label &&
          (saved ? tr(locale, "Saved", "محفوظ") : tr(locale, "Save", "حفظ"))}
      </button>
      {error && (
        <span role="alert" className="favorite-error">
          {tr(locale, "Could not update favorites.", "تعذّر تحديث المفضلة.")}
        </span>
      )}
    </>
  );
}
