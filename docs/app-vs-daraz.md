# The Android app compared with Daraz

The owner asked on 2026-12-28 to check our app (2.0.0) against the Daraz app and similar shopping apps:
what is missing, what is too much, and what should move. Every point has a number. The steps V1 to V13
and M1 to M8 are in `docs/market-plan.md`.

**How it was compared.** Our app was used in the emulator with the live shop and recorded, picture by
picture. Daraz was judged from public sources: its store pages, its own screenshots, reviews and its blog.
The Daraz app itself was not run for parts 1 to 8. A "–" means: could not be checked at Daraz. A day later
the real Daraz and Amazon apps were run beside ours: part 9.

**In short**
- The app has the whole buying path. It is small and fast, and has no ads or pop-ups.
- Three real faults spoiled the feel. The worst: lists jumped back to the top after a product.
- The largest gap: for messages, reviews, return photos and shop pages the app sent people to the browser
  or had nothing.
- It needs only a little movement, but in the right places.

Status: **Done** with the version, **To do** with the step, **Later** (waits for the owner's word),
**Left out** with the reason.

## 1. Faults to fix first

| # | Fault | What I saw | Status |
|---|---|---|---|
| 1 | Lists jump to the top | Scroll down in a category or a search, open a product, go back: you start at the top again. The same after changing tabs. Home and Deals are fine. The top review of Daraz Lite complains about exactly this | **Done** 2.1.0 |
| 2 | Pages shine through each other | While a page slides, or when you swipe back slowly, the texts of both pages lie on top of each other | **Done** 2.1.0 |
| 3 | The product photo comes late | In my recording the text was there after 0.6 seconds and the photo after 1.6, although the card you tapped already had it | **Done** 2.1.0 |

## 2. Missing features

| # | Missing | Daraz and others | Our app today | Status |
|---|---|---|---|---|
| 4 | Cart icon with the number of items on the product page | Daraz: on its inner pages | Only a short note after adding leads to the cart | **Done** 2.1.0 |
| 5 | Buying from another seller | Our website: a button for every seller | "Compare sellers" is only to read; the buyer gets the cheapest | **Done** 2.1.0 |
| 6 | Recently viewed products | Our website: on the home page | The app remembers 20 and shows them nowhere | **Done** 2.1.0 |
| 7 | Sort and filter by discount | Daraz: sort choices in one row | The server can do it, the app doesn't offer it | **Done** 2.1.0 |
| 8 | Orders by status with one tap | – | Hidden behind one button | **Done** 2.1.0 |
| 9 | Search button in the field; removing one old search | 9 of 10 leading apps lack the button (Baymard) | Only the key on the keyboard; only "clear all" | **Done** 2.1.0 |
| 10 | Running clock on a sale | Daraz: flash sales | Only the end date | **Done** 2.1.0 |
| 11 | Arrival date after ordering | – | The thank-you page shows only order numbers | **Done** 2.1.0 |
| 12 | Messages with the seller | Daraz: chat about a product | Opens the browser, sign in again | **Done** 2.2.0 |
| 13 | Writing a review with stars and photos, "helpful" votes, sorting | Daraz: stars on the cards | Opens the browser. The live shop has 695 products and no review yet | **Done** 2.2.0 |
| 14 | Shop page of a seller | Daraz: "Visit Store" | Seller names lead nowhere | **Done** 2.2.0 |
| 15 | Photos with a return or a problem | Our website has it | Only words | **Done** 2.2.0 |
| 16 | Questions on the product page | Our website has it | Missing | **Done** 2.2.0 |
| 17 | Size guide | Daraz: in the description or a photo | Our website has a real one, the app none | **Done** 2.2.0 |
| 18 | "Goes well with this": add two or three things together | Our website has it | Missing | **Done** 2.2.0 |
| 19 | Festival look, gifts by person and budget | Daraz: themed sales; our website has both | Missing | Later |
| 20 | Complaints with a number, receipt, gift slip | Our website has them | Opens the browser | Later |
| 21 | Forgotten password, two-step sign-in, deleting the account | Our website has them | Opens the browser | Later |
| 22 | Changing the size in the cart | – | Remove it and add it again | Later |
| 23 | Shortcuts when you hold the app's icon: Search, Cart, Orders | – | None | Later |
| 24 | Pictures for categories | Daraz: small pictures | Only words. Needs a server change | Later |
| 25 | "Show 34 results" | – | No number. Needs a server change | Later |
| 26 | Page with vouchers | Daraz: vouchers | Only a code field at checkout. Needs a server change | Later |
| 27 | Hint that a newer app exists | The Play Store does this for Daraz | Said once, then a note in the account. Needs the server that comes with it | **Done** 2.4.0 (B4) |
| 28 | Search by photo | Daraz has it | None. Too much work for 695 products | Later |

Left out because the owner decided so earlier: online payment, SMS codes, an iPhone app. Flipkart, Meesho and Amazon India also have video, group buying or 10-minute delivery; a shop of our size does not need them.

## 3. Not needed

**In our app**

| # | What | Why | Suggestion | Status |
|---|---|---|---|---|
| 29 | EN/ने button on every shopping page | The best place in the bar, for something you set once | Keep it on Home and in Account | **Done** 2.1.0 |
| 30 | Promise, demo note, version, licences and five website links in Account | They make the page long, and nobody needs them daily | One line, "Help and about this app", with a page of its own | **Done** 2.1.0 |
| 31 | SKU number under "About this item" | Says nothing to a buyer | Take it out | **Done** 2.1.0 |
| 32 | "Cash on delivery" on nearly every card | 657 of 695 products have it, so it tells you nothing | Say it only where it is not possible, on the website too | **Done** after 2.4.0 |
| 33 | "Mobile number" at sign-in | The live shop sends no SMS | Hide it until it does. Needs a server change | **Done** after 2.4.0 |

**At Daraz, better not copied**
- Pop-ups. Buyers complain about them in reviews.
- Coins, daily check-in, games and live video. They make an app heavy, and nobody buys better because of them.
- Loud "BEST PRICE" and "HOT" badges, false hurry, "sold" numbers we don't have. Our rule: every claim is true.
- Ads between products, banners that move by themselves, advertising messages on the phone.

## 4. Animations

An animation must show that a tap was heard, where something went, or what changed. Otherwise it only makes the app feel slower. So these are few. All of them stop when the phone is set to "Remove animations".

**Add**

| # | Where | Today | New | Status |
|---|---|---|---|---|
| 34 | Everything you press: buttons, chips, cards, tabs, icons | Only a grey shade | Gives a little, to 97 %, in 120 ms. Our `DESIGN.md` already asks for it | **Done** 2.1.0 |
| 35 | Heart | Changes hard | Fills with a small pop, 180 ms | **Done** 2.1.0 |
| 36 | Number on the cart | Changes hard | Hops once when something was added, 200 ms | **Done** 2.1.0 |
| 37 | Cart and wishlist | A removed line vanishes and the rest jumps up | The gap closes in 220 ms. In the wishlist the product stays, pale, until the list is loaded again, so a wrong tap can be taken back | **Done** 2.1.0 |
| 38 | Grey boxes to real content | Hard cut | Short fade, 150 ms; nothing changes its place | **Done** 2.1.0 |
| 39 | Large photo | Is suddenly there; a double tap jumps | Grows out of the photo in 220 ms, glides when zooming, closes when you pull it down | **Done** 2.1.0 |
| 40 | Order placed | A still box | A tick is drawn once, 400 ms, with one short vibration | **Done** 2.1.0 |

**Make smaller**

| # | Where | Today | New | Status |
|---|---|---|---|---|
| 41 | Line on the order page | Fills for 700 ms at every visit | 350 ms, and only when the status is new | **Done** 2.1.0 |

**Keep as it is:** breathing grey boxes, banner moved by hand, sheets from below, Android's own start picture.

**Looked at and rejected:** self-moving banners, cards flying in while you scroll, prices counting up, a moving price chart, confetti, a start film, shaking vouchers.

## 5. Transitions between pages

| # | Where | Today | New | Status |
|---|---|---|---|---|
| 42 | Card to product page | The whole page slides in | The photo travels from the card to its place at the top and the rest fades in, 300 ms. With the slow Back gesture the page gets smaller together with its photo; with the arrow or a quick Back the photo travels back to its card. Since 2.3.0 the whole card grows into the page and the page goes back into it, also under the finger | **Done** 2.1.0, again 2.3.0 |
| 43 | Checkout, from address to last look | Hard cut | Short slide, 250 ms, the other way with Back. Since 2.3.0 a short glide; the old words go before the new ones come | **Done** 2.1.0, again 2.3.0 |
| 44 | Opening the search | Slides in, although the field stays in its place | Fade, 140 ms | **Done** 2.1.0 |
| 45 | All other pages | Slide, 320 ms | The same slide, 280 ms. Since 2.3.0 every page grows out of the row or tile that was tapped; a page with nothing to grow from glides a tenth of the screen. The navy bar stays still | **Done** 2.1.0, again 2.3.0 |

**Keep:** tabs fade in 140 ms; the tab bar slides away where a page has its own button.

## 6. Touch and finding your way

| # | New | Today | Status |
|---|---|---|---|
| 46 | Swipe a cart line away, with "Undo" | Only the button | **Done** 2.1.0 |
| 47 | Two fingers on the product photo zoom at once | Only after opening it large. 8 of 10 leading apps miss this too (Baymard) | **Done** 2.1.0 |
| 48 | Pull down on the product page to load it again | Works on lists, not here | **Done** 2.1.0 |
| 49 | Filter and sort row stays while you scroll | Scrolls away | **Done** 2.1.0 |
| 50 | Button "to the top" in long lists | Only by tapping the tab again, which few people know | **Done** 2.1.0 |
| 51 | Plus and minus vibrate lightly, and are off without internet | No vibration; can be pressed without internet | **Done** 2.1.0 |

## 7. Words, look and loading

| # | Where | Today | New | Status |
|---|---|---|---|---|
| 52 | New filter or sort | The list turns into grey boxes | Old results stay, pale, until the new ones are there | **Done** 2.1.0 |
| 53 | Price line | "Rs. 3,830 item + Rs. 0 estimated delivery" | "with free delivery" once a district is chosen; before that "with free delivery in the seller's area", because further away it costs something | **Done** 2.1.0 |
| 54 | Behind the large photo | Black | White, as `DESIGN.md` says: many product photos have a white ground | **Done** 2.1.0 |
| 55 | Order that is being returned | "Track order" | "View order" | **Done** 2.1.0 |
| 56 | District names | English, also in the Nepali app | Nepali | Later |
| 57 | Product page held sideways | Upper half almost empty | Photo left, price right | Later |

## 8. Where we stand

| | Daraz | Cartmandu app |
|---|---|---|
| Size | 125.8 MB on iPhone; Daraz Lite 5 MB | 3.1 MB |
| Tap to first picture | – | 0.2 to 0.6 seconds (emulator) |
| Scrolling | – | Smooth: 95 of 100 pictures within 18 ms (emulator) |
| Ads and pop-ups | Has ads; buyers complain about pop-ups | None |
| Price | "Free Delivery" as a tag | Delivery is in every price, 30 days of price history, sellers side by side |
| The buyer's money | Returns within 7 to 14 days | Seller is paid after you confirm the delivery; returns within 7 days |
| Without internet | – | Pages you have seen stay readable for 7 days |
| Languages | Website in English and Nepali; the App Store names only English | English and Nepali, with Nepali numbers and dates |
| Order messages on the phone | Yes | Built, but hidden until the owner's Firebase project exists |

## 9. Behaviour beside the real apps

On 2026-12-29 the owner asked how the app behaves next to Daraz and Amazon, apart from product details and
payment. The real apps were used as a guest beside our 2.3.0 in the same emulator, and their files were
looked into. Most numbers come from one or two runs, none from a real phone. Daraz crashed in about half of
its starts, most likely because of the emulator; that is not counted, and starts were not compared.

| Behaviour | Cartmandu 2.3.0 | Daraz | Amazon |
|---|---|---|---|
| Download | 3.3 MB | 65.6 MB | 178.3 MB |
| Space after some use | 12 MB | 139 MB | 283 MB |
| Memory on the start page (rough) | 65 MB | 500 MB | 650 MB |
| First start | The shop opens at once | Country and notifications, then login | Notifications, then a sign-in page |
| Pop-ups and ads | None | Tips over pages, moving banners | Paid results first |
| Who hears of it | Only our server | Asks for the exact place at a search; Facebook at the start | Ad and tracking tools built in |
| Data for a search and a product | 0.35 MB | 0.7 MB | 5.2 MB |
| Weak internet, first products | About 4 s | – | About 18 s |
| No internet | Pages opened before | The last start page, but no search results | Only an error page |
| Nepali | Everything | About a third of the texts | None |
| Large text, and held sideways | Both work | Neither works | Both work |
| Order without an account | Yes | – | No |
| First visitor after ten quiet minutes | **Waits 6 to 10 s for the server** | No wait | No wait |
| Misspelled search | **4 of 12 failed** | "moblie", "shose" understood | "moblie", "shose" understood |
| Closed by Android in the background | **Lists back at the top, half a sign-up lost** | – | – |
| Order messages on the phone | **Not yet** | Yes | Yes |
| Updates | **A new file by hand** | Google Play | Google Play |

What came of it, in version 2.4.0 (B1 to B6 in `docs/market-plan.md`):

| # | What | Status |
|---|---|---|
| 58 | While the server wakes up or fails, the page of the last time is there | **Done** 2.4.0 (B1) |
| 59 | Spelling mistakes in the search. Needs the server that comes with it | **Done** 2.4.0 (B2) |
| 60 | Closed by Android: back to the same place, with what was chosen or typed (never a password or code) | **Done** 2.4.0 (B3) |
| 61 | With the largest text, "Women" broke into "Wome / n" | **Done** 2.4.0 (B5) |
| 62 | A server that never sleeps | The owner decides: it may cost more at Railway |

Order messages wait for the owner's Firebase project, as in part 8. The hint about a new version is point 27.

## Sources

- Daraz: [Google Play](https://play.google.com/store/apps/details?id=com.daraz.android&hl=en&gl=NP), [App Store with screenshots](https://apps.apple.com/pk/app/daraz-online-shopping-app/id978058048), [Daraz Lite](https://play.google.com/store/apps/details?id=com.daraz.shop.lite.sa), [website](https://www.daraz.com.np/). Read only as search results: [its blog on chat and sizes](https://blog.daraz.pk/?p=20419), [search by photo](https://nepalitelecom.com/how-to-search-by-image-on-daraz), [Trustpilot on pop-ups](https://uk.trustpilot.com/review/daraz.com.np).
- Other apps: [Baymard's test of 30 leading shopping apps, April 2026](https://baymard.com/blog/mobile-app-ux-trends), and the Google Play pages of Flipkart, Meesho and Amazon India.
- Android: [photo that travels between pages](https://developer.android.com/develop/ui/compose/animation/shared-elements/navigation), [Back gesture](https://developer.android.com/develop/ui/compose/system/predictive-back-setup).
