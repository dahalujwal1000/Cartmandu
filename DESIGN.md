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
    fontSize: "3rem"
    fontWeight: 900
    lineHeight: 1.12
  headline:
    fontFamily: "Merriweather, Hind, ui-serif, Georgia, serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "Merriweather, Hind, ui-serif, Georgia, serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.3
  price:
    fontFamily: "Hind, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    fontFeature: "tnum"
  body:
    fontFamily: "Hind, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Hind, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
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

Cartmandu leads with a shoppable collection or a running sale. The buyer protection promise sits directly below it, large enough to read at a glance. Tracking stays in the navigation and buyer account. Category tiles, product photos and labelled ads sit on the warm cream background.

The density is a phone shopper's: two product columns at 360px, 44px touch targets everywhere (48px and up on rider screens), and one sticky header with search on every shopping page. Photos lead the catalogue; boxes appear only where grouping needs them.

**Key Characteristics:**
- Navy shell (header and first collection), cream ground, gold for the one primary call and for "Sponsored".
- Merriweather for headings; Hind for everything you read, tap or type, in English and Nepali.
- The hero never carries an ad. Paid placements live only in fixed, labelled slots (see Ads).
- Around a festival, the first panel greets the shopper and every shopping page hangs its decorations. The navy header, cards and ads stay Cartmandu (see Festival themes).
- Products shot on white sit on a white tile with a cream-rule hairline, so a white product looks white. Other photos fill their frame. Hairlines group; surfaces only where grouping needs them.
- Every role gets its own header: riders and sellers never see the shop.

## Colors

Navy and cream, with gold, madder and juniper each owning one meaning.

