#!/usr/bin/env bash
# Restore of an app-database dump made by backup.sh.
#
#   ./restore.sh backups/ssd_<ts>.dump              → TEST (default): restores into a scratch database
#                                                      ssd_restore_test, compares row counts with the live
#                                                      database, then drops the scratch database.
#   ./restore.sh backups/ssd_<ts>.dump --keep       → same, but keeps ssd_restore_test for inspection
#   ./restore.sh backups/ssd_<ts>.dump --production → replaces the live database: stops app + n8n,
#                                                      pg_restore --clean, starts them again. Asks first.
#
# n8n's own database (needs the same N8N_ENCRYPTION_KEY in the stack env):
#   docker stop n8n && docker exec -i postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d n8n --clean --if-exists' \
#     < backups/n8n_<ts>.dump && docker start n8n
set -euo pipefail

DOCKER=${DOCKER:-docker}
PG_CONTAINER=${PG_CONTAINER:-postgres}
DUMP=${1:?usage: restore.sh <file.dump> [--keep|--production]}
MODE=${2:-test}
TABLES="orders tickets support_staff security_log error_log kb_documents \"user\" account"

[ -f "$DUMP" ] || { echo "restore: $DUMP not found" >&2; exit 1; }
[ "$(head -c 5 "$DUMP")" = "PGDMP" ] || { echo "restore: $DUMP is not a pg_dump custom-format file" >&2; exit 1; }

psql_in() { # $1 = database ("" = POSTGRES_DB), rest = psql args
  local db=$1; shift
  # shellcheck disable=SC2016 # expanded inside the container
  "$DOCKER" exec -i -e DB="$db" "$PG_CONTAINER" sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "${DB:-$POSTGRES_DB}" "$@"' psql "$@"
}

counts() { # $1 = database
  local sql="" t
  for t in $TABLES; do sql+="select '${t//\"/}' as t, count(*) from $t union all "; done
  psql_in "$1" -At -F ' ' -c "${sql% union all } order by 1"
}

restore_into() { # $1 = database, $2.. = extra pg_restore args
  local db=$1; shift
  # shellcheck disable=SC2016
  "$DOCKER" exec -i -e DB="$db" "$PG_CONTAINER" sh -c 'pg_restore -U "$POSTGRES_USER" -d "$DB" --exit-on-error "$@"' pg_restore "$@" < "$DUMP"
}

if [ "$MODE" = "--production" ]; then
  read -r -p "This REPLACES the live database with $DUMP. Type RESTORE to continue: " answer
  [ "$answer" = "RESTORE" ] || { echo "restore: cancelled"; exit 1; }
  live_db=$("$DOCKER" exec "$PG_CONTAINER" sh -c 'echo "$POSTGRES_DB"')
  # Stop the database clients that exist (n8n may not be deployed yet); start them again on exit.
  stopped=()
  for c in app n8n; do
    if "$DOCKER" stop "$c" >/dev/null 2>&1; then stopped+=("$c"); fi
  done
  trap 'for c in "${stopped[@]}"; do "$DOCKER" start "$c" >/dev/null; done' EXIT
  restore_into "$live_db" --clean --if-exists
  echo "restore: live database restored from $DUMP"
  counts ""
  exit 0
fi

SCRATCH=ssd_restore_test
psql_in "" -q -c "drop database if exists $SCRATCH" -c "create database $SCRATCH"
restore_into "$SCRATCH"

live=$(counts "")
restored=$(counts "$SCRATCH")
echo "table           live   restored"
join <(echo "$live") <(echo "$restored") | awk '{ printf "%-14s %6s %10s\n", $1, $2, $3 }'

if [ "$MODE" != "--keep" ]; then psql_in "" -q -c "drop database $SCRATCH"; fi
echo "restore: test restore OK (rows that differ = changes made after the backup)"
