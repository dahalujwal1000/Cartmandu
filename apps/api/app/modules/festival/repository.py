"""Database access for the festival look."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.modules.festival.models import LOOK_ID, FestivalLook


def look(session: Session) -> str | None:
    return session.scalar(select(FestivalLook.look).where(FestivalLook.id == LOOK_ID))


def save_look(session: Session, look: str, chosen_by: uuid.UUID) -> None:
    """One statement, so two admins choosing at once both succeed and the later one stays."""
    values = {"look": look, "chosen_by": chosen_by}
    session.execute(
        insert(FestivalLook)
        .values(id=LOOK_ID, **values)
        .on_conflict_do_update(
            index_elements=[FestivalLook.id], set_={**values, "updated_at": func.now()}
        )
    )
