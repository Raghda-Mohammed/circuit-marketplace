# Backup, restore and retention

## Automated backup

The repository includes `scripts/backup.sh`. It creates a PostgreSQL custom-format dump, restricts the file to the current OS user, and removes local dumps older than the configured retention period.

```bash
DATABASE_URL='postgresql://...' BACKUP_DIR='/secure/backups/circuit' RETENTION_DAYS=14 bash scripts/backup.sh
```

Do not place backups inside the public web root or the application repository. The script does not encrypt the dump or upload it off-site. Store backups on encrypted storage and replicate them to a separate account/location using the hosting provider's secure backup service.

Example daily cron entry (adjust paths and environment loading for the host):

```cron
15 2 * * * cd /opt/circuit-marketplace && set -a && . /etc/circuit-marketplace/backup.env && set +a && /bin/bash scripts/backup.sh >> /var/log/circuit-backup.log 2>&1
```

Use a secret file readable only by the backup operator. Never put the database password directly in a world-readable crontab.

## Restore drill

1. Stop application writes or place the site in maintenance mode.
2. Create a new empty restore database.
3. Restore a chosen dump:
   ```bash
   createdb circuit_restore
   pg_restore --exit-on-error --no-owner --no-acl --dbname='postgresql://...' /secure/backups/circuit/circuit-YYYYMMDD-HHMMSS.dump
   ```
4. Point a staging deployment to the restored database and verify owner setup remains completed, MFA works, media loads, products and payments are present, and sessions are revoked as required by your incident policy.
5. Do not overwrite production until the restore has been validated and approved.

Perform a restore drill at least quarterly and before major upgrades. Keep a documented recovery point objective and recovery time objective with the hosting provider.

## Retention

Choose retention based on legal requirements and business needs. A practical starting point is 14 daily backups plus monthly snapshots for 6–12 months, subject to available storage and applicable privacy rules. Backups contain personal and business data and must be access-controlled.
