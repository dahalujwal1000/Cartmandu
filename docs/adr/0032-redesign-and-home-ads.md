# ADR 0032: Redesign and labelled home-page ads

Status: accepted (2026-12-10; owner request "redesign ... according to theme with ads", reference `reference_FYP/DESIGN.md`)

## Context

The owner supplied a reference design for the home page (navy and cream, Merriweather and Hind, a sticky header with search, category tiles, and ad slots) and asked for the whole shop to follow it, with ads. Cartmandu sells trust, so ads must never blur what is organic, and the project's standing rule is that no real money moves.

## Decision

**Theme.** The Tailwind `@theme` tokens keep their names (`brand`, `brass`, `stone`) but now hold the reference palette (navy, gold, cream and ink), so every page changes without renaming classes. Fonts move from Eczar and Mukta to Merriweather and Hind. Search is in the sticky header on every shopper page, home included. `DESIGN.md` is the source of truth.

**Slots.** Ads appear only on the home page, in six fixed slots: a top strip (Cartmandu's own), a rotating banner, positions 1 and 6 of the eight "Picked for you" cards (at most 25%), a paid and a house banner side by side, and one sponsored shop row. Never in the hero, search, product pages, cart, checkout, order pages or role panels; a web test checks cart, checkout and search never request ads.

**Labels.** Every paid placement carries "Ad", "Sponsored" or "Sponsored brand" and the advertiser's name, plus "Why this ad?" (a dialog naming who paid and for which shopping area, linking to `/ad-choices`). House promotions say "From Cartmandu".

**Selection.** `GET /api/v1/ads/home` picks, per slot, the active campaign with the highest bid whose seller is verified and active, whose products are in stock and sold by that seller, whose daily budget is not spent and which this visitor has seen fewer than 3 times today. No product appears in two placements. Sponsored products never change organic order; they are inserted, and the organic duplicate is dropped.

**Counting.** Each placement carries a signed token (HMAC with the JWT secret, valid today and yesterday). The browser posts an impression after 50% of the ad was visible for one second, and a click before navigation (`keepalive`). Visitors are identified by a random httpOnly cookie `tcn_vid` scoped to `/api/v1/ads`; only its keyed hash is stored. Impressions past 3 per visitor per day are not stored. Only the first click per visitor, campaign and day is billable, and only while budget remains. Events without the cookie are ignored; the endpoint is rate limited.

**Money.** Spend (billable clicks × bid) is reported on the admin Ads tab and never charged: there is no ledger entry, payout deduction or invoice. Admins can pause and resume campaigns; both are audited.

**Data.** `make seed` creates nine demo campaigns for seed shops (`ads_service.seed_demo`). There is no seller self-serve campaign builder yet.

## Consequences

- The privacy page now mentions the ad cookie; About ads explains slots, labels, selection and data.
- No third-party ad network or tracker; the CSP is unchanged.
- Future work: seller campaign builder, real billing through the ledger, sponsored search results (which would need their own labelling review).
