# Buyer fixes: plan and progress

This is the one place to follow the fixes from the buyer's review of 2026-12-22 (score: 6.5 / 10).
It holds the plan, the status of every fix, how to check each one, and a log. It is updated after
every fix.

- **Where to see the fixes:** http://localhost:5173 (your normal local site; changes show at once).
- **Not committed, not pushed.** Everything waits in your working folder until you have tested it.
- **Status words:** `To do`, `Doing`, `Done` (built, tested and looked at in a browser),
  `Your call` (needs a decision from you first).

## Status

### 1. Buying

| # | What a buyer runs into | Status |
| --- | --- | --- |
| 1 | Mistakes in the address form are off the screen, so "Continue" seems to do nothing | Done |
| 2 | Categories and search ignore a running sale and show a higher price than the product page | Done |
| 3 | Cancel a payment and both the order and the cart are gone | Done |
| 4 | An unpaid order has no "Pay now" and does not say it is cancelled after 30 minutes | Done |

### 2. Orders, saved items, cart and messages

| # | What a buyer runs into | Status |
| --- | --- | --- |
| 5 | Order pages say the wrong thing: "Expected …" on unpaid and returned orders, "Return requested" after the refund, no progress on a reported order, receipts for unpaid orders | Done |
| 6 | Delivered orders have no "Rate this product" | Done |
| 7 | Saved items: the heart stays grey, there is no "Add to cart", and "Tell me when it is back in stock" shows for items that are in stock | Done |
| 8 | "Remove" in the cart is instant, with no undo | Done |
| 9 | Notifications are a long list of lines that all look the same, and mention a "server log" | Done |
| 10 | In messages, the box to write in is not fixed at the bottom | Done |
| 11 | A guest who taps a heart is not told why they must sign in; "You checked out as a guest" shows to people who never ordered | Done |

### 3. Smoothness

| # | What a buyer runs into | Status |
| --- | --- | --- |
| 12 | Pages jump while loading: the footer shows first and is then pushed down | Done |
| 13 | The home carousel ignores a quick flick and snaps back in one frame | Done |
| 14 | Pop-ups and drawers open smoothly but vanish at once | Done |
| 15 | Only the main button reacts to a press | Done |
| 16 | The ad banner cuts hard from one ad to the next; its dots are too small to tap | Done |
| 17 | Product page: no quantity, a weak "added" message, "Buy now" only when the cart is empty | Done |
| 18 | Grey loading boxes keep pulsing for people who turned motion off | Done |

### 4. Finding things and wording

| # | What a buyer runs into | Status |
| --- | --- | --- |
| 19 | Category pages cannot be sorted or filtered; one deal leaves a half-empty row | Done |
| 20 | "Top savings" is not in order of the rupees saved | Done |
| 21 | Search finds nothing for "snekers" | Done |
| 22 | Empty checkout, "page not found" and "no results" are dead ends | Done |
| 23 | Help pages and sign-in use project words ("sandbox", "double-entry ledger", "OTP-verified") | Done |
| 24 | In Nepali, the cart, checkout and orders mix English names and digits | Done |
| 25 | Christmas look on phones: the headline is cut, snow looks like bubbles, there are two pause buttons, and hearts cover a quarter of the photo | Done |

### 5. Speed and accessibility

| # | What a buyer runs into | Status |
| --- | --- | --- |
| 26 | Shoppers download the seller and admin screens too (one 1,355 kB file) | Done |
| 27 | The first words wait for Google Fonts | Done |
| 28 | The browser tab title and search description are written for the project, not for shoppers | Done |
| 29 | Screen readers miss the star rating on cards and the name on the account button | Done |

### Needs your decision

