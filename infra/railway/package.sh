#!/usr/bin/env bash
# Stage two explicitly scoped upload roots, including locally generated assets.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$(mktemp -d /tmp/cartmandu-railway.XXXXXXXX)
web="$out/web"
ml="$out/ml"
mkdir -p "$web"/{public,scripts,data/catalogue} "$ml/artifacts"
infra/railway/app.sh "$web/public"
npm --prefix apps/web run build
cp -R apps/web/dist/. "$web/public/"
cp apps/web/nginx/security-headers.conf "$web/"
cp scripts/import_catalogue.py "$web/scripts/"
# All of them: a list of names here once missed a new file, and the migration needs every one.
cp data/catalogue/*.json "$web/data/catalogue/"
# Photos that no product uses stay at home: the upload is large enough without them.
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
# Every photo the catalogue names must be in the package: a missing one is a hole in the shop.
missing=$(grep -oh '"/catalogue/[^"]*\.webp' data/catalogue/{products_abo,images}.json | tr -d '"' | sort -u |
  while read -r photo; do test -s "$web/public$photo" || echo "$photo"; done)
if [[ -n $missing ]]; then
  echo "$(wc -l <<<"$missing") catalogue photos are missing. Run make abo-catalogue and make commons-photos first." >&2
  exit 1
fi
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
