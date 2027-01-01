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
| 1.5 | Listing quality score for sellers | **Done** 2026-12-23 as a list of what to add, not a score (R15) |
| 1.6 | Duplicate product detection | **Done** 2026-12-23 for names that are nearly the same (R15) |
| 1.7 | Own Nepali name for every product (695 products shared 131 names) | **Done** 2026-12-23 (R16) |

## 2. Trust rules

| # | Work | Status |
| --- | --- | --- |
| 2.1 | Pay sellers after the return window | **Done** 2026-12-23, live 2026-12-26: R11 below. Escrow itself did not change |
| 2.2 | Shipping deadline, then automatic cancel and refund | **Done** 2026-12-23, live 2026-12-26: R10 below |
| 2.3 | Delivery code that reaches the buyer on the live site | **Done** 2026-12-23, live 2026-12-26. See I1 below |
| 2.4 | Seller score | **Done** 2026-12-23, live 2026-12-26: R13 below |
| 2.5 | Dispute steps with dates and evidence | **Done** 2026-12-23, live 2026-12-26: R12 below |

## 3 to 8. Later phases

| Phase | Work | Status |
| --- | --- | --- |
| 3 Performance | Targets, slow queries, short cache, one language per download, split checkout code, photo CDN | To do |
| 4 Scalability | Object storage, Redis, job queue, connection pooler, two API servers, bigger load test, split large files | To do |
| 5 Reliability | Error tracking, alerts, daily ledger check, off-site backups, test site, failure tests, real devices, security test | To do |
| 6 Polish | Watch real users, instant hearts, photo transition, one phone header, shorter home page, faster checkout | To do |
| 7 Special features | "Real price" badge and open-box delivery suggested first | Open-box delivery **done** (E1); the badge needs a decision |
| 8 Real launch | Company, tax, payment contracts, SMS, courier, sellers | Needs a decision (ends "no real money") |

