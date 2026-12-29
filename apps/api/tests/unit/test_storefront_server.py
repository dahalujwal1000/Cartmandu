"""The live site's file server, infra/railway/serve.py. It runs in a process of its own, because
importing it puts the storefront on the API."""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

REPO = Path(__file__).parents[4]
A_MONTH = "public, max-age=2592000"
A_YEAR = "public, max-age=31536000, immutable"

ASK = """
import json, mimetypes, sys

mimetypes.knownfiles.clear()  # the live image has no such list, unlike most computers
from starlette.testclient import TestClient
from serve import app

answers = []
with TestClient(app) as client:
    for path, encodings in json.load(sys.stdin):
        with client.stream("GET", path, headers={"accept-encoding": encodings}) as r:
            body = b"".join(r.iter_raw()).decode()
            answers.append({"status": r.status_code, "body": body, **r.headers})
print("ANSWERS" + json.dumps(answers))
"""


@pytest.fixture
def site(tmp_path: Path) -> Path:
    """A built shop as the package script lays it out, with one script that has a packed copy."""
    shutil.copy(REPO / "infra/railway/serve.py", tmp_path)
    shutil.copy(REPO / "apps/web/nginx/security-headers.conf", tmp_path)
    for name, text in {
        "index.html": "<html><head></head></html>",
        "assets/app-1.js": "script",
        "assets/app-1.js.br": "packed",
        "assets/plain-1.css": "style",
        "catalogue/own/p1.webp": "photo",
    }.items():
        path = tmp_path / "public" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    return tmp_path


def ask(site: Path, *requests: tuple[str, str]) -> list[dict[str, Any]]:
    run = subprocess.run(  # noqa: S603 - this file's own script
        [sys.executable, "-c", ASK],
        input=json.dumps(requests),
        cwd=site,
        env={**os.environ, "PYTHONPATH": f"{site}:{REPO / 'apps/api'}"},
        capture_output=True,
        text=True,
        check=True,
    )
    answers: list[dict[str, Any]] = json.loads(run.stdout.split("ANSWERS")[1])
    return answers


def test_scripts_go_out_packed_to_browsers_that_take_it(site: Path) -> None:
    packed, plain, only_plain = ask(
        site,
        ("/assets/app-1.js", "gzip, deflate, br, zstd"),
        ("/assets/app-1.js", "gzip"),
        ("/assets/plain-1.css", "br"),
    )

    assert packed["body"] == "packed"
    assert packed["content-encoding"] == "br"
    assert packed["content-type"].startswith("text/javascript")
    assert packed["cache-control"] == A_YEAR
    assert plain["body"] == "script"
    assert "content-encoding" not in plain
    # A cache in between must not hand the packed copy to a browser that cannot read it.
    assert "Accept-Encoding" in packed["vary"]
    assert "Accept-Encoding" in plain["vary"]
    assert (only_plain["body"], only_plain["status"]) == ("style", 200)


def test_photos_stay_in_the_browser_for_a_month_and_pages_are_checked_each_time(site: Path) -> None:
    photo, page, missing = ask(
        site, ("/catalogue/own/p1.webp", "br"), ("/products/x", "br"), ("/assets/gone-1.js", "br")
    )

    assert photo["cache-control"] == A_MONTH
    assert page["cache-control"] == "no-cache"
    assert page["content-type"].startswith("text/html")
    assert "content-security-policy" in page
    assert missing["status"] == 404


def test_the_android_app_gets_its_proof_as_json_and_never_a_page(site: Path) -> None:
    # Without it the app shows an address bar (ADR 0049). The folder's name starts with a dot,
    # which some file servers hide.
    proof = REPO / "apps/web/public/.well-known/assetlinks.json"
    shutil.copytree(proof.parent, site / "public/.well-known")

    sent, missing = ask(
        site, ("/.well-known/assetlinks.json", "gzip"), ("/.well-known/other.json", "gzip")
    )

    assert sent["status"] == 200
    assert sent["content-type"] == "application/json"
    assert json.loads(sent["body"]) == json.loads(proof.read_text())
    assert missing["status"] == 404


def test_the_android_app_is_sent_as_an_app_and_a_missing_one_never_as_a_page(site: Path) -> None:
    # An older app hands to the phone what it gets here (ADR 0053).
    (site / "public/downloads").mkdir()
    (site / "public/downloads/cartmandu-7.apk").write_text("the app")

    sent, missing = ask(
        site, ("/downloads/cartmandu-7.apk", "identity"), ("/downloads/cartmandu-8.apk", "identity")
    )

    assert sent["status"] == 200
    assert sent["content-type"] == "application/vnd.android.package-archive"
    # Without its size the older app couldn't say how much has come.
    assert sent["content-length"] == str(len("the app"))
    assert missing["status"] == 404
