"""The PaymentGateway boundary (ADR 0002) and the adapters that need no outside service.

A gateway only talks to the provider. It never changes order state: `payments.service` checks
what the gateway reports and then asks `escrow.service` to move the order.
"""

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Literal, Protocol
from urllib.parse import urlencode

from app.modules.escrow.service import PaymentMethod
from app.modules.payments.models import Payment


@dataclass(frozen=True)
class Initiation:
    """Where to send the buyer to pay. `form_fields` means POST them to `url` (eSewa style)."""

    url: str
    form_fields: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class Verification:
    status: Literal["completed", "failed", "pending"]
    txn_id: str | None
    amount_paisa: int | None
    raw: dict[str, str]
    failure_reason: str | None = None


class PaymentGateway(Protocol):
    method: PaymentMethod
    mode: str

    def initiate(self, payment: Payment, *, return_url: str) -> Initiation:
        """Start a payment for `payment.amount_paisa`, referenced by `payment.id`."""
        ...

    def verify(self, payment: Payment, params: Mapping[str, str]) -> Verification:
        """Ask the provider (server to server) what really happened. Never trust `params` alone."""
        ...


class CashOnDelivery:
    """COD collects nothing up front: there is no redirect and nothing to verify online.

    The rider records the cash at the door (delivery module), which completes the order.
    """

    method = PaymentMethod.COD
    mode = "offline"

    def initiate(self, payment: Payment, *, return_url: str) -> Initiation:
        raise NotImplementedError("cash on delivery has no online payment step")

    def verify(self, payment: Payment, params: Mapping[str, str]) -> Verification:
        raise NotImplementedError("cash on delivery has no online payment step")


class MockGateway:
    """A stand-in provider for tests and offline demos. Refused in production by Settings.

    It sends the buyer to the web app's mock payment page, which returns with
    `status=success|failure` and a made-up reference. Because that page is local and fake,
    the "verification" just reads the result back; real adapters call the provider instead.
    """

    mode = "mock"

    def __init__(self, method: PaymentMethod, web_base_url: str) -> None:
        self.method = method
        self._web = web_base_url.rstrip("/")

    def initiate(self, payment: Payment, *, return_url: str) -> Initiation:
        query = urlencode(
            {
                "payment": str(payment.id),
                "amount": str(payment.amount_paisa),
                "method": self.method.value,
                "return": return_url,
            }
        )
        return Initiation(url=f"{self._web}/pay/mock?{query}")

    def verify(self, payment: Payment, params: Mapping[str, str]) -> Verification:
        raw = {k: params[k] for k in ("status", "ref") if k in params}
        if params.get("status") == "success" and params.get("ref"):
            return Verification("completed", params["ref"], payment.amount_paisa, raw)
        return Verification("failed", None, None, raw, failure_reason="cancelled_by_buyer")
