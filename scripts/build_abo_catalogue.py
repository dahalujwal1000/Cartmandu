"""
Build the Amazon Berkeley Objects (ABO) part of the Cartmandu catalogue (about 500 products).

Source: Amazon Berkeley Objects, https://amazon-berkeley-objects.s3.amazonaws.com/index.html
License: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Credit for the data and the
images: Amazon.com. Dataset built by Matthieu Guillaumin, Thomas Dideriksen, Kenan Deng, Himanshu
Arora (Amazon.com), Jasmine Collins and Jitendra Malik (UC Berkeley). Checked 2026-12-08.

Real, from ABO: product names, brands, feature bullets, colour, material and up to five photos of
the item.
Synthetic, from the seeded rules below: NPR prices, MRP and discounts, which of the 15 demo sellers
offer each product, stock, delivery fees and days, Nepali names and Romanized search terms.
The price band of each product group is a demo assumption set by hand, not measured market data.

Changes made to the ABO material (CC BY 4.0 asks for them to be stated):
- Titles shortened: brand prefixes such as "Amazon Brand - " removed, colour and size tails cut.
- Bullets that mention Amazon, warranties or returns are dropped; long bullets are cut.
- Photos resized to 1000 px (800 px for a few very detailed ones) and 480 px on the long side
  and re-encoded as WebP.

Selection: English listings with a brand, at least two usable bullets and a main photo of at least
800 px; refurbished, medicines, supplements, alcohol and perishable food are skipped. The main
photo is followed by up to four others from the same listing, in its order. Photos under 700 px are
left out, and so are the ones in data/catalogue/abo_photo_skips.json, a list made by eye: adverts
and pictures of text, repeats, and photos that show another item or colour. amazon.in
listings come first (closest to what Nepali shops stock), then amazon.com, then other English
marketplaces. Near-duplicates (same brand and name stem, or the same photo) are skipped.

Needs Pillow for the photos (`pip install pillow`); `--skip-images` builds the JSON without them.

Usage (from the repo root; the first run downloads ~90 MB of ABO metadata to data/raw/abo, which
is git-ignored, then ~2,050 original photos, ~760 MB, to data/raw/abo/originals):
    python3 scripts/build_abo_catalogue.py
Outputs:
    data/catalogue/products_abo.json       loaded by scripts/import_catalogue.py (make seed)
    data/catalogue/ATTRIBUTION-ABO.md      credit, license, changes, product -> ABO item map
    apps/web/public/catalogue/abo/*.webp   photos served by the web app at /catalogue/abo/
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import html
import json
import math
import random
import re
import shutil
import sys
import urllib.request
from collections.abc import Container
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "abo"
CATALOGUE = ROOT / "data" / "catalogue"
PHOTOS = ROOT / "apps" / "web" / "public" / "catalogue" / "abo"
PHOTO_URL = "/catalogue/abo"
PHOTO_SKIPS = (
    CATALOGUE / "abo_photo_skips.json"
)  # {ABO item: {photo path: why it is left out}}
MAX_PHOTOS = 5  # per product, the main one included
MIN_EXTRA_PX = 700  # long side; smaller ones look soft on the product page
MAX_PHOTO_BYTES = 160_000  # phones on mobile data
S3 = "https://amazon-berkeley-objects.s3.amazonaws.com"
DATASET_URL = f"{S3}/index.html"
SEED = 42

# Same order as the storefront's category list (scripts/import_catalogue.py, CATEGORY_NE).
CATEGORY_ORDER = [
    "Electronic Devices",
    "Electronic Accessories",
    "TV & Home Appliances",
    "Health & Beauty",
    "Babies & Toys",
    "Groceries & Pets",
    "Home & Lifestyle",
    "Women's Fashion",
    "Men's Fashion",
    "Watches, Bags & Jewellery",
    "Sports & Outdoor",
    "Automotive & Motorbike",
    "Books & Stationery",
    "Nepali Handicrafts",
]

# Product group -> (Nepali name, Romanized and English search terms).
TYPES: dict[str, tuple[str, list[str]]] = {
    "phone_case": ("मोबाइल कभर", ["mobile cover", "phone case", "cover", "kabhar"]),
    "screen_guard": (
        "स्क्रिन गार्ड",
        ["screen guard", "tempered glass", "screen protector"],
    ),
    "headphone": ("हेडफोन", ["headphone", "headset", "earphone"]),
    "speaker": ("स्पिकर", ["speaker", "bluetooth speaker"]),
    "charger": ("चार्जर", ["charger", "charjar", "adapter"]),
    "battery": ("ब्याट्री", ["battery", "byatri", "cell"]),
    "computer_acc": ("कम्प्युटर सामान", ["computer", "kampyutar", "usb", "hub"]),
    "laptop_sleeve": ("ल्यापटप कभर", ["laptop sleeve", "laptop bag", "lyaptop"]),
    "fan": ("पंखा", ["fan", "pankha"]),
    "appliance": (
        "भान्साको उपकरण",
        ["kitchen appliance", "bhansa", "induction", "kettle"],
    ),
    "ac": ("एसी", ["ac", "air conditioner", "esi"]),
    "tv_mount": ("टिभी स्ट्यान्ड", ["tv mount", "wall mount", "tv stand", "tibi"]),
    "facewash": ("फेसवास", ["facewash", "face wash", "cleanser"]),
    "cream": ("क्रिम", ["cream", "krim", "lotion", "moisturizer"]),
    "sunscreen": ("सनस्क्रिन", ["sunscreen", "sunblock"]),
    "shampoo": ("स्याम्पु", ["shampoo", "syampu", "body wash", "sabun"]),
    "deodorant": ("डियोडोरेन्ट", ["deodorant", "body spray", "perfume", "attar"]),
    "cosmetic_bag": ("मेकअप ब्याग", ["makeup bag", "cosmetic pouch", "pouch"]),
    "oral_care": ("दाँतको हेरचाह", ["mouthwash", "toothbrush", "daant"]),
    "baby_care": ("बच्चाको सामान", ["baby", "bachcha", "baby care"]),
    "diaper": ("डाइपर", ["diaper", "daipar", "baby wipes", "wipes"]),
    "toy": ("खेलौना", ["toy", "khelauna", "soft toy"]),
    "lentils": ("दाल", ["dal", "daal", "lentils", "pulses"]),
    "spices": ("मसला", ["masala", "spices", "jeera", "besar"]),
    "sugar": ("चिनी", ["sugar", "chini"]),
    "oil": ("तेल", ["oil", "tel", "cooking oil"]),
    "tea": ("चिया", ["tea", "chiya"]),
    "coffee": ("कफी", ["coffee", "kafi"]),
    "snacks": ("खाजा", ["snacks", "khaja", "dry fruits", "namkeen"]),
    "pet": ("पाल्तु जनावरको सामान", ["pet", "dog", "cat", "kukur", "biralo"]),
    "sofa": ("सोफा", ["sofa", "couch"]),
    "chair": ("कुर्सी", ["chair", "kursi"]),
    "stool": ("स्टुल", ["stool", "mudha"]),
    "bean_bag": ("बिन ब्याग", ["bean bag", "bin byag"]),
    "table": ("टेबल", ["table", "tebal"]),
    "desk": ("डेस्क", ["desk", "study table"]),
    "shelf": ("र्‍याक", ["shelf", "rack", "raek"]),
    "cabinet": ("दराज", ["cabinet", "drawer", "daraj", "almirah"]),
    "ottoman": ("पिर्का / बेन्च", ["ottoman", "bench", "pirka"]),
    "bed": ("पलङ", ["bed", "palang", "khat"]),
    "lamp": ("बत्ती", ["lamp", "batti", "light"]),
    "bulb": ("बल्ब", ["bulb", "balb", "led", "light"]),
    "wall_art": ("भित्ते चित्र", ["wall art", "painting", "chitra"]),
    "rug": ("गलैंचा", ["rug", "carpet", "galaincha"]),
    "mirror": ("ऐना", ["mirror", "aina"]),
    "planter": ("गमला / फूलदान", ["planter", "vase", "gamala", "phooldan"]),
    "clock": ("भित्ते घडी", ["clock", "wall clock", "ghadi"]),
    "candle": ("मैनबत्ती", ["candle", "mainbatti"]),
    "cushion": ("कुसन", ["cushion", "pillow", "kusan"]),
    "frame": ("फोटो फ्रेम", ["photo frame", "frame"]),
    "cookware": ("भाँडाकुँडा", ["cookware", "bhanda", "pan", "kadai"]),
    "kitchen_tool": ("भान्साका सामान", ["kitchen", "bhansa", "utensils"]),
    "jar": ("जार / डिब्बा", ["jar", "container", "dibba"]),
    "cup": ("कप / गिलास", ["cup", "mug", "glass", "gilas"]),
    "cutlery": ("चम्चा / थाल", ["cutlery", "spoon", "chamcha", "plate", "thal"]),
    "foil": ("पन्नी", ["foil", "wrap", "panni"]),
    "bedding": ("तन्ना / सिरक", ["bedsheet", "tanna", "blanket", "sirak", "comforter"]),
    "curtain": ("पर्दा", ["curtain", "parda"]),
    "towel": ("तौलिया", ["towel", "tauliya"]),
    "storage": ("बाकस / टोकरी", ["storage", "box", "baakas", "basket", "tokari"]),
    "cleaner": ("सफाई सामान", ["cleaner", "safai", "detergent"]),
    "trash": ("डस्टबिन", ["dustbin", "trash can", "garbage bag", "phohor"]),
    "tools": ("औजार", ["tools", "aujar", "lock", "wrench"]),
    "shoes": ("जुत्ता", ["shoes", "juta", "jutta"]),
    "sandal": ("चप्पल", ["sandal", "chappal", "slipper"]),
    "boot": ("बुट", ["boot", "boots", "but"]),
    "handbag": ("ह्यान्डब्याग", ["handbag", "bag", "jhola", "purse"]),
    "belt_hat": ("पेटी / टोपी", ["belt", "peti", "hat", "cap", "topi"]),
    "jewellery": ("गहना", ["jewellery", "gahana", "silver", "chandi"]),
    "sunglasses": ("चस्मा", ["sunglasses", "chasma"]),
    "suitcase": ("सुटकेस", ["suitcase", "trolley bag", "luggage"]),
    "backpack": ("झोला / ब्याग", ["backpack", "bag", "jhola"]),
    "wallet": ("पर्स / वालेट", ["wallet", "purse", "pars"]),
    "umbrella": ("छाता", ["umbrella", "chhata"]),
    "fitness": ("व्यायाम सामान", ["gym", "fitness", "exercise", "byayam"]),
    "yoga_mat": ("योगा म्याट", ["yoga mat", "exercise mat", "yoga"]),
    "ball": ("बल", ["ball", "football", "futbal"]),
    "camping": ("क्याम्पिङ सामान", ["camping", "tent", "outdoor"]),
    "car_accessory": ("गाडी सामान", ["car", "gadi", "car accessories"]),
    "bike_accessory": ("बाइक सामान", ["bike", "motorbike", "baik"]),
    "stationery": ("स्टेसनरी", ["stationery", "copy", "pen", "file"]),
}

MEN = r"\bmen('?s)?\b"  # "\bmen" never matches inside "women"
WOMEN = r"\bwomen('?s)?\b|\bladies\b"
KIDS = r"\b(kids?|boys?|girls?|baby|toddler|youth|infant)\b"
APPLIANCE = (
    r"induction|kettle|toaster|blender|mixer|grinder|sandwich maker|cooktop|juicer|air fryer|"
    r"rice cooker|coffee maker|hand blender|chopper|heater"
)
COOKWARE = (
    r"\b(pan|pans|pot|pots|kadai|kadhai|tawa|cookware|casserole|wok|pressure cooker)\b"
)


@dataclass(frozen=True)
class Rule:
    category: str
    subcategory: str
    kind: str  # key into TYPES
    quota: int
    abo_types: frozenset[str]
    band: tuple[int, int]  # NPR selling price band (demo assumption)
    match: str | None = None  # regex over "name | category path", case-insensitive
    exclude: str | None = None
    bulky: bool = False  # furniture-sized: higher delivery fee, slower delivery


def rule(category, subcategory, kind, quota, types, band, **kw) -> Rule:
    return Rule(
        category, subcategory, kind, quota, frozenset(types.split()), band, **kw
    )


# Order matters: a listing goes to the first rule that picks it.
RULES = [
    # Electronic Accessories (56)
    rule(
        "Electronic Accessories",
        "Mobile Accessories",
        "phone_case",
        14,
        "CELLULAR_PHONE_CASE",
        (299, 899),
        match=r"samsung|redmi|xiaomi|realme|vivo|oppo|iphone|oneplus|poco",
    ),
    rule(
        "Electronic Accessories",
        "Mobile Accessories",
        "screen_guard",
        6,
        "SCREEN_PROTECTOR",
        (249, 799),
    ),
    rule("Electronic Accessories", "Audio", "headphone", 6, "HEADPHONES", (999, 4999)),
    rule("Electronic Accessories", "Audio", "speaker", 5, "SPEAKERS", (1499, 8999)),
    rule(
        "Electronic Accessories",
        "Power & Cables",
        "charger",
        7,
        "CHARGING_ADAPTER ELECTRONIC_ADAPTER",
        (499, 2999),
    ),
    rule(
        "Electronic Accessories", "Power & Cables", "battery", 5, "BATTERY", (299, 1999)
    ),
    rule(
        "Electronic Accessories",
        "Computer Accessories",
        "computer_acc",
        8,
        "COMPUTER_ADD_ON MULTIPORT_HUB",
        (799, 4999),
    ),
    rule(
        "Electronic Accessories",
        "Computer Accessories",
        "laptop_sleeve",
        5,
        "PORTABLE_ELECTRONIC_DEVICE_COVER",
        (699, 2499),
    ),
    # TV & Home Appliances (19)
    rule(
        "TV & Home Appliances",
        "Small Appliances",
        "fan",
        6,
        "ELECTRIC_FAN",
        (2499, 9999),
    ),
    rule(
        "TV & Home Appliances",
        "Small Appliances",
        "appliance",
        6,
        "KITCHEN",
        (1999, 9999),
        match=APPLIANCE,
        exclude=COOKWARE,
    ),
    rule(
        "TV & Home Appliances",
        "Large Appliances",
        "ac",
        3,
        "AIR_CONDITIONER",
        (54999, 94999),
        bulky=True,
    ),
    rule(
        "TV & Home Appliances",
        "TV Accessories",
        "tv_mount",
        4,
        "FLAT_SCREEN_DISPLAY_MOUNT",
        (1499, 6999),
    ),
    # Health & Beauty (34)
    rule(
        "Health & Beauty",
        "Skin Care",
        "facewash",
        6,
        "SKIN_CLEANING_AGENT BEAUTY",
        (199, 899),
        match=r"face ?wash|cleanser|facial|scrub",
        exclude=r"acne|benzoyl|peroxide|salicylic",
    ),
    rule(
        "Health & Beauty",
        "Skin Care",
        "cream",
        6,
        "SKIN_MOISTURIZER BEAUTY",
        (249, 1299),
        match=r"moistur|lotion|cream|body butter",
        exclude=r"acne|benzoyl|baby|hair",
    ),
    rule("Health & Beauty", "Skin Care", "sunscreen", 3, "SUNSCREEN", (399, 1199)),
    rule(
        "Health & Beauty",
        "Hair & Bath",
        "shampoo",
        7,
        "SHAMPOO BEAUTY SKIN_CLEANING_AGENT",
        (199, 899),
        match=r"shampoo|conditioner|body wash|shower gel|hand ?wash|soap|hair cream",
        exclude=r"baby",
    ),
    rule(
        "Health & Beauty",
        "Makeup & Fragrance",
        "deodorant",
        5,
        "BEAUTY HEALTH_PERSONAL_CARE",
        (249, 999),
        match=r"deodorant|body spray|perfume|fragrance",
        exclude=r"freshener|room|car\b|naphthalene|incense|moth",
    ),
    rule(
        "Health & Beauty",
        "Makeup & Fragrance",
        "cosmetic_bag",
        3,
        "COSMETIC_CASE",
        (399, 1499),
        exclude=r"packing cube",
    ),
    rule(
        "Health & Beauty",
        "Oral Care",
        "oral_care",
        4,
        "MOUTHWASH HEALTH_PERSONAL_CARE",
        (149, 699),
        match=r"mouthwash|toothbrush|floss|toothpaste",
    ),
    # Babies & Toys (23)
    rule("Babies & Toys", "Baby Care", "baby_care", 10, "BABY_PRODUCT", (299, 2499)),
    rule(
        "Babies & Toys",
        "Diapering",
        "diaper",
        3,
        "SKIN_CLEANING_WIPE",
        (149, 599),
        match=r"baby|mama bear",
    ),
    rule("Babies & Toys", "Toys", "toy", 10, "TOY_FIGURE", (499, 1999)),
    # Groceries & Pets (58)
    rule("Groceries & Pets", "Staples", "lentils", 10, "LEGUME", (149, 699)),
    rule("Groceries & Pets", "Spices & Masala", "spices", 10, "HERB", (99, 499)),
    rule("Groceries & Pets", "Staples", "sugar", 3, "SUGAR", (129, 499)),
    rule("Groceries & Pets", "Staples", "oil", 4, "EDIBLE_OIL_VEGETABLE", (299, 1899)),
    rule(
        "Groceries & Pets",
        "Beverages",
        "tea",
        5,
        "TEA",
        (249, 1299),
        match=r"\btea\b|chai|matcha",
    ),
    rule(
        "Groceries & Pets",
        "Beverages",
        "coffee",
        4,
        "COFFEE",
        (399, 1799),
        match=r"coffee|caff|espresso|roast",
        exclude=r"k-?cup|pods?\b|capsules?",
    ),
    rule(
        "Groceries & Pets",
        "Noodles & Snacks",
        "snacks",
        14,
        "SNACK_MIX SNACK_CHIP_AND_CRISP NOODLE BREAKFAST_CEREAL GROCERY FRUIT",
        (149, 1299),
        match=r"granola|almond|cashew|walnut|raisin|dried|trail mix|oats|muesli|peanut|pistachio|"
        r"dates|crackers|pasta|noodle|cereal|chips|crisps|mix|kaju|kishmish|anjeer|fig|apricot",
    ),
    rule("Groceries & Pets", "Pet Supplies", "pet", 8, "PET_SUPPLIES", (499, 7999)),
    # Home & Lifestyle (138)
    rule(
        "Home & Lifestyle", "Furniture", "sofa", 5, "SOFA", (34999, 109999), bulky=True
    ),
    rule(
        "Home & Lifestyle",
        "Furniture",
        "chair",
        6,
        "CHAIR",
        (4999, 24999),
        bulky=True,
        exclude=r"camping|folding|suction",
    ),
    rule(
        "Home & Lifestyle",
        "Furniture",
        "stool",
        2,
        "STOOL_SEATING",
        (2999, 11999),
        bulky=True,
    ),
    rule(
        "Home & Lifestyle", "Furniture", "bean_bag", 3, "BEAN_BAG_CHAIR", (2499, 6999)
    ),
    rule(
        "Home & Lifestyle", "Furniture", "table", 5, "TABLE", (5999, 39999), bulky=True
    ),
    rule("Home & Lifestyle", "Furniture", "desk", 3, "DESK", (8999, 29999), bulky=True),
    rule(
        "Home & Lifestyle", "Furniture", "shelf", 4, "SHELF", (2499, 14999), bulky=True
    ),
    rule(
        "Home & Lifestyle",
        "Furniture",
        "cabinet",
        3,
        "CABINET DRESSER",
        (7999, 34999),
        bulky=True,
    ),
    rule(
        "Home & Lifestyle",
        "Furniture",
        "ottoman",
        3,
        "OTTOMAN BENCH",
        (3999, 14999),
        bulky=True,
    ),
    rule(
        "Home & Lifestyle",
        "Furniture",
        "bed",
        3,
        "BED BED_FRAME HEADBOARD",
        (14999, 69999),
        bulky=True,
    ),
    rule(
        "Home & Lifestyle",
        "Lighting & Decor",
        "lamp",
        6,
        "LAMP HOME_LIGHTING_AND_LAMPS",
        (1999, 9999),
    ),
    rule(
        "Home & Lifestyle",
        "Lighting & Decor",
        "lamp",
        3,
        "LIGHT_FIXTURE",
        (3499, 14999),
    ),
    rule(
        "Home & Lifestyle",
        "Lighting & Decor",
        "bulb",
        4,
        "LIGHT_BULB STRING_LIGHT",
        (199, 1499),
    ),
    rule(
        "Home & Lifestyle", "Lighting & Decor", "wall_art", 4, "WALL_ART", (1999, 8999)
    ),
    rule("Home & Lifestyle", "Lighting & Decor", "rug", 5, "RUG", (2999, 19999)),
    rule(
        "Home & Lifestyle",
        "Lighting & Decor",
        "mirror",
        2,
        "HOME_MIRROR",
        (2999, 12999),
        bulky=True,
    ),
    rule(
        "Home & Lifestyle",
        "Lighting & Decor",
        "planter",
        4,
        "VASE PLANTER",
        (799, 3999),
    ),
    rule("Home & Lifestyle", "Lighting & Decor", "clock", 4, "CLOCK", (599, 2499)),
    rule("Home & Lifestyle", "Lighting & Decor", "candle", 2, "CANDLE", (299, 999)),
    rule("Home & Lifestyle", "Lighting & Decor", "cushion", 3, "PILLOW", (899, 2999)),
    rule(
        "Home & Lifestyle",
        "Lighting & Decor",
        "frame",
        3,
        "HOME",
        (499, 2499),
        match=r"photo frame|picture frame|\bframe\b",
    ),
    rule(
        "Home & Lifestyle",
        "Kitchen",
        "cookware",
        8,
        "SAUTE_FRY_PAN DUTCH_OVENS KITCHEN",
        (899, 5999),
        match=COOKWARE,
        exclude=APPLIANCE,
    ),
    rule(
        "Home & Lifestyle",
        "Kitchen",
        "kitchen_tool",
        6,
        "KITCHEN",
        (299, 2999),
        exclude=APPLIANCE + "|" + COOKWARE + r"|collection|garbage|trash",
    ),
    rule("Home & Lifestyle", "Kitchen", "jar", 4, "JAR", (299, 1299)),
    rule("Home & Lifestyle", "Kitchen", "cup", 3, "DRINKING_CUP", (299, 1499)),
    rule(
        "Home & Lifestyle",
        "Kitchen",
        "cutlery",
        4,
        "FLATWARE DISHWARE_PLATE DISHWARE_PLACE_SETTING",
        (599, 3499),
    ),
    rule(
        "Home & Lifestyle",
        "Kitchen",
        "foil",
        2,
        "HEALTH_PERSONAL_CARE",
        (149, 499),
        match=r"alumin(i)?um foil|cling|food wrap",
    ),
    rule(
        "Home & Lifestyle",
        "Bedding",
        "bedding",
        9,
        "HOME_BED_AND_BATH HOME FLAT_SHEET",
        (999, 5999),
        match=r"comforter|blanket|throw|bedsheet|bed sheet|sheet set|duvet|quilt|"
        r"dohar|pillow cover",
    ),
    rule(
        "Home & Lifestyle",
        "Curtains & Towels",
        "curtain",
        2,
        "HOME_BED_AND_BATH HOME",
        (699, 2499),
        match=r"curtain",
    ),
    rule(
        "Home & Lifestyle",
        "Curtains & Towels",
        "towel",
        2,
        "HOME_BED_AND_BATH HOME",
        (399, 1499),
        match=r"towel",
        exclude=r"curtain|towel (rack|bar|ring|holder|hook|stand)",
    ),
    rule(
        "Home & Lifestyle",
        "Storage & Cleaning",
        "storage",
        6,
        "STORAGE_BOX BASKET STORAGE_BAG CLOTHES_HANGER CLOTHES_RACK HOME",
        (499, 3999),
        match=r"storage|organi[sz]er|\bbox\b|basket|hanger|rack|\bbin\b",
    ),
    rule(
        "Home & Lifestyle",
        "Storage & Cleaning",
        "cleaner",
        7,
        "CLEANING_AGENT LAUNDRY_DETERGENT HEALTH_PERSONAL_CARE JANITORIAL_SUPPLY",
        (149, 999),
        match=r"cleaner|detergent|disinfect|dish ?wash|freshener|\bmop\b|toilet|floor|laundry",
    ),
    rule(
        "Home & Lifestyle",
        "Storage & Cleaning",
        "trash",
        2,
        "TRASH_CAN WASTE_BAG KITCHEN",
        (199, 2999),
        match=r"trash|garbage|dustbin|waste|liner",
        exclude=r"\bdog\b|\bpet\b",
    ),
    rule(
        "Home & Lifestyle",
        "Tools & Hardware",
        "tools",
        6,
        "TOOLS WRENCH LOCK HARDWARE",
        (399, 4999),
        exclude=r"\bmop\b",
    ),
    # Women's Fashion (36)
    rule(
        "Women's Fashion",
        "Bags & Footwear",
        "shoes",
        12,
        "SHOES TECHNICAL_SPORT_SHOE",
        (1499, 5999),
        match=WOMEN,
        exclude=MEN + "|" + KIDS,
    ),
    rule(
        "Women's Fashion",
        "Bags & Footwear",
        "sandal",
        6,
        "SANDAL SHOES",
        (999, 3999),
        match=r"(sandal|slipper|flip|slide|chappal|flats?\b).*("
        + WOMEN
        + r")|("
        + WOMEN
        + r").*(sandal|slipper|flip|slide|chappal|flats?\b)",
        exclude=MEN + "|" + KIDS,
    ),
    rule(
        "Women's Fashion",
        "Bags & Footwear",
        "boot",
        4,
        "BOOT",
        (2999, 7999),
        match=WOMEN,
        exclude=MEN + "|" + KIDS,
    ),
    rule(
        "Women's Fashion",
        "Bags & Footwear",
        "handbag",
        14,
        "HANDBAG",
        (1299, 4999),
        match=WOMEN + r"|handbag|sling|clutch|tote|shoulder",
        exclude=r"laptop|diaper|messenger",
    ),
    # Men's Fashion (32)
    rule(
        "Men's Fashion",
        "Footwear",
        "shoes",
        16,
        "SHOES TECHNICAL_SPORT_SHOE",
        (1499, 6999),
        match=MEN,
        exclude=WOMEN + "|" + KIDS,
    ),
    rule(
        "Men's Fashion",
        "Footwear",
        "sandal",
        6,
        "SANDAL SHOES",
        (799, 2999),
        match=r"(sandal|slipper|flip|slide|chappal).*("
        + MEN
        + r")|("
        + MEN
        + r").*(sandal|slipper|flip|slide|chappal)",
        exclude=WOMEN + "|" + KIDS,
    ),
    rule(
        "Men's Fashion",
        "Footwear",
        "boot",
        4,
        "BOOT",
        (2999, 8999),
        match=MEN,
        exclude=WOMEN + "|" + KIDS,
    ),
    rule(
        "Men's Fashion",
        "Accessories",
        "belt_hat",
        6,
        "ACCESSORY HAT",
        (599, 1999),
        match=r"\bbelt\b|\bhat\b|\bcap\b|beanie",
        exclude=WOMEN + "|" + KIDS,
    ),
    # Watches, Bags & Jewellery (42)
    rule(
        "Watches, Bags & Jewellery",
        "Eyewear & Jewellery",
        "jewellery",
        12,
        "FINENECKLACEBRACELETANKLET FINEEARRING FINERING",
        (2499, 14999),
    ),
    rule(
        "Watches, Bags & Jewellery",
        "Eyewear & Jewellery",
        "jewellery",
        4,
        "NECKLACE EARRING BRACELET RING",
        (499, 1999),
    ),
    rule(
        "Watches, Bags & Jewellery",
        "Eyewear & Jewellery",
        "sunglasses",
        4,
        "EYEWEAR",
        (999, 3499),
    ),
    rule(
        "Watches, Bags & Jewellery",
        "Bags & Travel",
        "suitcase",
        8,
        "SUITCASE LUGGAGE",
        (4999, 14999),
    ),
    rule(
        "Watches, Bags & Jewellery",
        "Bags & Travel",
        "backpack",
        6,
        "BACKPACK",
        (1499, 4999),
    ),
    rule(
        "Watches, Bags & Jewellery", "Bags & Travel", "wallet", 6, "WALLET", (699, 2499)
    ),
    rule(
        "Watches, Bags & Jewellery",
        "Bags & Travel",
        "umbrella",
        2,
        "UMBRELLA",
        (499, 1499),
    ),
    # Sports & Outdoor (25)
    rule(
        "Sports & Outdoor",
        "Fitness",
        "fitness",
        8,
        "SPORTING_GOODS",
        (999, 7999),
        match=r"exercise|fitness|yoga|strength|dumbbell|kettlebell|weight|roller|resistance",
    ),
    rule("Sports & Outdoor", "Fitness", "yoga_mat", 4, "EXERCISE_MAT", (999, 2999)),
    rule(
        "Sports & Outdoor",
        "Team Sports",
        "ball",
        8,
        "SPORTING_GOODS RECREATION_BALL",
        (599, 2999),
        match=r"football|cricket|rugby|basketball|volleyball|badminton|\bballs?\b",
    ),
    rule(
        "Sports & Outdoor",
        "Outdoor & Camping",
        "camping",
        5,
        "FREESTANDING_SHELTER OUTDOOR_LIVING",
        (2999, 24999),
        match=r"tent|hammock|camping|canopy|folding chair",
        exclude=r"grill|gas|pressure washer|dining|wicker",
    ),
    # Automotive & Motorbike (11)
    rule(
        "Automotive & Motorbike",
        "Car",
        "car_accessory",
        8,
        "AUTO_ACCESSORY",
        (499, 4999),
        match=r"\bcar\b|seat|steering|dashboard|windshield|tyre inflator|vacuum|cover|mount",
        exclude=r"motor oil|clamp meter|cart\b|motorcycle|stool",
    ),
    rule(
        "Automotive & Motorbike",
        "Motorbike",
        "bike_accessory",
        3,
        "AUTO_ACCESSORY",
        (1499, 5999),
        match=r"motorcycle|motorbike|scooter|bike",
        exclude=r"cleaner|foam",
    ),
    # Books & Stationery (26)
    rule(
        "Books & Stationery",
        "Stationery",
        "stationery",
        26,
        "OFFICE_PRODUCTS WRITING_INSTRUMENT FILE_FOLDER STORAGE_BINDER LABEL ENVELOPE "
        "PRINT_COPY_PAPER PAPER_PRODUCT TEACHING_EQUIPMENT",
        (149, 2999),
        exclude=r"stretch wrap|wall grid|shipping|mailer",
    ),
]

DOMAIN_RANK = {"amazon.in": 0, "amazon.com": 1}
ENGLISH_DOMAINS = {
    "amazon.in",
    "amazon.com",
    "amazon.co.uk",
    "amazon.ca",
    "amazon.com.au",
    "amazon.sg",
    "amazon.ae",
}
SKIP = re.compile(
    r"\b(renewed|refurbished|vitamins?|supplements?|gummies|capsules|softgels|medications?|"
    r"antacid|ibuprofen|acetaminophen|nicotine|condoms?|lubricant|cbd|wine|beer|whisk(e)?y|vodka|"
    r"frozen|refrigerated|fresh|sandwich|cheese|yogh?urt|chicken|beef|pork|salmon|tuna|"
    r"natural gas|propane|replacement|swatch)\b",
    re.IGNORECASE,
)
DROP_BULLET = re.compile(
    r"amazon|warrant|guarantee|\breturns?\b|refund|frustration|\bprime\b|customer (service|"
    r"support)|satisfaction|prop 65|california",
    re.IGNORECASE,
)
UNIT = re.compile(
    r"\b(pack|set|count|pcs|pieces?|ml|ltr|litres?|liters?|kg|g|gm|grams?|oz|ounces?|inch(es)?|"
    r"cm|mm|watts?|w|gsm|seater|shelf|shelves|tier|drawers?|cups?|quarts?|qt|tb|gb|mah)\b",
    re.IGNORECASE,
)
BRAND_SKIP = re.compile(
    r"whole foods|^365\b|amazon ?fresh|^unknown$|^fresh\b", re.IGNORECASE
)
JUNK_VALUE = {
    "other",
    "others",
    "multi",
    "na",
    "n/a",
    "not applicable",
    "none",
    "unknown",
}
# Amazon's own lines often list "Amazon Basics" as the brand of a Rivet or Stone & Beam item.
KNOWN_BRANDS = [
    "Stone & Beam",
    "Stone and Beam",
    "Ravenna Home",
    "Rivet",
    "Pinzon",
    "Solimo",
    "Symbol",
    "Eono",
    "Movian",
    "Strathwood",
    "Amazon Essentials",
    "Goodthreads",
    "Mama Bear",
    "Presto!",
]
BRAND_CANON = {
    "solimo": "Solimo",
    "eono": "Eono",
    "umi": "UMI",
    "umi.": "UMI",
    "jam and honey": "Jam & Honey",
    "jam & honey": "Jam & Honey",
    "presto": "Presto!",
    "presto!": "Presto!",
    "amazon collection": "Amazon Collection",
}


def en(field) -> str | None:
    for item in field or []:
        if str(item.get("language_tag", "")).startswith("en") and item.get("value"):
            return str(item["value"]).strip()
    return None


def clean_brand(raw: str) -> str | None:
    b = html.unescape(raw).replace("+", " ").strip()
    b = re.sub(r"^amazon\s*brand\s*[-–—]?\s*", "", b, flags=re.IGNORECASE)
    b = re.sub(r"^brand\s*[-–—]\s*", "", b, flags=re.IGNORECASE)
    b = re.sub(r"\s+by amazon(\.com)?$", "", b, flags=re.IGNORECASE)
    b = re.sub(r"\s+(licensing|b2b)$", "", b, flags=re.IGNORECASE)
    low = b.lower()
    if low.replace(" ", "") in ("amazonbasics", "amazonbasic"):
        return "Amazon Basics"
    if low.replace(" ", "") == "amazoncommercial":
        return "Amazon Commercial"
    if low in BRAND_CANON:
        return BRAND_CANON[low]
    if (
        not b
        or b in ("?", "-")
        or low in ("generic", "unbranded")
        or BRAND_SKIP.search(b)
    ):
        return None
    return b.title() if b.isupper() and len(b) > 4 else b


MODEL_CODE = re.compile(
    r"\(?\b(?:\w*_\w*|[A-Z0-9]{2,}(?:-[A-Z0-9]+)+|[A-Z]{3,}\d{2,}[A-Z0-9]*)\b\)?"
)


def strip_model_codes(text: str) -> str:
    """Drop catalogue codes such as SYA_belfit_20, BP-09LT1-01 or ABSFB001, keep USB-C or 4K."""

    def drop(m: re.Match[str]) -> str:
        token = m.group(0).strip("()")
        has_digit, has_alpha = (
            any(ch.isdigit() for ch in token),
            any(ch.isalpha() for ch in token),
        )
        return (
            ""
            if "_" in token or (has_digit and has_alpha and len(token) >= 6)
            else m.group(0)
        )

    return MODEL_CODE.sub(drop, text)


def clean_title(name: str, raw_brand: str, brand: str, kind: str) -> tuple[str, str]:
    """Returns (title, brand); the brand changes when the name starts with a better-known line."""
    footwear = kind in ("shoes", "sandal", "boot")
    fashion = footwear or kind in ("handbag", "belt_hat", "wallet", "backpack")
    t = html.unescape(name)
    t = re.sub(r"\((renewed|refurbished)\)", "", t, flags=re.IGNORECASE)
    t = re.sub(r",?\s*amazon exclusive", "", t, flags=re.IGNORECASE)
    prefixes = sorted(
        {
            raw_brand,
            brand,
            "Amazon Brand",
            "AmazonBasics",
            "Amazon Basics",
            "AmazonCommercial",
            "Brand",
        },
        key=len,
        reverse=True,
    )
    changed = True
    while changed:
        changed = False
        for p in prefixes:
            if p and t.lower().startswith(p.lower()):
                t = t[len(p) :].lstrip(" -–—:,")
                changed = True
    for known in KNOWN_BRANDS:
        if t.lower().startswith(known.lower() + " "):
            brand = "Stone & Beam" if known == "Stone and Beam" else known
            t = t[len(known) :].lstrip(" -–—:,")
            break
    if t.lower().startswith(brand.lower() + " "):  # "Symactive Symactive Gym Gloves"
        t = t[len(brand) :].lstrip(" -–—:,")
    if footwear:  # sizes first, so "Sneakers-7 (AZ-YS-190 B)" loses its whole tail
        t = re.sub(r"-\d+(\.\d+)?\s*\(.*$", "", t)
    t = strip_model_codes(t)
    t = re.sub(r"\s*-?\s*packaging may vary", "", t, flags=re.IGNORECASE)
    t = re.sub(
        r"(?:3D|UV) Printed (Hard|Soft) Back Case Mobile Cover", r"\1 Back Cover", t
    )
    parts = [s.strip() for s in t.split(",") if s.strip()]
    head, rest_parts = (parts[0], parts[1:]) if parts else (t, [])
    while (
        len(head.split()) < 3 and rest_parts
    ):  # "Heavy-Duty, Tilting TV Wall Mount ..."
        head = f"{head}, {rest_parts.pop(0)}"
    keep = (
        []
        if footwear
        else [s for s in rest_parts if UNIT.search(s) and len(s) <= 30][:2]
    )
    out = ", ".join([head, *keep])
    if footwear:
        out = re.sub(
            r"[-\s(]*\d+(\.\d+)?\s*(medium|wide|narrow)?\s*(uk|us|eu)\b.*$",
            "",
            out,
            flags=re.IGNORECASE,
        )
        out = re.sub(r"\s+(uk|us|eu)\s*\d+(\.\d+)?\b.*$", "", out, flags=re.IGNORECASE)
        out = re.sub(r"-\d+(\.\d+)?\s*(\(.*)?$", "", out)
    if fashion:
        out = re.sub(r"\s*\([^()\d]{1,25}\)", "", out)  # "(Black)", "(Brown)"
    out = re.sub(
        r"\s*\((?=[^()]*[a-z])[^()\d]{1,25}\)\s*$", "", out, flags=re.IGNORECASE
    )
    out = re.sub(r"\(\s*\)", "", out)
    out = re.sub(r"\s+", " ", out).strip(" -–—,")
    if len(out) > 90:
        out = out[:90].rsplit(" ", 1)[0].rstrip(" -–—,(&")
    if out.count("(") > out.count(")"):
        out = out[: out.rfind("(")].rstrip(" -–—,")
    out = re.sub(
        r"\b(\w[\w’']*(?: \w[\w’']*){0,3})[ ,]+\1\b", r"\1", out, flags=re.IGNORECASE
    )
    while out.count(")") > out.count("("):
        out = re.sub(r"\s*[^()]{0,8}\)(?!.*\))", "", out, count=1)
    dangling = re.compile(
        r"\s+(compatible with|compatible|with|for|and|or|&|-|\|)$", re.IGNORECASE
    )
    while dangling.search(out):
        out = dangling.sub("", out)
    return f"{brand} {out}", brand


def clean_bullets(listing: dict) -> list[str]:
    out: list[str] = []
    for item in listing.get("bullet_point") or []:
        if not str(item.get("language_tag", "")).startswith("en"):
            continue
        text = re.sub(r"<[^>]+>", " ", html.unescape(str(item.get("value", ""))))
        text = re.sub(r"\s+", " ", text).strip(" -•*·")
        if len(text) < 12 or DROP_BULLET.search(text):
            continue
        if text.isupper():
            text = text.capitalize()
        if len(text) > 240:
            cut = text[:240]
            stop = cut.rfind(". ")
            text = (
                cut[: stop + 1]
                if stop > 120
                else cut.rsplit(" ", 1)[0].rstrip(",;:") + "…"
            )
        if text not in out:
            out.append(text)
        if len(out) == 5:
            break
    return out


def short_value(value: str | None) -> str | None:
    if not value:
        return None
    v = re.sub(r"\s+", " ", html.unescape(value)).strip(" ,;")
    if not v or len(v) > 40 or not re.search(r"[A-Za-z]", v) or v.lower() in JUNK_VALUE:
        return None
    return v[0].upper() + v[1:] if v.islower() else v


def slugify(text: str) -> str:
    """Same rule as scripts/import_catalogue.py."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def stable_order(key: str) -> str:
    return hashlib.sha256(f"{SEED}-{key}".encode()).hexdigest()


