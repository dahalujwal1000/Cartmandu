"""Synthetic product reviews, genuine and fake, for the real Cartmandu catalogue (data source row
7; rules in docs/ml/synthetic-reviews.md).

The public deceptive-review corpus in the data plan could not be used (data source row 3: its
page is gone and its license could not be confirmed), so, as the plan allows, the reviews are
generated from written templates and rules. The products and sellers are the real catalogue; the
reviewers, their behaviour and the words are made up. Results on this data show the method
works, not real-world accuracy.

Every review in the shop is a verified purchase (ADR 0014), so a fake review here means a review
ring: accounts that a seller (or a rival) gets to buy cheaply and post on cue. Rings post 5-star
praise for a seller's products, or 1-star attacks on a rival's. Some rings are careful (older
accounts, spread out, ordinary wording) and some genuine buyers gush, so neither words nor
behaviour alone separate the two.

The generator walks through the period in time order, so every "before" count only sees earlier
reviews: the same view the API has when a review is posted.
"""

from collections import defaultdict, deque
from dataclasses import asdict, dataclass, replace

import numpy as np

from training.common.seeds import SEED

# What a buyer might say about a product in each category, liked and disliked.
ASPECTS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "Electronic Devices": (
        (
            "battery easily lasts a full day",
            "camera is clear even in the evening",
            "screen is bright and sharp",
            "no lag while switching apps",
            "charger was in the box",
        ),
        (
            "battery drains by afternoon",
            "phone heats up while charging",
            "camera is blurry indoors",
            "it hangs when many apps are open",
            "the box had no charger",
        ),
    ),
    "Electronic Accessories": (
        (
            "cable charges fast",
            "sound is clear with decent bass",
            "fits my laptop port well",
            "connects over bluetooth in seconds",
            "build feels solid",
        ),
        (
            "cable stopped working after two weeks",
            "sound crackles at high volume",
            "loose fit in the port",
            "bluetooth keeps disconnecting",
            "plastic feels cheap",
        ),
    ),
    "TV & Home Appliances": (
        (
            "heats water in a few minutes",
            "picture quality is good for the price",
            "installation was simple",
            "runs quietly",
            "uses less electricity than my old one",
        ),
        (
            "makes a loud noise",
            "remote stopped working",
            "takes very long to heat",
            "installation guide was confusing",
            "the plug did not fit our socket",
        ),
    ),
    "Home & Lifestyle": (
        (
            "fabric is soft after washing",
            "easy to assemble in half an hour",
            "colour is as shown",
            "sturdy enough for daily use",
            "fits our small kitchen",
        ),
        (
            "colour faded after one wash",
            "screws were missing",
            "smaller than the photos suggest",
            "wobbles on the floor",
            "smell did not go away for days",
        ),
    ),
    "Groceries & Pets": (
        (
            "fresh stock with a long expiry date",
            "tastes like the one from the local shop",
            "packing was sealed properly",
            "good value for the quantity",
            "my dog likes it",
        ),
        (
            "expiry date was close",
            "packet was torn",
            "taste is not the same as before",
            "quantity felt less than written",
            "my cat refused to eat it",
        ),
    ),
    "Health & Beauty": (
        (
            "suits my oily skin",
            "smell is mild and not too strong",
            "a little goes a long way",
            "no irritation after a week",
            "seal was intact",
        ),
        (
            "gave me small pimples",
            "smell is too strong",
            "finished very quickly",
            "the pump broke on day two",
            "seal was already open",
        ),
    ),
    "Men's Fashion": (
        (
            "size fits as per the chart",
            "stitching is neat",
            "comfortable for long walks",
            "colour did not run in the wash",
            "sole has a good grip",
        ),
        (
            "size runs small",
            "a thread came loose after a week",
            "hurts after an hour of walking",
            "colour ran in the first wash",
            "sole is slippery on wet roads",
        ),
    ),
    "Women's Fashion": (
        (
            "fits well around the waist",
            "material is breathable",
            "bag has enough pockets",
            "colour is exactly like the photo",
            "heel is comfortable",
        ),
        (
            "fits too tight",
            "material is see-through",
            "zip got stuck",
            "colour looks dull in person",
            "heel feels unstable",
        ),
    ),
    "Watches, Bags & Jewellery": (
        (
            "strap is comfortable",
            "bag fits a 15 inch laptop",
            "finish has not faded",
            "time keeps accurately",
            "clasp is strong",
        ),
        (
            "strap broke in a month",
            "laptop sleeve is too tight",
            "finish turned black",
            "watch loses a few minutes a day",
            "clasp opens by itself",
        ),
    ),
    "Sports & Outdoor": (
        (
            "ball holds air well",
            "grip is good during practice",
            "tent was easy to set up",
            "weights feel solid",
            "light enough to carry on treks",
        ),
        (
            "ball loses air in a day",
            "grip wore out quickly",
            "tent poles bent",
            "rubber coating is peeling",
            "too heavy for treks",
        ),
    ),
    "Babies & Toys": (
        (
            "material is soft on the skin",
            "my son plays with it every day",
            "no sharp edges",
            "diapers do not leak at night",
            "easy to clean",
        ),
        (
            "rash after using it",
            "broke on the first day",
            "small parts came loose",
            "diapers leaked at night",
            "paint is peeling",
        ),
    ),
    "Books & Stationery": (
        (
            "print quality is clear",
            "paper does not bleed with ink pens",
            "binding is strong",
            "pens write smoothly",
            "arrived without bent corners",
        ),
        (
            "pages were missing",
            "ink bleeds through",
            "binding came apart",
            "pens dried up quickly",
            "cover was bent",
        ),
    ),
    "Automotive & Motorbike": (
        (
            "fits my scooter perfectly",
            "cleans without scratching",
            "light is bright at night",
            "holder stays firm on bumpy roads",
            "easy to fit myself",
        ),
        (
            "did not fit my bike model",
            "left scratches on the paint",
            "light flickers",
            "holder loosens on bumpy roads",
            "needed a mechanic to fit",
        ),
    ),
    "Nepali Handicrafts": (
        (
            "handwork is fine and neat",
            "smells of real incense",
            "colours are rich",
            "feels like the ones in Thamel",
            "packed carefully with paper",
        ),
        (
            "handwork looks machine made",
            "incense smell is weak",
            "colours look faded",
            "smaller than expected",
            "arrived with a crack",
        ),
    ),
}
OPENERS = {
    "good": (
        "Good product.",
        "Happy with this.",
        "Works as described.",
        "Decent purchase.",
        "Satisfied overall.",
        "Better than I expected.",
    ),
    "mixed": (
        "It is okay.",
        "Average for the price.",
        "Some good, some bad.",
        "Not bad, not great.",
    ),
    "bad": ("Disappointed.", "Not worth it.", "Would not buy again.", "Quality is poor."),
}
DELIVERY = (
    "Delivery to Lalitpur took three days.",
    "The rider called before coming.",
    "Arrived a day late but well packed.",
    "Gave the code to the rider and it was done.",
    "Delivery was quick inside the ring road.",
    "Took a week to reach Pokhara.",
)
NEPALI = (
    "ekdam ramro",
    "paisa wasool",
    "thikai cha",
    "ramro chaina",
    "sasto ra ramro",
    "dherai ramro lagyo",
)
PROMO = (
    "Best product ever!!!",
    "Amazing quality, must buy!",
    "Superb product, 100% original!",
    "Excellent excellent excellent!",
    "Wow, just wow!",
    "Top class product!!",
    "Best quality in Nepal!",
)
PROMO_MIDDLE = (
    "Totally worth every rupee.",
    "Everyone should buy {brand} {name}.",
    "{brand} never disappoints.",
    "Perfect {name}, perfect seller.",
    "Five stars is not enough for {name}.",
    "Original {brand} product, trust me.",
)
PROMO_END = (
    "Highly recommended to all!",
    "Go for it without thinking!",
    "Best seller on Cartmandu!",
    "Buy now, you will not regret!",
    "Thank you seller, love it!",
)
ATTACK = (
    "Worst product ever.",
    "Totally fake, do not buy.",
    "Seller is a cheat.",
    "Waste of money!!!",
    "Fake item, avoid this seller.",
    "Complete scam.",
)