### Primary
- **Navy Shell** (navy-shell): the sticky header, the category row, the catalogue fallback and the at-door card. Panels and adverts may also use its two quiet relatives, night blue (#1f3557) and night plum (#3a2950); no other dark ground. **Navy Deep** (navy-deep) is primary-button hover; **Navy Line** (navy-line) outlines controls on the shell.
- **Navy Action** (navy-action): primary buttons on cream, links, "View all", the selected option ring and the search button.
- **Navy Mist** (navy-mist): secondary text on the shell.

### Secondary
- **Gold** (gold): the hero’s main action, the accent in the fallback headline, the cart count and the promo strip. On cream it never carries text.
- **Gold Ink on Gold Wash** (gold-ink on gold-wash): the "Sponsored" chip, and protected-money surfaces: the promise under the hero, "Buyer protection" on the product page and at checkout, held payments and deposits.

### Tertiary
- **Madder** (madder): discounts only, and only from 10%. A discount of 5 to 9% stands in plain words beside the old price; less is not mentioned.
- **Juniper** (juniper on juniper-wash): delivered, done, best price, and the "Money held by Cartmandu" strip.

### Neutral
- **Cream** (cream): the page ground and frames without a photo. **Cream Shade** (cream-shade): the footer and skeletons. **Cream Rule** (cream-rule): hairlines and surface borders.
- **Ink and Ink Soft** (ink, ink-soft): body text, then metadata and placeholders (ink-soft passes 4.5:1 on cream).
- **White**: surfaces, fields, the search bar, the category tile panel and the tile behind a product shot on white. Never tint or blend a product photo.

### Named Rules
**The Labelled Money Rule.** Anything someone paid to put on the page says so in words ("Ad", "Sponsored", "Sponsored brand") and names who paid. Cartmandu's own promotions say "From Cartmandu".

**The One Meaning Rule.** Madder means discount, juniper means delivered or good news. Neither is decoration.

## Typography

**Display Font:** Merriweather (700 and 900, then Hind, then Georgia). The files hold these two weights with the letters we use, under the name "Cartmandu Serif" (`src/assets/fonts/README.md`)
**Body Font:** Hind (400 to 700, with Noto Sans Devanagari, then the system sans)
**Nepali digits:** ०–९ come from Mukta, in both stacks before Hind, because Hind draws them as 0–9.
**Loading:** the files are ours (`src/assets/fonts`). Text shows at once in a device font sized to the same widths and heights (`styles/fonts.css`), so the swap moves nothing. Don't preload them: that delays the first text on a slow phone. A new weight or letter costs every visitor time (`fonts.test.ts` has the limits).

**Character:** Merriweather is a sturdy, high-x-height serif that reads at headline size on cheap phone screens. Hind is a plain humanist sans designed for Devanagari and Latin together, so English and Nepali set at the same size and weight.

### Hierarchy
Nine sizes, named in `styles/index.css` and used by name only (`typeScale.test.ts` refuses a number in a class): 13, 15, 16, 18, 20, 24, 30, 36 and 48px (`text-xs` to `text-5xl`).

- **Display** (900, fluid from 2rem to 2.75rem, line-height 1.12): the home headline only.
- **Headline** (700, 1.875rem to 2.25rem): page titles (h1).
- **Work title** (700, 1.5rem on phones to 1.875rem, -0.015em): the h1 of the account page and of every seller and admin page, so the work, not the heading, fills the first screen. Under it at most one **Lead** paragraph (400, 0.9375rem, ink-soft, up to 78ch).
- **Title** (700, 1.5rem): section headings (h2) such as Picked for you and New arrivals, and every section of a product page.
- **Panel title** (700, 1.125rem, -0.01em): h2s inside account, seller and admin surfaces (Profile, Needs you, Waiting for a decision).
- **Price** (700, Hind, tabular figures): 1.125rem on cards, 1.25rem from 640px, 1.875rem and more on the product page.
- **Product name** (600, 1rem): cards and lists a shopper reads.
- **Body** (400, 1rem, 1.5): descriptions, addresses, notes; keep running text near 65ch.
- **Label** (600, 1rem on buttons, 0.9375rem on chips and in navigation).
- **Small** (400 to 600, 0.9375rem): what stands beside or under the main text, tables, forms.
- **Caption** (400, 0.8125rem, ink-soft): card metadata, "Promoted by", photo credits. Nothing is smaller.

### Named Rules
**The Two Voices Rule.** h1 and h2 speak in Merriweather; anything you tap, type into or scan in a list speaks in Hind.

**The Whole Number Rule.** Prices and order numbers never break.

## Layout

Pages stop at 1180px, with 16px side padding, increasing to 24px from 640px. From 1536px, pages with rows of products grow to 1440px (`--page`, `styles/index.css`): home, all products, search, a category, all categories, deals, sales, gifts and shops. The header, menu and footer grow with them on every shopping page, so they keep their place from page to page. Pages to read or pay on (one product, cart, checkout, orders, account, help) stay at 1180px in the middle, and so do the seller, rider and admin pages, with their header.

Product cards stand in rows of the same size on every page (`CardGrid`). A card on a computer is about 160 to 240px wide, and no row is left half empty while there are products to fill it: a page asks for as many as fill its rows (`useColumns`).

| Screen | Beside the filters | Full page | Page to read or pay on |
|---|---|---|---|
| Phone, below 640px | 2 | 2 (home: some rows are swiped) | 2 |
| Tablet, below 1024px | 3 | 3 (home: 2 or 3 bigger cards) | 3 |
| Small computer, from 1024px | 4 | 4 | 4 |
| Laptop, from 1280px | 4 | 5 | 5 |
| Big screen, from 1536px | 5 | 6 | 5 |

Below 1024px every page of the shop has the same sticky 60px header with three places; see Phones. Scrolling down past 80px leaves the first two in a 52px bar. An upward scroll of 16px restores the full row. The language button names its visible code and the language it switches to. The search opener includes the visible placeholder or current query in its accessible name. The page keeps the same space for the header throughout. The transition takes 200ms and is disabled with reduced motion.

On desktop the 68px primary row stays pinned while the category links scroll away.

New product pages open at the top. Back and Forward retain native scroll restoration. Below 640px, sort and filters sit directly beneath the browsing header at both heights. The filter drawer starts with price, size, rating and brand. Categories expand on demand and Show results stays at the bottom.

The home carousel sits in line with the product grid. Its first collection is “Gifts from Nepal” on navy, followed by electronics, women’s fashion, home and living, and deals. Each panel has one gold shopping action and its own dark background. Skip missing or sold-out collections. With one panel, hide the controls. With none, offer “Start shopping” for the full catalogue. Ads stay in their labelled placements farther down the page.

Show one linked product photo on phones. From 768px, add a second photo and a short description. For handicrafts, prioritize the lokta notebook, brass singing bowl and felt coasters. Omit the description if any of those three is unavailable. If a photo fails, try another in-stock product from the same collection and keep the collection link.

A running sale with something to buy comes first. Without one, the greeting of the festival the shop wears does. Classic sales use photos from eligible sale offers only, up to three from 768px. Each links to the corresponding offer. Festival sales and greetings use the festival's artwork. “Sellers are paid after you confirm delivery” and “How it works” stay below the carousel. The promise is semibold navy on a gold-wash strip with a gold shield, 18px from 640px and 16px on phones.

Rotate every six seconds with a 450ms horizontal transition. Support swipe, mouse drag, arrow keys, dot buttons and desktop arrows. Keep vertical touch scrolling native. Stop rotation on hover, keyboard focus, drag, a hidden tab or an off-screen carousel. A manual pause lasts until Play. With reduced motion, change panels only on request and skip transitions.

Wide screens show eight category shortcuts. Below 1024px, one row combines Deals, Tech, Groceries, Living and All. All opens the page with every category. Skip missing categories. The buyer account and guest footer keep the seller registration link. Category sections exclude products already shown in earlier sections. On the home page no product appears twice either: the first row that has it keeps it, a paid placement always does, and only "Recently viewed" may repeat one. New arrivals take the newest product of each category in turn, so one shop's big delivery never fills the row.

**Women, Men and Kids** stand right under the shortcuts as three photo tiles side by side, on phones too, in the website and the app (`features/storefront/shopFor.json`, `ShopFor.tsx`, `ShopForTiles.kt`). One word under each photo; from 1024px the word stands beside a photo 88px high, so that all three are on the first screen of a 1366×768 laptop (`laptop.spec.ts`). Screen readers hear the category as well ("Kids · Kids' Fashion"). The photos show clothes, never recognisable children. A category that an admin hides loses its tile. The photographers are named on the About page and on the app's licences page. Kids' Fashion and Babies & Toys link to each other with "See also".

A marked parcel icon opens the priority delivery. Product recommendations, four deals, the handicrafts story and up to four recently viewed items precede promotional banners and new arrivals. “How it works” opens a three-step buyer protection dialog. The product page, checkout and Help and policies footer offer the same explanation. Desktop catalogue filters sit in a left column, the same on the full list, a search and a category's page. They list only categories with something among the results, plus the chosen one. Below 1024px the catalogue uses a filter drawer. On phones five tabs stand at the bottom; see Phones.

### Phones

Below 1024px the shop works like a shopping app: one bar at the top, one at the bottom, products in between (`MobileShopHeader`, `PhoneTabs`, `styles/phone.css`).

| Page | Left | Middle | Right | Bottom |
|---|---|---|---|---|
| Home | mark | search | EN or NE | five tabs |
| Lists, gifts, orders, account, sign-in, help | Back | search | EN or NE | five tabs |
| Cart | Back | search | EN or NE | "Proceed to checkout", and under it the tabs |
| One product | Back | search | Cart with its number | "Buy now" and "Add to cart" |
| Checkout, payment, a chat | Back | search | Cart with its number | the page's own button or writing box |

- **Tabs:** Home, Categories, Cart with its number, Orders, Account (or "Sign in"). One short word each, never two lines. A red dot on Orders marks an order on its way, and the tab opens it; one on Account means something new is inside. Each screen has exactly one way to the cart.
- **Nothing gets lost:** Notifications, Wishlist and Messages are the first three buttons of the account page. The language is also in the footer of every page. Back on a page that was opened directly leads home, and from a product to the catalogue.
- **Categories page** (`/categories`), the same in the app: a rail on the left, a quarter of the width, and what is in the chosen entry on the right. The parts:
  - **Rail** on cream: a 24px line icon with a short name under it ("Devices", not "Electronic Devices"). Deals first, on the website the festival's gifts under them, then Nepali Handicrafts, the other categories in the shop's order, and "All products" at the end. The chosen entry is white with a 4px navy line on its left, navy icon and semibold name. The rail scrolls by itself and stays in place; choosing an entry shows it from its top. From 1024px the icon stands beside the name, so that nearly all entries fit on the screen.
  - **Right side** on white: the full name and "See all 50" beside it. Then a tile for each subcategory, the fullest first: gold-ink icon on cream shade, name, "21 items". Under a thin line "New in Health & Beauty" with the newest products. Deals and "All products" show products only.
  - **Small product tile**, only here: photo, name on two lines, price, "with local delivery", and on a deal the saving. No heart, stars or sellers.
  - Two tiles in a row on a phone, four from 640px, six from 1024px, always in whole rows of products. With large text they go one below the other.
  - Icons are [Tabler Icons](https://tabler.io/icons) (MIT) and five of our own in the same line, in `features/catalog/categoryIcons.json`; the short names are in `i18n/categoryShort.json`. The app packs both files. A new subcategory gets the icon of its main category, a new main category a box.
  - A missing number shows nothing, never "0" by mistake. New products that don't load leave the tiles alone, without an error.
- **One product:** the photo from edge to edge with share and heart on it, then price, name, options, seller and delivery. The photo is square, and lower only where the price would slip off the first screen. The photographer's name, which many licences ask for, stands in "About this item". The link to the category is at the end.
- **First screen:** at 360×640px the first photo of every list and the price of a product are visible without scrolling. Titles and spaces are smaller than on a computer, and choices stand in one row that scrolls sideways, "Everything" first (`.chip-row`). On a category's page, in the website and the app, the edge of that row fades and has an arrow wherever more parts are hidden (`ChipRow.tsx`, `MoreAside.kt`).
- **Rows to swipe:** on the home page the festival's gifts, deals and new arrivals show two cards and a piece of the third (`.swipe-row`). "Popular right now" stays a grid of eight, so at most a quarter of it is paid.
- **Bars at the bottom** (`.phone-tabs`, `.page-actions`) are white, above the phone's own line (`env(safe-area-inset-bottom)`), and never cover the footer, each other or a message such as "Undo". On a phone held sideways the tabs are 48px high, with the words beside the icons.
- Pulling down reloads the page and pinching zooms, as everywhere on the web.

Use a single particle layer on decorated pages. The hero and banners keep their still illustrations while the page animation runs. On larger screens the house promotion fills an empty leaderboard slot. New arrivals precede split banners and sponsored shops.

Use control-border for fields and secondary buttons, brass-700 for ratings on light surfaces and stone-500 for unticked prices. In Nepali a product shows its full Nepali name, model number included; a name of one or two words gets the English name beside it, and the product page shows the English name under the heading, so similar items remain distinguishable.

## Elevation & Depth

The category panel uses a thin border. Two soft shadows lift elements above the page.
- **Float** (`--shadow-float`): overlays above the current page.
- **Badge** (`--shadow-badge`): popovers.

**The One Elevation Rule.** An element declares depth once, as a border or a shadow, never both.

## Shapes

Gently rounded and consistent: 8px on controls (buttons, fields, option cards), 12px on surfaces and product photos, 16px on feature cards (the at-door card, the placed banner, the product hero image) and full pills for chips, badges and the search bar. Knots on the money thread are 16px circles; the current knot carries a soft 4px gold halo.

## Components

### Buttons
- **Shape:** gently rounded (8px; 10px for the search button), 44px minimum height, 16px side padding, Hind 600 at 0.9375rem.
- **Hero** uses one gold shopping action with navy text. “How it works” is underlined in the buyer protection row. A running sale with available offers uses “Shop the sale”.
- **Primary:** Navy Action with white text; hover deepens to navy-deep. Disabled turns cream-rule with ink-soft text. The Place order button carries the total after the label, hidden from screen readers so its name stays "Place order".
- **Secondary:** white with a cream-rule stroke and ink text; hover darkens the stroke.
- **Danger:** red-700 with white text, only on the confirm step of a decision that can't be undone: a cancellation, a failed delivery, rejecting a seller or an ad, removing a review, ending a sale.
- **Quiet:** a text button (12px side padding, 44px tall) that tints on hover, for the many actions in a list: Edit and View in shop on a product row, Hide on a category. Row actions that open a destructive step (Reject, Delete) are quiet red-800; Deactivate is quiet ink-soft and tints red on hover.
- **Pressed:** buttons, chips, the round icon buttons and the phone's bottom bar darken and give a little (scale 0.97) while pressed (`press`, and `press-navy` on the shell). Phones have no hover, so this is the only sign that a tap has landed. Under reduced motion only the colour changes.
- **Rider scale:** 56px tall and 1.125rem on the rider's Arrived and Confirm actions.

### Chips
- **Style:** white pill with a cream-rule stroke, 44px tall, 16px padding; on phones they stand in one row that scrolls sideways, edge to edge; on wider screens they wrap.
- **State:** selected is navy-deep with white text.
- **One look for "which one is on":** filled navy, everywhere. Round chips filter a list; the joined buttons (`Segmented`) choose what one graph or page shows. No underlined or pale-blue tabs in the seller and admin pages.
- **Filters:** list filters (a seller's products, the admin's sellers, the audit log) are the same chip with `aria-pressed`, the count after the label in a smaller weight, sharing a row with the search field from 640px.
- **To add:** what a seller's product still lacks ("Add photos") is a white pill with a dashed stone-400 stroke, 44px tall. A dashed stroke always means something that is not there yet.

### Status chips
Small pills (0.8125rem, 600, 2px by 10px, a hairline ring in their own hue) that always carry words: navy for waiting or in progress (Waiting, the admin role), juniper for running, verified or done, red for rejected or deactivated, stone for plain facts (a role, Paused, Hidden, No certificate yet). Gold never marks a status; it stays with money. Order statuses keep their own badge (`OrderStatusBadge`), the same words and colour on every page.

### Empty states
One surface, centred: a bold line saying what is missing, at most one line on what happens next, and at most one action ("Add a product", "Open the audit log"). Never a lone grey sentence in a box. Where a shopper has reached a dead end (page not found, no results, nothing to check out), the categories and four new products follow under it.

### The handicrafts story
"Made in Nepal" is the one section of the home page that is not a grid: a large photo of one piece, a heading, one sentence, three more pieces with their prices, and the way to the category. Only local products in stock that are not on the page yet; with fewer than four there is no story. It costs no request of its own: the hero asks for the same products.

### The Dhaka band
A 24px strip in the diamonds of Dhaka cloth, navy with gold hearts (`DhakaBand`). It marks edges: the top of the shop's footer, an empty page, the handicrafts story. The sign-in panel wears it large and quiet. Decoration only, so hidden from screen readers. Never on product cards, controls or staff pages.

### Local and in season
In the rows of the home page, products made in Nepal lead, and what is bought in the other half of the year (a fan in December) comes last. It is still sold and found. "Popular" stays true: a local product only leads from among the best sellers.

### Loading
A page that is still loading shows cream-shade boxes in the shape of what comes next (a photo with the lines under it, rows, a card), never one block or a lone "Loading…". Nothing already on screen moves when the content arrives: whatever may come late keeps its place from the start. The page area is at least one screen tall, so the footer never shows first. The boxes pulse, and keep still under reduced motion.

### Overlays
Drawers, the phone search, the sign-in sheet and small dialogs arrive over a dark ground in 180ms (the phone sign-in sheet in 240ms) and leave the way they came, a little faster, the ground fading with them. From the first moment of leaving the page takes taps, scrolling and the focus again. Under reduced motion they come and go at once.

### Undo notice
Adding to the cart answers right by the button: a juniper-50 strip with a check, how many the cart now holds and "View cart". On phones it opens above the button in the fixed bar. "Add to cart" and "Buy now" stay where they are. Removing a cart line shows a navy bar: what was removed, "Undo" and a close button. It floats above the checkout bar and the tabs (24px from the bottom on wider screens), so it shows wherever the shopper had scrolled to. It takes the keyboard focus and has no timer.

A heart fills at the tap, before the server has answered; if saving fails it goes back, and the same navy bar says why. A product taken off the wishlist keeps its place until the shopper leaves the page, its photo faded and "Undo" where "Add to cart" was, so nothing moves under the finger.

### Connection strip
Without a connection every request waits and goes on by itself when it is back. One amber line under the header says so ("No internet. We continue when it is back."), on every page and in every panel. It lies over the page, so nothing moves, and it comes after 0.8 seconds, because a phone that changes from Wi-Fi to mobile data has no connection for a moment. Pages must not add a message of their own for this.

### Day lists
Notifications and the audit log sit under Kathmandu day headings (Today, Yesterday, then the date). Each line has an icon tile in the tone of the matching order badge, and only the time, because the heading has the day.

### Conversations
A conversation fills the screen and has no footer: the messages scroll, the writing box stays at the bottom. The payment safety note is the first thing in the messages.

### Switches
Turning an ad campaign on or off is a switch, not a button: 44px target, 44 by 24px track, juniper when on, stone when off, its label naming the campaign. The knob slides in 200ms, and jumps under reduced motion.

### Graphs
One figure at a time on one scale that starts at zero and has round steps. What is drawn, and for which days, is chosen in a segmented control: radio buttons side by side in one white frame, 44px tall, the chosen one navy; four choices stand two by two on phones. Bars are navy, grid lines cream-rule; the day being read turns gold on a faint navy band. The line above the bars gives the total, or that day: the one under the mouse, under a finger sliding along, or chosen with the arrow keys. There are no floating tooltips, and nothing grows or slides in. Screen readers also get the figures as a table. A figure with nothing to draw says so in words.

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
- **Error / Disabled:** an invalid field takes a red-600 stroke and a red-700 message below. In every form a failed submit moves focus to the first invalid field and brings it into view, and optional fields say so in their label.
- **Header search** uses a 44px white field with a 10px radius. Desktop keeps a labelled Search button. On phones the whole field opens a full-screen search dialog with categories, recent queries and product suggestions with photos and prices. The list fits above the keyboard. Escape, Back and the arrow return to the previous screen. Selecting a result replaces the dialog in browser history.
- **Recent searches** are the five latest distinct queries submitted in the mobile dialog on this browser. Clear removes them, as does sign-out or a change of account. Suggestion taps and abandoned drafts are excluded.

### Navigation
- **Header:** the navy shell. Links in navy-100 at 0.9375rem Hind, white on hover, gold-200 with a gold bar when active (Deals is always gold, so colour alone is not enough). Icon buttons are 44px circles that tint navy-800 on hover.
- **Categories:** “All categories” opens the complete list from the left on computers, with a tick at the category you are in. From 1024px the row beside it marks that category too, also on its subcategories and on the filtered product list. A category that is normally only in the menu joins the row while you are in it.
- **Language:** a toggle that names the other language in that language ("नेपाली" while reading English).
- **Roles.** The staff logo and panel name form a single link to the role’s overview. Staff have no search or cart. The avatar opens account and sign-out actions for every signed-in role. Buyers can also jump to orders, wishlist and messages. Escape restores focus to the avatar.
- **Work menu:** staff account pages and seller panels share one layout. From 768px a side menu (13rem, 14rem from 1024px) sits beside the page, sticky under the header and scrolling on its own when taller than the window. Items are Hind 0.9375rem rows, 44px tall (36px with a mouse); the current one is a white tile with a cream-rule ring and navy text. Groups have a small uppercase caption that also names the list for screen readers. A count of what waits sits at the row's end as a navy pill, with words for screen readers. On phones the seller panel button opens the grouped links in a modal drawer. Escape closes it and restores focus. Staff account sections retain their sticky, scrolling tabs. At panel widths below 52rem, operational tables stack each record with its labels and controls.
- **Finding a product (sales, ads):** a search field over a list with a row for each product, however many sizes it has: photo, name, stock of all sizes, number of sizes and price ("from" when sizes differ). Never a select with the first products.
- **Seller panel:** menu groups Orders (Orders, Returns), Shoppers (Questions, Reviews), Catalogue (Products, Restock), Grow (Sales, Ads, Analytics) and Money (Payouts), under Overview. Orders to ship, returns to decide, unanswered questions and listings to restock show their number in the menu. Overview opens with the business name and two actions, then the figures (linked counts for products, low stock and hidden listings), the order queue and low stock; below 1024px the order queue comes before the figures. From 1024px low stock goes first when the order queue is clear. Sellers can change a quantity directly from Overview. Each order count opens its matching view. Orders opens on what must be shipped, longest waiting first; each line shows the photo, the option and, in Nepali, also the exact English name, because many products share one Nepali name. After Ship, a message with the packing slip stays in view until it is closed. Restock lists only what to order now or what is out of stock; the rest waits behind one button. A half-written product stays in the browser tab until it is added or cleared. Sales and best sellers follow on phones. An empty shop omits the best seller list. A product is one row when the panel has 49rem available (photo, name and SKU, stock, price and actions) and is edited in place in its row, never in a dialog. A product that comes in sizes is named once, with a line per size under it (size, SKU, stock, price, Edit). "Edit all sizes" replaces the lines with one form: the stock of each size first, then a price and delivery for all. A field that differs per size starts empty, says so and changes nothing while it stays empty. In a filtered list some sizes may be missing, so the button counts what it edits ("Edit these 2 sizes"). A page of the list never ends in the middle of a product. Sizes are chosen with the same keys the buyer sees (`option`), several at a time, in groups with a heading ("EU shoe sizes", "Letters", "Waist in inches") that follow from the category; a size that is not there is typed in and becomes a key too. A stock field appears for each chosen size, and one message under them speaks for all that are wrong. Analytics opens with a totals strip, then two graphs of one chosen figure (by day, and the five best products), then the products, which sort by any column, with those without views, carts or orders folded behind a checkbox. A new ad campaign picks products with a search, shows them as removable chips and sketches the ad beside the form. Money held in escrow for undelivered orders is the one gold element (gold wash).
- **Rider deliveries.** Keep the cash balance visible with a retry on failure. At arrival, put the code, cash acknowledgement and confirmation above the collapsible address and parcel details. Accept Nepali and Latin digits.
- **Admin panel.** A sticky sidebar groups links by management, orders and delivery, moderation, marketing and system tools. At phone widths the same links open in a left drawer. Selecting an account or seller opens details from the right, full screen on phones. Dashboard bars show placed orders or delivered sales over the last 7, 14 or 30 Kathmandu days. Current account counts stay independent of the selected period. Overview places the six decision queues (with chat reports) beside recent audit entries. Active queues come first. Ads have a separate link. Orders finds any order for someone on the phone: one short row each, which opens to the same facts as a case, read only. Seller verification names the shop and certificate status before confirmation. Cash handovers repeat the rider and amount before submission. The audit log writes each entry as a sentence ("Verified seller Hamro Juta Pasal") with an icon for its kind, grouped by day (Day lists). A case is one surface: the buyer's own words, facts with phone numbers to tap, the held money in a gold wash, then the decision inline. Both outcomes are written out in rupees before the admin chooses; the confirm button repeats the amount. When no money would move, the choice says so ("Close without a refund"), never "Rs. 0". Category groups start closed, and an empty category is deleted on a second tap. A reason field is required for every decision.
- **Buyer account.** Use the navy header and cream page background. From 768px the sticky sidebar groups Profile, Orders, Wishlist and Messages above settings and Sign out. The main column starts with initials, name and email or phone sign-in. Show the newest active order or most recent order, its actual status, total and tracking link. The four segments follow the delivery stages. Personal details, saved addresses, password, notifications and privacy use separate white surfaces. The address grid uses two columns from 1024px with an outlined add action. Below 768px put three shopping shortcuts under the name and a full-width tracking action under the order. Show the email once, then editable fields. Password, notification and privacy settings expand in place above language and sign-out controls. Staff retain their role badge and work shortcut.
- **Footer.** Use a cream background with the Dhaka band on its top edge. Shoppers see the brand, how to pay, the demo limits and three groups of links; the service indicator appears only when the service is down. Don't name online wallets here: which ones are switched on differs per server, and only checkout knows. Keep developer notes for staff. Below 640px each group expands independently and the repeated payment promise is omitted. Staff see a short demo disclosure and service indicator. Only admins see the API version.

### Product card
On phones, align the square photos, reserve two lines for names and keep the price immediately below each name. Sponsored cards keep the sponsor name, disclosure and explanation link. A card asks the same price as the product page does before a district is chosen: delivery near the seller included, and a running sale price counts. A card can't know what delivery costs elsewhere or whether cash is taken there, so it says "with local delivery" and never promises cash. The product page shows the selected item price and delivery fee underneath the total. The price chart uses the lowest daily item price before delivery, with today's sale price as its last point.

Square photo with 12px corners, wishlist heart top right (madder once saved, tap again to remove; on phones a 32px circle in a 44px tap area), then on every kind of card the same lines in the same order: category (caption, from 640px), name (two lines), the price followed by "with local delivery", under it the old price and the saving if there is one, and "N sellers" (with "· No cash on delivery" when none of them takes it anywhere). A sponsored card adds a gold "Sponsored" chip on the photo and "Promoted by {shop} · Why this ad?" under the meta line, and drops the recommendation reason. On the sale and deals pages both prices are the offer's own, delivery included, and the last line names the seller.

The deals page never runs dry and never stretches the word deal. Real deals come first, or one line saying that there are none. "Smaller price drops" (5 to 9% below the usual price) follow. With fewer than eight cards above, "Well below the printed price" closes the page: products 10% or more below their MRP, with the sentence why that is not a deal.

### Ads (ADR 0032)
Six reserved slots, home page only (the seller's new-campaign form sketches its ad beside the form; that sketch is not a slot and records nothing): the promo strip after the product sections (Cartmandu's own), the banner after the promo strip (up to three ads, 7s each, the next fading in over the last in 400ms; it stands still under the mouse, a finger, the keyboard focus and reduced motion; dot buttons 32 by 28px; as tall as its tallest ad, so the page below never moves), positions 1 and 6 of the "Picked for you" grid (two rows, eight to twelve cards; at most 25%), two side-by-side banners (one paid, one Cartmandu's), and one sponsored shop row. Below 640px the side-by-side banners and the shop row are left out, so a phone scrolls past two ad slots, not four. Every paid slot shows its label chip and a "Why this ad?" button that opens a dialog naming who paid and for which shopping area, with a link to About ads. An empty or failed slot collapses; while loading, it holds its height with a skeleton. Never in the hero, search results, product pages, cart, checkout, the order page or any rider, seller or admin screen.

### Festival themes (ADR 0034, ADR 0038, ADR 0048)
There are eleven themes: Classic (Cartmandu's own navy) and ten festivals. They are used in two places that do not depend on each other. **The shop** wears a festival from 14 days before it until its last day, following the calendar, unless an admin chooses one festival or none (Across the shop, below). **A sale** wears the theme its admin gave it on Cartmandu's own sale surfaces: its slide in the home hero, the sale page header, the Deals page's sale links and the admin preview. A theme never recolours an ad slot, a product card or the navy header, never reaches a seller, admin or rider screen, and never changes a price.

| Theme | Ground | | Theme | Ground |
|---|---|---|---|---|
| Classic | `#24244f` | | Chhath | `#83360f` dusk orange |
| Dashain | `#811e33` | | Lhosar | `#123e72` |
| Tihar | `#441754` | | Eid | `#00534e` teal |
| Nepali New Year | `#14475c` | | Christmas | `#14532d` pine |
| Holi | `#562186` | | New Year | `#080b24` night |
| Teej | `#8c1257` | | | |

- **Contrast:** every ground holds white text at 7:1 or more, the gold accent words at 3:1 and the hero lede (`#d9d9ec`) at 4.5:1.
- **Distinct:** any two grounds differ by a CIEDE2000 ΔE of 9 or more, so no two festivals read as one. `src/tests/festival.test.ts` checks both rules; a new theme passes them or picks another ground.
- **Artwork:** each festival is a flat scene in its own symbols (kites for Dashain, diyo for Tihar, a stupa and prayer flags for Lhosar, green pote and a tilhari for Teej). The scene fills the right side of the panel to its top, right and bottom edges and fades towards the words. On phones it is cropped to its main object (`focus` in `FestivalArt.tsx`), which stands clear of the words. Over a scene the dots, arrows and pause button stand on a dark pill, because a scene can be as pale as snow. The picker's swatches stay still.
- **Motion:** particles on a canvas, and the artwork's own loops (a kite's flight, a flame's flicker, a lantern's sway). They play only on screen in a visible tab. Reduced motion gets still artwork and no canvas. One 44px pause button pauses all motion, the home slides and the ad banner included, and remembers the choice in this browser: on shopping pages it stands at the right end of the decorations, in line with the content, and stands in for the hero's and the sale header's own; the admin preview keeps its own, top right. Particles stay at a fifth of their strength behind the copy on all screen sizes.
- **Weight:** Dashain and Tihar are worn in full from the first day. Every other festival starts light (ornament, stripe, decorations, banner) and gets its moving layer in its last three days, its own days included. A sale page and a festival chosen by an admin are worn in full.
- **Ornament on the logo:** one small still drawing on the cart (a kite, a diya, a Santa hat), in the shop's two headers only, `aria-hidden`. The logo keeps its shape, colours and sun.
- **Menu:** "Dashain gifts" in the gold of Deals, right after it; on phones "Gifts", and the first shortcut. Not there when no festival is worn.
- **Across the shop:** while the shop wears a festival, every page a shopper browses (home, catalogue, search, product, deals, sale, cart, wishlist, account, help, sign-in) wears three layers, all `aria-hidden` and never a tap target:
  - **Stripe:** 5px (3px on the mobile shopping bar) in the festival's colours along the bottom of the navy header, inside its padding, so nothing shifts: a candy-cane twist for Christmas, kite colours for Dashain, marigold beads for Tihar, the five lungta colours for Lhosar.
  - **Decorations:** a 160×32 tile repeated across the page under the header (and the category bar), scrolling away with the page: a swag with an ornament at each joint, swaying gently. Christmas hangs candy canes, baubles and stars on a pine garland with fairy lights; Dashain, kites on a string; Tihar, marigold strings and an akash kandil; Lhosar, prayer flags. 38px tall, 30px on phones; the page gains top padding while they hang, so they clear its first line.
  - **Moving layer:** light and partly see-through, on the cream ground behind every word, photo, card and bar, so nothing ever lies over something to read: two or three kites for Dashain; snow (pale blue crystals and soft flakes, no white discs with an edge), petals, glows, colour puffs or confetti for the rest, one per 26,000 to 90,000 px² and at most 14 to 48, fewer on phones. It fades in once the page settles, draws at 30fps, stops in a hidden tab and never starts under Data Saver or reduced motion. It never runs on a product page, where people read and compare.
  - Checkout, payment, order tracking and messages keep only the stripe: nothing moves where a buyer pays, confirms a delivery or chats. A sale page wears its own festival, even before the sale starts; an ended sale's page wears the shop's.
- **Greeting:** the first slide wishes a happy festival and says when it is, on one short line ("It's on Fri 25 Dec."). Its button leads to the shelf. On phones the button says "See ideas", with the festival in its accessible name. Two real gifts with their prices stand in front of the picture (one below 64rem and on phones), and are not on the shelf too; the picture moves towards the words so that its best part stays in sight. When two festivals share a day, the other one is wished in gold under the first. A running sale takes the first place and carries the greeting above its name, unless it belongs to another festival.
- **Shelf:** "For Christmas", one shelf below the category shortcuts, two rows of cards (eight to twelve on a computer; on phones one row of four to swipe) of different kinds of things. Each card ends with its own last day to order; one sentence and a district field above them say where to and by when. A card that can't arrive in time is not shown. When nothing can, and on the day itself, the shelf is called "Still looking for a gift?" and each card says when it should arrive. Below it, on phones beside its name, is "See all gifts"; the festivals that come next follow. No countdown, no "hurry", no colour of its own: a date is information, not pressure. The shelf, the paid cards, "Picked for you" and "New arrivals" never repeat a product.
- **Gift page:** `/gifts/dashain` in the festival's own look: the sale page's header, one sentence about the dates with a district field, two rows of chips (who it is for, up to how much; on phones one row to swipe) as pressed buttons, the number of gifts and the usual cards. A chip that would lead to nothing is not shown. The filters are in the address.
- **On a product page:** one line under the delivery days once a district is chosen: "Should arrive before Christmas. Order by Sun 20 Dec.", "May arrive after Christmas." or "Should arrive after Christmas." In the ordinary text colour, no icon and no warning colour.
- **Only what you can buy:** a sale gets its slide, clock and "Shop the sale" once at least one offer is available (`available_offers` on `/sales/current`, counted as the sale page lists them). The upcoming banner and the Deals links skip empty sales too.
- **Picking a theme:** once both dates are set, the picker marks the festivals near them (up to 21 days after the sale or 7 days before it) with their date, and a new sale takes the nearest one until the admin picks. The sale's name follows the theme in both languages ("Holi Sale", "होली सेल") until the admin types one; then a button offers the festival's name. If the chosen festival isn't near the dates, an amber note names its next date and offers the nearest one. The dates come from `festivalCalendar.ts`, the government's 2083 BS holiday list and estimates after it, to 14 April 2028; beyond that the picker says so and suggests nothing. Adding a year is a data edit.

### Product photos

On the product page the photos sit side by side in one rounded frame and the browser does the swiping (scroll snap). A small white badge in the corner of each photo shows a magnifier and "2/5"; there are no dots and no arrows on the page. From 48rem up, small photos under the frame pick one. The first photo is the only one that downloads until the shopper swipes.

A tap opens the photo full screen on white, the photo's own background, so its colours are true. The close button is top right; previous, "Photo 2 of 5" and next sit together at the bottom, near the thumb. A second tap zooms in on that spot. On the website nothing animates: the only movement is the shopper's own. A photo that is missing or fails says "No photo yet" and does not open.

From 48rem up the photos and the buy box stand side by side and both scroll with the page. "About this item" fills whichever side is shorter. With a size choice or a single photo the buying side is longer, so the text stands under the photos in one column. Otherwise it runs below both across the full width, with its points in two columns.

### Size choice
Under the price, in the buying column: a heading with the unit ("Size (EU)", "Size (waist in inches)") and one white key per size, 48 by 44px at least, wrapping onto a second row. The chosen key is navy with white text. A sold-out size is grey, crossed out and can't be chosen. Nothing is chosen in advance. Pressing a buying button without a size writes "Choose a size first" in red under the keys and takes the focus there. If the price depends on the size, the price says "From" until one is chosen.

**Size filter:** in the product list the same keys, but several can be on. Shoes (EU), clothes and waist each have a small heading. The group is open where one kind of size is in the list (footwear) and folded where kinds are mixed. With a size chosen, a card's price and number of sellers are those of that size, and the product opens in it.

"Size guide" with a ruler stands at the right end of the heading. It opens a small dialog: how to measure, one field for the measure (cm or inches), the answer in words with a button that chooses the size, and a table of this product's sizes with the matching row in brand-50. It only appears for sizes with a known measure: EU shoes, letters for men and women, waist in inches. Under the sizes stands what buyers said about the fit, one or two plain sentences in stone-700, from three answers on. The review form asks for it with the same keys as the sizes; pressing the chosen one again takes the answer back.

### Price chart
The product page's 30-day price is a 2px step line over three solid hairline gridlines, with round rupee amounts beside them and the first and last day below. The axis spans at least 30% of the price, so a 1% change looks like a small step, never a crash. The current, lowest and highest prices are written out underneath.

### Money Thread (signature)
A horizontal ordered list of 3 to 5 knots joined by a 2px line, each step labelled underneath in caption text. Reached steps are filled gold and the line fills to the current knot, which carries `aria-current="step"` and a halo. On the navy shell, unreached knots are hollow navy; on cream they are hollow cream-rule. A preview with no step reached (before placing an order) shows gold outline knots with full-strength labels. The fill animates once on arrival (`thread-fill`, 700ms, cubic-bezier(0.16, 1, 0.3, 1)); reduced-motion users get the finished state.

The buyer protection dialog explains payment, receipt and OTP confirmation without displaying a sample code. The account summary links to the active delivery. The order page shows the remaining cash due and explains expired delivery codes. It shows the delivery code only where no SMS is sent, and only after the buyer presses “Show my code” (ADR 0039).

### At-Door Card (signature)
A full-width navy feature card at the top of the order page while the rider waits: Merriweather headline "Your rider is at the door", the cash due in gold, then the instruction to give the code only once the parcel is in hand. It is the largest element on the page in that state. Where no SMS is sent, one gold button, “Show my code”, opens the six digits in white Merriweather (3rem, 3.75rem from 640px) with the time they work until, large enough for the rider to read from the buyer’s phone.

### Movement in the Android app
The app follows this document and has a few movements that the website doesn't. A movement may only show that a tap was heard, where something went, or what changed. It is short, happens once and never makes anybody wait.

| What | How |
|---|---|
| Anything pressed | Gives to 97% in 120ms; with "Remove animations" only the shade changes |
| Heart, number on the cart | One small pop (180ms), one hop when something was added (200ms) |
| A line that is removed or put back | Its gap closes or opens in 220ms. A cart line can also be pulled away to the left; the button stays, and "Undo" brings it back |
| Grey boxes to content | 150ms fade; nothing changes its place |
| What is tapped becomes the page | A card, row or tile grows into its page, and the page goes back into it. One spring without bounce, nine tenths of the way in 0.2s. Its corners open on the way, the page below gets a little darker, and a product's photo stays while the words change |
| Pages with nothing to grow from | Sign-in, checkout and links from outside glide a tenth of the screen from the right and fade in. The checkout's steps do the same |
| Words of two pages | Never on top of each other: the old ones go first, then the new ones come |
| Navy bar | Stays still; only what is in it changes, and what is the same on both pages stays |
| Back | The same way backwards: with the arrow, under the finger, and also in the middle of opening, without a jump. Under the finger a page that glided in gets smaller as a whole |
| Tabs and the search | Fade in 140ms |
| Large photo | Grows out of the page in 220ms, on white; two fingers zoom, a pull down closes it |
| Order placed | The tick is drawn once, 400ms, with one short vibration |
| Money thread | Fills in 350ms, and only when the status is new to the buyer |

The phone's own setting "Remove animations" ends all of them at once, and takes the seconds off a sale's clock. Vibration is for a choice that counts: hearts, plus and minus, adding to the cart, an order. Not for scrolling or opening. No banner moves by itself, no card flies in while scrolling, no price counts up, and nothing celebrates with confetti.

### Large text in the Android app
A phone can double the text. The app follows it. No word is broken in the middle, and no title, price or button is cut off. Only the hint in the search field and the small lines on a product card may end in "…":

- What stands beside a text (a link, a price) goes under it when less than eight letters' width is left for the text.
- Words that share a line in equal parts, such as the tabs, the shortcuts and the steps of the checkout, all get the same size: as large as the longest one allows.
- In a narrow place, such as the list of categories, a text gets only as much smaller as its longest word needs. The title in the bar never gets smaller than 16.
- Buttons side by side stay equally high.
- The number on the cart grows only a little: the cart below it has to be seen.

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
- **Don't** add authored motion to the website beyond the thread, home carousel, ad banner and festivals. (The app has its own short list, see "Movement in the Android app".) All stop under reduced motion. Festival motion and the home carousel also stop off screen. While the shop wears a festival, one button pauses both; otherwise the carousel has its own.
- **Don't** let a festival theme recolour an ad, a product card or the navy header, dress a seller, admin or rider screen, or move anything where a buyer pays, tracks an order or chats; and don't add a theme whose ground fails the contrast and ΔE rules.
- **Don't** put a label or kicker above a heading.
- **Don't** use gold for waiting or pending; waiting is navy.
- **Don't** show search or the cart to riders and sellers.
- **Don't** claim anything the build does not do; demo limits are stated in the footer.
- **Don't** place an ad outside the six home slots, or show one without its label and who paid.
