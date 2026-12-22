"""What people in Nepal buy for each festival (ADR 0038).

Each shelf is a list of kinds, the most typical first. The shelf takes one product of every
kind in turn, so the first cards show the most different ideas. New products join by
themselves when their subcategory and name fit.
"""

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

SHELVES: dict[Festival, tuple[Kind, ...]] = {
    "teej": (
        SAREES_AND_KURTAS,
        Kind(JEWELLERY, ("pote", "tilhari", "jhumka", "bangle", "chura")),
        Kind(MAKE_UP, ("lipstick", "kajal", "mehendi", "nail")),
        DRY_FRUITS,  # for the dar feast the night before
        Kind("womens-fashion-bags-footwear", ("clutch", "sandal", "block heel")),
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
        Kind(JEWELLERY, ("sunglasses",)),
        Kind("health-beauty-hair-bath", ("hair cream", "hair oil", "shampoo", "soap")),
        Kind("health-beauty-skin-care", ("sunscreen", "moisturi", "body wash", "face wash")),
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
        Kind(BEDDING, ("blanket", "comforter", "quilt")),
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