@dataclass(frozen=True)
class Listing:
    slug: str
    category: str
    seller: str
    brand: str
    name: str  # a short form of the title, as reviewers write it


@dataclass(frozen=True)
class ReviewRules:
    """Every assumption in one place. Changing one changes the data, and the report says which."""

    days: int = 180
    genuine_reviewers: int = 5_000
    genuine_reviews: int = 10_000
    reviewer_age_mean_days: float = 240.0  # how long genuine reviewers have had accounts
    delivery_to_review_mean_days: float = 6.0
    rating_mean: float = 4.0
    quality_sd: float = 0.7  # hidden per-product quality behind genuine ratings
    rating_noise_sd: float = 0.9
    gushing_share: float = 0.25  # genuine 5-star reviews written like an advert
    one_liner_share: float = 0.15  # genuine reviews of a single short sentence
    nepali_share: float = 0.25  # reviews with a Romanized Nepali phrase
    delivery_note_share: float = 0.35
    dishonest_sellers: int = 4  # of the 15, the ones that run review rings
    promo_campaigns: int = 60
    attack_campaigns: int = 20
    ring_size: tuple[int, int] = (4, 10)  # accounts per campaign
    products_per_campaign: tuple[int, int] = (1, 3)
    careful_share: float = 0.5  # campaigns that spread out, use old accounts and plain words
    burst_days: float = 2.0  # how quickly a careless campaign posts
    careful_days: float = 25.0
    new_account_days: float = 10.0  # a careless ring's accounts are made this recently
    edit_chance: float = 0.3  # each word of the shared script changed per account


