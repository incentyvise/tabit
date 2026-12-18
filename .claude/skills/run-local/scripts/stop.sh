#!/usr/bin/env bash
# Stops everything start.sh started. Pass --wipe to delete the database too.
set -uo pipefail
source "$(dirname "$0")/env.sh"

for name in api pwa; do
  if [ -f "$STATE/$name.pid" ]; then
    pkill -P "$(cat "$STATE/$name.pid")" 2>/dev/null
    kill "$(cat "$STATE/$name.pid")" 2>/dev/null
    rm -f "$STATE/$name.pid"
  fi
done
# npx/tsx/vite spawn children; make sure the ports are free.
for port in "$API_PORT" "$PWA_PORT"; do
  lsof -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | xargs kill 2>/dev/null
done
redis-cli -p "$REDIS_PORT" shutdown nosave >/dev/null 2>&1
[ -d "$STATE/pg" ] && pg_ctl -D "$STATE/pg" -m fast stop >/dev/null 2>&1
[ "${1:-}" = "--wipe" ] && rm -rf "$STATE"
echo "Stopped."
