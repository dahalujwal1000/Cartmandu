"""
Load the synthetic catalogue into the database (`make seed`).

Reads data/catalogue/{products,sellers,images}.json, plus products_abo.json (about 500 products
from the Amazon Berkeley Objects dataset, built by scripts/build_abo_catalogue.py), and calls the
catalogue import, which creates or updates sellers, categories, products, their variants, seller
offers and price history. Safe to re-run.

Conversions and synthetic rules (documented here and in data/data_sources.md):
- Money: catalogue files hold whole NPR; the database stores integer paisa (x 100).
- Sellers: demo accounts `<ref>.seller@example.com` (RFC 2606 domain) with the password from
  SEED_DEMO_PASSWORD (default below). PAN/VAT numbers are synthetic: 600000000 + seller number.
- Price history is SYNTHETIC, seeded per offer so every run gives the same prices:
  * 45 days ago the offer started at the current price plus 0-12 %, rounded to Rs 10.
  * 0 to 3 price changes on random days in the last 29 days, each between the current price
    and the starting price.
  * The current price took effect 0 to 3 days ago.
  So some products show a recent drop ("Lowest in 30 days") and others a flat or rising price.
- Images: products that carry their own `images` (the ABO products, photos served from
  apps/web/public/catalogue/abo) use them; the others take theirs from images.json
  (Unsplash or Wikimedia Commons), and products without one get none.
- ABO products also carry a description (feature bullets, one per line), colour and material.
  The other products take theirs from descriptions.json (own text, one point per line).
- names_ne.json: a Nepali name of its own for each product, written for this shop. The `name_ne`
  of the product files is only the kind of product ("जुत्ता"), and helps the search.
- Sizes: sizes.json lists which shoes and clothes come in which sizes. The sizes are SYNTHETIC,
  and so is the split of a listing's stock over them (some sizes are sold out). Every other
  product has one variant without options.
- Demo buyer: `buyer@example.com` (same password) with one saved, synthetic Lalitpur address,
  so the Demo 1 walk-through can show saved-address checkout without registering first.
- Demo riders: `rider1@example.com` and `rider2@example.com` (same password). Riders cannot
  register themselves.
- Demo admin: `admin@example.com` (same password), for the admin panel (ADR 0011).
- Pickup points (N13): twelve synthetic courier counters in twelve districts; names,
  addresses and phone numbers are made up.
- Two seller applications waiting for verification, so the admin's queue is not empty:
  `pending1.seller@example.com` and `pending2.seller@example.com` (same password). Business
  names, PAN numbers (600000901, 600000902) and districts are synthetic. No listings.

Usage (from the repo root, with `make up` running):
    make seed

With `--details` it only brings the Nepali names, photos, descriptions, colour, material and
sizes of products that are already there up to date, and adds products that are not there yet
for the sellers who are (ADR 0054). It leaves prices, total stock, orders and accounts alone, and a
second time changes nothing. A deploy does that (infra/railway/start.py).
"""

from __future__ import annotations

import json
import os
import random
import re
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

from app.core.db import get_sessionmaker  # noqa: E402
from app.modules.catalog.importing import (  # noqa: E402
    OfferRecord,
    ProductRecord,
    SellerRecord,
    add_missing_products,
    import_catalogue,
    refresh_details,
)
from app.modules.checkout import service as checkout_service  # noqa: E402
from app.modules.checkout.schemas import SaveAddressRequest  # noqa: E402
from app.modules.users import service as users_service  # noqa: E402
from app.modules.ads import service as ads_service  # noqa: E402
from app.modules.pickup import service as pickup_service  # noqa: E402

CATALOGUE = ROOT / "data" / "catalogue"
SEED = 42
DEFAULT_DEMO_PASSWORD = (
    "cartmandu-demo"  # synthetic demo accounts only, never a real user
)

