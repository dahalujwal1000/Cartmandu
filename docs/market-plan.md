# Market plan

What Cartmandu needs to compete, and how far it is. Update this file with every step.
Idea to compete on: trust, not the number of products.

Status: **Done**, **Partly**, **To do**, **Needs a decision**.

## 1. Product quality

| # | Work | Status |
| --- | --- | --- |
| 1.1 | Sizes and colours with their own stock and price | To do |
| 1.2 | Size guide per category | To do, after 1.1 |
| 1.3 | Description for every product | **Done** 2026-12-22: 195 written, all 695 now have one |
| 1.4 | Correct photos, 3 or more per product | **Partly**: 192 of 195 own products show the right kind of item (the brand can differ), still one photo each. See the log |
| 1.5 | Listing quality score for sellers | To do |
| 1.6 | Duplicate product detection | To do |
| 1.7 | Own Nepali name for every product (695 products share 131 names) | To do |

## 2. Trust rules

| # | Work | Status |
| --- | --- | --- |
| 2.1 | Pay sellers after the return window | Needs a decision (changes escrow) |
| 2.2 | Shipping deadline, then automatic cancel and refund | Needs a decision (changes escrow) |
| 2.3 | Delivery code that reaches the buyer on the live site | To do |
| 2.4 | Seller score | To do |
| 2.5 | Dispute steps with dates and evidence | To do |

## 3 to 8. Later phases

| Phase | Work | Status |
| --- | --- | --- |
| 3 Performance | Targets, slow queries, short cache, one language per download, split checkout code, photo CDN | To do |
| 4 Scalability | Object storage, Redis, job queue, connection pooler, two API servers, bigger load test, split large files | To do |
| 5 Reliability | Error tracking, alerts, daily ledger check, off-site backups, test site, failure tests, real devices, security test | To do |
| 6 Polish | Watch real users, instant hearts, photo transition, one phone header, shorter home page, faster checkout | To do |
| 7 Special features | "Real price" badge and open-box delivery suggested first | Needs a decision |
| 8 Real launch | Company, tax, payment contracts, SMS, courier, sellers | Needs a decision (ends "no real money") |

## Seller and admin panels

Tested 2026-12-22 as the demo seller (s001) and demo admin, on a throwaway copy of the shop with
orders at every stage, all 31 screens at phone (390 px) and computer (1366 px) size. Most
important first: money or orders at risk, then wrong information, then lost time, then polish.
P18 to P23 were found while checking the fixes. P24 was asked for by the owner.

