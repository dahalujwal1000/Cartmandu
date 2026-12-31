"""Notifications (R22, ADR 0016): who hears about each order change, the in-app list, and the
email/SMS stub that writes each message to the API log once the change is committed. Phones with
the Android app hear of a buyer's orders too (ADR 0051).

Escrow calls `order_changed` inside the transition's transaction, so a change that rolls back
leaves no notification. Other modules use this service, never the repository or models.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy import delete as sa_delete
from sqlalchemy import event, select
from sqlalchemy.orm import Session

from app.core import push
from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.core.email import real as real_emails
from app.core.email import send_email
from app.core.errors import NotFoundError
from app.modules.auth import service as auth_service
from app.modules.notifications import repository
from app.modules.notifications.models import Channel, Notification
from app.modules.notifications.schemas import NotificationOut, NotificationPage, UnreadCount
from app.modules.users import service as users_service

log = logging.getLogger("app.notifications")
PAGE_SIZE = 20
_OUTBOX = "notifications_outbox"
_PHONES = "notifications_for_phones"

# Transition id (docs/state-machines.md) -> message for the buyer and for the seller.
# Nobody is told about their own action, and sellers never hear about orders still unpaid.
BUYER: dict[str, str] = {
    "T2": "order_confirmed",
    "T5": "order_confirmed",
    "T4": "payment_received",
    "T6": "payment_expired",
    "T3": "order_cancelled",
    "T10": "order_cancelled",
    "T18": "order_cancelled",
    "T7": "order_shipped",
    "T9": "order_shipped",
    "T16": "order_shipped",
    "T12": "delivery_failed",
    "T14": "delivery_failed",
    "T13": "order_delivered",
    "T15": "order_disputed",
    "T23": "return_contested",
    "T22": "return_rejected",
    "T8": "order_refunded",
    "T10b": "order_refunded",
    "T17": "order_refunded",
    "T21": "order_refunded",
    "T24": "order_refunded",
    "T25": "dispute_released",
}
SELLER: dict[str, str] = {
    "T2": "new_order",
    "T4": "new_order",
    "T5": "new_order",
    "T10": "order_cancelled",
    "T18": "order_cancelled",
    "T12": "delivery_failed",
    "T14": "delivery_failed",
    "T13": "order_delivered",
    "T15": "order_disputed",
    "T20": "order_disputed",
    "T19": "return_requested",
    "T8": "order_refunded",
    "T10b": "order_refunded",
    "T17": "order_refunded",
    "T21": "order_refunded",
    "T24": "order_refunded",
    "T25": "dispute_released",
}


# The seller said they cannot send an order, or let its last day pass (ADR 0041). The message
# says so: "cancelled" or "refunded" alone would leave the buyer asking why.
NOT_SENT = "order_not_sent"
NOT_SENT_TRANSITIONS = frozenset({"T8", "T10", "T10b"})
# The buyer opened the parcel with the rider and something was wrong (ADR 0044): the seller has to
# send the right one or pay back, which "delivery failed" does not say.
GIVEN_BACK = "parcel_given_back"
SHIP_REMINDER = "ship_reminder"
RETURN_ACCEPTED = "return_accepted"
COMPLAINT_ANSWERED = "complaint_answered"

# Key order updates that also go by SMS when the user has both an email and a phone (N7):
# placed, shipped, delivered and refunded. "Rider at the door" is the delivery-code SMS itself,
# sent by the delivery module; no other message ever carries the code.
SMS_UPDATES = frozenset(
    {"order_confirmed", "order_shipped", "order_delivered", "order_refunded", NOT_SENT}
)


@dataclass(frozen=True)
class OrderChange:
    transition: str
    order_id: uuid.UUID
    number: str
    buyer_id: uuid.UUID
    seller_id: uuid.UUID
    actor_id: uuid.UUID | None
    actor_role: str = ""
    given_back: bool = False  # at the door, because something was wrong (ADR 0044)


class NotificationNotFoundError(NotFoundError):
    code = "notification_not_found"
    title = "Notification not found"


def order_changed(session: Session, change: OrderChange) -> list[Notification]:
    """Queue the messages one order change sends. Does not commit; sent after the caller does."""
    made = []
    for audience, table, user_id in (
        ("buyer", BUYER, change.buyer_id),
        ("seller", SELLER, change.seller_id),
    ):
        message = table.get(change.transition)
        if change.transition in NOT_SENT_TRANSITIONS and change.actor_role in ("seller", "system"):
            message = NOT_SENT
        if change.given_back:
            message = GIVEN_BACK
        if message is None or user_id == change.actor_id:
            continue
        user = users_service.get_by_id(session, user_id)
        if user is None:  # pragma: no cover - orders keep their users (RESTRICT)
            continue
        note = Notification(
            user_id=user_id,
            kind=f"{audience}.{message}",
            order_id=change.order_id,
            payload={"number": change.number, "audience": audience},
            channel=Channel.EMAIL_STUB if user.email else Channel.SMS_STUB,
        )
        session.add(note)
        made.append(note)
        if message in users_service.muted_kinds(user):
            continue  # shown in the app only: the user turned this off outside it (M4)
        _to_phones(session, note)
        contact = user.email or user.phone or ""
        outbox = session.info.setdefault(_OUTBOX, [])
        outbox.append((note.kind, f"order {change.number}", note.channel, contact))
        if message in SMS_UPDATES and user.email and user.phone and users_service.sms_updates(user):
            outbox.append((note.kind, f"order {change.number}", Channel.SMS_STUB, user.phone))
    return made


def ship_reminder(
    session: Session, *, order_id: uuid.UUID, number: str, seller_id: uuid.UUID, ship_by: date
) -> Notification | None:
    """Tell a seller once that an order's last day to send it is near (ADR 0041). Does not
    commit; None if they already know about this day."""
    if repository.reminded_of(session, f"seller.{SHIP_REMINDER}", order_id, ship_by):
        return None
    extra = {"ship_by": ship_by.isoformat()}
    return _tell(session, seller_id, "seller", SHIP_REMINDER, order_id, number, extra)


def return_accepted(
    session: Session, *, order_id: uuid.UUID, number: str, buyer_id: uuid.UUID
) -> Notification | None:
    """The shop takes a return back (ADR 0042); the order page says how. Does not commit."""
    return _tell(session, buyer_id, "buyer", RETURN_ACCEPTED, order_id, number)


def complaint_answered(session: Session, user_id: uuid.UUID, *, number: str) -> Notification | None:
    """Cartmandu answered a complaint (ADR 0047). Does not commit."""
    return _tell(session, user_id, "buyer", COMPLAINT_ANSWERED, None, number, about="complaint")


def _tell(
    session: Session,
    user_id: uuid.UUID,
    audience: str,
    message: str,
    order_id: uuid.UUID | None,
    number: str,
    extra: dict[str, str] | None = None,
    about: str = "order",
) -> Notification | None:
    """One message that no transition of an order sends by itself."""
    user = users_service.get_by_id(session, user_id)
    if user is None:  # pragma: no cover - orders keep their users (RESTRICT)
        return None
    note = Notification(
        user_id=user_id,
        kind=f"{audience}.{message}",
        order_id=order_id,
        payload={"number": number, "audience": audience, **(extra or {})},
        channel=Channel.EMAIL_STUB if user.email else Channel.SMS_STUB,
    )
    session.add(note)
    if message not in users_service.muted_kinds(user):
        _to_phones(session, note)
        contact = user.email or user.phone or ""
        session.info.setdefault(_OUTBOX, []).append(
            (note.kind, f"{about} {number}", note.channel, contact)
        )
    return note


def _to_phones(session: Session, note: Notification) -> None:
    """Queue a buyer's message for the phones with the app (ADR 0051). It goes through Google, so
    it says what happened to which order and nothing else; the app has the rest."""
    if not push.enabled() or note.payload.get("audience") != "buyer":
        return
    phones = auth_service.phones_of(session, note.user_id)
    if not phones:
        return
    data = {"kind": note.kind, "number": str(note.payload["number"])}
    if note.order_id is not None:
        data["order_id"] = str(note.order_id)
    session.info.setdefault(_PHONES, []).append((phones, data))


def _forget_phone(installation_id: str) -> None:
    with get_sessionmaker()() as session:
        auth_service.forget_phone(session, installation_id)


def pickup_ready(
    session: Session,
    *,
    order_id: uuid.UUID,
    number: str,
    buyer_id: uuid.UUID,
    phone: str,
    point: str,
) -> Notification:
    """The parcel reached the buyer's pickup point (N13). Always an SMS to the order's phone,
    which the buyer gives at collection; it never carries the delivery code. Does not commit."""
    note = Notification(
        user_id=buyer_id,
        kind="buyer.pickup_ready",
        order_id=order_id,
        payload={"number": number, "audience": "buyer", "point": point},
        channel=Channel.SMS_STUB,
    )
    session.add(note)
    _to_phones(session, note)
    session.info.setdefault(_OUTBOX, []).append(
        (note.kind, f"order {number}", Channel.SMS_STUB, phone)
    )
    return note


class StubSender:
    """Development stand-in for email and SMS (AGENTS.md 8.4): one line in the API log.

    The address is shown only in development and test; elsewhere it is masked.
    """

    def send(self, kind: str, subject: str, channel: Channel, contact: str) -> None:
        shown = contact if get_settings().app_env in ("development", "test") else _mask(contact)
        via = "email" if channel is Channel.EMAIL_STUB else "SMS"
        log.info("notification %s for %s by %s to %s", kind, subject, via, shown)
        # With EMAIL_SENDER=smtp also to Mailpit (M13); never to real mailboxes (ADR 0055).
        if channel is Channel.EMAIL_STUB and not real_emails():
            send_email(contact, *_email_text(kind, subject))


def _email_text(kind: str, subject: str) -> tuple[str, str]:
    what = kind.split(".", 1)[-1].replace("_", " ")
    link = f"{get_settings().web_url.rstrip('/')}/notifications"
    return (
        f"Cartmandu: {what} ({subject})",
        f"Hello,\n\nThere is news about {subject}: {what}.\n\nSee the details in your "
        f"notifications: {link}\n\nYou can choose which messages you get in your account "
        "settings.\n\nCartmandu\n",
    )


def _mask(contact: str) -> str:
    if "@" in contact:
        name, _, domain = contact.partition("@")
        return f"{name[:1]}***@{domain}"
    return contact[:2] + "*****" + contact[-3:] if len(contact) > 5 else "***"


sender = StubSender()


@event.listens_for(Session, "after_commit")
def _send_outbox(session: Session) -> None:
    for message in session.info.pop(_OUTBOX, []):
        try:
            sender.send(*message)
        except Exception:  # a failed stub must not undo or break the committed order change
            log.exception("notification %s could not be sent", message[0])
    for phones, data in session.info.pop(_PHONES, []):
        try:
            push.send_later(phones, data, _forget_phone)
        except Exception:
            log.exception("notification %s could not be sent to a phone", data["kind"])


@event.listens_for(Session, "after_rollback")
def _drop_outbox(session: Session) -> None:
    session.info.pop(_OUTBOX, None)
    session.info.pop(_PHONES, None)


# --- The in-app list ---------------------------------------------------------------------------


def product_alert(
    session: Session,
    user_id: uuid.UUID,
    kind: str,
    *,
    slug: str,
    name: str,
    price_paisa: int | None = None,
    audience: str = "buyer",
) -> Notification | None:
    """Queue a message about a product (M6, M7). Does not commit; sent after the caller does."""
    if kind not in PRODUCT_KINDS.get(audience, ()):
        raise ValueError(kind)
    user = users_service.get_by_id(session, user_id)
    if user is None:
        return None
    note = Notification(
        user_id=user_id,
        kind=f"{audience}.{kind}",
        payload={"slug": slug, "name": name, "price_paisa": price_paisa, "audience": audience},
        channel=Channel.EMAIL_STUB if user.email else Channel.SMS_STUB,
    )
    session.add(note)
    if kind not in users_service.muted_kinds(user):
        contact = user.email or user.phone or ""
        session.info.setdefault(_OUTBOX, []).append(
            (note.kind, f"product {slug}", note.channel, contact)
        )
    return note


def _out(note: Notification) -> NotificationOut:
    number = note.payload.get("number")
    price = note.payload.get("price_paisa")
    return NotificationOut(
        product_slug=note.payload.get("slug"),
        product_name=note.payload.get("name"),
        price_paisa=int(price) if price is not None else None,
        ship_by=note.payload.get("ship_by"),
        id=note.id,
        kind=note.kind,
        audience="seller" if note.kind.startswith("seller.") else "buyer",
        order_id=note.order_id,
        order_number=str(number) if number else None,
        created_at=note.created_at,
        read=note.read_at is not None,
    )


def list_for(session: Session, user_id: uuid.UUID, *, offset: int = 0) -> NotificationPage:
    rows, total = repository.page(session, user_id, offset=offset, limit=PAGE_SIZE)
    nxt = offset + len(rows) if offset + len(rows) < total else None
    return NotificationPage(
        items=[_out(n) for n in rows],
        total=total,
        unread=repository.unread_count(session, user_id),
        next_offset=nxt,
    )


def unread(session: Session, user_id: uuid.UUID) -> UnreadCount:
    return UnreadCount(unread=repository.unread_count(session, user_id))


def mark_read(session: Session, user_id: uuid.UUID, notification_id: uuid.UUID) -> None:
    """Mark one of the user's notifications read. Someone else's answers 404."""
    if repository.get_for_user(session, user_id, notification_id) is None:
        raise NotificationNotFoundError()
    repository.mark_read(session, user_id, datetime.now(UTC), notification_id)
    session.commit()


def mark_all_read(session: Session, user_id: uuid.UUID) -> None:
    repository.mark_read(session, user_id, datetime.now(UTC))
    session.commit()


# About a product, not an order: wishlist alerts (M6) and questions (M7).
PRODUCT_KINDS = {
    "buyer": ("price_drop", "back_in_stock", "question_answered"),
    "seller": ("new_question",),
}
BUYER_KINDS = sorted(
    {
        *BUYER.values(),
        *PRODUCT_KINDS["buyer"],
        NOT_SENT,
        RETURN_ACCEPTED,
        GIVEN_BACK,
        COMPLAINT_ANSWERED,
    }
)
SELLER_KINDS = sorted(
    {*SELLER.values(), *PRODUCT_KINDS["seller"], NOT_SENT, SHIP_REMINDER, GIVEN_BACK}
)


def kinds_for(role: str) -> list[str]:
    """The messages a role can receive, for the notification settings (M4)."""
    return SELLER_KINDS if role == "seller" else BUYER_KINDS


def delete_for_user(session: Session, user_id: uuid.UUID) -> None:
    """Account deletion (M4). Does not commit."""
    session.execute(sa_delete(Notification).where(Notification.user_id == user_id))


def export_for(session: Session, user_id: uuid.UUID) -> list[NotificationOut]:
    rows = session.scalars(
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at)
    ).all()
    return [_out(n) for n in rows]
