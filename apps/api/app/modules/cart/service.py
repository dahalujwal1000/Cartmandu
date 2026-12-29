"""Cart rules: guest and buyer carts, stock and quantity limits, merging on sign-in.

Prices are never stored in the cart: every view reads the live offer, so the buyer always sees
the current price and stock. Other modules use this service, never the cart repository.
"""

import hashlib
import secrets
import uuid
from collections.abc import Mapping
from dataclasses import dataclass

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.modules.analytics import service as analytics_service
from app.modules.cart import repository
from app.modules.cart.models import Cart, CartItem, SavedItem
from app.modules.cart.schemas import (
    MAX_QUANTITY,
    CartIssue,
    CartItemResponse,
    CartResponse,
    CartSellerGroup,
    SavedItemResponse,
)
from app.modules.catalog import service as catalog_service
from app.modules.users import service as users_service

MAX_LINES = 30


class CartItemNotFoundError(NotFoundError):
    code = "cart_item_not_found"
    title = "This item is no longer in your cart"


class OfferUnavailableError(ConflictError):
    code = "offer_unavailable"
    title = "This offer is no longer available"


class InsufficientStockError(ConflictError):
    code = "insufficient_stock"
    title = "Not enough stock"


class QuantityLimitError(ConflictError):
    code = "quantity_limit"
    title = f"You can buy up to {MAX_QUANTITY} of one item"


class CartFullError(ConflictError):
    code = "cart_full"
    title = f"Your cart can hold up to {MAX_LINES} different items"


@dataclass(frozen=True)
class Shopper:
    """Who owns the cart: a signed-in buyer, or a guest browser holding a cart token."""

    user_id: uuid.UUID | None = None
    guest_token: str | None = None


def new_guest_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _find(session: Session, shopper: Shopper) -> Cart | None:
    if shopper.user_id is not None:
        return repository.get_by_user(session, shopper.user_id)
    if shopper.guest_token:
        return repository.get_by_token_hash(session, hash_token(shopper.guest_token))
    return None


def _get_or_create(session: Session, shopper: Shopper) -> tuple[Cart, str | None]:
    """The shopper's cart, creating it if needed. Returns a new guest token when one was issued.

    A guest whose token matches no cart gets a fresh server-generated token: client-chosen
    tokens are never trusted as cart keys.
    """
    cart = _find(session, shopper)
    if cart is not None:
        return cart, None
    if shopper.user_id is not None:
        cart = Cart(user_id=shopper.user_id)
        try:
            repository.add(session, cart)
        except IntegrityError:  # a parallel request created it first
            session.rollback()
            existing = repository.get_by_user(session, shopper.user_id)
            assert existing is not None  # noqa: S101
            return existing, None
        return cart, None
    token = new_guest_token()
    cart = Cart(session_token_hash=hash_token(token))
    repository.add(session, cart)
    return cart, token


def _check_quantity(quantity: int, info: catalog_service.OfferInfo) -> None:
    if not info.purchasable:
        raise OfferUnavailableError()
    if quantity > MAX_QUANTITY:
        raise QuantityLimitError()
    if info.stock == 0:
        raise InsufficientStockError("This item is out of stock.")
    if quantity > info.stock:
        raise InsufficientStockError(f"Only {info.stock} left in stock.")


def _offer(session: Session, offer_id: uuid.UUID) -> catalog_service.OfferInfo:
    info = catalog_service.get_offer_infos(session, [offer_id]).get(offer_id)
    if info is None:
        raise OfferUnavailableError()
    return info


def _item(cart: Cart | None, item_id: uuid.UUID) -> CartItem:
    item = next((i for i in cart.items if i.id == item_id), None) if cart else None
    if item is None:
        raise CartItemNotFoundError()
    return item


def view(session: Session, shopper: Shopper) -> CartResponse:
    return _build(session, _find(session, shopper))


