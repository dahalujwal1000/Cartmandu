"""Ads (ADR 0032): pick what fills each home page slot, check and record impressions and clicks.

Rules, in the order a slot is filled:
- a campaign runs between its start and end, and only while `active`;
- paid campaigns need an active, verified seller, and stop for the day once today's billable
  clicks reach the daily budget;
- a visitor sees one campaign at most 3 times a day (frequency cap);
- the highest bid wins; ties go to the older campaign, so the choice is explainable;
- a sponsored product must be live, in stock and sold by the advertiser.
Ads only fill reserved slots: organic search and lists never see them. No money moves: spend is
billable clicks times the bid, reported to admins, never charged (AGENTS.md rule 1).
"""

import hashlib
import hmac
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import DomainError
from app.modules.ads.models import AdCampaign, AdCampaignProduct, AdEvent
from app.modules.ads.schemas import (
    AdCampaignStats,
    AdCreative,
    BrandRow,
    HomeAds,
    HouseAd,
    SponsoredProduct,
)
from app.modules.catalog import service as catalog_service
from app.modules.catalog.schemas import ProductSummary
from app.modules.users import service as users_service

FREQUENCY_CAP = 3  # impressions of one campaign per visitor per day
LEADERBOARD_MAX = 3
SPONSORED_MAX = 2  # 2 of the 8 "Picked for you" cards: 25%
BRAND_ROW_PRODUCTS = 3


class InvalidAdTokenError(DomainError):
    status_code = 400
    code = "invalid_ad_token"
    title = "That ad token is not valid"


def _day(now: datetime) -> str:
    return now.astimezone(UTC).strftime("%Y%m%d")


def _sign(payload: str) -> str:
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, f"ads:{payload}".encode(), hashlib.sha256).hexdigest()[:32]


def make_token(campaign_id: uuid.UUID, now: datetime) -> str:
    payload = f"{campaign_id}.{_day(now)}"
    return f"{payload}.{_sign(payload)}"


def read_token(token: str, now: datetime) -> uuid.UUID:
    """The campaign a token was issued for, today or yesterday (a page left open overnight)."""
    try:
        campaign, day, sig = token.split(".")
        campaign_id = uuid.UUID(campaign)
    except ValueError as exc:
        raise InvalidAdTokenError() from exc
    fresh = {_day(now), _day(now - timedelta(days=1))}
    if day not in fresh or not hmac.compare_digest(sig, _sign(f"{campaign}.{day}")):
        raise InvalidAdTokenError()
    return campaign_id


def visitor_hash(visitor_token: str) -> str:
    """The anonymous cookie, hashed with the server secret: not reversible, not linkable."""
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, f"visitor:{visitor_token}".encode(), hashlib.sha256).hexdigest()


# --- Choosing ----------------------------------------------------------------------------------


@dataclass
class _Today:
    spend: dict[uuid.UUID, int]
    seen: dict[uuid.UUID, int]


def _today(session: Session, visitor: str | None, now: datetime) -> _Today:
    start = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    spend = dict(
        session.execute(
            select(AdEvent.campaign_id, func.sum(AdEvent.cost_paisa))
            .where(AdEvent.created_at >= start, AdEvent.billable.is_(True))
            .group_by(AdEvent.campaign_id)
        ).all()
    )
    seen: dict[uuid.UUID, int] = {}
    if visitor:
        seen = dict(
            session.execute(
                select(AdEvent.campaign_id, func.count())
                .where(
                    AdEvent.created_at >= start,
                    AdEvent.kind == "impression",
                    AdEvent.visitor_hash == visitor,
                )
                .group_by(AdEvent.campaign_id)
            ).all()
        )
    return _Today(spend={k: int(v or 0) for k, v in spend.items()}, seen=seen)


def _running(session: Session, now: datetime) -> list[AdCampaign]:
    return list(
        session.scalars(
            select(AdCampaign)
            .where(
                AdCampaign.active.is_(True),
                AdCampaign.starts_at <= now,
                (AdCampaign.ends_at.is_(None)) | (AdCampaign.ends_at > now),
            )
            .order_by(AdCampaign.bid_paisa.desc(), AdCampaign.created_at, AdCampaign.id)
        )
    )