@dataclass(frozen=True)
class RawReview:
    """A review and the facts the API would have when it is posted."""

    day: float
    fake: bool
    kind: str  # "genuine", "promo" or "attack" (for checks; never a feature)
    careful: bool
    text: str
    rating: int
    account_age_days: float
    reviews_last_24h: int
    product_rating_mean: float | None
    product_rating_count: int
    days_since_delivery: float
    reviewer_reviews_before: int
    reviewer_reviews_same_seller: int
    recent_texts: tuple[str, ...]


@dataclass(frozen=True)
class _Plan:
    day: float
    reviewer: tuple[str, int]  # ("g", n) for a genuine reviewer, ("r", n) for a ring account
    made_on: float  # the day the account was made (negative: before the period)
    item: int
    rating: int
    text: str
    gap: float  # days from delivery to the review
    kind: str
    careful: bool


def short_name(title: str) -> str:
    words = title.replace("(", " ").replace(")", " ").split()
    return " ".join(words[:3])


def _genuine_text(rng: np.random.Generator, item: Listing, rating: int, rules: ReviewRules) -> str:
    liked, disliked = ASPECTS.get(item.category, ASPECTS["Home & Lifestyle"])
    mood = "good" if rating >= 4 else "mixed" if rating == 3 else "bad"
    if rng.uniform() < rules.one_liner_share:
        return str(rng.choice(OPENERS[mood]))
    if rating == 5 and rng.uniform() < rules.gushing_share:
        parts = [str(rng.choice(PROMO)), f"Really like this {item.name}."]
        parts.append(str(rng.choice(liked)).capitalize() + ".")
        if rng.uniform() < 0.5:  # real fans also write "Highly recommended!"
            parts.append(str(rng.choice(PROMO_END)))
    else:
        parts = [str(rng.choice(OPENERS[mood]))]
        good_n = {"good": 2, "mixed": 1, "bad": 0}[mood]
        bad_n = {"good": int(rng.uniform() < 0.3), "mixed": 1, "bad": 2}[mood]
        picks = list(rng.choice(liked, size=good_n, replace=False)) + list(
            rng.choice(disliked, size=bad_n, replace=False)
        )
        parts += [str(p).capitalize() + "." for p in picks]
    if rng.uniform() < rules.delivery_note_share:
        parts.append(str(rng.choice(DELIVERY)))
    return " ".join(parts)


def _with_nepali(rng: np.random.Generator, text: str, share: float) -> str:
    """Add a Romanized Nepali phrase at the same rate to every review, genuine or fake, so the
    model cannot learn that writing Nepali looks suspicious (or trustworthy)."""
    return f"{text} {str(rng.choice(NEPALI)).capitalize()}." if rng.uniform() < share else text


def _script(
    rng: np.random.Generator, item: Listing, attack: bool, careful: bool, rules: ReviewRules
) -> str:
    """The text a campaign's accounts copy, each with small changes."""
    if careful:  # ordinary wording: a ring that imitates a genuine review
        return _genuine_text(
            rng, item, 1 if attack else 5, replace(rules, gushing_share=0.0, one_liner_share=0.0)
        )
    if attack:
        return " ".join(str(s) for s in rng.choice(ATTACK, size=2, replace=False))
    middle = str(rng.choice(PROMO_MIDDLE)).format(brand=item.brand or "this", name=item.name)
    return f"{rng.choice(PROMO)} {middle} {rng.choice(PROMO_END)}"


def _edit(rng: np.random.Generator, script: str, chance: float) -> str:
    fillers = ("really", "very", "so", "truly", "honestly", "just")
    words = script.split()
    out = []
    for w in words:
        roll = rng.uniform()
        if roll < chance / 3:
            continue  # drop a word
        out.append(w)
        if roll > 1 - chance / 3:
            out.append(str(rng.choice(fillers)))
    return " ".join(out) or script


