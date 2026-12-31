# ADR 0052: Buying matters stay in the Android app

Status: accepted (2026-12-28, approved by the owner with the plan for V1 to V13). Changes one part of ADR 0051.

## Context

ADR 0051 left returns with photos, reviews and messages to the website: the app opened the browser, where people had to sign in once more. The owner asked to compare the app with Daraz (`docs/app-vs-daraz.md`). This was the largest gap: a buyer who wants to ask a seller something, or to show a broken parcel, should not have to change places. The server could already do all of it.

## Decision

**What belongs to buying is in the app:** photos with a return or a problem, a seller's shop page, writing reviews, messages, questions, the size guide and "Goes well with this". Complaints, downloading the data, deleting the account, help and legal pages stay on the website, because they are rare.

**No server change.** The app uses the endpoints of the website. So version 2.2.0 works with the shop that is live, and older apps go on working.

**Photos through Android's photo picker.** It needs no permission: the app sees only the photos that somebody picks. A photo of more than 500 KB is turned the right way and made smaller on the phone, to save the buyer's data; a smaller one is sent as it is. The server writes every photo anew and drops what the camera noted in it, such as the place (ADR 0023), so nobody else gets to see that.

**Messages are asked for, not pushed.** An open conversation asks every 15 seconds, the list and the number on Account when they are shown. With the page closed nothing runs. A phone message for each new answer would need a server change and Firebase; the server sends none for messages today.

**The size guide is a rule that is written twice,** in `sizeChart.ts` and `Sizes.kt`. Both are checked against the same examples in `tests/shared/shopRules.json`, like money, dates and the choice of a seller.

**Links to shops open in the app** (`/shops/…`), like those to products and orders. A shop without a link of its own, in the cart or on an order, is found through one of its products.

**The receipt and the gift slip too** (added 2026-12-31). They opened in the browser, behind another sign-in, and a guest had no way to them at all. The app now draws both itself, and hands a page of its own to Android's print window, which also saves it as a PDF. That page is built from the same words as the screen, every name and message in it is escaped, and it is drawn without scripts, files or internet. The gift slip has no price, because the server sends none.

**A page of the website that needs an account is opened through its sign-in** (`/login?next=…`, added 2026-12-31): the cart for paying online, and an order that waits for its payment. The browser may not know the buyer yet, and showed an empty cart or "order not found". Somebody who is signed in there already goes straight on. Paying online stays on the website (ADR 0051).

## Alternatives considered

- **Show the website's pages inside the app** (WebView). One build instead of two, but another sign-in, another look and no Back gesture: what the owner called "just a shortcut" (ADR 0051).
- **A permission to read all photos.** Not needed, and it would let the app see far more than it uses.
- **A connection that stays open for messages** (WebSocket). Faster answers, but the server has none, and the free hosting sleeps when nobody visits.

## Consequences

- A change to one of these pages is built twice, as with the others.
- Photos that are sent to the live shop are lost with its next deploy, as all uploaded photos are until it has a disk (I5 in `docs/market-plan.md`).
- A seller's answer to a message is seen only when the app is opened. The user guide says so.
- If a shop sells none of the products in an old order any more, the order can't lead to its page.

## Tests

`apps/android/app/src/test`: `PhonePhotosTest`, `SellerTest`, `ReviewTest`, `TalkTest`, `QuestionTest`, `PaperTest`, `SizeGuideTest`, `TogetherTest`, `SharedRulesTest` and `ApiModelsTest`. Web: `src/tests/sharedRules.test.ts`.
