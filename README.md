# Circuit Marketplace

A single-client, Arabic/English electronics marketplace with independent seller storefronts. Buyers browse listings with condition and shipping information, then use Buy Now to contact sellers directly by WhatsApp (with a prefilled product summary) or public phone number. Buyers can report suspicious listings for administrator review. **There is no cart, order capture, checkout, or payment gateway.** Seller subscriptions and promotional placements use offline transfers recorded and reviewed by the marketplace owner.

## Install a clean instance

Requirements: Node.js 22.13.x–22.x, npm, and PostgreSQL 14+. Use one dedicated PostgreSQL database and credentials for this client's production installation. See the [installation guide](docs/installation.md) and [deployment runbook](docs/deployment.md) before putting it on a public domain.

1. Run `npm ci` in the supplied source directory.
2. Copy `.env.example` to `.env` and supply the installation's `DATABASE_URL`. Generate a setup token and an application secret with `openssl rand -hex 32` and store them as `SETUP_TOKEN` and `APP_SECRET_KEY` in the server environment (unique to this installation). Set `TRUST_PROXY_IP_HEADER` to the client-IP header your proxy overwrites. Optionally configure an OTP provider (see [security integrations](docs/security-integrations.md)). Do not commit `.env`.
3. Run `npx drizzle-kit migrate`. The `drizzle/` directory contains the versioned SQL and migration journal. Use `migrate`, not `push`, on released installations.
4. Run `npm run typecheck`, `npm run lint`, `npm run build` then `npm run start` (or `npm run dev` for local development). Visit `/en/setup` or `/ar/setup`. Enter the one-time token and create the owner account, then enroll an authenticator app: **administrator MFA is mandatory** and the admin dashboard stays locked until it is enrolled. The wizard installs categories and Free, Starter, Business and Professional plan defaults priced in the chosen currency (minor units are derived from the ISO 4217 exponent, so KWD/BHD/OMR/JOD/IQD/LYD/TND store 1000 per unit). Until installation completes, only the public catalog and the setup page are served: sign-in, registration and dashboards are disabled. **Setup refuses to run on a database that already contains accounts, storefronts, listings, payments, media or logs**; use a fresh database or remove demo records first. Once installed, the database trigger `settings_protect_installation` prevents `installed_at` from ever being cleared. No built-in privileged accounts or default passwords exist. For production on plain localhost, set `ALLOW_INSECURE_LOCAL_HTTP=1` only when intentionally testing without HTTPS on the same machine.
5. Remove `SETUP_TOKEN` from hosting secrets and restart after setup. Configure DNS, HTTPS, canonical domain, logo and colors, language, currency, local legal copy, support and bank-transfer instructions. Do so before opening public traffic or accepting funds.

## Architecture

- Next.js App Router with server-rendered catalog, locale-prefixed URLs, document-level `dir`, locally bundled fonts and metadata. Public catalog queries are paginated and indexed. The active publishing limit and promotion expiry are enforced in the catalog itself; they do not depend on scheduled jobs.
- PostgreSQL and Drizzle with foreign keys, partial unique indexes for outstanding payments, and transactions around plan activation, installation, and seller publishing. This is one client-operated installation, not a multi-tenant SaaS and not a product intended for repeated resale to multiple clients. Within this installation, seller writes are scoped to the authenticated storefront.
- Scrypt password authentication, mandatory TOTP MFA with single-use recovery codes for administrators, optional phone OTP (signed webhook or Twilio Verify) for phone verification and password reset, administrator-issued one-time reset links, opaque hashed `__Host-` sessions with role-based idle/absolute expiry and self-service revocation, lockout-resistant sign-in throttling, per-account budgets on every mutation, storefront approval/verification/daily caps, upload byte limits and per-store storage quotas, and an IP-attributed audit log. Demo accounts are disabled and cannot be activated from the dashboard.
- JPEG/PNG/WebP uploads are bounded, decoded and converted to WebP without retaining metadata. Image bytes live in this installation's database to simplify backup and portability. Draft media requires an authorized session. Analytics record deduplicated listing views and contact clicks, not purchases or offsite activity.

## Hand-off and operating guides

- [Deployment and updates](docs/deployment.md)
- [Super Admin and seller guide](docs/operators.md)
- [Backup, restore, retention, and local owner recovery](docs/backups.md)
- [Project handover and usage terms template](docs/commercial-license.md)
- [Security integrations: OTP, reset, MFA, sessions](docs/security-integrations.md)

Verification on disposable databases: `scripts/verify-release.sh all` runs the security unit tests, the browser suite in AED and JOD, the Phase 2 security suite (MFA, OTP via a local signed-webhook receiver, resets, throttling, quotas, sessions, audit), the installation guards (locked, occupied database, wrong token), separate scratch installation regression checks, and a dump/restore round-trip. Never point it at the production database.

The source package is the primary handover artifact for this one client. The managed build output, if generated for internal deployment, is an operator convenience and is not a separate commercial product. There is no central license server or shared customer database.
\n## Verification and backups\n\n- `npm run test:all` runs TypeScript, lint and Vitest unit/integration tests.\n- `npm run verify` runs the destructive end-to-end suite against disposable databases only; configure its prerequisites and never point it at production.\n- `bash scripts/backup.sh` creates a protected PostgreSQL dump; configure a scheduler and off-site encrypted retention as described in [backups](docs/backups.md).\n