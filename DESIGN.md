---
name: Cartmandu
description: A trusted multi-seller marketplace for Nepal; the seller is paid only after the buyer confirms delivery.
colors:
  indigo-shell: "oklch(0.26 0.075 278)"
  indigo-action: "oklch(0.39 0.12 278)"
  indigo-action-deep: "oklch(0.32 0.1 278)"
  indigo-focus: "oklch(0.47 0.13 278)"
  indigo-mist: "oklch(0.97 0.012 278)"
  brass-thread: "oklch(0.75 0.13 78)"
  brass-on-dark: "oklch(0.81 0.115 80)"
  brass-ink: "oklch(0.32 0.06 58)"
  brass-wash: "oklch(0.975 0.025 85)"
  madder: "oklch(0.46 0.145 30)"
  juniper: "oklch(0.45 0.08 160)"
  juniper-wash: "oklch(0.965 0.02 160)"
  lokta-paper: "oklch(0.975 0.008 80)"
  lokta-shade: "oklch(0.945 0.012 78)"
  lokta-rule: "oklch(0.905 0.014 76)"
  lokta-edge: "oklch(0.84 0.016 74)"
  ink-quiet: "oklch(0.54 0.02 65)"
  ink-soft: "oklch(0.47 0.02 60)"
  ink: "oklch(0.23 0.016 50)"
  white: "#ffffff"
typography:
  display:
    fontFamily: "Eczar, Mukta, ui-serif, Georgia, serif"
    fontSize: "3.6rem"
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Eczar, Mukta, ui-serif, Georgia, serif"
    fontSize: "1.85rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Eczar, Mukta, ui-serif, Georgia, serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
  price:
    fontFamily: "Eczar, Mukta, ui-serif, Georgia, serif"
    fontSize: "1.875rem"
    fontWeight: 600
    fontFeature: "tnum"
  body:
    fontFamily: "Mukta, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Mukta, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 600
    lineHeight: 1.25
  caption:
    fontFamily: "Mukta, Noto Sans Devanagari, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8rem"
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
    backgroundColor: "{colors.indigo-action}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.indigo-action-deep}"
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
    backgroundColor: "{colors.indigo-action-deep}"
    textColor: "{colors.white}"
  door-card:
    backgroundColor: "{colors.indigo-shell}"
    textColor: "{colors.white}"
    rounded: "{rounded.feature}"
    padding: "24px 20px"
---

# Design System: Cartmandu

## Overview

**Creative North Star: "The Brass Thread"**

Cartmandu is a general shop whose edge is trust, so the system spends its one bold gesture on showing where the buyer's money is. A dyed-wool indigo shell (the header, the home field, the at-door card) frames a warm lokta-paper ground where products and forms live. Brass appears only where money is being protected, most visibly as the money thread: a brass line with a knot per step that follows an order from checkout to the door code. Everything else stays quiet so the thread is legible.

The density is a phone shopper's: one column at 390px, 44px touch targets everywhere (48px and up on rider screens), headings in a Devanagari-capable display face, and the primary action within thumb reach. Photos lead the catalogue and sit unboxed on paper; boxes appear only where grouping needs them. The world lends type, palette, density and one signature move; controls and navigation stay standard because people operate this app rather than admire it.

The rejected look is the stock marketplace template: teal-on-grey boxes, a brand-name hero, flat category walls and a pile of badges.

**Key Characteristics:**
- Indigo shell, lokta-paper ground, brass for money only.
- Eczar for headings, prices and the door code; Mukta for everything you operate.
- The money thread is the one signature and the one authored motion.
- Photos unboxed; hairlines group; surfaces only where grouping needs them.
- Every role gets its own header: riders and sellers never see the shop.

## Colors

A committed two-material palette, indigo and paper, with brass, madder and juniper each owning one meaning.