| | What | Why I did not just do it |
| --- | --- | --- |
| A | No product has sizes, not even shoes and clothes | Needs new catalogue data (sizes and stock for each size) |
| B | 195 of 695 products have no description | Someone has to write them, or approve generated text |
| C | Some photos show another brand (Nepal Tea shows Dilmah, "Bata" looks like Birkenstock) | Needs new photos, or other names for those products |
| D | The phone header has three different layouts | It is a rule in `DESIGN.md`; changing it changes the design |
| E | Your sale "CHRISMAS" is misspelled and has no products | It is your data. Admin → Sales |

## Rules for every fix

- A failing test first, then the fix, then the test passes. Each test also covers what goes wrong.
- English and Nepali texts together (`apps/web/src/i18n/en.json`, `ne.json`). No fixed text in code.
- Works at 360 px wide. The look stays as it is in `DESIGN.md`; this plan fixes, it does not redesign.
- Only `apps/api/app/modules/escrow/service.py` changes an order's state. No change to the state
  machine in [state-machines.md](state-machines.md).
- API changes only add things. Run `make openapi` after them; never edit the generated files.
- Money is in paisa. Test payments only.
- `make lint` and the related tests pass before a fix is called done.

## Fix by fix

### Fix 1. Address form goes to the first mistake

**After:** "Continue" with mistakes moves to the first wrong field and puts it in the middle of the
screen. A message goes away as soon as its field is right. On phones the button is full width.

- Files: `apps/web/src/features/checkout/AddressForm.tsx` (also used by the address book).
- The messages follow from the values (`addressSchema.safeParse(values)` after the first try), so
  they cannot go stale. Each field has an id, and the province and district lists point to their
  message with `aria-describedby`, as the text fields do.
- Tests, `apps/web/src/tests/checkout.test.tsx`:
  - an empty form puts the focus on "Recipient's name"
  - with only the phone wrong, the focus goes to "Mobile number"
  - a missing province puts the focus on the list, which is described by "Choose a province"
  - correcting the phone removes its message before "Continue" is pressed again

### Fix 2. The sale price everywhere

**After:** category pages, search, "You may also like", saved items, the price filter and the price
order all use the price the product page asks: the running sale price plus delivery.

- Files: `apps/api/app/modules/catalog/repository.py` (`_offer_stats`), `service.py`
  (`get_product`, `with_todays_price`). No web change was needed.
- Also fixed on the way: a cheaper seller without stock no longer sets the price; the Deals page and
  the price-drop alerts of saved items count a running sale.
- One rule: the lowest running sale price below the regular price, with units left. It joins the
  offer statistics, so every list, filter and order gets it at once. No change to the shape of any
  answer.
- The price history stays on regular prices (`DESIGN.md`), so its "Now" must not contradict a sale.
- Tests, `apps/api/tests/integration/test_sales.py`: the card shows the sale price; a sale changes
  the price order; the price filter uses it; a sold-out or ended sale goes back to the regular price.
- Docs: amend ADR 0034, which left this "for later".

### Fix 3. Items go back in the cart when a payment is not completed

**After:** cancel or fail a payment, or let the 30 minutes run out, and the items are back in the
cart. The page says so and its main button is "Go to cart".

- Files: `apps/api/app/modules/payments/service.py`, `cart/service.py`,
  `apps/web/src/features/payments/PaymentReturnPage.tsx`, `features/orders/api.ts`.
- It happens in the same transaction that cancels the unpaid order, and only for orders cancelled in
  that step, so confirming twice never adds twice.
- A line the buyer already added again stays as it is. Quantities stop at the stock and the normal
  limits. Withdrawn offers are skipped. Guests and signed-in buyers both get their items back.
- A buyer who presses "Cancel order" chose to cancel, so nothing goes back (there is "Buy again").
- Tests, `apps/api/tests/integration/test_payments.py`: cancelled, timed out, guest, confirmed twice,
  already in the cart, withdrawn offer. Web: `payments.test.tsx`.
- Docs: amend ADR 0009 and the user guide.

### Fix 4. "Pay now" on unpaid orders

