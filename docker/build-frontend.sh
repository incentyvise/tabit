#!/bin/sh
# Builds one frontend app (pwa or admin) with Turborepo, through Doppler when the
# doppler_token build secret is present. Used by docker/Dockerfile.
set -eu

app="$1"

if [ -n "${DOPPLER_ENABLED:-}" ] && [ -z "${DOPPLER_TOKEN:-}" ]; then
  echo "DOPPLER_ENABLED is set but the doppler_token build secret is empty." >&2
  exit 1
fi

if [ -n "${DOPPLER_TOKEN:-}" ]; then
  exec doppler run -- pnpm exec turbo run build --filter="$app"
fi
exec pnpm exec turbo run build --filter="$app"
