"use client";
 
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowUpLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flag, Heart, ImageOff, LoaderCircle, Search, Share2 } from "lucide-react";
import { mutate, setFavorite } from "@/lib/actions";
import { reportReasonLabel, reportReasons } from "@/modules/reports/domain/report-labels";
import { rootPath, tr, type Locale } from "@/lib/market";
function activity(product: string, kind: "view" | "phone" | "whatsapp") {
  try {
    let visit = sessionStorage.getItem("market_visit");
    if (!visit) {
      visit = crypto.randomUUID();
      sessionStorage.setItem("market_visit", visit);
    }
    void fetch("/api/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product, kind, visit }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* Optional analytics, never blocks marketplace features */
  }
}
export function TrackView({ id }: { id: string }) {
  useEffect(() => {
    activity(id, "view");
  }, [id]);
  return null;
}
export function ContactLink({
  product,
  kind,
  href,
  children,
  className,
}: {
  product?: string;
  kind: "phone" | "whatsapp";
  href: string;
  children: ReactNode;
  className: string;
}) {
  return (
    <a
      className={className}
      href={href}
      target={kind === "whatsapp" ? "_blank" : undefined}
      rel={kind === "whatsapp" ? "noopener noreferrer" : undefined}
      onClick={() => {
        if (product) activity(product, kind);
      }}
    >
      {children}
    </a>
  );
}
