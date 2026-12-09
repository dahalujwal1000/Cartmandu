"""The PaymentGateway boundary (ADR 0002, ADR 0009) and its adapters.

A gateway only talks to the provider. It never changes order state: `payments.service` checks
what the gateway reports and then asks `escrow.service` to move the order. Only sandbox hosts
appear here; there is no production mode (AGENTS.md rule 1).
"""

import base64
import binascii
import hashlib
import hmac
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol
from urllib.parse import urlencode

from app.modules.escrow.service import PaymentMethod
from app.modules.payments.http import GatewayUnavailable, HttpClient
from app.modules.payments.models import Payment

# eSewa ePay v2 UAT (developer.esewa.com.np, Epay page, read 2026-12-08).
ESEWA_FORM_URL = "https://rc-epay.esewa.com.np/api/epay/main/v2/form"
ESEWA_STATUS_URL = "https://rc.esewa.com.np/api/epay/transaction/status/"
ESEWA_SIGNED_FIELDS = ("total_amount", "transaction_uuid", "product_code")
# How many of a payment's eSewa attempts a check looks at (newest first), so a buyer who
# retries again and again does not turn one check into dozens of calls.
ESEWA_ATTEMPTS_CHECKED = 5
# Khalti ePayment (KPG-2) sandbox (docs.khalti.com, read 2026-12-08).
KHALTI_API = "https://dev.khalti.com/api/v2/epayment/"
KHALTI_REFUND_URL = "https://dev.khalti.com/api/merchant-transaction/{txn}/refund/"


@dataclass(frozen=True)
class Initiation:
    """Where to send the buyer to pay. `form_fields` means POST them to `url` (eSewa style).

    `record` is what the payment must remember to verify later (Khalti's pidx); the service
    stores it with the payment.
    """

    url: str
    form_fields: dict[str, str] = field(default_factory=dict)
    record: dict[str, Any] | None = None


@dataclass(frozen=True)
class Verification:
    status: Literal["completed", "failed", "pending"]
    txn_id: str | None
    amount_paisa: int | None
    raw: dict[str, str]
    failure_reason: str | None = None


@dataclass(frozen=True)
class RefundOutcome:
    """`manual` means the provider has no refund API: someone must refund from its portal."""

    status: Literal["completed", "manual", "failed"]
    raw: dict[str, str]
    failure_reason: str | None = None


class PaymentGateway(Protocol):
    method: PaymentMethod
    mode: str

    def initiate(self, payment: Payment, *, return_url: str, description: str) -> Initiation:
        """Start a payment for `payment.amount_paisa`, referenced by `payment.id`."""
        ...

    def verify(self, payment: Payment, params: Mapping[str, str]) -> Verification:
        """Ask the provider (server to server) what really happened. Never trust `params` alone."""
        ...

    def refund(self, original: Payment, amount_paisa: int) -> RefundOutcome:
        """Return `amount_paisa` of a completed payment to the buyer."""
        ...


def rupees(paisa: int) -> str:
    """eSewa takes rupee amounts as text; the exact text is part of the signed message."""
    whole, part = divmod(paisa, 100)
    return str(whole) if part == 0 else f"{whole}.{part:02d}"


def paisa_from(value: Any) -> int | None:
    """Read a rupee amount the provider sent ("1,000.0", 100.0 or "100"); None if unreadable."""
    try:
        return round(float(str(value).replace(",", "")) * 100)
    except ValueError:
        return None


def esewa_attempts(payment: Payment) -> list[str]:
    """The eSewa transaction ids this payment has used so far (oldest first)."""
    stored = ((payment.raw_response or {}).get("initiation") or {}).get("transaction_uuids")
    return [str(u) for u in stored] if isinstance(stored, list) else []


def esewa_signature(fields: Mapping[str, str], names: Sequence[str], secret: str) -> str:
    """HMAC-SHA256 of "name=value,name=value" in the given order, Base64 encoded (eSewa docs)."""
    message = ",".join(f"{name}={fields[name]}" for name in names)
    digest = hmac.new(secret.encode(), message.encode(), hashlib.sha256).digest()
    return base64.b64encode(digest).decode()


class CashOnDelivery:
    """COD collects nothing up front: there is no redirect and nothing to verify online.

    The rider records the cash at the door (delivery module), which completes the order.
    """

    method = PaymentMethod.COD
    mode = "offline"

    def initiate(self, payment: Payment, *, return_url: str, description: str) -> Initiation:
        raise NotImplementedError("cash on delivery has no online payment step")

    def verify(self, payment: Payment, params: Mapping[str, str]) -> Verification:
        raise NotImplementedError("cash on delivery has no online payment step")

    def refund(self, original: Payment, amount_paisa: int) -> RefundOutcome:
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

    def initiate(self, payment: Payment, *, return_url: str, description: str) -> Initiation:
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
        if "status" not in params:
            # Nobody came back from the mock page yet (e.g. the timeout sweep asking).
            return Verification("pending", None, None, raw)
        if params.get("status") == "success" and params.get("ref"):
            return Verification("completed", params["ref"], payment.amount_paisa, raw)
        return Verification("failed", None, None, raw, failure_reason="cancelled_by_buyer")

    def refund(self, original: Payment, amount_paisa: int) -> RefundOutcome:
        return RefundOutcome("completed", {"mock": "refunded", "amount_paisa": str(amount_paisa)})


