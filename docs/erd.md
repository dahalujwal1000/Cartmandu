# Entity relationship design

Status: **Draft for Phase 1 review.** Tables are created by Alembic migrations as each module lands
(Phase 2: identity, catalogue, cart, addresses; Phase 3: orders, payments, ledger, delivery, reviews,
disputes, audit). Conventions from ADR 0001: UUID `id`, `created_at`/`updated_at` (UTC) on every
table, money as `bigint` paisa, plural `snake_case` names.

## Diagram

```mermaid
erDiagram
    users ||--o| seller_profiles : "may be"
    users ||--o{ addresses : saves
    users ||--o{ carts : owns
    users ||--o{ reviews : writes

    seller_profiles ||--o{ offers : lists
    categories ||--o{ categories : parent
    categories ||--o{ products : contains
    products ||--o{ product_variants : has
    product_variants ||--o{ offers : "sold as"
    offers ||--o{ price_history : records

    carts ||--o{ cart_items : contains
    offers ||--o{ cart_items : "added as"

    checkouts ||--|{ orders : "splits into (one per seller)"
    users ||--o{ checkouts : places
    addresses ||--o{ checkouts : "ships to (snapshot)"
    coupons ||--o{ checkouts : "applied to"
    orders ||--|{ order_items : contains
    offers ||--o{ order_items : "bought as"
    orders ||--o{ order_events : "audit trail"
    checkouts ||--o{ payments : "paid by"
    orders ||--o{ payments : "deposit or refund"
    orders ||--o{ ledger_entries : "money movements"
    orders ||--o{ delivery_tasks : "delivered by"
    users ||--o{ delivery_tasks : "rider"
    delivery_tasks ||--o{ delivery_otps : issues
    orders ||--o{ disputes : "may have"
    order_items ||--o| reviews : "verified purchase"
    reviews ||--o{ review_votes : "helpful votes"
    orders ||--o| cod_risk_scores : "scored"
    users ||--o{ audit_logs : "actor"
    users |o--o{ complaints : writes
```

## Tables

### Identity

| Table | Key columns | Indexes / constraints |
| --- | --- | --- |
| `users` | email (citext, unique, nullable for guest), phone (nullable), password_hash (Argon2), role (`buyer`/`seller`/`rider`/`admin`), is_guest, deleted_at | unique(email) where not null |
| `seller_profiles` | user_id (FK, unique), business_name, pan_vat_number (synthetic), ships_from_district (delivery estimate, ADR 0005), verification_status (`pending`/`verified`/`rejected`), verified_by, verified_at | index(verification_status) |
| `addresses` | user_id FK (nullable for guest checkout snapshot), recipient_name, phone (10-digit mobile), province, district, municipality, ward (int), tole, landmark, lat, lng, quality_flags (jsonb), is_default | index(user_id); check ward 1 to 35; check lat and lng both set or both null |

### Catalogue and search

| Table | Key columns | Indexes / constraints |
| --- | --- | --- |
| `categories` | parent_id FK self, slug (unique), name_en, name_ne, sort_order | unique(slug), index(parent_id) |
| `products` | external_ref (catalogue id, unique), category_id FK, slug (unique), brand, name_en, name_ne, name_romanized, spelled_name and spelled_kind (generated: the texts the search compares with, in one Nepali spelling), fit_counts (jsonb, answers of published reviews), description, mrp_paisa, attributes (jsonb), images (jsonb, hotlinked URLs + credit), deleted_at | index(category_id); GIN `pg_trgm` on name_en, name_ne, name_romanized (search migration, ADR 0004) |
| `product_variants` | product_id FK, sku (unique), attributes (jsonb: size, colour), position (order of the sizes) | unique(sku). One variant per size (ADR 0040) |
| `offers` | variant_id FK, seller_id FK, price_paisa, delivery_fee_paisa, stock, cod_available, delivery_days_min, delivery_days_max, is_active | unique(variant_id, seller_id), index(seller_id); check price_paisa > 0, delivery_fee_paisa >= 0, stock >= 0, delivery day range |
| `price_history` | offer_id FK, price_paisa, recorded_at | index(offer_id, recorded_at) for 30-day window |
| `search_synonyms` | term, canonical (transliteration table, e.g. `juta` -> `जुत्ता`) | unique(term) |

### Cart and checkout

| Table | Key columns | Indexes / constraints |
| --- | --- | --- |
| `carts` | user_id FK (nullable), session_token_hash (SHA-256 of the guest cookie token) | unique(user_id), unique(session_token_hash); check exactly one owner |
| `cart_items` | cart_id FK, offer_id FK, quantity (no stored price: always priced live) | unique(cart_id, offer_id), index(offer_id); check quantity > 0 |
| `coupons` | code (unique), kind (`percent`/`fixed`), value, max_discount_paisa, min_order_paisa, valid_from, valid_to, max_uses, once_per_shopper, first_order_only, active, created_by FK (uses are counted from checkouts, ADR 0015) | unique(code); checks on value, cap and window |
| `checkouts` | number (identity from 1001), buyer_id FK, guest_token_hash (SHA-256 of the guest cart cookie), address_snapshot (jsonb), coupon_id FK, coupon_code (ADR 0015), payment_method, subtotal_paisa, delivery_fee_paisa, discount_paisa, total_paisa, idempotency_key | unique(number), unique(idempotency_key), index(buyer_id), index(guest_token_hash); check total adds up |

### Orders, money and delivery

