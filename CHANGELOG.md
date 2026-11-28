# Release notes

## Unreleased — Phase 4 product contact and reporting

- Added Buy Now as a direct seller-contact action (WhatsApp with a prefilled product summary, or public phone fallback); it does not create orders or collect payment.
- Added product condition and shipping availability fields with server-side validation and bilingual labels.
- Added authenticated product reporting and Super Admin moderation workflow.
- Added a data-preserving migration for legacy free-text report reasons.

## 1.2.0 — Commercial hardening, phase 2 (security and abuse prevention)

- Mandatory TOTP MFA for administrators with single-use recovery codes; owner recovery resets MFA.
- Phone OTP through a provider interface (signed webhook or Twilio Verify); phone verification and self-service password reset; administrator-issued one-time reset links.
- Lockout-resistant sign-in throttling with known-device budgets; per-account budgets on every mutation; favorites throttled.
- Storefront abuse controls: approval, required phone verification, daily cap; `store_state.pending`.
- Upload byte validation, request ceiling, per-store storage quota and daily upload cap; browser pre-check; safe error page.
- Sessions: `__Host-` cookies, role-based idle/absolute expiry, device listing and revocation, rotation after MFA.
- Audit log: client address, seller financial and promotion actions, security events, onboarding changes.
- Migration `0002_security_abuse_controls`.

## 1.1.0 — Commercial hardening, phase 1

- Currency-correct defaults for every supported currency (three-decimal currencies included), explicit audited currency changes, expanded currency list.
- Nonce-based Content-Security-Policy, frame protection, COOP, and HSTS/upgrade-insecure-requests on HTTPS deployments.
- Real HTTP 404 for hidden, draft, over-limit or missing listings and storefronts; dashboards flag listings hidden by the plan limit.
- Installer refuses occupied databases; pre-install gating of accounts and dashboards; trigger protecting `installed_at`; demo import opt-in only.
- Paid placements: delivery validation on request and approval, configurable homepage banner inventory, cancellation instead of deletion, refund records.
- Migration `0001_paid_ads_and_install_guard` (new enum values `promo_state.cancelled`, `payment_state.refunded`, `settings.banner_slots`, protection trigger).

## 1.0.0 — Initial independent installation

- Bilingual public electronics directory with store pages, favorites, reports and direct seller contact.
- Role-scoped buyer, seller and Super Admin workspaces, one-time owner setup, and white-label defaults.
- Database-backed plans, operator-reviewed offline transfer requests, moderation, time-bound promotions, notifications and local analytics.
- Initial PostgreSQL migration, optional disposable demo catalog, recoverable database media, and edition hand-off documentation.

Deploy and migrate each installation separately. Review [update instructions](docs/deployment.md#releases-and-updates) before changing a live deployment.

## 1.3.1 — hardening update

- Added public catalog brand filtering and product-code search (including owner product management).
- Increased generated product reference entropy and removed the unsafe empty-string default; migration `0009_product_code_hardening` backfills existing records.
- Added protected PostgreSQL backup script and operating documentation for install, deployment, owner operations, backup/restore, security integrations and project handover.
- Fixed stale OTP source path in package verification and made source packaging validate required documentation.
- Excluded TypeScript incremental build metadata from release archives and included unit/integration tests and the verification harness in the source package.
- Updated project handover documentation for a single client-operated installation (not multi-client SaaS).
