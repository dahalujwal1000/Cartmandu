"""The eSewa and Khalti sandbox adapters, against a fake HTTP client (no network, no database).

Expected values come from the providers' docs (developer.esewa.com.np Epay page and
docs.khalti.com, read 2026-12-08), so a mistake in reading them shows up here.
"""

import base64
import json
import uuid
from collections.abc import Callable, Mapping
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest

from app.core.config import ESEWA_UAT_SECRET_KEY, Settings
from app.modules.payments.gateways import (
    ESEWA_ATTEMPTS_CHECKED,
    ESEWA_FORM_URL,
    ESEWA_STATUS_URL,
    EsewaSandbox,
    KhaltiSandbox,
    esewa_signature,
    paisa_from,
    rupees,
)
from app.modules.payments.http import GatewayUnavailable, HttpResponse, urllib_client
from app.modules.payments.models import Payment


class FakeHttp:
    """Answers each call with `handler(method, url, body)` and records what was sent."""

    def __init__(self, handler: Callable[[str, str, Any], HttpResponse]) -> None:
        self.handler = handler
        self.calls: list[dict[str, Any]] = []

    def __call__(
        self,
        method: str,
        url: str,
        *,
        headers: Mapping[str, str] | None = None,
        json_body: Mapping[str, Any] | None = None,
    ) -> HttpResponse:
        self.calls.append({"method": method, "url": url, "headers": headers, "body": json_body})
        return self.handler(method, url, json_body)


def answer(body: dict[str, Any], status: int = 200) -> FakeHttp:
    return FakeHttp(lambda method, url, sent: HttpResponse(status, body))


ID = "3f2a9c1e-0000-4000-8000-00000000abcd"
ESEWA_SIGNED = ["total_amount", "transaction_uuid", "product_code"]


def payment(
    amount: int = 150_000, raw: dict[str, Any] | None = None, txn: str | None = None
) -> Payment:
    return Payment(
        id=uuid.UUID(ID),
        amount_paisa=amount,
        raw_response=raw,
        gateway_txn_id=txn,
    )


# --- eSewa ------------------------------------------------------------------------------------


def test_signature_is_hmac_sha256_base64_over_the_signed_fields() -> None:
    # The docs' printed example (4Ov7pC...) does not match their own UAT key; signatures made
    # this way were accepted by the eSewa UAT form endpoint on 2026-12-08 (HTTP 302 to the
    # payment page), and a changed one was refused ("ES104 Invalid payload signature").
    fields = {"total_amount": "100", "transaction_uuid": "11-201-13", "product_code": "EPAYTEST"}

    signature = esewa_signature(
        fields, ["total_amount", "transaction_uuid", "product_code"], ESEWA_UAT_SECRET_KEY
    )

    assert signature == "5DZywcrTKD0gia/rsSMcrRHmJl+4Tbol6S+lWgdJ94E="


@pytest.mark.parametrize(
    ("paisa", "text"), [(10_000, "100"), (10_050, "100.50"), (5, "0.05"), (150_000, "1500")]
)
def test_rupee_text_for_esewa(paisa: int, text: str) -> None:
    assert rupees(paisa) == text


@pytest.mark.parametrize(
    ("value", "paisa"), [("1,000.0", 100_000), (100.0, 10_000), ("100", 10_000), ("n/a", None)]
)
def test_reading_amounts_back(value: object, paisa: int | None) -> None:
    assert paisa_from(value) == paisa


