# M1 Returns and Post-Delivery Problems Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a buyer return a delivered order or report a problem within the return window, let the seller (or an admin) decide the return, and send refunds, using the escrow transitions T19 to T23 that exist but have no caller.

**Architecture:** The orders module owns the buyer side and a new `order_issues` table (reason and details for each request). It also owns one `decide_return` function that both the seller and admin services call, so the outcome-to-transition mapping and the gateway refund live in one place. All state changes go through `escrow_service.transition`. The web adds a section to the order page, a seller Returns tab and an admin Returns tab.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16, React 18, TanStack Query, react-i18next, Vitest.

**Spec:** `docs/superpowers/plans/2026-12-09-real-world-features-roadmap.md`, section M1 and decision D5. Also `docs/state-machines.md` (T19 to T25) and `apps/api/app/modules/escrow/service.py` (`_check_guard`, `_postings`).

## Global Constraints

- Everything in the roadmap's Global Constraints section.
- Branch `feat/returns` from local `main`. Commit steps run only once the owner has approved committing this milestone.
- Return window: `settings.return_window_days` (7), counted from `order.completed_at`; escrow already enforces it (guard `transition_guard_failed`).
- One return and one problem report per order. No change-of-mind reason. Return shipping is arranged outside the app (D5).
- Refunds: prepaid totals and COD deposits go through `payments_service.refund_order`. The cash part of a COD order, `total_paisa - deposit_paisa`, is shown as returned in cash when the item is collected.
- `orders`, `escrow` and `payments` coverage stays at least 90%.
- Test database: `make test-db`, then `cd apps/api && export DATABASE_URL=postgresql+psycopg://app:app@localhost:5433/commerce_test && uv run alembic upgrade head`.

## Review Focus

1. **Guest orders.** A guest who checked out on this device can return the order; anyone else gets 404 and is never told the order exists. Test in Task 1.
2. **Double submit.** Repeating a request with the same `Idempotency-Key` returns the same order and writes no second issue, event or refund. Tests in Tasks 1 and 2.
3. **Window edges.** Allowed 1 minute before `completed_at + 7 days`, refused 1 minute after, and the buttons disappear at the same moment. Test in Task 1.
4. **Rejected, then reported.** After a rejected return the buyer cannot return again but can still report a problem within the same window, which is not restarted. Test in Task 2.
5. **The money adds up.** After a refund `escrow_service.invariant_violations` is empty. A coupon order does not pay the coupon share to the buyer (existing T21 postings). A COD order shows the right cash part and no gateway refund. Tests in Task 2.

---

### Task 1: Buyer returns an order or reports a problem (API)

**Files:**
- Create: `apps/api/app/modules/orders/models.py`
- Create: `apps/api/migrations/versions/20261209_f3a5c7e9b1d4_order_issues.py` (revises `e5a1c7d9f2b4`)
- Modify: `apps/api/migrations/env.py` (import `app.modules.orders.models`)
- Modify: `apps/api/app/modules/orders/schemas.py`, `service.py`, `router.py`
- Create: `docs/adr/0022-returns-and-problems.md`
- Test: `apps/api/tests/integration/test_returns.py`

