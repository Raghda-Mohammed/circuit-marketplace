# Installation (single managed deployment)

Circuit Marketplace is configured for one client-operated installation. It is not a shared multi-tenant SaaS. The client owns the application deployment, PostgreSQL database, domain, credentials and backups.

## Requirements

- Node.js 22.13.x–22.x (the `engines` field intentionally excludes Node 23).
- PostgreSQL 14 or newer with permission to create tables, indexes and triggers in the application database.
- HTTPS in production.
- A persistent writable application environment for Next.js build output; uploaded media is stored in PostgreSQL.

## Fresh installation

1. Create a dedicated empty PostgreSQL database and a least-privilege application role.
2. Copy `.env.example` to `.env` locally, or configure the same variables in the hosting secret manager.
3. Set `DATABASE_URL`, a random `APP_SECRET_KEY` of at least 32 characters, and a random `SETUP_TOKEN` (at least 24 characters). Generate secrets with `openssl rand -hex 32`.
4. Set `PUBLIC_ORIGIN` to the exact canonical `https://` origin. Configure `TRUST_PROXY_IP_HEADER` only if the reverse proxy overwrites that header on every request.
5. Install and build:
   ```bash
   npm ci
   npm run typecheck
   npm run lint
   npm run build
   ```
6. Apply migrations:
   ```bash
   npx drizzle-kit migrate
   ```
7. Start the app with `npm start`, open `/ar/setup` or `/en/setup`, and complete the owner setup. Enroll administrator MFA and store recovery codes offline.
8. Remove `SETUP_TOKEN` from the runtime environment and restart the app.
9. Configure the site name, logo, currency, contact details, legal text, bank-transfer instructions and support channel before public launch.

## Important

- Never run setup against a database containing real or previous installation data.
- Never commit `.env`, secrets, database dumps or recovery codes.
- Do not enable `ALLOW_INSECURE_LOCAL_HTTP` on a public deployment.
- The owner account must enroll MFA before administrator access.
- A database migration is not a backup. Back up before every production migration.
