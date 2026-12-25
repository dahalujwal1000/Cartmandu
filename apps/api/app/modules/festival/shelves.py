"""What people in Nepal buy for each festival (ADR 0038).

Each shelf is a list of kinds, the most typical first. The shelf takes one product of every
kind in turn, so the first cards show the most different ideas. New products join by
themselves when their subcategory and name fit.

The gift page (ADR 0048) goes on after the shelf with gifts for any time, and sorts all of them
by who they suit. That is a suggestion and nothing more: a gift may suit several people.
"""

import re
from itertools import zip_longest
from typing import Literal

from app.modules.catalog.schemas import Festival
from app.modules.catalog.service import Kind

ETHNIC_WEAR = "womens-fashion-ethnic-wear"
WESTERN_WEAR = "womens-fashion-western-wear"
MENS_CLOTHING = "mens-fashion-clothing"
NEPALI_WEAR = "nepali-handicrafts-traditional-wear"
NEPALI_HOME = "nepali-handicrafts-home-spiritual"
JEWELLERY = "watches-bags-jewellery-eyewear-jewellery"
DECOR = "home-lifestyle-lighting-decor"
KITCHEN = "home-lifestyle-kitchen"
BEDDING = "home-lifestyle-bedding"
SNACKS = "groceries-pets-noodles-snacks"
DRINKS = "groceries-pets-beverages"
MAKE_UP = "health-beauty-makeup-fragrance"
AUDIO = "electronic-accessories-audio"
BAGS_AND_SHOES = "womens-fashion-bags-footwear"
TRAVEL = "watches-bags-jewellery-bags-travel"
SKIN_CARE = "health-beauty-skin-care"
HAIR_AND_BATH = "health-beauty-hair-bath"

TOYS = Kind("babies-toys-toys")
WATCHES = Kind("watches-bags-jewellery-watches")
SAREES_AND_KURTAS = Kind(ETHNIC_WEAR, ("saree", "kurta", "lehenga"))
TOPI_AND_SHAWLS = Kind(NEPALI_WEAR, ("dhaka", "topi", "shawl", "scarf"))
SHAWLS = Kind(NEPALI_WEAR, ("shawl", "scarf"))
DRY_FRUITS = Kind(SNACKS, ("dry fruit", "cashew", "pista", "almond", "walnut", "raisin"))
SWEET_THINGS = Kind(SNACKS, ("cookie", "chocolate", "dry fruit", "dried", "candied"))
FESTIVE_LIGHTS = Kind(DECOR, ("string light", "candle", "lantern"))
BUTTER_LAMPS = Kind(NEPALI_HOME, ("butter lamp", "brass lamp", "diyo"))
FEAST = Kind(KITCHEN, ("dinner set", "dinnerware", "pressure cooker"))
JEWELS = Kind(JEWELLERY, ("jhumka", "necklace", "earring", "bracelet"))
PERFUME = Kind(MAKE_UP, ("perfume", "parfum", "attar"))
SPEAKERS = Kind(AUDIO, ("bluetooth speaker", "party speaker"))
TEA = Kind(DRINKS, ("tea",))
CLOCKS = Kind(DECOR, ("wall clock",))
SUNGLASSES = Kind(JEWELLERY, ("sunglasses",))
TEEJ_JEWELS = Kind(JEWELLERY, ("pote", "tilhari", "jhumka", "bangle", "chura"))
TEEJ_MAKE_UP = Kind(MAKE_UP, ("lipstick", "kajal", "mehendi", "nail"))
BLANKETS = Kind(BEDDING, ("blanket", "comforter", "quilt"))

SHELVES: dict[Festival, tuple[Kind, ...]] = {
    "teej": (
        SAREES_AND_KURTAS,
        TEEJ_JEWELS,
        TEEJ_MAKE_UP,
        DRY_FRUITS,  # for the dar feast the night before
        Kind(BAGS_AND_SHOES, ("clutch", "sandal", "block heel")),
        JEWELS,
    ),
    "dashain": (
        TOPI_AND_SHAWLS,
        SAREES_AND_KURTAS,
        Kind(MENS_CLOTHING, ("shirt", "jeans", "jacket", "daura")),
        DRY_FRUITS,
        TOYS,
        FEAST,
        Kind(BEDDING, ("bedsheet",)),
    ),
    "tihar": (
        FESTIVE_LIGHTS,
        BUTTER_LAMPS,
        DRY_FRUITS,  # for Bhai Tika
        TOPI_AND_SHAWLS,
        SAREES_AND_KURTAS,
        WATCHES,
    ),
    "nepali_new_year": (
        TOPI_AND_SHAWLS,
        Kind(NEPALI_HOME),
        TEA,
        SAREES_AND_KURTAS,
        Kind("books-stationery-books", ("nepali",)),
        CLOCKS,
    ),
    "holi": (
        Kind(MENS_CLOTHING, ("t-shirt",)),
        SUNGLASSES,
        Kind(HAIR_AND_BATH, ("hair cream", "hair oil", "shampoo", "soap")),
        Kind(SKIN_CARE, ("sunscreen", "moisturi", "body wash", "face wash")),
        SPEAKERS,
        DRY_FRUITS,
        Kind("home-lifestyle-curtains-towels", ("towel",)),
    ),
    "chhath": (
        Kind(ETHNIC_WEAR, ("saree",)),
        BUTTER_LAMPS,
        Kind("groceries-pets-staples", ("sugar", "ghee", "atta", "wheat")),  # for thekuwa
        DRY_FRUITS,
        FESTIVE_LIGHTS,
        SHAWLS,  # dawn by the river, in November
    ),
    "losar": (
        Kind(NEPALI_HOME, ("butter lamp", "singing bowl", "thangka", "prayer")),
        SHAWLS,
        TEA,
        SWEET_THINGS,
        BLANKETS,
        Kind(MENS_CLOTHING, ("jacket",)),
    ),
    "eid": (
        PERFUME,
        Kind(ETHNIC_WEAR, ("kurta",)),
        Kind(MENS_CLOTHING, ("shirt", "kurta")),
        DRY_FRUITS,
        JEWELS,
        FEAST,
        TOYS,
    ),
    "christmas": (
        TOYS,
        FESTIVE_LIGHTS,
        Kind(WESTERN_WEAR, ("cardigan", "sweater", "jacket")),
        SWEET_THINGS,
        JEWELS,
        SHAWLS,
        WATCHES,
        Kind(BEDDING, ("blanket", "comforter")),
    ),
    "new_year": (
        WATCHES,
        Kind(WESTERN_WEAR, ("dress",)),
        SPEAKERS,
        Kind(NEPALI_HOME, ("notebook", "diary")),
        PERFUME,
        FESTIVE_LIGHTS,
        Kind("sports-outdoor-fitness", ("yoga mat", "skipping", "dumbbell")),  # resolutions
        CLOCKS,
    ),
}