**Interfaces:**
- Produces:
  - `orders.models`:
    - `IssueKind(StrEnum)`: `RETURN="return"`, `PROBLEM="problem"`.
    - `IssueReason(StrEnum)`: `DAMAGED="damaged"`, `WRONG_ITEM="wrong_item"`, `NOT_AS_DESCRIBED="not_as_described"`, `MISSING_ITEMS="missing_items"`, `OTHER="other"`.
    - `OrderIssue(UUIDPrimaryKeyMixin, Base)`, table `order_issues`, with columns `order_id` (FK `orders.id`, CASCADE, indexed), `kind`, `reason`, `details` (Text, default `""`) and `created_at`.
    - Unique constraint `uq_order_issues_order_id_kind`. Store the enums as `ReviewStatus` is stored in `reviews/models.py`.
  - `orders.schemas`:
    - `IssueRequest(reason: IssueReason, details: str = Field("", max_length=1000))`, with a validator: details must have at least 10 non-space characters when `reason is OTHER`.
    - `IssueResponse(kind, reason, details, created_at)`.
    - `ReturnOutcome = Literal["refund", "reject", "escalate"]`. It lives here so the sellers and admin schemas can import it (module boundary: schemas or service only).
    - `OrderDetail` gains `can_return: bool`, `can_report: bool`, `return_until: datetime | None`, `issues: list[IssueResponse]` and `cash_refund_paisa: int`.
  - `orders.service`:
    - `request_return(session, shopper, order_id, data: IssueRequest, *, idempotency_key: str, request_id: str | None = None) -> OrderDetail`
    - `report_problem(` same parameters `) -> OrderDetail`
    - `issues_for(session, order_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, list[OrderIssue]]`
    - `class IssueExistsError(ConflictError)` with `code = "issue_exists"`.
  - Routes, each with an `Idempotency-Key` header exactly as cancel has, and `LIMITED`:
    - `POST /api/v1/orders/{order_id}/return`
    - `POST /api/v1/orders/{order_id}/problem`

- [ ] **Step 1: Write the failing tests** in `tests/integration/test_returns.py`

  Fixture `delivered(client, db_session, offers) -> uuid.UUID`:
  - log in a `make_user` buyer;
  - `add(client, offers["O1"])` (one seller, so one order) and `place` a COD order, reusing `offers`, `add`, `place` and `headers` from `tests.integration.test_orders`;
  - move the order COD_PENDING → SHIPPED → DELIVERED_AWAITING_OTP → COMPLETED with `escrow_service.transition`, using the actors and facts `tests/integration/test_escrow.py::at_door` and `::completed` use;
  - return the order id.

  Helper `ask(client, order_id, kind, body, key=None)` posts to `/return` or `/problem` with `headers(client, key or uuid4())`.

```python
def test_buyer_returns_a_delivered_order(client, delivered):
    r = ask(client, delivered, "return", {"reason": "damaged", "details": "Cracked lid"})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "RETURN_REQUESTED"
    assert [(i["kind"], i["reason"], i["details"]) for i in body["issues"]] == [
        ("return", "damaged", "Cracked lid")
    ]
    assert body["can_return"] is False and body["can_report"] is False

def test_the_same_request_twice_writes_once(client, db_session, delivered):
    first = ask(client, delivered, "return", {"reason": "wrong_item"}, key="ret-key-1")
    again = ask(client, delivered, "return", {"reason": "wrong_item"}, key="ret-key-1")
    assert again.json() == first.json()
    assert db_session.scalar(select(func.count()).select_from(OrderIssue)) == 1

def test_return_window_edges(client, db_session, delivered):
    order = db_session.get(Order, delivered)
    order.completed_at = datetime.now(UTC) - timedelta(days=7, minutes=-1)
    db_session.commit()
    assert client.get(f"{API}/orders/{delivered}").json()["can_return"] is True
    order.completed_at = datetime.now(UTC) - timedelta(days=7, minutes=1)
    db_session.commit()
    assert client.get(f"{API}/orders/{delivered}").json()["can_return"] is False
    late = ask(client, delivered, "return", {"reason": "damaged"})
    assert (late.status_code, late.json()["code"]) == (409, "transition_guard_failed")

def test_someone_else_gets_404(app, client, db_session, delivered):
    with TestClient(app) as other:
        login(other, make_user(db_session))
        r = ask(other, delivered, "return", {"reason": "damaged"})
        assert (r.status_code, r.json()["code"]) == (404, "order_not_found")

def test_a_guest_can_return_from_the_device_they_ordered_on(...)  # place as guest, deliver, 200
def test_an_undelivered_order_cannot_be_returned(...)  # COD_PENDING -> 409 "illegal_transition"
def test_other_needs_details(...)  # {"reason": "other", "details": "  "} -> 422
def test_a_problem_report_becomes_an_admin_dispute(...)  # 200, status "DISPUTED"; as admin,
    # GET /admin/disputes lists it with origin == "after_completion"
```

- [ ] **Step 2: Run them and confirm they fail.** Run `uv run pytest tests/integration/test_returns.py -q`. Expected: 404 or 405 on the new routes, or an `ImportError` for `OrderIssue`.