# Price hints (demo assumptions, NPR): the first pattern found in the title sets the band. A hint
# may be limited to some product groups. PER_UNIT bands are per piece and get the pack multiplier;
# PER_SET bands price the whole listing.
PER_UNIT, PER_SET = True, False
ELEC = frozenset(
    "phone_case screen_guard headphone speaker charger battery computer_acc "
    "laptop_sleeve".split()
)
APPL = frozenset("fan appliance ac tv_mount".split())
FURN = frozenset(
    "sofa chair stool bean_bag table desk shelf cabinet ottoman bed".split()
)
KITCHEN = frozenset("cookware kitchen_tool jar cup cutlery foil".split())
DECOR = frozenset(
    "lamp bulb wall_art rug mirror planter clock candle cushion frame".split()
)
SPORT = frozenset("fitness yoga_mat ball camping".split())
STATIONERY = frozenset({"stationery"})
JEWELLERY = frozenset({"jewellery"})
PETS = frozenset({"pet"})
TOOLS = frozenset({"tools"})
TOYS = frozenset({"toy"})
PRICE_HINTS: list[tuple[str, int, int, bool, frozenset[str] | None]] = [
    # Electronics
    (r"tempered glass|screen protector", 249, 599, PER_UNIT, None),
    (r"mobile cover|back case", 299, 699, PER_UNIT, None),
    (r"wireless charger|charger pad", 1299, 2499, PER_UNIT, None),
    (r"battery charger", 1299, 2999, PER_SET, None),
    (r"batteries", 40, 120, PER_UNIT, None),
    (r"\bhub\b|docking|\bdock\b", 1499, 4499, PER_UNIT, ELEC),
    (r"\bswitch\b", 999, 2499, PER_UNIT, ELEC),
    (r"cable|adapter|converter|splitter", 349, 1299, PER_UNIT, ELEC),
    (r"keyboard", 999, 3499, PER_SET, ELEC),
    (r"\bmouse\b", 599, 1999, PER_UNIT, ELEC),
    (r"party speaker", 7999, 14999, PER_UNIT, None),
    (r"bookshelf speakers", 6999, 12999, PER_SET, None),
    (r"computer speakers", 1499, 3499, PER_SET, None),
    (r"speaker cover", 699, 1499, PER_UNIT, None),
    (r"speaker", 1499, 3999, PER_UNIT, ELEC),
    (r"headphones|headset|earphones", 799, 3999, PER_UNIT, None),
    (r"\bstand\b", 999, 2999, PER_UNIT, ELEC),
    (r"\bcase\b|\bbag\b|\bcover\b|sleeve|pouch", 699, 2499, PER_UNIT, ELEC),
    # Appliances
    (r"split ac|inverter", 69999, 99999, PER_UNIT, APPL),
    (r"window ac", 49999, 64999, PER_UNIT, APPL),
    (r"ceiling fan", 3499, 6999, PER_UNIT, APPL),
    (r"\bfan\b", 2499, 5999, PER_UNIT, APPL),
    (r"rice cooker", 2999, 5999, PER_UNIT, APPL),
    (r"air fryer", 6999, 11999, PER_UNIT, APPL),
    (r"toaster", 2499, 4499, PER_UNIT, APPL),
    (r"blender|mixer|grinder|chopper", 2499, 5999, PER_UNIT, APPL),
    (r"heater", 2999, 6999, PER_UNIT, APPL),
    (r"induction|cooktop", 3999, 7999, PER_UNIT, APPL),
    (r"kettle", 1499, 3499, PER_UNIT, APPL),
    (r"trolley", 6999, 12999, PER_UNIT, APPL),
    (r"\bmount\b", 1499, 4999, PER_UNIT, APPL),
    # Health and beauty, baby, toys
    (r"baby (shampoo|lotion|cream|oil|massage|wash)", 349, 799, PER_UNIT, None),
    (r"combo", 999, 1999, PER_SET, None),
    (r"hand ?wash", 199, 449, PER_UNIT, None),
    (r"shampoo|conditioner", 299, 799, PER_UNIT, None),
    (r"shower gel|body wash", 299, 699, PER_UNIT, None),
    (r"bathing bar|\bsoap\b", 60, 150, PER_UNIT, None),
    (r"face ?wash|cleanser", 199, 549, PER_UNIT, None),
    (r"hair cream", 199, 449, PER_UNIT, None),
    (r"sunscreen", 499, 1299, PER_UNIT, None),
    (r"body butter|lotion|\bcream\b|moisturi", 299, 799, PER_UNIT, None),
    (r"\bwipes\b", 149, 399, PER_UNIT, None),
    (r"deodorant|body spray", 249, 499, PER_UNIT, None),
    (r"mouthwash|mouth rinse|fluoride rinse", 249, 599, PER_UNIT, None),
    (r"air freshener", 199, 499, PER_UNIT, None),
    (r"toiletr|cosmetic|lingerie|ligerie", 699, 1999, PER_UNIT, None),
    (
        r"suction|\bplate\b|\bbowl\b|sipper",
        349,
        899,
        PER_UNIT,
        frozenset({"baby_care", "cup"}),
    ),
    (r"bedding set|baby carrier", 1499, 2999, PER_UNIT, None),
    (r"dry sheet", 499, 999, PER_UNIT, None),
    (r"3\.5 feet|standing", 2499, 3999, PER_UNIT, TOYS),
    (r".", 499, 1499, PER_UNIT, TOYS),
    # Pets
    (r"cage|crate|kennel|\bpen\b|fence|condo|cat tree", 3999, 9999, PER_UNIT, PETS),
    (r"carrier|transport", 2499, 5999, PER_UNIT, PETS),
    (r".", 699, 2499, PER_UNIT, PETS),
    # Furniture
    (r"3 seater|three seater", 64999, 109999, PER_UNIT, FURN),
    (r"2 seater|two seater", 44999, 79999, PER_UNIT, FURN),
    (r"1 seater|single seater|recliner|armchair", 18999, 39999, PER_UNIT, FURN),
    (r"\bsofa\b|sectional|loveseat", 39999, 89999, PER_UNIT, FURN),
    (r"bed ?side|nightstand|end table|side table", 4999, 9999, PER_UNIT, FURN),
    (r"queen|king size|\bbed\b|headboard", 24999, 59999, PER_UNIT, FURN),
    (r"wardrobe", 24999, 44999, PER_UNIT, FURN),
    (r"tv cabinet|tv unit", 12999, 24999, PER_UNIT, FURN),
    (r"coffee table", 5999, 14999, PER_UNIT, FURN),
    (r"dining table", 19999, 44999, PER_UNIT, FURN),
    (r"dining chair", 5999, 11999, PER_UNIT, FURN),
    (r"computer table|\bdesk\b", 6999, 17999, PER_UNIT, FURN),
    (r"bar stool|counter stool", 5999, 12999, PER_UNIT, FURN),
    (r"\bstool\b", 2499, 6999, PER_UNIT, FURN),
    (r"bean bag", 999, 2499, PER_UNIT, FURN),
    (r"ottoman|pouf|bench", 4999, 14999, PER_UNIT, FURN),
    (r"resin chair|stack", 999, 1999, PER_UNIT, FURN),
    (r"dresser|cabinet|\bchest\b", 9999, 29999, PER_UNIT, FURN),
    (r"organi[sz]er", 2499, 7999, PER_UNIT, FURN),
    (r"bookcase|shelf|shelving|\brack\b", 3499, 9999, PER_UNIT, FURN),
    (r"\bchairs?\b", 6999, 19999, PER_UNIT, FURN),
    (r"\btables?\b", 5999, 19999, PER_UNIT, FURN),
    # Decor and lighting
    (r"chandelier|pendant|sconce|ceiling light", 3999, 12999, PER_UNIT, DECOR),
    (r"\blamps?\b", 2499, 6999, PER_UNIT, DECOR),
    (r"rope light|string light", 699, 1999, PER_UNIT, DECOR),
    (r"smart light", 1299, 2499, PER_UNIT, DECOR),
    (r"\bbulbs?\b", 149, 349, PER_UNIT, DECOR),
    (r"clock", 699, 1999, PER_UNIT, DECOR),
    (r"candles?\b", 99, 349, PER_UNIT, DECOR),
    (r"\brug\b|carpet", 3999, 14999, PER_UNIT, DECOR),
    (r"mirror", 3999, 9999, PER_UNIT, DECOR),
    (r"planter|\bvase\b", 699, 2499, PER_UNIT, DECOR),
    (
        r"canvas|\bprint\b|wall art|framed|wall decor|reprint",
        2499,
        7999,
        PER_UNIT,
        DECOR,
    ),
    (r"pillow|cushion", 799, 1999, PER_UNIT, DECOR),
    (r"frames?\b|collage", 499, 1499, PER_UNIT, DECOR),
    # Kitchen
    (r"dinnerware", 1999, 4999, PER_SET, KITCHEN),
    (r"flatware|cutlery", 999, 3499, PER_SET, KITCHEN),
    (r"fork set|spoon set|knife set", 499, 1299, PER_SET, KITCHEN),
    (r"paper cup", 3, 6, PER_UNIT, KITCHEN),
    (r"travel mug|vacuum insulated|flask", 999, 2499, PER_UNIT, KITCHEN),
    (r"\bmugs?\b|\bcups?\b|tumbler|\bglass(es)?\b", 249, 699, PER_UNIT, KITCHEN),
    (r"cookware set", 3999, 8999, PER_SET, KITCHEN),
    (r"casseroles? set|roti basket", 1499, 2999, PER_SET, KITCHEN),
    (r"casserole", 999, 2499, PER_UNIT, KITCHEN),
    (
        r"\bpan\b|saucepan|saute|sautee|\bwok\b|kadhai|kadai|tawa|appam|paniyar",
        999,
        3499,
        PER_UNIT,
        KITCHEN,
    ),
    (r"container|\bjars?\b|canister", 199, 599, PER_UNIT, KITCHEN),
    (r"peeler|grater|ladle|spatula|whisk|tongs", 149, 499, PER_UNIT, KITCHEN),
    (r"alumin(i)?um foil|cling", 149, 449, PER_UNIT, KITCHEN),
    # Bedding and furnishing
    (r"sham\b|pillowcase|pillow cover", 499, 1299, PER_UNIT, None),
    (r"comforter|quilt", 1999, 4999, PER_UNIT, None),
    (r"duvet", 2999, 5999, PER_UNIT, None),
    (r"sheet set|flat sheet|bedsheet|bed sheet", 1499, 3999, PER_UNIT, None),
    (r"blanket|\bthrow\b", 1499, 3999, PER_UNIT, None),
    (r"curtain", 699, 1799, PER_UNIT, None),
    (r"towel set|\b\d+[- ]piece", 1499, 3999, PER_SET, frozenset({"towel"})),
    (r"towel", 399, 1299, PER_UNIT, None),
    # Storage and cleaning, tools
    (r"floor cleaner|dish ?wash|cleaner|disinfect", 199, 499, PER_UNIT, None),
    (r"toilet paper|tissue", 399, 899, PER_SET, None),
    (r"garbage bags|trash bags", 99, 249, PER_SET, None),
    (r"liner|garbage bag|trash bag", 5, 10, PER_UNIT, None),
    (r"waste bags", 6, 12, PER_UNIT, None),
    (r"naphthalene|moth balls", 99, 249, PER_UNIT, None),
    (r"incense", 99, 299, PER_UNIT, None),
    (r"storage box|\bbaskets?\b|\bbins?\b", 299, 899, PER_UNIT, None),
    (r"ironing board", 2499, 4999, PER_UNIT, None),
    (r"spin mop|\bmop\b", 1499, 3499, PER_UNIT, None),
    (r"hanger", 30, 80, PER_UNIT, None),
    (
        r"jewellery box|jewelry box|travel organi[sz]er|toiletry bag",
        799,
        1799,
        PER_UNIT,
        None,
    ),
    (r"hammer", 499, 1299, PER_UNIT, TOOLS),
    (r"spanner|wrench|screwdriver", 499, 1499, PER_SET, TOOLS),
    (r"glue gun", 599, 1199, PER_UNIT, TOOLS),
    (r"drawer slides", 799, 1999, PER_SET, TOOLS),
    (r"wall plate", 99, 249, PER_UNIT, TOOLS),
    (r"\block\b|padlock", 499, 1499, PER_UNIT, TOOLS),
    # Fashion and bags
    (r"running shoes|sneakers|sports shoes|trainers", 1999, 4999, PER_UNIT, None),
    (r"formal|derby|loafers|boat shoes|oxford|brogue", 2499, 5499, PER_UNIT, None),
    (r"\bboots?\b|chelsea|chukka", 3999, 8999, PER_UNIT, None),
    (r"slippers|flip-flops|flip flops|sliders|slides", 499, 1499, PER_UNIT, None),
    (r"ballet flats|\bflats\b", 1299, 2499, PER_UNIT, None),
    (r"sandals|floaters", 999, 2499, PER_UNIT, None),
    (r"suitcase set|luggage set", 14999, 24999, PER_SET, None),
    (r"check-in|29-inch|spinner|suitcase|luggage", 6999, 14999, PER_UNIT, None),
    (r"\bcabin\b", 5499, 9999, PER_UNIT, None),
    (r"travel pillow|neck pillow|pillow for neck", 699, 1499, PER_UNIT, None),
    (r"umbrella", 499, 1299, PER_UNIT, None),
    (r"laptop backpack|laptop.*backpack", 1999, 3999, PER_UNIT, None),
    (r"backpack|rucksack|weekender", 1499, 3499, PER_UNIT, None),
    (r"handbag|\btote\b", 1999, 4499, PER_UNIT, None),
    (r"sling bag|shoulder bag|clutch|messenger|diaper bag", 1299, 2999, PER_UNIT, None),
    (r"wallet|passport holder|card holder", 999, 2499, PER_UNIT, None),
    (r"\bbelts?\b", 699, 1499, PER_UNIT, None),
    (r"\bcap\b|beanie|\bhat\b", 499, 1299, PER_UNIT, None),
    (r"diamond", 14999, 34999, PER_UNIT, JEWELLERY),
    (r"\b1[04]k\b|\bgold\b", 7999, 24999, PER_UNIT, JEWELLERY),
    (r"sterling silver", 2499, 7999, PER_UNIT, JEWELLERY),
    (r".", 999, 2999, PER_UNIT, JEWELLERY),
    (r"sunglasses", 1299, 2999, PER_UNIT, None),
    # Sports
    (r"exercise bike|treadmill", 14999, 29999, PER_UNIT, SPORT),
    (r"dumbbell", 999, 2499, PER_UNIT, SPORT),
    (r"ankle weight", 1499, 2999, PER_UNIT, SPORT),
    (r"resistance band", 249, 499, PER_UNIT, SPORT),
    (r"\bmat\b", 999, 2499, PER_UNIT, SPORT),
    (r"roller", 999, 1999, PER_UNIT, SPORT),
    (r"gloves", 699, 1499, PER_UNIT, SPORT),
    (r"hand grip", 299, 699, PER_UNIT, SPORT),
    (r"stability|balance", 1499, 2499, PER_UNIT, SPORT),
    (r"wall ball|medicine ball", 2499, 4999, PER_UNIT, SPORT),
    (r"football|volleyball|basketball|rugby|cricket", 799, 2499, PER_UNIT, SPORT),
    (r"canopy", 9999, 19999, PER_UNIT, SPORT),
    (r"swing", 19999, 39999, PER_UNIT, SPORT),
    (r"\btent\b", 4999, 14999, PER_UNIT, SPORT),
    (r"hammock", 1999, 4999, PER_UNIT, SPORT),
    # Car and bike
    (r"tyre inflator|tire inflator", 2999, 5999, PER_UNIT, None),
    (r"duster", 499, 999, PER_UNIT, None),
    (r"seat belt cutter|window hammer", 699, 1299, PER_UNIT, None),
    (r"tank bag|saddle bag", 2999, 6999, PER_UNIT, None),
    (r"seat cover", 2999, 7999, PER_SET, None),
    (r"phone mount|phone holder", 699, 1499, PER_UNIT, None),
    # Stationery
    (r"shredder", 4999, 9999, PER_UNIT, STATIONERY),
    (r"copy paper|copier paper|printer paper", 499, 899, PER_UNIT, STATIONERY),
    (r"filler paper", 79, 149, PER_UNIT, STATIONERY),
    (r"notebook", 99, 199, PER_UNIT, STATIONERY),
    (r"clipboard", 99, 199, PER_UNIT, STATIONERY),
    (r"white ?board", 1499, 3499, PER_UNIT, STATIONERY),
    (r"marker|highlighter|\bpens?\b|pencils?", 149, 449, PER_UNIT, STATIONERY),
    (r"envelope", 30, 99, PER_UNIT, STATIONERY),
    (r"combo board|notice board|cork board", 999, 1999, PER_UNIT, STATIONERY),
    (r"rubber bands", 199, 399, PER_UNIT, STATIONERY),
    (r"organi[sz]er|pen holder|\bdesk\b", 399, 999, PER_UNIT, STATIONERY),
    (r"file|folder|binder|pocket", 99, 399, PER_UNIT, STATIONERY),
]
# Groceries and detergent are priced per kg or litre and scaled by the amount in the name.
PER_KG: list[tuple[str, frozenset[str], int, int, float]] = [
    (r"matcha", frozenset({"tea"}), 8000, 15000, 0.03),
    (r".", frozenset({"tea"}), 500, 1600, 0.25),
    (r".", frozenset({"coffee"}), 1800, 4500, 0.25),
    (r"olive", frozenset({"oil"}), 1600, 2800, 1.0),
    (r".", frozenset({"oil"}), 300, 450, 1.0),
    (r".", frozenset({"sugar"}), 110, 140, 1.0),
    (r".", frozenset({"lentils"}), 160, 320, 1.0),
    (r".", frozenset({"spices"}), 300, 1500, 0.1),
    (r"raisin|kishmish", frozenset({"snacks"}), 600, 1100, 0.25),
    (
        r"pista|walnut|cashew|kaju|almond|pecan|blueberr|cranberr|apricot|dried|nuts|dry fruit",
        frozenset({"snacks"}),
        1200,
        3500,
        0.2,
    ),
    (r"flakes|cereal|muesli|granola|oats", frozenset({"snacks"}), 450, 1100, 0.5),
    (r"pasta|noodle", frozenset({"snacks"}), 300, 600, 0.5),
    (r".", frozenset({"snacks"}), 500, 1500, 0.2),
    (r"detergent", frozenset({"cleaner"}), 150, 280, 1.0),
]
QTY = re.compile(
    r"(\d+(?:\.\d+)?)\s*(kgs?|g|gms?|grams?|ltrs?|litres?|liters?|l|ml|fl\.?\s*oz|oz|ounces?|"
    r"lbs?|pounds?)\b",
    re.IGNORECASE,
)
KG_PER = {
    "kg": 1,
    "g": 0.001,
    "gm": 0.001,
    "gram": 0.001,
    "l": 1,
    "ltr": 1,
    "litre": 1,
    "liter": 1,
    "ml": 0.001,
    "oz": 0.02835,
    "ounce": 0.02835,
    "floz": 0.0296,
    "lb": 0.4536,
    "pound": 0.4536,
}
PACK = re.compile(
    r"pack of (\d+)|\b(\d+)[- ]?pack\b|set of (\d+)|\b(\d+)[- ]?count\b|\b(\d+) rolls\b",
    re.IGNORECASE,
)