def _products(
    session: Session, campaign_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    rows = session.execute(
        select(AdCampaignProduct.campaign_id, AdCampaignProduct.product_id)
        .where(AdCampaignProduct.campaign_id.in_(campaign_ids))
        .order_by(AdCampaignProduct.position)
    ).all()
    out: dict[uuid.UUID, list[uuid.UUID]] = {}
    for campaign_id, product_id in rows:
        out.setdefault(campaign_id, []).append(product_id)
    return out


def home_ads(session: Session, visitor: str | None, now: datetime | None = None) -> HomeAds:
    now = now or datetime.now(UTC)
    today = _today(session, visitor, now)
    campaigns = _running(session, now)
    advertisers = {c.advertiser_id for c in campaigns if c.advertiser_id}
    sellers = users_service.get_seller_summaries(session, list(advertisers))
    sold = {
        sid: set(catalog_service.product_ids_sold_by(session, sid))
        for sid in advertisers
        if sid in sellers
        and sellers[sid].verified
        and users_service.get_active_user(session, sid) is not None
    }
    promoted = _products(session, [c.id for c in campaigns])
    cards = catalog_service.summaries_by_ids(
        session, list({p for ids in promoted.values() for p in ids})
    )

    def eligible(c: AdCampaign) -> bool:
        if c.is_house:
            return True
        if c.advertiser_id not in sold:
            return False
        if c.daily_budget_paisa is not None and today.spend.get(c.id, 0) >= c.daily_budget_paisa:
            return False
        return today.seen.get(c.id, 0) < FREQUENCY_CAP

    def items(c: AdCampaign) -> list[ProductSummary]:
        """The campaign's products a buyer could order now from this advertiser."""
        mine = sold.get(c.advertiser_id, set()) if c.advertiser_id else set()
        return [
            cards[p]
            for p in promoted.get(c.id, [])
            if p in cards and cards[p].in_stock and (c.is_house or p in mine)
        ]

    def creative(c: AdCampaign) -> AdCreative:
        shown = items(c)
        image = shown[0].image if shown else None
        return AdCreative(
            campaign_id=c.id,
            brand=c.brand,
            headline=c.headline,
            sub=c.sub,
            cta=c.cta,
            href=c.href,
            image_url=image.thumb if image else None,
            image_alt=image.alt if image else None,
            bg=c.bg,
            fg=c.fg,
            audience=c.audience,
            token=make_token(c.id, now),
        )

    def house(c: AdCampaign) -> HouseAd:
        return HouseAd(headline=c.headline, sub=c.sub, cta=c.cta, href=c.href)

    by_slot: dict[str, list[AdCampaign]] = {}
    for c in campaigns:
        if eligible(c):
            by_slot.setdefault(c.slot, []).append(c)

    def first_house(slot: str) -> HouseAd | None:
        found = next((c for c in by_slot.get(slot, []) if c.is_house), None)
        return house(found) if found else None

    def paid(slot: str) -> list[AdCampaign]:
        return [c for c in by_slot.get(slot, []) if not c.is_house]

    used: set[uuid.UUID] = set()  # no product twice among the ads
    sponsored: list[SponsoredProduct] = []
    for c in paid("home_grid_sponsored"):
        product = next((p for p in items(c) if p.id not in used), None)
        if product is None:
            continue
        used.add(product.id)
        sponsored.append(
            SponsoredProduct(
                product=product,
                brand=c.brand,
                audience=c.audience,
                campaign_id=c.id,
                token=make_token(c.id, now),
            )
        )
        if len(sponsored) == SPONSORED_MAX:
            break

    brand_row = None
    for c in paid("home_brand_row"):
        products = [p for p in items(c) if p.id not in used][:BRAND_ROW_PRODUCTS]
        if len(products) == BRAND_ROW_PRODUCTS:
            used.update(p.id for p in products)
            seller = sellers.get(c.advertiser_id) if c.advertiser_id else None
            brand_row = BrandRow(
                creative=creative(c), shop_slug=seller.slug if seller else None, products=products
            )
            break

    split = paid("home_split_left")
    return HomeAds(
        promo=first_house("top_strip"),
        leaderboard=[creative(c) for c in paid("home_leaderboard")[:LEADERBOARD_MAX]],
        sponsored=sponsored,
        split_paid=creative(split[0]) if split else None,
        split_house=first_house("home_split_right"),
        brand_row=brand_row,
    )


# --- Recording ---------------------------------------------------------------------------------


def record_event(
    session: Session, token: str, kind: str, visitor: str, now: datetime | None = None
) -> bool:
    """Store one impression or click. False when it is ignored: beyond the frequency cap, or a
    repeat click (only the first click per visitor, campaign and day is billable)."""
    now = now or datetime.now(UTC)
    campaign = session.get(AdCampaign, read_token(token, now))
    if campaign is None:
        raise InvalidAdTokenError()
    start = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    mine_today = (
        select(func.count())
        .select_from(AdEvent)
        .where(
            AdEvent.campaign_id == campaign.id,
            AdEvent.visitor_hash == visitor,
            AdEvent.kind == kind,
            AdEvent.created_at >= start,
        )
    )
    earlier = int(session.scalar(mine_today) or 0)
    if kind == "impression":
        if earlier >= FREQUENCY_CAP:
            return False
        session.add(AdEvent(campaign_id=campaign.id, kind=kind, visitor_hash=visitor))
        session.commit()
        return True
    if earlier >= 1:
        return False  # repeat clicks are not counted (click fraud)
    cost = 0
    if not campaign.is_house:
        spent = int(
            session.scalar(
                select(func.coalesce(func.sum(AdEvent.cost_paisa), 0)).where(
                    AdEvent.campaign_id == campaign.id,
                    AdEvent.billable.is_(True),
                    AdEvent.created_at >= start,
                )
            )
            or 0
        )
        budget = campaign.daily_budget_paisa
        if budget is None or spent + campaign.bid_paisa <= budget:
            cost = campaign.bid_paisa
    session.add(
        AdEvent(
            campaign_id=campaign.id,
            kind=kind,
            visitor_hash=visitor,
            billable=cost > 0,
            cost_paisa=cost,
        )
    )
    session.commit()
    return True


def campaign_stats(session: Session) -> list[AdCampaignStats]:
    totals = {
        row.campaign_id: row
        for row in session.execute(
            select(
                AdEvent.campaign_id,
                func.count().filter(AdEvent.kind == "impression").label("impressions"),
                func.count().filter(AdEvent.kind == "click").label("clicks"),
                func.count().filter(AdEvent.billable.is_(True)).label("billable"),
                func.sum(case((AdEvent.billable.is_(True), AdEvent.cost_paisa), else_=0)).label(
                    "spend"
                ),
            ).group_by(AdEvent.campaign_id)
        )
    }
    out = []
    for c in session.scalars(select(AdCampaign).order_by(AdCampaign.slot, AdCampaign.brand)):
        t = totals.get(c.id)
        out.append(
            AdCampaignStats(
                id=c.id,
                brand=c.brand,
                slot=c.slot,
                is_house=c.is_house,
                active=c.active,
                bid_paisa=c.bid_paisa,
                daily_budget_paisa=c.daily_budget_paisa,
                impressions=int(t.impressions) if t else 0,
                clicks=int(t.clicks) if t else 0,
                billable_clicks=int(t.billable) if t else 0,
                spend_paisa=int(t.spend or 0) if t else 0,
            )
        )
    return out


def set_active(session: Session, campaign_id: uuid.UUID, active: bool) -> AdCampaign | None:
    campaign = session.get(AdCampaign, campaign_id)
    if campaign is not None:
        campaign.active = active
    return campaign


# --- Demo data (make seed) ---------------------------------------------------------------------

# Advertisers are the synthetic seed shops, so "Promoted by" names the shop that sells the item.
# Bids and budgets are demo values in paisa; no money moves.
DEMO_PAID = (
    # slot, shop, headline, sub, audience, bg, fg, bid, daily budget
    ("home_leaderboard", "Everest Sports Nepal", "Gear up for the hills",
     "Trekking and sports kit, shipped from Kathmandu.", "Sports and outdoor",
     "#0e3b3a", "#ffffff", 1_500, 50_000),
    ("home_leaderboard", "Kathmandu Gadget Hub", "Phones and gadgets, every offer compared",
     "Pay when it reaches you. Cash on delivery available.", "Electronics",
     "#2a2b5e", "#ffffff", 1_200, 40_000),
    ("home_leaderboard", "Thamel Handicraft House", "Made by hand in the valley",
     "Singing bowls, felt and lokta paper from Thamel workshops.", "Nepali handicrafts",
     "#7a3e12", "#ffffff", 1_000, 30_000),
    ("home_grid_sponsored", "Newroad Electronics", "", "", "Electronics",
     "#2a2b5e", "#ffffff", 800, 20_000),
    ("home_grid_sponsored", "Himalayan Fashion Point", "", "", "Fashion",
     "#2a2b5e", "#ffffff", 700, 20_000),
    ("home_split_left", "Kalimati Kirana Pasal", "Your weekly groceries, delivered",
     "Rice, dal, oil and chiya from Kalimati.", "Groceries",
     "#2f4a2a", "#ffffff", 900, 30_000),
    ("home_brand_row", "Baneshwor Book Corner", "Books for every reader",
     "Textbooks, novels and stationery from Baneshwor.", "Books and stationery",
     "#efe6d4", "#1c1c28", 600, 20_000),
)  # fmt: skip

DEMO_HOUSE = (
    ("top_strip", "Winter warmers",
     "Jackets and warm clothes from Nepali sellers, delivery price shown before you pay.",
     "Shop warm clothes", "/products?q=jacket"),
    ("home_split_right", "Sell on Cartmandu",
     "Reach buyers across Nepal. You are paid when the order reaches them, so buyers trust "
     "you from day one.", "Open a store", "/register?as=seller"),
)  # fmt: skip


def seed_demo(session: Session) -> int:
    """Create the demo campaigns once (safe to re-run). Returns how many were created."""
    if session.scalar(select(func.count()).select_from(AdCampaign)):
        return 0
    created = 0
    for slot, headline, sub, cta, href in DEMO_HOUSE:
        session.add(
            AdCampaign(
                slot=slot, is_house=True, brand="Cartmandu", headline=headline, sub=sub,
                cta=cta, href=href, audience="",
            )
        )  # fmt: skip
        created += 1
    for slot, shop, headline, sub, audience, bg, fg, bid, budget in DEMO_PAID:
        seller_id = users_service.seller_id_by_business_name(session, shop)
        if seller_id is None:
            continue
        summary = users_service.get_seller_summaries(session, [seller_id]).get(seller_id)
        cards = catalog_service.summaries_by_ids(
            session, catalog_service.product_ids_sold_by(session, seller_id)
        )
        in_stock = sorted((c for c in cards.values() if c.in_stock), key=lambda c: c.name_en)
        if not in_stock or summary is None:
            continue
        campaign = AdCampaign(
            advertiser_id=seller_id, slot=slot, brand=shop, headline=headline or shop,
            sub=sub, cta="Visit the store", href=f"/shops/{summary.slug}", audience=audience,
            bg=bg, fg=fg, bid_paisa=bid, daily_budget_paisa=budget,
        )  # fmt: skip
        session.add(campaign)
        session.flush()
        for position, card in enumerate(in_stock[:BRAND_ROW_PRODUCTS]):
            session.add(
                AdCampaignProduct(campaign_id=campaign.id, product_id=card.id, position=position)
            )
        created += 1
    session.commit()
    return created
