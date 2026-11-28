#!/usr/bin/env bash
# Backup of the app database and n8n's database (custom format, compressed).
# Runs on the server as `deploy`; credentials stay inside the postgres container (its own env).
#
#   ./backup.sh                      → /opt/stack/backups/ssd_<ts>.dump and n8n_<ts>.dump
#   BACKUP_DIR=/tmp/b ./backup.sh    → another folder
#   cron (daily 03:15):  15 3 * * * /opt/stack/backup.sh >> /opt/stack/backups/backup.log 2>&1
#
# Keep N8N_ENCRYPTION_KEY offline as well: the n8n dump is useless without it.
# Copy the dumps off the droplet (scp / DO Spaces) — a backup on the same disk is not a backup.
set -euo pipefail
umask 077

DOCKER=${DOCKER:-docker}
PG_CONTAINER=${PG_CONTAINER:-postgres}
BACKUP_DIR=${BACKUP_DIR:-/opt/stack/backups}
RETENTION_DAYS=${RETENTION_DAYS:-14}
ts=$(date +%Y-%m-%d_%H%M%S)

mkdir -p "$BACKUP_DIR"

dump() { # $1 = database (empty = POSTGRES_DB of the container), $2 = output file
  # shellcheck disable=SC2016 # expanded inside the container
  "$DOCKER" exec -e DB="$1" "$PG_CONTAINER" sh -c 'pg_dump -U "$POSTGRES_USER" -Fc --no-password "${DB:-$POSTGRES_DB}"' > "$2.partial"
  # A valid custom-format dump starts with "PGDMP"; anything else means the dump failed.
  if [ "$(head -c 5 "$2.partial")" != "PGDMP" ]; then
    rm -f "$2.partial"
    echo "backup: dump of ${1:-app db} is invalid" >&2
    exit 1
  fi
  mv "$2.partial" "$2"
  echo "backup: $2 ($(du -h "$2" | cut -f1))"
}

dump "" "$BACKUP_DIR/ssd_$ts.dump"
dump "n8n" "$BACKUP_DIR/n8n_$ts.dump"

find "$BACKUP_DIR" -maxdepth 1 -name '*.dump' -type f -mtime +"$RETENTION_DAYS" -print -delete