def pack_count(text: str, with_count: bool = True) -> int:
    for m in PACK.finditer(text):
        if m.group(4) and not with_count:
            continue
        return max(1, min(int(next(g for g in m.groups() if g)), 100))
    return 1


def quantity_kg(text: str) -> float | None:
    m = QTY.search(text)
    if not m:
        return None
    unit = re.sub(r"[\s.]", "", m.group(2).lower()).rstrip("s") or "g"
    unit = {"gm": "g", "gram": "g", "ltr": "l", "litre": "l", "liter": "l"}.get(
        unit, unit
    )
    return min(max(float(m.group(1)) * KG_PER.get(unit, 0.001), 0.02), 10.0)


def price_for(r: Rule, c: Candidate, title: str, rng: random.Random) -> int:
    """Synthetic NPR price: per-kg rules for groceries, else a title hint, else the rule band."""
    name = f"{title} {c.name}".lower()
    count = pack_count(c.name)
    for pattern, kinds, lo, hi, default_kg in PER_KG:
        if r.kind in kinds and re.search(pattern, name):
            kg = quantity_kg(c.name) or default_kg
            return nice_price(rng.uniform(lo, hi) * kg * count**0.85, rng)
    lo, hi, per_unit = r.band[0], r.band[1], False
    for pattern, h_lo, h_hi, unit, kinds in PRICE_HINTS:
        if (kinds is None or r.kind in kinds) and re.search(pattern, title.lower()):
            lo, hi, per_unit = h_lo, h_hi, unit
            break
    if per_unit and lo >= 50:  # "120 Count" on a mouthwash is not 120 bottles
        count = pack_count(c.name, with_count=False)
    x = math.exp(rng.uniform(math.log(lo), math.log(hi)))
    if per_unit and count > 1:
        x *= count**0.85
    return nice_price(max(x, 49), rng)


