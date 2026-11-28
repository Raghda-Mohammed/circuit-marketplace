import { NextRequest, NextResponse } from "next/server";

const dev = process.env.NODE_ENV !== "production";

function freshNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  let raw = "";
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw);
}

/**
 * Only enable HSTS when HTTPS is established by the canonical deployment setting
 * or by the URL scheme seen by Next.js. Do not trust a client-supplied
 * x-forwarded-proto header here: a proxy must explicitly configure PUBLIC_ORIGIN.
 */
function servedOverHttps(request: NextRequest) {
  const origin = process.env.PUBLIC_ORIGIN;
  if (origin) {
    try {
      if (new URL(origin).protocol === "https:") return true;
    } catch {
      // Invalid PUBLIC_ORIGIN must not enable transport-security assumptions.
    }
  }
  return request.nextUrl.protocol === "https:";
}

export function proxy(request: NextRequest) {
  const segment = request.nextUrl.pathname.split("/")[1];
  const nonce = freshNonce();
  const https = servedOverHttps(request);
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "manifest-src 'self'",
    "media-src 'none'",
    "worker-src 'self' blob:",
    ...(https && !dev ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-market-locale", segment === "en" || segment === "ar" ? segment : "auto");
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  if (https && !dev) {
    response.headers.set("Strict-Transport-Security", `max-age=31536000${process.env.HSTS_INCLUDE_SUBDOMAINS === "1" ? "; includeSubDomains" : ""}`);
  }
  return response;
}

export const config = { matcher: ["/((?!_next/|images/|.*\\..*).*)"] };