### Primary
- **Dyed-Wool Indigo** (indigo-shell): the header, the home hero field, the order-placed banner and the at-door card. The shell, never a text colour on paper.
- **Action Indigo** (indigo-action, indigo-action-deep on hover): every primary button, the selected payment or address option's ring, links and the radio accent.
- **Focus Indigo** (indigo-focus): the single 2px keyboard focus outline.
- **Indigo Mist** (indigo-mist): the fill of a selected option card.

### Secondary
- **Brass Thread** (brass-thread): the money thread's fill and knots, and the ring around the current knot. On the indigo shell, **Brass On Dark** (brass-on-dark) carries the example code, the at-door cash amount and section headings that introduce the thread.
- **Brass Ink and Brass Wash** (brass-ink on brass-wash): protected-money surfaces such as the "What happens next" band, the deposit note, the rider's cash box and the "held" status badge.

### Tertiary
- **Madder** (madder): discount percentages only, and only at 5% or more off MRP.
- **Juniper** (juniper on juniper-wash): delivered, done, best price and "lowest in 30 days".

### Neutral
- **Lokta Paper** (lokta-paper): the page ground. **Lokta Shade** (lokta-shade): the footer, image wells and skeletons.
- **Lokta Rule and Lokta Edge** (lokta-rule, lokta-edge): hairline dividers and surface borders; field and secondary-button strokes.
- **Ink, Ink Soft, Ink Quiet** (ink, ink-soft, ink-quiet): body text, secondary text, and metadata and placeholders.
- **White**: the fill of surfaces, fields and the search bar.

### Named Rules
**The Brass Means Money Rule.** Brass appears only where Cartmandu is holding or tracking the buyer's money: the thread, cash to collect, deposits and held payments. A brass element anywhere else dilutes the promise.

**The One Meaning Rule.** Madder means discount, juniper means delivered or good news. Neither is decoration, and neither ever carries a meaning the words beside it do not state.

## Typography

**Display Font:** Eczar (with Mukta, then Georgia)
**Body Font:** Mukta (with Noto Sans Devanagari, then the system sans)

**Character:** Eczar is a Devanagari and Latin serif with carved, slightly calligraphic terminals; it gives headings, prices and the door code a made-in-Nepal voice. Mukta is a calm humanist sans with full Devanagari coverage, so English and Nepali set at the same size and weight.

### Hierarchy
- **Display** (600, 2.1rem on phones to 3.6rem, line-height 1.04 to 1.1, -0.02em): the home headline only.
- **Headline** (600, 1.85rem on phones to 2.25rem, -0.01em): page titles (h1) such as product names, Checkout, Order CM-001006-1.
- **Title** (600, 1.125 to 1.5rem): section headings (h2) such as New arrivals, Compare sellers, Price over the last 30 days.
- **Price** (600, Eczar, tabular figures): the product page price (1.875 to 2.6rem), totals, the phone buy bar, the rider's collect line.
- **Body** (400, 1rem, 1.5): descriptions, addresses, notes; keep running text near 65ch.
- **Label** (600, 0.95rem): buttons, chips, navigation.
- **Caption** (400, 0.8rem): card metadata, thread step details, photo credits (0.72rem).

### Named Rules
**The Two Voices Rule.** h1 and h2 speak in Eczar; anything you tap, type into or scan in a list speaks in Mukta. List-row headings (order numbers, task addresses) are h2 in markup but set in Mukta.

**The Whole Number Rule.** Prices and order numbers never break: money uses tabular figures with no wrapping, and order numbers stay on one line.

## Layout