- [ ] **Step 3: Write the model, the migration and `env.py`.** Follow `20261209_e5a1c7d9f2b4_auth_sessions.py` for the migration style (`op.f` names, a `downgrade`). Run `uv run alembic upgrade head` on the test database.

- [ ] **Step 4: Implement the service and routes.**
  - **Shared private `_open_issue(session, shopper, order_id, kind, target, data, idempotency_key, request_id)`:**
    1. Find the order with `_owned_order`.
    2. If an issue of this kind already exists: when the order's status is already `target`, return `detail(...)` (a replay); otherwise raise `IssueExistsError`.
    3. Call `escrow_service.transition(..., target, actor=Actor(ActorRole.BUYER, order.buyer_id), idempotency_key=f"buyer-{kind}:{idempotency_key}", reason=data.reason.value, commit=False)`.
    4. Add the `OrderIssue`, commit, and return `detail(...)`.
  - **Targets:** `request_return` uses `S.RETURN_REQUESTED`; `report_problem` uses `S.DISPUTED`.
  - **`detail()` fills the new fields:**
    - `return_until = completed_at + timedelta(days=settings.return_window_days)` while the status is COMPLETED, otherwise `None`;
    - `can_return` and `can_report` are true when the status is COMPLETED, now ≤ `return_until`, and no issue of that kind exists;
    - `cash_refund_paisa = total_paisa - deposit_paisa` when the status is REFUNDED, the payment method is COD and `completed_at` is set; otherwise 0.

- [ ] **Step 5: Run the tests and confirm they pass,** then run `uv run ruff check . && uv run ruff format --check . && uv run mypy`. Expected: all pass, no findings.

- [ ] **Step 6: Write ADR 0022 and refresh the OpenAPI types.**
  - ADR 0022 records D5, the one-of-each rule, the reasons list, refunds by payment method, and why the issue rows live in `orders`.
  - Run `./scripts/export_openapi.sh` from the repo root. Expected: "Regenerated apps/web/src/api/schema.d.ts".

- [ ] **Step 7: Commit**

```bash
git add apps/api docs/adr/0022-returns-and-problems.md docs/api/openapi.json apps/web/src/api/schema.d.ts
git commit -m "feat(orders): buyers return delivered orders or report a problem (T19, T20; ADR 0022)"
```

### Task 2: Seller decides returns (API)

**Files:**
- Modify:
  - `apps/api/app/modules/orders/service.py`
  - `apps/api/app/modules/escrow/service.py` and `repository.py`
  - `apps/api/app/modules/sellers/schemas.py`, `service.py` and `router.py`
- Test: `apps/api/tests/integration/test_returns.py`

**Interfaces:**
- Consumes: Task 1's `issues_for`, `IssueResponse` and `OrderIssue`.
- Produces:
  - `orders.service`:
    - `decide_return(session, order_id, outcome: ReturnOutcome, *, actor: escrow_service.Actor, reason: str | None, idempotency_key: str, request_id: str | None = None, commit: bool = True) -> Order`. It maps refund → `S.REFUNDED` with `Facts(item_received=True)`, reject → `S.COMPLETED` (T22), and escalate → `S.DISPUTED` (T23). With `commit=True` it also calls `send_refund`.
    - `send_refund(session, order: Order) -> None` calls `payments_service.refund_order` when `order.status is S.REFUNDED`; otherwise it does nothing, and it is safe to repeat.
  - `escrow_service`:
    - `RETURN_STATUSES = (S.RETURN_REQUESTED,)`.
    - `return_requests(session, *, seller_id: uuid.UUID | None = None, limit: int, offset: int) -> tuple[Sequence[Order], int]`.
    - `open_return_count(session) -> int`.
    - `repository.admin_queue` and `admin_queue_count` gain `seller_id: uuid.UUID | None = None`.
  - `sellers.schemas`:
    - `SellerReturn(SellerOrder)` with `issue: IssueResponse` and `requested_at: datetime`, where `requested_at` comes from `escrow_service.latest_events_into(..., S.RETURN_REQUESTED)`.
    - `SellerReturnList(items: list[SellerReturn])`.
    - `ReturnDecision(decision: ReturnOutcome, note: str | None = Field(None, max_length=300))`.
  - `sellers.service`:
    - `list_returns(session, seller_id) -> SellerReturnList`, oldest request first.
    - `decide_return(session, seller_id, order_id, body: ReturnDecision, *, idempotency_key, request_id=None) -> SellerOrder`. Another seller's order raises `OrderNotFoundError`.
  - Routes, on `LIMITED` (`limit_per_user(seller_limiter)`):
    - `GET /api/v1/seller/returns`
    - `POST /api/v1/seller/returns/{order_id}/decision`, with an `Idempotency-Key` header.

