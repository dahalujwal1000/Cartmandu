"""Complaints to Cartmandu (ADR 0047).

Anybody can complain, with or without an account. The complaint gets a number and a last day for
the answer. An admin answers once; the admin module writes the audit row.
"""

import re
import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, DomainError, NotFoundError
from app.core.phone import parse_mobile
from app.core.rate_limit import WrongAnswers
from app.modules.catalog.service import KATHMANDU
from app.modules.complaints.models import Complaint
from app.modules.complaints.schemas import (
    AdminComplaint,
    AdminComplaintPage,
    ComplaintIn,
    ComplaintOut,
)
from app.modules.notifications import service as notifications_service
from app.modules.users import service as users_service
from app.modules.users.service import User

PAGE = 20
MINE = 50
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
_MOBILE = re.compile(r"9\d{9}")
_NUMBER = re.compile(r"(?:C[\s-]*)?(\d{1,12})", re.IGNORECASE)
wrong_answers = WrongAnswers("complaint-lookup-wrong")


class ContactNeededError(DomainError):
    code = "contact_needed"
    title = "Give a mobile number or an email address"


class ComplaintNotFoundError(NotFoundError):
    code = "complaint_not_found"
    title = "Complaint not found"


class ComplaintAnsweredError(ConflictError):
    code = "complaint_answered"
    title = "This complaint already has an answer"


def _today() -> date:
    return datetime.now(UTC).astimezone(KATHMANDU).date()


def parse_contact(text: str) -> str | None:
    """An email in small letters or a ten-digit mobile number; None if it is neither."""
    if _EMAIL.fullmatch(text.strip()):
        return text.strip().lower()
    mobile = parse_mobile(text)
    return mobile if _MOBILE.fullmatch(mobile) else None


def _out(row: Complaint) -> ComplaintOut:
    return ComplaintOut(
        number=row.shown_number,
        topic=row.topic,
        order_number=row.order_number,
        message=row.message,
        created_at=row.created_at,
        answer_by=row.answer_by,
        answer=row.answer,
        answered_at=row.answered_at,
    )


def complain(session: Session, user: User | None, body: ComplaintIn) -> ComplaintOut:
    contact = (user.email or user.phone) if user else parse_contact(body.contact or "")
    if not contact:
        raise ContactNeededError()
    row = Complaint(
        user_id=user.id if user else None,
        contact=contact,
        topic=body.topic,
        order_number=body.order_number or None,
        message=body.message,
        answer_by=_today() + timedelta(days=get_settings().complaint_answer_days),
    )
    session.add(row)
    session.commit()
    return _out(row)


def mine(session: Session, user_id: uuid.UUID) -> list[ComplaintOut]:
    rows = session.scalars(
        select(Complaint)
        .where(Complaint.user_id == user_id)
        .order_by(Complaint.number.desc())
        .limit(MINE)
    )
    return [_out(row) for row in rows]


def look_up(session: Session, number: str, contact: str) -> ComplaintOut:
    """For somebody without an account. One answer for a wrong number and a wrong contact."""
    match = _NUMBER.fullmatch(number.strip())
    parsed, known = int(match[1]) if match else None, parse_contact(contact)
    keys = [f"number:{parsed}"] * (parsed is not None) + [f"contact:{known}"] * bool(known)
    wrong_answers.check(*keys)
    row = session.scalar(
        select(Complaint).where(
            Complaint.number == parsed, Complaint.contact == known, Complaint.user_id.is_(None)
        )
    )
    if row is None:
        wrong_answers.add(*keys)
        raise ComplaintNotFoundError()
    return _out(row)


# --- Admins ----------------------------------------------------------------------------------


def open_count(session: Session) -> int:
    query = select(func.count()).select_from(Complaint).where(Complaint.answered_at.is_(None))
    return session.scalar(query) or 0


def for_admin(session: Session, *, answered: bool, offset: int) -> AdminComplaintPage:
    """Open ones by their last day, answered ones by the latest answer."""
    where = Complaint.answered_at.is_not(None) if answered else Complaint.answered_at.is_(None)
    order = Complaint.answered_at.desc() if answered else Complaint.answer_by.asc()
    total = session.scalar(select(func.count()).select_from(Complaint).where(where)) or 0
    rows = session.scalars(
        select(Complaint).where(where).order_by(order, Complaint.number).limit(PAGE).offset(offset)
    ).all()
    names = users_service.full_names(session, [row.user_id for row in rows if row.user_id])
    return AdminComplaintPage(
        items=[
            AdminComplaint(
                **_out(row).model_dump(),
                id=row.id,
                name=names.get(row.user_id) if row.user_id else None,
                contact=row.contact,
                late=row.answered_at is None and row.answer_by < _today(),
            )
            for row in rows
        ],
        total=total,
        next_offset=offset + PAGE if offset + PAGE < total else None,
    )


def answer(session: Session, admin_id: uuid.UUID, complaint_id: uuid.UUID, text: str) -> Complaint:
    """Does not commit: the admin service audits it."""
    row = session.get(Complaint, complaint_id, with_for_update=True, populate_existing=True)
    if row is None:
        raise ComplaintNotFoundError()
    if row.answered_at is not None:
        raise ComplaintAnsweredError()
    row.answer, row.answered_at, row.answered_by = text, datetime.now(UTC), admin_id
    if row.user_id is not None:
        notifications_service.complaint_answered(session, row.user_id, number=row.shown_number)
    return row


# --- The person's own data (M4) --------------------------------------------------------------


def export_for(session: Session, user_id: uuid.UUID) -> list[dict[str, object]]:
    rows = session.scalars(
        select(Complaint).where(Complaint.user_id == user_id).order_by(Complaint.number)
    )
    return [_out(row).model_dump(mode="json") for row in rows]


def delete_for_user(session: Session, user_id: uuid.UUID) -> None:
    """Account deletion. Does not commit."""
    session.execute(delete(Complaint).where(Complaint.user_id == user_id))
