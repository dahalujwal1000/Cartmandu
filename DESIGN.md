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
  juniper-wash: "#e7f4ec"
  cream: "#f6f3ec"
  cream-shade: "#ece7db"
  cream-rule: "#e2ddd0"
  control-border: "#817c72"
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

Cartmandu leads with a compact payment protection promise and a direct route to the catalogue. Tracking stays in the navigation and buyer account. Category tiles, product photos and labelled ads sit on the warm cream background.

The density is a phone shopper's: two product columns at 360px, 44px touch targets everywhere (48px and up on rider screens), and one sticky header with search on every page. Photos lead the catalogue on a cream well; boxes appear only where grouping needs them.

**Key Characteristics:**
- Navy shell (header and hero), cream ground, gold for the one primary call and for "Sponsored".
- Merriweather for headings; Hind for everything you read, tap or type, in English and Nepali.
- The hero never carries an ad. Paid placements live only in fixed, labelled slots (see Ads).
- While a festival sale runs, the hero wears its theme and every shopping page hangs its decorations; the navy header, cards and ads stay Cartmandu (see Festival themes).
- Photos on a cream well; hairlines group; surfaces only where grouping needs them.
- Every role gets its own header: riders and sellers never see the shop.

## Colors

Navy and cream, with gold, madder and juniper each owning one meaning.

### Primary
- **Navy Shell** (navy-shell): the sticky header, the category row, the home hero (unless a themed sale runs) and the at-door card. **Navy Deep** (navy-deep) is primary-button hover; **Navy Line** (navy-line) outlines controls on the shell.
- **Navy Action** (navy-action): primary buttons on cream, links, "View all", the selected option ring and the search button.
- **Navy Mist** (navy-mist): secondary text on the shell.

### Secondary
- **Gold** (gold): the hero's main call ("Start shopping", or "Shop the sale"), the accent words of the headline, the cart count and the promo strip. On cream it never carries text.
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

The 1180px container has 16px side padding, increasing to 24px from 640px. Below 1024px a sticky 60px browsing header holds the Cartmandu mark, search, EN or NE and Cart. Scrolling down past 80px leaves search and Cart in a 52px bar. An upward scroll of 16px restores the full row. The language button names its visible code and the language it switches to. The search opener includes the visible placeholder or current query in its accessible name. The page keeps the same space for the header throughout. The transition takes 200ms and is disabled with reduced motion.

Product pages have a Back arrow, search, Wishlist and Cart. A direct product link goes back to the catalogue. Buyer task pages open search from an icon. Standalone sign-in and registration pages on phones keep the mark, Home and the language switch. On desktop the 68px primary row stays pinned while the category links scroll away.

The homepage opens with the hero and category shortcuts. At 768px and up a cream backdrop holds up to three linked catalogue photos beside the navy headline. A running festival sale replaces that backdrop with its artwork, which phones show as a strip under the hero's promises (see Festival themes). In-stock festival items come first, followed by recently viewed products and a curated selection. Only white-background ABO packshots are eligible. A marked parcel icon opens the priority delivery while the storefront remains available. Smaller screens omit the display and keep the compact shopping actions. Product recommendations, deals and up to four recently viewed items precede promotional banners and new arrivals. “How it works” opens a three-step buyer protection dialog. The product page, checkout and Help and policies footer offer the same explanation. Desktop catalogue filters sit in a left column. Below 1024px the catalogue uses a filter drawer. On phones, browsing pages use a bottom navigation bar. The product and cart pages reserve that space for purchase actions.

Use a single particle layer on decorated pages. The hero and banners keep their still illustrations while the page animation runs. On larger screens the house promotion fills an empty leaderboard slot. New arrivals precede split banners and sponsored shops.

Use control-border for fields and secondary buttons, brass-700 for ratings on light surfaces and stone-500 for unticked prices. Keep product models alongside Nepali labels so similar items remain distinguishable.

## Elevation & Depth

Flat by default. Three soft shadows lift the elements that float over the shell, each with one job:
- **Float** (`--shadow-float`): overlays above the current page.
- **Tile** (`--shadow-tile`): the category tile panel where it overlaps the hero.
- **Badge** (`--shadow-badge`): popovers.