- [ ] **Step 1: Write the failing tests.** Add two fixtures:
  - `returned`: the order from `delivered`, after the buyer's return request;
  - `seller_client(app, db_session, delivered)`: a second `TestClient`, logged in with `login(c, seller_user, password="test-password-123")` as the order's seller (`db_session.get(User, order.seller_id)`; `import_catalogue` in `offers` sets that password).

  Helper `decide(c, order_id, body, key=None)` posts to `/seller/returns/{order_id}/decision`.

```python
def test_seller_lists_return_requests(seller_client, returned):
    items = seller_client.get(f"{API}/seller/returns").json()["items"]
    assert [i["id"] for i in items] == [str(returned)]
    assert items[0]["issue"]["reason"] == "damaged"

def test_refund_on_cod_returns_the_cash_part(seller_client, client, db_session, returned):
    r = decide(seller_client, returned, {"decision": "refund"})
    assert r.json()["status"] == "REFUNDED"
    order = client.get(f"{API}/orders/{returned}").json()
    assert order["cash_refund_paisa"] == order["total_paisa"] - order["deposit_paisa"]
    assert order["refund"] is None  # nothing was paid online
    assert escrow_service.invariant_violations(db_session, returned) == []

def test_refund_on_prepaid_goes_back_through_the_gateway_once(...)
    # mock gateway (test_orders.mock_payments), prepaid order delivered and returned;
    # the same decision twice with one key -> exactly one Payment with purpose REFUND,
    # amount == total_paisa

def test_reject_needs_a_note(...)
    # no note -> 400 "reason_required"; with a note -> status "COMPLETED";
    # the buyer then sees can_return False, can_report True, and the same return_until as before

def test_escalate_opens_a_dispute(...)
    # note given -> status "DISPUTED"; the admin sees origin "return_contested"

def test_another_seller_gets_404(...)

def test_coupon_share_is_not_refunded_to_the_buyer(...)
    # reuse the coupon setup from test_coupons.py; after refund, the buyer's ledger credit
    # == total_paisa
```

- [ ] **Step 2: Run them and confirm they fail.** Expected: 404 on `/seller/returns`.

- [ ] **Step 3: Implement** the escrow queries, `orders.decide_return` and `send_refund`, then the sellers schemas, service and routes. Follow the `ship` route's shape for `Idempotency-Key` and `request_id`. Use the idempotency key `seller-return:{order_id}:{key}`.

- [ ] **Step 4: Run all API tests with coverage and confirm they pass.** Run `uv run pytest -q --cov=app --cov-report=term | grep -E "passed|failed|escrow/service|orders/service|payments/service"`. Expected: all pass; the three files each at least 90%.

- [ ] **Step 5: Refresh the OpenAPI types and commit.**

```bash
./scripts/export_openapi.sh
git add apps/api docs/api/openapi.json apps/web/src/api/schema.d.ts
git commit -m "feat(sellers): decide returns: refund once the item is back, reject or escalate (T21-T23)"
```

### Task 3: Admin decides waiting returns (API)

**Files:**
- Modify: `apps/api/app/modules/admin/schemas.py`, `service.py`, `router.py`
- Test: `apps/api/tests/integration/test_returns.py`

