#!/usr/bin/env bash
# The buy-flow end-to-end test (AGENTS.md 11) against a throwaway stack: its own database,
# freshly migrated and seeded, its own API and web server. Never touches the dev database.
#
#   make test-db && make e2e        # locally (uses the test PostgreSQL on port 5433)
#   CI sets E2E_DATABASE_URL to its service database.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ADMIN_URL="${E2E_ADMIN_DATABASE_URL:-postgresql://app:app@localhost:5433/postgres}"
DB_URL="${E2E_DATABASE_URL:-postgresql+psycopg://app:app@localhost:5433/commerce_e2e}"
API_PORT="${E2E_API_PORT:-8100}"
WEB_PORT="${E2E_WEB_PORT:-5174}"
OUT="$ROOT/tests/e2e/.artifacts"
mkdir -p "$OUT"
API_LOG="$OUT/api.log"
WEB_LOG="$OUT/web.log"

pids=()
cleanup() { for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT

wait_for() { # url, name, log
  for _ in $(seq 1 60); do
    curl -sf -o /dev/null "$1" && return 0
    sleep 1
  done
  echo "$2 did not start; last lines of its log:" >&2
  tail -20 "$3" >&2
  exit 1
}

cd "$ROOT/apps/api"
if [[ -z "${E2E_DATABASE_URL:-}" ]]; then
  echo "Creating a fresh e2e database"
  uv run python - "$ADMIN_URL" <<'PY'
import sys

import psycopg

with psycopg.connect(sys.argv[1], autocommit=True) as conn:
    conn.execute("DROP DATABASE IF EXISTS commerce_e2e WITH (FORCE)")
    conn.execute("CREATE DATABASE commerce_e2e")
PY
fi
echo "Migrating and seeding"
DATABASE_URL="$DB_URL" uv run alembic upgrade head >/dev/null 2>&1
DATABASE_URL="$DB_URL" uv run python ../../scripts/import_catalogue.py >/dev/null

echo "Starting the API on :$API_PORT (log: $API_LOG)"
# ML_SERVICE_URL empty: COD risk takes its documented fallback (medium, no deposit), so the
# flow never depends on whether a trained model is around. The scorer has its own tests.
# A fresh random JWT secret per run: the API refuses to start with a weak one (ADR 0021).
JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')" \
MEDIA_ROOT="$OUT/media" \
APP_ENV=development DATABASE_URL="$DB_URL" WEB_URL="http://localhost:$WEB_PORT" ML_SERVICE_URL= \
  WEB_BASE_URL="http://localhost:$WEB_PORT" CORS_ORIGINS="http://localhost:$WEB_PORT" \
  uv run uvicorn app.main:app --port "$API_PORT" --no-server-header --no-proxy-headers \
  >"$API_LOG" 2>&1 &
pids+=($!)
wait_for "http://localhost:$API_PORT/api/v1/health" API "$API_LOG"

echo "Starting the web app on :$WEB_PORT"
cd "$ROOT/apps/web"
VITE_API_PROXY_TARGET="http://localhost:$API_PORT" \
  npx vite --port "$WEB_PORT" --strictPort >"$WEB_LOG" 2>&1 &
pids+=($!)
wait_for "http://localhost:$WEB_PORT/api/v1/health" "web app" "$WEB_LOG"

cd "$ROOT/tests/e2e"
[[ -d node_modules ]] || npm ci --no-audit --no-fund
E2E_BASE_URL="http://localhost:$WEB_PORT" E2E_API_LOG="$API_LOG" npx playwright test "$@"