def quantities(session: Session, shopper: Shopper) -> dict[uuid.UUID, int]:
    """Offer -> how many of it are in the cart now, ticked or not."""
    cart = _find(session, shopper)
    return {item.offer_id: item.quantity for item in cart.items} if cart else {}


def checkout_view(session: Session, shopper: Shopper) -> CartResponse:
    """The ticked lines only (N11): what checkout quotes and orders."""
    return _build(session, _find(session, shopper), only_selected=True)


def add_item(
    session: Session,
    shopper: Shopper,
    offer_id: uuid.UUID,
    quantity: int,
    *,
    buy_now: bool = False,
) -> tuple[CartResponse, str | None]:
    """Add an offer, or raise the quantity if it is already in the cart, and tick it.

    With buy_now the line gets exactly `quantity`, so pressing it again never doubles the order,
    and it is the only line left ticked: checkout holds nothing else (N11).
    """
    info = _offer(session, offer_id)
    cart, new_token = _get_or_create(session, shopper)
    existing = next((i for i in cart.items if i.offer_id == offer_id), None)
    in_cart = existing.quantity if existing and not buy_now else 0
    _check_quantity(in_cart + quantity, info)
    if existing is not None:
        existing.quantity = in_cart + quantity
        existing.selected = True
    else:
        if len(cart.items) >= MAX_LINES:
            raise CartFullError()
        cart.items.append(CartItem(offer_id=offer_id, quantity=quantity))
    if buy_now:
        for other in cart.items:
            other.selected = other.offer_id == offer_id
    analytics_service.record_cart_add(session, info.product_slug, info.seller_id)  # N16
    session.commit()
    return _build(session, cart), new_token


def update_item(
    session: Session,
    shopper: Shopper,
    item_id: uuid.UUID,
    quantity: int | None = None,
    *,
    selected: bool | None = None,
) -> CartResponse:
    cart = _find(session, shopper)
    item = _item(cart, item_id)
    if quantity is not None:
        _check_quantity(quantity, _offer(session, item.offer_id))
        item.quantity = quantity
    if selected is not None:
        item.selected = selected
    session.commit()
    return _build(session, cart)


def remove_item(session: Session, shopper: Shopper, item_id: uuid.UUID) -> CartResponse:
    cart = _find(session, shopper)
    item = _item(cart, item_id)
    assert cart is not None  # noqa: S101 - _item raised otherwise
    cart.items.remove(item)
    session.commit()
    return _build(session, cart)


def clear(session: Session, shopper: Shopper) -> None:
    """Remove the ticked lines after an order is placed; unticked lines stay (N11). Does not
    commit (part of placing the order)."""
    cart = _find(session, shopper)
    if cart is not None:
        for item in [i for i in cart.items if i.selected]:
            cart.items.remove(item)
        session.flush()


def put_back(
    session: Session,
    lines: Mapping[uuid.UUID, int],
    *,
    user_id: uuid.UUID,
    guest_token_hash: str | None,
) -> None:
    """Return the items (offer -> quantity) of an order nobody paid for to the cart they came
    from: the guest browser's when the hash is given, else the buyer's. Does not commit.

    The usual limits hold, withdrawn offers stay out, and a line the buyer has added again in the
    meantime stays as it is. A guest cart that has since moved into an account is left alone.
    """
    cart = repository.lock_owned_by(session, user_id=user_id, guest_token_hash=guest_token_hash)
    if cart is None:
        return
    present = {i.offer_id for i in cart.items}
    infos = catalog_service.get_offer_infos(session, list(lines))
    for offer_id, quantity in lines.items():
        info = infos.get(offer_id)
        if info is None or not info.purchasable or offer_id in present:
            continue
        if len(cart.items) >= MAX_LINES:
            break
        cart.items.append(
            CartItem(offer_id=offer_id, quantity=min(quantity, MAX_QUANTITY, max(info.stock, 1)))
        )
    session.flush()


class SavedItemNotFoundError(NotFoundError):
    code = "saved_item_not_found"
    title = "That saved item is no longer here"