def generate(
    listings: list[Listing], rules: ReviewRules, seed: int = SEED
) -> tuple[list[RawReview], dict[str, object]]:
    rng = np.random.default_rng(seed)
    n = len(listings)
    quality = rng.normal(0.0, rules.quality_sd, n)
    appeal = np.exp(rng.normal(0.0, 1.0, n))
    sellers = sorted({x.seller for x in listings})
    dishonest = set(
        rng.choice(sellers, size=min(rules.dishonest_sellers, len(sellers)), replace=False)
    )
    by_seller: dict[str, list[int]] = defaultdict(list)
    for i, x in enumerate(listings):
        by_seller[x.seller].append(i)

    planned: list[_Plan] = []
    made_on = -rng.exponential(rules.reviewer_age_mean_days, rules.genuine_reviewers)
    for _ in range(rules.genuine_reviews):
        reviewer = int(rng.integers(rules.genuine_reviewers))
        item = int(rng.choice(n, p=appeal / appeal.sum()))
        stars = rules.rating_mean + quality[item] + rng.normal(0.0, rules.rating_noise_sd)
        rating = int(min(5, max(1, round(stars))))
        planned.append(
            _Plan(
                day=float(rng.uniform(0, rules.days)),
                reviewer=("g", reviewer),
                made_on=float(made_on[reviewer]),
                item=item,
                rating=rating,
                text=_with_nepali(
                    rng, _genuine_text(rng, listings[item], rating, rules), rules.nepali_share
                ),
                gap=float(rng.exponential(rules.delivery_to_review_mean_days)) + 0.05,
                kind="genuine",
                careful=False,
            )
        )
    ring_id = 0
    for c in range(rules.promo_campaigns + rules.attack_campaigns):
        attack = c >= rules.promo_campaigns
        owner = str(rng.choice(sorted(dishonest)))
        pool = (
            [i for s in sellers if s != owner for i in by_seller[s]] if attack else by_seller[owner]
        )
        careful = bool(rng.uniform() < rules.careful_share)
        k = int(rng.integers(rules.products_per_campaign[0], rules.products_per_campaign[1] + 1))
        products = [int(i) for i in rng.choice(pool, size=min(k, len(pool)), replace=False)]
        scripts = [_script(rng, listings[i], attack, careful, rules) for i in products]
        size = int(rng.integers(rules.ring_size[0], rules.ring_size[1] + 1))
        span = rules.careful_days if careful else rules.burst_days
        start = float(rng.uniform(0, rules.days - span))
        for _ in range(size):
            ring_id += 1
            age = float(
                rng.exponential(rules.reviewer_age_mean_days)
                if careful
                else rng.uniform(0, rules.new_account_days)
            )
            gap_mean = rules.delivery_to_review_mean_days if careful else 0.3
            for item, script in zip(products, scripts, strict=True):
                day = start + float(rng.uniform(0, span))
                stars = 1 if attack else (5 if not careful or rng.uniform() < 0.7 else 4)
                planned.append(
                    _Plan(
                        day=day,
                        reviewer=("r", ring_id),
                        made_on=day - age,
                        item=item,
                        rating=stars,
                        text=_with_nepali(
                            rng, _edit(rng, script, rules.edit_chance), rules.nepali_share
                        ),
                        gap=float(rng.exponential(gap_mean)) + 0.02,
                        kind="attack" if attack else "promo",
                        careful=careful,
                    )
                )
    planned.sort(key=lambda p: p.day)

    out: list[RawReview] = []
    ratings: dict[int, list[int]] = defaultdict(list)
    posted: dict[tuple[str, int], list[tuple[float, str]]] = defaultdict(
        list
    )  # reviewer -> (day, seller)
    seller_texts: dict[str, deque[str]] = defaultdict(lambda: deque(maxlen=50))
    for p in planned:
        listing = listings[p.item]
        earlier = posted[p.reviewer]
        product_ratings = ratings[p.item]
        out.append(
            RawReview(
                day=p.day,
                fake=p.kind != "genuine",
                kind=p.kind,
                careful=p.careful,
                text=p.text,
                rating=p.rating,
                account_age_days=max(0.0, p.day - p.made_on),
                reviews_last_24h=sum(1 for d, _ in earlier if p.day - d < 1.0),
                product_rating_mean=float(np.mean(product_ratings)) if product_ratings else None,
                product_rating_count=len(product_ratings),
                days_since_delivery=p.gap,
                reviewer_reviews_before=len(earlier),
                reviewer_reviews_same_seller=sum(1 for _, s in earlier if s == listing.seller),
                recent_texts=tuple(seller_texts[listing.seller]),
            )
        )
        product_ratings.append(p.rating)
        earlier.append((p.day, listing.seller))
        seller_texts[listing.seller].appendleft(p.text)
    hidden = {"quality": quality, "dishonest_sellers": sorted(dishonest), "rules": asdict(rules)}
    return out, hidden
