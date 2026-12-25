#!/usr/bin/env bash
# Fills the dev database with a year of data for alex@example.test and friends.
# Needs the API running (start.sh). Running it again only adds what is missing.
set -euo pipefail
source "$(dirname "$0")/env.sh"
DATABASE_URL="$DATABASE_URL" JOURNAL="$SEED_JOURNAL" API="http://localhost:$API_PORT" ORIGIN="http://localhost:$PWA_PORT" \
  node "$(dirname "$0")/seed.mjs"
