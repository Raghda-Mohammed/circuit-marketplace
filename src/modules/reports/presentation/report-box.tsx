"use client";
 
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flag, Heart, ImageOff, LoaderCircle, Search, Share2 } from "lucide-react";
import { mutate, setFavorite } from "@/lib/actions";
import { reportReasonLabel, reportReasons } from "@/modules/reports/domain/report-labels";
import { rootPath, tr, type Locale } from "@/lib/market";
import { ActionForm } from "@/components/ui/action-form";
export function ReportBox({
  locale,
  id,
  signedIn,
  returnTo,
}: {
  locale: Locale;
  id: string;
  signedIn: boolean;
  returnTo: string;
}) {
  return (
    <details className="report-box">
      <summary>
        <Flag size={15} />
        {tr(locale, "Report Product", "الإبلاغ عن المنتج")}
      </summary>
      {signedIn ? (
        <ActionForm intent="report" locale={locale}>
          <input type="hidden" name="id" value={id} />
          <label className="field">
            {tr(locale, "Reason (required)", "السبب (مطلوب)")}
            <select name="reason" required defaultValue="">
              <option value="" disabled>
                {tr(locale, "Select a reason…", "اختر السبب…")}
              </option>
              {reportReasons.map((k) => (
                <option value={k} key={k}>
                  {tr(locale, reportReasonLabel[k][0], reportReasonLabel[k][1])}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {tr(
              locale,
              "Additional details (optional)",
              "تفاصيل إضافية (اختياري)",
            )}
            <textarea name="details" maxLength={1000} rows={3} />
          </label>
          <button className="button button-dark button-small" type="submit">
            {tr(locale, "Send report", "إرسال البلاغ")}
          </button>
        </ActionForm>
      ) : (
        <p className="market-note">
          {tr(
            locale,
            "Sign in to report this listing.",
            "سجّل الدخول للإبلاغ عن هذا الإعلان.",
          )}{" "}
          <Link
            href={`${rootPath(locale, "/auth/sign-in")}?next=${encodeURIComponent(returnTo)}`}
          >
            {tr(locale, "Sign in", "تسجيل الدخول")}
          </Link>
        </p>
      )}
    </details>
  );
}
