"""Checkout rules for Phase 2: saved addresses, the address quality check, delivery estimates by
area, and the checkout quote. Placing the order (payment, escrow) is Phase 3.

Other modules use this service, never the checkout repository or models.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, DomainError, NotFoundError
from app.modules.cart import service as cart_service
from app.modules.catalog import service as catalog_service
from app.modules.checkout import coupons, locations, repository, risk
from app.modules.checkout.deposit import cod_deposit
from app.modules.checkout.models import Address, Coupon
from app.modules.checkout.models import CouponKind as CouponKind  # used by admin
from app.modules.checkout.risk import CodRiskReason as CodRiskReason  # used by admin
from app.modules.checkout.schemas import (
    AddressInput,
    AddressResponse,
    AddressSnapshot,
    CheckoutQuote,
    CouponResult,
    DeliveryEstimateResponse,
    DistrictList,
    LocationsResponse,
    OfferEstimate,
    PaymentOption,
    PaymentRedirect,
    PickupPointSnapshot,
    PlacedOrder,
    PlaceOrderRequest,
    PlaceOrderResponse,
    QualityFlag,
    QuoteRequest,
    SaveAddressRequest,
    ShipmentQuote,
)
from app.modules.escrow import deadlines
from app.modules.escrow import service as escrow_service
from app.modules.escrow.service import Checkout, OrderStatus, PaymentMethod, RiskLevel
from app.modules.orders import service as orders_service
from app.modules.payments import service as payments_service
from app.modules.payments.gateways import Initiation
from app.modules.pickup import service as pickup_service
from app.modules.users import service as users_service

KATHMANDU = ZoneInfo("Asia/Kathmandu")
COUPON_CODE_PATTERN = coupons.CODE_PATTERN
normalise_code = coupons.normalise_code
MAX_ADDRESSES = 10
MAX_ESTIMATE_OFFERS = 100  # a shoe has an offer per seller and size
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
    """Delivery days, fee and COD for each offer if shipped to `district` (product page and
    festival shelf)."""
    target = _district(district)
    infos = catalog_service.get_offer_infos(session, offer_ids)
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


def delete_all_addresses(session: Session, user_id: uuid.UUID) -> int:
    """Account deletion (M4). Does not commit."""
    rows = repository.list_for_user(session, user_id)
    for address in rows:
        repository.delete(session, address)
    return len(rows)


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
    """Price the cart for one address: one shipment per seller with its own delivery estimate,
    and the coupon if one was typed. Nothing is reserved or charged."""
    return _quote(session, shopper, request, now=now)[0]


def _quote(
    session: Session,
    shopper: cart_service.Shopper,
    request: QuoteRequest,
    *,
    now: datetime | None = None,
    lock_coupon: bool = False,
) -> tuple[CheckoutQuote, Coupon | None, risk.CodRisk | None]:
    """The quote, the coupon row to record (if it applies) and, when cash on delivery is
    possible, the COD risk that sets its payment step."""
    address = _resolve_address(session, shopper, request)
    # A pickup point (N13): the parcel goes to the point's district, for a lower fee.
    point = (
        PickupPointSnapshot.model_validate(
            pickup_service.snapshot(session, request.pickup_point_id)
        )
        if request.pickup_point_id
        else None
    )
    destination = point.district if point else address.district
    pickup_discount = pickup_service.discount_paisa() if point else 0
    cart = cart_service.checkout_view(session, shopper)  # ticked lines only (N11)
    if not cart.can_checkout:
        raise CartNotReadyError()

    moment = now or datetime.now(UTC)
    today = moment.astimezone(KATHMANDU).date()
    shipments = []
    for group in cart.groups:
        est = locations.estimate(
            origin=group.ships_from_district,
            destination=destination,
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
                delivery_fee_paisa=max(0, est.fee_paisa - pickup_discount),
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
    coupon: Coupon | None = None
    result: CouponResult | None = None
    if request.coupon_code:
        coupon, result = _check_coupon(
            session,
            request.coupon_code,
            buyer_id=shopper.user_id,
            phone=address.phone,
            items_subtotal=subtotal,
            now=moment,
            lock=lock_coupon,
        )
        shares = coupons.allocate(result.discount_paisa, [s.subtotal_paisa for s in shipments])
        for shipment, share in zip(shipments, shares, strict=True):
            shipment.discount_paisa = share
    discount = result.discount_paisa if result else 0
    total = subtotal + delivery - discount
    cod_risk = (
        _assess_cod_risk(session, shopper, address, shipments, total, moment)
        if all(s.cod_available for s in shipments)
        else None
    )
    return (
        CheckoutQuote(
            address=AddressSnapshot(
                **address.model_dump(), quality_flags=quality_flags(address), pickup_point=point
            ),
            shipments=shipments,
            subtotal_paisa=subtotal,
            delivery_fee_paisa=delivery,
            discount_paisa=discount,
            total_paisa=total,
            payment_options=_payment_options(shipments, cod_risk),
            coupon=result,
        ),
        coupon if result and result.applied else None,
        cod_risk,
    )


_ZONE_RANK = {locations.Zone.LOCAL: 0, locations.Zone.CITY: 1, locations.Zone.HILL: 2}


def _assess_cod_risk(
    session: Session,
    shopper: cart_service.Shopper,
    address: AddressInput,
    shipments: Sequence[ShipmentQuote],
    total_paisa: int,
    moment: datetime,
) -> risk.CodRisk:
    """Gather what is known before payment and ask the scorer (ADR 0017, docs/ml/cod-risk.md)."""
    user = users_service.get_by_id(session, shopper.user_id) if shopper.user_id else None
    is_guest = user is None or user.is_guest
    completed, failed = escrow_service.delivery_history(
        session, buyer_id=shopper.user_id, phone=address.phone
    )
    furthest = max((s.zone for s in shipments), key=lambda z: _ZONE_RANK[z])
    return risk.score(
        risk.CodRiskInput(
            order_value_paisa=total_paisa,
            item_count=sum(i.quantity for s in shipments for i in s.items),
            zone=furthest.value,  # type: ignore[arg-type]  # remote never offers COD
            account_age_days=0
            if user is None or is_guest
            else max(0, (moment - user.created_at).days),
            is_guest=is_guest,
            phone_verified=bool(user and user.sign_in_phone),
            prior_completed=completed,
            prior_failed=failed,
            address_flags=len(quality_flags(address)),
            night_order=risk.is_night(moment),
        )
    )


def _after(today: date, days: int) -> date:
    return today + timedelta(days=days)


def _deposits(shipments: Sequence[ShipmentQuote], risk: RiskLevel | None) -> list[int]:
    """The COD deposit for each shipment: zero unless the order is high risk (ADR 0007)."""
    if risk is not RiskLevel.HIGH:
        return [0] * len(shipments)
    settings = get_settings()
    return [
        cod_deposit(
            s.subtotal_paisa + s.delivery_fee_paisa - s.discount_paisa,
            s.delivery_fee_paisa,
            percent_bps=settings.cod_deposit_bps,
            minimum_paisa=settings.cod_deposit_min_paisa,
            step_paisa=settings.cod_deposit_step_paisa,
        )
        for s in shipments
    ]


def _payment_options(
    shipments: Sequence[ShipmentQuote], cod_risk: risk.CodRisk | None
) -> list[PaymentOption]:
    online = [m for m in payments_service.ONLINE_METHODS if payments_service.is_available(m)]
    if all(s.cod_available for s in shipments):
        deposit = sum(_deposits(shipments, cod_risk.level if cod_risk else None))
        # Why a deposit is asked, in the scorer's words (codes the web app translates).
        why = list(cod_risk.reasons) if deposit and cod_risk else []
        if deposit and not online:
            # A high-risk order must pay its deposit online, and no gateway is switched on.
            cod = PaymentOption(
                method="cod",
                available=False,
                reason="deposit_unavailable",
                deposit_paisa=deposit,
                deposit_reasons=why,
            )
        else:
            cod = PaymentOption(
                method="cod", available=True, deposit_paisa=deposit, deposit_reasons=why
            )
    elif any(s.zone is locations.Zone.REMOTE for s in shipments):
        cod = PaymentOption(method="cod", available=False, reason="cod_not_in_area")
    else:
        cod = PaymentOption(method="cod", available=False, reason="cod_not_offered")
    prepaid = [
        PaymentOption(method=m.value, available=True)
        if m in online
        else PaymentOption(method=m.value, available=False, reason="coming_soon")
        for m in payments_service.ONLINE_METHODS
    ]
    return [cod, *prepaid]


# --- Placing the order -----------------------------------------------------------------------


class PriceChangedError(ConflictError):
    code = "price_changed"
    title = "Prices or delivery fees changed. Review your order again."


class IdempotencyKeyReusedError(ConflictError):
    code = "idempotency_key_reused"
    title = "This request key was already used for a different order"


class CouponNotApplicableError(ConflictError):
    code = "coupon_not_applicable"
    title = "This coupon can no longer be used on this order. Review your order again."


class DepositMethodRequiredError(DomainError):
    code = "deposit_method_required"
    title = "This order needs a deposit. Choose eSewa or Khalti to pay it."


def place_order(
    session: Session,
    shopper: cart_service.Shopper,
    request: PlaceOrderRequest,
    *,
    idempotency_key: str,
    request_id: str | None = None,
    now: datetime | None = None,
) -> PlaceOrderResponse:
    """Turn the cart into one order per seller, reserve stock and start payment.

    All or nothing in one transaction. Repeating the same Idempotency-Key returns the same
    orders and places nothing new.
    """
    existing = escrow_service.find_checkout(session, idempotency_key)
    if existing is not None:
        return _replay(session, shopper, existing)

    q, coupon, cod_risk = _quote(session, shopper, request, now=now, lock_coupon=True)
    if request.coupon_code and coupon is None:
        raise CouponNotApplicableError()
    method = PaymentMethod(request.payment_method)
    option = next(o for o in q.payment_options if o.method == method.value)
    if not option.available:
        raise payments_service.PaymentMethodUnavailableError()
    if q.total_paisa != request.expected_total_paisa:
        raise PriceChangedError()
    # Check the deposit before writing anything (guest user, stock).
    assessed = cod_risk if method is PaymentMethod.COD else None
    deposits = _deposits(q.shipments, assessed.level if assessed else None)
    total_deposit: int = sum(deposits)
    deposit_method = PaymentMethod(request.deposit_method) if request.deposit_method else None
    if total_deposit and (
        deposit_method is None or not payments_service.is_available(deposit_method)
    ):
        raise DepositMethodRequiredError()

    if shopper.user_id is not None:
        buyer_id = shopper.user_id
    else:
        guest = users_service.create_guest(
            session, full_name=q.address.recipient_name, phone=q.address.phone
        )
        session.flush()
        buyer_id = guest.id

    catalog_service.reserve_stock(
        session, {item.offer_id: item.quantity for s in q.shipments for item in s.items}
    )
    catalog_service.claim_sale_units(  # festival sale units, under a row lock (N9)
        session,
        {i.offer_id: (i.quantity, i.unit_price_paisa) for s in q.shipments for i in s.items},
        now=now,
    )
    address = q.address.model_dump(mode="json")
    new = escrow_service.NewCheckout(
        buyer_id=buyer_id,
        guest_token_hash=(
            cart_service.hash_token(shopper.guest_token)
            if shopper.user_id is None and shopper.guest_token
            else None
        ),
        idempotency_key=idempotency_key,
        address=address,
        payment_method=method,
        coupon_id=coupon.id if coupon else None,
        coupon_code=coupon.code if coupon else None,
        gift=request.gift,
        gift_message=request.gift_message if request.gift else None,
        orders=[
            escrow_service.NewOrder(
                seller_id=s.seller_id,
                ships_from_district=s.ships_from_district,
                subtotal_paisa=s.subtotal_paisa,
                delivery_fee_paisa=s.delivery_fee_paisa,
                earliest_date=s.earliest_date,
                latest_date=s.latest_date,
                ship_by=deadlines.last_day(
                    now or datetime.now(UTC), max(i.delivery_days_max for i in s.items)
                ),
                risk_level=assessed.level if assessed else None,
                risk_fallback=assessed.fallback if assessed else False,
                risk_score=assessed.score if assessed else None,
                risk_reasons=assessed.reasons if assessed else (),
                risk_model=assessed.model_version if assessed else None,
                deposit_paisa=deposit,
                discount_paisa=s.discount_paisa,
                items=[
                    escrow_service.NewItem(
                        offer_id=i.offer_id,
                        product_slug=i.product_slug,
                        name_en=i.name_en,
                        name_ne=i.name_ne,
                        variant_attributes=i.variant_attributes,
                        image=i.image.model_dump(mode="json") if i.image else None,
                        unit_price_paisa=i.unit_price_paisa,
                        quantity=i.quantity,
                    )
                    for i in s.items
                ],
            )
            for s, deposit in zip(q.shipments, deposits, strict=True)
        ],
    )
    try:
        checkout = escrow_service.create_checkout(session, new, request_id=request_id)
    except IntegrityError:
        # Two identical requests raced; the other one won. Answer as if this was the retry.
        session.rollback()
        winner = escrow_service.find_checkout(session, idempotency_key)
        if winner is None:
            raise
        return _replay(session, shopper, winner)
    redirect: Initiation | None = None
    try:
        if method.prepaid:
            redirect = payments_service.start(session, checkout)
        elif deposit_method is not None and total_deposit:
            redirect = payments_service.start_deposit(session, checkout, deposit_method)
    except payments_service.PaymentGatewayUnavailableError:
        # The gateway could not start the payment: place nothing, hold no stock, keep the cart.
        session.rollback()
        raise
    cart_service.clear(session, shopper)
    session.commit()
    return _response(session, checkout, redirect)


def _replay(
    session: Session, shopper: cart_service.Shopper, checkout: Checkout
) -> PlaceOrderResponse:
    if not orders_service.owns_checkout(shopper, checkout):
        raise IdempotencyKeyReusedError()
    waiting = any(o.status is OrderStatus.PAYMENT_PENDING for o in checkout.orders)
    redirect = payments_service.resume(session, checkout) if waiting else None
    return _response(session, checkout, redirect)


def _response(
    session: Session, checkout: Checkout, redirect: Initiation | None
) -> PlaceOrderResponse:
    sellers = users_service.get_seller_summaries(session, [o.seller_id for o in checkout.orders])
    return PlaceOrderResponse(
        checkout_id=checkout.id,
        number=f"CM-{checkout.number:06d}",
        payment_method=checkout.payment_method.value,
        total_paisa=checkout.total_paisa,
        deposit_paisa=sum(o.deposit_paisa for o in checkout.orders),
        orders=[
            PlacedOrder(
                id=o.id,
                number=o.number,
                status=o.status.value,
                seller_name=sellers[o.seller_id].business_name if o.seller_id in sellers else "",
                total_paisa=o.total_paisa,
            )
            for o in checkout.orders
        ],
        payment=PaymentRedirect(url=redirect.url, form_fields=redirect.form_fields)
        if redirect
        else None,
    )


# --- Coupons (ADR 0015) ----------------------------------------------------------------------


class CouponNotFoundError(NotFoundError):
    code = "coupon_not_found"
    title = "Coupon not found"


class CouponCodeTakenError(ConflictError):
    code = "coupon_code_taken"
    title = "A coupon with this code already exists"


def _check_coupon(
    session: Session,
    code: str,
    *,
    buyer_id: uuid.UUID | None,
    phone: str,
    items_subtotal: int,
    now: datetime,
    lock: bool,
) -> tuple[Coupon | None, CouponResult]:
    """Whether the code applies to this shopper and cart, and the discount it gives."""
    coupon = repository.coupon_by_code(session, code, lock=lock)

    def refused(reason: str, **extra: int) -> tuple[Coupon | None, CouponResult]:
        return coupon, CouponResult.model_validate(
            {"code": code, "applied": False, "reason": reason, **extra}
        )

    if coupon is None or not coupon.active:
        return refused("not_found")
    if now < coupon.valid_from:
        return refused("not_started")
    if coupon.valid_to is not None and now >= coupon.valid_to:
        return refused("expired")
    if items_subtotal < coupon.min_order_paisa:
        return refused("min_order", min_order_paisa=coupon.min_order_paisa)
    if coupon.max_uses is not None or coupon.once_per_shopper:
        uses = escrow_service.coupon_uses(session, coupon.id, buyer_id=buyer_id, phone=phone)
        if coupon.max_uses is not None and uses.total >= coupon.max_uses:
            return refused("used_up")
        if coupon.once_per_shopper and uses.by_shopper > 0:
            return refused("already_used")
    if coupon.first_order_only and escrow_service.has_prior_order(
        session, buyer_id=buyer_id, phone=phone
    ):
        return refused("first_order_only")
    discount = coupons.discount_for(
        coupon.kind.value, coupon.value, coupon.max_discount_paisa, items_subtotal
    )
    return coupon, CouponResult(code=code, applied=True, discount_paisa=discount)


@dataclass(frozen=True)
class CouponSpec:
    code: str
    kind: CouponKind
    value: int
    max_discount_paisa: int | None
    min_order_paisa: int
    valid_from: datetime
    valid_to: datetime | None
    max_uses: int | None
    once_per_shopper: bool
    first_order_only: bool


@dataclass(frozen=True)
class CouponView:
    coupon: Coupon
    uses: int


def create_coupon(session: Session, admin_id: uuid.UUID, spec: CouponSpec) -> Coupon:
    """Add a coupon. Does not commit: the admin service commits it with the audit row."""
    code = coupons.normalise_code(spec.code)
    if repository.coupon_by_code(session, code) is not None:
        raise CouponCodeTakenError()
    coupon = Coupon(
        code=code,
        kind=spec.kind,
        value=spec.value,
        max_discount_paisa=spec.max_discount_paisa if spec.kind is CouponKind.PERCENT else None,
        min_order_paisa=spec.min_order_paisa,
        valid_from=spec.valid_from,
        valid_to=spec.valid_to,
        max_uses=spec.max_uses,
        once_per_shopper=spec.once_per_shopper,
        first_order_only=spec.first_order_only,
        created_by=admin_id,
    )
    try:
        with session.begin_nested():
            repository.add_coupon(session, coupon)
    except IntegrityError as exc:  # the same code created at the same moment
        raise CouponCodeTakenError() from exc
    return coupon


_UNSET = object()


def update_coupon(
    session: Session,
    coupon_id: uuid.UUID,
    *,
    active: bool | None = None,
    valid_to: datetime | object | None = _UNSET,
    max_uses: int | object | None = _UNSET,
) -> CouponView:
    """Switch a coupon off or on, or change its end date or use limit. Does not commit."""
    coupon = repository.get_coupon(session, coupon_id)
    if coupon is None:
        raise CouponNotFoundError()
    if active is not None:
        coupon.active = active
    if valid_to is not _UNSET:
        if isinstance(valid_to, datetime) and valid_to <= coupon.valid_from:
            raise CouponWindowError()
        coupon.valid_to = valid_to  # type: ignore[assignment]
    if max_uses is not _UNSET:
        coupon.max_uses = max_uses  # type: ignore[assignment]
    session.flush()
    return CouponView(
        coupon, escrow_service.coupon_use_counts(session, [coupon.id]).get(coupon.id, 0)
    )


class CouponWindowError(DomainError):
    code = "coupon_window"
    title = "The end must be after the start"


def list_coupons(session: Session, *, offset: int, limit: int) -> tuple[list[CouponView], int]:
    rows, total = repository.list_coupons(session, offset=offset, limit=limit)
    uses = escrow_service.coupon_use_counts(session, [c.id for c in rows])
    return [CouponView(c, uses.get(c.id, 0)) for c in rows], total


def delivery_zones() -> list[dict[str, object]]:
    """The delivery zone rules (ADR 0005) for the help pages."""
    return [
        {
            "zone": zone.value,
            "extra_days_min": rule.extra_days_min,
            "extra_days_max": rule.extra_days_max,
            "surcharge_paisa": rule.surcharge_paisa,
            "cod_allowed": rule.cod_allowed,
        }
        for zone, rule in locations.ZONE_RULES.items()
    ]