# Nepali names for the top-level categories (subcategories fall back to English).
CATEGORY_NE = {
    "Electronic Devices": "इलेक्ट्रोनिक उपकरण",
    "Electronic Accessories": "इलेक्ट्रोनिक सामान",
    "TV & Home Appliances": "टिभी र घरायसी उपकरण",
    "Health & Beauty": "स्वास्थ्य र सौन्दर्य",
    "Babies & Toys": "बच्चा र खेलौना",
    "Groceries & Pets": "किराना र पाल्तु जनावर",
    "Home & Lifestyle": "घर र जीवनशैली",
    "Women's Fashion": "महिला फेसन",
    "Men's Fashion": "पुरुष फेसन",
    "Kids' Fashion": "बालबालिका फेसन",
    "Watches, Bags & Jewellery": "घडी, झोला र गहना",
    "Sports & Outdoor": "खेलकुद र बाहिरी",
    "Automotive & Motorbike": "गाडी र मोटरसाइकल",
    "Books & Stationery": "किताब र स्टेसनरी",
    "Nepali Handicrafts": "नेपाली हस्तकला",
}

# Where a main category goes in a shop that doesn't have it yet; any other goes to the end.
CATEGORY_AFTER = {"Kids' Fashion": "Men's Fashion"}


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def paisa(npr: int | float) -> int:
    return int(round(npr * 100))


def delivery_days(text: str) -> tuple[int, int]:
    parts = [int(p) for p in re.findall(r"\d+", text)] or [2, 4]
    return min(parts), max(parts)


def synthetic_history(
    key: str, current_npr: int, now: datetime
) -> list[tuple[datetime, int]]:
    rng = random.Random(f"{SEED}-{key}")
    start = (
        int(round(current_npr * (1 + rng.uniform(0, 0.12)) / 10) * 10) or current_npr
    )
    start = max(start, current_npr)
    history = [(now - timedelta(days=45), paisa(start))]
    for day in sorted(rng.sample(range(4, 30), rng.randint(0, 3)), reverse=True):
        price = rng.randint(current_npr, start)
        history.append(
            (now - timedelta(days=day, hours=rng.randint(0, 12)), paisa(price))
        )
    history.append(
        (now - timedelta(days=rng.randint(0, 3), hours=1), paisa(current_npr))
    )
    return history


def image_entries(img: dict) -> list[dict]:
    """The photos of one record in images.json: several when they are the owner's own."""
    if img.get("source") != "own":
        return [image_entry(img)]
    # They show the product itself, so there is nobody to credit and no "illustrative photo".
    return [
        {
            "url": photo["url"],
            "thumb": photo["thumb"],
            "alt": img["alt"],
            "credit_name": None,
            "credit_url": None,
            "source": "own",
        }
        for photo in img["photos"]
    ]


def image_entry(img: dict) -> dict:
    if img.get("source") == "commons":
        # Creative Commons asks for the author and the licence; the file page links to both.
        return {
            "url": img["url"],
            "thumb": img["thumb"],
            "alt": img["alt"],
            "credit_name": f"{img['photographer']}, {img['license']}",
            "credit_url": img["photo_url"],
            "source": "commons-exact" if img.get("exact") else "commons",
        }
    return {
        "url": img["url"],
        "thumb": img["thumb"],
        "alt": img["alt"],
        "credit_name": img["photographer"],
        "credit_url": img["photographer_url"],
        "source": "unsplash",
    }


# The catalogue names the seller's city; delivery estimates work by district.
CITY_DISTRICT = {
    "Kathmandu": "Kathmandu",
    "Lalitpur": "Lalitpur",
    "Bhaktapur": "Bhaktapur",
    "Pokhara": "Kaski",
    "Biratnagar": "Morang",
    "Butwal": "Rupandehi",
    "Chitwan": "Chitwan",
    "Dharan": "Sunsari",
}


