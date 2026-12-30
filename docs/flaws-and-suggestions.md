# Cartmandu — Comprehensive Flaws, Color Audit & Suggestions

**Project:** Cartmandu (`trusted-commerce-nepal`)
**Scope reviewed:** Full-stack FYP repository (`apps/api`, `apps/web`, `services/ml`, `docs`, `infra`, `tests/e2e`)
**Git state at review:** Branch `fix/design-critique` (`24e6bc9` + uncommitted design/festival updates)

> **Older review.** Written before the Android app and most of the fixes in [market-plan.md](market-plan.md). The branch
> names, counts and flaws are those of its time; the current state is in [phase-status.md](phase-status.md).

---

## 1. Executive Summary

- **As a Final Year Project:** Cartmandu is well above a typical CRUD project. It has clean modular boundaries (`router -> service -> repository -> models`), an append-only double-entry escrow ledger ([`escrow/service.py`](../apps/api/app/modules/escrow/service.py)), 172 API routes, 48 database tables, 4 ML features with baselines and fallbacks, bilingual EN/NE i18n, and Playwright E2E + axe accessibility gates.
- **As a live, real-world Daraz competitor:** Not production-ready. Payments, SMS/OTP, logistics, payouts, media hosting, and rate limiting are intentionally sandboxed, mocked, or single-node for FYP constraints ([`AGENTS.md`](../AGENTS.md)).
- **Visual & UX design:** Core typography and palette are strong (**8 / 10**), with a few specific WCAG contrast failures (`text-brass-400` stars on light backgrounds, `text-stone-400` unticked prices), homepage ad/section density, missing Nepali product names on cards, and minor semantic token drifts.

---

## 2. Already Fixed on `fix/design-critique` (Do Not Redo)

The uncommitted changes in the working tree already resolved several issues noted in earlier critiques:

