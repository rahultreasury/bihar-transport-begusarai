#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ -f .env ]]; then
  eval "$(grep '^DIRECT_DATABASE_URL=' .env | tail -1)" 2>/dev/null || true
  eval "$(grep '^DATABASE_URL=' .env | tail -1)" 2>/dev/null || true
fi

: "${DIRECT_DATABASE_URL:?DIRECT_DATABASE_URL is required}"

echo "Verifying database identity..."
psql "$DIRECT_DATABASE_URL" -v ON_ERROR_STOP=1 -At -c "SELECT current_database(), current_user, version();" 

DB_NAME=$(psql "$DIRECT_DATABASE_URL" -At -c "SELECT current_database();")
DB_USER=$(psql "$DIRECT_DATABASE_URL" -At -c "SELECT current_user;")
PG_VERSION=$(psql "$DIRECT_DATABASE_URL" -At -c "SELECT version();")

if [[ "$DB_NAME" != "neondb" ]]; then
  echo "ERROR: database is '$DB_NAME', expected 'neondb'. Aborting."
  exit 1
fi
if [[ "$DB_USER" != "neondb_owner" ]]; then
  echo "ERROR: user is '$DB_USER', expected 'neondb_owner'. Aborting."
  exit 1
fi
if [[ "$PG_VERSION" != *"18.6"* ]]; then
  echo "ERROR: PostgreSQL version is not 18.6. Aborting."
  exit 1
fi

echo "Identity verified: $DB_NAME / $DB_USER / $PG_VERSION"

if [[ "${CONFIRM_REPAIR:-}" != "YES" ]]; then
  echo "Dry run only. Review scripts/neon-repair-staging.sql."
  echo "To execute, run: CONFIRM_REPAIR=YES bash scripts/repair-neon-staging.sh"
  exit 0
fi

echo "Applying repair SQL..."
psql "$DIRECT_DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/neon-repair-staging.sql

echo "Repair SQL applied. Run verification:"
echo "  psql \"\$DIRECT_DATABASE_URL\" -f scripts/neon-verify-staging.sql"
