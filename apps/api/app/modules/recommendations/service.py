"""Recommendations (AGENTS.md 9.2 to 9.5, ADR 0018).

The API tells the ML recommender which products a shopper touched (bought, has in the cart,
viewed recently) and never who they are. The answer is checked, trimmed to products that are
live and in stock, and topped up from the popularity fallback. If the recommender is off, slow
(over 300 ms) or answers oddly, the whole list is the fallback and a warning is logged, so a page
never waits on or breaks because of the ML service.

Fallback: best-selling products of the shopper's categories (units ordered in the last 90 days,
newest first among equals), then best sellers overall (of those, products made in Nepal lead and
what is out of season closes), then the newest product of each category that is not in the row yet.
"""

import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core import ml
from app.core.config import get_settings
from app.modules.cart import service as cart_service
from app.modules.catalog import service as catalog_service
from app.modules.catalog.schemas import ProductSort, ProductSummary
from app.modules.escrow import service as escrow_service
from app.modules.recommendations.schemas import (
    BecauseProduct,
    Recommendation,
    RecommendationList,
)

log = logging.getLogger(__name__)
MODEL_REASONS = frozenset({"chosen_together", "similar"})
POPULAR_WINDOW = timedelta(days=90)
MAX_SEEN = 20  # recently viewed products the browser may send
MAX_TOUCHES = 50
LEAD_POOL = 2  # of this many times the places, the best sellers: which of them come first


@dataclass(frozen=True)
class Touch:
    slug: str
    kind: str  # "view", "cart" or "purchase", as the recommender weighs them


@dataclass(frozen=True)
class _Pick:
    slug: str
    reason: str
    because: str


def _ask_model(
    touches: Sequence[Touch], exclude: set[str], k: int
) -> tuple[list[_Pick], str | None, bool]:
    """(picks, model version, fell back). Asks for extra so unavailable products can be dropped."""
    settings = get_settings()
    payload = {
        "touches": [{"slug": t.slug, "kind": t.kind} for t in touches[:MAX_TOUCHES]],
        "exclude": sorted(exclude)[:100],
        "k": min(50, k * 2),
    }
    try:
        body = ml.post_json("/v1/recommend", payload, timeout_ms=settings.ml_recommend_timeout_ms)
        picks = [
            _Pick(str(i["slug"]), str(i["reason"]), str(i["because"]))
            for i in body["items"]
            if str(i["reason"]) in MODEL_REASONS
        ]
        version = str(body["model_version"])[:80]
    except ml.MlUnavailable as exc:
        log.warning("Recommender unavailable (%s); showing popular products", exc)
        return [], None, True
    except (KeyError, TypeError, ValueError) as exc:
        log.warning("Recommender answer not understood (%s); showing popular products", exc)
        return [], None, True
    return picks, version, False


def _popular(
    session: Session, categories: Sequence[str], skip: set[str], k: int
) -> list[Recommendation]:
    if k <= 0:
        return []
    sold = escrow_service.units_ordered(session, datetime.now(UTC) - POPULAR_WINDOW)
    out: list[Recommendation] = []
    taken = set(skip)

    def add(products: Sequence[ProductSummary], reason: str) -> None:
        ranked = sorted(products, key=lambda p: -sold.get(p.slug, 0))  # stable: newest first
        for p in ranked:
            if len(out) < k and p.in_stock and p.slug not in taken:
                taken.add(p.slug)
                why = reason if reason != "popular" or sold.get(p.slug) else "new_arrival"
                out.append(Recommendation(product=p, reason=why))

    def lead(products: Sequence[ProductSummary]) -> None:
        """The best sellers. Among them what is made in Nepal comes first, and what nobody
        needs at this time of the year last."""
        free = [p for p in products if p.in_stock and p.slug not in taken]
        top = sorted(free, key=lambda p: -sold.get(p.slug, 0))[: (k - len(out)) * LEAD_POOL]
        top.sort(key=lambda p: (not p.in_season, not p.is_local_product))
        for p in top[: k - len(out)]:
            taken.add(p.slug)
            out.append(Recommendation(product=p, reason="popular"))

    for category in categories:
        page = catalog_service.list_products(
            session, category=category, sort=ProductSort.NEWEST, limit=catalog_service.MAX_PAGE_SIZE
        )
        add(page.items, "more_in_category")
        if len(out) >= k:
            return out
    best = catalog_service.summaries_by_slugs(session, list(sold))
    lead(list(best.values()))
    if len(out) < k:
        newest = catalog_service.list_products(
            session, sort=ProductSort.VARIED, limit=catalog_service.MAX_PAGE_SIZE
        )
        there = {r.product.category.slug for r in out}
        add(
            sorted(newest.items, key=lambda p: (not p.in_season, p.category.slug in there)),
            "popular",
        )
    return out