class EsewaSandbox:
    """eSewa ePay v2 against the UAT servers.

    The buyer's browser POSTs a signed form to eSewa. eSewa sends them back to `success_url`
    with a Base64 `data` parameter (signed JSON), or to `failure_url`. Either way the result
    comes from eSewa's status-check API, server to server; `data` is only cross-checked.
    eSewa documents no merchant refund API, so refunds are recorded as manual.

    eSewa refuses a second form with the same `transaction_uuid` ("Duplicate transaction
    UUID", seen on UAT 2026-12-08), so starting the page again (a retried "Place order") uses a
    new one: the payment id, then `<id>-2`, `<id>-3`... All of them are kept on the payment, and
    a check looks at the latest few, so a page paid in an older tab is still found.
    """

    method = PaymentMethod.ESEWA
    mode = "sandbox"

    def __init__(self, merchant_code: str, secret_key: str, http: HttpClient) -> None:
        self._code = merchant_code
        self._secret = secret_key
        self._http = http

    def initiate(self, payment: Payment, *, return_url: str, description: str) -> Initiation:
        total = rupees(payment.amount_paisa)
        attempts = esewa_attempts(payment)
        uuid_ = str(payment.id) if not attempts else f"{payment.id}-{len(attempts) + 1}"
        fields = {
            "amount": total,
            "tax_amount": "0",
            "product_service_charge": "0",
            "product_delivery_charge": "0",
            "total_amount": total,
            "transaction_uuid": uuid_,  # hex digits and hyphens, as eSewa requires
            "product_code": self._code,
            "success_url": return_url,
            "failure_url": f"{return_url}?result=failed",
            "signed_field_names": ",".join(ESEWA_SIGNED_FIELDS),
        }
        fields["signature"] = esewa_signature(fields, ESEWA_SIGNED_FIELDS, self._secret)
        record = {"transaction_uuids": [*attempts, uuid_]}
        return Initiation(url=ESEWA_FORM_URL, form_fields=fields, record=record)

    def verify(self, payment: Payment, params: Mapping[str, str]) -> Verification:
        """Check the latest attempts, newest first: a completed one wins, then a pending one.

        On UAT an opened but unpaid page reports PENDING and a page the buyer cancelled reports
        NOT_FOUND (2026-12-08), so NOT_FOUND only counts as cancelled with the failure return.
        """
        attempts = (esewa_attempts(payment) or [str(payment.id)])[-ESEWA_ATTEMPTS_CHECKED:]
        returned = self._read_data(attempts, params.get("data"))
        results = []
        for uuid_ in reversed(attempts):
            result = self._check(payment, uuid_, params, returned)
            if result.status == "completed":
                return result
            results.append(result)
        if params.get("result") == "failed" and results[0].status == "failed":
            # The buyer cancelled the page they were sent to last. An older page reports
            # PENDING merely because it was opened (seen on UAT), so it does not keep this open.
            return results[0]
        pending = [r for r in results if r.status == "pending"]
        return pending[0] if pending else results[0]

    def _check(
        self,
        payment: Payment,
        uuid_: str,
        params: Mapping[str, str],
        returned: dict[str, Any] | None,
    ) -> Verification:
        """One attempt's status, from eSewa's status-check API."""
        raw: dict[str, str] = {"transaction_uuid": uuid_}
        if returned is not None and returned.get("transaction_uuid") == uuid_:
            raw["data_status"] = str(returned.get("status", ""))
            raw["data_signature_ok"] = str(returned.get("_signature_ok", False)).lower()
        else:
            returned = None
        query = urlencode(
            {
                "product_code": self._code,
                "total_amount": rupees(payment.amount_paisa),
                "transaction_uuid": uuid_,
            }
        )
        answer = self._http("GET", f"{ESEWA_STATUS_URL}?{query}").body
        if "status" not in answer:
            raise GatewayUnavailable(str(answer.get("error_message", "no status in the answer")))
        status = str(answer["status"])
        ref = answer.get("ref_id")
        raw.update(
            {"status": status, "ref_id": str(ref or ""), "total": str(answer.get("total_amount"))}
        )
        if status == "COMPLETE":
            txn = str(ref or (returned or {}).get("transaction_code") or "")
            return Verification(
                "completed", txn or None, paisa_from(answer.get("total_amount")), raw
            )
        if status in ("CANCELED", "FULL_REFUND", "PARTIAL_REFUND"):
            reason = "cancelled_at_gateway" if status == "CANCELED" else "refunded_at_gateway"
            return Verification("failed", None, None, raw, failure_reason=reason)
        if status == "NOT_FOUND" and params.get("result") == "failed":
            # The buyer came back through the failure URL and eSewa has no such payment.
            return Verification("failed", None, None, raw, failure_reason="cancelled_by_buyer")
        # PENDING, AMBIGUOUS, NOT_FOUND without a failure return, or anything new: wait.
        return Verification("pending", None, None, raw)

    def refund(self, original: Payment, amount_paisa: int) -> RefundOutcome:
        return RefundOutcome(
            "manual",
            {"note": "eSewa documents no merchant refund API; refund from the merchant portal"},
            failure_reason="manual_refund_required",
        )

    def _read_data(self, attempts: list[str], data: str | None) -> dict[str, Any] | None:
        """Decode eSewa's `data` return value and check its signature; None if absent, junk or
        about a transaction that is not one of this payment's attempts."""
        if not data:
            return None
        try:
            decoded = json.loads(base64.b64decode(data, validate=False))
        except (binascii.Error, ValueError):
            return None
        if not isinstance(decoded, dict) or decoded.get("transaction_uuid") not in attempts:
            return None
        fields = {k: str(v) for k, v in decoded.items()}
        names = fields.get("signed_field_names", "").split(",")
        try:
            expected = esewa_signature(fields, names, self._secret)
        except KeyError:
            expected = ""
        decoded["_signature_ok"] = hmac.compare_digest(expected, fields.get("signature", ""))
        return decoded


