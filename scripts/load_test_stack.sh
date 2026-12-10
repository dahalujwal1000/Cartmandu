#!/usr/bin/env bash
# Load test (Phase 5): start an API on :8100 against the seeded throwaway commerce_e2e database
# that `make e2e` leaves behind, run scripts/load_test.py, then stop the API.
# Needs `make test-db` and one `make e2e` run first. Never touches the demo database.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB_URL="${E2E_DATABASE_URL:-postgresql+psycopg://app:app@localhost:5433/commerce_e2e}"
PORT="${LOAD_API_PORT:-8100}"
OUT="$ROOT/tests/e2e/.artifacts"
mkdir -p "$OUT"

cd "$ROOT/apps/api"
DATABASE_URL="$DB_URL" uv run alembic upgrade head >/dev/null 2>&1
JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')" \
MEDIA_ROOT="$OUT/media" APP_ENV=development DATABASE_URL="$DB_URL" ML_SERVICE_URL= \
  uv run uvicorn app.main:app --port "$PORT" --no-server-header --no-proxy-headers \
  --log-level warning >"$OUT/load-api.log" 2>&1 &
API_PID=$!
trap 'kill "$API_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 60); do
  curl -sf -o /dev/null "http://127.0.0.1:$PORT/api/v1/health" && break
  sleep 1
done

uv run python "$ROOT/scripts/load_test.py" --base-url "http://127.0.0.1:$PORT" "$@"
