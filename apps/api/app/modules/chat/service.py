"""Chat with the seller (Nepal roadmap N14, ADR 0036).

A buyer opens a thread with a seller about a product, an order or the shop. Both sides write
text only; contact details and links are masked before a message is stored, so payment stays
in Cartmandu's escrow. The web app polls an open thread. Either side can report the other's
message, and an admin keeps or removes it (audited by the admin service).

Other modules use this service, never the models.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.modules.catalog import service as catalog_service
from app.modules.chat.masking import mask
from app.modules.chat.models import ChatMessage, ChatThread
from app.modules.chat.schemas import (
    ChatReportOut,
    MessageOut,
    StartThread,
    ThreadDetail,
    ThreadList,
    ThreadOut,
)
from app.modules.escrow import service as escrow_service
from app.modules.reviews import service as reviews_service
from app.modules.users import service as users_service
from app.modules.users.service import User, UserRole

POLL_SECONDS = 15
MAX_THREADS = 100
MAX_MESSAGES = 200
PREVIEW = 80


class ThreadNotFoundError(NotFoundError):
    code = "chat_thread_not_found"
    title = "Conversation not found"


class MessageNotFoundError(NotFoundError):
    code = "chat_message_not_found"
    title = "Message not found"


class SellerNotFoundError(NotFoundError):
    code = "seller_not_found"
    title = "Seller not found"


class OrderNotFoundError(NotFoundError):
    code = "order_not_found"
    title = "Order not found"


class ReportNotOpenError(ConflictError):
    code = "chat_report_not_open"
    title = "This report was already decided"


def _now() -> datetime:
    return datetime.now(UTC)


# --- Threads ---------------------------------------------------------------------------------


def start(session: Session, buyer: User, body: StartThread) -> ThreadOut:
    """Open the buyer's thread for this subject, creating it the first time. Commits."""
    product_id: uuid.UUID | None = None
    order_id: uuid.UUID | None = None
    if body.order_id is not None:
        order = escrow_service.get_order(session, body.order_id)
        if order is None or order.buyer_id != buyer.id:
            raise OrderNotFoundError()
        seller_id, order_id = order.seller_id, order.id
    else:
        assert body.seller_id is not None  # noqa: S101 - the schema enforces one of the two
        seller = users_service.get_active_user(session, body.seller_id)
        if seller is None or seller.role is not UserRole.SELLER:
            raise SellerNotFoundError()
        seller_id = seller.id
        if body.product_slug:
            product_id = catalog_service.product_ref(session, body.product_slug).id
    # One thread per subject; two quick taps race on the unique constraint, not on a read.
    session.execute(
        insert(ChatThread)
        .values(
            id=uuid.uuid4(),
            buyer_id=buyer.id,
            seller_id=seller_id,
            product_id=product_id,
            order_id=order_id,
        )
        .on_conflict_do_nothing(constraint="uq_chat_threads_subject")
    )
    thread = session.scalars(
        select(ChatThread).where(
            ChatThread.buyer_id == buyer.id,
            ChatThread.seller_id == seller_id,
            ChatThread.product_id.is_not_distinct_from(product_id),
            ChatThread.order_id.is_not_distinct_from(order_id),
        )
    ).one()
    session.commit()
    return _outs(session, buyer, [thread])[0]


def _role(user: User, thread: ChatThread) -> str | None:
    if thread.buyer_id == user.id:
        return "buyer"
    if thread.seller_id == user.id:
        return "seller"
    return None


def _thread_for(session: Session, user: User, thread_id: uuid.UUID) -> ChatThread:
    thread = session.get(ChatThread, thread_id)
    if thread is None or _role(user, thread) is None:
        raise ThreadNotFoundError()  # 404, not 403: a stranger learns nothing
    return thread