def nice_price(x: float, rng: random.Random) -> int:
    step = 10 if x < 1000 else 50 if x < 10000 else 500
    p = max(step, int(round(x / step)) * step)
    return p - 1 if rng.random() < 0.7 else p


def build_offers(
    price: int, mrp: int, category: str, bulky: bool, sellers: list[dict], rng
) -> list[dict]:
    """Same rules as scripts/generate_catalog.py, plus a bulky-goods delivery rule, and no seller
    asks more than the MRP, the printed maximum retail price."""
    n = rng.choices([1, 2, 3], weights=[0.35, 0.4, 0.25])[0]
    eligible = [
        s for s in sellers if s["categories"] == "all" or category in s["categories"]
    ]
    specialists = [s for s in eligible if s["categories"] != "all"]
    pool = specialists if len(specialists) >= n and rng.random() < 0.7 else eligible
    offers = []
    for s in rng.sample(pool, min(n, len(pool))):
        p = min(int(round(price * rng.uniform(0.94, 1.08), -1)), mrp)
        if bulky:
            fee = rng.choice([300, 500, 800])
            days = rng.choice(["3-5", "5-7"])
        else:
            fee = (
                0
                if p >= 3000 and rng.random() < 0.6
                else rng.choice([75, 100, 120, 150])
            )
            days = rng.choice(["1-2", "2-3", "3-5", "5-7"])
        offers.append(
            {
                "seller_id": s["seller_id"],
                "price_npr": p,
                "delivery_fee_npr": fee,
                "landed_price_npr": p + fee,
                "stock": rng.randint(0, 120),
                "cod_available": rng.random() < (0.8 if bulky else 0.9),
                "delivery_days": days,
            }
        )
    offers.sort(key=lambda o: o["landed_price_npr"])
    return offers


