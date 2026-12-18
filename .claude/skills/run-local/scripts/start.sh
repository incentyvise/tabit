#!/usr/bin/env bash
# Starts a throwaway Postgres + Redis, migrates, then the API (3001) and PWA (3003).
set -euo pipefail
source "$(dirname "$0")/env.sh"
mkdir -p "$STATE"

for port in "$API_PORT" "$PWA_PORT" "$PG_PORT" "$REDIS_PORT"; do
  if lsof -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "Port $port is already in use. Run stop.sh, or free it." >&2
    exit 1
  fi
done

if [ ! -d "$STATE/pg" ]; then
  initdb -D "$STATE/pg" -U tabit --auth=trust -E UTF8 >/dev/null
fi
# -k '': no unix socket (the default path is too long under $TMPDIR).
pg_ctl -D "$STATE/pg" -o "-p $PG_PORT -k ''" -l "$STATE/pg.log" -w start >/dev/null
psql -h localhost -p "$PG_PORT" -U tabit -d postgres -Atc "select 1 from pg_database where datname='tabit'" | grep -q 1 \
  || createdb -h localhost -p "$PG_PORT" -U tabit tabit

redis-server --port "$REDIS_PORT" --daemonize yes --dir "$STATE" \
  --pidfile "$STATE/redis.pid" --save "" >/dev/null

cat > "$STATE/api.env" <<ENV
NODE_ENV=development
PORT=$API_PORT
DATABASE_URL=$DATABASE_URL
REDIS_URL=redis://localhost:$REDIS_PORT
BETTER_AUTH_SECRET=local_dev_secret_at_least_32_characters
BETTER_AUTH_COOKIE_DOMAIN=
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:$PWA_PORT
CORS_ORIGIN=http://localhost:$PWA_PORT
NEXT_PUBLIC_PWA_URL=http://localhost:$PWA_PORT
NEXT_PUBLIC_WEB_URL=http://localhost:3000
TIMEZONE_IP_LOOKUP=0
OTEL_SDK_DISABLED=true
LOG_LEVEL=info
ENV
# Add OPENROUTER_API_KEY=... to $STATE/api.env by hand to try the AI flow.

(cd "$ROOT/packages/db" && set -a && . "$STATE/api.env" && set +a && npx drizzle-kit migrate >/dev/null)

(cd "$ROOT/apps/api" && set -a && . "$STATE/api.env" && set +a \
  && nohup npx tsx src/index.ts >"$STATE/api.log" 2>&1 & echo $! >"$STATE/api.pid")
# VITE_API_URL unset: the PWA proxies /rpc and /api/auth to the API.
(cd "$ROOT/apps/pwa" && nohup npx vite --port "$PWA_PORT" --strictPort >"$STATE/pwa.log" 2>&1 & echo $! >"$STATE/pwa.pid")

for i in $(seq 60); do
  if curl -sf -o /dev/null "http://localhost:$PWA_PORT/" \
    && lsof -iTCP:"$API_PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "Ready: http://localhost:$PWA_PORT  (logs in $STATE)"
    exit 0
  fi
  sleep 1
done
echo "Timed out waiting for the servers. See $STATE/api.log and $STATE/pwa.log" >&2
exit 1
