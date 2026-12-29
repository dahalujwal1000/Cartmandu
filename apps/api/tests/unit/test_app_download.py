"""The Android app in the live package (infra/railway/app.sh, ADR 0053). Older apps fetch it from
there, so a file that is missing, old or signed by somebody else must stop the package. Android's
own tools are played by two small scripts: a computer without them runs these tests too."""

import json
import os
import re
import subprocess
from pathlib import Path

import pytest

from app.core.config import Settings

REPO = Path(__file__).parents[4]
NEWEST = Settings.model_fields["app_newest_version"].default
SHOPS_KEY = json.loads((REPO / "apps/web/public/.well-known/assetlinks.json").read_text())[0][
    "target"
]["sha256_cert_fingerprints"][0]


class Computer:
    """Has an app and Android's tools, which say about it what a test wants them to say."""

    def __init__(self, folder: Path) -> None:
        self.apk = folder / "app-release.apk"
        self.apk.write_bytes(b"the app")
        self.public = folder / "public"
        self.sdk = folder / "sdk"
        self.jdk = folder / "jdk"
        self.tool(self.jdk / "bin/javac", "")
        self.is_app()
        self.signed_by(SHOPS_KEY)

    @staticmethod
    def tool(path: Path, says: str) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(f"#!/bin/sh\ncat <<'SAYS'\n{says}\nSAYS\n")
        path.chmod(0o755)

    def is_app(self, name: str = "com.cartmandu.shop", number: int = NEWEST) -> None:
        says = f"package: name='{name}' versionCode='{number}' versionName='9.9.9' compileSdk='37'"
        self.tool(self.sdk / "build-tools/36.0.0/aapt2", says)

    def signed_by(self, fingerprint: str) -> None:
        plain = fingerprint.replace(":", "").lower()
        says = f"Signer #1 certificate SHA-256 digest: {plain}"
        self.tool(self.sdk / "build-tools/36.0.0/apksigner", says)

    def package(self) -> subprocess.CompletedProcess[str]:
        return subprocess.run(  # noqa: S603 - the project's own script
            ["bash", str(REPO / "infra/railway/app.sh"), str(self.public)],  # noqa: S607
            env={
                **os.environ,
                "ANDROID_HOME": str(self.sdk),
                "JAVA_HOME": str(self.jdk),
                "CARTMANDU_APK": str(self.apk),
            },
            capture_output=True,
            text=True,
            check=False,
        )


@pytest.fixture
def computer(tmp_path: Path) -> Computer:
    return Computer(tmp_path)


def test_the_app_lies_where_older_apps_look_for_it(computer: Computer) -> None:
    done = computer.package()

    assert done.returncode == 0, done.stderr
    packed = computer.public / f"downloads/cartmandu-{NEWEST}.apk"
    assert packed.read_bytes() == b"the app"


def test_no_package_without_the_app(computer: Computer) -> None:
    computer.apk.unlink()

    done = computer.package()

    assert done.returncode != 0
    assert "make android" in done.stderr
    assert not computer.public.exists()


@pytest.mark.parametrize("number", [NEWEST - 1, NEWEST + 1])
def test_no_package_with_another_version_than_the_shop_names(
    computer: Computer, number: int
) -> None:
    computer.is_app(number=number)

    done = computer.package()

    assert done.returncode != 0
    assert re.search(rf"\b{number}\b.*\b{NEWEST}\b", done.stderr)
    assert not computer.public.exists()


def test_no_package_with_the_test_app(computer: Computer) -> None:
    computer.is_app(name="com.cartmandu.shop.test")

    done = computer.package()

    assert done.returncode != 0
    assert "com.cartmandu.shop.test" in done.stderr
    assert not computer.public.exists()


def test_no_package_with_an_app_that_somebody_else_signed(computer: Computer) -> None:
    # Android would refuse the update on every phone.
    computer.signed_by("AA" + SHOPS_KEY[2:])

    done = computer.package()

    assert done.returncode != 0
    assert "key" in done.stderr
    assert not computer.public.exists()
