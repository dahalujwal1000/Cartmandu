#!/usr/bin/env bash
# Local only. A fresh disposable pod shares loopback. No host ports or demo DB.
set -euo pipefail
pod=$(podman pod create --infra=false --share="")
trap 'podman pod rm -f "$pod" >/dev/null' EXIT
db=$(podman run -d --pod "$pod" --network none --pull=never --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_HOST_AUTH_METHOD=trust docker.io/library/postgres:16-alpine)
for i in {1..30}; do
  if podman exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
export JWT_SECRET=$(openssl rand -hex 40)
export SEED_DEMO_PASSWORD=$(openssl rand -hex 20)
opts=(--pod "$pod" --network "container:$db" --pull=never --memory 512m)
web=("${opts[@]}" -e PORT=8091 -e JWT_SECRET -e PUBLIC_ORIGIN=https://preview.invalid
  -e DATABASE_URL=postgresql://postgres@127.0.0.1/postgres -e ML_SERVICE_URL=http://127.0.0.1:8001)
image=localhost/cartmandu-railway-web:preview
ml=$(podman run -d "${opts[@]}" localhost/cartmandu-railway-ml:preview)
podman run --rm "${web[@]}" "$image" python start.py migrate
podman run --rm "${web[@]}" -e SEED_DEMO_PASSWORD "$image" python start.py seed
# The next deploy: an old description is brought up to date, and only that one.
podman exec "$db" psql -qU postgres -c "update products set description = 'old' where external_ref = 'P0001'"
podman run --rm "${web[@]}" "$image" python start.py migrate | tee /dev/stderr | grep -x "Products brought up to date: 1" >/dev/null
api=$(podman run -d "${web[@]}" "$image")
podman exec -i "$api" python - <<'PY'
import json, re, time
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
base = "http://127.0.0.1:8091"
for attempt in range(40):
    try:
        with urlopen(base + "/api/v1/health/ready", timeout=3) as r:
            assert json.load(r)["database"] == "ok"
        break
    except URLError:
        time.sleep(1)
else:
    raise SystemExit("API readiness failed")
for path in ["/", "/products/demo", "/robots.txt", "/sitemap.xml", "/sw.js"]:
    with urlopen(base + path, timeout=10) as r:
        print(path, r.status)
        if path == "/":
            assert r.headers.get("Content-Security-Policy")
            shop = r.read()
            assert b"<!doctype html" in shop.lower()
with urlopen(base + "/.well-known/assetlinks.json", timeout=10) as r:
    assert r.headers["Content-Type"] == "application/json"
    print("Android app", json.load(r)[0]["target"]["package_name"])
newest = json.load(urlopen(base + "/api/v1/site/policies"))["app_newest_version"]
with urlopen(f"{base}/downloads/cartmandu-{newest}.apk", timeout=10) as r:
    assert r.headers["Content-Type"] == "application/vnd.android.package-archive"
    assert r.read(2) == b"PK"
    print("Its version", newest, "to download,", int(r.headers["Content-Length"]) // 1000, "KB")
script = re.search(rb"/assets/index-[^\"]+\.js", shop).group().decode()
with urlopen(Request(base + script, headers={"Accept-Encoding": "br"}), timeout=10) as r:
    assert r.headers["Content-Encoding"] == "br"
    print(script, len(r.read()) // 1000, "KB packed")
for path in ["/api/docs", "/api/missing", "/assets/missing.js"]:
    try:
        urlopen(base + path)
    except HTTPError as e:
        assert e.code == 404
    else:
        raise AssertionError(path)
assert json.load(urlopen(base + "/api/v1/products"))["items"]
assert len(json.load(urlopen("http://127.0.0.1:8001/v1/models"))["models"]) == 4
print("Catalogue and all four models ready")
PY
podman stats --no-stream --format '{{.Name}} {{.MemUsage}}' "$api" "$ml" "$db"
