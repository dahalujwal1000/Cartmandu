# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: Nepali shoppers on phones.** They are mostly on mid-range Android phones and are often wary of paying online, so many choose cash on delivery. When needs conflict, this user wins (confirmed 2026-12-07).
- **Sellers:** small Nepali shops managing orders and handing parcels to riders.
- **Riders:** using a phone at the buyer's door, often one-handed and outdoors, to confirm delivery with the buyer's code and collect cash.
- **Admins:** handling seller verification, disputes and flagged orders (admin panel not built yet).
- **Evaluators:** the FYP supervisor and examiners see the product in a demo. They benefit when the phone shopper's experience works; they are not the design target.

## Product Purpose

Cartmandu is a multi-seller marketplace for Nepali buyers and sellers. The buyer's money is held in an escrow-style ledger and reaches the seller only after an OTP-verified delivery: the buyer gives the rider a 6-digit code when the parcel is in their hands. It is a Final Year Project (BIT Honours, Lincoln University College), so it must also demonstrate the full buy flow and four honestly evaluated ML features.

Success: a buyer can search, buy, pay (cash on delivery, or eSewa/Khalti in sandbox) and confirm delivery with the code, and escrow releases correctly. One automated end-to-end test proves it.

## Positioning

A general marketplace for everything from electronics to groceries (confirmed 2026-12-07). What sets it apart is trust, not the catalogue:
- payment held until the buyer confirms delivery with a code at the door;
- honest prices: the landed price including delivery, seller offers compared on the total for the buyer's district, and a 30-day price history;
- addresses that work in Nepal (Tole/Chowk, ward and nearest landmark).

Nepali-made goods are one category among many, not the identity.

## Operating Context

- Buyers browse and pay on phones on variable connections. Cash on delivery is common. A rider arrives, the buyer receives a 6-digit code (there is no SMS: in development it appears in the API log, on a hosted demo the buyer opens it on the order page), and gives it to the rider only once the parcel is in hand.
- Riders work from a list of deliveries: they tap "I have arrived", enter the buyer's code, tick that they collected the cash for COD, or record why delivery failed.
- Sellers see their own orders and ship them; a rider is assigned automatically.
- Prices are NPR shown as `Rs. 1,250`, stored as integer paisa. Times display in Asia/Kathmandu.
- The interface is bilingual: English and Nepali (Devanagari). Search matches Romanized and Devanagari forms (`juta` / `जुत्ता`).

## Capabilities and Constraints

- Built today: storefront, search with autosuggest, filters, product page with multi-seller offers and price history, cart, guest checkout with a landmark address form, cash on delivery with an optional deposit, orders with escrow states, a rider app with code verification, a seller panel (orders, products and stock, CSV import and export, sales and payouts), and an admin panel (seller verification, disputes, failed deliveries, audit log).
- Not built yet: the eSewa and Khalti sandbox adapters (they show as unavailable unless the mock gateway is switched on), review photos, coupons and the ML features. Reviews exist, written only by buyers whose order was completed; the demo data contains none.
- Hard rules from AGENTS.md: no real money (sandbox or mock only); synthetic data only; no invented numbers presented as real; all UI strings in `i18n/en.json` and `i18n/ne.json`; mobile-first responsive UI.
- Stack: React 18, TypeScript, Vite, Tailwind CSS v4, TanStack Query, react-i18next (see AGENTS.md section 3).
- Out of scope: real courier integration, native apps (except the Android app for buyers, ADR 0051), live rider map, route optimisation.

## Brand Commitments

- The name **Cartmandu** and the Devanagari wordmark **कार्टमाण्डु** stay (confirmed 2026-12-07).
- The bag-with-check icon (`apps/web/public/favicon.svg`) may be refined to match the visual system and used as the logo.
- Voice: plain, specific and reassuring. Say exactly what happens to the buyer's money and parcel.

## Evidence on Hand

- A demo catalogue of 695 products across 14 categories (`data/catalogue/`): 195 synthetic products with illustrative Unsplash photos, and 500 real products from Amazon Berkeley Objects (CC BY 4.0) with up to five of their own photos, feature bullets, colour and material. Prices and sellers are synthetic for both. Photo credits are required and shown on the product page.
- Real product facts in the data: prices, MRP, stock, sellers, delivery fees by district, and 30-day price history.
- Absent, and not to be fabricated: customer reviews or ratings, testimonials, order or seller counts, delivery-time statistics, partner or payment logos as endorsements, press.

## Product Principles

1. **Say what happens to the money.** At every money moment (product, checkout, confirmation, the door), the buyer can see where their money is and what releases it.
2. **Every claim must be true in this build.** Discounts, badges, payment methods and taglines reflect the live data and what is actually switched on.
3. **Phone first, one hand.** The primary task on each screen is reachable and tappable on a 390px phone.
4. **Nepal-native, not Nepal-themed.** Local fit lives in real details such as addresses, Nepali text, NPR and cash habits, not decoration.
5. **Each role gets its own app.** Shoppers, sellers and riders see only what their job needs.

## Accessibility & Inclusion

- WCAG 2.1 AA contrast and visible keyboard focus.
- Touch targets of at least 44px, and 48px on rider screens used at the door.
- Devanagari must render well at every size: Nepali strings run longer and need a font with full Devanagari support.
- Respect reduced-motion preferences.
