"""Product questions and answers (M7).

Any signed-in buyer may ask. Sellers with an offer on sale for the product, and admins, may
answer; a seller answers once per question. Sellers with an offer hear about new questions,
the asker hears about answers. Admins can hide a question or an answer; the admin module
records the decision in the audit log.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import case, exists, func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError, PermissionDeniedError
from app.modules.catalog import service as catalog_service
from app.modules.notifications import service as notifications_service
from app.modules.questions.models import PostStatus, ProductAnswer, ProductQuestion
from app.modules.questions.schemas import (
    AnswerOut,
    QuestionOut,
    QuestionPage,
    SellerQuestionOut,
    SellerQuestionPage,
)
from app.modules.reviews import service as reviews_service
from app.modules.users import service as users_service
from app.modules.users.service import User, UserRole

PAGE = 10
ADMIN_NAME = "Cartmandu"


class QuestionNotFoundError(NotFoundError):
    code = "question_not_found"
    title = "Question not found"


class AnswerNotFoundError(NotFoundError):
    code = "answer_not_found"
    title = "Answer not found"


class NotYourProductError(PermissionDeniedError):
    code = "not_your_product"
    title = "Only sellers of this product can answer"


class AlreadyAnsweredError(ConflictError):
    code = "already_answered"
    title = "You have answered this question"


def _outs(session: Session, rows: Sequence[ProductQuestion]) -> list[QuestionOut]:
    answers = [a for q in rows for a in q.answers if a.status is PostStatus.PUBLISHED]
    names = users_service.full_names(session, list({q.asker_id for q in rows}))
    shops = users_service.get_seller_summaries(
        session, list({a.author_id for a in answers if a.author_role == "seller"})
    )

    def author(a: ProductAnswer) -> str:
        if a.author_role == "admin":
            return ADMIN_NAME
        shop = shops.get(a.author_id)
        return shop.business_name if shop else "A seller"

    return [
        QuestionOut(
            id=q.id,
            body=q.body,
            asker_name=reviews_service.short_name(names.get(q.asker_id)),
            created_at=q.created_at,
            answers=[
                AnswerOut(
                    id=a.id,
                    body=a.body,
                    author_role="admin" if a.author_role == "admin" else "seller",
                    author_name=author(a),
                    created_at=a.created_at,
                )
                for a in q.answers
                if a.status is PostStatus.PUBLISHED
            ],
        )
        for q in rows
    ]


def _published(product_ids: Sequence[uuid.UUID]):  # type: ignore[no-untyped-def]
    return (ProductQuestion.product_id.in_(list(product_ids))) & (
        ProductQuestion.status == PostStatus.PUBLISHED
    )


def list_for_product(session: Session, slug: str, *, offset: int) -> QuestionPage:
    """Newest first, answered questions before unanswered ones."""
    product = catalog_service.product_ref(session, slug)
    where = _published([product.id])
    total = session.scalar(select(func.count()).select_from(ProductQuestion).where(where)) or 0
    answered = exists().where(
        ProductAnswer.question_id == ProductQuestion.id,
        ProductAnswer.status == PostStatus.PUBLISHED,
    )
    rows = session.scalars(
        select(ProductQuestion)
        .where(where)
        .order_by(case((answered, 0), else_=1), ProductQuestion.created_at.desc())
        .limit(PAGE)
        .offset(offset)
    ).all()
    return QuestionPage(
        items=_outs(session, rows),
        total=total,
        next_offset=offset + PAGE if offset + PAGE < total else None,
    )


def ask(session: Session, asker: User, slug: str, body: str) -> QuestionOut:
    product = catalog_service.product_ref(session, slug)
    question = ProductQuestion(product_id=product.id, asker_id=asker.id, body=body)
    session.add(question)
    session.flush()
    for seller_id in product.seller_ids:
        notifications_service.product_alert(
            session,
            seller_id,
            "new_question",
            slug=product.slug,
            name=product.name,
            audience="seller",
        )
    session.commit()
    session.refresh(question)
    return _outs(session, [question])[0]


def answer(session: Session, author: User, question_id: uuid.UUID, body: str) -> QuestionOut:
    question = session.get(
        ProductQuestion, question_id, with_for_update=True, populate_existing=True
    )
    if question is None or question.status is not PostStatus.PUBLISHED:
        raise QuestionNotFoundError()
    slug, name = catalog_service.product_names(session, [question.product_id]).get(
        question.product_id, ("", "")
    )
    if author.role is UserRole.SELLER:
        product = catalog_service.product_ref(session, slug)
        if author.id not in product.seller_ids:
            raise NotYourProductError()
        if any(a.author_id == author.id for a in question.answers):
            raise AlreadyAnsweredError()
    session.add(
        ProductAnswer(
            question_id=question.id,
            author_id=author.id,
            author_role="admin" if author.role is UserRole.ADMIN else "seller",
            body=body,
        )
    )
    if question.asker_id != author.id:
        notifications_service.product_alert(
            session, question.asker_id, "question_answered", slug=slug, name=name
        )
    session.commit()
    session.refresh(question)
    return _outs(session, [question])[0]


def unanswered_count(session: Session, seller_id: uuid.UUID) -> int:
    """Questions on what the seller has on sale that they have not answered."""
    where = _published(catalog_service.product_ids_sold_by(session, seller_id))
    mine = exists().where(
        ProductAnswer.question_id == ProductQuestion.id, ProductAnswer.author_id == seller_id
    )
    query = select(func.count()).select_from(ProductQuestion).where(where, ~mine)
    return session.scalar(query) or 0


def for_seller(session: Session, seller_id: uuid.UUID, *, offset: int) -> SellerQuestionPage:
    """Questions on what the seller has on sale; those they have not answered come first."""
    product_ids = catalog_service.product_ids_sold_by(session, seller_id)
    where = _published(product_ids)
    total = session.scalar(select(func.count()).select_from(ProductQuestion).where(where)) or 0
    mine = exists().where(
        ProductAnswer.question_id == ProductQuestion.id, ProductAnswer.author_id == seller_id
    )
    rows = session.scalars(
        select(ProductQuestion)
        .where(where)
        .order_by(case((mine, 1), else_=0), ProductQuestion.created_at.desc())
        .limit(PAGE * 2)
        .offset(offset)
    ).all()
    products = catalog_service.product_names(session, list({q.product_id for q in rows}))
    items = [
        SellerQuestionOut(
            **out.model_dump(),
            product_slug=products.get(q.product_id, ("", ""))[0],
            product_name=products.get(q.product_id, ("", ""))[1],
            answered_by_me=any(a.author_id == seller_id for a in q.answers),
        )
        for q, out in zip(rows, _outs(session, rows), strict=True)
    ]
    step = PAGE * 2
    return SellerQuestionPage(
        items=items, total=total, next_offset=offset + step if offset + step < total else None
    )


def hide_question(session: Session, question_id: uuid.UUID) -> tuple[str, str]:
    """Hide a question (admin; the caller audits and commits). Returns (body, product slug)."""
    question = session.get(
        ProductQuestion, question_id, with_for_update=True, populate_existing=True
    )
    if question is None:
        raise QuestionNotFoundError()
    question.status = PostStatus.HIDDEN
    slug = catalog_service.product_names(session, [question.product_id]).get(
        question.product_id, ("", "")
    )[0]
    return question.body, slug


def hide_answer(session: Session, answer_id: uuid.UUID) -> tuple[str, str]:
    found = session.get(ProductAnswer, answer_id, with_for_update=True, populate_existing=True)
    if found is None:
        raise AnswerNotFoundError()
    found.status = PostStatus.HIDDEN
    product_id = found.question.product_id
    slug = catalog_service.product_names(session, [product_id]).get(product_id, ("", ""))[0]
    return found.body, slug


def export_for(session: Session, user_id: uuid.UUID) -> list[dict[str, object]]:
    rows = session.scalars(
        select(ProductQuestion)
        .where(ProductQuestion.asker_id == user_id)
        .order_by(ProductQuestion.created_at)
    ).all()
    products = catalog_service.product_names(session, list({q.product_id for q in rows}))
    return [
        {
            "product": products.get(q.product_id, ("", ""))[0],
            "question": q.body,
            "status": q.status.value,
            "asked_at": q.created_at.isoformat(),
        }
        for q in rows
    ]
