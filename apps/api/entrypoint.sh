#!/bin/sh
set -e

# Started as root: make the retained-assets volume writable for `node` (an existing
# volume keeps its old owner), then re-run this script as `node`.
if [ "$(id -u)" = "0" ]; then
  if [ -n "${RETAINED_ASSETS_DIR:-}" ] && [ -d "$RETAINED_ASSETS_DIR" ]; then
    chown -R node:node "$RETAINED_ASSETS_DIR" || echo "entrypoint: could not chown $RETAINED_ASSETS_DIR" >&2
  fi
  exec su-exec node "$0" "$@"
fi

# Run through Doppler only when a service token is provided; otherwise use the
# plain container env (compose passes DATABASE_URL etc. directly).
with_env() {
  if [ -n "$DOPPLER_TOKEN" ]; then
    doppler run -- "$@"
  else
    "$@"
  fi
}

# Stops here, naming the variable, when a required setting is missing.
with_env node /app/apps/api/dist/check-env.js
export TAB_ENV_CHECKED=1

(cd /app/packages/db && with_env ./node_modules/.bin/drizzle-kit migrate)

cd /app/apps/api
if [ -n "$DOPPLER_TOKEN" ]; then
  exec doppler run -- node dist/index.js
fi
exec node dist/index.js