def ensure_raw() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for remote, local in (
        ("listings/listings.json.gz", "listings.json.gz"),
        ("images/metadata/images.csv.gz", "images.csv.gz"),
        ("LICENSE-CC-BY-4.0.txt", "LICENSE-CC-BY-4.0.txt"),
    ):
        if not (RAW / local).exists():
            print(f"Downloading {remote} ...")
            with (
                urllib.request.urlopen(f"{S3}/{remote}", timeout=120) as r,
                open(RAW / local, "wb") as f,
            ):
                shutil.copyfileobj(r, f)


@dataclass
class Candidate:
    item_id: str
    domain: str
    abo_type: str
    name: str
    raw_brand: str
    brand: str
    path_text: str
    bullets: list[str]
    colour: str | None
    material: str | None
    image_id: str
    photos: list[str]  # dataset paths, the main photo first


def pick_photos(
    main_id: str,
    other_ids: list[str],
    dims: dict[str, tuple[int, int, str]],
    skip: Container[str],
) -> list[str]:
    """Paths of a listing's photos: the main one, then the others in the listing's own order."""
    photos = [dims[main_id][2]]
    for image_id in other_ids:
        if len(photos) == MAX_PHOTOS:
            break
        w, h, path = dims.get(image_id, (0, 0, ""))
        if max(w, h) >= MIN_EXTRA_PX and path not in photos and path not in skip:
            photos.append(path)
    return photos


