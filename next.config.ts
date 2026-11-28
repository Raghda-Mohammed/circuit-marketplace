import type { NextConfig } from "next";

// Request-specific headers (nonce-based Content-Security-Policy and HSTS) are issued by src/proxy.ts so they can
// depend on the request. The static defaults below apply to every response, including framework assets.
import path from "node:path";
const config: NextConfig = {
  poweredByHeader: false,
  // Never emit source maps: public and bundled output must not contain full original source.
  productionBrowserSourceMaps: false,
  // Turbopack still emits server-side maps by default; disable them too and fail packaging on leftovers.
  experimental: {
    serverActions: { bodySizeLimit: "20mb" },
    serverSourceMaps: false,
  },
  enablePrerenderSourceMaps: false,
  turbopack: { root: path.resolve(__dirname) },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};
export default config;
