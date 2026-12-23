"""Railway service entry point. Never seed demo users as part of normal startup."""

import os
import subprocess
import sys
from urllib.parse import urlsplit

env = os.environ
url = env["DATABASE_URL"]
if url.startswith(("postgres://", "postgresql://")):
    url = "postgresql+psycopg://" + url.split("://", 1)[1]
if not url.startswith("postgresql+psycopg://"):
    raise SystemExit("Expected a PostgreSQL connection string")
env["DATABASE_URL"] = url
origin = env.get("PUBLIC_ORIGIN") or "https://" + env["RAILWAY_PUBLIC_DOMAIN"]
parsed = urlsplit(origin)
if (
    parsed.scheme != "https"
    or not parsed.hostname
    or origin != f"https://{parsed.netloc}"
):
    raise SystemExit("Use an HTTPS origin without a path")
env.update(
    APP_ENV="production",
    COOKIE_SECURE="true",
    WEB_URL=origin,
    WEB_BASE_URL=origin,
    CORS_ORIGINS=origin,
)
env.setdefault("RUN_JOBS", "false")
# The service sleeps while nobody is there, so a visit runs the jobs that are due.
env.setdefault("JOBS_ON_VISIT", "true")
env.setdefault("ML_SERVICE_URL", "")
# The demo sends no SMS: buyers open their delivery code on the order page (ADR 0039).
env.setdefault("OTP_SENDER", "order_page")
env["PYTHONPATH"] = os.getcwd()
mode = sys.argv[1:]
if mode == ["migrate"]:
    # Before each deploy: the tables first, then the catalogue's photos and texts.
    subprocess.run(["alembic", "upgrade", "head"], check=True)
    os.execvp("python", ["python", "scripts/import_catalogue.py", "--details"])
if mode == ["seed"]:
    if len(env.get("SEED_DEMO_PASSWORD", "")) < 20:
        raise SystemExit(
            "Set a private random SEED_DEMO_PASSWORD of at least 20 characters"
        )
    os.execvp("python", ["python", "scripts/import_catalogue.py"])
if mode:
    raise SystemExit("Expected migrate, seed or no argument")
os.execvp(
    "uvicorn",
    [
        "uvicorn",
        "serve:app",
        "--host",
        "0.0.0.0",
        "--port",
        env.get("PORT", "8000"),
        "--no-server-header",
    ],
)