def load_candidates() -> list[Candidate]:
    skips: dict[str, dict[str, str]] = json.loads(
        PHOTO_SKIPS.read_text(encoding="utf-8")
    )
    dims: dict[str, tuple[int, int, str]] = {}
    with gzip.open(RAW / "images.csv.gz", "rt", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            dims[row["image_id"]] = (int(row["width"]), int(row["height"]), row["path"])
    wanted = set().union(*(r.abo_types for r in RULES))
    out: list[Candidate] = []
    with gzip.open(RAW / "listings.json.gz", "rt", encoding="utf-8") as f:
        for line in f:
            d = json.loads(line)
            abo_type = (d.get("product_type") or [{}])[0].get("value")
            if abo_type not in wanted or d.get("domain_name") not in ENGLISH_DOMAINS:
                continue
            name, raw_brand, image_id = (
                en(d.get("item_name")),
                en(d.get("brand")),
                d.get("main_image_id"),
            )
            if not name or not raw_brand or image_id not in dims or SKIP.search(name):
                continue
            w, h, _ = dims[image_id]
            brand = clean_brand(raw_brand)
            bullets = clean_bullets(d)
            if min(w, h) < 800 or not brand or len(bullets) < 2:
                continue
            node = " ".join((n.get("node_name") or "") for n in d.get("node") or [])
            out.append(
                Candidate(
                    item_id=d["item_id"],
                    domain=d["domain_name"],
                    abo_type=abo_type,
                    name=name,
                    raw_brand=raw_brand,
                    brand=brand,
                    path_text=node,
                    bullets=bullets,
                    colour=short_value(en(d.get("color"))),
                    material=short_value(en(d.get("material"))),
                    image_id=image_id,
                    photos=pick_photos(
                        image_id,
                        d.get("other_image_id") or [],
                        dims,
                        skips.get(d["item_id"], {}),
                    ),
                )
            )
    return out


def select(candidates: list[Candidate]) -> list[tuple[Rule, Candidate, str]]:
    """Pick up to `quota` listings per rule; returns (rule, listing, cleaned title)."""
    by_type: dict[str, list[Candidate]] = {}
    for c in candidates:
        by_type.setdefault(c.abo_type, []).append(c)
    used_items: set[str] = set()
    used_images: set[str] = set()
    used_stems: set[tuple[str, str]] = set()
    picked: list[tuple[Rule, Candidate, str]] = []
    for r in RULES:
        pool = [c for t in r.abo_types for c in by_type.get(t, [])]
        pool.sort(key=lambda c: (DOMAIN_RANK.get(c.domain, 2), stable_order(c.item_id)))
        got = 0
        for c in pool:
            if got == r.quota:
                break
            text = f"{c.name} | {c.path_text}"
            if r.match and not re.search(r.match, text, re.IGNORECASE):
                continue
            if r.exclude and re.search(r.exclude, text, re.IGNORECASE):
                continue
            if c.item_id in used_items or c.photos[0] in used_images:
                continue
            title, brand = clean_title(c.name, c.raw_brand, c.brand, r.kind)
            rest = title[len(brand) :].lower().replace("'s", "")
            words = [w for w in re.sub(r"[^a-z ]", " ", rest).split() if len(w) > 1]
            stem = (brand.lower(), " ".join(words[:3]))
            if stem in used_stems or len(words) < 2:
                continue
            used_items.add(c.item_id)
            used_images.add(c.photos[0])
            used_stems.add(stem)
            c.brand = brand
            picked.append((r, c, title))
            got += 1
        if got < r.quota:
            print(
                f"  short: {r.category} / {r.subcategory} / {r.kind}: {got} of {r.quota}"
            )
    return picked


def photo_stem(path: str) -> str:
    return Path(path).stem  # lowercase hex, safe in a URL


def make_photos(paths: set[str]) -> None:
    from PIL import (
        Image,
        ImageOps,
    )  # imported here so --skip-images works without Pillow

    originals = RAW / "originals"
    PHOTOS.mkdir(parents=True, exist_ok=True)

    def one(path: str) -> None:
        stem = photo_stem(path)
        full, thumb = PHOTOS / f"{stem}.webp", PHOTOS / f"{stem}-480.webp"
        if full.exists() and thumb.exists():
            return
        src = originals / path
        if not src.exists():
            src.parent.mkdir(parents=True, exist_ok=True)
            with urllib.request.urlopen(
                f"{S3}/images/original/{path}", timeout=60
            ) as r:
                src.write_bytes(r.read())
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode in ("RGBA", "LA", "P"):
                im = im.convert("RGBA")
                bg = Image.new("RGB", im.size, (255, 255, 255))
                bg.paste(im, mask=im.getchannel("A"))
                im = bg
            im = im.convert("RGB")
            for sizes, out in (((1000, 800), full), ((480,), thumb)):
                for size in (
                    sizes
                ):  # busy photos (rugs, prints) fall back to fewer bits, then 800 px
                    copy = im.copy()
                    copy.thumbnail((size, size), Image.Resampling.LANCZOS)
                    for quality in (74, 64, 54):
                        copy.save(out, "WEBP", quality=quality, method=6)
                        if out.stat().st_size <= MAX_PHOTO_BYTES:
                            break
                    if out.stat().st_size <= MAX_PHOTO_BYTES:
                        break

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(one, sorted(paths)))
    keep = {f"{photo_stem(path)}{s}.webp" for path in paths for s in ("", "-480")}
    for f in PHOTOS.glob("*.webp"):
        if f.name not in keep:
            f.unlink()