def _outs(session: Session, user: User, threads: Sequence[ChatThread]) -> list[ThreadOut]:
    if not threads:
        return []
    sellers = users_service.get_seller_summaries(session, list({t.seller_id for t in threads}))
    buyers = users_service.full_names(session, list({t.buyer_id for t in threads}))
    products = catalog_service.product_names(
        session, [t.product_id for t in threads if t.product_id]
    )
    unread = _unread(session, user, threads)
    last: dict[uuid.UUID, str] = {}
    for t in threads:
        body = session.scalar(
            select(ChatMessage.body)
            .where(ChatMessage.thread_id == t.id, ChatMessage.removed_at.is_(None))
            .order_by(ChatMessage.created_at.desc())
            .limit(1)
        )
        if body is not None:
            last[t.id] = body if len(body) <= PREVIEW else body[: PREVIEW - 1] + "…"
    out = []
    for t in threads:
        role = "buyer" if t.buyer_id == user.id else "seller"
        seller = sellers.get(t.seller_id)
        order = escrow_service.get_order(session, t.order_id) if t.order_id else None
        product = products.get(t.product_id) if t.product_id else None
        out.append(
            ThreadOut(
                id=t.id,
                role=role,
                other_name=(
                    (seller.business_name if seller else "")
                    if role == "buyer"
                    else reviews_service.short_name(buyers.get(t.buyer_id))
                ),
                seller_id=t.seller_id,
                shop_slug=seller.slug if seller and seller.slug else None,
                product_slug=product[0] if product else None,
                product_name=product[1] if product else None,
                order_id=t.order_id,
                order_number=order.number if order else None,
                last_message=last.get(t.id),
                last_message_at=t.last_message_at,
                unread=unread.get(t.id, 0),
            )
        )
    return out


def _unread(session: Session, user: User, threads: Sequence[ChatThread]) -> dict[uuid.UUID, int]:
    """Messages from the other side newer than the caller last read, per thread."""
    counts: dict[uuid.UUID, int] = {}
    for t in threads:
        mine_read = t.buyer_read_at if t.buyer_id == user.id else t.seller_read_at
        query = select(func.count()).where(
            ChatMessage.thread_id == t.id,
            ChatMessage.sender_id != user.id,
            ChatMessage.removed_at.is_(None),
        )
        if mine_read is not None:
            query = query.where(ChatMessage.created_at > mine_read)
        counts[t.id] = session.scalar(query) or 0
    return counts


def list_threads(session: Session, user: User) -> ThreadList:
    threads = session.scalars(
        select(ChatThread)
        .where(or_(ChatThread.buyer_id == user.id, ChatThread.seller_id == user.id))
        .order_by(ChatThread.last_message_at.desc().nulls_last(), ChatThread.created_at.desc())
        .limit(MAX_THREADS)
    ).all()
    items = _outs(session, user, threads)
    return ThreadList(items=items, unread_total=sum(t.unread for t in items))


def unread_total(session: Session, user: User) -> int:
    return list_threads(session, user).unread_total


def _message_out(m: ChatMessage, user: User) -> MessageOut:
    removed = m.removed_at is not None
    return MessageOut(
        id=m.id,
        mine=m.sender_id == user.id,
        sender_role=m.sender_role,
        body="" if removed else m.body,
        masked=m.masked,
        removed=removed,
        reported=m.report_status == "open" and m.sender_id != user.id,
        created_at=m.created_at,
    )


def thread_detail(session: Session, user: User, thread_id: uuid.UUID) -> ThreadDetail:
    """The latest messages, oldest first. Reading marks the thread read for the caller."""
    thread = _thread_for(session, user, thread_id)
    rows = list(
        session.scalars(
            select(ChatMessage)
            .where(ChatMessage.thread_id == thread.id)
            .order_by(ChatMessage.created_at.desc())
            .limit(MAX_MESSAGES)
        ).all()
    )[::-1]
    if rows:
        seen = rows[-1].created_at
        if _role(user, thread) == "buyer":
            thread.buyer_read_at = seen
        else:
            thread.seller_read_at = seen
        session.commit()
    return ThreadDetail(
        thread=_outs(session, user, [thread])[0],
        messages=[_message_out(m, user) for m in rows],
        poll_seconds=POLL_SECONDS,
    )


