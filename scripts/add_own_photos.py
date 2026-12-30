"""
Use the owner's own photos for a catalogue product, in place of a stand-in photo.

Each photo is saved as WebP at two sizes in apps/web/public/catalogue/own/ and named in
data/catalogue/images.json. Only the picture is kept: phones also store the place and time in a
photo, and that is dropped. Running it again for a product replaces its photos.

Usage (repo root): make own-photos REF=P0186 PHOTOS="topi-front.jpg topi-side.jpg"
"""

import hashlib
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

ROOT = Path(__file__).resolve().parents[1]
CATALOGUE = ROOT / "data" / "catalogue"
PUBLIC = ROOT / "apps" / "web" / "public"
FULL_PX = 960
THUMB_PX = 480
QUALITY = 80
MAX_PHOTOS = 5


def on_white(photo: Image.Image) -> Image.Image:
    """A see-through background becomes white, not black."""
    layer = photo.convert("RGBA")
    white = Image.new("RGBA", layer.size, "white")
    return Image.alpha_composite(white, layer).convert("RGB")


def read(path: Path) -> Image.Image:
    try:
        with Image.open(path) as photo:
            upright = on_white(ImageOps.exif_transpose(photo))
    except Image.DecompressionBombError as err:
        raise ValueError(
            f"{path.name} has too many pixels. Save a smaller copy and use that."
        ) from err
    except (UnidentifiedImageError, OSError) as err:
        raise ValueError(
            f"{path.name} can't be read as a photo. Use JPEG, PNG or WebP."
        ) from err
    if max(upright.size) < FULL_PX:
        raise ValueError(
            f"{path.name} is too small: the longer side needs {FULL_PX} pixels."
        )
    return upright


def save(photo: Image.Image, target: Path, size: int) -> None:
    small = ImageOps.contain(photo, (size, size))
    # A new image carries over the pixels only, never the phone's hidden data.
    clean = Image.new("RGB", small.size)
    clean.paste(small)
    clean.save(target, "WEBP", quality=QUALITY)


def add(ref: str, files: list[Path]) -> None:
    products = json.loads((CATALOGUE / "products.json").read_text(encoding="utf-8"))
    titles = {p["product_id"]: p["title"] for p in products}
    if ref not in titles:
        raise ValueError(f"No product {ref} in products.json.")
    if not 1 <= len(files) <= MAX_PHOTOS:
        raise ValueError(f"Give 1 to {MAX_PHOTOS} photos.")
    pictures = [read(file) for file in files]  # all are checked before anything changes

    folder = PUBLIC / "catalogue" / "own"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob(f"{ref}-*.webp"):
        old.unlink()
    photos = []
    for number, picture in enumerate(pictures, start=1):
        # Browsers keep a photo for 30 days, so another picture needs another address.
        mark = hashlib.sha256(picture.tobytes()).hexdigest()[:8]
        name = f"{ref}-{number}-{mark}"
        save(picture, folder / f"{name}.webp", FULL_PX)
        save(picture, folder / f"{name}-480.webp", THUMB_PX)
        photos.append(
            {
                "url": f"/catalogue/own/{name}.webp",
                "thumb": f"/catalogue/own/{name}-480.webp",
            }
        )

    path = CATALOGUE / "images.json"
    images = json.loads(path.read_text(encoding="utf-8"))
    images[ref] = {
        "source": "own",
        "photos": photos,
        "alt": titles[ref],
        "license": "Own photo",
        "hand_picked": True,
    }
    path.write_text(
        json.dumps(images, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main() -> None:
    if len(sys.argv) < 3:
        sys.exit('Usage: make own-photos REF=P0186 PHOTOS="front.jpg side.jpg"')
    try:
        add(sys.argv[1], [Path(name) for name in sys.argv[2:]])
    except ValueError as err:
        sys.exit(str(err))
    print(f"{sys.argv[1]}: {len(sys.argv) - 2} own photo(s) in the catalogue")


if __name__ == "__main__":
    main()