def build_products(picked: list[tuple[Rule, Candidate, str]]) -> list[dict]:
    sellers = json.loads((CATALOGUE / "sellers.json").read_text(encoding="utf-8"))
    taken = {
        p["slug"] for p in json.loads((CATALOGUE / "products.json").read_text("utf-8"))
    }
    picked = sorted(
        picked,
        key=lambda x: (
            CATEGORY_ORDER.index(x[0].category),
            x[0].subcategory,
            x[2].lower(),
        ),
    )
    products = []
    for n, (r, c, title) in enumerate(picked, start=1):
        rng = random.Random(f"{SEED}-abo-{c.item_id}")
        price = price_for(r, c, title, rng)
        discount = rng.choice([0, 0, 5, 10, 12, 15, 20, 25, 30])
        mrp = int(round(price / (1 - discount / 100), -1)) if discount else price
        offers = build_offers(price, mrp, r.category, r.bulky, sellers, rng)
        slug = slugify(title)[:150].strip("-")
        base, k = slug, 2
        while slug in taken:
            slug, k = f"{base}-{k}", k + 1
        taken.add(slug)
        name_ne, tags = TYPES[r.kind]
        products.append(
            {
                "product_id": f"A{n:04d}",
                "sku": f"CM-{slugify(r.category)[:3].upper()}-A{n:04d}",
                "title": title,
                "slug": slug,
                "brand": c.brand,
                "category": r.category,
                "subcategory": r.subcategory,
                "type": r.kind,
                "name_ne": name_ne,
                "search_tags": sorted({*tags, c.brand.lower(), r.subcategory.lower()}),
                "price_npr": price,
                "mrp_npr": mrp,
                "discount_pct": discount,
                "offers": offers,
                "cod_available": any(o["cod_available"] for o in offers),
                "is_local_product": False,
                "description": "\n".join(c.bullets),
                "colour": c.colour,
                "material": c.material,
                "images": [
                    {
                        "url": f"{PHOTO_URL}/{stem}.webp",
                        "thumb": f"{PHOTO_URL}/{stem}-480.webp",
                        "alt": title[:125],
                        "credit_name": "Amazon.com",
                        "credit_url": DATASET_URL,
                        "source": "abo",
                    }
                    for stem in map(photo_stem, c.photos)
                ],
                "source": {
                    "dataset": "Amazon Berkeley Objects",
                    "item_id": c.item_id,
                    "domain_name": c.domain,
                    "image_id": c.image_id,
                },
            }
        )
    return products


