"""Load the catalogue and the synthetic shoppers, and split their events by time (AGENTS.md 9.1).

Time split, 70/15/15 of events: models learn from the first months and are judged on what
shoppers went on to touch later, as in use. A random split would let a shopper's later visits
teach the model about earlier ones.
"""

import ast
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from training.common.seeds import SEED
from training.synthetic.shoppers import Event, Product, ShopperRules, generate

TRAIN, VALIDATION = 0.70, 0.15
DEFAULT_RULES = ShopperRules()
CATALOGUE = Path(__file__).resolve().parents[4] / "data" / "catalogue"
FILES = ("products.json", "products_abo.json")
# Our own products after this one came later (step K1 of docs/market-plan.md). The recommender knows
# them since 1.1.0. The review and forecast models and their reports were made with the 695 products
# before, and those reports must stay repeatable.
LAST_OWN_PRODUCT = "P0195"


@dataclass(frozen=True)
class CatalogueItem:
    slug: str
    title: str
    brand: str
    category: str
    subcategory: str
    kind: str  # the catalogue's product type, such as "phone"
    tags: tuple[str, ...]
    description: str
    price_npr: float
    seller: str = ""  # the first listed offer's seller, such as "S003"

    @property
    def group(self) -> str:
        return f"{self.category}/{self.subcategory}"


def _tags(raw: object) -> tuple[str, ...]:
    if isinstance(raw, list):
        return tuple(str(t) for t in raw)
    if isinstance(raw, str) and raw.startswith("["):
        parsed = ast.literal_eval(raw)  # the catalogue stores lists as Python literals
        return tuple(str(t) for t in parsed)
    return ()


def _first_seller(raw: object) -> str:
    offers = ast.literal_eval(raw) if isinstance(raw, str) and raw.startswith("[") else raw
    if isinstance(offers, list) and offers and isinstance(offers[0], dict):
        return str(offers[0].get("seller_id", ""))
    return ""


def _text(raw: object) -> str:
    return "" if raw is None or str(raw) == "None" else str(raw)


def load_catalogue(directory: Path = CATALOGUE, *, first: bool = False) -> list[CatalogueItem]:
    """Every product, or only the 695 `first` ones."""
    items = []
    for name in FILES:
        for p in json.loads((directory / name).read_text(encoding="utf-8")):
            ref = p["product_id"]
            if first and ref.startswith("P") and ref > LAST_OWN_PRODUCT:
                continue
            items.append(
                CatalogueItem(
                    slug=p["slug"],
                    title=p["title"],
                    brand=_text(p.get("brand")),
                    category=p["category"],
                    subcategory=p["subcategory"],
                    kind=_text(p.get("type")),
                    tags=_tags(p.get("search_tags")),
                    description=_text(p.get("description")),
                    price_npr=float(p["price_npr"]),
                    seller=_first_seller(p.get("offers")),
                )
            )
    if len({i.slug for i in items}) != len(items):
        raise ValueError("catalogue slugs must be unique")
    return items


def text_of(item: CatalogueItem) -> str:
    """What the content model reads: the words a shopper sees on the product page."""
    words = (item.title, item.brand, item.category, item.subcategory, item.kind)
    return " ".join((*words, *item.tags, item.description))


@dataclass(frozen=True)
class Dataset:
    items: list[CatalogueItem]
    train: list[Event]
    validation: list[Event]
    test: list[Event]
    rules: ShopperRules
    cutoffs: tuple[float, float]  # the days the validation and test windows start


def load(
    rules: ShopperRules = DEFAULT_RULES,
    seed: int = SEED,
    items: list[CatalogueItem] | None = None,
) -> Dataset:
    items = items if items is not None else load_catalogue()
    products = [Product(i.slug, i.group, i.brand, i.price_npr) for i in items]
    events, _ = generate(products, rules, seed)
    days = np.array([e.day for e in events])
    t1, t2 = (float(x) for x in np.quantile(days, (TRAIN, TRAIN + VALIDATION)))
    return Dataset(
        items=items,
        train=[e for e in events if e.day < t1],
        validation=[e for e in events if t1 <= e.day < t2],
        test=[e for e in events if e.day >= t2],
        rules=rules,
        cutoffs=(t1, t2),
    )