def build_records(now: datetime) -> tuple[list[SellerRecord], list[ProductRecord]]:
    products = json.loads((CATALOGUE / "products.json").read_text(encoding="utf-8"))
    abo_file = CATALOGUE / "products_abo.json"
    if abo_file.exists():
        products += json.loads(abo_file.read_text(encoding="utf-8"))
    sellers = json.loads((CATALOGUE / "sellers.json").read_text(encoding="utf-8"))
    images_file = CATALOGUE / "images.json"
    images = (
        json.loads(images_file.read_text(encoding="utf-8"))
        if images_file.exists()
        else {}
    )
    descriptions = json.loads(
        (CATALOGUE / "descriptions.json").read_text(encoding="utf-8")
    )
    names_ne = json.loads((CATALOGUE / "names_ne.json").read_text(encoding="utf-8"))
    size_groups = json.loads((CATALOGUE / "sizes.json").read_text(encoding="utf-8"))
    sizes = {ref: tuple(g["sizes"]) for g in size_groups for ref in g["products"]}
    pairs = json.loads((CATALOGUE / "goes_with.json").read_text(encoding="utf-8"))
    goes_with = {slug: tuple(g["with"]) for g in pairs for slug in g["for"]}

    seller_records = [
        SellerRecord(
            ref=s["seller_id"],
            business_name=s["name"],
            pan_vat_number=str(600000000 + int(s["seller_id"].lstrip("S"))),
            email=f"{s['seller_id'].lower()}.seller@example.com",
            verified=bool(s.get("verified")),
            ships_from_district=CITY_DISTRICT.get(s.get("ships_from") or s["city"]),
            # Synthetic: every third seller is VAT-registered, so receipts show both kinds (M8).
            vat_registered=int(s["seller_id"].lstrip("S")) % 3 == 0,
        )
        for s in sellers
    ]

    product_records = []
    for p in products:
        cat_slug = slugify(p["category"])
        offers = []
        for o in p["offers"]:
            lo, hi = delivery_days(o.get("delivery_days", "2-4"))
            offers.append(
                OfferRecord(
                    seller_ref=o["seller_id"],
                    price_paisa=paisa(o["price_npr"]),
                    delivery_fee_paisa=paisa(o["delivery_fee_npr"]),
                    stock=int(o["stock"]),
                    cod_available=bool(o["cod_available"]),
                    delivery_days_min=lo,
                    delivery_days_max=hi,
                    price_history=synthetic_history(
                        f"{p['product_id']}-{o['seller_id']}", int(o["price_npr"]), now
                    ),
                )
            )
        own_images = [i for i in p.get("images") or [] if i.get("url")]
        img = images.get(p["product_id"])
        product_records.append(
            ProductRecord(
                ref=p["product_id"],
                sku=p["sku"],
                slug=p["slug"],
                name_en=p["title"],
                name_ne=names_ne[p["product_id"]],
                name_romanized=kind_words(p),
                brand=p.get("brand"),
                category_slug=cat_slug,
                category_name_en=p["category"],
                category_name_ne=CATEGORY_NE.get(p["category"]),
                category_after=(
                    slugify(CATEGORY_AFTER[p["category"]])
                    if p["category"] in CATEGORY_AFTER
                    else None
                ),
                subcategory_slug=f"{cat_slug}-{slugify(p['subcategory'])}",
                subcategory_name_en=p["subcategory"],
                mrp_paisa=paisa(p["mrp_npr"]) if p.get("mrp_npr") else None,
                is_local_product=bool(p.get("is_local_product")),
                product_type=p.get("type", ""),
                images=own_images or (image_entries(img) if img else []),
                offers=offers,
                description=p.get("description") or descriptions.get(p["product_id"]),
                colour=p.get("colour"),
                material=p.get("material"),
                sizes=sizes.get(p["product_id"], ()),
                goes_with=goes_with.get(p["slug"], ()),
            )
        )
    return seller_records, product_records


def kind_words(p: dict[str, Any]) -> str:
    """What it is, in both scripts: found by "mobail" and by "मोबाइल". The brand is not a kind of
    product, and the search knows it already."""
    brand = (p.get("brand") or "").lower()
    return " ".join([*(tag for tag in p["search_tags"] if tag != brand), p["name_ne"]])


DEMO_BUYER_EMAIL = "buyer@example.com"
# Synthetic: a public landmark and a number in the unassigned 9800000xxx demo range.
DEMO_ADDRESS = SaveAddressRequest(
    recipient_name="Demo Buyer",
    phone="9800000001",
    province="Bagmati",
    district="Lalitpur",
    municipality="Lalitpur Metropolitan City",
    ward=3,
    tole="Pulchowk",
    landmark="Opposite the engineering campus gate",
    is_default=True,
)


