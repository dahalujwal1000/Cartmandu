#!/usr/bin/env bash
# Stage two explicitly scoped upload roots, including locally generated assets.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$(mktemp -d /tmp/cartmandu-railway.XXXXXXXX)
web="$out/web"
ml="$out/ml"
mkdir -p "$web"/{scripts,data/catalogue} "$ml/artifacts"
npm --prefix apps/web run build
cp -R apps/web/dist "$web/public"
cp apps/web/nginx/security-headers.conf "$web/"
cp scripts/import_catalogue.py "$web/scripts/"
cp data/catalogue/{descriptions,images,products,products_abo,sellers}.json "$web/data/catalogue/"
# Photos that no product uses stay at home, so the upload is about 30 MB instead of 130.
python3 - "$web" <<'PY'
import json
import sys
from pathlib import Path

web = Path(sys.argv[1])
products = json.loads((web / "data/catalogue/products_abo.json").read_text(encoding="utf-8"))
used = {Path(image[size]).name for p in products for image in p["images"] for size in ("url", "thumb")}
for photo in (web / "public/catalogue/abo").glob("*.webp"):
    if photo.name not in used:
        photo.unlink()
PY
cp apps/api/alembic.ini "$web/"
cp infra/railway/{serve.py,start.py,railway.toml} "$web/"
cp infra/railway/ml.toml "$ml/railway.toml"
cp services/ml/artifacts/*.{json,joblib} "$ml/artifacts/"
for model in cod_risk forecast recommender review_fraud; do
  compgen -G "$ml/artifacts/$model-*.joblib" >/dev/null
done
test "$(find "$web/public/catalogue/abo" -name '*.webp' | wc -l)" -ge 1000
for service in api ml; do
  if [[ $service == api ]]; then
    dest=$web
    src=apps/api
    dirs=(app migrations)
  else
    dest=$ml
    src=services/ml
    dirs=(app)
  fi
  (cd "$src" && tar -cf - --exclude=__pycache__ --exclude='*.pyc' pyproject.toml uv.lock "${dirs[@]}") | tar -xf - -C "$dest"
  sed '/^CMD /d' "infra/docker/$service.Dockerfile" > "$dest/Dockerfile"
done
printf '%s\n' 'ENV APP_ENV=production COOKIE_SECURE=true RUN_JOBS=false LOG_FORMAT=json' 'CMD ["python","start.py"]' >> "$web/Dockerfile"
printf '%s\n' 'ENV APP_ENV=production OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1' 'CMD ["sh","-c","exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8001} --no-server-header"]' >> "$ml/Dockerfile"
if find "$out" \( -type l -o -name '.env*' -o -name '*.pem' -o -name '*.key' \) -print | grep .; then
  echo "Unexpected sensitive file or symlink in package" >&2
  exit 1
fi
du -sh "$web" "$ml"
echo "Local packages: $out"