def test_esewa_form_is_signed_and_returns_to_the_payment_page() -> None:
    p = payment()
    gateway = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, answer({}))

    initiation = gateway.initiate(p, return_url="http://web/checkout/payment/x", description="d")

    fields = initiation.form_fields
    assert initiation.url == ESEWA_FORM_URL
    assert fields["total_amount"] == fields["amount"] == "1500"
    assert fields["tax_amount"] == fields["product_service_charge"] == "0"
    assert fields["product_delivery_charge"] == "0"
    assert fields["transaction_uuid"] == str(p.id)
    assert fields["success_url"] == "http://web/checkout/payment/x"
    assert fields["failure_url"] == "http://web/checkout/payment/x?result=failed"
    assert fields["signed_field_names"] == "total_amount,transaction_uuid,product_code"
    assert fields["signature"] == esewa_signature(
        fields, fields["signed_field_names"].split(","), ESEWA_UAT_SECRET_KEY
    )
    assert initiation.record == {"transaction_uuids": [str(p.id)]}


def test_esewa_starting_again_uses_a_new_transaction_uuid() -> None:
    # eSewa UAT answered a second form with the same uuid with "Duplicate transaction UUID."
    p = payment(raw={"initiation": {"transaction_uuids": [ID, f"{ID}-2"]}})
    gateway = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, answer({}))

    initiation = gateway.initiate(p, return_url="http://web/checkout/payment/x", description="d")

    assert initiation.form_fields["transaction_uuid"] == f"{ID}-3"
    assert initiation.record == {"transaction_uuids": [ID, f"{ID}-2", f"{ID}-3"]}
    assert initiation.form_fields["signature"] == esewa_signature(
        initiation.form_fields, ESEWA_SIGNED, ESEWA_UAT_SECRET_KEY
    )


def by_uuid(statuses: dict[str, str]) -> FakeHttp:
    """eSewa's status check answering per transaction uuid (NOT_FOUND for any other)."""

    def handler(method: str, url: str, sent: Any) -> HttpResponse:
        uuid_ = parse_qs(urlsplit(url).query)["transaction_uuid"][0]
        status = statuses.get(uuid_, "NOT_FOUND")
        return HttpResponse(200, {"status": status, "total_amount": 1500.0, "ref_id": "R-" + uuid_})

    return FakeHttp(handler)


def test_esewa_finds_a_payment_made_in_an_older_tab() -> None:
    p = payment(raw={"initiation": {"transaction_uuids": [ID, f"{ID}-2"]}})
    http = by_uuid({ID: "COMPLETE"})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(p, {})

    assert (result.status, result.txn_id) == ("completed", f"R-{ID}")
    assert result.raw["transaction_uuid"] == ID
    checked = [parse_qs(urlsplit(c["url"]).query)["transaction_uuid"][0] for c in http.calls]
    assert checked == [f"{ID}-2", ID]  # newest first


def test_esewa_waits_while_any_attempt_is_pending() -> None:
    p = payment(raw={"initiation": {"transaction_uuids": [ID, f"{ID}-2"]}})
    http = by_uuid({ID: "PENDING", f"{ID}-2": "CANCELED"})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(p, {})

    assert (result.status, result.raw["transaction_uuid"]) == ("pending", ID)


@pytest.mark.parametrize(
    ("statuses", "expected"),
    [
        # Cancelled the newest page; the older one only reports PENDING because it was opened.
        ({ID: "PENDING", f"{ID}-2": "NOT_FOUND"}, "failed"),
        # Cancelled an older page while the newest is still open: wait for the newest.
        ({ID: "NOT_FOUND", f"{ID}-2": "PENDING"}, "pending"),
        # Paid on the older page and then cancelled the newer one: the payment counts.
        ({ID: "COMPLETE", f"{ID}-2": "NOT_FOUND"}, "completed"),
    ],
)
def test_esewa_failure_return_and_several_pages(statuses: dict[str, str], expected: str) -> None:
    p = payment(raw={"initiation": {"transaction_uuids": [ID, f"{ID}-2"]}})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, by_uuid(statuses)).verify(
        p, {"result": "failed"}
    )

    assert result.status == expected


def test_esewa_reports_the_newest_attempt_when_all_failed() -> None:
    p = payment(raw={"initiation": {"transaction_uuids": [ID, f"{ID}-2"]}})
    http = by_uuid({ID: "FULL_REFUND", f"{ID}-2": "CANCELED"})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(p, {})

    assert (result.status, result.failure_reason) == ("failed", "cancelled_at_gateway")


