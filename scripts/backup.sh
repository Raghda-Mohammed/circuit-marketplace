#!/usr/bin/env bash
set -Eeuo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
[[ "$RETENTION_DAYS" =~ ^[1-9][0-9]*$ ]] || { echo "RETENTION_DAYS must be a positive integer" >&2; exit 2; }
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
stamp="$(date -u +%Y%m%d-%H%M%S)"
file="$BACKUP_DIR/circuit-$stamp.dump"
umask 077
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file="$file"
test -s "$file"
chmod 600 "$file"
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'circuit-*.dump' -mtime "+$RETENTION_DAYS" -delete
printf 'Backup created: %s (%s bytes)\n' "$file" "$(wc -c < "$file" | tr -d ' ')"
