# ADR 0033: Fonepay QR and ConnectIPS as mock gateways

Status: accepted (2026-12-11; Nepal roadmap N5, decisions D1 and D2)

## Context

In Nepal many shoppers pay by scanning a Fonepay QR code with a banking app, and some pay through ConnectIPS bank transfer. Cartmandu so far offered cash on delivery, eSewa and Khalti. The project's first rule is that no real money ever moves (AGENTS.md rule 1). Neither Fonepay nor ConnectIPS publishes a public sandbox that a student project can use without a merchant agreement. Decision D2 (test credentials) has no answer, so there is nothing to connect to.

## Decision

**Methods.** `PaymentMethod` gains `fonepay` and `connectips`, and the PostgreSQL enum `payment_method` gains both values (migration `f3b5d7e9a1c4`, which adds them in its own autocommit block). Both are prepaid methods and go through the same flow as eSewa and Khalti: the order waits in `PAYMENT_PENDING`, a confirmed payment captures into escrow (T2), and a failed or abandoned one cancels and restocks (T6, payment timeout). They can also take a cash-on-delivery deposit.

**Mock only.** The settings `FONEPAY_MODE` and `CONNECTIPS_MODE` accept only `off` (the default) or `mock`. There is no `sandbox` value until a provider gives test credentials. The production settings check refuses `mock` for these two, as it does for eSewa and Khalti. The development compose file turns both on (`mock`) for the demo; tests and the production-style stack keep them off unless set.

**The QR code.** For Fonepay, the mock payment page shows a QR code from `GET /api/v1/payments/{id}/qr`, an SVG drawn by the `segno` library. That is decision D1: segno is small, pure Python and well tested, while writing a QR encoder by hand would take a week and carry risk. The code holds only the URL of this app's own mock payment page, with no merchant data. Only the payment's own buyer, or the same guest device, gets the image (404 otherwise). It exists only while the payment is waiting, and it is sent with `Cache-Control: no-store` and `nosniff`. The "I've paid" button stands in for the bank's confirmation.

**ConnectIPS** uses the existing mock page without a QR code.

**Brands.** Checkout names the methods in text ("Fonepay QR", "connectIPS"). It shows no logos or brand images.

## Consequences

- One new runtime dependency: `segno` (no dependencies of its own).
- Real integration later means a `FonepaySandbox` or `ConnectIpsSandbox` adapter behind the same `PaymentGateway` protocol, plus a `sandbox` mode value. Nothing else changes.
- The payment-method lists in the API (`payments_service.ONLINE_METHODS`) and in the web app now hold four online methods.
