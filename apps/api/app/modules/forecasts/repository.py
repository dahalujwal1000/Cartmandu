import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.modules.forecasts.models import DemandForecast


def save(session: Session, values: dict[str, object]) -> None:
    """Insert or replace the listing's forecast (one row per offer)."""
    statement = insert(DemandForecast).values(id=uuid.uuid4(), **values)
    session.execute(
        statement.on_conflict_do_update(
            index_elements=[DemandForecast.offer_id],
            set_={k: statement.excluded[k] for k in values if k != "offer_id"}
            | {"updated_at": func.now()},
        )
    )


def for_offers(session: Session, offer_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, DemandForecast]:
    if not offer_ids:
        return {}
    rows = session.scalars(
        select(DemandForecast).where(DemandForecast.offer_id.in_(list(offer_ids)))
    )
    return {r.offer_id: r for r in rows}
