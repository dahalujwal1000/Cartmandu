"""Synthetic shoppers browsing and buying from the real Cartmandu catalogue (data source row 7;
rules in docs/ml/synthetic-shoppers.md).

The shop has no real shoppers yet, so what people view and buy is simulated from assumptions
written down in one place. The products are the real catalogue (data source rows 6 and 8); only
the behaviour is made up. Results on this data show the method works, not real-world accuracy.

The rules use only structured facts (subcategory, brand, price) and a hidden appeal per product,
never the product text, so the text-similarity model gets no unfair head start. Pairs of
subcategories that go together (a phone, then a phone case) are the pattern only shoppers'
behaviour reveals: product text cannot.
"""

import math
from collections import defaultdict
from dataclasses import asdict, dataclass, field

import numpy as np

from training.common.seeds import SEED

# Subcategories bought after another: "Category/Subcategory" -> what tends to follow it.
COMPLEMENTS: dict[str, tuple[str, ...]] = {
    "Electronic Devices/Mobiles": (
        "Electronic Accessories/Mobile Accessories",
        "Electronic Accessories/Power & Cables",
        "Electronic Accessories/Audio",
        "Electronic Accessories/Wearables",
    ),
    "Electronic Devices/Laptops": (
        "Electronic Accessories/Computer Accessories",
        "Electronic Accessories/Power & Cables",
        "Watches, Bags & Jewellery/Bags & Travel",
    ),
    "Electronic Devices/Tablets": (
        "Electronic Accessories/Mobile Accessories",
        "Electronic Accessories/Power & Cables",
    ),
    "TV & Home Appliances/Televisions": (
        "TV & Home Appliances/TV Accessories",
        "Electronic Accessories/Audio",
    ),
    "TV & Home Appliances/Large Appliances": (
        "TV & Home Appliances/Small Appliances",
        "Home & Lifestyle/Kitchen",
    ),
    "TV & Home Appliances/Small Appliances": ("Home & Lifestyle/Kitchen",),
    "Home & Lifestyle/Kitchen": (
        "Groceries & Pets/Spices & Masala",
        "Groceries & Pets/Staples",
        "Home & Lifestyle/Storage & Cleaning",
    ),
    "Groceries & Pets/Staples": (
        "Groceries & Pets/Spices & Masala",
        "Groceries & Pets/Noodles & Snacks",
        "Groceries & Pets/Beverages",
    ),
    "Groceries & Pets/Noodles & Snacks": ("Groceries & Pets/Beverages",),
    "Groceries & Pets/Pet Supplies": ("Home & Lifestyle/Storage & Cleaning",),
    "Babies & Toys/Baby Care": (
        "Babies & Toys/Diapering",
        "Babies & Toys/Baby Food",
        "Babies & Toys/Toys",
    ),
    "Babies & Toys/Diapering": ("Babies & Toys/Baby Care",),
    "Babies & Toys/Toys": ("Babies & Toys/Baby Care", "Books & Stationery/Books"),
    "Books & Stationery/Books": ("Books & Stationery/Stationery",),
    "Books & Stationery/Stationery": (
        "Books & Stationery/Books",
        "Watches, Bags & Jewellery/Bags & Travel",
    ),
    "Home & Lifestyle/Furniture": (
        "Home & Lifestyle/Lighting & Decor",
        "Home & Lifestyle/Bedding",
        "Home & Lifestyle/Curtains & Towels",
    ),
    "Home & Lifestyle/Bedding": (
        "Home & Lifestyle/Curtains & Towels",
        "Home & Lifestyle/Lighting & Decor",
    ),
    "Men's Fashion/Clothing": (
        "Men's Fashion/Footwear",
        "Men's Fashion/Accessories",
        "Watches, Bags & Jewellery/Watches",
    ),
    "Men's Fashion/Footwear": ("Men's Fashion/Clothing",),
    "Women's Fashion/Western Wear": (
        "Women's Fashion/Bags & Footwear",
        "Watches, Bags & Jewellery/Eyewear & Jewellery",
    ),
    "Women's Fashion/Ethnic Wear": (
        "Watches, Bags & Jewellery/Eyewear & Jewellery",
        "Women's Fashion/Bags & Footwear",
    ),
    "Kids' Fashion/Girls' Clothes": ("Kids' Fashion/Footwear", "Babies & Toys/Toys"),
    "Kids' Fashion/Boys' Clothes": ("Kids' Fashion/Footwear", "Babies & Toys/Toys"),
    "Kids' Fashion/Baby Clothes": (
        "Babies & Toys/Baby Care",
        "Babies & Toys/Diapering",
        "Kids' Fashion/Footwear",
    ),
    "Kids' Fashion/Footwear": ("Kids' Fashion/Girls' Clothes", "Kids' Fashion/Boys' Clothes"),
    "Health & Beauty/Skin Care": (
        "Health & Beauty/Makeup & Fragrance",
        "Health & Beauty/Hair & Bath",
    ),
    "Health & Beauty/Hair & Bath": ("Health & Beauty/Skin Care", "Health & Beauty/Oral Care"),
    "Sports & Outdoor/Fitness": (
        "Sports & Outdoor/Outdoor & Camping",
        "Groceries & Pets/Beverages",
    ),
    "Sports & Outdoor/Outdoor & Camping": (
        "Watches, Bags & Jewellery/Bags & Travel",
        "Sports & Outdoor/Fitness",
    ),
    "Sports & Outdoor/Cycling": ("Sports & Outdoor/Fitness",),
    "Automotive & Motorbike/Car": ("Home & Lifestyle/Tools & Hardware",),
    "Automotive & Motorbike/Motorbike": ("Home & Lifestyle/Tools & Hardware",),
    "Nepali Handicrafts/Traditional Wear": ("Nepali Handicrafts/Home & Spiritual",),
    "Nepali Handicrafts/Home & Spiritual": ("Home & Lifestyle/Lighting & Decor",),
}