def recommend(
    session: Session,
    touches: Sequence[Touch],
    *,
    exclude: set[str],
    categories: Sequence[str],
    k: int,
) -> RecommendationList:
    """Model picks first, live and in stock, then the fallback to fill up to k."""
    picks, version, fell_back = _ask_model(touches, exclude, k) if touches else ([], None, False)
    cards = catalog_service.summaries_by_slugs(
        session, list({p.slug for p in picks} | {p.because for p in picks})
    )
    items: list[Recommendation] = []
    shown = set(exclude) | {t.slug for t in touches}
    for pick in picks:
        card, because = cards.get(pick.slug), cards.get(pick.because)
        if len(items) >= k or card is None or not card.in_stock or pick.slug in shown:
            continue
        shown.add(pick.slug)
        items.append(
            Recommendation(
                product=card,
                reason=pick.reason,  # checked against MODEL_REASONS
                because=BecauseProduct(
                    slug=because.slug, name_en=because.name_en, name_ne=because.name_ne
                )
                if because is not None
                else None,
            )
        )
    items += _popular(session, categories, shown, k - len(items))
    return RecommendationList(items=items, fallback=fell_back, model_version=version)


def for_product(session: Session, slug: str, *, k: int) -> RecommendationList:
    """Products to show on a product page: what goes with it or is like it."""
    card = catalog_service.summaries_by_slugs(session, [slug]).get(slug)
    if card is None:
        raise catalog_service.ProductNotFoundError()
    return recommend(
        session, [Touch(slug, "view")], exclude={slug}, categories=[card.category.slug], k=k
    )


def for_shopper(
    session: Session, shopper: cart_service.Shopper, seen: Sequence[str], *, k: int
) -> RecommendationList:
    """Products for a shopper's home page, from their orders, cart and recently viewed products
    (the browser keeps that list and sends it; the server stores no browsing history)."""
    bought: list[str] = []
    if shopper.user_id is not None or shopper.guest_token:
        orders = escrow_service.list_orders(
            session,
            buyer_id=shopper.user_id,
            guest_token_hash=None
            if shopper.user_id is not None
            else cart_service.hash_token(shopper.guest_token or ""),
            limit=10,
        )
        bought = [item.product_slug for order in orders for item in order.items]
    cart = cart_service.view(session, shopper)
    in_cart = [line.product_slug for group in cart.groups for line in group.items]
    touches = (
        [Touch(s, "purchase") for s in dict.fromkeys(bought)]
        + [Touch(s, "cart") for s in dict.fromkeys(in_cart)]
        + [Touch(s, "view") for s in dict.fromkeys(seen[:MAX_SEEN])]
    )
    # Fallback categories: those of the products touched, most touched first.
    cards = catalog_service.summaries_by_slugs(session, list({t.slug for t in touches}))
    weight: dict[str, int] = {}
    for t in touches:
        card = cards.get(t.slug)
        if card is not None:
            weight[card.category.slug] = weight.get(card.category.slug, 0) + 1
    categories = sorted(weight, key=lambda c: -weight[c])[:3]
    return recommend(
        session, touches, exclude=set(bought) | set(in_cart), categories=categories, k=k
    )