| Table | Key columns | Indexes / constraints |
| --- | --- | --- |
| `orders` | checkout_id FK, seq, buyer_id FK, seller_id FK, status (state enum), payment_method, subtotal_paisa, delivery_fee_paisa, discount_paisa, total_paisa, deposit_paisa, risk_level, risk_fallback, risk_score, risk_reasons (JSONB codes), risk_model, ships_from_district, earliest_date, latest_date, ship_by (last day to send, ADR 0041; null for older orders), completed_at | unique(checkout_id, seq), index(buyer_id), index(seller_id, status), index(status); checks: total adds up, 0 ≤ deposit ≤ total, 0 ≤ risk_score ≤ 1 |
| `order_items` | order_id FK, offer_id FK, quantity, unit_price_paisa, product_slug, name_en, name_ne, variant_attributes, image (all snapshots) | index(order_id), index(offer_id), index(product_slug); checks quantity > 0, price > 0 |
| `order_issues` | order_id FK, kind (`return`/`problem`), reason, details, photos (jsonb, ids of private uploads), accepted_at, accept_note, answer, answer_photos (jsonb), answered_at: what each side said about a return or report; the state stays in `orders` (ADR 0022, 0042) | unique(order_id, kind) |
| `order_events` | order_id FK, transition (`T4`; null on creation), actor_id FK, actor_role, from_status, to_status, reason, request_id, idempotency_key | unique(order_id, idempotency_key), index(order_id, created_at). UPDATE/DELETE blocked by trigger |
| `payments` | checkout_id FK, order_id FK (null for a prepaid payment or COD deposit covering the whole checkout; ADR 0006, 0007), gateway (`esewa`/`khalti`), mode (`mock`/`sandbox`), purpose (`prepaid`/`deposit`/`refund`), status (`initiated`/`completed`/`failed`), gateway_txn_id, amount_paisa, failure_reason, raw_response (jsonb, no secrets) | unique(gateway, gateway_txn_id) where txn id is set; index(checkout_id) |
| `ledger_entries` | see ADR 0002 | unique(idempotency_key, account, direction); index(order_id); UPDATE/DELETE blocked by trigger |
| `ledger_checks` | checked_at, orders, postings, debits_paisa, credits_paisa, balances (jsonb, per account), problem_orders, problems (jsonb, the first 50) | index(checked_at); what the daily check of the ledger found (ADR 0006) |
| `delivery_tasks` | order_id FK, rider_id FK, attempt_no, status (`assigned`/`arrived`/`delivered`/`failed`/`disputed`), failure_reason (`not_home`/`refused`/`wrong_address`/`unreachable`/`other`/`problem_found`), failure_note, problem (`wrong_item`/`damaged`/`missing_items`/`not_as_described`), problem_note, problem_at, cod_collected_paisa, arrived_at, finished_at | unique(order_id, attempt_no), index(order_id), index(rider_id, status); check cod_collected ≥ 0 |
| `delivery_otps` | delivery_task_id FK, code_hash (HMAC-SHA256), expires_at, attempts (wrong codes, across re-issues), reissue_count, status (`issued`/`verified`/`expired`/`locked`) | unique(delivery_task_id) (one code row per attempt, replaced on re-issue; ADR 0008) |

### Trust, admin and ML outputs

| Table | Key columns | Indexes / constraints |
| --- | --- | --- |
| `reviews` | order_item_id FK (unique: verified purchase), author_id FK, product_id FK, rating (1-5), body, photos (jsonb), size and fit (`small`/`right`/`large`, only for products with sizes), fraud_score, fraud_flags, status (`published`/`flagged`/`hidden`) | unique(order_item_id); index(product_id, status) |
| `review_votes` | review_id FK, user_id FK, helpful (bool) | unique(review_id, user_id) |
| `disputes` | order_id FK, opened_by FK, kind (`return`/`dispute`/`otp_lockout`), reason, status, resolution, resolved_by FK | index(status) |
| `cod_risk_scores` | order_id FK (unique), level, score, reasons (jsonb), model_version, fallback_used | |
| `audit_logs` | actor_id FK, actor_role, action, entity_type, entity_id, details (jsonb, no personal data), request_id | index(entity_type, entity_id), index(created_at) |
| `complaints` | number unique, user_id FK nullable (null without an account), contact, topic, order_number (as typed), message, answer_by, answer, answered_at, answered_by FK | index(answered_at, answer_by), index(user_id) |
| `notifications` | user_id FK, kind (message key), order_id FK, payload (order number only), channel (`email_stub`/`sms_stub`), read_at, created_at (ADR 0016) | index(user_id, created_at), index(order_id) |

## Notes

- Order lines snapshot price and name so later catalogue edits never change past orders.
- `products` and `users` use soft delete (`deleted_at`) because orders reference them. The ledger and
  audit tables are never deleted.
- Guest checkout creates a `users` row with `is_guest = true` so orders always have a buyer id.

## Phase 1 design review (AGENTS.md 12.4), 2026-12-06

| Check | Result |
| --- | --- |
| Every table has a primary key | Pass. UUID `id` on every table (ADR 0001) |
| Every relation has a foreign key | Pass. All lines in the diagram map to an FK column in the tables above |
| Indexes exist for known queries | Pass with three additions to make when the tables are created: `index(seller_id)` on `offers` (**added** in the catalogue migration) (seller panel lists own offers; the unique key starts with `variant_id`), `index(offer_id)` on `order_items` (sales per offer), `index(author_id)` on `reviews` (reviewer-behaviour features for the fraud model) |
| Each Core requirement maps to a module and a test | Pass. See `docs/requirements-traceability.md` |

Owner sign-off: 2026-12-07, the three index additions and the Phase 3 changes in ADR 0006 are approved. `offers.seller_id` and `order_items.offer_id` exist; `reviews.author_id` is added with the reviews table. Status: **Accepted**.
