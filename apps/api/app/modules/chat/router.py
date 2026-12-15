"""Chat with the seller (Nepal roadmap N14): threads, messages, reports, and the admin queue."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.chat import service
from app.modules.chat.schemas import (
    ChatDecision,
    ChatReportOut,
    MessageIn,
    MessageOut,
    ReportIn,
    StartThread,
    ThreadDetail,
    ThreadList,
    ThreadOut,
)
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["chat"])

Buyer = Annotated[User, Depends(require_roles(UserRole.BUYER))]
Party = Annotated[User, Depends(require_roles(UserRole.BUYER, UserRole.SELLER))]
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
READS = [Depends(limit_per_user(RateLimiter("chat-reads", 240, 60)))]  # polling every 15 s
SENDS = [Depends(limit_per_user(RateLimiter("chat-messages", 20, 60)))]
STARTS = [Depends(limit_per_user(RateLimiter("chat-threads", 30, 3600)))]
REPORTS = [Depends(limit_per_user(RateLimiter("chat-reports", 20, 3600)))]
ADMIN_WRITES = [Depends(limit_per_user(RateLimiter("chat-decisions", 60, 60)))]


@router.post(
    "/chat/threads",
    dependencies=STARTS,
    summary="Open a conversation with a seller, about an order, a product or the shop",
)
def start_thread(body: StartThread, user: Buyer, session: DbSession) -> ThreadOut:
    return service.start(session, user, body)


@router.get("/chat/threads", dependencies=READS, summary="The caller's conversations")
def list_threads(user: Party, session: DbSession) -> ThreadList:
    return service.list_threads(session, user)


@router.get(
    "/chat/threads/{thread_id}",
    dependencies=READS,
    summary="A conversation's messages; marks it read",
)
def thread_detail(thread_id: uuid.UUID, user: Party, session: DbSession) -> ThreadDetail:
    return service.thread_detail(session, user, thread_id)


@router.post(
    "/chat/threads/{thread_id}/messages",
    status_code=status.HTTP_201_CREATED,
    dependencies=SENDS,
    summary="Send a text message; phone numbers, emails and links are hidden (20 a minute)",
)
def send(thread_id: uuid.UUID, body: MessageIn, user: Party, session: DbSession) -> MessageOut:
    return service.send(session, user, thread_id, body.body)


@router.post(
    "/chat/messages/{message_id}/report",
    dependencies=REPORTS,
    summary="Report the other side's message to Cartmandu",
)
def report(message_id: uuid.UUID, body: ReportIn, user: Party, session: DbSession) -> None:
    service.report(session, user, message_id, body.reason)


@router.get("/admin/chat-reports", summary="Reported chat messages waiting for a decision")
def chat_reports(_: Admin, session: DbSession) -> list[ChatReportOut]:
    return service.open_reports(session)


@router.post(
    "/admin/chat-reports/{message_id}",
    dependencies=ADMIN_WRITES,
    summary="Keep or remove a reported message (audited)",
)
def decide(
    message_id: uuid.UUID, body: ChatDecision, admin: Admin, session: DbSession, request: Request
) -> None:
    admin_service.decide_chat_report(
        session,
        admin.id,
        message_id,
        body.decision,
        reason=body.reason,
        request_id=request.state.request_id,
    )