def test_esewa_checks_only_the_latest_attempts() -> None:
    attempts = [ID] + [f"{ID}-{n}" for n in range(2, 9)]
    http = by_uuid({})

    EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(
        payment(raw={"initiation": {"transaction_uuids": attempts}}), {}
    )

    assert len(http.calls) == ESEWA_ATTEMPTS_CHECKED == 5


def test_esewa_cross_checks_return_data_from_an_older_attempt() -> None:
    p = payment(raw={"initiation": {"transaction_uuids": [ID, f"{ID}-2"]}})
    http = by_uuid({ID: "COMPLETE"})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(
        p, {"data": _esewa_data(p, uuid_=ID)}
    )

    assert result.status == "completed" and result.raw["data_signature_ok"] == "true"


def test_esewa_completed_comes_from_the_status_check() -> None:
    p = payment()
    http = answer(
        {
            "product_code": "EPAYTEST",
            "total_amount": 1500.0,
            "status": "COMPLETE",
            "ref_id": "0007G36",
        }
    )

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(p, {})

    assert (result.status, result.txn_id, result.amount_paisa) == ("completed", "0007G36", 150_000)
    url = http.calls[0]["url"]
    assert url.startswith(ESEWA_STATUS_URL)
    assert f"transaction_uuid={p.id}" in url and "total_amount=1500" in url
    assert "product_code=EPAYTEST" in url


@pytest.mark.parametrize(
    ("status", "params", "expected", "reason"),
    [
        ("PENDING", {}, "pending", None),
        ("AMBIGUOUS", {}, "pending", None),
        ("NOT_FOUND", {}, "pending", None),
        ("NOT_FOUND", {"result": "failed"}, "failed", "cancelled_by_buyer"),
        ("CANCELED", {}, "failed", "cancelled_at_gateway"),
        ("FULL_REFUND", {}, "failed", "refunded_at_gateway"),
        ("SOMETHING_NEW", {}, "pending", None),
    ],
)
def test_esewa_statuses(
    status: str, params: dict[str, str], expected: str, reason: str | None
) -> None:
    http = answer({"status": status, "total_amount": 1500.0, "ref_id": None})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(payment(), params)

    assert (result.status, result.failure_reason) == (expected, reason)


def test_esewa_error_answer_counts_as_unreachable() -> None:
    http = answer({"code": 0, "error_message": "Service is currently unavailable"})

    with pytest.raises(GatewayUnavailable):
        EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(payment(), {})


def _esewa_data(p: Payment, *, tamper: bool = False, uuid_: str | None = None) -> str:
    fields = {
        "transaction_code": "0LD5CEH",
        "status": "COMPLETE",
        "total_amount": "1,500.0",
        "transaction_uuid": uuid_ or str(p.id),
        "product_code": "EPAYTEST",
        "signed_field_names": (
            "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names"
        ),
    }
    fields["signature"] = esewa_signature(
        fields, fields["signed_field_names"].split(","), ESEWA_UAT_SECRET_KEY
    )
    if tamper:
        fields["total_amount"] = "1.0"
    return base64.b64encode(json.dumps(fields).encode()).decode()


@pytest.mark.parametrize(("tamper", "ok"), [(False, "true"), (True, "false")])
def test_esewa_return_data_signature_is_checked(tamper: bool, ok: str) -> None:
    p = payment()
    http = answer({"status": "COMPLETE", "total_amount": 1500.0, "ref_id": "0007G36"})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(
        p, {"data": _esewa_data(p, tamper=tamper)}
    )

    assert result.raw["data_signature_ok"] == ok
    assert len(http.calls) == 1  # the status check runs whatever `data` says