**The One Elevation Rule.** An element declares depth once, as a border or a shadow, never both.

## Shapes

Gently rounded and consistent: 8px on controls (buttons, fields, option cards), 12px on surfaces and product photos, 16px on feature cards (the at-door card, the placed banner, the product hero image) and full pills for chips, badges and the search bar. Knots on the money thread are 16px circles; the current knot carries a soft 4px gold halo.

## Components

### Buttons
- **Shape:** gently rounded (8px; 10px for the hero calls and the search button), 44px minimum height, 16px side padding, Hind 600 at 0.95rem.
- **Hero:** "Start shopping" is gold with navy text; "How it works" is outlined on the shell. While a running sale has something to buy, "Shop the sale" takes the gold call.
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
- **Header search** uses a 44px white field with a 10px radius. Desktop keeps a labelled Search button. On phones the whole field opens a full-screen search dialog with categories, recent queries and product suggestions with photos and prices. The list fits above the keyboard. Escape, Back and the arrow return to the previous screen. Selecting a result replaces the dialog in browser history.
- **Recent searches** are the five latest distinct queries submitted in the mobile dialog on this browser. Clear removes them, as does sign-out or a change of account. Suggestion taps and abandoned drafts are excluded.

### Navigation
- **Header:** the navy shell. Links in navy-100 at 0.95rem Hind, white on hover, gold-200 when active. Icon buttons are 44px circles that tint navy-800 on hover.
- **Language:** a toggle that names the other language in that language ("नेपाली" while reading English).
- **Roles.** The staff logo and panel name form a single link to the role’s overview. Staff have no search or cart. The avatar opens account and sign-out actions for every signed-in role. Buyers can also jump to orders, wishlist and messages. Escape restores focus to the avatar.
- **Work menu:** staff account pages and seller panels share one layout. From 768px a side menu (13rem, 14rem from 1024px) sits beside the page, sticky under the header and scrolling on its own when taller than the window. Items are Hind 0.95rem rows, 44px tall (36px with a mouse); the current one is a white tile with a cream-rule ring and navy text. Groups have a small uppercase caption that also names the list for screen readers. A count of what waits sits at the row's end as a navy pill, with words for screen readers. On phones the seller panel button opens the grouped links in a modal drawer. Escape closes it and restores focus. Staff account sections retain their sticky, scrolling tabs. At panel widths below 52rem, operational tables stack each record with its labels and controls.
- **Seller panel:** menu groups Orders (Orders, Returns), Shoppers (Questions, Reviews), Catalogue (Products, Restock, with the number to restock), Grow (Sales, Ads, Analytics) and Money (Payouts), under Overview. Overview opens with the business name, two actions and linked counts for products, low stock and hidden listings, then the order queue and low stock. If the order queue is clear, low stock comes first. Sellers can change a quantity directly from Overview. Each order count opens its matching view. Sales and best sellers follow on phones. An empty shop omits the best seller list. A product is one row when the panel has 49rem available (photo, name and SKU, stock, price and actions) and is edited in place in its row, never in a dialog. Analytics opens with a totals strip, sorts by any column, and folds products with no views, carts or orders behind a checkbox. A new ad campaign picks products with a search, shows them as removable chips and sketches the ad beside the form. Money held in escrow for undelivered orders is the one gold element (gold wash).
- **Rider deliveries.** Keep the cash balance visible with a retry on failure. At arrival, put the code, cash acknowledgement and confirmation above the collapsible address and parcel details. Accept Nepali and Latin digits.
- **Admin panel.** A sticky sidebar groups links by management, orders and delivery, moderation, marketing and system tools. At phone widths the same links open in a left drawer. Selecting an account or seller opens details from the right, full screen on phones. Dashboard bars show placed orders or delivered sales over the last 7, 14 or 30 Kathmandu days. Current account counts stay independent of the selected period. Overview places the five decision queues beside recent audit entries. Active queues come first. Chat reports and ads have separate links. Seller verification names the shop and certificate status before confirmation. Cash handovers repeat the rider and amount before submission. The audit log writes each entry as a sentence ("Verified seller Hamro Juta Pasal") with an icon for its kind, grouped under Kathmandu days (Today, Yesterday, then the date). A case is one surface: facts, the held money in a gold wash, then the decision inline. Both outcomes are written out in rupees before the admin chooses; the confirm button repeats the amount. A reason field is required for every decision.
- **Buyer account.** Use the navy header and cream page background. From 768px the sticky sidebar groups Profile, Orders, Wishlist and Messages above settings and Sign out. The main column starts with initials, name and email or phone sign-in. Show the newest active order or most recent order, its actual status, total and tracking link. The four segments follow the delivery stages. Personal details, saved addresses, password, notifications and privacy use separate white surfaces. The address grid uses two columns from 1024px with an outlined add action. Below 768px put three shopping shortcuts under the name and a full-width tracking action under the order. Show the email once, then editable fields. Password, notification and privacy settings expand in place above language and sign-out controls. Staff retain their role badge and work shortcut.
- **Footer.** Use a cream background and a thin top border. Shoppers see the brand, demo limits, service indicator and three groups of links. Below 640px each group expands independently and the repeated payment promise is omitted. Staff see a short demo disclosure and service indicator. Only admins see the API version.

