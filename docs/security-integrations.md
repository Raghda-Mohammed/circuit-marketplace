# Security integrations and operational settings

## Secrets

- `APP_SECRET_KEY`: required to seal administrator TOTP secrets. Generate a unique 32+ character random value. Losing it can prevent existing MFA secrets from being decrypted.
- `SETUP_TOKEN`: temporary first-install secret. Remove it after setup.
- `DATABASE_URL`: store only in a secret manager or protected environment file.
- OTP provider credentials: configure only when phone verification/password reset by SMS is actually required.

## Reverse proxy and client IP

Set `TRUST_PROXY_IP_HEADER` only when the trusted reverse proxy removes any incoming value and writes its own. If this cannot be guaranteed, leave it empty; do not trust arbitrary `x-forwarded-for` or similar client-supplied values. Correct IP attribution is important for rate limiting and audit trails.

## OTP

With `OTP_PROVIDER=webhook`, configure an HTTPS `OTP_WEBHOOK_URL` and a long random `OTP_WEBHOOK_SECRET`; the receiving gateway must validate the request signature and protect the endpoint from replay/abuse.

With `OTP_PROVIDER=twilio-verify`, configure the Twilio account and Verify service credentials. Keep credentials in the hosting secret manager. Do not use a development webhook in production.

If no provider is configured, SMS-dependent features remain unavailable; the application must not pretend a code was sent.

## MFA and account recovery

Administrator MFA is mandatory. Store recovery codes offline. Owner recovery is a controlled operational procedure; follow `scripts/recover-owner.ts` instructions and record the authorization. Do not bypass MFA by editing secrets directly in the database.

## Security checklist

- HTTPS only; secure cookies enabled in production.
- Unique production secrets and restricted database credentials.
- Regular dependency updates and `npm audit`.
- Review owner/staff accounts and audit events.
- Rate-limit and upload quotas remain enabled.
- Backups are encrypted, off-site and restore-tested.