**Interfaces:**
- Consumes: Task 2's `orders_service.decide_return(..., commit=False)`, `send_refund`, `escrow_service.return_requests` and `open_return_count`.
- Produces:
  - `AdminOverview.returns_waiting: int`.
  - `ReturnCase`: order id, number, seller business name, `requested_at`, `issue: IssueResponse`, `total_paisa`, `payment_method`.
  - `ReturnPage(items: list[ReturnCase], total: int)`, paged like `DisputePage`.
  - `ReturnResolution(outcome: Literal["refund", "reject"], reason: str | None)`, where reason is required for reject.
  - `admin.service.decide_return(session, admin_id, order_id, outcome, *, reason, idempotency_key, request_id=None) -> DecisionResult`. It writes audit actions `return_refunded` and `return_rejected`, follows `resolve_dispute`'s pattern (`_decided` replay, then transition with `commit=False`, `_record`, commit), and calls `send_refund` after the commit.
  - Routes:
    - `GET /api/v1/admin/returns?offset=`
    - `POST /api/v1/admin/returns/{order_id}/decide`

- [ ] **Step 1: Write the failing tests.**
  - `test_admin_sees_waiting_returns_and_the_count`: `returns_waiting == 1`; the list holds the order with its issue.
  - `test_admin_refund_is_audited_and_refunds_once`: two posts with one key give one audit row `return_refunded` and status REFUNDED.
  - `test_admin_reject_needs_a_reason`: 400 `reason_required`.
  - `test_buyers_and_sellers_get_403`.

- [ ] **Step 2: Run them and confirm they fail.**

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run all API tests and lint, and confirm they pass.** Run `uv run pytest -q && uv run ruff check . && uv run mypy`. Expected: all pass, no findings.

- [ ] **Step 5: Refresh the OpenAPI types and commit:** `feat(admin): decide returns the seller left waiting, with audit`.

### Task 4: Buyer's order page: return, report, refund note (web)

**Files:**
- Create: `apps/web/src/features/orders/AfterDelivery.tsx`
- Modify:
  - `apps/web/src/features/orders/OrderPage.tsx` (render `<AfterDelivery order={order} />` after the items, and the cash note in `ClosedNote`)
  - `apps/web/src/features/orders/api.ts`
  - `apps/web/src/i18n/en.json`, `ne.json`
- Test: `apps/web/src/tests/orders.test.tsx`

**Interfaces:**
- Consumes: Task 1's `OrderDetail` fields, through the regenerated `schema.d.ts`.
- Produces: `useRequestReturn(orderId)` and `useReportProblem(orderId)`, mutations shaped like `useCancelOrder`. Each sends a new `Idempotency-Key` per attempt and invalidates the order query on success.

English copy, under `orders.after.*` (Nepali in `ne.json`, translated, not left in English):
- `returnButton`: "Return this order"
- `reportButton`: "Report a problem"
- `until`: "You can return or report a problem until {{date}}."
- `reasonLabel`: "What went wrong?"
- Reasons:
  - `reason.damaged`: "It arrived damaged"
  - `reason.wrong_item`: "Wrong item"
  - `reason.not_as_described`: "Not as described"
  - `reason.missing_items`: "Items missing"
  - `reason.other`: "Something else"
- `detailsLabel`: "Tell the seller more"
- `detailsNeeded`: "Describe the problem in a few words."
- `sendReturn`: "Request return"
- `sendReport`: "Send to Cartmandu"
- `returnSent`: "Return requested. The seller will arrange collection and decide once the item is back."
- `reportSent`: "Sent to Cartmandu. We will look at it and reply here."
- `cashBack`: "{{amount}} is returned in cash when the item is collected."

- [ ] **Step 1: Write the failing tests** in `orders.test.tsx`:
  - `"lets the buyer return a delivered order within the window"`:
    - mock an order with `can_return: true` and `return_until`;
    - click "Return this order", choose "It arrived damaged", type details, click "Request return";
    - the POST body equals `{ reason: "damaged", details: "Cracked lid" }`, and the `Idempotency-Key` header matches the UUID pattern;
    - "Return requested." is visible.
  - `"hides return and report once the window has closed"`: both flags false; neither button nor the "until" sentence is present.
  - `"asks for details when the reason is something else"`: an empty details field shows "Describe the problem in a few words." and sends no request.
  - `"tells a cash-on-delivery buyer how the cash comes back"`: status REFUNDED with `cash_refund_paisa: 150000` shows "Rs 1,500 is returned in cash when the item is collected." Format with `formatNpr`.

