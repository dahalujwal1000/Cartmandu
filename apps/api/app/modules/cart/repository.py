"""Database access for carts. No business rules here."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.cart.models import Cart, CartItem


def lock_owned_by(
    session: Session, *, user_id: uuid.UUID, guest_token_hash: str | None
) -> Cart | None:
    """The cart of the guest browser when a token hash is given, else the user's, locked so that
    nothing is added to it until the transaction ends."""
    owner = (
        Cart.session_token_hash == guest_token_hash
        if guest_token_hash is not None
        else Cart.user_id == user_id
    )
    return session.scalar(
        select(Cart).where(owner).with_for_update().execution_options(populate_existing=True)
    )


def get_by_user(session: Session, user_id: uuid.UUID) -> Cart | None:
    return session.scalar(select(Cart).where(Cart.user_id == user_id))


def get_by_token_hash(session: Session, token_hash: str) -> Cart | None:
    return session.scalar(select(Cart).where(Cart.session_token_hash == token_hash))


def add(session: Session, obj: Cart | CartItem) -> None:
    session.add(obj)
    session.flush()


def delete(session: Session, obj: Cart | CartItem) -> None:
    session.delete(obj)
    session.flush()
