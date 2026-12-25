#!/usr/bin/env bash
# Starts the shared dev database if it isn't running, creates or copies what
# this branch needs, applies its migrations, and prints the DATABASE_URL.
set -euo pipefail
source "$(dirname "$0")/env.sh"

if ! pg_isready -q -h localhost -p "$PG_PORT"; then
  mkdir -p "$DB_HOME"
  if [ ! -d "$DB_HOME/pg" ]; then
    initdb -D "$DB_HOME/pg" -U tabit --auth=trust -E UTF8 >/dev/null
  fi
  # -k '': no unix socket, only localhost.
  pg_ctl -D "$DB_HOME/pg" -o "-p $PG_PORT -k ''" -l "$DB_HOME/pg.log" -w start >/dev/null
fi
running="$(psql -h localhost -p "$PG_PORT" -U tabit -d postgres -Atc 'show data_directory')"
if [ "$running" != "$DB_HOME/pg" ]; then
  echo "Port $PG_PORT is serving $running, not the dev database in $DB_HOME/pg." >&2
  exit 1
fi

db_exists "$SHARED_DB" || createdb -h localhost -p "$PG_PORT" -U tabit "$SHARED_DB"
if ! db_exists "$DB_NAME"; then
  echo "This branch has its own migrations: copying $SHARED_DB to $DB_NAME." >&2
  # It gets its real name once it's complete, so an interrupted copy is never used.
  copying="${DB_NAME}_tmp"
  if db_exists "$copying"; then dropdb -h localhost -p "$PG_PORT" -U tabit --force "$copying"; fi
  createdb -h localhost -p "$PG_PORT" -U tabit "$copying"
  # Not "createdb -T": that fails while anything is connected.
  if ! pg_dump -h localhost -p "$PG_PORT" -U tabit "$SHARED_DB" \
    | psql -h localhost -p "$PG_PORT" -U tabit "$copying" -q -v ON_ERROR_STOP=1 --single-transaction >/dev/null; then
    dropdb -h localhost -p "$PG_PORT" -U tabit "$copying"
    echo "Copying the database failed." >&2
    exit 1
  fi
  psql -h localhost -p "$PG_PORT" -U tabit -d postgres -qc "alter database \"$copying\" rename to \"$DB_NAME\""
fi

(cd "$ROOT/packages/db" && DATABASE_URL="$DATABASE_URL" npx drizzle-kit migrate >&2)
echo "$DATABASE_URL"