def _saved(cart: Cart | None, saved_id: uuid.UUID) -> SavedItem:
    found = next((s for s in cart.saved if s.id == saved_id), None) if cart else None
    if found is None:
        raise SavedItemNotFoundError()
    return found


def save_for_later(session: Session, shopper: Shopper, item_id: uuid.UUID) -> CartResponse:
    """Move a cart line to the saved list, keeping its quantity (added to any saved line)."""
    cart = _find(session, shopper)
    item = _item(cart, item_id)
    assert cart is not None  # noqa: S101 - _item raised otherwise
    existing = next((s for s in cart.saved if s.offer_id == item.offer_id), None)
    if existing is not None:
        existing.quantity = min(existing.quantity + item.quantity, MAX_QUANTITY)
    else:
        if len(cart.saved) >= MAX_LINES:
            raise CartFullError()
        cart.saved.append(SavedItem(offer_id=item.offer_id, quantity=item.quantity))
    cart.items.remove(item)
    session.commit()
    return _build(session, cart)


def move_to_cart(session: Session, shopper: Shopper, saved_id: uuid.UUID) -> CartResponse:
    """Move a saved line back into the cart, ticked, with its quantity. A quantity above the
    stock left shows as an issue on the line rather than being refused."""
    cart = _find(session, shopper)
    saved = _saved(cart, saved_id)
    assert cart is not None  # noqa: S101 - _saved raised otherwise
    existing = next((i for i in cart.items if i.offer_id == saved.offer_id), None)
    if existing is not None:
        existing.quantity = min(existing.quantity + saved.quantity, MAX_QUANTITY)
        existing.selected = True
    else:
        if len(cart.items) >= MAX_LINES:
            raise CartFullError()
        cart.items.append(CartItem(offer_id=saved.offer_id, quantity=saved.quantity))
    cart.saved.remove(saved)
    session.commit()
    return _build(session, cart)


def remove_saved(session: Session, shopper: Shopper, saved_id: uuid.UUID) -> CartResponse:
    cart = _find(session, shopper)
    saved = _saved(cart, saved_id)
    assert cart is not None  # noqa: S101 - _saved raised otherwise
    cart.saved.remove(saved)
    session.commit()
    return _build(session, cart)


def merge_guest_cart(
    session: Session, user_id: uuid.UUID, guest_token: str, *, keep_token: bool = False
) -> None:
    """Move a guest cart into the buyer's cart after sign-in, then delete the guest cart.

    With `keep_token` it stays, empty: a token without a cart is replaced when something is added,
    and the guest's orders would be lost with it. Quantities of the same offer are added, capped at
    the per-item limit and the stock left, so merging never creates a line the buyer could not have
    added by hand.
    """
    guest = repository.get_by_token_hash(session, hash_token(guest_token))
    if guest is None or (keep_token and not guest.items and not guest.saved):
        return
    cart, _ = _get_or_create(session, Shopper(user_id=user_id))
    infos = catalog_service.get_offer_infos(session, [i.offer_id for i in guest.items])
    for guest_item in guest.items:
        info = infos.get(guest_item.offer_id)
        if info is None or not info.purchasable:
            continue
        existing = next((i for i in cart.items if i.offer_id == guest_item.offer_id), None)
        wanted = guest_item.quantity + (existing.quantity if existing else 0)
        quantity = min(wanted, MAX_QUANTITY, max(info.stock, 1))
        if existing is not None:
            existing.quantity = quantity
        elif len(cart.items) < MAX_LINES:
            cart.items.append(
                CartItem(
                    offer_id=guest_item.offer_id, quantity=quantity, selected=guest_item.selected
                )
            )
    # Saved-for-later lines come along too (N11), unless the account already has the offer.
    have = {i.offer_id for i in cart.items} | {s.offer_id for s in cart.saved}
    for guest_saved in guest.saved:
        if guest_saved.offer_id not in have and len(cart.saved) < MAX_LINES:
            cart.saved.append(
                SavedItem(offer_id=guest_saved.offer_id, quantity=guest_saved.quantity)
            )
            have.add(guest_saved.offer_id)
    if keep_token:
        guest.items.clear()
        guest.saved.clear()
    else:
        repository.delete(session, guest)
    session.commit()


