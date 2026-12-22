# Product photos: more of them, with swipe and zoom

Approved in conversation on 2026-12-22 ("ok implement", option 1). Branch `feat/product-photos`,
cut from `fix/ux-trust`.

## Why

Every product showed one photo, too small to judge. A shopper who cannot see the back, the size or
the ports of a thing does not trust the shop, and trust is what Cartmandu sells.

## Goals

- Up to five real photos per product for the 500 Amazon Berkeley Objects (ABO) products, taken from
  the same listings as the photo they already have.
- Phone: swipe through them. A small "1/5" on the picture says where you are, so the price stays on
  the first screen.
- Computer: click the small photos under the big one.
- Every real photo, the 195 single Unsplash ones included, opens full screen and zooms in.
- A shopper who does not swipe downloads no extra photos on a phone.

## Not goals

- No photos of similar items and no AI-made pictures: a photo shows the item, or it is not there.
- No new library, API or database change. `products.images` is already a list.
- Seller uploads stay as they are (up to eight photos). They get the same gallery.

## Approaches

| | What | Trade-off |
| --- | --- | --- |
| **1. Real extra photos plus swipe and zoom** (chosen) | The listings' own other photos | One 760 MB download; the photo folder grows from 30 to 130 MB |
| 2. Swipe and zoom only | No download | Most products would still have one photo to swipe |
| 3. Ask demo sellers to upload | No dataset work | 500 products by hand |

For the swipe itself: the browser's own scrolling with scroll snap, not a carousel library or
hand-written touch handling. It tracks the finger, has momentum and works with a trackpad, a
keyboard and a screen reader without code of ours.

## Photos

- The main photo, then the listing's other photos in its own order, five at most, 700 px or more.
- Every extra photo was looked at before it was let in. `data/catalogue/abo_photo_skips.json` lists
  the 319 left out by eye: adverts and pictures of text, repeats, and photos of another item or
  colour. The list is kept per product, because one file can be wrong for one listing and right for
  another.
- Result: 1,567 extra photos. 480 products have more than one, 273 have five, 20 stay at one.
- `infra/railway/package.sh` refuses to package a shop whose photo files are missing.

## On the page

- The strip of photos has the size of the old single photo. A photo is a button: "Enlarge photo 2
  of 5". The badge in its corner shows a magnifier and "2/5".
- No small photos on a phone. From 48rem up they sit under the picture, as before.
- Only the photo on screen downloads. As soon as a swipe starts, the ones beside it follow. The
  browser's own lazy loading is not enough: Chrome fetches a whole row of photos ahead.
- A photo that is missing or fails shows "No photo yet" and does not open.

## Full screen

- A white full-screen dialog. Top: how to zoom, and close. Bottom: previous, "Photo 2 of 5", next.
- Swipe, the two buttons or the arrow keys change the photo. The page behind follows, so closing
  returns to the photo last seen.
- Close button, Escape and the phone's Back button all close it, and focus returns to the photo.
- Tapping the photo zooms in on that spot; tapping again zooms out. When zoomed, drag to move
  around (touch) or move the mouse. Changing the photo resets the zoom.
- It enlarges the same file, so a strong zoom looks a little soft. Unsplash photos come from a
  server that has larger ones, so those ask for one, only when zoomed.
- No animation of ours: the only movement is the shopper's own.

## Left to check before a deploy

Railway's upload limit against a 130 MB photo folder, and the photo lists in the live database: a
full seed also resets prices and stock.
