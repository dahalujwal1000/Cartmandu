---
name: Cartmandu
description: A trusted multi-seller marketplace for Nepal; the seller is paid only after the buyer confirms delivery.
colors:
  navy-shell: "#1f1f4e"
  navy-deep: "#2a2b5e"
  navy-action: "#2e3192"
  navy-line: "#4a4b80"
  navy-mist: "#c9cae8"
  gold: "#e8a947"
  gold-ink: "#6b4100"
  gold-wash: "#fff3d6"
  madder: "#b42318"
  juniper: "#1f7a4d"
  juniper-wash: "#e6f3ec"
  cream: "#f6f3ec"
  cream-shade: "#ece7db"
  cream-rule: "#e4ddcc"
  ink-soft: "#55556a"
  ink: "#1c1c28"
  white: "#ffffff"
typography:
  display:
    fontFamily: "Merriweather, Hind, ui-serif, Georgia, serif"
    fontSize: "3.125rem"
    fontWeight: 900
    lineHeight: 1.12
  headline:
    fontFamily: "Merriweather, Hind, ui-serif, Georgia, serif"
    fontSize: "1.85rem"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "Merriweather, Hind, ui-serif, Georgia, serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.3
  price:
    fontFamily: "Hind, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    fontFeature: "tnum"
  body:
    fontFamily: "Hind, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Hind, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 600
    lineHeight: 1.25
  caption:
    fontFamily: "Hind, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.35
rounded:
  control: "8px"
  surface: "12px"
  feature: "16px"
  pill: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.navy-action}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.navy-deep}"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  field:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "44px"
  surface:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.surface}"
    padding: "20px"
  chip:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.navy-deep}"
    textColor: "{colors.white}"
  door-card:
    backgroundColor: "{colors.navy-shell}"
    textColor: "{colors.white}"
    rounded: "{rounded.feature}"
    padding: "24px 20px"
---

# Design System: Cartmandu

## Overview

**Creative North Star: "Paid when it reaches you"**

Redesigned in December 2026 from the owner's reference (`reference_FYP/DESIGN.md`). Cartmandu is a general shop whose edge is trust, so the page opens on the promise and a worked example of it: a navy hero with the headline "Sellers get paid only when it reaches you." beside an example order card that shows the money held, the six-digit code, and only then the seller paid. Everything below is a warm cream shop floor: category tiles, product grids and a small number of clearly labelled ads.

The density is a phone shopper's: two product columns at 360px, 44px touch targets everywhere (48px and up on rider screens), and one sticky header with search on every page. Photos lead the catalogue on a cream well; boxes appear only where grouping needs them.

**Key Characteristics:**
- Navy shell (header and hero), cream ground, gold for the one primary call and for "Sponsored".
- Merriweather for headings; Hind for everything you read, tap or type, in English and Nepali.
- The hero never carries an ad. Paid placements live only in fixed, labelled slots (see Ads).
- Photos on a cream well; hairlines group; surfaces only where grouping needs them.
- Every role gets its own header: riders and sellers never see the shop.

## Colors

Navy and cream, with gold, madder and juniper each owning one meaning.

### Primary
- **Navy Shell** (navy-shell): the sticky header, the category row, the home hero and the at-door card. **Navy Deep** (navy-deep) is primary-button hover; **Navy Line** (navy-line) outlines controls on the shell.
- **Navy Action** (navy-action): primary buttons on cream, links, "View all", the selected option ring and the search button.
- **Navy Mist** (navy-mist): secondary text on the shell.

### Secondary
- **Gold** (gold): the hero's "Start shopping", the accent words of the headline, the cart count and the promo strip. On cream it never carries text.
- **Gold Ink on Gold Wash** (gold-ink on gold-wash): the "Sponsored" chip, and protected-money surfaces such as held payments and deposits.

### Tertiary
- **Madder** (madder): discount percentages only, and only at 5% or more off MRP.
- **Juniper** (juniper on juniper-wash): delivered, done, best price, and the "Money held by Cartmandu" strip.

### Neutral
- **Cream** (cream): the page ground and product image wells. **Cream Shade** (cream-shade): the footer and skeletons. **Cream Rule** (cream-rule): hairlines and surface borders.
- **Ink and Ink Soft** (ink, ink-soft): body text, then metadata and placeholders (ink-soft passes 4.5:1 on cream).
- **White**: surfaces, fields, the search bar and the category tile panel.

### Named Rules
**The Labelled Money Rule.** Anything someone paid to put on the page says so in words ("Ad", "Sponsored", "Sponsored brand") and names who paid. Cartmandu's own promotions say "From Cartmandu".

**The One Meaning Rule.** Madder means discount, juniper means delivered or good news. Neither is decoration.