Mobile-first, one column at 390px, a 72rem (max-w-6xl) container with 16px side padding on every page. Wide screens split product, checkout and order pages into a main column and a 21 to 22rem aside. The home hero (from the owner's mockup, 2026-12-08) sets the headline, search and starting points beside a "How every order works" card from 1024px, with a row of three promises under both; below 1024px they stack and the card keeps the search column's width (36rem). Below 640px the promise row leaves the hero and follows New arrivals on paper under its own heading, so phones reach products after one screen. The product grid runs 2 columns on phones (16px gutter, 32px between rows), 3 from 640px and 4 from 1024px. Vertical rhythm steps 8, 12, 16, 24 and 48px; sections on the home page sit 48 to 56px apart.

On phones the product page's Add to cart rides in a bar fixed to the bottom of the screen with the price and seller; checkout keeps the total in a collapsible summary at the top and scrolls to the review step when it opens. The header is one row on phones (logo, language toggle, cart, account), with search full width beneath it except on home, where the hero carries the search.

## Elevation & Depth

Flat by default: depth comes from the indigo shell against paper and from 1px borders, not shadows. Three shadows exist, each with one job, and none is paired with a border on the same element.

### Shadow Vocabulary
- **Search lift** (`box-shadow: 0 1px 2px rgb(0 0 0 / 0.2)`): lifts the white search bar off the indigo shell.
- **Popover** (`box-shadow: 0 12px 32px -8px rgb(20 20 51 / 0.35)`): the search suggestions list.
- **Thumb bar** (`box-shadow: 0 -8px 24px -12px rgb(20 20 51 / 0.25)`): the fixed phone buy bar.

### Named Rules
**The One Elevation Rule.** An element declares depth once, as a border or a shadow, never both.

## Shapes

Gently rounded and consistent: 8px on controls (buttons, fields, option cards), 12px on surfaces and product photos, 16px on feature cards (the at-door card, the placed banner, the product hero image) and full pills for chips, badges and the search bar. Knots on the money thread are 16px circles; the current knot carries a soft 4px brass halo.

## Components

### Buttons
- **Shape:** gently rounded (8px), 44px minimum height, 16px side padding, Mukta 600 at 0.95rem.
- **Primary:** Action Indigo with white text; hover deepens to indigo-action-deep. Disabled turns lokta-rule with ink-soft text. The Place order button carries the total after the label, hidden from screen readers so its name stays "Place order".
- **Secondary:** white with a lokta-edge stroke and ink text; hover darkens the stroke.
- **Danger:** red-700 with white text, used only to record a failed delivery or confirm a cancellation.
- **Rider scale:** 56px tall and 1.125rem on the rider's Arrived and Confirm actions.

### Chips
- **Style:** white pill with a lokta-edge stroke, 44px tall, 16px padding; categories scroll in one row on phones and wrap on wider screens.
- **State:** selected is indigo-action-deep with white text.

### Cards / Containers
- **Corner Style:** 12px (surface), 16px (feature cards).
- **Background:** white on lokta paper; feature cards use the indigo shell.
- **Shadow Strategy:** none; see The One Elevation Rule.
- **Border:** 1px lokta-rule.
- **Internal Padding:** 16px on phones, 20 to 24px from 640px.
- **Never nest:** inside a surface, group with hairline dividers or a full-bleed band, never with another bordered box. Option cards (radio and checkbox labels) are controls, not containers.

### Inputs / Fields
- **Style:** white, 1px lokta-edge stroke, 8px radius, 44px tall, 1rem text, ink-quiet placeholder.
- **Focus:** the stroke turns Focus Indigo with a 2px indigo ring at 20% opacity.
- **Error / Disabled:** an invalid field takes a red-600 stroke and a red-700 message below.
- **Hero search:** on home the white pill holds a search icon (from 640px), the input and a labelled Action Indigo "Search" button, so the placeholder can go straight to examples. Starting points sit under it as outline chips on the shell (they wrap, so "Browse all" is never off screen) and link only to lists that exist.

### Navigation
- **Header:** the indigo shell. Links in indigo-100 at 0.95rem Mukta, white on hover, brass-200 when active. Icon buttons are 44px circles that tint indigo-800 on hover.
- **Language:** a toggle that names the other language in that language ("नेपाली" while reading English).
- **Roles:** riders, sellers and admins get no search or cart; their work link (Deliveries, My shop, Admin) stays visible on phones.
- **Seller panel:** one row of underline tabs (Overview, Orders, Products, Payouts) under the header; on phones it scrolls sideways instead of wrapping. The active tab is indigo-action with a 2px indigo underline. Each group is one surface with hairline rows; a listing is edited in place in its row, never in a dialog. Money held in escrow for undelivered orders is the one brass element (brass wash).
- **Admin panel:** the same tabs (Overview, Sellers, Disputes, Orders to review, Audit log), each with an indigo count of what waits. A case is one surface: facts, the held money in a brass wash, then the decision inline. Both outcomes are written out in rupees before the admin chooses; the confirm button repeats the amount. A reason field is required for every decision.
- **Footer:** lokta shade with a lokta-rule top edge. The brand group (logo, its check in brass-600 since pale brass vanishes on paper; the tagline; then the demo note in ink-soft, beside the promise it qualifies) sits over two Mukta link columns on phones. From 640px the link columns are only as wide as their links, 64px apart; from 768px they sit beside the brand; from 1024px the footer uses the product grid's four columns, the brand spanning two and Shop and Your account starting on the third and fourth. Shop lists All products and up to six top categories, each shown only if the catalogue has it; Your account lists cart and orders, then My account when signed in, or Sign in, Create account and Sell on Cartmandu (registration with the seller form chosen). Links are 44px tall on touch screens at any width and 36px with a mouse. Under a hairline 40 to 48px below, the fine print: photo credits (Unsplash; Amazon Berkeley Objects, CC BY 4.0) and the degree line, with the API status at the far end. Riders and sellers get the brand group and the fine print without links or credits. Every link goes to a page that exists.

### Money Thread (signature)
A horizontal ordered list of 3 to 5 knots joined by a 2px line, each step labelled underneath in caption text. Reached steps are filled brass and the line fills to the current knot, which carries `aria-current="step"` and a halo. On the indigo shell, unreached knots are hollow indigo; on paper they are hollow lokta. A preview with no step reached (before placing an order) shows brass outline knots with full-strength labels. The fill animates once on arrival (`thread-fill`, 700ms, cubic-bezier(0.16, 1, 0.3, 1)); reduced-motion users get the finished state.

**Vertical variant** (home only, on the shell): 32px numbered brass knots stacked with the label and detail beside each, joined by a 2px line that fills down segment by segment (`thread-down`, 420ms each, same curve). On home it is marked as an example, so no step carries `aria-current` or the halo. The example code sits in a band across the card's foot as six filled, borderless Eczar digits in brass, so they read as printed rather than as boxes to type in, and are read to screen readers digit by digit.

### At-Door Card (signature)
A full-width indigo feature card at the top of the order page while the rider waits: Eczar headline "Your rider is at the door", the cash due in Brass On Dark, then the instruction to give the code only once the parcel is in hand. It is the largest element on the page in that state.

## Do's and Don'ts

### Do:
- **Do** keep brass for money: the thread, cash to collect, deposits and held payments.
- **Do** set h1 and h2 in Eczar and everything operable in Mukta, in both English and Nepali.
- **Do** keep every touch target at 44px or more, and 48px or more on rider screens.
- **Do** show the money thread wherever the buyer decides or waits: home, the review step and the order page.
- **Do** label a struck price as MRP and show a discount only from 5% off.
- **Do** run thread motion once, and never under reduced motion.
- **Do** switch the focus ring to brass-300 on the indigo shell, where the indigo ring disappears.

### Don't:
- **Don't** put a bordered box inside a surface; use hairlines or a full-bleed band.
- **Don't** give an element both a border and a shadow.
- **Don't** add a second authored motion; the thread is the only one.
- **Don't** put a label or kicker above a heading.
- **Don't** show search or the cart to riders and sellers.
- **Don't** claim anything the build does not do; demo limits are stated in the footer.
