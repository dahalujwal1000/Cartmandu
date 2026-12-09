"""Development secrets in .env, never printed (ADR 0021).

    python3 scripts/dev_secrets.py create      # .env from .env.example with fresh random secrets
    python3 scripts/dev_secrets.py rotate      # new secrets in an existing .env (database too)
    python3 scripts/dev_secrets.py host-url    # DATABASE_URL for commands run on the host

`rotate` changes the database user's password in the running `db` container first (through
psql's standard input, so the value never appears in a process list or on screen), then
writes .env. COMPOSE names the compose command (default: "podman compose").

Standard library only. The values are random per machine: nothing here is a real secret.
"""

import os
import re
import secrets
import shlex
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parent.parent
ENV = ROOT / ".env"
EXAMPLE = ROOT / ".env.example"


def _new_jwt_secret() -> str:
    return secrets.token_urlsafe(48)  # 64 characters


def _new_db_password() -> str:
    return secrets.token_urlsafe(24)  # letters, digits, - and _: safe in a URL and in SQL


def _read(path: Path) -> list[str]:
    return path.read_text(encoding="utf-8").splitlines()


def _get(lines: list[str], key: str) -> str | None:
    for line in lines:
        m = re.match(rf"\s*{key}\s*=(.*)$", line)
        if m:
            return m.group(1).strip()
    return None


def _set(lines: list[str], key: str, value: str) -> list[str]:
    out, done = [], False
    for line in lines:
        if re.match(rf"\s*{key}\s*=", line):
            out.append(f"{key}={value}")
            done = True
        else:
            out.append(line)
    return out if done else [*out, f"{key}={value}"]


def _with_password(url: str, password: str) -> str:
    parts = urlsplit(url)
    user = parts.username or "app"
    host = parts.hostname or "db"
    netloc = f"{user}:{password}@{host}" + (f":{parts.port}" if parts.port else "")
    return urlunsplit(parts._replace(netloc=netloc))


def _with_secrets(lines: list[str], password: str) -> list[str]:
    lines = _set(lines, "JWT_SECRET", _new_jwt_secret())
    lines = _set(lines, "POSTGRES_PASSWORD", password)
    url = _get(lines, "DATABASE_URL") or "postgresql+psycopg://app:x@db:5432/commerce"
    return _set(lines, "DATABASE_URL", _with_password(url, password))


def _write(lines: list[str]) -> None:
    ENV.write_text("\n".join(lines) + "\n", encoding="utf-8")
    ENV.chmod(0o600)


def create() -> None:
    if ENV.exists():
        print(".env already exists; left as it is (use `make rotate-secrets` for new secrets)")
        return
    _write(_with_secrets(_read(EXAMPLE), _new_db_password()))
    print("Created .env from .env.example with a random JWT secret and database password")


def rotate() -> None:
    if not ENV.exists():
        sys.exit(".env not found: run `make env` first")
    lines = _read(ENV)
    user = _get(lines, "POSTGRES_USER") or "app"
    database = _get(lines, "POSTGRES_DB") or "commerce"
    password = _new_db_password()
    compose = shlex.split(os.environ.get("COMPOSE", "podman compose"))
    sql = f"ALTER ROLE \"{user}\" WITH PASSWORD '{password}';\n"
    done = subprocess.run(  # noqa: S603 - fixed command; the password goes through stdin
        [*compose, "exec", "-T", "db", "psql", "-q", "-v", "ON_ERROR_STOP=1", "-U", user, "-d",
         database],
        input=sql,
        text=True,
        capture_output=True,
        check=False,
    )
    if done.returncode != 0:
        sys.exit("Could not change the database password (is the db container running?); "
                 ".env was not changed")
    _write(_with_secrets(lines, password))
    print("New JWT secret and database password written to .env (everyone is signed out)")


def host_url() -> None:
    url = _get(_read(ENV), "DATABASE_URL") if ENV.exists() else None
    if not url:
        sys.exit("DATABASE_URL not found in .env: run `make env` first")
    parts = urlsplit(url)
    host = "localhost" if parts.hostname == "db" else parts.hostname
    user, password = parts.username or "", parts.password or ""
    netloc = f"{user}:{password}@{host}" + (f":{parts.port}" if parts.port else "")
    print(urlunsplit(parts._replace(netloc=netloc)))


if __name__ == "__main__":
    commands = {"create": create, "rotate": rotate, "host-url": host_url}
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        sys.exit(__doc__)
    commands[sys.argv[1]]()
