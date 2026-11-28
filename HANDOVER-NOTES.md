# Circuit Marketplace 1.3.1 — handover notes

## Scope

This revision is prepared for one client-operated production installation. It is not being positioned as a multi-client SaaS or repeated resale package. The marketplace may still contain multiple seller storefronts managed under the one client installation.

## Changes applied

- Added public catalog filtering by enabled brand, including preservation of the filter during sorting and filter-chip removal.
- Added product-code search in the public catalog and owner product list.
- Product references now use a 16-hex-character suffix derived from the listing UUID. New records receive their UUID and code before insert, avoiding the previous transient empty-string collision under the unique index.
- Added migration `0009_product_code_hardening.sql` to backfill legacy short/empty references and remove the unsafe empty-string database default.
- Added a tested pure helper for product-code generation.
- Added a PostgreSQL custom-format backup script with restrictive local file permissions and configurable retention.
- Added installation, deployment, operator, backup/restore, security-integration and project-handover documentation.
- Fixed the stale OTP path in release-package verification.
- Made source packaging fail clearly if required operator documentation is missing; excluded TypeScript incremental build metadata.
- Included the unit/integration tests and the disposable-database verification harness in the source release package.
- Updated package version metadata to 1.3.1 and clarified single-client deployment assumptions.

## Verification status

Static checks completed:
- JSON files parse.
- Package, lockfile and release-manifest versions agree.
- Shell syntax checks pass for backup and verification scripts.
- README local documentation links resolve.
- Required documentation files are present.

Not verified in this environment:
- `npm ci` did not complete before the environment timeout; therefore TypeScript, ESLint, Vitest, Next production build, database migrations against PostgreSQL, Playwright browser flows and release archive verification have **not** been run successfully here.
- No claim of a perfect security audit or a 10/10 release certification is made.

## Deliberate product boundary

The application remains a direct-contact marketplace. It does not provide buyer cart/checkout, escrow, carrier booking/tracking or automated refunds. Those capabilities should only be added if the client's agreed business model requires them.

Product specifications remain bilingual free-text fields. A category-driven structured attribute/filter system is a separate product enhancement requiring the client to approve the exact specification fields per category before data-model changes are introduced.

## Before production

1. Review and approve the legal handover terms with the client; complete all bracketed fields in `docs/commercial-license.md`.
2. Apply migrations on a staging copy first, including migration 0009.
3. Run `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test:all`, `npm run build`.
4. Configure the disposable PostgreSQL test environment and Playwright Chromium, then run `npm run verify` against scratch databases only.
5. Configure HTTPS, proxy IP trust, secrets, OTP provider if needed, daily off-site encrypted backups and a restore drill.
6. Complete manual mobile/desktop RTL/LTR acceptance testing before opening public traffic.