def seed_demo_buyer(session: Session, password: str) -> bool:
    """Create the demo buyer and its address once. Returns True if it was created."""
    if users_service.find_by_email(session, DEMO_BUYER_EMAIL) is not None:
        return False
    buyer = users_service.create_user(
        session,
        email=DEMO_BUYER_EMAIL,
        password=password,
        full_name="Demo Buyer",
        role=users_service.UserRole.BUYER,
    )
    checkout_service.create_address(session, buyer.id, DEMO_ADDRESS)  # commits
    return True


DEMO_RIDERS = [
    ("rider1@example.com", "Demo Rider One"),
    ("rider2@example.com", "Demo Rider Two"),
]


def seed_demo_riders(session: Session, password: str) -> int:
    """Create the demo riders that do not exist yet. Returns how many were created."""
    created = 0
    for email, name in DEMO_RIDERS:
        if users_service.find_by_email(session, email) is None:
            users_service.create_user(
                session,
                email=email,
                password=password,
                full_name=name,
                role=users_service.UserRole.RIDER,
            )
            created += 1
    session.commit()
    return created


DEMO_ADMIN = ("admin@example.com", "Demo Admin")
DEMO_APPLICANTS = [
    (
        "pending1.seller@example.com",
        "Demo Applicant One",
        "Pokhara Lokta Crafts",
        "600000901",
        "Kaski",
    ),
    (
        "pending2.seller@example.com",
        "Demo Applicant Two",
        "Birgunj Kitchen Supply",
        "600000902",
        "Parsa",
    ),
]


def seed_demo_admin_and_applicants(session: Session, password: str) -> int:
    """The demo admin and two pending seller applications. Returns how many were created."""
    created = 0
    email, name = DEMO_ADMIN
    if users_service.find_by_email(session, email) is None:
        users_service.create_user(
            session,
            email=email,
            password=password,
            full_name=name,
            role=users_service.UserRole.ADMIN,
        )
        created += 1
    for email, name, business, pan, district in DEMO_APPLICANTS:
        if users_service.find_by_email(session, email) is None:
            users_service.create_user(
                session,
                email=email,
                password=password,
                full_name=name,
                role=users_service.UserRole.SELLER,
                seller=users_service.SellerDetails(business, pan, district),
            )
            created += 1
    session.commit()
    return created


def main() -> None:
    now = datetime.now(UTC)
    sellers, products = build_records(now)
    if sys.argv[1:] == ["--details"]:
        with get_sessionmaker()() as session:
            print(f"Products brought up to date: {refresh_details(session, products)}")
            added, left_out = add_missing_products(session, sellers, products)
            print(
                f"Products added: {added.products_created}, categories: "
                f"{added.categories_created}, offers: {added.offers_created}"
            )
            if left_out:
                # Not an error: an empty shop has no sellers yet, or a seller has left.
                some = ", ".join(left_out[:5])
                print(
                    f"Products left out (no seller here, or their address is taken): "
                    f"{len(left_out)}, such as {some}"
                )
        return
    password = os.environ.get("SEED_DEMO_PASSWORD", DEFAULT_DEMO_PASSWORD)
    with get_sessionmaker()() as session:
        result = import_catalogue(session, sellers, products, demo_password=password)
        buyer_created = seed_demo_buyer(session, password)
        riders_created = seed_demo_riders(session, password)
        admin_created = seed_demo_admin_and_applicants(session, password)
        ads_created = ads_service.seed_demo(session)  # demo ad campaigns (ADR 0032)
        points_created = pickup_service.seed_demo(
            session
        )  # synthetic pickup points (N13)
    print(
        f"Sellers created: {result.sellers_created}, categories created: "
        f"{result.categories_created}, products created: {result.products_created}, "
        f"updated: {result.products_updated}, offers created: {result.offers_created}, "
        f"price rows: {result.price_rows_created}, demo buyer created: {buyer_created}, "
        f"demo riders created: {riders_created}, demo admin and applicants created: {admin_created}, "
        f"demo ad campaigns created: {ads_created}, pickup points created: {points_created}"
    )


if __name__ == "__main__":
    main()