def send(session: Session, user: User, thread_id: uuid.UUID, body: str) -> MessageOut:
    """Store a message, masked. Commits."""
    thread = _thread_for(session, user, thread_id)
    role = _role(user, thread)
    assert role is not None  # noqa: S101 - _thread_for checked it
    masked = mask(body)
    message = ChatMessage(
        thread_id=thread.id,
        sender_id=user.id,
        sender_role=role,
        body=masked.text[:1000],
        masked=masked.masked,
    )
    session.add(message)
    session.flush()
    session.refresh(message)  # created_at comes from the database clock
    thread.last_message_at = message.created_at
    if role == "buyer":
        thread.buyer_read_at = message.created_at
    else:
        thread.seller_read_at = message.created_at
    session.commit()
    return _message_out(message, user)


# --- Reports ---------------------------------------------------------------------------------


def report(session: Session, user: User, message_id: uuid.UUID, reason: str) -> None:
    """Report the other side's message to admins. Reporting it again changes nothing."""
    message = session.get(ChatMessage, message_id)
    thread = session.get(ChatThread, message.thread_id) if message else None
    if (
        message is None
        or thread is None
        or _role(user, thread) is None
        or message.sender_id == user.id
    ):
        raise MessageNotFoundError()
    if message.report_status is None:
        message.report_status = "open"
        message.report_reason = reason.strip()
        message.reported_at = _now()
        session.commit()


def open_report_count(session: Session) -> int:
    query = select(func.count()).select_from(ChatMessage).where(ChatMessage.report_status == "open")
    return session.scalar(query) or 0


def open_reports(session: Session) -> list[ChatReportOut]:
    rows = session.scalars(
        select(ChatMessage)
        .where(ChatMessage.report_status == "open")
        .order_by(ChatMessage.reported_at)
        .limit(100)
    ).all()
    out = []
    for m in rows:
        thread = session.get(ChatThread, m.thread_id)
        assert thread is not None  # noqa: S101 - FK
        names = users_service.full_names(session, [thread.buyer_id, m.sender_id])
        shop = users_service.get_seller_summaries(session, [thread.seller_id]).get(thread.seller_id)
        before = session.scalars(
            select(ChatMessage)
            .where(ChatMessage.thread_id == thread.id, ChatMessage.created_at < m.created_at)
            .order_by(ChatMessage.created_at.desc())
            .limit(5)
        ).all()
        # Context is shown from the buyer's side: "mine" marks the buyer's messages.
        buyer_view = users_service.get_by_id(session, thread.buyer_id)
        assert buyer_view is not None  # noqa: S101 - FK
        out.append(
            ChatReportOut(
                message_id=m.id,
                thread_id=thread.id,
                sender_role=m.sender_role,
                sender_name=names.get(m.sender_id, ""),
                buyer_name=names.get(thread.buyer_id, ""),
                shop_name=shop.business_name if shop else "",
                body=m.body,
                reason=m.report_reason or "",
                reported_at=m.reported_at or m.created_at,
                context=[_message_out(c, buyer_view) for c in reversed(before)],
            )
        )
    return out


def decide_report(session: Session, message_id: uuid.UUID, decision: str) -> ChatMessage:
    """Keep or remove a reported message. Does not commit: the admin service audits it."""
    message = session.get(ChatMessage, message_id)
    if message is None:
        raise MessageNotFoundError()
    if message.report_status != "open":
        raise ReportNotOpenError()
    if decision == "remove":
        message.report_status = "removed"
        message.removed_at = _now()
    else:
        message.report_status = "kept"
    session.flush()
    return message


# --- Account (M4) ----------------------------------------------------------------------------


def export_for(session: Session, user_id: uuid.UUID) -> list[dict[str, object]]:
    """The messages the user wrote, for their data download."""
    rows = session.scalars(
        select(ChatMessage).where(ChatMessage.sender_id == user_id).order_by(ChatMessage.created_at)
    ).all()
    return [
        {"thread_id": str(m.thread_id), "body": m.body, "created_at": m.created_at.isoformat()}
        for m in rows
    ]


def delete_for_buyer(session: Session, user_id: uuid.UUID) -> None:
    """Account deletion: the buyer's threads and their messages go. Does not commit."""
    session.execute(delete(ChatThread).where(ChatThread.buyer_id == user_id))
