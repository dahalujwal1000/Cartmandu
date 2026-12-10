import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.questions import service
from app.modules.questions.schemas import AnswerIn, QuestionIn, QuestionOut, QuestionPage
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["questions"])
Buyer = Annotated[User, Depends(require_roles(UserRole.BUYER))]
Answerer = Annotated[User, Depends(require_roles(UserRole.SELLER, UserRole.ADMIN))]
ASK_LIMIT = [Depends(limit_per_user(RateLimiter("questions", 5, 3600)))]
ANSWER_LIMIT = [Depends(limit_per_user(RateLimiter("answers", 60, 3600)))]


@router.get("/products/{slug}/questions", summary="Questions about a product, answered first")
def list_questions(
    slug: str, session: DbSession, offset: Annotated[int, Query(ge=0, le=100_000)] = 0
) -> QuestionPage:
    return service.list_for_product(session, slug, offset=offset)


@router.post(
    "/products/{slug}/questions",
    status_code=status.HTTP_201_CREATED,
    dependencies=ASK_LIMIT,
    summary="Ask about a product (5 an hour); its sellers are told",
)
def ask(slug: str, body: QuestionIn, user: Buyer, session: DbSession) -> QuestionOut:
    return service.ask(session, user, slug, body.body)


@router.post(
    "/questions/{question_id}/answers",
    status_code=status.HTTP_201_CREATED,
    dependencies=ANSWER_LIMIT,
    summary="Answer a question: sellers of the product (once each) or admins",
)
def answer(
    question_id: uuid.UUID, body: AnswerIn, user: Answerer, session: DbSession
) -> QuestionOut:
    return service.answer(session, user, question_id, body.body)
