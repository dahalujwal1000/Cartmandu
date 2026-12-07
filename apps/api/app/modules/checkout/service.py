"""Checkout rules for Phase 2: saved addresses, the address quality check, delivery estimates by
area, and the checkout quote. Placing the order (payment, escrow) is Phase 3.

Other modules use this service, never the checkout repository or models.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.cart import service as cart_service
from app.modules.catalog import service as catalog_service
from app.modules.checkout import locations, repository
from app.modules.checkout.models import Address
from app.modules.checkout.schemas import (
    AddressInput,
    AddressResponse,
    AddressSnapshot,
    CheckoutQuote,
    DeliveryEstimateResponse,
    DistrictList,
    LocationsResponse,
    OfferEstimate,
    PaymentOption,
    QualityFlag,
    QuoteRequest,
    SaveAddressRequest,
    ShipmentQuote,
)
from app.modules.users import service as users_service

KATHMANDU = ZoneInfo("Asia/Kathmandu")
MAX_ADDRESSES = 10
MAX_ESTIMATE_OFFERS = 20
MIN_LANDMARK_LENGTH = 5


class AddressNotFoundError(NotFoundError):
    code = "address_not_found"
    title = "Address not found"


class AddressLimitError(ConflictError):
    code = "address_limit"
    title = f"You can save up to {MAX_ADDRESSES} addresses"


class UnknownDistrictError(DomainError):
    code = "unknown_district"
    title = "Choose one of Nepal's 77 districts"


class CartNotReadyError(ConflictError):
    code = "cart_not_ready"
    title = "Your cart is empty or has items that need attention"


# --- Locations and estimates -----------------------------------------------------------------


def list_locations() -> LocationsResponse:
    return LocationsResponse(
        provinces=[
            DistrictList(name_en=p.name_en, name_ne=p.name_ne, districts=sorted(p.districts))
            for p in locations.PROVINCES
        ]
    )


def _district(name: str) -> str:
    district = locations.canonical_district(name)
    if district is None:
        raise UnknownDistrictError()
    return district


def estimate_offers(
    session: Session, district: str, offer_ids: Sequence[uuid.UUID]
) -> DeliveryEstimateResponse:
    """Delivery days, fee and COD for each offer if shipped to `district` (product page)."""
    target = _district(district)
    infos = catalog_service.get_offer_infos(session, list(offer_ids)[:MAX_ESTIMATE_OFFERS])
    sellers = users_service.get_seller_summaries(
        session, list({i.seller_id for i in infos.values()})
    )
    estimates = []
    for info in infos.values():
        seller = sellers.get(info.seller_id)
        est = locations.estimate(
            origin=seller.ships_from_district if seller else None,
            destination=target,
            days_min=info.delivery_days_min,
            days_max=info.delivery_days_max,
            base_fee_paisa=info.delivery_fee_paisa,
            cod_offered=info.cod_available,
        )
        estimates.append(
            OfferEstimate(
                offer_id=info.offer_id,
                zone=est.zone,
                days_min=est.days_min,
                days_max=est.days_max,
                fee_paisa=est.fee_paisa,
                cod_available=est.cod_available,
            )
        )
    order = {offer_id: n for n, offer_id in enumerate(offer_ids)}
    estimates.sort(key=lambda e: order.get(e.offer_id, 0))
    return DeliveryEstimateResponse(district=target, estimates=estimates)


# --- Addresses -------------------------------------------------------------------------------


def quality_flags(address: AddressInput) -> list[QualityFlag]:
    """The address quality check (AGENTS.md 8.5): what would make the rider's job harder."""
    flags: list[QualityFlag] = []
    if address.ward is None:
        flags.append("missing_ward")
    if address.tole is None:
        flags.append("missing_tole")
    if address.landmark is None:
        flags.append("missing_landmark")
    elif len(address.landmark) < MIN_LANDMARK_LENGTH:
        flags.append("short_landmark")
    return flags


def list_addresses(session: Session, user_id: uuid.UUID) -> list[AddressResponse]:
    return [AddressResponse.model_validate(a) for a in repository.list_for_user(session, user_id)]


def _apply(address: Address, data: AddressInput) -> None:
    address.recipient_name = data.recipient_name
    address.phone = data.phone
    address.province = data.province
    address.district = data.district
    address.municipality = data.municipality
    address.ward = data.ward
    address.tole = data.tole
    address.landmark = data.landmark
    address.lat = data.lat
    address.lng = data.lng
    address.quality_flags = list(quality_flags(data))


def _make_default(session: Session, user_id: uuid.UUID, address: Address) -> None:
    for other in repository.list_for_user(session, user_id):
        other.is_default = other.id == address.id


