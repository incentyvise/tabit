# Shared settings for the run-local scripts. Sourced, not run.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
STATE="${TABIT_LOCAL_STATE:-${TMPDIR:-/tmp}/tabit-local}"
PG_PORT="${TABIT_PG_PORT:-55432}"
REDIS_PORT="${TABIT_REDIS_PORT:-6390}"
API_PORT=3001   # the PWA's dev proxy targets this
PWA_PORT=3003
DATABASE_URL="postgresql://tabit@localhost:$PG_PORT/tabit"
psql_tabit() { psql -h localhost -p "$PG_PORT" -U tabit tabit "$@"; }
