"""
Download the Wikimedia Commons product photos named in data/catalogue/images.json.

The shop serves its own copies: Wikimedia limits how fast one visitor may load photos. Each photo
is saved as WebP at two sizes in apps/web/public/catalogue/commons/ (git-ignored). Photos that are
already there are skipped, so it is safe to re-run. Licences and authors: ATTRIBUTION.md.

Usage (repo root): make commons-photos
"""

import io
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / "data" / "catalogue" / "images.json"
PUBLIC = ROOT / "apps" / "web" / "public"
FULL_PX = 960
THUMB_PX = 480
QUALITY = 80
PAUSE_SECONDS = 1
MAX_TRIES = 5
DEFAULT_WAIT_SECONDS = 30
HEADERS = {"User-Agent": "trusted-commerce-nepal-catalogue/1.0 (student project)"}


def download(url: str) -> bytes:
    for _ in range(MAX_TRIES):
        try:
            with urllib.request.urlopen(
                urllib.request.Request(url, headers=HEADERS), timeout=30
            ) as resp:
                return bytes(resp.read())
        except urllib.error.HTTPError as err:
            if err.code != 429:
                raise
            time.sleep(int(err.headers.get("Retry-After") or DEFAULT_WAIT_SECONDS) + 1)
    raise RuntimeError(f"Wikimedia kept refusing {url}")


def save(data: bytes, target: Path, size: int) -> None:
    photo = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    if photo.mode in (
        "RGBA",
        "LA",
        "P",
    ):  # a see-through background becomes white, not black
        photo = photo.convert("RGBA")
        white = Image.new("RGBA", photo.size, "white")
        photo = Image.alpha_composite(white, photo)
    photo = photo.convert("RGB")
    photo.thumbnail((size, size))
    photo.save(target, "WEBP", quality=QUALITY)


def main() -> None:
    images = json.loads(IMAGES.read_text(encoding="utf-8"))
    failed = []
    done = 0
    for ref, image in images.items():
        if image.get("source") != "commons":
            continue
        full, thumb = (PUBLIC / image[key].lstrip("/") for key in ("url", "thumb"))
        if full.exists() and thumb.exists():
            continue
        try:
            data = download(image["file_url"])
            save(data, full, FULL_PX)
            save(data, thumb, THUMB_PX)
            done += 1
        except (OSError, RuntimeError) as err:
            failed.append(f"{ref}: {err}")
        time.sleep(PAUSE_SECONDS)
    print(f"Downloaded {done} photos, {len(failed)} failed")
    if failed:
        sys.exit("\n".join(failed))


if __name__ == "__main__":
    main()
