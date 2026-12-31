# Shared settings for the run-local scripts. Sourced, not run.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
STATE="${TABIT_LOCAL_STATE:-${TMPDIR:-/tmp}/tabit-local}"   # logs and pids
DB_HOME="${TABIT_DEV_DB:-$HOME/.tabit-dev}"   # the dev database, shared by every branch
PG_PORT="${TABIT_PG_PORT:-55432}"
API_PORT=3001   # the PWA's dev proxy targets this
PWA_PORT=3003
ADMIN_PORT=3004
ADMIN_EMAIL=admin@example.test   # allowed into the admin console
SHARED_DB=tabit

# Migrations on this branch that aren't on main, committed or not.
new_migrations() {
  local base
  base="$(git -C "$ROOT" merge-base HEAD origin/main 2>/dev/null)" || return 0
  { git -C "$ROOT" diff --name-only "$base" -- packages/db/drizzle
    git -C "$ROOT" ls-files --others --exclude-standard -- packages/db/drizzle
  } | grep '\.sql$' || true
}

# A branch with its own migrations works on a copy: applied to the shared
# database, they would break every other branch.
DB_NAME="$SHARED_DB"
if [ -n "$(new_migrations)" ]; then
  branch="$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)"
  # Without a branch, only the checkout itself tells copies apart.
  if [ "$branch" = HEAD ]; then branch="detached $ROOT"; fi
  # The hash keeps apart names that are the same once shortened (the limit is 63).
  DB_NAME="tabit_branch_$(printf %s "$branch" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9' _ | cut -c1-36)_$(printf %s "$branch" | git hash-object --stdin | cut -c1-8)"
fi
DATABASE_URL="postgresql://tabit@localhost:$PG_PORT/$DB_NAME"

SEED_JOURNAL="$DB_HOME/seed-$DB_NAME.json"   # how far seed.mjs got with a tab

psql_tabit() { psql -h localhost -p "$PG_PORT" -U tabit "$DB_NAME" "$@"; }
db_exists() {
  psql -h localhost -p "$PG_PORT" -U tabit -d postgres -Atc \
    "select 1 from pg_database where datname='$1'" | grep -q 1
}
