"""Demand forecasts and restock suggestions (R26, ADR 0020; AGENTS.md 9.5: batch).

A batch (daily in the API, or `make forecast`) sends each listing's daily sales since it went
on sale (at most a year) and its stock to the ML forecaster, and keeps the answer: one row per
listing. The seller panel compares the stored reorder point with today's stock, so restocking
clears the alert at once. If the forecaster is off, slow or answers oddly, the listing keeps its
last forecast, shown as such, and raises no restock alert until a later batch succeeds.
"""

import logging
import math
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session

from app.core import ml
from app.core.config import get_settings
from app.modules.catalog import service as catalog_service
from app.modules.escrow import service as escrow_service
from app.modules.forecasts import repository
from app.modules.forecasts.models import DemandForecast
from app.modules.forecasts.schemas import RestockItem, RestockPage

log = logging.getLogger(__name__)
HISTORY_DAYS = 365  # services/ml/app/forecast.py MAX_HISTORY is 400
MAX_LISTINGS = 500


@dataclass
class BatchReport:
    forecast: int = 0
    skipped: int = 0  # listed today: no full day of sales yet
    unavailable: int = 0  # kept their last forecast


def _today(now: datetime) -> date:
    return now.astimezone(catalog_service.KATHMANDU).date()


def _ask(payload: dict[str, object]) -> tuple[list[float], float, float, str]:
    """(daily forecast, reorder point, safety stock, model version) from the forecaster."""
    settings = get_settings()
    body = ml.post_json("/v1/forecast", payload, timeout_ms=settings.ml_forecast_timeout_ms)
    daily = [float(d["units"]) for d in body["forecast"]]
    if len(daily) != payload["horizon"] or any(not math.isfinite(u) or u < 0 for u in daily):
        raise ValueError("forecast has the wrong length or impossible values")
    reorder_point = float(body["restock"]["reorder_point"])
    lead = int(str(payload["lead_time_days"]))
    safety = reorder_point - sum(daily[:lead])
    if not math.isfinite(reorder_point) or safety < -1e-6:
        raise ValueError("reorder point below the forecast demand")
    return daily, reorder_point, max(0.0, safety), str(body["model_version"])[:80]


def run_batch(session: Session, *, now: datetime) -> BatchReport:
    settings = get_settings()
    report = BatchReport()
    last_day = _today(now) - timedelta(days=1)
    first = last_day - timedelta(days=HISTORY_DAYS - 1)
    offers = catalog_service.offers_to_forecast(session)
    sales = escrow_service.daily_units_by_offer(session, first)
    for i, offer in enumerate(offers):
        start = max(first, _today(offer.listed_at))
        if start > last_day:
            report.skipped += 1
            continue
        units = sales.get(offer.offer_id, {})
        days = (last_day - start).days + 1
        payload: dict[str, object] = {
            "seller": str(offer.seller_id),
            "product": offer.product_slug,
            "horizon": settings.forecast_horizon_days,
            "last_day": last_day.isoformat(),
            "history": [units.get(start + timedelta(days=d), 0) for d in range(days)],
            "stock": offer.stock,
            "lead_time_days": settings.forecast_lead_time_days,
        }
        try:
            daily, reorder_point, safety, version = _ask(payload)
        except ml.MlUnavailable as exc:
            report.unavailable += len(offers) - i
            log.warning("Forecaster unavailable (%s); listings keep their last forecast", exc)
            break  # the service is down: the rest keep theirs too
        except (KeyError, TypeError, ValueError) as exc:
            report.unavailable += 1
            log.warning("Forecast answer not understood (%s); the listing keeps its last", exc)
            continue
        expected = sum(daily)
        repository.save(
            session,
            {
                "offer_id": offer.offer_id,
                "seller_id": offer.seller_id,
                "computed_at": now,
                "history_end": last_day,
                "daily": [round(u, 3) for u in daily],
                "expected_units": round(expected, 3),
                "reorder_point": round(reorder_point, 3),
                "order_up_to": round(expected + safety, 3),
                "lead_time_days": settings.forecast_lead_time_days,
                "model_version": version,
            },
        )
        report.forecast += 1
    session.commit()
    return report


@dataclass(frozen=True)
class Advice:
    restock_needed: bool
    suggested_quantity: int
    days_of_cover: float | None
    stale: bool


def advise(f: DemandForecast, stock: int, *, now: datetime) -> Advice:
    """Compare a stored forecast with today's stock. A forecast older than the latest run window
    is shown but raises no alert (AGENTS.md 9.5)."""
    settings = get_settings()
    stale = now - f.computed_at > timedelta(hours=settings.forecast_fresh_hours)
    daily = f.expected_units / len(f.daily) if f.daily else 0.0
    needed = not stale and daily > 0 and stock < f.reorder_point
    quantity = max(0, math.ceil(f.order_up_to - stock - 1e-9)) if needed else 0
    cover = round(stock / daily, 1) if daily > 0 else None
    return Advice(needed, quantity, cover, stale)


def restock_page(session: Session, seller_id: uuid.UUID, *, now: datetime) -> RestockPage:
    settings = get_settings()
    listings, _ = catalog_service.seller_listings(
        session, seller_id, view="all", limit=MAX_LISTINGS
    )
    listings = [x for x in listings if x.is_active]
    forecasts = repository.for_offers(session, [x.offer_id for x in listings])
    today = _today(now)
    week = escrow_service.daily_units_by_offer(session, today - timedelta(days=7), seller_id)
    items = []
    for x in listings:
        f = forecasts.get(x.offer_id)
        sold = sum(n for d, n in week.get(x.offer_id, {}).items() if d < today)
        advice = advise(f, x.stock, now=now) if f is not None else None
        items.append(
            RestockItem(
                offer_id=x.offer_id,
                product_slug=x.product_slug,
                name_en=x.name_en,
                name_ne=x.name_ne,
                variant_attributes=x.variant_attributes,
                image=x.image,
                stock=x.stock,
                sold_last_7_days=sold,
                forecast_units=round(f.expected_units, 1) if f is not None else None,
                days_of_cover=advice.days_of_cover if advice else None,
                restock_needed=advice.restock_needed if advice else False,
                suggested_quantity=advice.suggested_quantity if advice else 0,
                computed_at=f.computed_at if f is not None else None,
                stale=advice.stale if advice else False,
            )
        )
    items.sort(
        key=lambda i: (
            not i.restock_needed,
            i.days_of_cover if i.days_of_cover is not None else math.inf,
            i.name_en,
        )
    )
    newest = max(forecasts.values(), key=lambda f: f.computed_at, default=None)
    return RestockPage(
        items=items,
        alerts=sum(i.restock_needed for i in items),
        horizon_days=settings.forecast_horizon_days,
        lead_time_days=settings.forecast_lead_time_days,
        last_run=newest.computed_at if newest else None,
        model_version=newest.model_version if newest else None,
    )


def alert_count(session: Session, seller_id: uuid.UUID, *, now: datetime) -> int:
    return restock_page(session, seller_id, now=now).alerts