### Product card
Photo on a cream well (square, 12px), wishlist heart top right, then category (caption), name (two lines), price, MRP and discount, and "N sellers · Cash on delivery". A sponsored card adds a gold "Sponsored" chip on the photo and "Promoted by {shop} · Why this ad?" under the meta line, and drops the recommendation reason. On the sale and deals pages a card shows the offer's price, the struck usual price and the saving as a madder chip on that same line, then the seller.

### Ads (ADR 0032)
Six reserved slots, home page only (the seller's new-campaign form sketches its ad beside the form; that sketch is not a slot and records nothing): the promo strip after the product sections (Cartmandu's own), the banner after the promo strip (rotating every 7s, paused on hover, focus and reduced motion, with dot buttons), positions 1 and 6 of the eight-card "Picked for you" grid (at most 25%), two side-by-side banners (one paid, one Cartmandu's), and one sponsored shop row. Below 640px the side-by-side banners and the shop row are left out, so a phone scrolls past two ad slots, not four. Every paid slot shows its label chip and a "Why this ad?" button that opens a dialog naming who paid and for which shopping area, with a link to About ads. An empty or failed slot collapses; while loading, it holds its height with a skeleton. Never in the hero, search results, product pages, cart, checkout, the order page or any rider, seller or admin screen.

### Festival themes (ADR 0034)
An admin gives each sale one of ten themes: Classic (Cartmandu's own navy) or a festival. A theme dresses Cartmandu's own sale surfaces: the home hero while the sale runs, the sale page header, the Deals page's sale links and the admin preview. While a festival sale runs it also dresses the shopping pages around them (Across the shop, below). It never recolours an ad slot, a product card or the navy header, never reaches a seller, admin or rider screen, and never changes a price.

| Theme | Ground | | Theme | Ground |
|---|---|---|---|---|
| Classic | `#24244f` | | Chhath | `#83360f` dusk orange |
| Dashain | `#811e33` | | Lhosar | `#123e72` |
| Tihar | `#441754` | | Eid | `#00534e` teal |
| Nepali New Year | `#14475c` | | Christmas | `#14532d` pine |
| Holi | `#562186` | | New Year | `#080b24` night |

- **Contrast:** every ground holds white text at 7:1 or more, the gold accent words at 3:1 and the hero lede (`#d9d9ec`) at 4.5:1.
- **Distinct:** any two grounds differ by a CIEDE2000 ΔE of 9 or more, so no two festivals read as one. `src/tests/festival.test.ts` checks both rules; a new theme passes them or picks another ground.
- **Artwork:** each festival is a flat scene in its own symbols (kites for Dashain, diyo for Tihar, a stupa and prayer flags for Lhosar). From 768px it fills the hero's right column, fading in from the left; on phones it is a 5.5rem strip, right-aligned under the promises, standing on the category card. The picker's swatches stay still.
- **Motion:** particles on a canvas, and the artwork's own loops (a kite's flight, a flame's flicker, a lantern's sway). They play only on screen in a visible tab. Reduced motion gets still artwork and no canvas. One 44px pause button pauses all festival motion in this browser and remembers the choice: on shopping pages it stands at the right end of the decorations, in line with the content, and stands in for the hero's and the sale header's own; the admin preview keeps its own, top right. Particles stay at a fifth of their strength behind text: the hero's text column, and on phones everything above the strip.
- **Across the shop:** while a festival sale runs, every page a shopper browses (home, catalogue, search, product, deals, sale, cart, wishlist, account, help, sign-in) wears three layers, all `aria-hidden` and never a tap target:
  - **Stripe:** 5px (3px on the mobile shopping bar) in the festival's colours along the bottom of the navy header, inside its padding, so nothing shifts: a candy-cane twist for Christmas, kite colours for Dashain, marigold beads for Tihar, the five lungta colours for Lhosar.
  - **Decorations:** a 160×32 tile repeated across the page under the header (and the category bar), scrolling away with the page: a swag with an ornament at each joint, swaying gently. Christmas hangs candy canes, baubles and stars on a pine garland with fairy lights; Dashain, kites on a string; Tihar, marigold strings and an akash kandil; Lhosar, prayer flags. 38px tall, 30px on phones; the page gains top padding while they hang, so they clear its first line.
  - **Moving layer:** light and partly see-through, over the page and under the header, the bottom bars and every dialog: two or three kites for Dashain; snow, petals, glows, colour puffs or confetti for the rest, one per 26,000 to 90,000 px² and at most 14 to 48, fewer on phones. It fades in once the page settles, draws at 30fps, stops in a hidden tab and never starts under Data Saver or reduced motion.
  - Checkout, payment, order tracking and messages keep only the stripe: nothing moves where a buyer pays, confirms a delivery or chats. A sale page wears its own festival, even before the sale starts; an ended sale's page wears the running one.
- **Only what you can buy:** the theme shows from the sale's start, but its name, clock and "Shop the sale" appear only once at least one offer is available (`available_offers` on `/sales/current`, counted as the sale page lists them). Until then the hero keeps "Start shopping". The upcoming banner and the Deals links skip empty sales too.
- **Picking a theme:** once both dates are set, the picker marks the festivals near them (up to 21 days after the sale or 7 days before it) with their date, and a new sale takes the nearest one until the admin picks. If the chosen festival isn't near the dates, an amber note names its next date and offers the nearest one. The dates come from `festivalCalendar.ts`, the government's 2083 BS holiday list and estimates after it, to 14 April 2028; beyond that the picker says so and suggests nothing. Adding a year is a data edit.

### Money Thread (signature)
A horizontal ordered list of 3 to 5 knots joined by a 2px line, each step labelled underneath in caption text. Reached steps are filled gold and the line fills to the current knot, which carries `aria-current="step"` and a halo. On the navy shell, unreached knots are hollow navy; on cream they are hollow cream-rule. A preview with no step reached (before placing an order) shows gold outline knots with full-strength labels. The fill animates once on arrival (`thread-fill`, 700ms, cubic-bezier(0.16, 1, 0.3, 1)); reduced-motion users get the finished state.

The buyer protection dialog explains payment, receipt and OTP confirmation without displaying a sample code. The account summary links to the active delivery. The order page shows the remaining cash due and explains expired delivery codes. It never reveals the real delivery code.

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
- **Don't** add authored motion beyond the thread, the ad banner's rotation and festival motion. All three stop under reduced motion; festival motion also stops off screen and from its pause button.
- **Don't** let a festival theme recolour an ad, a product card or the navy header, dress a seller, admin or rider screen, or move anything where a buyer pays, tracks an order or chats; and don't add a theme whose ground fails the contrast and ΔE rules.
- **Don't** put a label or kicker above a heading.
- **Don't** use gold for waiting or pending; waiting is navy.
- **Don't** show search or the cart to riders and sellers.
- **Don't** claim anything the build does not do; demo limits are stated in the footer.
- **Don't** place an ad outside the six home slots, or show one without its label and who paid.