## Typography

**Display Font:** Merriweather (700 and 900, then Hind, then Georgia)
**Body Font:** Hind (400 to 700, with Noto Sans Devanagari, then the system sans)

**Character:** Merriweather is a sturdy, high-x-height serif that reads at headline size on cheap phone screens. Hind is a plain humanist sans designed for Devanagari and Latin together, so English and Nepali set at the same size and weight.

### Hierarchy
- **Display** (900, 2.125rem on phones to 3.125rem, line-height 1.12): the home headline only.
- **Headline** (700, 1.85rem to 2.25rem): page titles (h1).
- **Work title** (700, 1.5rem on phones to 1.75rem, -0.015em): the h1 of the account page and of every seller and admin page, so the work, not the heading, fills the first screen. Under it at most one **Lead** paragraph (400, 0.9375rem, ink-soft, up to 78ch).
- **Title** (700, 1.5rem): section headings (h2) such as Picked for you and New arrivals.
- **Panel title** (700, 1.0625rem to 1.125rem, -0.01em): h2s inside account, seller and admin surfaces (Profile, Needs you, Waiting for a decision).
- **Price** (700, Hind, tabular figures): 1.0625rem on cards, larger on the product page.
- **Body** (400, 1rem, 1.5): descriptions, addresses, notes; keep running text near 65ch.
- **Label** (600, 0.95rem): buttons, chips, navigation.
- **Caption** (400, 0.8125rem, ink-soft): card metadata, "Promoted by", photo credits.

### Named Rules
**The Two Voices Rule.** h1 and h2 speak in Merriweather; anything you tap, type into or scan in a list speaks in Hind.

**The Whole Number Rule.** Prices and order numbers never break.

## Layout

Mobile-first, a 1180px container with 16px side padding (24px from 640px). The header is sticky: a promo strip (home only), then the logo, a full-width search bar, the language toggle, wishlist, notifications, cart and account; then a category row (All categories, up to six categories, and Orders and Sell on Cartmandu at the right end). On phones the search wraps to its own line and the category row scrolls sideways.

Home, top to bottom: hero (headline, two calls, three trust ticks, and the example order card from 768px beside it); the category tile panel overlapping the hero's foot by 60px (eight tiles, scrolling sideways on phones); the ad banner; Picked for you (or Popular right now); two side-by-side banners; a sponsored shop row; New arrivals. No product appears twice on the page. Product grids are auto-fill columns of at least 240px (two on phones); sections sit 48px apart.

## Elevation & Depth

Flat by default. Three soft shadows lift the elements that float over the shell, each with one job:
- **Float** (`--shadow-float`): the hero's example order card.
- **Tile** (`--shadow-tile`): the category tile panel where it overlaps the hero.
- **Badge** (`--shadow-badge`): popovers.

**The One Elevation Rule.** An element declares depth once, as a border or a shadow, never both.

## Shapes

Gently rounded and consistent: 8px on controls (buttons, fields, option cards), 12px on surfaces and product photos, 16px on feature cards (the at-door card, the placed banner, the product hero image) and full pills for chips, badges and the search bar. Knots on the money thread are 16px circles; the current knot carries a soft 4px gold halo.

## Components

### Buttons
- **Shape:** gently rounded (8px; 10px for the hero calls and the search button), 44px minimum height, 16px side padding, Hind 600 at 0.95rem.
- **Hero:** "Start shopping" is gold with navy text; "How it works" is outlined on the shell.
- **Primary:** Navy Action with white text; hover deepens to navy-deep. Disabled turns cream-rule with ink-soft text. The Place order button carries the total after the label, hidden from screen readers so its name stays "Place order".
- **Secondary:** white with a cream-rule stroke and ink text; hover darkens the stroke.
- **Danger:** red-700 with white text, only on the confirm step of a decision that can't be undone: a cancellation, a failed delivery, rejecting a seller or an ad, removing a review, ending a sale.
- **Quiet:** a text button (12px side padding, 44px tall) that tints on hover, for the many actions in a list: Edit and View in shop on a product row, Hide on a category. Row actions that open a destructive step (Reject, Delete) are quiet red-800; Deactivate is quiet ink-soft and tints red on hover.
- **Rider scale:** 56px tall and 1.125rem on the rider's Arrived and Confirm actions.

### Chips
- **Style:** white pill with a cream-rule stroke, 44px tall, 16px padding; categories scroll in one row on phones and wrap on wider screens.
- **State:** selected is navy-deep with white text.
- **Filters:** list filters (a seller's products, the admin's sellers, the audit log) are the same chip with `aria-pressed`, the count after the label in a smaller weight, sharing a row with the search field from 640px.