@dataclass(frozen=True)
class Product:
    slug: str
    group: str  # "Category/Subcategory"
    brand: str
    price_npr: float


@dataclass(frozen=True)
class ShopperRules:
    """Every assumption in one place. Changing one changes the data, and the report says which."""

    shoppers: int = 4_000
    days: int = 180
    sessions_mean: float = 6.0  # Poisson visits per shopper over the period (at least one)
    favourite_counts: tuple[int, ...] = (1, 2, 3)  # subcategories a shopper keeps coming back to
    favourite_count_p: tuple[float, ...] = (0.4, 0.4, 0.2)
    favourite_share: float = 0.65  # visits spent in a favourite subcategory
    complement_share: float = 0.20  # visits to something that goes with an earlier purchase
    # The rest of the visits browse a random subcategory.
    extra_views_mean: float = 1.5  # views per visit = 1 + Poisson(this)
    buy_chance: float = 0.30  # a visit ends with buying one of the products viewed
    appeal_sigma: float = 1.0  # spread of the hidden per-product appeal (log scale)
    price_fit: float = 3.0  # penalty per unit gap between price rank and the shopper's taste
    brand_loyalty: float = 1.2  # boost for a brand the shopper bought before
    rating_mean: float = 3.9
    quality_sd: float = 0.6  # hidden per-product quality behind the star ratings
    rating_noise_sd: float = 0.7
    rate_chance: float = 0.6  # buyers who leave a star rating
    new_share: float = 0.15  # products sellers add during the period, on a random day
    complements: dict[str, tuple[str, ...]] = field(default_factory=lambda: dict(COMPLEMENTS))


@dataclass(frozen=True)
class Event:
    shopper: int
    day: float  # days since the start of the period
    item: int  # index into the product list
    kind: str  # "view" or "purchase"
    rating: int | None = None  # stars, for some purchases