- [ ] **Step 2: Run them and confirm they fail.** Run `cd apps/web && npx vitest run src/tests/orders.test.tsx`.

- [ ] **Step 3: Implement `AfterDelivery`.** The two buttons open one inline form at a time: reasons as a radio group, then a textarea. It is mobile-first, uses the existing button and field classes, and puts errors through `cartErrorKey`.

- [ ] **Step 4: Run the web checks and confirm they pass.** Run `npx vitest run && npx tsc --noEmit && ./node_modules/.bin/eslint . && npx prettier --check src`. Expected: all pass.

- [ ] **Step 5: Commit:** `feat(web): return or report a problem from the order page`.

### Task 5: Seller Returns tab (web)

**Files:**
- Create: `apps/web/src/features/seller/SellerReturnsPage.tsx`
- Modify:
  - `apps/web/src/features/seller/SellerLayout.tsx` (tab `{ to: "/seller/returns", label: "seller.tabs.returns" }` after Orders)
  - `apps/web/src/app/routes.tsx` (`{ path: "returns", element: <SellerReturnsPage /> }`)
  - `apps/web/src/features/seller/api.ts`
  - en/ne JSON
- Test: `apps/web/src/tests/seller.test.tsx`

**Interfaces:**
- Consumes: Task 2's routes.
- Produces: `useSellerReturns()` and `useDecideReturn(orderId)`.

Each request shows:
- order number and requested date;
- reason and details;
- items and total;
- three actions: "Item received, refund", "Reject" (note required) and "Send to Cartmandu" (note required).

Refund asks for confirmation first: "Refund {{amount}} to the buyer? Do this only when the item is back with you."

- [ ] **Step 1: Write the failing tests:**
  - `"lists return requests and refunds once the item is back"`: posts `{ decision: "refund" }` after the confirmation, and the row disappears.
  - `"asks for a note before rejecting"`: no POST until a note is typed.
  - `"shows an empty state when nothing is waiting"`.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run src/tests/seller.test.tsx`.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the full web checks and confirm they pass** (same commands as Task 4).

- [ ] **Step 5: Commit:** `feat(web): seller Returns tab`.

### Task 6: Admin Returns tab, docs and end-to-end check

**Files:**
- Create: `apps/web/src/features/admin/ReturnsPage.tsx`
- Modify:
  - `AdminLayout.tsx` (tab after Disputes), `AdminOverviewPage.tsx` (returns waiting card)
  - `routes.tsx`, `features/admin/api.ts`, en/ne JSON
  - `docs/phase-status.md`, `docs/requirements-traceability.md` (the refunds and disputes row)
- Test: `apps/web/src/tests/admin.test.tsx`

**Interfaces:**
- Consumes: Task 3's routes and `AdminOverview.returns_waiting`.
- Produces: `useAdminReturns()`, paged like `useDisputes`, and `useDecideReturnAsAdmin(orderId)`.

- [ ] **Step 1: Write the failing tests:**
  - `"decides a return the seller left waiting"`;
  - `"needs a reason to reject"`;
  - `"shows how many returns wait on the overview"`.

- [ ] **Step 2: Run them and confirm they fail.**

- [ ] **Step 3: Implement,** reusing `ReasonField` and `CaseFacts` the way `DisputesPage` does.

- [ ] **Step 4: Run every suite and check the app live.**
  - Run all of these and record the counts in `docs/phase-status.md`:
    - API: `uv run pytest -q --cov=app`
    - ML: `cd services/ml && uv run pytest -q`
    - web: `npx vitest run`
    - end-to-end: `make e2e`
  - Run `make migrate` on the dev stack.
  - In a separate browser context:
    1. Deliver a demo order with the demo rider.
    2. Return it as `buyer@example.com`.
    3. Refund it as the seller.
    4. Confirm the order page shows REFUNDED with the cash note.

- [ ] **Step 5: Update the traceability row and commit:** `feat(web): admin Returns tab; docs for returns (ADR 0022)`.
