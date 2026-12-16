# User guide

Walkthroughs for the four roles: buyer, seller, rider and admin. Every account and order in the
demo is synthetic, and no payment moves real money. Start the stack and load the demo data first
(`make up && make migrate && make seed`), then open http://localhost:5173.

| Role | Demo account (password `cartmandu-demo`) | Lands on |
| --- | --- | --- |
| Buyer | `buyer@example.com`, or shop as a guest | Home |
| Seller | `s001.seller@example.com` to `s015.seller@example.com` | My shop, Overview (`/seller`) |
| Rider | `rider1@example.com`, `rider2@example.com` | Deliveries (`/rider`) |
| Admin | `admin@example.com` | Admin (`/admin`) |

Switch between English and Nepali with the language switcher in the header. Development messages
show in two places: `make otp` prints delivery codes, sign-in codes and reset links, and
http://localhost:8025 (Mailpit) shows every email.

## Buyer

1. **Find a product.** Type in the search box in English, Romanized Nepali or Devanagari:
   `juta` and `जुत्ता` both find shoes. Narrow the list by category, price, rating and brand,
   then sort it. Each card shows the rating and the lowest landed price, which is item plus
   delivery.
2. **Compare offers.** A product page lists every seller's offer by total landed price, with
   stock, a delivery estimate for your area and 30 days of price history. "Lowest in 30 days"
   marks a real low. The page also shows the shop, its ratings, reviews with photos, and
   questions and answers. Ask a question if you have one, and use the heart to save the product.
3. **Cart and checkout.** Add to cart and open the cart. Checkout works without an account. Give
   a landmark address: province, district, municipality, ward, Tole or Chowk, and the nearest
   landmark. Apply a coupon if you have one, then pick cash on delivery, eSewa or Khalti
   (sandbox). Riskier cash orders may ask for a deposit. The checkout says why. At the review
   step you can choose **Collect from a pickup point** instead of delivery to the address:
   points in your district come first, and each parcel's delivery costs Rs. 50 less. You get an
   SMS when the parcel is at the counter; give your delivery code there to collect it.
4. **Track the order.** The order page shows a timeline, the 6-digit delivery code to give the
   rider, and a printable receipt with VAT for VAT-registered sellers. Your money stays in escrow
   until the rider enters that code.
5. **After delivery.** Review the product (only verified purchases can be reviewed), or report a
   problem. Within the return window (7 days) you can ask for a return. The seller refunds or
   rejects it, and an admin settles a dispute.
6. **Message the seller.** Use "Message <shop>" on a product's offer, your order or the shop
   page. Conversations are under Messages (the speech-bubble icon). Text only: phone numbers,
   emails and links are hidden, so payment stays in checkout. Report a message that asks you to
   pay outside Cartmandu.
7. **Wishlist and alerts.** Saved products are under Wishlist. You get a notification when one
   drops in price or comes back in stock.
8. **Account.** Manage saved addresses, your password, which notifications you get, a copy of
   your data (download) and account deletion.

Signing in by mobile number: enter any 10-digit number starting with 9, press "Send code", then
read the code with `make otp`. No real SMS is sent.

## Seller

The menu of the seller panel is on the left (on phones, a row along the top that scrolls
sideways), grouped into Orders, Shoppers, Catalogue, Grow and Money.

1. **Overview and orders.** My shop opens on Overview (sales and what needs doing). Under
   Orders, print a packing slip for each order. It shows the
   cash to collect for cash-on-delivery orders. Mark the order shipped when it leaves.
2. **Products and stock.** Edit prices and stock, upload product photos (checked, resized and
   stripped of location data), or import and export a CSV in bulk.
3. **Questions and reviews.** Answer buyers' questions, and reply once to each review. Replies
   show under the review. Buyers' messages are under Messages (the speech-bubble icon, with the
   unread count). Reply there; contact details and links are hidden in both directions.
4. **Returns.** Refund or reject a return request, with a reason.
5. **Payouts and restock.** Payouts lists money released from escrow after delivery, less the
   platform commission. Restock shows the demand forecast and flags products likely to run out
   within the restock time.
