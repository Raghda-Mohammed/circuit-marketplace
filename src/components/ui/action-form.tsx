"use client";
 
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flag, Heart, ImageOff, LoaderCircle, Search, Share2 } from "lucide-react";
import { mutate, setFavorite } from "@/lib/actions";
import { reportReasonLabel, reportReasons } from "@/modules/reports/domain/report-labels";
import { rootPath, tr, type Locale } from "@/lib/market";
export function ActionForm({
  locale,
  intent,
  children,
  className = "",
  confirm,
  id,
}: {
  locale: Locale;
  intent: string;
  children: ReactNode;
  className?: string;
  confirm?: string;
  id?: string;
}) {
  const [state, dispatch, pending] = useActionState(mutate, null);
  function submit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    if (confirm && !window.confirm(confirm)) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    // Mirror of the server limits so oversized uploads fail fast with a clear message instead of hitting the request-size limit.
    let total = 0;
    for (const input of Array.from(
      event.currentTarget.querySelectorAll<HTMLInputElement>(
        "input[type=file]",
      ),
    )) {
      for (const file of Array.from(input.files ?? [])) {
        total += file.size;
        if (file.size > 4 * 1024 * 1024) {
          setLocalError(
            tr(
              locale,
              `“${file.name}” is larger than 4 MB. Choose a smaller photo.`,
              `حجم «${file.name}» أكبر من ٤ ميغابايت. اختر صورة أصغر.`,
            ),
          );
          return;
        }
      }
    }
    if (total > 16 * 1024 * 1024) {
      setLocalError(
        tr(
          locale,
          "These photos are larger than 16 MB together. Upload fewer at a time.",
          "حجم هذه الصور مجتمعة أكبر من ١٦ ميغابايت. ارفع عدداً أقل في كل مرة.",
        ),
      );
      return;
    }
    setLocalError("");
    const data = new FormData(
      event.currentTarget,
      (event.nativeEvent as SubmitEvent).submitter,
    );
    start(() => dispatch(data));
  }
  const [, start] = useTransition();
  const [localError, setLocalError] = useState("");
  return (
    <form
      id={id}
      className={`action-form ${className}`}
      action={dispatch}
      onSubmit={submit}
      aria-busy={pending}
    >
      <input type="hidden" name="_locale" value={locale} />
      <input type="hidden" name="_intent" value={intent} />
      <fieldset disabled={pending} className="form-fieldset">
        {children}
      </fieldset>
      {pending && (
        <span className="form-progress" role="status">
          <LoaderCircle size={15} />
          {tr(locale, "Working…", "جارٍ التنفيذ…")}
        </span>
      )}
      {localError && !pending && (
        <p role="alert" className="form-message error">
          {localError}
        </p>
      )}
      {state && !pending && !localError && (
        <p
          role={state.ok ? "status" : "alert"}
          className={`form-message ${state.ok ? "ok" : "error"}`}
        >
          {state.ok && <Check size={15} />} {state.message}
        </p>
      )}
    </form>
  );
}