class KhaltiSandbox:
    """Khalti ePayment (KPG-2) against dev.khalti.com.

    The server starts the payment and gets a `pidx` and a payment page; Khalti sends the buyer
    back to `return_url`. The result comes from the lookup API for the stored pidx, never from
    the return parameters. Refunds use Khalti's merchant refund API.
    """

    method = PaymentMethod.KHALTI
    mode = "sandbox"

    def __init__(self, secret_key: str, web_base_url: str, http: HttpClient) -> None:
        self._auth = {"Authorization": f"Key {secret_key}"}
        self._web = web_base_url.rstrip("/")
        self._http = http

    def initiate(self, payment: Payment, *, return_url: str, description: str) -> Initiation:
        answer = self._http(
            "POST",
            f"{KHALTI_API}initiate/",
            headers=self._auth,
            json_body={
                "return_url": return_url,
                "website_url": self._web,
                "amount": payment.amount_paisa,  # Khalti takes paisa
                "purchase_order_id": str(payment.id),
                "purchase_order_name": description,
            },
        )
        body = answer.body
        if answer.status != 200 or not body.get("pidx") or not body.get("payment_url"):
            raise GatewayUnavailable(f"Khalti refused the payment (HTTP {answer.status})")
        record = {
            "pidx": str(body["pidx"]),
            "payment_url": str(body["payment_url"]),
            "expires_at": str(body.get("expires_at", "")),
        }
        return Initiation(url=record["payment_url"], record=record)

    def verify(self, payment: Payment, params: Mapping[str, str]) -> Verification:
        pidx = str(((payment.raw_response or {}).get("initiation") or {}).get("pidx", ""))
        if not pidx:
            return Verification("failed", None, None, {}, failure_reason="no_gateway_reference")
        answer = self._http(
            "POST", f"{KHALTI_API}lookup/", headers=self._auth, json_body={"pidx": pidx}
        )
        if answer.status == 401:
            raise GatewayUnavailable("Khalti rejected the secret key")
        body = answer.body
        status = str(body.get("status", ""))
        txn = str(body.get("transaction_id") or "")
        raw = {"status": status, "pidx": pidx, "transaction_id": txn}
        if status == "Completed":
            amount = body.get("total_amount")
            return Verification(
                "completed",
                txn or None,
                amount if isinstance(amount, int) else None,
                raw,
            )
        if status in ("Expired", "User canceled"):
            reason = "expired" if status == "Expired" else "cancelled_by_buyer"
            return Verification("failed", None, None, raw, failure_reason=reason)
        if status in ("Refunded", "Partially Refunded", "Partially refunded"):
            return Verification("failed", None, None, raw, failure_reason="refunded_at_gateway")
        if answer.status == 404 or body.get("detail") == "Not found.":
            return Verification("failed", None, None, raw, failure_reason="not_found_at_gateway")
        # Pending, Initiated or anything undocumented: Khalti says hold and check again.
        return Verification("pending", None, None, raw)

    def refund(self, original: Payment, amount_paisa: int) -> RefundOutcome:
        if not original.gateway_txn_id:
            return RefundOutcome("failed", {}, failure_reason="no_gateway_transaction")
        # A full refund sends no body; a partial one sends the amount in paisa (Khalti docs).
        partial = amount_paisa < original.amount_paisa
        answer = self._http(
            "POST",
            KHALTI_REFUND_URL.format(txn=original.gateway_txn_id),
            headers=self._auth,
            json_body={"amount": amount_paisa} if partial else {},
        )
        detail = str(answer.body.get("detail", ""))[:200]
        raw = {"http_status": str(answer.status), "detail": detail}
        if answer.status == 200:
            return RefundOutcome("completed", raw)
        if answer.status == 401:
            raise GatewayUnavailable("Khalti rejected the secret key")
        return RefundOutcome("failed", raw, failure_reason="refund_rejected_by_gateway")