- **Doubled festival sale banner removed:** [`HomePage.tsx`](../apps/web/src/features/storefront/HomePage.tsx#L53) now uses `<SaleBanner upcomingOnly />` so a running sale only lives in the hero.
- **Deal badges show rupee savings:** [`DealCard.tsx`](../apps/web/src/features/catalog/DealCard.tsx#L19-L26) displays rupee savings (`deals.save`) with `madder` styling in [`ProductCard.tsx`](../apps/web/src/features/catalog/ProductCard.tsx#L124-L126) instead of repeating `-10%`.
- **Checkout fee-change notice:** [`CheckoutPage.tsx`](../apps/web/src/features/checkout/CheckoutPage.tsx#L533-L543) uses a clean `bg-brass-50` ring notice without a side-tab border.
- **Rider expired OTP input:** [`RiderTaskPage.tsx`](../apps/web/src/features/rider/RiderTaskPage.tsx#L248) disables the code input once `expired` is true.
- **Hero escrow copy:** [`en.json`](../apps/web/src/i18n/en.json) clearly states `"Your money waits until it reaches you."` instead of generic `"Pay securely"`.

---

## 3. Page-by-Page UI/UX Flaws (FYP Scope)

### 3.1 Home Page (`/` — [`HomePage.tsx`](../apps/web/src/features/storefront/HomePage.tsx))
- **High section & ad density:** Renders `Hero`, `CategoryTiles`, `SaleBanner`, `Picked for you` (with sponsored slots), `RealDeals`, `RecentProducts`, `PromoStrip`, `AdLeaderboard`, `SplitBanners`, `SponsoredBrandRow`, and `NewArrivals`. On mobile, this creates a long scroll before organic discovery.
- **Festival motion stacking:** When a festival sale runs, `Hero` renders `<FestivalMotion theme={theme} ambient />` ([`HomePage.tsx`](../apps/web/src/features/storefront/HomePage.tsx#L141)) alongside the site-wide festival skin in `Layout`.
- **Nepali product names ignored:** `RecentProducts` ([`HomePage.tsx`](../apps/web/src/features/storefront/HomePage.tsx#L119)) hardcodes `product.name_en` instead of switching on `i18n.language`.

### 3.2 Product Cards & Catalogue (`/products`, `/c/:slug`, `/deals` — [`ProductCard.tsx`](../apps/web/src/features/catalog/ProductCard.tsx))
- **Nepali product names unused:** [`ProductCard.tsx`](../apps/web/src/features/catalog/ProductCard.tsx#L87) always renders `product.name_en` even when Nepali is selected (unlike `categoryName(...)`).
- **Card metadata density on 360px 2-col grids:** Category + title + rating + price + struck MRP + madder `% off` + seller count + COD + recommendation/sponsored line can wrap unevenly on small screens.

### 3.3 Product Detail (`/products/:slug` — [`ProductPage.tsx`](../apps/web/src/features/catalog/ProductPage.tsx))
- **Long vertical scroll:** Offers, 30-day price history chart, description, specs, Q&A, reviews, and recommendations stack linearly with no section jump links (`Offers · History · Reviews · Q&A`).
- **Tab title ignores Nepali:** [`ProductPage.tsx`](../apps/web/src/features/catalog/ProductPage.tsx#L51) sets `usePageTitle(query.data?.name_en)` unconditionally.

### 3.4 Cart (`/cart` — [`CartPage.tsx`](../apps/web/src/features/cart/CartPage.tsx))
- **Bare empty state:** Lines 49–55 show only the heading, `"Your cart is empty."`, and a single Browse button—no recently viewed items or quick shortcuts.
- **No undo on item removal:** Removing a cart line immediately deletes it without an undo toast.

### 3.5 Orders & Statuses (`/orders`, `/orders/:id` — [`OrderStatusBadge.tsx`](../apps/web/src/features/orders/OrderStatusBadge.tsx))
- **Status color rule conflict:** `DELIVERED_AWAITING_OTP` uses `bg-brass-100 text-brass-900` ([`OrderStatusBadge.tsx`](../apps/web/src/features/orders/OrderStatusBadge.tsx#L13)), contradicting [`DESIGN.md`](../DESIGN.md#L214) (*"Gold never marks a status; it stays with money"*).
- **Uppercase kicker inconsistency:** E.g. [`BuyerAccount.tsx`](../apps/web/src/features/account/BuyerAccount.tsx#L102) uses `uppercase` tracking labels, while `DESIGN.md` discourages kickers/labels above headings.

### 3.6 Admin Panel (`/admin` — [`AdminLayout.tsx`](../apps/web/src/features/admin/AdminLayout.tsx), [`AdminOverviewPage.tsx`](../apps/web/src/features/admin/AdminOverviewPage.tsx))
- **Dense navigation:** 17 sidebar links across 6 groups are expanded by default.
- **Missing pending badges on Chat Reports & Ads:** [`AdminLayout.tsx`](../apps/web/src/features/admin/AdminLayout.tsx#L47-L55) displays counts for Sellers, Flagged, Returns, Disputes, and Reviews, but omits counts for `Chat reports` and `Ads`. [`AdminOverviewPage.tsx`](../apps/web/src/features/admin/AdminOverviewPage.tsx#L72-L86) only shows them as plain links at the bottom of the queue box.

### 3.7 Rider Page (`/rider/tasks/:taskId` — [`RiderTaskPage.tsx`](../apps/web/src/features/rider/RiderTaskPage.tsx))
- **"Could not deliver" placement:** Keep a clear visual divider and spacing above the failure flow so one-handed outdoor taps on "Confirm delivery" don't risk mis-taps.

### 3.8 Seeded Data & Copy
- **Typos in demo data:** Check seeded sale names (the Dec 18 critique flagged `"CHRISMAS"` in the running demo sale).

---

## 4. Color System & WCAG Contrast Audit

### 4.1 Current Palette Contrast Ratios (Computed)

| Pairing | Ratio | WCAG 2.1 |
| --- | ---: | --- |
| White on Navy Shell (`#1f1f4e`) | **15.39:1** | AAA |
| Ink (`#1c1c28`) on Cream (`#f6f3ec`) | **15.21:1** | AAA |
| Navy Mist (`#c9cae8`) on Navy Shell | **9.60:1** | AAA |
| White on Navy Action (`#2e3192`) | **10.66:1** | AAA |
| Navy Action on Cream | **9.62:1** | AAA |
| Gold Ink (`#6b4100`) on Gold Wash (`#fff3d6`) | **8.00:1** | AAA |
| Gold (`#e8a947`) ↔ Navy Shell | **7.47:1** | AAA |
| Ink Soft (`#55556a`) on Cream | **6.55:1** | AA |
| Madder (`#b42318`) on Madder Wash / Cream | **5.75:1 / 5.93:1** | AA |
| Juniper (`#1f7a4d`) on Juniper Wash / Cream | **4.70:1 / 4.80:1** | AA |
| **Gold (`#e8a947`) on Cream / White (stars)** | **1.86:1 / 2.06:1** | **FAIL (< 3:1 UI)** |
| **`stone-400` (`#a9a597`) on Cream** | **2.23:1** | **FAIL (< 4.5:1 text)** |
| **`stone-200` / `cream-rule` on Cream (borders)** | **1.22:1** | **Very faint** |
| All 10 festival grounds (white / gold / lede) | **8.40–19.38 / 4.08–9.41 / 6.04–13.92:1** | Pass |

### 4.2 Specific Color Flaws Found in Code
1. **Low-contrast star icons (`1.86:1` / `2.06:1`):** [`ProductCard.tsx`](../apps/web/src/features/catalog/ProductCard.tsx#L98) and [`ReviewsSection.tsx`](../apps/web/src/features/reviews/ReviewsSection.tsx#L247) use `text-brass-400` (`#e8a947`) on light backgrounds. Switching to `brass-600` (`#b77d22`, `3.17:1`/`3.52:1`) or `brass-700` (`#946112`, `4.76:1`/`5.28:1`) fixes this.
2. **Low-contrast `text-stone-400` (`2.23:1`):** Used on unticked cart item prices in [`CartPage.tsx`](../apps/web/src/features/cart/CartPage.tsx#L310) and icons in [`ProductImage.tsx`](../apps/web/src/features/catalog/ProductImage.tsx#L104) / [`ProductPage.tsx`](../apps/web/src/features/catalog/ProductPage.tsx#L122).
3. **Festival hue clash:** Although each festival ground passes WCAG contrast on its own, stacking the fixed `#1f1f4e` navy header + 5px striped garland + Christmas pine (`#14532d`) / Dashain crimson (`#811e33`) / Chhath orange (`#83360f`) hero + gold CTA puts 3–4 saturated hues above the fold.
4. **Faint interactive borders (`1.22:1`):** `stone-200` (`#e2ddd0`) borders on cream/white are subtle for cards, but too faint for inputs, checkboxes, and secondary buttons outdoors on phones.
5. **Token & red drift:** `DESIGN.md` defines `cream-rule: #e4ddcc` and `juniper-wash: #e6f3ec` while [`index.css`](../apps/web/src/styles/index.css#L17-L62) uses `stone-200: #e2ddd0` and `juniper-50: #e7f4ec`. Destructive actions mix `red-700`/`red-800` (e.g. [`CategoriesPage.tsx`](../apps/web/src/features/admin/CategoriesPage.tsx#L258)) with `madder` (`#b42318`).

---

## 5. Proposed New Color System ("Spruce Ink + Warm Paper + Burnished Saffron")

Designed to replace navy+cream if you want a calmer, fresher look that harmonizes better with festival themes and fixes every contrast failure:

| Token | Hex | Purpose | Verified Contrast |
| --- | --- | --- | --- |
| **Spruce Ink** | `#0F3D3E` | Sticky header, hero, at-door card | White `11.95:1` (AAA) |
| **Spruce Deep** | `#09292A` | Dark hover/pressed | — |
| **Spruce Mist** | `#C6DFDE` | Secondary text on Spruce Ink | `8.54:1` (AAA) |
| **Royal Teal** | `#115E59` | Primary buttons, links, active states | White `7.58:1` · Paper `7.15:1` (AAA) |
| **Mist Teal** | `#E6F2F1` | Soft active tints, avatars | — |
| **Warm Paper** | `#FAF8F4` | Page background | Charcoal `16.41:1` (AAA) |
| **Pure White** | `#FFFFFF` | Cards, inputs, drawers | — |
| **Soft Stone** | `#F2EFE9` | Image wells, footer, skeletons | — |
| **Divider / Control Border** | `#E4DFD5` / `#8E877A` | Hairlines / inputs & checkboxes | Control `3.56:1` (WCAG UI) |
| **Charcoal / Muted / Subtle** | `#181A1F` / `#4B525C` / `#626973` | Body / captions / placeholders | `16.41:1` / `7.44:1` / `5.54:1` |
| **Burnished Saffron** | `#F2B249` | Hero CTA & Money Thread on dark | On Spruce `6.40:1` · `#121F1F` text `9.05:1` |
| **Saffron Ink** | `#9A5E06` | Stars & money icons on light | Paper `4.98:1` · White `5.28:1` (AA) |
| **Saffron Wash / Wash Ink** | `#FFF4E0` / `#6B3F00` | Escrow held money, "Sponsored" badge | `8.25:1` (AAA) |
| **Himalayan Crimson / Wash** | `#B42318` / `#FEECEB` | Discounts (`>=5%`) & destructive actions | `5.76:1` (AA) |
| **Pine Green / Wash** | `#1B6E47` / `#E7F4ED` | Delivered, verified, best landed price | `5.51:1` / `5.88:1` (AA) |

---

## 6. Real-World E-Commerce Gaps (If Taken Beyond FYP)

### P0 — Production Launch Blockers
1. **Live payment webhooks & reconciliation:** eSewa/Khalti are sandbox-only; Fonepay QR & ConnectIPS are mock-only ([`gateways.py`](../apps/api/app/modules/payments/gateways.py)). Needs live merchant keys, async webhook verification, and settlement reconciliation.
2. **Seller bank payouts:** Payouts are read-only ledger views; `users/models.py` has no seller bank/wallet columns, hold windows, or TDS handling.
3. **Real SMS/OTP & transactional email:** OTPs/SMS only log to console ([`config.py`](../apps/api/app/core/config.py#L67)); email uses Mailpit. Needs Sparrow/Aakash SMS + SES/Postmark.
4. **Courier APIs & weight-based shipping:** Currently uses auto-assigned demo riders and flat zone surcharges ([`locations.py`](../apps/api/app/modules/checkout/locations.py)) with no parcel weight, dimensions, AWB labels, or reverse pickup.
5. **IRD-compliant tax invoicing & KYC:** Demo receipts calculate 13% VAT without sequential fiscal-year tax invoices or CBMS integration.
6. **Multi-worker & cloud infrastructure:** [`rate_limit.py`](../apps/api/app/core/rate_limit.py) is **in-memory per process** (splits across `--workers 2` in [`docker-compose.prod.yml`](../docker-compose.prod.yml)). Needs Redis, S3/R2 + CDN for media, off-site backups, and APM/error monitoring.
7. **Real ML data & retraining:** All 4 models are trained on synthetic data (plus UCI Online Retail II validation for forecasting).

### P1 — Core Marketplace Gaps vs. Daraz
- **Item-level partial cancellations, refunds, and exchanges:** Returns/refunds are whole-order only (`escrow/models.py` has no `order_item_id` refund tracking).
- **Seller-funded & scoped coupons:** Coupons in `checkout/models.py` are platform-funded only (no `seller_id`, `category_id`, `free_shipping`, or stacking).
- **Per-category commission tiers:** Currently uses one global `platform_commission_bps = 500` (5%).
- **Richer product metadata & Mall tier:** Missing weight/dimensions, warranty terms, per-product return policies, product videos, store followers, and official/brand-verified mall badges.
- **Dedicated search engine:** `pg_trgm` works at demo scale, but production scale needs OpenSearch/Typesense/Meilisearch.

### P2 — Growth & Retention (Daraz-Tier)
- Native iOS app + Web Push notifications. The Android app for buyers has been built since (ADR 0051). (Current [`sw.js`](../apps/web/public/sw.js) is app-shell caching only).
- WebSocket chat with image attachments and quick replies (currently 15s polling, text-only).
- Combo/bundle deals, Buy-X-Get-Y, free-shipping thresholds, loyalty coins, and bank EMI.

---

## 7. Prioritized Suggestions for Final FYP Submission

Focus on **high demo impact, low regression risk**:

1. **Fix remaining contrast & bilingual bugs (Quick Wins):**
   - Replace `text-brass-400` stars with `text-brass-600` (or `#9A5E06`) and `text-stone-400` unticked prices with `text-stone-500` + `line-through`.
   - Use a shared `productName(product, i18n.language)` helper (`name_ne || name_en`) in `ProductCard`, `RecentProducts`, and `ProductPage`.
   - Align `OrderStatusBadge` (`DELIVERED_AWAITING_OTP`) with `DESIGN.md` and fix any `"CHRISMAS"` seed typo.
2. **Add a read-only Double-Entry Escrow Ledger Inspector (High Viva Impact):**
   - Show the balanced `buyer -> escrow -> seller + platform` ledger entries and `Debits == Credits` check directly on the Admin Dispute/Order view so examiners can *see* the escrow architecture working live.
3. **Add Admin pending counts for Chat Reports & Ads:**
   - Surface unread/pending counts in `AdminLayout` and `AdminOverviewPage` alongside the other 5 queues.
4. **Add a dev-only OTP / SMS Viewer modal (or quick-demo guide):**
   - Eliminates alt-tabbing to `make otp` in a terminal during your live presentation.
5. **Polish Buyer UX:**
   - Add section jump tabs on `ProductPage` (`Offers · History · Reviews · Q&A`), an Undo toast on Cart item removal, and recently viewed shortcuts on the empty Cart state.
6. **Complete Phase 5/6 human checks:**
   - Run and record the 3–5 user walkthrough in [`docs/usability.md`](../docs/usability.md), rehearse the demo twice with seeded data, and tag `v1.0.0`.