**After:** an unpaid order shows "Pay now" and "Pay before 14:35, or the order is cancelled", on the
order page and in the orders list (which says "Track order" today).

- API: new `POST /api/v1/orders/{order_id}/pay` returns the payment page to go to. It answers 404
  for someone else's order and 409 `payment_not_open` when the order is no longer waiting for a
  payment. Orders get an optional `payment_due` (amount, method, `pay_by`).
- The payment service is asked first, so a buyer who paid but never came back does not pay twice.
- Web: new `apps/web/src/features/orders/PayNow.tsx`, used by `OrderPage.tsx` and `OrdersPage.tsx`.
- One payment covers all orders placed together, as it does today. Cash-on-delivery deposits too.
- Tests: `apps/api/tests/integration/test_pay_now.py`, `apps/web/src/tests/payNow.test.tsx`.
- Docs: amend ADR 0009, `docs/api/outline.md` and the user guide.

### Fix 5. Order pages say the right thing

- "Expected …" only while a parcel is still to come.
- A reported or returned order shows the steps it did reach (from its history).
- The return and report notes follow the order: asked for, accepted, refunded, refused.
- The receipt shows once the order counts: not for unpaid orders, nor for ones cancelled before
  paying.
- Files: `apps/web/src/features/orders/OrderPage.tsx`, `AfterDelivery.tsx`, new `OrderProgress.tsx`
  and `CancelOrder.tsx` (moved out, the page was over 400 lines). Tests: `orders.test.tsx`.

### Fix 6. "Rate this product"

- Each item of a delivered order links to the review form of its product.
- Files: `OrderPage.tsx`, `features/reviews/ReviewsSection.tsx`. Tests: `orders.test.tsx`.

### Fix 7. Saved items

- A saved heart is red. "Add to cart" on every item in stock. "Tell me when it is back" only for
  items out of stock. One way to remove an item instead of two: tap its heart again.
- "Add to cart" takes the offer behind the price on the card. A product with something to choose
  opens its page instead (no product has that today).
- Files: `features/wishlist/SaveButton.tsx`, `WishlistPage.tsx`, new `AddSavedToCart.tsx`, and
  `features/catalog/offers.ts` (the price rule, shared with the product page). Tests:
  `wishlist.test.tsx`.

### Fix 8. Undo in the cart

- After "Remove", a line says what was removed, with "Undo" that puts it back in the same quantity.
  It also shows when the cart is now empty. No timer: it stays until you undo, close it or leave.
- An item that was not ticked for checkout comes back unticked. "Remove" in the "Saved for later"
  list has no undo.
- Files: new `features/cart/RemovedNotice.tsx`, `SavedList.tsx` (moved out), `CartPage.tsx`. Tests:
  `cart.test.tsx`.

### Fix 9. Notifications