def test_esewa_ignores_return_data_for_another_payment() -> None:
    p = payment()
    http = answer({"status": "PENDING", "total_amount": 1500.0, "ref_id": None})

    result = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, http).verify(
        p, {"data": _esewa_data(p, uuid_="someone-else")}
    )

    assert "data_signature_ok" not in result.raw and result.status == "pending"


def test_esewa_refunds_are_manual() -> None:
    outcome = EsewaSandbox("EPAYTEST", ESEWA_UAT_SECRET_KEY, answer({})).refund(payment(), 100)

    assert (outcome.status, outcome.failure_reason) == ("manual", "manual_refund_required")


# --- Khalti -----------------------------------------------------------------------------------


def test_khalti_initiate_sends_paisa_and_keeps_the_pidx() -> None:
    p = payment()
    http = answer(
        {
            "pidx": "bZQLD9wRVWo4CdESSfuSsB",
            "payment_url": "https://test-pay.khalti.com/?pidx=bZQLD9wRVWo4CdESSfuSsB",
            "expires_at": "2026-12-08T16:26:16.471649+05:45",
            "expires_in": 1800,
        }
    )
    gateway = KhaltiSandbox("test-key", "http://web", http)

    initiation = gateway.initiate(p, return_url="http://web/checkout/payment/x", description="CM")

    call = http.calls[0]
    assert call["url"] == "https://dev.khalti.com/api/v2/epayment/initiate/"
    assert call["headers"] == {"Authorization": "Key test-key"}
    assert call["body"] == {
        "return_url": "http://web/checkout/payment/x",
        "website_url": "http://web",
        "amount": 150_000,
        "purchase_order_id": str(p.id),
        "purchase_order_name": "CM",
    }
    assert initiation.url == "https://test-pay.khalti.com/?pidx=bZQLD9wRVWo4CdESSfuSsB"
    assert initiation.record and initiation.record["pidx"] == "bZQLD9wRVWo4CdESSfuSsB"


def test_khalti_refusing_to_start_counts_as_unreachable() -> None:
    http = answer({"amount": ["Amount should be greater than Rs. 10"]}, status=400)

    with pytest.raises(GatewayUnavailable):
        KhaltiSandbox("k", "http://web", http).initiate(payment(), return_url="u", description="d")


def test_khalti_verifies_the_stored_pidx_not_the_returned_one() -> None:
    p = payment(raw={"initiation": {"pidx": "STORED"}})
    http = answer(
        {"pidx": "STORED", "total_amount": 150_000, "status": "Completed", "transaction_id": "T1"}
    )

    result = KhaltiSandbox("k", "http://web", http).verify(p, {"pidx": "FORGED", "status": "x"})

    assert http.calls[0]["body"] == {"pidx": "STORED"}
    assert (result.status, result.txn_id, result.amount_paisa) == ("completed", "T1", 150_000)


@pytest.mark.parametrize(
    ("status", "http_status", "expected", "reason"),
    [
        ("Pending", 200, "pending", None),
        ("Initiated", 200, "pending", None),
        ("User canceled", 400, "failed", "cancelled_by_buyer"),
        ("Expired", 400, "failed", "expired"),
        ("Refunded", 200, "failed", "refunded_at_gateway"),
    ],
)
def test_khalti_statuses(status: str, http_status: int, expected: str, reason: str | None) -> None:
    p = payment(raw={"initiation": {"pidx": "P"}})
    http = answer({"pidx": "P", "status": status, "transaction_id": None}, status=http_status)

    result = KhaltiSandbox("k", "http://web", http).verify(p, {})

    assert (result.status, result.failure_reason) == (expected, reason)


def test_khalti_wrong_key_counts_as_unreachable() -> None:
    p = payment(raw={"initiation": {"pidx": "P"}})
    http = answer({"detail": "Invalid token.", "status_code": 401}, status=401)

    with pytest.raises(GatewayUnavailable):
        KhaltiSandbox("k", "http://web", http).verify(p, {})