### Status chips
Small pills (0.8125rem, 600, 2px by 10px, a hairline ring in their own hue) that always carry words: navy for waiting or in progress (Waiting, the admin role), juniper for running, verified or done, red for rejected or deactivated, stone for plain facts (a role, Paused, Hidden, No certificate yet). Gold never marks a status; it stays with money. Order statuses keep their own badge.

### Empty states
One surface, centred: a bold line saying what is missing, at most one line on what happens next, and at most one action ("Add a product", "Open the audit log"). Never a lone grey sentence in a box.

### Switches
Turning an ad campaign on or off is a switch, not a button: 44px target, 44 by 24px track, juniper when on, stone when off, its label naming the campaign. The knob slides in 200ms, and jumps under reduced motion.

### Avatars
Initials on navy-50 with a hairline ring, navy-800 text: 40px in lists (sellers, users), 56px at the top of the account page.

### Cards / Containers
- **Corner Style:** 12px (surface), 16px (feature cards).
- **Background:** white on cream; feature cards use the navy shell.
- **Shadow Strategy:** none; see The One Elevation Rule.
- **Border:** 1px cream-rule.
- **Internal Padding:** 16px on phones, 20 to 24px from 640px.
- **Never nest:** inside a surface, group with hairline dividers or a full-bleed band, never with another bordered box. Option cards (radio and checkbox labels) are controls, not containers.

### Inputs / Fields
- **Style:** white, 1px cream-rule stroke, 8px radius, 44px tall, 1rem text, ink-quiet placeholder.
- **Focus:** the stroke turns Navy Action with a 2px navy ring at 20% opacity.
- **Error / Disabled:** an invalid field takes a red-600 stroke and a red-700 message below.
- **Header search:** a white bar (10px radius) in the header on every shopper page, home included: search icon, the input with examples in both scripts ("Search shoes, juta, जुत्ता, chiya…") and a labelled Navy Action "Search" button.

### Navigation
- **Header:** the navy shell. Links in navy-100 at 0.95rem Hind, white on hover, gold-200 when active. Icon buttons are 44px circles that tint navy-800 on hover.
- **Language:** a toggle that names the other language in that language ("नेपाली" while reading English).
- **Roles:** riders, sellers and admins get no search or cart; their work link (Deliveries, My shop, Admin) stays visible on phones. On phones riders and sellers show only the logo mark (the name stays for screen readers), so their header with messages and alerts stays one row.
- **Work menu:** the account page and the seller and admin panels share one layout. From 768px a side menu (13rem, 14rem from 1024px) sits beside the page, sticky under the header and scrolling on its own when taller than the window. Items are Hind 0.95rem rows, 44px tall (36px with a mouse); the current one is a white tile with a cream-rule ring and navy text. Groups have a small uppercase caption that also names the list for screen readers. A count of what waits sits at the row's end as a navy pill, with words for screen readers. On phones the menu is one row under the header that scrolls sideways, fades at its right edge, underlines the current item in navy and scrolls it into view.
- **Seller panel:** menu groups Orders (Orders, Returns), Shoppers (Questions, Reviews), Catalogue (Products, Restock, with the number to restock), Grow (Sales, Ads, Analytics) and Money (Payouts), under Overview. Overview opens with the business name, listing count and the two calls, then "Needs you" as one surface of hairline cells (a figure per cell from 1024px, rows before that), then Sales and Best sellers beside Low on stock. A product is one row from 1024px (photo, name, SKU and stock, price, then quiet Edit and View in shop) and is edited in place in its row, never in a dialog. Analytics opens with a totals strip, sorts by any column, and folds products with no views, carts or orders behind a checkbox. A new ad campaign picks products with a search, shows them as removable chips and sketches the ad beside the form. Money held in escrow for undelivered orders is the one gold element (gold wash).
- **Admin panel:** menu groups Decisions (Sellers, Disputes, Returns, Orders to review, Reviews, each with a navy count of what waits, and Chat reports), Marketplace (Categories, Searches, Coupons, Sales, Ads), Operations (Users, Rider cash, Pickup points) and Records (Audit log, Models). Overview is "Waiting for a decision" (five linked cells, the count large) and the latest decisions from the audit log. The audit log writes each entry as a sentence ("Verified seller Hamro Juta Pasal") with an icon for its kind, grouped under Kathmandu days (Today, Yesterday, then the date). A case is one surface: facts, the held money in a gold wash, then the decision inline. Both outcomes are written out in rupees before the admin chooses; the confirm button repeats the amount. A reason field is required for every decision.
- **Account page:** the work menu jumps to its sections (Profile, Saved addresses, Password, Two-step sign-in for admins, Notifications, Privacy) and marks the one in view. It opens with the initials avatar, the title, name, email and an account-type chip, then one row into the person's work: My orders with the newest order still in progress, the shop with its verification chip, deliveries, or the admin panel. Sign out repeats beside the title on phones only, where the header shows an icon.
- **Footer:** cream shade with a cream-rule top edge. The brand group (logo, its check in gold-600 since pale gold vanishes on paper; the tagline; then the demo note in ink-soft, beside the promise it qualifies) sits over two Hind link columns on phones. From 640px the link columns are only as wide as their links, 64px apart; from 768px they sit beside the brand; from 1024px the footer uses the product grid's four columns, the brand spanning two and Shop and Your account starting on the third and fourth. Shop lists All products and up to six top categories, each shown only if the catalogue has it; Your account lists cart and orders, then My account when signed in, or Sign in, Create account and Sell on Cartmandu (registration with the seller form chosen). Links are 44px tall on touch screens at any width and 36px with a mouse. Under a hairline 40 to 48px below, the fine print: photo credits (Unsplash; Amazon Berkeley Objects, CC BY 4.0) and the degree line, with the API status at the far end. Riders and sellers get the brand group and the fine print without links or credits. Every link goes to a page that exists.

