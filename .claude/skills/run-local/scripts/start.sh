#!/usr/bin/env bash
# Starts the shared dev database, migrates, then the API (3001) and PWA (3003).
set -euo pipefail
source "$(dirname "$0")/env.sh"
mkdir -p "$STATE"

for port in "$API_PORT" "$PWA_PORT"; do
  if lsof -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "Port $port is already in use. Run stop.sh, or free it." >&2
    exit 1
  fi
done

"$(dirname "$0")/db.sh" >/dev/null

cat > "$STATE/api.env" <<ENV
NODE_ENV=development
PORT=$API_PORT
DATABASE_URL=$DATABASE_URL
BETTER_AUTH_SECRET=local_dev_secret_at_least_32_characters
BETTER_AUTH_COOKIE_DOMAIN=
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:$PWA_PORT
CORS_ORIGIN=http://localhost:$PWA_PORT
PWA_URL=http://localhost:$PWA_PORT
# The browser reaches the API through the PWA dev proxy, so that is its public origin.
PUBLIC_URL=http://localhost:$PWA_PORT
WEB_URL=http://localhost:3000
TIMEZONE_IP_LOOKUP=0
OTEL_SDK_DISABLED=true
LOG_LEVEL=info
BACKGROUND_JOBS=queues
ENV
# Add OPENROUTER_API_KEY=... to $STATE/api.env by hand to try the AI flow.

# Output is redirected here too, or a pipe on this script would never close.
(cd "$ROOT/apps/api" && set -a && . "$STATE/api.env" && set +a \
  && nohup npx tsx src/index.ts >"$STATE/api.log" 2>&1 & echo $! >"$STATE/api.pid") >/dev/null 2>&1
# The PWA dev server proxies /api, /.well-known, /mcp, /rpc and /export to the API.
(cd "$ROOT/apps/pwa" && nohup npx vite --port "$PWA_PORT" --strictPort >"$STATE/pwa.log" 2>&1 & echo $! >"$STATE/pwa.pid") >/dev/null 2>&1

for i in $(seq 60); do
  if curl -sf -o /dev/null "http://localhost:$PWA_PORT/" \
    && lsof -iTCP:"$API_PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "Ready: http://localhost:$PWA_PORT  (database $DB_NAME, logs in $STATE)"
    exit 0
  fi
  sleep 1
done
echo "Timed out waiting for the servers. See $STATE/api.log and $STATE/pwa.log" >&2
exit 1