def test_khalti_payment_without_a_pidx_fails() -> None:
    result = KhaltiSandbox("k", "http://web", answer({})).verify(payment(), {})

    assert (result.status, result.failure_reason) == ("failed", "no_gateway_reference")


@pytest.mark.parametrize(("amount", "body"), [(150_000, {}), (50_000, {"amount": 50_000})])
def test_khalti_refund_full_or_partial(amount: int, body: dict[str, int]) -> None:
    http = answer({"detail": "Transaction refund successful."})

    outcome = KhaltiSandbox("k", "http://web", http).refund(payment(txn="T1"), amount)

    assert outcome.status == "completed"
    assert http.calls[0]["url"] == "https://dev.khalti.com/api/merchant-transaction/T1/refund/"
    assert http.calls[0]["body"] == body


def test_khalti_refund_rejected() -> None:
    http = answer({"detail": "Refund not allowed"}, status=400)

    outcome = KhaltiSandbox("k", "http://web", http).refund(payment(txn="T1"), 150_000)

    assert (outcome.status, outcome.failure_reason) == ("failed", "refund_rejected_by_gateway")


# --- Plumbing ---------------------------------------------------------------------------------


def test_http_client_refuses_plain_http() -> None:
    with pytest.raises(GatewayUnavailable):
        urllib_client(1.0)("GET", "http://rc.esewa.com.np/api/epay/transaction/status/")


@pytest.mark.parametrize(
    ("key", "configured"), [("", False), ("test_secret_key_replace_me", False), ("abc123", True)]
)
def test_khalti_needs_a_real_test_key(key: str, configured: bool) -> None:
    assert Settings(khalti_secret_key=key).khalti_key_configured is configured


class FakeResponse:
    def __init__(self, status: int, raw: bytes) -> None:
        self.status, self._raw = status, raw

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> "FakeResponse":
        return self

    def __exit__(self, *args: object) -> None:
        return None


def _urlopen_returning(result: object) -> Callable[..., FakeResponse]:
    def fake(req: Any, timeout: float) -> FakeResponse:
        if isinstance(result, BaseException):
            raise result
        assert isinstance(result, FakeResponse)
        return result

    return fake


def test_http_client_reads_json_and_sends_json(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: dict[str, Any] = {}

    def fake(req: Any, timeout: float) -> FakeResponse:
        sent.update(data=req.data, headers=dict(req.headers), method=req.get_method(), t=timeout)
        return FakeResponse(200, b'{"pidx": "P"}')

    monkeypatch.setattr("app.modules.payments.http.request.urlopen", fake)

    response = urllib_client(3.0)("POST", "https://dev.khalti.com/x", json_body={"a": 1})

    assert response == HttpResponse(200, {"pidx": "P"})
    assert sent["data"] == b'{"a": 1}' and sent["method"] == "POST" and sent["t"] == 3.0
    assert sent["headers"]["Content-type"] == "application/json"


def test_http_client_returns_4xx_answers(monkeypatch: pytest.MonkeyPatch) -> None:
    import io
    from urllib.error import HTTPError

    err = HTTPError("https://x", 400, "Bad", {}, io.BytesIO(b'{"status": "Expired"}'))  # type: ignore[arg-type]
    monkeypatch.setattr("app.modules.payments.http.request.urlopen", _urlopen_returning(err))

    assert urllib_client(1.0)("GET", "https://x").body == {"status": "Expired"}


@pytest.mark.parametrize(
    "result",
    [
        FakeResponse(502, b"{}"),
        FakeResponse(200, b"<html>"),
        FakeResponse(200, b"[1, 2]"),
        TimeoutError("slow"),
    ],
)
def test_http_client_failures_mean_unavailable(
    monkeypatch: pytest.MonkeyPatch, result: object
) -> None:
    monkeypatch.setattr("app.modules.payments.http.request.urlopen", _urlopen_returning(result))

    with pytest.raises(GatewayUnavailable):
        urllib_client(1.0)("GET", "https://x")