**Found and fixed on 2026-12-22 (belongs to phase 5).** When very many requests arrived at the same
moment, the API could stop answering for 30 seconds or more. Requests now take turns for the
database, so a rush makes them wait a little and never stand still. Cause, fix and measurement:
[performance.md](performance.md#a-rush-of-requests-2026-12-22).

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

## Festival themes

Looked at all nine themes on phone and computer on 2026-12-22. They look good, but they were only
decoration: a look needed a sale, nothing helped the shopper buy for the festival, and names were
typed by hand. Approved by the owner on 2026-12-22. Order of work:

| # | Who | What was weak | Fix | Status |
| --- | --- | --- | --- | --- |
| F1 | Admin | The shop only gets a festival look if a sale is created, and loses it when the sale ends | The look is its own setting: follow the calendar (default), one festival, or none. A sale keeps its theme for its own page and its home banner | **Done** |
| F2 | Buyer | The home page shows a Christmas tree but never says "Christmas" | A greeting in English and Nepali on the first banner | **Done** |
| F3 | Buyer | Nothing suggests what to buy, or when to order so it arrives in time | One shelf of products for the festival. Each card shows its own last day to order, counted from that seller's delivery days to the shopper's district | **Done** |
| F4 | Admin | Sale names are typed by hand ("CHRISMAS"), a running sale can't be renamed, and no sale has a Nepali name | The right name is filled in, in both languages. The name can be changed while the sale runs | **Done** |
| F5 | Buyer | The home banner picture stops in a straight line at the right and bottom, is small on phones, and New Year is hard to see | The picture reaches the banner's edges, is bigger on phones, and New Year gets a brighter sky | **Done** |
| F6 | Both | Teej, a big time for saris and jewellery, has no theme | Teej: date, picture, hanging decorations, moving layer | **Done** |

Rules that stay: prices, ads, product cards and the navy header are never recoloured; checkout,
payment, order tracking and messages keep only the stripe; one button stops all motion.

How it works:

- The calendar stays in one place, the web app, with its sources noted beside the dates. The server
  stores only the admin's choice, and picks the products.
- A festival dresses the shop from 14 days before it until its last day. If two overlap, the one
  that starts first goes first.
- The shelf never promises a date it can't keep: a product that can't arrive in time leaves it. A
  festival chosen by hand far from its date shows ideas without dates.
- New on the server: one small table, `GET /festival/look`, `GET /festival/picks` and
  `PUT /admin/festival/look`. Nothing existing changes its shape.

## Seven reported problems

Reported and checked on 2026-12-23, in the order of the report. The owner approved I1 to I4 for the
code; they are built and tested, and reach the live site with the next deploy. I5 and I7 change the
hosting account, so they wait for the owner. I6 turned out not to need that.

| # | Reported | True? | Fix | Status |
| --- | --- | --- | --- | --- |
| I1 | On the live site the delivery code reaches nobody, so no order there can be completed the normal way | Yes | The buyer or guest opens the code on the order page while the rider is at the door. Only a hash is stored, and nothing is logged. ADR 0039 | **Done**, live 2026-12-26 |
| I2 | The price graph and the "Lowest price in 30 days" badge count sellers without stock | Yes, 1 of 695 products that day | Today's price comes from sellers with stock. The badge also needs a real drop: at least 5% less than on 7 or more of the 30 days | **Done**, live 2026-12-26 |
| I3 | After a failed payment the page says the items are back in the cart when they are not | Only if a seller withdraws an item meanwhile, or the buyer has put fewer of it in the cart again | The page names what did not come back | **Done**, live 2026-12-26 |
| I4 | A seller sees at most 50 returns and 50 disputes | Yes | 25 at a time, longest waiting first, with "Show more" to the last one | **Done**, live 2026-12-26 |
| I5 | Uploaded photos are lost with the next deploy on Railway | Yes. Catalogue photos are part of the app and safe | A disk on Railway for the uploads folder | Needs a decision |
| I6 | The scheduled jobs do not run on Railway | Yes, on purpose, so the site can sleep. Wishlist alerts, fake-review checks, sales forecasts and file clean-up stay off there | A visit starts the jobs that are due. Without visitors nothing runs, so the site still sleeps, and nothing has to change at Railway. ADR 0031 | **Done**, live 2026-12-26 |
| I7 | Database recovery is not proven | Partly. Backup and restore work on a copy of the local database, all 50 tables identical. The live database has one backup since 2026-12-28, made by hand and restored as proof (`docs/railway.md`) | Regular backups, a copy on another computer, and the uploads in the backup | Needs a decision |

## Improvement round, from 2026-12-23

The owner asked to improve the site as far as possible, without publishing anything. All of this is
local only: nothing is on GitHub or the live site. Each row is its own commit, so one can be undone
without the others. In order of what helps buyers and sellers most:

| # | Who | What is weak now | Improvement | Status |
| --- | --- | --- | --- | --- |
| R1 | Buyer | Product photos are few and small, can't be swiped or enlarged. On a computer the photo follows the page and leaves an empty column under it | Up to five photos (480 products have more than one), swipe on a phone, full screen with zoom everywhere. The text fills the space beside or below them | **Done** |
| R2 | Buyer | The price graph makes a 1% change look like a crash. At checkout "Continue" seems to do nothing when the mistake is off screen. Sign-in promises an SMS that never comes. A late order still says "Expected" | Four fixes that were finished earlier but never brought in | **Done** |
| R3 | Buyer | Shoes and clothes have no sizes (1.1) | Choose a size with its own stock. Nothing is chosen for the buyer. The size shows in the cart, order, receipt and packing slip | **Done** |
| R4 | Buyer | No help in choosing a size (1.2) | Size guide for shoes, clothes and jeans: type your foot, chest or waist in cm or inches and it names the size | **Done** |
| R5 | Seller | Sizes can't be added or managed | The size in every seller list, with one product's sizes together. Sizes in the new product form, "Add sizes" for a product that is on sale, a `size` column in the CSV file. A whole product joins a sale at once, found by searching all products instead of the first 25 | **Done** |
| R6 | Buyer | Can't show only products in their size | Size filter for shoes and clothes. Price and sellers on a card are those of the chosen size, and the product opens in it | **Done** |
| R7 | Everyone | The first visit downloads both languages and pages the visitor doesn't open: 342 KB of code, compressed | Half the download: 191 KB of code, and fonts, styles and texts only as needed. First text after 1.7 s instead of 2.6 s on a slow phone (`performance.md`) | **Done** |
| R8 | Buyer | Home shows mostly whiteboard markers, some of them twice | New arrivals take the newest product of every category in turn. No row repeats a product of a row above it | **Done** |
| R9 | Buyer | The Deals page is empty on a day without real deals | Below the deals: smaller price drops (5 to 9%), and on a day with few of both, things well below their printed price, which the page says are not deals | **Done** |
| R10 | Buyer | A seller can leave a paid order lying for ever (2.2) | Every order names the last day on which the seller can send it. The seller is reminded the day before. After that day it is cancelled by itself and the buyer gets everything back. A seller who can't send an order can now say so, with the reason | **Done** |
| R11 | Seller | Payouts don't say what may still come back (2.1) | The page leads with what is ready to pay out. What a buyer can still return is on hold, listed by the day it becomes ready, and every order says why its money waits | **Done** |
| R12 | Both | A dispute has no photos and no visible steps (2.5). A seller can't say "yes, send it back", nor tell their side | Photos with a return or report, private to that order. The seller accepts and says how the item goes back, with a last day, or tells their side of a dispute. Everyone reads the same record with its dates | **Done** |
| R13 | Buyer | A shop's record is hard to judge (2.4) | One number beside every price, on the shop page and for the seller: how many orders went well, with the reasons why the others did not | **Done** |
| R14 | Seller | Selling a product the shop already has needs a CSV file | "Sell this too" on every product page and in the search under "Add a product": a short form with the price, stock and delivery, and for shoes and clothes the stock of each size | **Done** |
| R15 | Seller | Nothing says what a listing lacks (1.5), and the same product can be added twice (1.6) | "To improve" on the products page lists the products the seller added that have fewer than 3 photos, a short description or no Nepali name, each with a button for what to add. While a new product's name is typed, the page asks "Is it one of these?" when the shop has nearly the same name already | **Done** |
| R16 | Buyer | 695 products share 131 Nepali names (1.7): cat food is called "dog food", and a search for "सामसुङ" finds nothing | An own Nepali name for every product, with brand, kind, size and model. The product page shows the English name under it | **Done** |
| R17 | Buyer | Hearts wait for the server (6): a tap does nothing while the list is loading, and a failure says nothing. On the wishlist page a wrong tap can't be taken back | The heart fills at once and goes back with a reason if saving fails. On the wishlist page the card stays, with Undo | **Done** |
| R18 | Admin | Nobody checks every day that the money adds up (5) | Admin → Money check: once a day the shop adds up every order, says if it is right, and names the orders that are wrong | **Done** |
| R19 | Buyer | Reviews don't say if a size fits | A review can say "Small", "True to size" or "Large", and shows the size bought. From three answers on, the product page says so under the sizes, with advice for between two sizes | **Done** |
| R20 | Everyone | Phone photos are often larger than 5 MB and are refused, and sending them costs mobile data. A form can be sent while its photos are still on their way, and then goes without them | The browser makes a photo smaller before it is sent, and the form waits for it | **Done** |
| R21 | Everyone | Without a connection buttons say "Adding…" and pages stay grey for ever, and nothing says why | A strip under the header says that there is no connection and that everything goes on when it is back | **Done** |
| R22 | Everyone | A long form that is refused marks its wrong field, but on a phone that can be a whole screen above the button, so the tap seems to do nothing. Only the checkout address was fixed (R2) | Every form goes to its first wrong field by itself, also when the shop refuses one after sending, such as an SKU that is taken | **Done** |
| R23 | Seller | A mistake in the name, brand, description or MRP of a product could not be corrected after adding it | "Details" on every product the seller added. The English name stays once buyers have reviewed it, so that good reviews can't be moved to another product | **Done** |
| R24 | Buyer | A short word is found inside other words: "dal" finds sandals, "men" finds women's shoes, "ac" finds 213 products and "iphone 5" the iPhone 15 | A word of up to three letters has to be a word of its own | **Done** |
| R25 | Buyer | Nepali words are often spelled in more than one way, and the shop knew one: "जुता", "टोपि", "शर्ट" and "चीनी" found nothing | Words that sound alike count as the same: long and short vowels, श, ष and स, ब and व, nasals, doubled letters | **Done** |
| R26 | Everyone | A demo shop has no past, so sales graphs, shop records, best sellers, payouts and analytics are empty, and nobody sees how they look with real amounts | `make demo-history YES=1` gives the shops twelve weeks of synthetic, finished orders, through the escrow's own rules. No reviews. Only on request, because orders cannot be deleted | **Done** |
| R27 | Seller | With real amounts the overview breaks numbers in two ("10,08,929. / 45"), and long product names are cut after two words, so every line reads "Amazon Basics…" | "Ready to pay out" has a row of its own below desktop width; names may use two lines | **Done** |
| R28 | Seller | The payout history can only be read on the page, 50 lines at a time, and a shop has to copy it for its books | "Download as a file (CSV)" gives every line; the last column adds up to the balance | **Done** |
| R29 | Buyer | An empty cart is a dead end: one line and one button | It also leads to the deals and shows eight products, from what this browser looked at before, or what sells well. Not when saved products follow | **Done** |
| R30 | Buyer | Lines that were put in the cart together ("Buy again", signing in) change places when the quantity of one changes | Every line keeps its place | **Done** |
| R31 | Buyer | A search shows the wrong things first: "tv" wall mounts, "laptop" bags, "mobile" covers among the phones, "टोपी" (cap) belts | What is only that comes before what is made for it, and a word in the product's own name counts more | **Done** |

## Design round, from 2026-12-23

The owner asked for a rating of the whole design (7.5 of 10, 70 page views as guest, buyer, seller,
admin and rider) and then for all of its suggestions, on this computer only. Each row is its own
commit. The navy header, the cream ground, the wording, the checkout steps, the seller comparison
and the price graph were good and stay.

| # | What is weak now | Improvement | Status |
| --- | --- | --- | --- |
| D1 | Some "Real deals" are not the cheapest: 17 of 41 with fresh demo data cost more than another seller's price, delivery included | A drop is only a deal while no other seller has the same thing for less | **Done** |
| D2 | A price means two things: normal cards include delivery, deal and sale cards do not | Every card shows the price with delivery and says so | **Done** |
| D3 | Red on nearly every discount; deal cards lack the category; a short name leaves a hole above the price | The red label from 10%, plain words below that. Every card has the same lines in the same order | **Done** |
| D4 | Snow and other festival particles fall over words, even in the menu | They fall behind the words and cards | **Done** |
| D5 | One order status has two colours; there are four styles of tabs; "My shop" touches the logo on phones | One badge, one style of tabs, some room | **Done** |
| D6 | The last column of the seller's analytics is cut off on a laptop. Cart tick boxes are 20 px and ad dots 28 px | The table fits; 44 px targets | **Done** |
| D7 | 28 text sizes, many almost the same, and 80% of the text is 15 px or smaller | Nine sizes, the smallest 13 px, a test that keeps it so, and larger names, prices and buttons | **Done** |
| D8 | Eight dark grounds on the home page | Navy and two quiet shades of the same family | **Done** |
| D9 | The home page repeats one grid three times and shows little of Nepal; gold is almost gone after the first panel | A wide story about Nepali handicrafts, local and seasonal products first, the promise about the money in gold, the Dhaka pattern in the footer and on empty pages | **Done** |
| D10 | Uneven gaps on the product page; the total three times in the phone's cart | A line and the same room before every section; on phones the bar shows the total and the summary its parts | **Done** |
| D11 | Category pages hide the filters, search shows them; a search lists every category | The same filters at the side on both; only categories that have results | **Done** |

## Trust features, from 2026-12-24

The owner asked for a comparison with real shops (Daraz, Amazon, Flipkart and others) and chose these
five of its 24 ideas, on this computer only. Each row is its own commit.

| # | What real shops have | What is built here | Status |
| --- | --- | --- | --- |
| E1 | Flipkart opens the box with the buyer before the code is given | The buyer opens every parcel with the rider first. "Something is wrong" stops the code, and the parcel goes back | **Done** |
| E2 | "Often bought together" with one button | Up to two things that go with a product, with the total and one button for all. The recommender was no help here: it pairs phones with phones (ADR 0045) | **Done** |
| E3 | Registered name and tax number of every seller | Business name, PAN or VAT number, place and contact on the shop page | **Done** |
| E4 | Guests find an order by its number | A page that finds an order by number and phone, on any device (ADR 0046) | **Done** |
| E5 | A complaint gets a number and an answer date | A complaint page with a number, the last day for the answer and the answer (ADR 0047) | **Done** |

## Festival gifts, from 2026-12-25

The owner asked how the festival look compares with real shops and chose these improvements, on this
computer only. Branch `feat/festival-gifts`. Decision record: ADR 0048. Each row is its own commit.

| # | Work | Status |
| --- | --- | --- |
| G1 | Christmas and New Year as one season, fair days for Lhosar and Eid, the moving layer only close to the day and never on a product page | **Done** |
| G2 | An ornament on the logo in the shop's headers, "Dashain gifts" in the menu | **Done** |
| G3 | Gifts by person and budget from the API | **Done** |
| G4 | A gift page for each festival, with an address to share | **Done** |
| G5 | Real gifts with prices in the banner; help once it is too late | **Done** |
| G6 | "Should arrive before Christmas" on product pages | **Done** |
| G7 | Decision record, requirements, guides and this list | **Done** |

## Bigger screens, from 2026-12-26

The owner found the pages too big on a computer: only 4 products per row. Every page stopped at
1,180 px, so a 1920 px screen stayed 39% empty. Amazon and Hukut show 4 per row at 1366 px and 5 at
1920 px beside their filters. The owner chose a wider page with smaller cards.

| # | What | Status |
|---|---|---|
| W1 | One grid for all product rows, which picks its columns by the room it has | **Done** |
| W2 | Pages with products grow to 1,440 px from a 1536 px screen; pages to read or pay on and staff pages do not | **Done** |
| W3 | Full rows: every page asks for as many products as fill its rows | **Done** |
| W4 | Design rules and this list | **Done** |

Products per row now, before it was 4 everywhere: 5 (laptop) and 6 (big screen) on home, deals,
sales, gifts and shops; 4 and 5 beside the filters. Phones and tablets are unchanged.

## Phone view, from 2026-12-26

The owner asked for the phone view and chose: like a shopping app, the buyer's pages, tested on an
Android phone. Branch `feat/phone-shop`, on this computer only. No database or API change.

| # | What | Status |
|---|---|---|
| M1 | Phone basics: screen edges, taps without delay, no empty strip under the footer | **Done** |
| M2 | One top bar on every page, five tabs at the bottom | **Done** |
| M3 | A page with all categories instead of the drawer | **Done** |
| M4 | Product page: a large photo first, "Buy now" and "Add to cart" always in reach | **Done** |
| M5 | Lists start with products: choices stand in one row to swipe | **Done** |
| M6 | A shorter home page with rows to swipe | **Done** |
| M7 | Cart and checkout: nothing covered, the keyboard says what comes next | **Done** |
| M8 | Design rules, requirement R87, user guide and this list | **Done** |
| | Test in the Android emulator with real Chrome | **Done** 2026-12-27: three flaws found and corrected, see the log |
| | The owner's test on an Android phone | Open |

The home page went from 8.8 to 7.2 screens on a festival day and to 6.3 on an ordinary day (360 × 640
px). The goal was about 6; "Popular right now" alone takes two, and has to keep its eight cards.

## Android app, from 2026-12-27

The owner asked for a buyer app that works from anywhere with the live data, and chose: a file sent to
people, after the phone test and the deploy. ADR 0049, branch `feat/android-app`, on this computer only.

| # | What | Status |
|---|---|---|
| A1 | The phone view in the Android emulator, and what it found | **Done** |
| | The owner's test on an Android phone | Open |
| A2 | The app: `apps/android`, `make android` | **Done** |
| A3 | The website's proof that the app belongs to it | **Done** |
| A4 | The app in the emulator: a throwaway shop, and the live shop without buying | **Done**, again after the deploy of 2026-12-28 |
| A5 | Decision, requirement R88, guides and this list | **Done** |
| A6 | Phone view and proof go live | **Done**, live 2026-12-28 with N8 |
| A7 | Hand over `Cartmandu-1.0.0.apk` | Replaced by N9 |

### A real app with its own screens (N0 to N9)

The owner installed the first app and saw what it is: the website in a window. They chose a real Android
app in Kotlin with the whole buying path and four extras: order messages, Google sign-in, looking
around without internet, and a fingerprint lock. Branch `feat/buyer-app`, on this computer only.

| # | What | Status |
|---|---|---|
| N0 | The local shop is closed to the Wi-Fi again | **Done** |
| N1 | First look: home, categories, search, product. The owner has the APK | **Done**, waits for their opinion |
| N2 | The API takes the app's session in a header, beside the website's cookies | **Done** |
| N3 | Cart, checkout with cash on delivery, sign-in by email and mobile number | **Done** |
| N4 | Orders, wishlist, account, notifications | **Done** |
| N5 | The four extras | **Done**. Order messages and Google sign-in appear when the owner has made the entries at Google (`docs/android.md`) |
| N6 | Tests in CI, the check of the finished APK | **Done**. The CI job runs for the first time with the push |
| N7 | ADR 0051, requirement R89, guides, privacy page | **Done** |
| N8 | Put it live, together with the phone view (A6) | **Done**, live 2026-12-28 |
| N9 | Hand over `Cartmandu-2.0.0.apk` | **Done** 2026-12-28. The owner's test on a real phone is open |

### Closer to a shopping app (V1 to V13)

The owner asked to compare the app with Daraz and similar apps, and approved two rounds from the list in
`docs/app-vs-daraz.md` (57 points). Branch `feat/app-round-2`, on `main` since 2026-12-28. Round 3 of the list waits for the owner's word.

| # | What | Points | Status |
|---|---|---|---|
| V1 | Three faults: lists that jump to the top, pages that shine through, the late photo | 1 to 3, 52 | **Done** |
| V2 | Product page: cart button, choosing a seller, zoom with two fingers | 4, 5, 31, 47, 48, 53 | **Done** |
| V3 | Small movements that answer the finger | 34 to 41, 54 | **Done** |
| V4 | Transitions between pages | 42 to 45 | **Done** |
| V5 | Lists, search and home | 6, 7, 9, 10, 29, 49, 50 | **Done** |
| V6 | Cart, orders and account | 8, 11, 30, 46, 51, 55 | **Done** |
| V7 | Check, and hand over `Cartmandu-2.1.0.apk` | | **Done** 2026-12-28. The owner's test on a real phone is open |
| V8 | Photos from the phone, first with a return or a problem | 15 | **Done** |
| V9 | A seller's shop page | 14 | **Done** |
| V10 | Writing reviews, sorting them, "helpful" | 13 | **Done** |
| V11 | Messages with the seller | 12 | **Done** |
| V12 | Questions, size guide, "Goes well with this" | 16 to 18 | **Done** |
| V13 | ADR 0052, guides, check, and hand over `Cartmandu-2.2.0.apk` | | **Done** 2026-12-28. The owner's test on a real phone is open |

### Pages grow out of what you tap (M1 to M8)

The owner found the change between two pages bad and wanted it smoother, like a morph: when opening a
product, when going back, and on all other pages. Chosen: what you tap grows. Branch `feat/app-page-morph`,
on `main` since 2026-12-28.

| # | What | Status |
|---|---|---|
| M1 | Film the transitions of 2.2.0 and count late pictures | **Done** |
| M2 | One way to grow, for all pages | **Done** |
| M3 | Products: the card becomes the page, the photo stays | **Done** |
| M4 | The navy bar stays still | **Done** |
| M5 | Rows and tiles: orders, categories, shops, banners, account, cart | **Done** |
| M6 | A short glide for pages with nothing to grow from | **Done** |
| M7 | Back into the card, with the arrow and under the finger | **Done** |
| M8 | Check, and hand over `Cartmandu-2.3.0.apk` | **Done** 2026-12-28. The owner's test on a real phone is open |

### The app behaves better (B1 to B6)

The owner asked how the app behaves next to Daraz and Amazon, and approved the five weak points that were
found (29 Dec 2026). Branch `feat/app-behaviour`. On GitHub since 29 Dec 2026, live since 30 Dec 2026. B2 and B4 also change the
server.

| # | What | Status |
|---|---|---|
| B1 | The page of the last time is there at once, and a broken server no longer empties the screen | **Done** |
| B2 | Spelling mistakes: "Showing results for shoes", also on the website. Of 100 mistakes, the first three products were right for 68, now for 99 | **Done** |
| B3 | When Android closes the app, the buyer comes back to the same place in every list, with filters, order, size, search and half-filled forms (never a password or code). Also fixed on the way: the end of a list could load for ever | **Done** |
| B4 | The app says that there is a newer version: once, and then as a note in the account. It begins to help with the version after 2.4.0 | **Done** |
| B5 | The largest text size: no broken words on any page, in both languages. Prices, titles and buttons side by side too | **Done** |
| B6 | Check, and hand over `Cartmandu-2.4.0.apk` | **Done** 2026-12-29. The owner's test on a real phone is open |

### QA report of 2.4.0 (Q1 to Q17)

The owner passed on a test report about 2.4.0 with 17 findings and the advice to hold the release (29 Dec
2026). Every point was first checked in the code. 16 hold up; Q12 is no fault in the code, the live shop only
has an older version. Branch `feat/app-behaviour`. On GitHub since 29 Dec 2026, live since 30 Dec 2026.

| # | Weight | What a buyer meets | Status |
|---|---|---|---|
| Q1 | P0 | A change of the place that can't be priced, and the order goes to the old place | **Done** in the app. The website never had it, now proven by tests |
| Q2 | P1 | After signing in and out, a guest's phone no longer shows the delivery code | **Done**, on the website too: the guest's orders are there again after signing out, with the code. Whoever signs in on that device never sees them. The lookup says where the code is, and leads to the complaints page if the device is gone. With the live server as it is, the app alone brings them back, but only until the guest puts something new in the cart; a deploy closes that gap |
| Q3 | P1 | The cart shows the seller's own fee and cash on delivery, not those of the chosen district | **Done**, on the website too. Page, cart and checkout ask the same for a district, and the cart lets you change it. Cards, which can't know, say "with local delivery" and no longer promise cash |
| Q4 | P1 | "Buy now" leads to a checkout where nothing can be paid with | **Done.** In the app the product page, the cart and the last look say why there is no cash on delivery, right above the button, with the next step (collect it at a counter, a seller who takes cash, sign in or change what the deposit is for). On the website the last look does |
| Q5 | P1 | Old delivery days stay after a change of the district without internet | **Done.** Days, fee and cash are shown for the chosen district only, on whichever page it was chosen. "Buy now" waits until the shop has confirmed them. The product page of the website no longer shows the seller's own days while the chosen district is being checked |
| Q6 | P1 | An order for a pickup counter says that a rider is at the door | **Done**, on the website too: "Ready for collection" everywhere, with the counter, its hours and the cash due first, and how to check the parcel there before giving the code. The receipt names the counter, and the seller's packing slip no longer carries the buyer's home address. The list and the lookup need a new field from the server; until a deploy the app says a neutral "Arrived" there |
| Q7 | P2 | Counters far away look like the ones nearby | **Done**, on the website too: counters of the buyer's district first, the others behind a tap with a search, and the chosen counter leads the last look and stands above the button. |
| Q8 | P2 | "Rs. 50 less" at a counter where nothing is saved | **Done**, on the website too: each counter says its fee and the exact difference to the door. |
| Q9 | P2 | The large order number doesn't work for tracking | **Done**, on the website too: only numbers that can be tracked are shown after ordering, each with "Copy". Half a number is caught on the page, and no longer uses up one of the five tries on the server (that part needs a deploy) |
| Q10 | P2 | Gift and cash words that don't fit how the order is paid | **Done**, on the website too: gift, payment and next steps follow the place, the payer and whether cash is possible. |
| Q11 | P2 | "Send code" and "Forgot password" on a demo that sends nothing | **Done.** `/site/policies` says whether codes and links reach anybody (`phone_sign_in`, `password_reset`). Where they don't, app and website offer no mobile number, and "Forgot password?" says what helps instead: a new account, an order without one, or Google. Where they do, the app says that the website opens, and it opens on the right page. With today's live server the app hides both; the website needs a deploy |
| Q12 | P2 | "shose" is not corrected in the signed app | No fault in the code. Needs a deploy |
| Q13 | P2 | The saved address silently wins over the chosen district | **Done**, on the website too: a saved address elsewhere has to be tapped first and the last look names both districts and both fees. In the app, what a guest typed also stays the place after signing in |
| Q14 | P2 | The seller's last day to send overlaps the promised arrival | **Done**, on the website too. The deadline is unchanged; the order page says that a parcel sent only on that day also comes later. When the promised days can't be kept any more, the buyer reads the new ones and why ("Now expected …"), on the order page and in the lookup. The new days need a deploy, the sentence works with the live server |
| Q15 | P2 | District names stay English in Nepali | **Done**, on the website too. The app's list shows both names and finds a district in Nepali or English, also with other usual spellings |
| Q16 | P3 | Delivery days and cash are missing when sellers are compared | **Done**, on the website too: every seller's row says the days and whether cash is taken in the chosen district. Sellers with nothing left stand last, and the size stays chosen |
| Q17 | P3 | A product page that waits doesn't say what for | **Done.** After a short wait it says that price, delivery and stock are being checked, above buttons that stay where they are. If it fails it can be tried again |

### Updates inside the app (U1 to U6)

The owner asked whether an update can go straight to the app, for free, and approved the plan (29 Dec 2026).
Decision: ADR 0053. Branch `feat/app-updates`, live since 2026-12-30.

| # | What | Status |
|---|---|---|
| U1 | The signed app goes online with the shop; packing stops if it is missing or the wrong one | **Done** |
| U2 | The app fetches the file from the shop and hands it to Android | **Done** |
| U3 | "Update now" under Account, Help and about this app, and on the page "This app is too old" | **Done** |
| U4 | The two permissions it needs, with the reason | **Done** |
| U5 | The website's page `/app`, "Get the app", linked in the footer | **Done** |
| U6 | Check, write it down, and hand over `Cartmandu-2.6.0.apk` | **Done** 2026-12-29. The owner's test on a real phone is open |
| | Push and deploy | **Done** 2026-12-30 |
| | Register at Google as a hobby or student developer (free, up to 50 devices) | Open, only the owner can |

### New category page (C1 to C5)

The owner sent a picture of a category page with icons, tiles and numbers, and asked for it in the app and on the
website, with the deals on the right. Plan approved 30 Dec 2026. Branch `feat/category-page` on top of
`feat/app-updates`, live since 2026-12-30.

| # | What | Status |
|---|---|---|
| C1 | The server says how many products each category has (`product_count`) | **Done** |
| C2 | An icon for all 66 categories and short names in both languages, one source for website and app | **Done** |
| C3 | The page in the app | **Done** |
| C4 | The page on the website | **Done** |
| C5 | Check, write it down, and hand over `Cartmandu-2.7.0.apk` | **Done** 2026-12-30. The owner's test on a real phone is open |
| | Push and deploy, together with 2.6.0 | **Done** 2026-12-30 |

## Before the final report, from 2026-12-30

Six open points from the owner. Nothing here is live yet; new photos reach the live shop only with a deploy.

| # | Work | Status |
| --- | --- | --- |
| F1 | Older documents brought up to date with the Android app and the finished payments code | **Done** 2026-12-30 |
| F2 | ML results with their limits, in the report and on a slide | **Done** 2026-12-30 |
| F3 | Every own photo looked at beside its name; wrong ones replaced; the shop can use the owner's own photos | **Done** 2026-12-30, except three. All 195 photos were looked at; 12 were replaced. The washing machine (P0040), the Castrol oil (P0169) and the kalo topi (P0186) wait for the owner's photos (`make own-photos`). The sunglasses (P0148) carry no brand, but are squarer than a real Wayfarer |
| F4 | eSewa and Khalti: paid, failed, refund ([record](payment-demo.md)) | **Partly**: simulated cases and "server away" done. Real sandbox payments wait for eSewa's server and the owner's Khalti key |
| F5 | Test on a real phone ([checklist](phone-test.md)) | Partly done 2026-12-30 on an OPPO with Android 16: 12 of 20 points done, 3 partly, 5 open. Two small faults found and fixed; the fixes are in version 2.7.1 |
| F6 | Usability kit: consent, script, result sheet, tasks for the app ([page](usability.md)); questionnaire ready for a form | **Done** 2026-12-30 |
| F7 | Results of the sessions, and fixes for what stopped people | Open: needs 3 to 5 people |

## Women, Men and Kids, from 2026-12-31

Branch `feat/women-men-kids`. Live since 2026-12-31 with version 2.8.0 of the app, and on GitHub main.

| # | Work | Status |
| --- | --- | --- |
| K1 | New category Kids' Fashion (girls, boys, babies, shoes) and 64 products: 40 for kids, 12 for men, 12 for women. 759 products in all | **Done** 2026-12-31 (`39d7e3c`) |
| K2 | A photo for each, compared with its name by eye; no recognisable children | **Done** 2026-12-31 (`39d7e3c`). 10 downloads still have to be reported to Unsplash |
| K3 | Children's sizes: clothes by age with a filter, shoes in centimetres | **Done** 2026-12-31 (`28b431c`) |
| K4 | Website: three photo tiles on the home page, Kids in the header row and footer, "See also" between kids and toys | **Done** 2026-12-31 (`c0274e2`) |
| K5 | The same in the Android app | **Done** 2026-12-31 (`6d6f6cd`) |
| K6 | A deploy adds new products to the running shop and changes nothing else ([ADR 0054](adr/0054-a-deploy-adds-new-products.md)) | **Done** 2026-12-31 (`8839771`). Tried on a restored copy of the live database |
| K7 | Children's sizes in Nepali: "१–२ वर्ष", "६–९ महिना", wherever a size is shown, in the website and the app. Links, filters and orders keep the stored name, and a seller can type either | **Done** 2026-12-31 |
| K8 | Category page on a phone: an arrow and a fading edge where more parts are hidden, in the website and the app | **Done** 2026-12-31 |
| K9 | Laptop: photo and word of the three tiles are on the first screen at 1366×768 | **Done** 2026-12-31 |
| K10 | Recommender 1.1.0, trained on all 759 products | **Done** 2026-12-31, live too |

Good to know: app 2.7.2 shows Kids' Fashion with a box as its icon and a wrong UK size for children's shoes until it is
updated. The review and forecast models are not trained again; their results were made with 695 products. Not included:
watches, bags and jewellery sorted by women and men, and gift ideas for children on the festival pages.

## Review of 31 December (X1 to X11)

On GitHub `main`; website and backend are live since 2027-01-01. App 2.8.1 is built and handed to the owner for a test
on their phone; the shop still offers 2.8.0.

| # | Point of the review | Status |
| --- | --- | --- |
| X1 | Password recovery is unavailable | **Built** 2027-01-01, live but switched off. The link goes out through Resend, on the owner's domain, and only the link ([ADR 0055](adr/0055-real-emails-for-a-new-password.md)). Needs the owner's checked domain and key at Railway ([steps](railway.md#emails-for-a-new-password)) |
| X2 | A lowest price above the highest is accepted | **Done** 2026-12-31. Website and app say what is wrong and keep the filters open. In the app also for a price that is no number |
| X3 | "kids" finds 8 products | **Done** 2026-12-31. It finds 79, all 40 of Kids' Fashion first. The same for boys, girls, women and men, in three spellings ([ADR 0004](adr/0004-search.md)) |
| X4 | An empty Kids list recommends a khukuri | **Done** 2026-12-31. "More in Kids' Fashion". The app never showed products there |
| X5 | Guests can't manage their orders on another device | **Waits for the owner.** `/track` only shows an order, on purpose ([ADR 0046](adr/0046-guests-find-an-order.md)). Idea: a link or QR code, made on the old phone, valid once and for minutes |
| X6 | Payment and receipts in the app need the website | **Partly done** 2026-12-31. Receipt and gift slip are in the app, with print and PDF; links to the website go through its sign-in. Paying online stays on the website: it can't be tested without the Khalti key (F2) |
| X7 | "jhola" and "झोला" rank differently | **Done** 2026-12-31. The same products in the same order |
| X8 | "rice" also finds rice cookers | **Done** 2026-12-31. Only when "rice" is searched alone; "rice cooker" finds them |
| X9 | Google sign-in mixes languages | **Can't be fixed here.** The button follows the shop. Google's own window follows the browser or Google account ([ADR 0012](adr/0012-sign-in-with-google.md)) |
| X10 | "boys shoes" shows a girls' pair, "girls shoes" finds one | **Done** 2027-01-01. 7 and 8 children's shoes, in three spellings; names for that child first ([ADR 0004](adr/0004-search.md)) |
| X11 | A shared link skips the price check | **Done** 2027-01-01. The page says what is wrong and shows the products without the price range. What is no price is ignored. Website only: the app doesn't read prices from links |

## Log

- **2027-01-01, app 2.8.1 built, and the work is on GitHub.** `main` is at the live version, and the checks there passed.
  - 2.8.1 (number 15) has the receipt and the gift slip, the price check and links to the website through its sign-in.
  - In the emulator: the signed 2.8.1 installs over the signed 2.8.0. In the test build the buyer stayed signed in, and the
    receipt, the gift slip (without prices) and Android's print page opened. Not tried: a real phone, a real printer.
  - 553 app tests pass. Before that a run failed twice: build and tests together filled their memory box, and with the
    test shop running beside them one test waited too long. That test then passed in four runs on its own.
  - Emails for a new password (X1): the owner's domain is verified, a test email reached their inbox, and the settings are
    saved at Railway. They need a new deployment, and Railway has paused those on trial plans
    ([what that means](railway.md#when-railway-pauses-deployments)).
- **2027-01-01, website and backend of the review are live (X1 to X4, X7, X8, X10, X11).** Commit `501e0fa`, service `web`
  only. Not pushed to GitHub. No new app: the file on the shop is 2.8.0, the same as before.
  - Backup of the live database first, restored once. After the deploy all 52 tables have the same number of rows.
  - First deploy since Railway stopped reading `railway.toml`: it built with our Dockerfile, and migration and health
    check ran from the saved settings.
  - Looked at on the live shop, without changing anything: nine searches, two links with prices, home page in both languages.
  - Checks: 2,059 API, 1,243 web, 109 ML, 553 app and 31 end-to-end tests, lint and types. Memory at most 47%.
- **2027-01-01, real emails for a new password (X1).** Branch `feat/review-of-280`, not pushed.
  - The owner chose Resend with a domain they have there, and only the reset link by email.
  - Tried on a real server with a pretend Resend that takes 3 seconds: the answer took 0.014 s for an account and 0.008 s
    for an unknown address; the link from the email set the new password.
  - Checks: 2,041 API, 1,233 web, 109 ML, 553 app and 31 end-to-end tests, lint and types.
  - A test of the price check (X2) failed now and then: the form moved the focus twice. It does so once now.
  - Not tried: a real email. That needs the owner's key.
- **2026-12-31, review of nine points (X1 to X9).** Branch `feat/review-of-280`, not pushed.
  - Six fixed or partly fixed, one can't be fixed by the shop, two wait for a decision of the owner.
  - Checks: 2,019 API, 1,231 web, 109 ML, 553 app and 31 end-to-end tests, lint and types.
  - Looked at: website at 390 and 1366 px, app in the emulator, in English and Nepali. Not tried: a real phone or printer.
  - Work on this computer now stays under 85% of its memory; the highest was 68%.
- **2026-12-31, review of 2.8.0 before the push to GitHub.** No blockers and no secrets. Fixed, but not live before the next
  deploy and app version:
  - A deploy could give new listings to a seller whom an admin had rejected or switched off. The live shop has no such seller.
  - "२-३ वर्षहरू" became half English as a size name; now it stays as typed. The preview of a seller's CSV file names
    children's sizes in Nepali.
  - App: TalkBack stopped at the arrows beside the subcategories, which have no name.
  - Checks: 1,978 API, 1,224 web, 109 ML, 543 app and 31 end-to-end tests, lint and types.
- **2026-12-31, version 2.8.0 is live (K1 to K10).** Commit `c425d09`, website and ML service.
  - Backup of the live database first, restored once: every table had the same number of rows.
  - The deploy added 64 products, 5 categories and 502 offers. The 1,896 offers, 2 orders and 23 accounts from before are
    unchanged.
  - The app file on the shop is the one built here. The live shop answers with recommender 1.1.0 for new products.
  - The smoke test stopped with a broken pipe, because the deploy step now prints one line more. The script is fixed.
  - Not tried: the update from 2.7.2 on a phone.
- **2026-12-31, four points from a review of these sections (K7 to K10).** Live, see above. Branch `feat/women-men-kids`.
  - Children's sizes are Nepali in the Nepali shop, also in the filter, cart, orders and seller pages.
  - A row of subcategories that runs off the screen has an arrow and a fading edge.
  - At 1366×768 the words Women, Men and Kids stood at 801 to 845px, below the screen; now at 661 to 705px.
  - Recommender 1.1.0 knows all 759 products. Each of the 64 new ones gets recommendations from its own main category.
    Precision at 10 is 0.0780 against 0.0720 for the fallback (synthetic data).
  - Checks: 1,974 API, 1,223 web, 109 ML, 543 app and 31 end-to-end tests, lint and types. Looked at in the browser and
    in the emulator. Not tried: a real phone.
- **2026-12-31, sections for women, men and kids (K1 to K6).** Branch `feat/women-men-kids`.
  - Added to a restored copy of the live database: 64 products, 5 categories, 502 offers. No present offer, order or
    account changed, and a second run changed nothing.
  - Found on the way: with one or two of the three categories hidden, the remaining tile filled the whole width. Fixed in
    the app and on the website.
  - The recommendation model didn't know the new products yet (it does since K10).
  - Checks: 1,972 API, 1,217 web, 108 ML, 541 app and 28 end-to-end tests, lint and types. Looked at on phone and computer
    in both languages, and in the emulator with large text. Not tried: a real phone.
- **2026-12-30, the shop has a new address: `cartmandu.up.railway.app`, with version 2.7.2 of the app.** Commit `1a06508`,
  all seven CI jobs green. Railway gives one free address per service, so the old one
  (`web-production-dbe50a69.up.railway.app`) answers 404 since then. `PUBLIC_ORIGIN` at Railway is changed too. Apps up to
  2.7.1 have the old address built in: they need version 2.7.2 installed by hand once. Looked at on the live shop: the main
  pages, the sitemap and the app file. Not tried: 2.7.2 on a phone, and a sign-in with Google on the new address.
- **2026-12-30, version 2.7.1 is live.** Commit `3a9c21d`, all seven CI jobs green; only `web` was deployed. No migration.
  The live database was saved first and the copy restored: all 52 tables have the same number of rows. Looked at on the live
  shop: the main pages open, the 12 new photos are shown, and the app file is the one that was built. Not tried: the update
  from 2.7.0 to 2.7.1 on a phone.
- **2026-12-30, evidence for the final report (F1 to F6), with version 2.7.1 of the app.** Branch `docs/final-evidence`.
  - The app's first run on a real phone found two small faults: the message "Cannot reach the server" stayed at
    checkout after the connection was back, and the Categories page lost its place when Android had closed the app.
    Both are fixed with tests that failed first, and were repeated in the emulator.
  - 12 product photos replaced: a wrong thing, or another brand's name on it. The owner's own photos can be used now.
  - A second reading of the documents found statements that were out of date ("not deployed") or explained wrongly
    (why the training data is synthetic). Corrected.
  - Every usability task was tried once on a throwaway shop, to see that it can be done (no participant, no result). Two
    confirmations were missing and are there now: for a seller after a refund, a rejection or a case sent to Cartmandu,
    and for a rider after a new delivery code. `make sessions` prepares the orders the tasks need, and task texts that
    gave the answer away were reworded.
  - Open: usability sessions, questionnaire, completed sandbox payments, five points on the phone.

- **2026-12-30, versions 2.4.0 to 2.7.0 are live.** Commit `0814ca2`, all seven CI jobs green, Railway deployment
  27022bbf (only `web`; `ml` unchanged). The entries below, down to the one on `e46455e`, went live with it.
  - No migration. The live database was saved first, and the copy was restored: all 52 tables have the same
    number of rows. The new version's start step ran on that copy and changed no price, stock or row.
  - The update inside the app works with the live shop: a phone (emulator, Android 17) with 2.6.0 showed "New
    version" on the account page, asked once for the permission and installed 2.7.0 by itself.
  - The live file is the same as the one that was handed over. The category page shows its numbers, on the website
    too. Read only: no order, account or message was made on the live shop.
  - Not tested: a real phone.
- **2026-12-30, a new category page: version 2.7.0, not pushed, not deployed.** The page was two lists of words. Now
  it has a column of icons with short names, and beside it tiles that say how many products are in each part, and
  the newest products of the category (C1 to C5 above, R92; the look is in `DESIGN.md`, Phones). The app and the
  website have the same page.
  - The numbers come from the shop's own lists: a test compares each number with the length of the list that it
    leads to. The list of categories took 1.1 ms before and 1.9 ms now (median, on this computer).
  - They need a deploy. Until then the app shows the parts in the shop's order and "See all" without a number.
  - Found on the way, and older than this page: when a link had opened Categories or Orders in the app, a tap on Home
    did nothing. It leads home now.
  - The website's page is no longer in the first download. It comes in the background, like sign-in and orders.
  - On a computer the icons stand beside the names, not above them, so that nearly all fit on the screen.
  - Looked at in the emulator and in a browser from 320 to 1920 px, in both languages and with the largest text.
  - Not tested: a real phone, and the new website page on the live shop.
  - Suites: 1,938 API, 1,201 web, 532 app, 107 ML and 28 end-to-end tests pass, and lint.
    The live package was built with the app inside and tested as a container. The signed 2.7.0 installs over
    2.6.0, keeps its settings and shows the live shop, without numbers as expected.
- **2026-12-29, updates inside the app: version 2.6.0, not pushed, not deployed.** Until now the app only said
  that there is a new version, and the owner sent the file around. Now the shop carries the file, and the app
  brings and installs it with one tap (U1 to U6 above, ADR 0053). Whoever has 2.5.1 or older installs one more
  file by hand, from the new page `/app`.
  - Tried by hand with signed test builds and a throwaway shop on Android 11 and Android 17: updates with and
    without the permission, a line that breaks off, a missing file, "Cancel", a file with a stranger's key and
    an older one. The wrong files were refused, and after the updates sign-in and cart were still there. Android
    11 closes the app when the permission is switched on; it opens again on the same page.
  - Found on the way: the page "This app is too old" had dark words on the navy window and could not be read.
    It was so in the versions before, too, but no shop has ever called an app too old.
  - The website's steps now say what Android 17 does: after the permission the file has to be opened once more.
  - Not tested: a real phone, Android 12 to 16, and an update from the live shop, which needs the deploy.
  - Suites: 1,932 API, 1,185 web, 509 app, 107 ML and 27 end-to-end tests pass, and lint. The live package was
    built with the app inside and tested as a container, where the file was downloaded once. The signed 2.6.0
    installs over 2.5.1 and shows the live shop.
- **2026-12-29, a last check for bugs before the push: version 2.5.1.** The owner asked for the check and said
  yes to the push to `main`. The deploy is not part of it. Everything since 2.3.0 was reviewed once more, and three faults were found.
  Each has tests that failed first.
  - **Cash in a far district (app).** Where one seller takes cash and another doesn't, the page of a product could
    name a seller who takes none at this door, or say that there is no cash there at all. It now looks at the
    chosen district for every seller.
  - **A parcel that came back** and has to be sent again was said to have "not left yet" (app and website).
  - **A forgotten password while the shop doesn't answer.** The page then said that this is a demo without emails.
    The website now asks to try again, and the app opens the website (app and website).
  - Suites: 1,174 web and 490 app tests pass. 1,925 API and 27 end-to-end tests were run again as well.
- **2026-12-29, QA report of 2.4.0 worked off: version 2.5.0, not pushed, not deployed.** 16 of the 17 points
  were true and are fixed (Q1 to Q17 above); Q12 is only a missing deploy. The report's advice to hold 2.4.0
  was right: Q1 was in every version of the app since 2.0.0.
  - **Already works with today's live server:** Q1, Q3 to Q5, Q7, Q8, Q10, Q11, Q13 and Q15 to Q17 in the app. **Needs a deploy:**
    everything on the website, Q12, the lasting half of Q2, "Ready for collection" in the list and the
    lookup (Q6), the number checked before a try is used up (Q9), the new days (Q14).
  - **Found on the way:** the seller's packing slip showed the home address for an order that goes to a counter
    (fixed). A late answer could take the guest's key away right after signing out, so the delivery code was
    gone again. The complete run found it: one test failed once in three runs. A test that forces that order
    of events failed before the fix and passes since. Nepali endings stood apart from the names of the districts.
  - All suites: 1,925 API, 1,172 web, 107 ML, 486 app and 27 end-to-end tests pass, with lint, types, the API
    contract and the production build of the website.
  - By hand in the emulator with a throwaway shop, set up like the live demo: district changed without a connection,
    no cash in Jumla, counters with their fees, the counter changed without a connection (the order waits),
    the order to the new counter, a late order with its new days, ready for collection, signed in and out,
    the guest's code there again, and Nepali with large text.
  - The signed 2.5.0 was put over 2.4.0 and kept its data; on the live shop it was only looked at.
  - Open: a real phone. Small: a guest who has an order open, signs in and goes back to "Orders" reads "We could
    not find that order" with a button to all orders, because it isn't the account's.
- **2026-12-29, the app behaves better: version 2.4.0 (B1 to B6), not pushed, not deployed.** The owner asked
  how the app behaves beside Daraz and Amazon, and approved the five weak points that were found (part 9 of
  `docs/app-vs-daraz.md`). Most of it works with the live shop as it is. Spelling (B2) and the hint about a
  new version (B4) also change the server, so they need a deploy.
  - **The last page at once.** With every answer three seconds late, Home and a list stood there without grey
    boxes. With a broken or a stuck server the page of the last time is there within about a second, and a
    strip says that the shop doesn't answer. Before, it was an error page or half a minute of boxes.
  - **Spelling.** Of 100 mistakes, the first three products were right for 68, now for 99, and no page stays
    empty (10 before). A search with a mistake takes 118 ms instead of 82.
  - **Closed by Android.** Far down in a filtered list with a product open, the app was ended the way Android
    does it: same product, and behind it the same place, order and filter. A last look at everything a buyer
    can set found four things that still got lost: the chosen delivery address (the usual one quietly
    took its place), photos already added to a review or a return, an order found by its number, and what was
    unticked under "Goes well with this". All four stay now. Tried by hand as well, with the app really ended
    each time: the first three with a throwaway shop, the last one with the signed app on the live shop. Of
    two photos, one was added before and one after, and both arrived with the return.
  - **The next person at the phone** gets nothing of the last one. Two gaps, each found with a test that failed
    first. After somebody else had tapped "Sign out" on the lock page and signed in, half a review was still
    there, and so was the address typed at the checkout, as soon as that person had something in the cart.
    The review was also tried by hand.
  - **Largest text.** A test draws every page with doubled text and fails when a line ends inside a word.
    Looked at on the test phone too: there the number on the cart hid the cart, so it now stays small.
  - All suites: 1,887 API, 1,120 web, 107 ML, 386 app and 27 end-to-end tests pass, with lint, types, the API
    contract and the production build of the website.
  - Found and corrected on the way: the end of a list could load for ever; the page with the deals could
    crash right after a price had changed; new messages were not always scrolled into view.
  - Two app tests failed once each although the app was right. They tapped before the page was ready: one hit
    a box that had moved out of view, one left a product before it had come. Both now wait, and the whole
    app suite then passed three times in a row on a busy computer.
  - Measured in the emulator with the live shop, 2.4.0 (and 2.3.0): a cold start 250 and 254 ms (263 and 265),
    memory with a product open 63 to 65 MB (64 to 68), late pictures while scrolling 3 to 4 % (6 to 13 %), the
    file 3.36 MB (3.33). Measured once or twice each, so this only says that nothing got worse. Starts count
    only in a freshly started emulator: with every start it takes more memory, and a longer series ended in a
    crash of the emulator.
  - Not seen: a real phone. The signed 2.4.0 was put over 2.3.0 and kept its data; on the live shop it was
    only looked at.
- **2026-12-28, versions 2.1.0 to 2.3.0 of the app go to `main`, with a new README.** The owner asked for a
  test of everything new, the push, the deploy and the README.
  - All suites were run again: 1,832 API, 1,118 web, 107 ML, 329 app and 27 end-to-end tests pass, with
    lint, types and the API contract.
  - By hand in the emulator with a throwaway shop: size guide, cart line swiped away and back with "Undo",
    a message and its answer, a question, a review and a return with a photo, "Goes well with this", an
    order with cash on delivery, still signed in after a restart, Nepali, no internet and back, and the
    pages growing, also with the slow Back gesture. The signed 2.3.0 was opened with the live shop, only
    to look.
  - No new deploy at Railway: nothing that runs there has changed since `e46455e`. The website built from
    this branch has the same file names, made from the contents, as the live one. A deploy would only have
    removed photos that visitors uploaded (I5).
  - The first CI run failed on one app test, "without internet the number stays as it is". An answer that was
    on its way before the connection was cut arrived after it. For 15 ms the app was right to think that the
    shop was there, and the test looked in that moment. The app is unchanged; this test and one like it now
    wait for what they check.
  - Still open: a real phone.
- **2026-12-28, pages grow out of what you tap: version 2.3.0 (M1 to M8), not pushed, not deployed.** The
  owner found the change between two pages bad. No server change: it works with the live shop as it is.
  329 app tests pass (320 before), with lint and style.
  - A card, row or tile grows into its page and the page goes back into it: with the arrow, under the finger,
    and when Back is pressed in the middle. Pages with nothing to grow from glide a tenth of the screen. The
    navy bar stays still, and the words of two pages are never on top of each other. Tabs, the search and the
    large photo are as before.
  - The library's own "shared bounds" were tried first. When a page took long to build, words and ground ran
    ahead of the box. Now one number says how far a page is, and everything follows from it.
  - Found by looking, not by a test: "Search Cartmandu" stood in the bar twice for a moment; products opened
    from the cart began grey although the row has the photo; right after installing, Back led over an empty
    screen once. All three corrected, each with a test that failed before.
  - Measured in the emulator with the live shop, 2.2.0 and 2.3.0 in turn: one picture is skipped at the start
    of a movement in both, while the page is built, and next to none on the way. Cold start 208 and 213 ms,
    late frames while scrolling about 3 % in both, memory on a product page 70 to 77 MB and 65 to 71 MB,
    the file 3.33 MB in both.
  - Seen in films, picture by picture: products, categories, orders, shops, banner, shortcuts, account, cart;
    a slow swipe and one taken back; larger text, Nepali, sideways, no internet, "Remove animations", and the
    update over 2.2.0 with its data kept. Not seen: a real phone. How fast it feels in the hand is one number
    (`STIFFNESS` in `Pages.kt`).
  - One test failed once and then passed every time ("without internet the number stays as it is"). The
    cause was found later that day: see the entry above.
- **2026-12-28, buying matters stay in the app: version 2.2.0 (V8 to V13), not pushed, not deployed.** All
  points of round 2 in `docs/app-vs-daraz.md` (12 to 18), ADR 0052. No server change: it works with the live
  shop as it is. 320 app tests pass (264 before), with lint and style.
  - New in the app: photos with a return or a problem, a seller's shop page, writing reviews with photos,
    messages, questions, the size guide and "Goes well with this".
  - Went both ways with a throwaway shop in the emulator: a return with photos, a review with a photo, a
    message, a question. Each reached the seller, and the answers came back into the app.
  - Found by looking, not by a test: reporting a message said "Cannot reach the server" although the report
    had arrived. The server answers "done" with the word null there; the tests' own server did not. Both
    corrected.
  - The server sends nothing to the phone when a seller answers a message. The app shows a number on Account,
    and an open conversation asks every 15 seconds.
  - The cards on a shop's page show the best price of all sellers, as on the website.
  - Measured in the emulator with the live shop, 2.1.0 and 2.2.0 in turn: cold start 289 and 321 ms before,
    256 and 257 ms now (middle of seven, twice); late frames while scrolling 2 to 13 % and 2 to 4 %; memory
    on a product page 63 to 68 MB and 65 to 70 MB; the file 3.25 MB and 3.33 MB.
  - Seen: the slow Back gesture on the new pages, "Remove animations", large text, Nepali, no internet, and
    the update over 2.1.0 with its data kept. Not seen: a real phone.
- **2026-12-28, the app is closer to a shopping app: version 2.1.0 (V1 to V7), not pushed, not deployed.** All
  points of round 1 in `docs/app-vs-daraz.md`. No server change: it works with the live shop as it is.
  264 app tests pass (207 before), with lint and style.
  - Found on the way: the app crashed at the start when a build without Firebase's settings followed one with
    them. Corrected in the app.
  - A message such as "Added to your cart" lay on the checkout button in the Cart tab for a few seconds. It
    now stands above it.
  - "With free delivery" stands alone only once a district is chosen. Before that it says "in the seller's
    area", because a seller's own fee counts only there.
  - "Recently viewed" fills with what is looked at from this version on, and shows no prices, which may have
    changed.
  - "On the way", "Delivered", "Return requested" and "Cancelled" each ask for one status, because the server
    takes one. A confirmed order that has not left yet is under "All".
  - Measured in the emulator with the live shop, the two versions in turn: cold start 200 to 278 ms before,
    220 to 292 ms now; late frames while scrolling 3.3 % and 3.5 %; memory on a product page 59 to 78 MB
    before, 63 to 73 MB now; the file 3.18 MB before, 3.25 MB now. The differences lie within the spread.
  - Seen in the emulator: every movement picture by picture, the slow Back gesture, "Remove animations", large
    text, Nepali, no internet. Not seen: a real phone, and going back from the second photo of a product.
- **2026-12-28, the Android app and the phone view are live (N8, N9).** Commit `e46455e`, all seven CI jobs
  green.
  - First a backup of the live database, the first it ever had. Restored into a throwaway database, all 52
    tables had the same number of rows, and the new migration ran on that copy.
  - The first CI run failed: the phone test looked for product photos, which are not in Git. The test now
    finds a product by its link.
  - Going back is tested: the version before starts on the changed database when its package holds the new
    migration file.
  - Checked live by looking only: nine pages on phone and computer size, the server log, and the app in the
    emulator without Chrome. Not checked by us on the live site: creating an account and ordering.
  - Android confirmed the shop's links for the app about ten minutes after the deploy, so product links open
    in the app.
  - "Continue with Google" is on in the app: the owner made the Android entry at Google, and `GOOGLE_ANDROID`
    is `true` at Railway. In the emulator the button opens Google's page. A complete sign-in with a real
    account is open.
  - Order messages wait for the owner's Firebase project (`docs/android.md`).
- **2026-12-28, the app is complete on this computer (N5 to N7), not deployed.** 207 app tests, 1,832 API
  tests and 1,117 web tests pass. So do the
  27 end-to-end tests.
  - Measured with the release build and the live shop's products in the emulator: 3.1 MB (3.5 MB with
    Firebase's settings), first picture after 0.2 to 0.4 seconds, 68 MB of memory on average while
    scrolling. The goals were under 10 MB and under 150 MB.
  - Different from the plan: the phone's number for messages is a column of the session instead of a table
    of its own, so messages end with the session (migration `e3a5c7d9f1b4`). Messages are off until the
    buyer turns them on, and follow the same choices as emails. The app offers them after an order.
  - The lock is a gate in front of account and orders, not a second encryption.
  - Found and fixed: an answer that came late could bring the name back after signing out; an old number
    of unread news could replace a newer one; large text cut "Categories" and broke "EN" in two; screen
    readers heard "Close sheet" in English in the Nepali app.
  - Tried in the emulator with Chrome switched off: a message while the app is closed, handed over inside
    the test phone; the lock with a wrong and the right finger; reading without internet.
  - Not tested, because it needs the owner's entries or a real phone: a message that really comes through
    Google, and signing in with Google.
  - For the deploy: one new column. Older code runs with it, but going back needs
    `alembic downgrade d2f4b6c8e0a3` first.

- **2026-12-27, orders, wishlist and account in the app (N4), not deployed.** 156 app tests pass.
  - In the app now: order list and progress, delivery code, cancel, return, buy again, finding an order
    by its number; wishlist; notifications, name and number, password, addresses, settings, licences.
  - Different from the plan: a return or a problem can be reported in the app itself, in words and
    without photos, because a guest's order from the app cannot be opened on the website.
  - Looked at afterwards in the emulator: the account pages, forms and licences, also in Nepali and with
    large text.

- **2026-12-27, the app sells (N1 to N3), not deployed.** 1,804 API tests and 89 app tests pass. In the
  emulator, against a throwaway shop: an order as a guest, a new account by mobile number, an order with
  a pickup point, in English and in Nepali with large text.
  - Found on the way, and fixed on the website too: with "Collect from a pickup point" chosen but no
    point picked, the order went to the door.
  - A link did not open its page when Android had closed the app in the background.
- **2026-12-27, the phone view in the emulator and the Android app (A1 to A5), not deployed.**
  1,782 API tests, 1,100 web tests, 107 ML tests and 27 end-to-end tests pass.
  - Real Chrome for Android found what computers do not show: the keyboard's "next" key sent the address
    form instead of going to the next field (a mistake from M7); on a phone held sideways the cart's
    number covered the word "Cart"; and an empty round choice had a square around it.
  - Signing in with email did not survive closing the app, because "Keep me signed in on this device"
    starts unticked. In the app it now starts ticked.
  - The app is 228 KB, asks for no permission and holds nothing secret. In the emulator: a purchase with
    cash on delivery, signing in, a photo from the gallery, closing and reopening, a link that opens the
    app, and no internet.
  - Until the deploy the app shows an address bar over the live shop. Not tested yet: a real phone, and
    signing in with Google inside the app.
- **2026-12-26, M1 to M8, not deployed.** 1,781 API tests, 1,096 web tests, 107 ML tests and 26 end-to-end
  tests pass. The new `tests/e2e/phone.spec.ts` covers six screens from 320 px to a phone held
  sideways, in English and Nepali.
  - No database or API change and no new dependency. The first download grew from 233 to 234 KB.
  - Production builds from before and after, on slow mobile internet with a slow processor: first text
    after 1.9 seconds in both, main photo of a list or product after 3.3 to 3.7 seconds in both, no new
    page jumps.
  - The language link in the footer loaded a 34 KB Nepali font on every English page. It now uses the
    device's own font.
  - Not tested on a real phone yet: the keyboard, the feel of swiping and the screen edges.
- **2026-12-26, everything up to W4 is live.** GitHub `main` and the live site run the same code; the
  entries below that say "not deployed" went live with it. 1,781 API, 1,049 web, 107 ML and 16
  end-to-end tests and all six CI jobs pass.
  - A rehearsal on a copy of the live version's database found that the deploy package lacked
    `goes_with.json`. The migration before the deploy would have failed. The package now takes every
    catalogue file, and a test checks it.
  - Ten migrations. 695 products and their prices are the same before and after. Products with
    sizes now have one offer per size; in the rehearsal their total stock did not change.
  - Checked live as a guest: twelve pages at three widths, all 1,088 listing photos, no errors in the
    browser or the server log. Not checked live: signing in and placing an order.
  - There is still no backup of the live database (I7). The old version runs on the new tables, so
    going back is possible.

- **2026-12-26, W1 to W4, not deployed.** 1,781 API tests, 1,049 web tests and 16 end-to-end tests pass.
  - No database change and no new dependency. Two API limits went up: 20 festival picks (12 before)
    and 30 recommendations for a shopper (20 before). The first download stays at 233 KB.
  - Also checked: products per row on seven pages at seven widths from 390 to 2560 px, 52 page states
    with axe, the contrast of the banner words for eleven days at four widths in both languages, and
    page jumps on a slow connection (0.011 at most).
  - The accessibility test of the size guide measured while the dialog was still fading in and could
    fail on a busy computer. It now waits for the fade to end.
  - Not tested on a real phone, Windows, Safari or Firefox.
- **2026-12-25, G1 to G7, not deployed.** 1,777 API tests, 1,028 web tests and 12 end-to-end tests pass.
  - No database change and no new dependency. The first download grew from 230 to 233 KB.
  - Also checked: 72 festival page states with axe, the contrast of the banner words over all ten
    pictures at five widths in both languages, and page jumps on a slow connection.
  - The catalogue has few gifts under Rs. 500. Not tested on a real phone, Safari or Firefox.
- **2026-12-24, E1 to E5, not deployed.** 1,754 API tests, 976 web tests and 11 end-to-end tests pass.
  - Three new migrations: `b0d2f4a6c8e1`, `c1e3a5b7d9f2` and `d2f4b6c8e0a3`. The list of what goes
    with what comes with `python scripts/import_catalogue.py --details`, which a deploy runs anyway.
  - Found while trying it out: the rider's page still said to collect cash for a parcel that goes
    back. It now asks for cash only while there is something to hand over.
  - Not tested on a real phone, Safari or Firefox.
- **2026-12-23, design round D1 to D11 finished, not deployed.** 1,699 API tests, 938 web tests and
  10 end-to-end tests pass. The main script grew by 1.4 kB compressed.
- **2026-12-23, D11, not deployed.** The first page of `/products` names the categories with something
  among the results (`categories`). Searching "laptop" leaves three categories to choose, not 14.
- **2026-12-23, D8 and D9, not deployed.** The home page no longer jumps while it loads: layout shift
  0.40 to 0.006 on a phone and 0.17 to 0.004 on a computer, with the API 350 ms slower. It keeps no
  room for a festival shelf that can't come any more, and room for as many cards as will come.
- **2026-12-23, D4 to D7 and D10, not deployed.** Text sizes went from 28 to nine; a test refuses new
  ones (`typeScale.test.ts`).
- **2026-12-23, D1 to D3, not deployed.** The API sends the delivery fee with every deal and sale
  offer (`delivery_fee_paisa`), and deals sort by the price with delivery.
- **2026-12-23, R31, not deployed.** On 24 common searches, 80% of the first products (up to eight)
  are what was asked for; 59% before. "tv" went from none to all, "laptop" from 20% to all, "mobile"
  from 62% to all. A search takes 59 ms instead of 56 on average. Which products are found has not
  changed, only their order. ADR 0004, point 3.
- **2026-12-23, R30, not deployed.** Found through a test that failed once in a run of 1,674. Lines
  added in one step all carried the same time, and the cart sorts by it, so PostgreSQL was free to
  hand them back in any order. Each line now has its own moment. No migration.
- **2026-12-23, R26, not deployed.** 386 orders on a copy of the shop, 0 problems in the money check
  afterwards. The first run on the full catalogue failed: two parcels arrived in the same minute and
  the ledger refused the second booking with the same key. The keys now come from the order, and the
  whole past is saved in one go or not at all. **Not run on the local shop or the live one:** it
  cannot be undone, so that is the owner's decision (`docs/deployment.md` says how to save the database first).
- **2026-12-23, R19, not deployed.** The review form asks "How did EU 42 fit?" for products with sizes;
  the answer is optional and can be taken back. The size comes from the order, so nobody types it. The
  product page speaks from three answers on: more than half decides ("Runs small, say 6 of 9 buyers.
  Between two sizes, take the larger one."), otherwise it says that buyers disagree. Held and removed
  reviews do not count. The seller sees size and answer in their reviews. Migration `f8b0d2e4a6c8`.
  There are no reviews in the demo data, so nothing shows until demo buyers write some.
- **2026-12-23, R18, not deployed.** Escrow already kept its rules while booking, but nobody looked at
  the result afterwards. A daily job now checks every order against the same rules and keeps what it
  found (table `ledger_checks`, migration `e7a9c1d3f5b7`). The page shows what came in and where it is
  now, with two totals that must be equal, and a button that checks at once. Wrong orders are counted
  in the admin menu and on the overview, and written to the log as an error. The check only reads:
  no rule, booking or order changed. `LEDGER_CHECK_HOURS=0` turns the job off.
- **2026-12-23, R25, not deployed.** 13 of 20 common spellings found nothing before; all 20 now find
  what the other spelling finds. A search takes 57 ms on average instead of 133 (11 searches on the
  full catalogue, on the development computer), because the shop saves the folded text with the
  product and looks for typing mistakes only in the word that was typed. Two new columns on
  `products` (migration `d6f8b0c2e4a6`), which PostgreSQL fills by itself.
- **2026-12-23, R24, not deployed.** On the full catalogue "ac" finds the 3 air conditioners (213
  before), "दाल" the 11 lentils (31, with sandals), "मह" the honey first instead of the toys of Jam &
  Honey. "ram" and "top" find little or nothing now, because no product says them. Suggestions while
  typing show the Nepali name in the Nepali shop. The rules are in ADR 0004.
- **2026-12-23, R16, not deployed.** Good to know:
  - The names are our own, written by hand in `data/catalogue/names_ne.json`; model numbers stay in
    Latin letters. A running shop gets them with the next deploy (`import_catalogue.py --details`),
    or locally with the same command. Orders already placed keep the names they had.
  - Tried on the full catalogue: "सामसुङ" finds 13 products (0 before), "टेडी" 6 (0),
    "गोल्डस्टार जुत्ता" the 3 Goldstar shoes instead of all 34, and "बिरालोको खाना" the cat food instead
    of baby cereal first.
  - A name of one or two words, as some sellers write, is only a kind of product. The English name
    stays beside it, as before.
  - Also fixed: eight category names were English in the Nepali shop, and the browser tab of a
    category page said only "Cartmandu".
- **2026-12-23, R15 and R23, not deployed.** Good to know:
  - It says what to add and gives no score: a number would not tell a seller what to do.
  - Products from the shop's own catalogue are never listed there, because no seller can change them.
    267 of the 695 have fewer than 3 photos.
  - "Is it one of these?" compares names only and never stops a seller. On the real catalogue "Redmi
    Note 13" finds the Xiaomi phone, and "cotton t-shirt" finds nothing. A name in Nepali letters is
    not compared. The CSV import does not ask either.
- **2026-12-23, R22, not deployed.** On the new product form the wrong name field ended up 908 px above
  what a phone showed. Now it is in the middle of the screen with the focus in it. One listener does
  this for all forms (`useShowFirstError`); a field that is in view already does not move.
- **2026-12-23, R14, not deployed.** Good to know:
  - A seller on a product page used to see "Add to cart", which then said that only buyers can shop.
    "Sell this too" stands there now, or "Change my listing" if they sell it already.
  - The form shows the cheapest offer there is now, because buyers see the cheapest first.
  - A second seller can only offer sizes that the product has. New sizes, the name and the photos stay
    with the seller who added it, as before (ADR 0040).
- **2026-12-23, R20, not deployed.** Good to know:
  - A test photo of 7.5 MB went out as 0.24 MB. The browser test with a photo taken sideways runs in
    Chromium only. Safari and Firefox were not tried; a browser that cannot do it sends the photo as
    it was, like before.
  - Photos in Apple's HEIC format are still refused, except on an iPhone, which turns them into JPEG
    by itself.
  - A photo that was removed while the next one was on its way came back. It stays away now.
- **2026-12-23, R21, not deployed.** Good to know:
  - Without Wi-Fi a shop on this very computer used to stand still, although it could answer. It goes
    on now, which matters for a demo on a laptop.
  - To see the strip on localhost, choose "Offline" in the browser's developer tools (Network). Only
    turning the Wi-Fi off does not show it there.
- **2026-12-23, R13, not deployed.** Good to know:
  - A shop shows its record from 10 ended orders (ADR 0043). The demo shops have fewer, so their pages
    say "Too few orders to tell yet" and product pages say nothing.
  - An order that the buyer refused at the door, or that failed because nobody was there, no longer
    counts against the shop. Before, it did.
  - The cheapest offer still stands first, also when its shop has a weak record. Buyers see the record
    in amber beside it.
- **2026-12-23, R12, not deployed.** Good to know:
  - The order states and how money moves are as before. New is a last day for the seller: 3 days to
    answer a return, then 7 days to get the item back and refund it (`RETURN_ANSWER_DAYS`,
    `RETURN_COLLECT_DAYS`, ADR 0042). After it nothing happens by itself: the return is marked late
    and an admin decides, because somebody has to look at the item.
  - A seller who accepted a return can't reject it any more, only refund it or send it to Cartmandu.
  - The photos need the disk for uploads on Railway (point I5), like all uploads.
  - The API has a migration (`c5e7a9b1d3f5`).
  - A seller who refused a return that Cartmandu had just decided read "This order can no longer be
    cancelled". It now says that the order was already decided.
- **2026-12-23, a mistake in the order rules, found while working on R12. The live site has it too.**
  - When two people decided about one order at the same moment, both could succeed. In a test with
    real requests, a shop and an admin refunded the same return at once: 7 of 8 were recorded as
    refunded twice. No money was paid twice, because the amounts come from the ledger. But a refund
    and a refusal, or a cancellation and a shipment, could also both have gone through.
  - The second one waited for its turn, as intended, but then decided on what it had read before the
    wait. Now it reads the order again: 0 of 12.
  - The locks for stock, coupons, delivery codes, sign-in codes and reviews were written the same
    way. For stock it did no harm: when two guests ordered the last item at once, only one got it,
    4 times out of 4. The others were not tried. All of them go through one function now
    (`for_update` in `core/db.py`), and a test finds a lock that does not.
- **2026-12-23, R11, not deployed.** Good to know:
  - "On hold" is worked out from the books each time the page opens. Nothing about how money moves has
    changed: a delivery still pays the seller and a refund still takes it back.
  - `GET /seller/payouts` now also gives `ready_paisa`, `on_hold_paisa`, the list `holds` by day, and
    `on_hold` and `free_on` for each entry. No migration.
- **2026-12-23, R10, not deployed.** Good to know:
  - It changes who may end an order (ADR 0041): the system after the last day to send, and the seller
    also after a failed delivery. No state is new. Please look at this one, because the order rules
    are the owner's.
  - The last day is the longest delivery time the seller promises, at least 2 days after the order,
    and 3 days after a failed delivery. Orders from before this have no last day and stay open.
  - An order placed for a demonstration ends by itself after its last day. `SHIP_DEADLINE_MINUTES=0`
    turns that off; `make late-orders` runs it at once.
  - The API has a migration (`b4d6f8a0c2e4`, one column that may be empty).
  - Three mistakes were found on the way and corrected, each in its own commit:
    - When an admin gave a buyer their money back, after a dispute or a failed delivery, only our books
      changed. The refund was never sent to eSewa or Khalti. Now it is, and every minute the site
      looks for refunds that were never sent. No order in the local database was affected.
    - The jobs could not end an order when they ran on their own, as in the production set-up. Unpaid
      orders would have stayed open there for ever.
    - The cancellation rate on a shop's page left out paid orders that the shop had cancelled.
  - On the live site nothing would have kept the last day, because no job runs there (I6). Now a visit
    starts the jobs that are due, 15 seconds later. The site can still sleep between visits.
- **2026-12-23, R9, not deployed.** Good to know:
  - The plan was to show products at their lowest price in 30 days. In the demo shop no price has
    changed since 8 December, so that list would have been as empty as the deals. Things below
    their printed price are always there: 249 of 695 products are 10% or more below it.
  - Real deals in the demo shop go away about two weeks after its prices were loaded. To show some
    on the demo day, let a seller lower a few prices by 10% or more that morning, or run a sale.
  - `GET /deals` answers in 33 ms instead of 120 ms: offers that never cost more are left out in the
    database, before their usual price is worked out.
- **2026-12-23, R8, not deployed.** Good to know:
  - `GET /products` has a new order, `sort=varied`: the newest product of each category, then the
    second newest of each. "Newest" stays by date, and mixes only what arrived at the same moment.
  - The web tests now refuse a request that the real API would refuse. A page that asked for too much
    passed its tests before.
- **2026-12-23, R7, not deployed.** Good to know:
  - The numbers and what was done: `performance.md`, "The first visit". Not measured on the live
    site: check there after the next deploy that `/assets/index-….js` arrives with
    `content-encoding: br`.
  - Texts of the seller, admin and rider panels are now in `i18n/en.panels.json` and
    `ne.panels.json`. A test says so when a page of the shop uses one of them.
  - A shopper who sent an order twice with different details read a text about a rider's cash. It now
    says that the order was already sent.
- **2026-12-23, R1 to R6, not deployed.** Good to know:
  - Shoes, clothes and jeans (72 products) ask for a size. The sizes and their stock are demo data
    (`data/catalogue/sizes.json`), as prices are. Decision record: ADR 0040.
  - A shop that already runs gets the sizes and photos with
    `python scripts/import_catalogue.py --details`, which every deploy does by itself. Prices, total
    stock and orders stay. A shoe that lay in a cart without a size shows as no longer available.
  - The API has a migration (`a2c4e6f8b0d2`). A delivery estimate takes up to 100 offers (it was 20),
    and a rider's task lists the size.
  - The size guide uses general figures (EU and UK shoe formulas, EN 13402 for letters), not a brand's
    own table. No table from Goldstar or another Nepali brand was found.
  - A product without sizes can be divided into sizes. Its price history goes along, and its old
    listing leaves the shop for good. This is refused while another shop sells the same product.
  - `POST /seller/sales/{id}/offers` now answers with a list, because all sizes can join at once.
- **2026-12-23, I1 to I4, not deployed.** Good to know:
  - The setting is `OTP_SENDER`. `order_page` shows the code to the buyer; `console` (the default on
    a developer's computer) writes it to the API log, as before. The hosted set-ups choose
    `order_page` by themselves.
  - The badge was on 657 of the 695 live products and told buyers nothing. With the new rule it
    would be on 234. If no price changes it goes away by itself, because the cheaper price has
    become the usual one.
  - `GET /seller/returns` and `GET /seller/disputes` now give a page with the total and the next
    offset (they gave the newest 50). New: `POST /orders/{id}/delivery-code`. No migration.
  - Checks: all API, web and end-to-end tests, lint, types and build. Then in real browsers on a
    throwaway copy of the shop, in English and Nepali: three orders from placing to delivery (a
    guest, a signed-in buyer, a gift), failed eSewa payments with all, some and none of the items
    back, and a seller with 31 returns and 28 disputes. Not tested on a real phone, Safari or
    Firefox.
- **2026-12-22, deployed.** Everything below is on GitHub `main` and on the live site.
  A deploy now also brings new photos and texts to products that are
  already in the shop (`start.py migrate`), and leaves prices, stock and accounts alone. Before,
  that needed a full import, which resets them. The upload holds only photos that a product uses:
  39 MB instead of 135.
- **2026-12-22, F1 to F6.** Festival themes. The shop now follows the festival calendar by itself;
  Admin → Marketing → Sales has a "Festival look" setting to choose one festival or none. Decision
  record: ADR 0038. Good to know:
  - On a festival's own day, and once nothing can arrive in time, the shelf is gone. For the final
    demo on 21 March 2027 (Holi) the greeting and decorations show, but not the shelf. Choosing
    Nepali New Year by hand that day (14 April, 24 days off) shows it with dates. On 17 January
    2027 the calendar shows nothing; choosing Lhosar by hand (7 February) does.
  - A running sale without products has no place on the home page any more.
  - Dates after 13 April 2027 are estimates until the ministry publishes the 2084 BS list.
  - Also fixed: a sale name of only spaces crashed the server; it is now refused.
  - One new table, `festival_look` (migration `e0f2a4b6c8d0`).
  - Checks: all API, web and end-to-end tests, lint, types, build, an accessibility check in 60
    states, the contrast of the banner words over all ten pictures at seven widths in both
    languages, and page jumps on a slow connection. Not tested on a real phone, Safari or Firefox.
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
