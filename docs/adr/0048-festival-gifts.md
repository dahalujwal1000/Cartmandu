# ADR 0048: Gifts for a festival, and a calmer festival look

Status: accepted (2026-12-25, approved by the owner). It changes parts of ADR 0038.

## Context

About 30 shops, from Nepal and elsewhere, were compared at Christmas 2026. Cartmandu was ahead in its own look for ten festivals, a pause button and a last day to order for each product and district. It was behind in five things: a festive logo, a festival link in the menu, real products with prices in the festival banner, gifts by person and budget, and anything useful on the festival day itself, when the shelf vanished and the banner said only "It's today".

The snow and kites also moved over every shopping page for two weeks, product pages included, and two festivals on the same day (Lhosar and Eid, 9 March 2027) left one of them out.

## Decision

**One list of gifts.** `GET /festival/gifts?theme=&by=&district=&who=&max_price=&offset=&limit=` answers with a page of gifts, the total, and which people and budgets have gifts, so no filter leads to an empty page. It uses the lists of kinds in `festival/shelves.py`, now also for her, him, kids and home. A kind can suit several people. The budget is compared with the price on the card, delivery included. Dates come from the same delivery estimate as the shelf and the product page, so the three never disagree.

**A page for each festival.** `/gifts/dashain`, with the filters in the address (`?for=her&max=1000`) so a page can be shared. The shopper's district is not in the address, because it is about them and not about the gifts. `/gifts` opens the festival of now, or the next one. The menu links to it while the shop wears a festival.

**Help when it is too late.** Once nothing can arrive in time, and on the day itself, the shelf stays with the title "Still looking for a gift?" and every card says when it should arrive. It links to the festivals that come next.

**Real gifts in the banner.** Two with their prices on a computer, one on a phone or tablet, in front of the drawing. They are not on the shelf too.

**One line on the product page.** Under the delivery days, once a district is chosen: "Should arrive before Christmas. Order by Sun 20 Dec.", "May arrive after Christmas." when only the fastest delivery would do, or "Should arrive after Christmas."

**A small ornament on the logo.** Only in the shop's two headers. The logo keeps its shape, its colours and its sun.

**Weight.** Dashain and Tihar are worn in full from the first day. Every other festival starts with the stripe, garland, logo and banner, and gets the moving layer in its last three days. No festival is treated as less important; only the number of days differs. A festival an admin chose by hand is worn in full. The moving layer never runs on a product page, where people read and compare.

**Dates.** Christmas and New Year are one season: Christmas until 25 December, New Year from 26 December, except Tamu Lhosar on its own day, 30 December. When two festivals fall on the same day, the days before are shared between them, and on the day the banner greets for both. This is data in `festivalCalendar.ts` (`leadFrom`, `leadTo`), not a special case in the code.

## Alternatives considered

- **A big countdown.** Common, and it works by pressure. A last day to order says the same thing as information.
- **Changing the header's colour.** The owner wants it navy: it is how people recognise the shop.
- **Gift lists made by an admin.** Better lists, but somebody has to make ten of them every year.
- **Gift cards.** The most common answer to "too late" elsewhere. This project moves no real money.

## Consequences

- No database change and no new dependency. `GET /festival/picks` is unchanged.
- "Her" and "him" are suggestions by kind of thing, from names and subcategories, as in ADR 0038. Everything is in the unfiltered list.
- The catalogue has few gifts under Rs. 500.
- Delivery days are estimates and worded "should". Eid depends on the moon and is worded "expected around".

## Tests

`tests/integration/test_festival.py`; web `src/tests/festival.test.ts`, `festivalSkin.test.tsx`, `festivalHeader.test.tsx`, `festivalHome.test.tsx`, `giftPage.test.tsx`, `festivalArrival.test.tsx`.