- Grouped by day, with an icon for each kind, and no mention of a server log.
- Files: `features/notifications/NotificationsPage.tsx`, new `kinds.ts` (icon and colour of each kind)
  and `components/DayGroups.tsx` (the day headings, now shared with the admin's audit log). Tests:
  `notifications.test.tsx`.

### Fix 10. Messages

- The box to write in stays at the bottom of the screen, and the footer does not sit under a chat.
  Only the messages scroll. The box grows with the text.
- Files: `features/chat/ThreadPage.tsx`, `app/Layout.tsx`. Tests: `chat.test.tsx`.

### Fix 11. Guests

- The sign-in sheet opened from a heart says "Sign in to save this item", and signing in there saves it.
- The orders page says "You checked out as a guest" only when there are orders on this device.
  Without orders it offers "Sign in" for people who ordered with their account.
- Files: `features/auth/login/LoginDialog.tsx`, `SaveButton.tsx`, `OrdersPage.tsx`.

### Fix 12. Pages stop jumping

- The page area is always at least one screen tall, so the footer never shows first. Loading boxes
  have the shape of what comes after them.
- The stars line comes with the product (`rating_average`, `rating_count` are new in the product
  answer), so it no longer pushes the price down when the reviews arrive.
- The browser remembers the running sale (`cartmandu.sales`), so its decorations and links have their
  place from the first moment of the next visit. Prices still always come from the server.
- Checkout waits for your saved addresses instead of showing an empty form first. The latest order on
  the account page keeps its place while it loads.
- Jumps on a slow connection (0 is best, over 0.1 is bad), before and after:

  | Page | Phone before | Phone after | Computer before | Computer after |
  | --- | --- | --- | --- | --- |
  | Product | 1.23 | 0.00 | 0.42 | 0.01 |
  | Saved items | 0.95 | 0.01 | 0.57 | 0.01 |
  | Notifications | 0.87 | 0.01 | 0.54 | 0.01 |
  | One order | 0.66 | 0.33 * | 0.34 | 0.01 |
  | Account | 0.55 | 0.01 | 0.48 | 0.01 |
  | Orders | 0.52 | 0.02 | 0.31 | 0.01 |
  | Sale | 0.48 | 0.00 | 0.51 | 0.01 |
  | Help | 0.47 | 0.00 | 0.33 | 0.12 * |
  | Category | 0.44 | 0.00 | 0.34 | 0.01 |
  | Cart | 0.44 | 0.19 * | 0.37 | 0.01 |
  | Checkout | 0.41 | 0.01 | 0.21 | 0.01 |

  \* The web fonts arrive late and re-wrap the text. Fix 27 takes care of that.
- The very first visit in a new browser still moves by 12 px (36 px on the home page of a phone) when
  it learns that a sale is running.
- Files: `app/Layout.tsx`, new `components/Skeletons.tsx`, `catalog/SkeletonCards.tsx`,
  `catalog/ProductLoading.tsx`, `sales/lastSales.ts`, and the pages above. Tests: new
  `loading.test.tsx`, `test_ratings.py`.

### Fix 13. Carousel

- A quick flick counts as well as a long drag: 20 px is enough when the finger leaves fast. A drag
  that is flicked back before letting go stays on the slide.
- Letting go early glides back in 0.2 seconds, with the neighbour still beside the slide. You can
  catch it again on the way.
- Files: `features/storefront/HeroCarousel.tsx`, `showcase.css`, new `swipe.ts` (when a swipe turns
  the page). Tests: `hero.test.tsx`.

### Fix 14. Pop-ups and drawers

- The category menu, the filters, the phone search, the sign-in sheet, "Buyer protection" and "Why
  this ad?" leave the way they came, a little faster, and the dark background fades with them.
- The page works again from the first moment: you can tap and scroll while the drawer is still
  sliding out. The focus goes back to the button that opened it.
- Tapping the arrow of the phone search twice goes back once, not twice.
- "Why this ad?" now uses the same pop-up as "Buyer protection", with its cross in the corner.
- In a browser from before 2024 they close at once, as before. The same with less motion.
- Files: `components/Drawer.tsx`, `features/search/MobileSearch.tsx`, `auth/login/LoginDialog.tsx`,
  `ads/AdParts.tsx`, new `styles/overlays.css`, `hooks/useLeaving.ts` and `hooks/useFocusReturn.ts`.
  Tests: new `overlays.test.tsx`.

### Fix 15. Press feedback

- Second buttons, quiet buttons, chips, hearts, share, the header icons and the phone's bottom bar
  darken and give a little while pressed, like the main button. With less motion only the colour
  changes. Text links keep the phone's own flash.
- Files: `styles/index.css` (`press` and `press-navy`), and the class names of those buttons. No unit
  test: a pressed look only exists in a browser, so it was measured there.

### Fix 16. Ad banner

- The next ad fades in over the last one in 0.4 seconds instead of a hard cut.
- The banner is always as tall as its tallest ad. Before, it changed between 291 and 323 px on a
  phone and pushed the page below up and down.
- A finger on the banner holds it, and a tap no longer stops it for good. An ad you choose with a dot
  stays for its full seven seconds.
- The dots are 32 by 28 px to tap (they were 10 by 24). "Why this ad?" has a larger tap area and sits
  in the top right corner, where it was meant to be: two styles were fighting over its place, and on
  a phone it squeezed the headline.
- Files: new `features/ads/AdLeaderboard.tsx` (moved out of `AdSlots.tsx`), `AdParts.tsx`,
  `storefront/HomePage.tsx`. Tests: new `adBanner.test.tsx`, `ads.test.tsx`.

### Fix 17. Product page buttons

- A quantity list: up to ten, or as many as there are. The total beside the phone's button follows it.
  If you choose more than a festival sale has left, the page says each one costs the usual price.
- "Buy now" is always there. It takes only this item to checkout and leaves the rest in the cart,
  unticked. Going back and pressing it again does not double the order.
- After "Add to cart" a green line says how many are in the cart, with "View cart" beside it. On a
  phone it opens by the button, where you are looking. The buttons no longer change or move.
- Checkout counted and listed unticked items too. It now shows only what you are ordering, and says
  that the rest stays in the cart.
- Adding an item again ticks it, if it was unticked.
- API: a new optional `buy_now` on `POST /cart/items`.
- Files: new `catalog/BuyBox.tsx` and `catalog/OfferParts.tsx` (both moved out of `ProductPage.tsx`),
  `catalog/offers.ts`, new `cart/ticked.ts`, `checkout/CheckoutPage.tsx`, API `cart/service.py`.
  Tests: new `buyBox.test.tsx`, `checkout.test.tsx`, `cart.test.tsx`, API `test_cart_selection.py`.

### Fix 18. Reduced motion

- Loading boxes stand still when the device asks for less motion. File: `styles/index.css`.

### Fix 19. Category pages

- A "Sort by" list and a "Filters" button lead to the full list of that category, sorted, or on a
  phone with the filters already open. Going back does not open them again.
- One to three deals no longer sit in a half-empty row: they lead the category's own row of products,
  with their "Save Rs." badge. Four deals keep their own "Real deals" row.
- Files: `catalog/CategoryPage.tsx`, new `catalog/browse.ts`, `catalog/ProductListPage.tsx`. Tests:
  `category.test.tsx`.

### Fix 20. Deals

- "Top savings" starts with the most rupees saved, which is what the badge shows. It used to go by
  whole percent, so Rs. 26 could come before Rs. 5,680. The festival sale page shows percent on its
  badges and keeps sorting by percent.
- Files: `apps/api/app/modules/catalog/service.py`. Tests: `test_deals.py`.

### Fix 21. Search spelling

- When nothing matches, search tries once more and allows bigger mistakes: "snekers", "kettel" and
  "sandels" now find something. The page says "Nothing matches … These are similar", because the
  guess can be wrong ("drone" shows Drools dog food).
- Searches that already find something do not change, and the suggestions while typing leave the
  guesses out. The admin's list of searches without results still counts them.
- API: `match` can now also be `similar` (ADR 0004).
- Files: `catalog/repository.py`, `catalog/service.py`, `catalog/router.py`, web
  `catalog/ProductGrid.tsx`. Tests: `test_search.py`, `test_search_misses.py`, `search.test.tsx`.

### Fix 22. Dead ends

- Empty checkout, "Page not found" and a search with no results now have a heading, one line of help,
  one button, the categories and four new products.
- When filters left nothing, the button is "Clear all filters" and keeps your search.
- Checkout said "empty or has items that need attention" for three different problems. It now says
  which: an empty cart, items to fix or tick, or a cart that could not be loaded.
- A shop with nothing on sale says so, instead of "No products match these filters".
- Files: new `components/EmptyState.tsx` and `storefront/KeepShopping.tsx`, `NotFoundPage.tsx`,
  `ProductGrid.tsx`, `CheckoutPage.tsx`. Tests: `app.test.tsx`, `search.test.tsx`,
  `checkout.test.tsx`.

### Fix 23. Plain wording

- Help, About, Terms, Returns, sign-in, receipts and refunds now use a shopper's words, in English
  and Nepali: no "sandbox", "escrow", "double-entry ledger", "OTP" or "run make otp".
- The note that this is a student project stays, in one short sentence at the end of the page instead
  of a box on top of every page.
- A test fails if such a word comes back in a text shoppers read. Seller, rider and admin screens are
  not covered.
- Files: `features/site/PolicyPages.tsx`, `features/site/AboutPage.tsx`, `en.json`, `ne.json`. Tests:
  `i18n.test.ts`, `about.test.tsx`, `documents.test.tsx`.

### Fix 24. Nepali

- Every number in Nepali is written ०–९: prices, counts, days, the cart badge. Two causes: many texts
  put the number in as it came, and the Hind font draws ०–९ as 0–9, so even correct numbers looked
  English. The digits now come from a small second font.
- Products have their Nepali name in the cart, "Saved for later", checkout and orders. The printed
  receipt keeps the English name.
- Files: `i18n/index.ts`, `styles/fonts.css`, `CartPage.tsx`, `SavedList.tsx`, `BuyAgainNotice.tsx`,
  `CheckoutPage.tsx`, `OrdersPage.tsx`, `OrderPage.tsx`. Tests: `nepali.test.tsx`, `fonts.test.ts`.

### Fix 25. Christmas look on phones

- The headline shows whole on phones, in smaller letters.
- Snow is pale blue crystals and soft flakes. The white ones with a dark edge looked like bubbles on
  the cream page.
- While a festival runs, one button pauses everything: the decorations, the home slides and the ad
  banner. Without a festival the slides keep their own button.
- The heart on phone cards is a 32 px circle (it was 44); the area that takes a tap stays 44 px.
- Files: `sales/festivalSky.ts`, `sales/festivalPause.ts`, `HeroCarousel.tsx`, `HomeHero.tsx`,
  `showcase.css`, `AdLeaderboard.tsx`, `SaveButton.tsx`. Tests: `festivalSkin.test.tsx`,
  `sale.test.tsx`.

### Fix 26. Smaller download

- Seller, rider and admin screens load when they are opened. A shopper downloads 333 kB of code
  instead of 379 kB (compressed). What is left is libraries, the shop and both languages.
- If a screen's code does not arrive, the page says so and offers "Retry".
- Files: `app/routes.tsx`, new `app/lazyPages.tsx`, `app/Layout.tsx`, new `pages.ts` in
  `features/seller`, `features/admin` and `features/rider`. Test: `lazyPages.test.tsx`.

### Fix 27. Fonts

- The fonts come from our own site, not Google's. Text shows at once in a font the device has, sized
  to the same widths and line heights, so the page does not move when the real font arrives.
- On a slow phone connection the first text comes at 2.25 s instead of 2.41 s.
- Preloading the fonts was tried and removed: it made the first text 0.5 s later.
- Files: new `styles/fonts.css` and `src/assets/fonts/` (with licences), `index.html`,
  `nginx/security-headers.conf`. Test: `fonts.test.ts`.

### Fix 28. Title and description

- The browser tab, a search result and a shared link now say "Cartmandu · Online shopping in Nepal"
  and what a shopper gets, with the honest line that no real money is used.
- File: `index.html`. Test: `pageHead.test.ts`.

### Fix 29. Screen readers

- The star rating on cards is read out: "Rated 4.5 out of 5 from 12 reviews".
- The account button's name holds the words on it, so "click Hi, Demo" works with voice control.
- An automatic check (axe) of 18 pages, as a guest and as a buyer, on phone and computer, finds
  nothing serious. Two moderate points are left: `/deals` has no heading between the title and the
  cards, and the search page has two navigations called "Categories".
- Files: `ProductCard.tsx`, `AccountMenu.tsx`. Tests: `catalog.test.tsx`, `auth.test.tsx`.

## How to run the checks

```bash
make test-db                                   # a throwaway database for the API tests
cd apps/api && uv run pytest tests/integration/test_sales.py
cd apps/web && npm test -- src/tests/checkout.test.tsx
make lint                                      # before calling a fix done
make test-db-down
```

## Log

- **2026-12-22** Plan written. A copy of the code from before the fixes is in
  `/tmp/claude-1000/s/839877379143/scratchpad/before-buyer-fixes/` (temporary: a restart can
  remove it).
- **2026-12-22** Fix 1 done. Checked at 360, 390 and 1366 px: the first wrong field lands mid-screen.
- **2026-12-22** Fix 2 done. 14 of 14 products in a test sale show one price in the category, in
  search, on the product page and in the chart.
- **2026-12-22** Fix 3 done. A guest cancelled an eSewa test payment on a phone screen: "its items are
  back in your cart".
- **2026-12-22** Fix 4 done. A guest left the payment page, then paid from the order page (360 px).
- **2026-12-22** Fixes 5 and 6 done. Looked at an unpaid, delivered, returned, reported, refunded
  and cancelled order at 360 px. "Rate this product" lands on the review form.
- **2026-12-22** Fixes 7 to 11 done. Checked at 360 and 1366 px: red hearts, "Add to cart" from
  saved items, "Undo" restores the same quantity, notifications by day, the chat box on screen from
  the start (it was 40 px below it on a phone), and a guest who signs in from a heart has the item
  saved.
- **2026-12-22** Fixes 12 and 18 done. Measured 15 pages on a slow phone and a slow computer. On a
  second visit all are at 0.02 or less, except three where only the fonts still move the text (fix
  27). Grey boxes stand still when the device asks for less motion.
- **2026-12-22** Fix 13 done. Tried with real touches at 390 px: a 40 px flick turns the slide, the
  same 40 px done slowly glides back.
- **2026-12-22** Fix 14 done. Watched every pop-up frame by frame at 390 and 1366 px: all leave in
  0.15 to 0.2 seconds, the page works again 0.04 seconds after the tap, and nothing moves sideways.
- **2026-12-22** Fix 15 done. Pressed every kind of button at 390 and 1366 px: before, only the main
  button changed; now all of them do.
- **2026-12-22** Fix 16 done. Watched the fade frame by frame at 390 and 1366 px: no gap between two
  ads, and the banner keeps its height.
- **2026-12-22** Fix 17 done. Bought from a cart with something else in it at 360 and 1366 px: only
  the chosen item reached checkout, twice in a row, and the button did not move.
- **2026-12-22** Fixes 19 and 20 done. Looked at categories with one, two, three and four deals at
  390, 700 and 1366 px: no empty places in the deals.
- **2026-12-22** Fix 21 done. Tried eight misspellings against the real catalogue; nonsense such as
  "asdfgh" still finds nothing.
- **2026-12-22** Fix 22 done. Looked at all three pages at 390 and 1366 px.
- **2026-12-22** Fix 23 done.
- **2026-12-22** Fix 24 done.
- **2026-12-22** Fix 26 done.
- **2026-12-22** Fix 27 done.
- **2026-12-22** Fix 25 done. Looked at it with a pretend Christmas sale at 360 and 1366 px.
- **2026-12-22** Fix 28 done.
- **2026-12-22** Fix 29 done.
- **2026-12-22** Final check of all 29 fixes: lint clean; tests passed: API 1,265, web 528, ML 107,
  and the 7 end-to-end ones, one of which buys as a guest, ships and delivers. The production build
  works under the live site's security policy. Not tested: a real phone, Safari, Firefox, the live
  site.
