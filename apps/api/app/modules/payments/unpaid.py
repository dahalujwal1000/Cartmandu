"""What became of the items of an order that was cancelled because nobody paid for it (T6)."""

from sqlalchemy.orm import Session

from app.modules.cart import service as cart_service
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import ActorRole, Checkout, OrderStatus
from app.modules.payments.schemas import UnpaidItem


def unpaid_items(
    session: Session, shopper: cart_service.Shopper, checkout: Checkout
) -> list[UnpaidItem]:
    """Each item, and how many of it are in the shopper's cart now. Putting them back leaves out
    withdrawn offers and what no longer fits, so the page must not promise that all are there.

    An order the buyer cancelled before the payment failed is left out: its items never go back.
    """
    in_cart = cart_service.quantities(session, shopper)
    cancelled = escrow_service.latest_events_into(
        session, [o.id for o in checkout.orders], OrderStatus.CANCELLED
    )
    return [
        UnpaidItem(
            name_en=item.name_en,
            name_ne=item.name_ne,
            quantity=item.quantity,
            in_cart=min(in_cart.get(item.offer_id, 0), item.quantity),
        )
        for order in checkout.orders
        if order.id in cancelled and cancelled[order.id].actor_role is ActorRole.SYSTEM
        for item in order.items
    ]