Person = Literal["her", "him", "kids", "home"]
PEOPLE: tuple[Person, ...] = ("her", "him", "kids", "home")

# Gifts for any time, the most typical first.
GIFTS_FOR: dict[Person, tuple[Kind, ...]] = {
    "her": (
        JEWELS,
        SAREES_AND_KURTAS,
        Kind(BAGS_AND_SHOES, ("clutch", "handbag", "tote", "sling", "shoulder bag", "wallet")),
        SHAWLS,
        WATCHES,
        Kind(MAKE_UP, ("lipstick", "kajal", "makeup", "parfum", "perfume")),
        Kind(SKIN_CARE, ("body lotion", "body butter")),
        Kind(WESTERN_WEAR),
        SUNGLASSES,
    ),
    "him": (
        TOPI_AND_SHAWLS,
        WATCHES,
        Kind(MENS_CLOTHING),
        Kind(TRAVEL, ("wallet", "backpack", "rucksack", "passport")),
        Kind("mens-fashion-accessories"),
        SPEAKERS,
        Kind("health-beauty-personal-care-appliances", ("trimmer",)),
        SUNGLASSES,
    ),
    "kids": (
        TOYS,
        Kind("sports-outdoor-team-sports", ("football", "basketball", "volleyball", "cricket")),
        Kind(SNACKS, ("cookie", "choco")),
        Kind("babies-toys-baby-care", ("baby bedding", "non-slip")),
    ),
    "home": (
        FESTIVE_LIGHTS,
        Kind(NEPALI_HOME),
        FEAST,
        BLANKETS,
        TEA,
        DRY_FRUITS,
        SWEET_THINGS,
        Kind(KITCHEN, ("coffee mug", "glass coffee", "insulated flask", "water bottle")),
        CLOCKS,
        Kind(BEDDING, ("bedsheet",)),
        Kind("tv-home-appliances-small-appliances", ("electric kettle",)),
    ),
}

# Who the rest of a festival's shelf suits, by its subcategory. These are not offered as a gift
# for another festival: ghee is for Chhath, colours come off with soap at Holi.
SHELF_FOR: dict[str, tuple[Person, ...]] = {
    ETHNIC_WEAR: ("her",),
    WESTERN_WEAR: ("her",),
    BAGS_AND_SHOES: ("her",),
    JEWELLERY: ("her",),
    MAKE_UP: ("her", "him"),
    SKIN_CARE: ("her", "him"),
    HAIR_AND_BATH: ("her", "him"),
    MENS_CLOTHING: ("him",),
    "sports-outdoor-fitness": ("her", "him"),
    "books-stationery-books": ("her", "him"),
    NEPALI_HOME: ("home",),
    BEDDING: ("home",),
    "home-lifestyle-curtains-towels": ("home",),
    "groceries-pets-staples": ("home",),
}

# A thing named for some people is not suggested to the others: a women's watch is not for him.
NAMED_FOR: dict[Person, re.Pattern[str]] = {
    "her": re.compile(r"\b(women|womens|ladies|girls?)\b", re.IGNORECASE),
    "him": re.compile(r"\b(men|mens|boys?|topi|beard)\b", re.IGNORECASE),
}


def people_for(kind: Kind) -> tuple[Person, ...]:
    """Who this kind of thing is a gift for."""
    any_time = tuple(who for who in PEOPLE if kind in GIFTS_FOR[who])
    return any_time or SHELF_FOR.get(kind.category, ())


def suits(kind: Kind, name: str) -> tuple[Person, ...]:
    """Who a product of this kind with this name is a gift for."""
    people = people_for(kind)
    named = tuple(who for who, words in NAMED_FOR.items() if words.search(name))
    return tuple(who for who in people if who not in NAMED_FOR or not named or who in named)


def gift_kinds(festival: Festival) -> list[Kind]:
    """The festival's own shelf, then gifts for any time, a kind for each person in turn."""
    any_time = (kind for turn in zip_longest(*GIFTS_FOR.values()) for kind in turn if kind)
    return list(dict.fromkeys([*SHELVES[festival], *any_time]))
