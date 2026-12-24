"""Account settings and privacy (M4, ADR 0024): profile, notifications, data export, deletion.

Deleting an account keeps the user row, its orders, ledger rows and reviews (escrow, payouts and
the audit trail depend on them) and removes everything that identifies the person.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.errors import ConflictError, DomainError, PermissionDeniedError
from app.modules.account.schemas import (
    AccountExport,
    DeleteAccount,
    NotificationSetting,
    NotificationSettings,
    NotificationSettingsUpdate,
    ProfileUpdate,
)
from app.modules.auth import service as auth_service
from app.modules.catalog import service as catalog_service
from app.modules.chat import service as chat_service
from app.modules.checkout import service as checkout_service
from app.modules.complaints import service as complaints_service
from app.modules.escrow import payouts
from app.modules.escrow import service as escrow_service
from app.modules.notifications import service as notifications_service
from app.modules.questions import service as questions_service
from app.modules.reviews import service as reviews_service
from app.modules.users import service as users_service
from app.modules.users.schemas import UserResponse
from app.modules.users.service import User, UserRole
from app.modules.wishlist import service as wishlist_service


class ConfirmWordError(DomainError):
    code = "confirm_word"
    title = "Type DELETE to confirm"


class StaffCannotDeleteError(PermissionDeniedError):
    code = "staff_account"
    title = "Admin and rider accounts are closed by an administrator"


class OrdersInProgressError(ConflictError):
    code = "orders_in_progress"
    title = "Wait until your orders in progress are delivered, cancelled or refunded"


class MoneyHeldError(ConflictError):
    code = "money_held"
    title = "Money for your orders is still held; wait until it is released or refunded"


def update_profile(session: Session, user: User, body: ProfileUpdate) -> UserResponse:
    users_service.update_profile(
        user, full_name=body.full_name, phone=body.phone, clear_phone=body.clear_phone
    )
    session.commit()
    return UserResponse.model_validate(user)


def notification_settings(user: User) -> NotificationSettings:
    muted = set(users_service.muted_kinds(user))
    return NotificationSettings(
        items=[
            NotificationSetting(kind=k, outside_app=k not in muted)
            for k in notifications_service.kinds_for(user.role.value)
        ],
        sms_updates=users_service.sms_updates(user),
        has_phone=bool(user.phone),
    )


def update_notification_settings(
    session: Session, user: User, body: NotificationSettingsUpdate
) -> NotificationSettings:
    known = set(notifications_service.kinds_for(user.role.value))
    muted = set(users_service.muted_kinds(user))
    for item in body.items:
        if item.kind not in known:
            continue  # an unknown kind changes nothing
        if item.outside_app:
            muted.discard(item.kind)
        else:
            muted.add(item.kind)
    users_service.set_muted_kinds(user, list(muted))
    if body.sms_updates is not None:
        users_service.set_sms_updates(user, body.sms_updates)
    session.commit()
    return notification_settings(user)


def export(session: Session, user: User) -> AccountExport:
    """Everything stored about the user that they can see in the app, as one JSON file."""
    orders = escrow_service.list_orders(session, buyer_id=user.id, limit=1000)
    if user.role is UserRole.SELLER:
        orders = list(orders) + list(
            escrow_service.list_orders(session, seller_id=user.id, limit=1000)
        )
    return AccountExport(
        exported_at=datetime.now(UTC).isoformat(),
        profile=UserResponse.model_validate(user).model_dump(mode="json"),
        addresses=[
            a.model_dump(mode="json") for a in checkout_service.list_addresses(session, user.id)
        ],
        orders=[
            {
                "number": o.number,
                "role": "seller" if o.seller_id == user.id else "buyer",
                "status": o.status.value,
                "placed_at": o.created_at.isoformat(),
                "payment_method": o.payment_method.value,
                "total_paisa": o.total_paisa,
                "items": [
                    {
                        "name": i.name_en,
                        "quantity": i.quantity,
                        "unit_price_paisa": i.unit_price_paisa,
                    }
                    for i in o.items
                ],
                # A seller sees the delivery area only, never the buyer's contact details.
                "address": o.checkout.address_snapshot if o.buyer_id == user.id else None,
            }
            for o in orders
        ],
        reviews=reviews_service.export_for(session, user.id),
        notifications=[
            n.model_dump(mode="json") for n in notifications_service.export_for(session, user.id)
        ],
        wishlist=wishlist_service.export_for(session, user.id),
        questions=questions_service.export_for(session, user.id),
        chat_messages=chat_service.export_for(session, user.id),
        complaints=complaints_service.export_for(session, user.id),
    )


def delete_account(session: Session, user: User, body: DeleteAccount) -> None:
    if body.confirm != "DELETE":
        raise ConfirmWordError()
    if user.role in (UserRole.ADMIN, UserRole.RIDER):
        raise StaffCannotDeleteError()
    auth_service.check_current_password(user, body.password)
    if escrow_service.open_order_count(session, buyer_id=user.id):
        raise OrdersInProgressError()
    if user.role is UserRole.SELLER:
        if escrow_service.open_order_count(session, seller_id=user.id):
            raise OrdersInProgressError()
        if payouts.money(session, user.id).held_paisa > 0:
            raise MoneyHeldError()
        catalog_service.hide_seller_offers(session, user.id)
    _erase(session, user.id, user)
    session.commit()


def _erase(session: Session, user_id: uuid.UUID, user: User) -> None:
    checkout_service.delete_all_addresses(session, user_id)
    notifications_service.delete_for_user(session, user_id)
    wishlist_service.delete_for_user(session, user_id)
    chat_service.delete_for_buyer(session, user_id)
    complaints_service.delete_for_user(session, user_id)
    escrow_service.scrub_buyer_addresses(session, user_id, users_service.DELETED_NAME)
    auth_service.end_all_sessions(session, user_id)
    users_service.anonymise(user, datetime.now(UTC))
