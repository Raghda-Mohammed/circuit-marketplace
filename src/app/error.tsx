"use client";
import { useEffect } from "react";
/** Safe fallback for unexpected server or rendering errors: no stack traces, no internals, a retry and a way home. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Unhandled page error", error.digest ?? ""); }, [error]);
  const ar = typeof document !== "undefined" && document.documentElement.lang === "ar";
  return <main className="frame interior" id="main-content"><div className="empty-state">
    <h2>{ar ? "حدث خطأ غير متوقع" : "Something went wrong"}</h2>
    <p>{ar ? "لم يكتمل طلبك. لم تُحفظ أي تغييرات غير مكتملة. حاول مرة أخرى." : "Your request could not be completed and no partial change was saved. Please try again."}{error.digest ? ` (${error.digest})` : ""}</p>
    <div className="contact-actions"><button type="button" className="button button-dark" onClick={() => reset()}>{ar ? "حاول مجدداً" : "Try again"}</button><a className="button button-outline" href={ar ? "/ar" : "/en"}>{ar ? "الرئيسية" : "Home"}</a></div>
  </div></main>;
}