def create_address(
    session: Session, user_id: uuid.UUID, data: SaveAddressRequest
) -> AddressResponse:
    existing = repository.list_for_user(session, user_id)
    if len(existing) >= MAX_ADDRESSES:
        raise AddressLimitError()
    address = Address(user_id=user_id)
    _apply(address, data)
    repository.add(session, address)
    if data.is_default or not existing:  # the first address is the default
        _make_default(session, user_id, address)
    session.commit()
    return AddressResponse.model_validate(address)


def update_address(
    session: Session, user_id: uuid.UUID, address_id: uuid.UUID, data: SaveAddressRequest
) -> AddressResponse:
    address = repository.get_for_user(session, user_id, address_id)
    if address is None:
        raise AddressNotFoundError()
    _apply(address, data)
    if data.is_default:
        _make_default(session, user_id, address)
    session.commit()
    return AddressResponse.model_validate(address)


def delete_address(session: Session, user_id: uuid.UUID, address_id: uuid.UUID) -> None:
    address = repository.get_for_user(session, user_id, address_id)
    if address is None:
        raise AddressNotFoundError()
    was_default = address.is_default
    repository.delete(session, address)
    if was_default:
        remaining = repository.list_for_user(session, user_id)
        if remaining:
            _make_default(session, user_id, remaining[0])
    session.commit()


# --- Quote -----------------------------------------------------------------------------------


def _resolve_address(
    session: Session, shopper: cart_service.Shopper, request: QuoteRequest
) -> AddressInput:
    if request.address is not None:
        return request.address
    assert request.address_id is not None  # noqa: S101 - the schema enforces one of the two
    address = (
        repository.get_for_user(session, shopper.user_id, request.address_id)
        if shopper.user_id
        else None
    )
    if address is None:
        raise AddressNotFoundError()
    return AddressInput.model_validate(address, from_attributes=True)


def quote(
    session: Session,
    shopper: cart_service.Shopper,
    request: QuoteRequest,
    *,
    now: datetime | None = None,
) -> CheckoutQuote:
    """Price the cart for one address: one shipment per seller with its own delivery estimate.

    Nothing is reserved or charged; the order itself is placed in Phase 3.
    """
    address = _resolve_address(session, shopper, request)
    cart = cart_service.view(session, shopper)
    if not cart.can_checkout:
        raise CartNotReadyError()

    today = (now or datetime.now(UTC)).astimezone(KATHMANDU).date()
    shipments = []
    for group in cart.groups:
        est = locations.estimate(
            origin=group.ships_from_district,
            destination=address.district,
            days_min=max(i.delivery_days_min for i in group.items),
            days_max=max(i.delivery_days_max for i in group.items),
            base_fee_paisa=group.delivery_fee_paisa,
            cod_offered=all(i.cod_available for i in group.items),
        )
        shipments.append(
            ShipmentQuote(
                seller_id=group.seller_id,
                seller_name=group.seller_name,
                seller_verified=group.seller_verified,
                ships_from_district=locations.canonical_district(group.ships_from_district)
                or locations.DEFAULT_ORIGIN,
                items=group.items,
                subtotal_paisa=group.subtotal_paisa,
                delivery_fee_paisa=est.fee_paisa,
                zone=est.zone,
                days_min=est.days_min,
                days_max=est.days_max,
                earliest_date=_after(today, est.days_min),
                latest_date=_after(today, est.days_max),
                cod_available=est.cod_available,
            )
        )

    subtotal = sum(s.subtotal_paisa for s in shipments)
    delivery = sum(s.delivery_fee_paisa for s in shipments)
    return CheckoutQuote(
        address=AddressSnapshot(**address.model_dump(), quality_flags=quality_flags(address)),
        shipments=shipments,
        subtotal_paisa=subtotal,
        delivery_fee_paisa=delivery,
        total_paisa=subtotal + delivery,
        payment_options=_payment_options(shipments),
    )


def _after(today: date, days: int) -> date:
    return today + timedelta(days=days)


def _payment_options(shipments: Sequence[ShipmentQuote]) -> list[PaymentOption]:
    if all(s.cod_available for s in shipments):
        cod = PaymentOption(method="cod", available=True)
    elif any(s.zone is locations.Zone.REMOTE for s in shipments):
        cod = PaymentOption(method="cod", available=False, reason="cod_not_in_area")
    else:
        cod = PaymentOption(method="cod", available=False, reason="cod_not_offered")
    # eSewa and Khalti sandbox adapters arrive with the payment gateway in Phase 3.
    return [
        cod,
        PaymentOption(method="esewa", available=False, reason="coming_soon"),
        PaymentOption(method="khalti", available=False, reason="coming_soon"),
    ]
