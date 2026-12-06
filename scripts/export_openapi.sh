#!/usr/bin/env bash
# Export the API's OpenAPI schema and regenerate the frontend client types.
# The OpenAPI document is the contract between apps/api and apps/web (AGENTS.md section 6).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/docs/api/openapi.json"

cd "$ROOT/apps/api"
APP_ENV=test uv run python -c "
import json, sys
from app.main import create_app
json.dump(create_app().openapi(), sys.stdout, indent=2, ensure_ascii=False)
sys.stdout.write('\n')
" > "$OUT"
echo "Wrote $OUT"

cd "$ROOT/apps/web"
npm run --silent openapi
echo "Regenerated apps/web/src/api/schema.d.ts"