| # | Who | Hardship found | Fix | Status |
| --- | --- | --- | --- | --- |
| P1 | Seller | Only the newest 50 orders load, so an older unshipped order disappears | Server filters by queue, pages, and puts the longest waiting order first | **Done** |
| P2 | Seller | Home says "3 returns and disputes", the page shows 2: a disputed order is nowhere to be read | Show disputes under Returns with the buyer's words | **Done** |
| P3 | Admin | Decides a dispute without seeing what the buyer wrote | Show the buyer's reason and words | **Done** |
| P4 | Admin | "Release Rs. 0 to the seller" when the seller was already paid | Say what happens: the seller keeps the money | **Done** |
| P5 | Admin | No way to find an order by its number when someone calls | New Orders page with search | **Done** |
| P6 | Admin | Told to call the buyer or rider, but no phone number is shown | Phone numbers in each case, tap to call | **Done** |
| P7 | Seller | After Ship, nothing says it worked; the row just goes | A message with the order number and the packing slip | **Done** |
| P8 | Seller | Orders show no photo or option, so the wrong item is easy to pack | Photo and option on each line | **Done** |
| P9 | Seller | No order search | Search by order number or product | **Done** |
| P10 | Both | The menu does not count orders to ship, returns, questions or chat reports | Counts in the menu and overview | **Done** |
| P11 | Seller | A half-written new product is lost on reload or a wrong tap | Keep the draft in the browser tab | **Done** |
| P12 | Admin | Categories is about 17 phone screens long; Delete is one tap and is offered where it cannot work | Search, closed groups, Delete only when empty and after a second tap | **Done** |
| P13 | Seller | Restock lists every product, even those that need nothing | Only what needs ordering; the rest behind one button | **Done** |
| P14 | Both | Raw codes ("missing_items") and uneven money ("Rs. 313.5") | Plain words, always two decimals when there are paisa | **Done** |
| P15 | Admin | A sale runs with no products in it and nothing warns | Warning on the sale | **Done** |
| P16 | Seller | On a phone the work queue is below the figures | Queue first on phones | **Done** |
| P17 | Both | Browser tab says only "Seller panel" or "Cartmandu" on some pages | Own title for each page | **Done** |
| P18 | Seller | A message about an order opens a long list, not that order | It opens that order, or Returns | **Done** |
| P19 | Seller | In Nepali many products share one name, and the packing slip leaves out size and colour, so the wrong item is easy to pack | Exact English name beside the Nepali one; size and colour on the slip | **Done** |
| P20 | Both | A screen reader hears a different name for the logo link than the one shown | Same name | **Done** |
| P21 | Both, and buyers | In Nepali, Chrome shows English dates ("२२ Dec") and Western grouping ("१२७,३७५"), because it ships no Nepali formats | Own month and day names, Nepali grouping in every browser; a lint rule keeps it so | **Done** |
| P22 | Seller | Best sellers and the Analytics note are hard to tap on a phone | Tap targets of 44 px or more | **Done** |
| P23 | Both | Order status speaks to the buyer: the seller reads "Rider at your door" | Own wording for sellers and admins: "Rider arrived · waiting for the code" | **Done** |
| P24 | Seller | Analytics has only figures, so a good or bad day is hard to see | Two graphs of views, carts, orders or sales: by day, and the five best products | **Done** |

Later: ship and print several orders at once, ready-made chat replies, what changed in the audit
log, payout statement download.

## Log

- **2026-12-22, P24.** Graphs on the seller's Analytics page. `GET /seller/analytics` has one new
  field, `daily`, with a figure for every day. Orders now count over whole days in Nepal time, as
  views always did, so the days add up to the totals. Views and carts are counted since 15 December
  2026, so the earlier days of a 30-day graph are empty. Conversion and returns stay figures. Checks:
  all API, web and end-to-end tests, lint, types, build, and an accessibility check on phone and
  computer in English and Nepali.
- **2026-12-22, P1 to P23.** Seller and admin panels. Two things to know: `GET /seller/orders` now
  gives 25 orders a page with the total and the next offset (it gave the newest 50), and
  `GET /admin/orders` is new. The demo sellers and riders have no phone number stored, so only the
  buyer's delivery phone shows in the demo. The real tasks (ship, find an order, close a dispute,
  add a product) were done again afterwards on phone and computer. Checks: all API, web and
  end-to-end tests, lint, types, build, and an accessibility check of the panels in English and
  Nepali.
- **2026-12-22, 1.4 again.** 15 more photos replaced once Unsplash allowed searches. Three still
  show the wrong thing, because no free photo of the real one was found: Himstar semi-automatic
  washing machine (shows a front loader), Castrol engine oil (shows oil being poured) and
  Bhadgaunle kalo topi (shows another cap). They need a photo from the seller or the owner. Photos
  chosen lately must still be reported to Unsplash, as its rules ask, 50 an hour:
  `python3 scripts/fetch_unsplash_images.py`.
- **2026-12-22, 1.3 and 1.4.** Nothing was copied from Daraz or other shops: those photos and
  texts belong to their owners. Descriptions are our own (`data/catalogue/descriptions.json`).
  Every photo of the 195 own products was compared with its name by eye. Mismatches were replaced
  from Wikimedia Commons and Unsplash. Commons photos are stored in the shop
  (`make commons-photos`) and credited with author and licence on the product page and in
  `data/catalogue/ATTRIBUTION.md`.