def write_attribution(products: list[dict]) -> None:
    lines = [
        "# Attribution: Amazon Berkeley Objects products",
        "",
        "The products numbered `A0001` and up, their photos in `apps/web/public/catalogue/abo/`, "
        "their names, brands, feature bullets, colours and materials come from the "
        f"[Amazon Berkeley Objects (ABO)]({DATASET_URL}) dataset, licensed under "
        "[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).",
        "",
        "- Credit for the data and images: **Amazon.com**.",
        "- Credit for building the dataset: Matthieu Guillaumin, Thomas Dideriksen, Kenan Deng, "
        "Himanshu Arora (Amazon.com), Jasmine Collins and Jitendra Malik (UC Berkeley).",
        "- Neither Amazon.com nor the dataset authors endorse Cartmandu.",
        "",
        "## Changes made",
        "",
        '- Titles shortened: brand prefixes such as "Amazon Brand - " removed, colour and size '
        "tails cut.",
        "- Bullets that mention Amazon, warranties or returns dropped; long bullets cut.",
        "- Photos resized to 1000 px (800 px for a few very detailed ones) and 480 px on the long "
        "side and re-encoded as WebP.",
        f"- Up to {MAX_PHOTOS} photos per listing, in its own order. Left out: photos under "
        f"{MIN_EXTRA_PX} px, and the adverts, pictures of text, repeats and photos of another item "
        "or colour listed in `data/catalogue/abo_photo_skips.json`.",
        "- Added for the demo and **not from ABO**: NPR prices, MRP and discounts, sellers, stock, "
        "delivery fees and days, price history, Nepali names and search terms. They are "
        "synthetic (rules in `scripts/build_abo_catalogue.py` and `scripts/import_catalogue.py`).",
        "",
        "Generated by `scripts/build_abo_catalogue.py`; do not edit by hand.",
        "",
        "| Product | Cartmandu ref | ABO item | Marketplace | Photos |",
        "| --- | --- | --- | --- | --- |",
    ]
    for p in products:
        src = p["source"]
        title = p["title"].replace("|", "/")
        photos = ", ".join(image["url"].rsplit("/", 1)[1] for image in p["images"])
        lines.append(
            f"| {title} | {p['product_id']} | {src['item_id']} | {src['domain_name']} | {photos} |"
        )
    (CATALOGUE / "ATTRIBUTION-ABO.md").write_text(
        "\n".join(lines) + "\n", encoding="utf-8"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(
        "--skip-images", action="store_true", help="build the JSON only"
    )
    args = parser.parse_args()

    ensure_raw()
    print("Reading ABO listings ...")
    candidates = load_candidates()
    print(f"  {len(candidates)} usable listings")
    picked = select(candidates)
    products = build_products(picked)
    if not args.skip_images:
        paths = {path for _, c, _ in picked for path in c.photos}
        print(f"Making {len(paths)} photos ...")
        make_photos(paths)
    (CATALOGUE / "products_abo.json").write_text(
        json.dumps(products, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    write_attribution(products)
    counts: dict[str, int] = {}
    for p in products:
        counts[p["category"]] = counts.get(p["category"], 0) + 1
    print(f"Wrote {len(products)} products to data/catalogue/products_abo.json")
    for cat in CATEGORY_ORDER:
        if cat in counts:
            print(f"  {counts[cat]:3d}  {cat}")


if __name__ == "__main__":
    sys.exit(main())
