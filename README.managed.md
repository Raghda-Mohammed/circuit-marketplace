# Circuit Marketplace — Managed Edition (operator artifact)

This bundle is the **Managed/Hosted Edition**: a deploy-ready, independent marketplace produced for
the buyer's domain and database. It is produced by the reseller/operator and is never delivered
to the buyer. The buyer receives the **https URL, owner account, white-label settings, backup
schedule, support channel and handover note** (including the installation identity from the admin
dashboard) — not this bundle, not the source code.

Do not install or run this bundle on a buyer's host directly. It is verified here and handed off by
the operator for one installation at a time; every buyer gets a separate bundle, a separate
PostgreSQL database and a separate `APP_SECRET_KEY`, `SETUP_TOKEN`, domain and secrets.

## What is inside

- Built Next.js production output (`.next/`), dependency manifest, migration journal and public assets.
- No application source code (`src/`), no demo data, no test credentials, no operator tooling, no
  reseller documentation, no secret files.

## Verification (before handover)

- `npm audit --omit=dev` reports 0 vulnerabilities.
- Fresh PostgreSQL database is created by the operator with a scoped credential.
- Migrations are applied from the included `drizzle/` journal.
- `npm ci --omit=dev`, then `npm start` with `DATABASE_URL`, `APP_SECRET_KEY`, `SETUP_TOKEN`,
  `PUBLIC_ORIGIN` set for the buyer's domain.
- Health is verified (`/api/health`), the owner wizard completes, MFA is enrolled, and the
  independent-install isolation and backup/restore tests from the release report pass against
  the fresh installation.

This is an internal deployment artifact for the one commissioned installation; do not treat it as a reusable multi-client distribution.