### Product card
Photo on a cream well (square, 12px), wishlist heart top right, then category (caption), name (two lines), price, MRP and discount, and "N sellers · Cash on delivery". A sponsored card adds a gold "Sponsored" chip on the photo and "Promoted by {shop} · Why this ad?" under the meta line, and drops the recommendation reason.

### Ads (ADR 0032)
Six reserved slots, home page only (the seller's new-campaign form sketches its ad beside the form; that sketch is not a slot and records nothing): the promo strip above the header (Cartmandu's own), the banner under the category tiles (rotating every 7s, paused on hover, focus and reduced motion, with dot buttons), positions 1 and 6 of the eight-card "Picked for you" grid (at most 25%), two side-by-side banners (one paid, one Cartmandu's), and one sponsored shop row. Every paid slot shows its label chip and a "Why this ad?" button that opens a dialog naming who paid and for which shopping area, with a link to About ads. An empty or failed slot collapses; while loading, it holds its height with a skeleton. Never in the hero, search results, product pages, cart, checkout, the order page or any rider, seller or admin screen.

### Money Thread (signature)
A horizontal ordered list of 3 to 5 knots joined by a 2px line, each step labelled underneath in caption text. Reached steps are filled gold and the line fills to the current knot, which carries `aria-current="step"` and a halo. On the navy shell, unreached knots are hollow navy; on cream they are hollow cream-rule. A preview with no step reached (before placing an order) shows gold outline knots with full-strength labels. The fill animates once on arrival (`thread-fill`, 700ms, cubic-bezier(0.16, 1, 0.3, 1)); reduced-motion users get the finished state.

The home page no longer uses the thread: its example order card (four numbered steps, the example code in six navy boxes, read digit by digit, and a juniper "Money held by Cartmandu" strip across the card's foot, at every width) tells the same story in the hero. A signed-in buyer with an order still under way sees that order in the card instead (tagged "Your order", with its number, product, amount and progress, and a Track order link); the real code never appears there, since it is texted when the rider arrives and stored only as a hash.

### At-Door Card (signature)
A full-width navy feature card at the top of the order page while the rider waits: Merriweather headline "Your rider is at the door", the cash due in gold, then the instruction to give the code only once the parcel is in hand. It is the largest element on the page in that state.

## Do's and Don'ts

### Do:
- **Do** keep gold for the one primary call, "Sponsored" and money: the thread, cash to collect, deposits and held payments.
- **Do** set h1 and h2 in Merriweather and everything operable in Hind, in both English and Nepali.
- **Do** keep every touch target at 44px or more, and 48px or more on rider screens.
- **Do** show the money thread wherever the buyer decides or waits: the review step and the order page.
- **Do** label a struck price as MRP and show a discount only from 5% off.
- **Do** run thread motion once, and never under reduced motion.
- **Do** switch the focus ring to gold-300 on the navy shell, where the navy ring disappears.

### Don't:
- **Don't** put a bordered box inside a surface; use hairlines or a full-bleed band.
- **Don't** give an element both a border and a shadow.
- **Don't** add authored motion beyond the thread and the ad banner's rotation (which stops under reduced motion).
- **Don't** put a label or kicker above a heading.
- **Don't** use gold for waiting or pending; waiting is navy.
- **Don't** show search or the cart to riders and sellers.
- **Don't** claim anything the build does not do; demo limits are stated in the footer.
- **Don't** place an ad outside the six home slots, or show one without its label and who paid.