6. **Shop page.** Buyers see your public shop at `/shops/<your-shop>`: your listings, rating and
   track record. Rates show once you have 10 orders.
7. **Ads.** Promote your own in-stock products on the home page: choose where the ad shows
   (sponsored cards, home banner, side banner or a shop row of three products), find and tick
   the products (they show as chips you can remove), a shopping area for "Why this ad?", a bid
   per click (Rs. 5 to Rs. 200) and a daily budget. A preview beside the form sketches the ad as
   you fill it in. An admin approves each campaign before it shows; a rejected one shows the
   admin's reason. The table shows impressions, clicks and spend, and a switch turns a campaign
   off or back on. Spend is for information only: nothing is charged. Your shop must be verified
   to advertise.
8. **Analytics.** For the last 7 or 30 days: totals at the top, then each product's views,
   add-to-carts, orders, item sales, conversion (orders per view) and returns rate. Press a column
   heading to sort by it. Products with no views, carts or orders are folded away; tick the box
   under the table to show them. A dash means there is nothing to divide by yet.

New sellers register with a business name and a PAN or VAT number. An admin verifies the
application before the shop can sell.

## Rider

1. Sign in. Deliveries lists the orders assigned to you, with the address, landmark and, for cash
   orders, the amount to collect.
2. At the door, ask the buyer for the 6-digit code and enter it. The right code completes the
   delivery, and escrow releases the money to the seller. After 5 wrong tries the order goes to
   an admin as a dispute.
3. A task marked "To pickup point" goes to the counter shown, not the buyer's door. Press
   "I have arrived" when the parcel is at the counter: the buyer gets an SMS and comes with the
   code, which is entered as at a door.
4. If you cannot deliver, record why (buyer not home, refused the parcel, wrong or unclear
   address, could not reach the buyer, or other). The order becomes a
   failed delivery for the seller and admin to follow up.

## Admin

The menu of the admin panel is on the left (on phones, a row along the top), grouped into
Decisions, Marketplace, Operations and Records. Decisions show how many items are waiting.

1. **Overview.** Counts of what is waiting: seller applications, disputes, flagged orders, held
   reviews and returns, each linking to its list, then your latest decisions from the audit log.
2. **Sellers.** Approve or reject applications after checking the business name and PAN/VAT
   number. Filter by Waiting, Verified or Rejected, or search; "No certificate yet" shows when
   the seller has not uploaded one.
3. **Disputes and returns.** Decide to refund the buyer or release the money to the seller. The
   escrow ledger records each decision.
4. **Orders to review and reviews.** Cash orders the risk model marked high, with its reasons.
   Reviews the fake-review detector held back, to publish or remove. You can also hide a question
   or an answer, with a reason.
5. **Coupons.** Create and end coupons.
   **Chat reports.** Messages a buyer or seller reported, with the messages before them. Remove
   or keep each one; the reason goes in the audit log.
   **Ads.** Sellers' campaigns waiting for approval are at the top. Check the headline, products
   and link, then approve, or reject with a reason the seller sees. Both are audited. Below,
   every campaign with impressions, clicks and spend (never charged); its switch turns any
   campaign off or back on.
   **Pickup points.** Add a counter (name, district, address, opening hours, phone), or hide one
   to stop new orders using it. Orders already sent there keep it. Each change is audited.
6. **Users.** Search accounts by name, email or phone, and filter by role. Deactivating an
   account needs a reason. It signs the person out everywhere and stops them signing in, and
   nothing is deleted, so you can reactivate it. You cannot deactivate yourself or the last
   admin.
7. **Audit log.** Every admin action as a sentence ("Verified seller Hamro Juta Pasal"), with who,
   when and the reason, grouped by day. Filter by kind (sellers, orders, ads, sales and more).
8. **Models.** The saved evaluation of each ML model against its baseline.
9. **Two-step sign-in.** In Account, under "Two-step sign-in", press "Set it up". Add the account
   to an authenticator app (Google Authenticator, Aegis, 1Password) with the link or by typing
   the key, then enter the 6-digit code. Save the 10 recovery codes shown: each works once if
   you lose your phone, and they are not shown again. From then on, sign-in asks for the app's
   code after your password.
