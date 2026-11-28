# Deployment and updates

This is a single-installation application for one client. It uses a Next.js App Router application and one PostgreSQL database. It does not require a central vendor service or shared tenant database.

## Production environment

Required:
- `DATABASE_URL`
- `APP_SECRET_KEY` (unique random secret, 32+ characters)
- `PUBLIC_ORIGIN` (canonical HTTPS origin)

Set `SETUP_TOKEN` only for the initial owner setup, then remove it and restart.

Recommended:
- `TRUST_PROXY_IP_HEADER`: only a header overwritten by the trusted reverse proxy (for example `x-real-ip` when the proxy guarantees it).
- `DB_POOL_MAX`: tune for hosting connection limits.
- `HSTS_INCLUDE_SUBDOMAINS=1` only when every subdomain is HTTPS.
- `NEXT_TELEMETRY_DISABLED=1`.

The proxy must terminate TLS, redirect HTTP to HTTPS, and overwrite forwarded client-IP headers. Do not trust a client-controlled forwarding header. Set `PUBLIC_ORIGIN` correctly; the application does not infer HTTPS security from an untrusted `x-forwarded-proto`.

## Release update procedure

1. Schedule a maintenance window.
2. Create and verify a PostgreSQL backup using `scripts/backup.sh`.
3. Deploy the reviewed source revision.
4. Run `npm ci`, `npm run typecheck`, `npm run lint`, and `npm run build`.
5. Apply migrations with `npx drizzle-kit migrate`.
6. Restart the application.
7. Check `/api/health`, sign-in, public catalog, product detail, seller dashboard, owner dashboard and media delivery.
8. Keep the previous application release available for rollback. If a migration is not backward-compatible, restore the pre-update database backup before rolling back code.

## Operational ownership

The client/operator is responsible for domain renewal, hosting, database availability, email/SMS provider accounts, payment reconciliation, backups, access reviews and legal compliance.
