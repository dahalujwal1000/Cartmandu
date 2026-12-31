"""Figures the help and policy pages quote (M5), so the pages never disagree with the code."""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.modules.checkout import service as checkout_service

router = APIRouter(prefix="/site", tags=["site"])


class DeliveryZone(BaseModel):
    zone: str
    extra_days_min: int
    extra_days_max: int
    surcharge_paisa: int
    cod_allowed: bool


class Policies(BaseModel):
    return_window_days: int
    return_answer_days: int = Field(description="A seller's days to answer a return")
    return_collect_days: int = Field(
        description="Once accepted, the seller's days to get the item back and refund it"
    )
    complaint_answer_days: int = Field(description="Days for Cartmandu to answer a complaint")
    payment_timeout_minutes: int
    cod_deposit_percent: float = Field(description="Of the order, for high-risk COD orders")
    cod_deposit_min_paisa: int
    platform_commission_percent: float
    delivery_zones: list[DeliveryZone]
    phone_sign_in: bool = Field(
        description="A code for signing in by phone reaches somebody; if not, don't offer it"
    )
    password_reset: bool = Field(
        description="A link for a new password reaches somebody; if not, don't offer it"
    )
    real_emails: bool = Field(
        description="Emails go to real mailboxes; if not, a demo inbox on the server keeps them"
    )
    app_oldest_version: int = Field(
        description="The oldest Android app (version code) that still works; older ones must update"
    )
    app_newest_version: int = Field(
        description="The newest Android app (version code); older ones say that there is a new one"
    )


@router.get("/policies", summary="Return days, payment timeout, deposit and delivery rules")
def policies() -> Policies:
    s = get_settings()
    return Policies(
        return_window_days=s.return_window_days,
        return_answer_days=s.return_answer_days,
        return_collect_days=s.return_collect_days,
        complaint_answer_days=s.complaint_answer_days,
        payment_timeout_minutes=s.payment_timeout_minutes,
        cod_deposit_percent=s.cod_deposit_bps / 100,
        cod_deposit_min_paisa=s.cod_deposit_min_paisa,
        platform_commission_percent=s.platform_commission_bps / 100,
        delivery_zones=[DeliveryZone(**z) for z in checkout_service.delivery_zones()],
        phone_sign_in=s.otp_sender == "console",
        password_reset=s.email_sender != "log",
        real_emails=s.email_sender == "resend",
        app_oldest_version=s.app_oldest_version,
        app_newest_version=s.app_newest_version,
    )
