#!/usr/bin/env bash
# Runs the migrations and the isolation test on a disposable Postgres database.
# Usage: TEST_DATABASE_URL=postgres://postgres@localhost:5432/konto_test scripts/test-db.sh
# The database is dropped and recreated: never point this at a Supabase project.
set -euo pipefail
: "${TEST_DATABASE_URL:?set TEST_DATABASE_URL to a disposable database}"
admin_url="${TEST_DATABASE_URL%/*}/postgres"
db="${TEST_DATABASE_URL##*/}"
psql "$admin_url" -qc "drop database if exists \"$db\"" -c "create database \"$db\""
run() { psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$1"; }
run supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do run "$f"; done
run supabase/tests/isolation_test.sql
