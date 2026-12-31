"""
Pick one Unsplash photo per catalogue product and record its attribution.

How it works
- Products are grouped by `type`. Each type has a hand-written search query (QUERIES) that finds
  better photos than the generator's `image_query`. One search request per type returns up to 30
  photos; the n-th product of a type gets the n-th photo, so products of a type look different.
- Follows the Unsplash API guidelines: images are hotlinked (we store the URLs Unsplash returns,
  never re-host files), the photo's `download_location` is pinged when we select it, and every
  photo is credited to its photographer and Unsplash with referral links.
- Demo keys allow 50 requests per hour. The script reads `X-Ratelimit-Remaining`, saves progress
  after every request, and stops cleanly when the limit is reached. Run it again later to resume;
  finished work is never repeated.

Inputs
    .env                          UNSPLASH_ACCESS_KEY=...   (never committed, never printed)
    data/catalogue/products.json
Outputs
    data/catalogue/images.json    {product_id: {url, thumb, alt, photographer, ...}}
    data/catalogue/ATTRIBUTION.md regenerated from images.json

Usage (from the repo root)
    python3 scripts/fetch_unsplash_images.py
    python3 scripts/fetch_unsplash_images.py --attribution-only   # rebuild ATTRIBUTION.md
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

API = "https://api.unsplash.com"
APP_NAME = "trusted_commerce_nepal_fyp"  # used in referral links, as Unsplash asks
CATALOGUE = Path("data/catalogue")
PRODUCTS = CATALOGUE / "products.json"
IMAGES = CATALOGUE / "images.json"
ATTRIBUTION = CATALOGUE / "ATTRIBUTION.md"
MIN_REMAINING = 1  # stop when this many requests are left in the hour

# Product type -> Unsplash search query. Generic object photos, no brand claims.
QUERIES: dict[str, str] = {
    "baby_food": "baby food jar",
    "backpack": "backpack",
    "bedsheet": "bed sheets bedroom",
    "bike_accessory": "motorcycle accessories",
    "biscuit": "biscuits cookies",
    "blanket": "folded blanket",
    "book": "books stack",
    "bottle": "water bottle",
    "cable": "usb cable",
    "car_accessory": "car interior accessories",
    "charger": "phone charger",
    "cookware": "cooking pots pans",
    "cream": "skin cream jar",
    "cricket": "cricket bat ball",
    "cycle": "bicycle",
    "diaper": "baby diapers",
    "dress": "women dress fashion",
    "earbuds": "wireless earbuds",
    "facewash": "face wash bottle",
    "fan": "electric fan",
    "fitness": "dumbbells gym equipment",
    "football": "football soccer ball",
    "fridge": "refrigerator",
    "handbag": "handbag",
    "handicraft": "nepal handicraft",
    "headphone": "headphones",
    "heater": "electric room heater",
    "helmet": "helmet",
    "honey": "honey jar",
    "induction": "induction cooktop",
    "iron": "iron clothes ironing",
    "jacket": "jacket",
    "jeans": "denim jeans",
    "jewellery": "jewellery",
    "kettle": "electric kettle",
    "keyboard": "computer keyboard",
    "khukuri": "kukri knife",
    "kurta": "kurta",
    "lamp": "table lamp",
    "laptop": "laptop",
    "lentils": "lentils dal",
    "lipstick": "lipstick",
    "mixer": "kitchen blender mixer",
    "mouse": "computer mouse",
    "noodles": "instant noodles",
    "oil": "cooking oil bottle",
    "pashmina": "pashmina shawl",
    "perfume": "perfume bottle",
    "pet_food": "dog food",
    "phone": "smartphone",
    "powerbank": "power bank",
    "pressure_cooker": "pressure cooker",
    "rice": "rice grains",
    "rice_cooker": "rice cooker",
    "sandal": "sandals",
    "saree": "saree",
    "shampoo": "shampoo bottle",
    "shirt": "men shirt",
    "shoes": "shoes",
    "singing_bowl": "singing bowl",
    "smartwatch": "smartwatch",
    "soap": "soap bar",
    "speaker": "bluetooth speaker",
    "spices": "spices",
    "stationery": "stationery pens notebook",
    "sunglasses": "sunglasses",
    "sunscreen": "sunscreen",
    "tablet": "tablet device",
    "tea": "tea leaves cup",
    "topi": "nepali dhaka topi",
    "toy": "kids toys",
    "trimmer": "beard trimmer",
    "tshirt": "t-shirt",
    "tv": "television",
    "washing_machine": "washing machine",
    "watch": "wrist watch",
}

# Per-product queries for broad types, where one query per type gave the wrong object.
PRODUCT_QUERIES: dict[str, str] = {
    "P0010": "laptop desk",
    "P0017": "earbuds case",
    "P0019": "wireless earbuds",
    "P0024": "usb wall charger",
    "P0026": "charging cable",
    "P0043": "electric kettle",
    "P0048": "mixer grinder blender",
    "P0049": "induction stove",
    "P0060": "red lipstick",
    "P0061": "eyeliner makeup",
    "P0066": "baby diapers",
    "P0067": "baby diapers",
    "P0068": "diaper",
    "P0071": "remote control car toy",
    "P0072": "building blocks toy",
    "P0073": "teddy bear",
    "P0074": "toy kitchen",
    "P0075": "baby walker",
    "P0076": "kids tricycle",
    "P0077": "wooden puzzle kids",
    "P0079": "noodles packet",
    "P0080": "ramen noodles",
    "P0082": "cookies",
    "P0085": "sunflower oil",
    "P0087": "red lentils",
    "P0091": "tea leaves",
    "P0093": "green tea",
    "P0096": "cat food",
    "P0100": "comforter bed",
    "P0101": "frying pan",
    "P0105": "thermos flask",
    "P0106": "steel plates",
    "P0107": "gas stove",
    "P0108": "led light bulb",
    "P0109": "string lights",
    "P0111": "solar panel light",
    "P0112": "floor cushion",
    "P0114": "embroidered kurta",
    "P0117": "floral dress",
    "P0118": "party dress",
    "P0120": "puffer jacket",
    "P0121": "cardigan sweater",
    "P0122": "leather tote bag",
    "P0131": "cargo pants",
    "P0132": "puffer jacket",
    "P0133": "windbreaker jacket",
    "P0139": "flip flops",
    "P0146": "trekking backpack",
    "P0149": "earrings",
    "P0150": "bead necklace",
    "P0151": "yoga mat",
    "P0153": "resistance bands",
    "P0154": "skipping rope",
    "P0155": "gym gloves",
    "P0156": "badminton racket",
    "P0158": "cricket bat",
    "P0159": "tennis ball",
    "P0160": "futsal shoes",
    "P0161": "trekking poles",
    "P0165": "motorcycle helmet",
    "P0166": "phone holder bike",
    "P0167": "motorcycle cover",
    "P0168": "riding gloves",
    "P0169": "engine oil",
    "P0170": "raincoat",
    "P0171": "car phone holder",
    "P0172": "car vacuum cleaner",
    "P0173": "car charger",
    "P0180": "notebooks",
    "P0181": "ballpoint pens",
    "P0182": "scientific calculator",
    "P0183": "geometry set",
    "P0188": "cashmere shawl",
    "P0191": "butter lamp",
    "P0192": "handmade paper notebook",
    "P0193": "felt balls",
    "P0194": "thangka painting",
}

# A photo is rejected when its description names a brand: a branded photo on a different
# brand's product would be misleading.
BRAND_WORDS = {
    "apple",
    "iphone",
    "ipad",
    "macbook",
    "airpods",
    "earpods",
    "samsung",
    "galaxy",
    "nike",
    "adidas",
    "louis",
    "vuitton",
    "gucci",
    "chanel",
    "harley",
    "davidson",
    "sony",
    "xiaomi",
    "rolex",
    "puma",
    "coca",
    "pepsi",
    "starbucks",
    "vespa",
    "bmw",
    "tesla",
}


def query_for(product: dict[str, Any]) -> str:
    return PRODUCT_QUERIES.get(product["product_id"], QUERIES[product["type"]])


def words(text: str) -> set[str]:
    return {w.strip(".,()'\"-").rstrip("s") for w in text.lower().split()}


def score(photo: dict[str, Any], query: str) -> int:
    """2 = description mentions the query, 1 = no brand but no mention, -1 = names a brand."""
    desc = words(photo.get("alt_description") or photo.get("description") or "")
    if desc & BRAND_WORDS:
        return -1
    wanted = {w for w in words(query) if len(w) >= 3}
    return 2 if desc & wanted else 1


class RateLimited(Exception):
    pass


def load_key() -> str:
    key = os.environ.get("UNSPLASH_ACCESS_KEY", "")
    env = Path(".env")
    if not key and env.exists():
        for line in env.read_text().splitlines():
            if line.startswith("UNSPLASH_ACCESS_KEY="):
                key = line.split("=", 1)[1].strip().strip("'\"")
    if not key:
        sys.exit("UNSPLASH_ACCESS_KEY is missing: add it to .env in the repo root.")
    return key


def get(path: str, key: str, params: dict[str, Any] | None = None) -> tuple[Any, int]:
    url = path if path.startswith("http") else f"{API}{path}"
    if params:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    req = urllib.request.Request(
        url, headers={"Authorization": f"Client-ID {key}", "Accept-Version": "v1"}
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            remaining = int(resp.headers.get("X-Ratelimit-Remaining", "0"))
            return json.load(resp), remaining
    except urllib.error.HTTPError as err:
        if err.code in (403, 429):
            raise RateLimited(f"HTTP {err.code}") from err
        if err.code == 401:
            sys.exit(
                "Unsplash rejected the key (HTTP 401). Check UNSPLASH_ACCESS_KEY in .env."
            )
        raise


def referral(url: str) -> str:
    return f"{url}?utm_source={APP_NAME}&utm_medium=referral"


def record(photo: dict[str, Any], query: str) -> dict[str, Any]:
    return {
        "unsplash_id": photo["id"],
        "url": photo["urls"]["regular"],
        "thumb": photo["urls"]["small"],
        "alt": photo.get("alt_description") or query,
        "photographer": photo["user"]["name"],
        "photographer_url": referral(photo["user"]["links"]["html"]),
        "photo_url": referral(photo["links"]["html"]),
        "download_location": photo["links"]["download_location"],
        "download_pinged": False,
        "query": query,
        "weak_match": score(photo, query) < 2,
        "license": "Unsplash License",
    }


def write_attribution(images: dict[str, Any], products: list[dict[str, Any]]) -> None:
    titles = {p["product_id"]: p["title"] for p in products}
    lines = [
        "# Catalogue image attribution",
        "",
        "Product photos come from [Unsplash](https://unsplash.com/?utm_source="
        f"{APP_NAME}&utm_medium=referral) under the "
        "[Unsplash License](https://unsplash.com/license). They are hotlinked from Unsplash, not "
        "stored in this repository. They are generic stand-in photos of the product type and do "
        "not show the exact branded item. Other photos come from "
        "[Wikimedia Commons](https://commons.wikimedia.org/) under the licence in each row; `make "
        'commons-photos` stores small copies for the shop. Those marked "exact" show the very product. Generated by `scripts/fetch_unsplash_images.py`; do not '
        "edit by hand.",
        "",
        "| Product | Photo | Photographer | License | Changes made |",
        "| --- | --- | --- | --- | --- |",
    ]
    for pid in sorted(images):
        img = images[pid]
        title = titles.get(pid, pid).replace("|", "/")
        if img.get("source") == "own":
            lines.append(
                f"| {pid} {title} (exact) | own photo | Cartmandu | own photo | resized |"
            )
            continue
        if img.get("source") == "commons":
            exact = " (exact)" if img["exact"] else ""
            licence = img["license"]
            if img["license_url"]:
                licence = f"[{licence}]({img['license_url']})"
            lines.append(
                f"| {pid} {title}{exact} | [Commons photo]({img['photo_url']}) | "
                f"{img['photographer'].replace('|', '/')} | {licence} | resized, saved as WebP |"
            )
            continue
        lines.append(
            f"| {pid} {title} | [Unsplash photo]({img['photo_url']}) | "
            f"[{img['photographer']}]({img['photographer_url']}) | {img['license']} | none |"
        )
    ATTRIBUTION.write_text("\n".join(lines) + "\n", encoding="utf-8")


def save(images: dict[str, Any]) -> None:
    IMAGES.write_text(
        json.dumps(images, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    parser.add_argument("--attribution-only", action="store_true")
    args = parser.parse_args()

    products = json.loads(PRODUCTS.read_text(encoding="utf-8"))
    images: dict[str, Any] = (
        json.loads(IMAGES.read_text(encoding="utf-8")) if IMAGES.exists() else {}
    )
    if args.attribution_only:
        write_attribution(images, products)
        return

    # A photo chosen by eye needs no search, so its product type needs no search words.
    searched = [
        p for p in products if not images.get(p["product_id"], {}).get("hand_picked")
    ]
    missing = sorted({p["type"] for p in searched} - QUERIES.keys())
    if missing:
        sys.exit(f"Add search queries for these product types: {', '.join(missing)}")

    key = load_key()

    # Re-pick a photo that is not yet in use (not pinged) when its query changed or its
    # description names a brand.
    by_id = {p["product_id"]: p for p in products}
    for pid in list(images):
        img = images[pid]
        if img.get(
            "hand_picked"
        ):  # chosen by eye; Commons photos have no download to report
            continue
        match = score({"alt_description": img["alt"]}, img["query"])
        outdated = pid not in by_id or img["query"] != query_for(by_id[pid])
        if not img["download_pinged"] and (outdated or match < 0):
            del images[pid]
        else:
            img["weak_match"] = match < 2

    by_query: dict[str, list[str]] = defaultdict(list)
    for p in searched:
        by_query[query_for(p)].append(p["product_id"])

    remaining = 50
    try:
        # 1. Search once per query that still has products without a photo.
        for query, pids in sorted(by_query.items()):
            todo = [pid for pid in pids if pid not in images]
            if not todo:
                continue
            if remaining <= MIN_REMAINING:
                raise RateLimited("hourly budget used")
            data, remaining = get(
                "/search/photos",
                key,
                {"query": query, "per_page": 30, "content_filter": "high"},
            )
            used = {img.get("unsplash_id") for img in images.values()}
            photos = [
                ph
                for ph in data.get("results", [])
                if ph["id"] not in used and score(ph, query) >= 1
            ]
            # Best matches first; Unsplash's relevance order breaks ties (sort is stable).
            photos.sort(key=lambda ph: -score(ph, query))
            if not photos:
                print(f"  ! no usable photos for {query!r}; edit the query and rerun")
                continue
            for i, pid in enumerate(todo):
                images[pid] = record(photos[i % len(photos)], query)
            save(images)
            print(f"  {query:<26} {len(todo)} product(s)  [{remaining} requests left]")

        # 2. Ping download_location for each selected photo (Unsplash guideline).
        for _pid, img in sorted(images.items()):
            if img.get("source") in ("commons", "own") or img["download_pinged"]:
                continue
            if remaining <= MIN_REMAINING:
                raise RateLimited("hourly budget used")
            _, remaining = get(img["download_location"], key)
            img["download_pinged"] = True
            save(images)
    except RateLimited as why:
        print(
            f"\nStopped: rate limit reached ({why}). Progress saved; rerun in an hour."
        )
    finally:
        save(images)
        write_attribution(images, products)

    pinged = sum(1 for img in images.values() if img.get("download_pinged"))
    print(
        f"\nPhotos chosen: {len(images)}/{len(products)}; download pings: {pinged}/{len(images)}"
    )


if __name__ == "__main__":
    main()
