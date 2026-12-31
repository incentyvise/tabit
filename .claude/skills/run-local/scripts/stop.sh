#!/usr/bin/env bash
# Stops the API, PWA and admin. The dev database keeps running: other branches use it.
#   --db         stop the database too (nothing is deleted)
#   --drop-copy  delete this branch's own copy of the database, if it has one
set -uo pipefail
source "$(dirname "$0")/env.sh"

for name in api pwa admin; do
  if [ -f "$STATE/$name.pid" ]; then
    pkill -P "$(cat "$STATE/$name.pid")" 2>/dev/null
    kill "$(cat "$STATE/$name.pid")" 2>/dev/null
    rm -f "$STATE/$name.pid"
  fi
done
# npx/tsx/vite spawn children; make sure the ports are free.
for port in "$API_PORT" "$PWA_PORT" "$ADMIN_PORT"; do
  lsof -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | xargs kill 2>/dev/null
done
case "${1:-}" in
  --db) pg_ctl -D "$DB_HOME/pg" -m fast stop >/dev/null ;;
  --drop-copy)
    if [ "$DB_NAME" = "$SHARED_DB" ]; then
      echo "This branch uses the shared database, which is never deleted here."
    else
      # --force: the API or a database app may still be connected.
      if ! dropdb -h localhost -p "$PG_PORT" -U tabit --if-exists --force "$DB_NAME"; then
        echo "Stopped, but $DB_NAME could not be deleted." >&2
        exit 1
      fi
      rm -f "$SEED_JOURNAL"
    fi ;;
esac
echo "Stopped."