def _issue(info: catalog_service.OfferInfo | None, quantity: int) -> CartIssue | None:
    if info is None or not info.purchasable:
        return "unavailable"
    if info.stock == 0:
        return "out_of_stock"
    if quantity > info.stock:
        return "exceeds_stock"
    return None


def _build(session: Session, cart: Cart | None, *, only_selected: bool = False) -> CartResponse:
    """The cart priced live. Totals count ticked lines only; with only_selected, unticked lines
    are left out entirely (checkout's view)."""
    items = [i for i in cart.items if i.selected or not only_selected] if cart else []
    saved = list(cart.saved) if cart and not only_selected else []
    infos = catalog_service.get_offer_infos(
        session, [i.offer_id for i in items] + [s.offer_id for s in saved]
    )
    sellers = users_service.get_seller_summaries(
        session, list({info.seller_id for info in infos.values()})
    )

    lines: dict[uuid.UUID, list[CartItemResponse]] = {}
    for item in items:
        info = infos.get(item.offer_id)
        if info is None:  # offers are never deleted, but stay safe
            continue
        issue = _issue(info, item.quantity)
        line_total = (
            0
            if issue in ("unavailable", "out_of_stock")
            else info.unit_price(item.quantity) * item.quantity
        )
        lines.setdefault(info.seller_id, []).append(
            CartItemResponse(
                id=item.id,
                offer_id=item.offer_id,
                product_slug=info.product_slug,
                name_en=info.name_en,
                name_ne=info.name_ne,
                image=info.image,
                variant_attributes=info.variant_attributes,
                unit_price_paisa=info.unit_price(item.quantity),
                quantity=item.quantity,
                line_total_paisa=line_total,
                max_quantity=max(0, min(info.stock, MAX_QUANTITY)),
                cod_available=info.cod_available,
                delivery_days_min=info.delivery_days_min,
                delivery_days_max=info.delivery_days_max,
                issue=issue,
                selected=item.selected,
            )
        )

    groups = []
    for seller_id, group_items in lines.items():
        seller = sellers.get(seller_id)
        fees = [
            infos[i.offer_id].delivery_fee_paisa
            for i in group_items
            if i.selected and i.issue not in ("unavailable", "out_of_stock")
        ]
        groups.append(
            CartSellerGroup(
                seller_id=seller_id,
                seller_name=seller.business_name if seller else "Unknown seller",
                seller_verified=seller.verified if seller else False,
                ships_from_district=seller.ships_from_district if seller else None,
                items=group_items,
                subtotal_paisa=sum(i.line_total_paisa for i in group_items if i.selected),
                delivery_fee_paisa=max(fees, default=0),
            )
        )

    subtotal = sum(g.subtotal_paisa for g in groups)
    delivery = sum(g.delivery_fee_paisa for g in groups)
    all_items = [i for g in groups for i in g.items]
    ticked = [i for i in all_items if i.selected]
    saved_lines = []
    for s in saved:
        info = infos.get(s.offer_id)
        if info is None:
            continue
        saved_lines.append(
            SavedItemResponse(
                id=s.id,
                offer_id=s.offer_id,
                product_slug=info.product_slug,
                name_en=info.name_en,
                name_ne=info.name_ne,
                image=info.image,
                variant_attributes=info.variant_attributes,
                unit_price_paisa=info.unit_price(s.quantity),
                quantity=s.quantity,
                available=_issue(info, 1) is None,
            )
        )
    return CartResponse(
        groups=groups,
        item_count=sum(i.quantity for i in all_items),
        subtotal_paisa=subtotal,
        delivery_fee_paisa=delivery,
        total_paisa=subtotal + delivery,
        can_checkout=bool(ticked) and all(i.issue is None for i in ticked),
        saved=saved_lines,
    )
