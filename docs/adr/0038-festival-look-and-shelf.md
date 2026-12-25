# ADR 0038: The festival look and shelf

Status: accepted (2026-12-22, approved by the owner). ADR 0048 changes when the moving layer runs, what a shared day shows and what happens to the shelf once it is too late.

## Context

ADR 0034 let a running festival sale dress the shop. That tied two things together that belong apart. The shop looked like Christmas only if an admin had created a sale, and lost the look when the sale ended, even with the festival still to come. A sale without products dressed the shop too, so shoppers saw a festival with nothing behind it. The page showed a tree or kites but never said which festival it was, and nothing helped a shopper with the two questions a festival brings: what should I get, and will it arrive in time?

## Decision

**The look is its own setting.** `festival_look` holds at most one row: `calendar`, one festival, or `classic` (Cartmandu's own look). Without a row the shop follows the calendar. An admin changes it on the Sales page (`PUT /admin/festival/look`, audited as `festival_look_set` with the look before it). A sale's theme now dresses only the sale's page, its slide in the home banner and its links, as an admin preview always did. It no longer dresses the shop.

**The calendar stays in the web app.** `features/sales/festivalCalendar.ts` already holds the dates with their sources, for the sale form. The server stores the admin's choice and nothing else, so there is one table of dates to keep right. A festival dresses the shop from 14 days before it until its last day, on Kathmandu days. When two are near, the one that starts first is worn. Outside the table's dates the shop is plain.

**A greeting.** The first home banner slide wishes the shopper a happy festival in their language and says when it is. A running sale with something to buy keeps the first place, with the greeting above its name unless it belongs to another festival. An empty sale gets no slide.

**A shelf.** `GET /festival/picks?theme=&by=&district=&limit=` answers with products people in Nepal buy for that festival (`festival/shelves.py`: a list of kinds per festival, matched by subcategory and words in the name). It takes the best-rated product of each kind in turn, one offer each: the cheapest with stock, the one whose price the card shows. `by` is the day before the festival (for Dashain, the day before Tika). Each product carries its own last day to order, `by` minus the slowest day of that seller's delivery estimate for the shopper's district, the same estimate as the product page. What cannot arrive in time is left out, and when nothing can, there is no shelf.

A festival the admin picked by hand far from its date (more than 30 days) shows its shelf and greeting without dates.

**Names.** Choosing a theme for a new sale fills in its name in English and Nepali ("Holi Sale", "होली सेल") until the admin types their own. `PATCH /admin/sales/{id}/theme` also takes `name_en` and `name_ne`, so a running sale can be renamed. Its link stays the same.

**Teej** joins the themes, for the weeks when saris, pote and bangles sell most.

## Consequences

- One migration (`e0f2a4b6c8d0`): one table. No new dependency. `SaleThemeIn` gained two optional fields, so existing clients are unaffected.
- The dates on the shelf are estimates, worded "should reach". They use the slow end of the estimate and are not a guarantee.
- On the festival day itself the shelf is gone, since nothing ordered then arrives in time. For a demo on such a day an admin can choose the next festival by hand.
- The shelf depends on names and subcategories. A product with an unusual name can be missed, and one with a misleading name can slip in. The lists are short and in one file, so they are easy to correct.
- Dates after 13 April 2027 are estimates until the ministry publishes the 2084 BS list, and every Eid date depends on the moon. The greeting for Eid says "expected around". Adding a year is a data edit in one file; after 14 April 2028 the calendar gives no look.
- The browser remembers the last look, so the first paint is already right. After an admin changes it, an open page follows on reload. Without a reload it follows once five minutes have passed and the visitor comes back to the tab or opens the home page.
- Staff screens never ask for the look and never wear it.