def _price_ranks(products: list[Product]) -> np.ndarray:
    """Each product's price rank within its subcategory, from 0 (cheapest) to 1 (dearest)."""
    ranks = np.full(len(products), 0.5)
    by_group: dict[str, list[int]] = defaultdict(list)
    for i, p in enumerate(products):
        by_group[p.group].append(i)
    for members in by_group.values():
        if len(members) > 1:
            order = sorted(members, key=lambda i: products[i].price_npr)
            for rank, i in enumerate(order):
                ranks[i] = rank / (len(members) - 1)
    return ranks


def generate(
    products: list[Product], rules: ShopperRules, seed: int = SEED
) -> tuple[list[Event], dict[str, object]]:
    """Events sorted by time, and the hidden values behind them (for checks and the report)."""
    rng = np.random.default_rng(seed)
    n = len(products)
    groups = sorted({p.group for p in products})
    members = {g: np.array([i for i, p in enumerate(products) if p.group == g]) for g in groups}
    sizes = np.array([len(members[g]) for g in groups], dtype=float)
    appeal = rng.normal(0.0, rules.appeal_sigma, n)
    quality = rng.normal(0.0, rules.quality_sd, n)
    price_rank = _price_ranks(products)
    brands = [p.brand.strip().lower() for p in products]
    launch = np.where(
        rng.uniform(size=n) < rules.new_share, rng.uniform(0.0, rules.days, n), 0.0
    )  # a product cannot be seen before its launch day

    events: list[Event] = []
    for shopper in range(rules.shoppers):
        k = int(rng.choice(rules.favourite_counts, p=rules.favourite_count_p))
        favourites = rng.choice(
            len(groups), size=min(k, len(groups)), replace=False, p=sizes / sizes.sum()
        )
        taste = rng.uniform(0.0, 1.0)  # where in a subcategory's price range they like to buy
        bought_brands: set[str] = set()
        bought_groups: list[str] = []
        visits = max(1, int(rng.poisson(rules.sessions_mean)))
        for day in np.sort(rng.uniform(0.0, rules.days, visits)):
            roll = rng.uniform()
            follow = [
                c for b in bought_groups for c in rules.complements.get(b, ()) if c in members
            ]
            if roll < rules.favourite_share or (
                roll < rules.favourite_share + rules.complement_share and not follow
            ):
                group = groups[int(rng.choice(favourites))]
            elif roll < rules.favourite_share + rules.complement_share:
                group = str(rng.choice(follow))
            else:
                group = groups[int(rng.integers(len(groups)))]
            pool = members[group][launch[members[group]] <= day]
            if pool.size == 0:  # nothing on sale there yet
                continue
            utility = (
                appeal[pool]
                - rules.price_fit * np.abs(price_rank[pool] - taste)
                + rules.brand_loyalty
                * np.array([brands[i] in bought_brands for i in pool], dtype=float)
            )
            weights = np.exp(utility - utility.max())
            views = min(len(pool), 1 + int(rng.poisson(rules.extra_views_mean)))
            seen = rng.choice(pool, size=views, replace=False, p=weights / weights.sum())
            for step, item in enumerate(seen):
                events.append(Event(shopper, float(day) + step / 1440, int(item), "view"))
            if rng.uniform() < rules.buy_chance:
                local = np.exp(utility[np.isin(pool, seen)] - utility.max())
                item = int(rng.choice(pool[np.isin(pool, seen)], p=local / local.sum()))
                rating = None
                if rng.uniform() < rules.rate_chance:
                    fit = 1.0 - abs(price_rank[item] - taste)
                    stars = rules.rating_mean + quality[item] + 0.8 * (fit - 0.5)
                    stars += rng.normal(0.0, rules.rating_noise_sd)
                    rating = int(min(5, max(1, math.floor(stars + 0.5))))
                events.append(Event(shopper, float(day) + views / 1440, item, "purchase", rating))
                if brands[item]:  # unbranded products do not build loyalty
                    bought_brands.add(brands[item])
                bought_groups.append(products[item].group)
    events.sort(key=lambda e: (e.day, e.shopper))
    hidden = {"appeal": appeal, "quality": quality, "launch": launch, "rules": asdict(rules)}
    return events, hidden
