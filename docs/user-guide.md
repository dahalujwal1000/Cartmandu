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
http://localhost:8025 (Mailpit) shows every email. With `OTP_SENDER=order_page` in `.env`, as on a
hosted demo, the buyer opens the delivery code on the order page instead.

## Navigation

Select your initials in the header to open **My account** or **Sign out**. Press Escape to close the menu.
Buyers can also open their orders, wishlist and messages here.
**On a phone** five tabs stand at the bottom of the shop: Home, Categories, Cart, Orders and Account (or Sign in). A
red dot marks an order on its way or something new in your account. Notifications, Wishlist and
Messages are at the top of the account page. Tap a footer heading to see its links; the language is
there too.
Sellers, riders and admins can return to their overview by selecting the panel name beside the logo.
**All categories** opens the complete list on a computer, and the row beside it marks the category you are in. On
a phone the **Categories** tab opens a page with all categories on the left. Tap one, and on the right you see its
parts with the number of items in each, and its newest products. **See all** opens the whole category. **Deals** and
**All products** are in the same column, and before a festival **Gifts** too.
**Women**, **Men** and **Kids** on the home page open their clothes and shoes. Children's clothes come by age: choose
one under **Filters**, for example "4-5 years". For children's shoes the size guide shows the length of the foot in centimetres.

## The Android app

An app for buyers with its own screens, in English and Nepali. It uses the same products, account, cart
and orders as the website. It needs Android 7 or newer and an internet connection, by Wi-Fi or mobile
data. Sellers, riders and admins use the website.

**Install it.** Open the shop's website on the phone and tap **Get the app** at the bottom of a page, then
**Download for Android**. The app is not in Google Play. It installs over an older Cartmandu app; you don't
have to remove that one, and you stay signed in.

1. Open the file: tap the browser's message, or look in Files, Downloads.
2. The first time, the phone asks whether your browser may install apps. Tap **Settings**, switch on
   **Allow from this source** and go back. If nothing opens then, open the file once more.
3. Tap **Install** or **Update**. If Play Protect offers to scan the app, let it. Then tap **Open**.
4. Switch the permission for the browser off again; you don't need it any more.

**Shop.** Five tabs: Home, Categories, Cart, Orders and Account. **Categories** has all categories on the left, with
Deals and All products, and the parts and newest products of the chosen one on the right. **Women**, **Men** and
**Kids** are also on Home. You can order without an account and
pay in cash when the parcel comes. Keep the order number: with it and your mobile number you find the
order under **Orders** on any phone. **EN** or **ने** at the top of Home changes the language; Account has
the same choice.

**Quick ways.** Two fingers on a product photo make it larger. Tap a seller under **Compare sellers** to
buy from them. A shop's name on a product, in the cart or on an order opens the shop's page: how its orders
went, who is behind it, and everything it sells. Pull a line in the cart to the left to remove it;
**Undo** brings it back. The arrow at the bottom of a long list leads back to its top. Home shows the last
ten products you looked at.

**Sign in** by email or mobile number, or with Google when the button is there. You stay signed in until
you haven't opened the app for 30 days.

**Order messages.** After an order the app offers to tell you when something happens to it, also while
it is closed. You can switch this on and off under Account, **Notification settings**.

**After the delivery** the order's page takes a return or a problem, with up to three photos. Only you, the
shop and Cartmandu see them. The shop's answer comes to the same page.

**Reviews.** **Write a review** on a delivered order, or on the product's page. Give one to five stars, a
few words and up to three photos, which everybody can see. You can change or delete your review there later.
Reviews can be sorted, shown by number of stars, and marked as **Helpful**.

**Before you buy.** On clothes and shoes, **Size guide** beside the sizes tells you how to measure and which
size fits; type your measure in cm or inches. **Goes well with this** puts two or three things in the cart
with one tap; take the tick off what you don't want. Under **Questions and answers** you can ask those who
sell the product. You get a notification when somebody answers.

**Messages.** **Message** and the shop's name stand on a product, on a shop's page and on an order. All
conversations are under Account, **Messages**, with the number of new ones. While a conversation is open,
answers come in by themselves; the phone doesn't tell you about them when the app is closed. Phone numbers,
emails and links are taken out. Never pay outside the checkout: only there is your money protected.

**Fingerprint lock.** Account, **Password & security**. The app then asks for your fingerprint, face or
the phone's PIN before your account and orders open. The shop itself stays open.

**Without internet** you can read the pages that you opened in the last 7 days. For buying you need a
connection.

**Coming back.** A page that you opened before is there at once and then renews itself. If the phone closed the
app in the meantime, you still come back to the same place in a list, with your filters and what you had typed.
A password you type again.

**A new version.** When there is a newer app, this one says so once. Tap **Update**, or later Account, **Help and
about this app**, and then **Update now**. The first time, the phone wants to know whether Cartmandu may install
apps: switch on **Allow from this source** and go back. The app closes for a moment while the phone installs it.
You stay signed in, and your cart stays too. Older phones ask **Install?** each time. This works from version
2.6.0 on; if yours is older, install the new one from the website as above.

**Receipt and gift slip.** Open an order and tap **Receipt**, or **Print gift slip** for a present. **Print or save
as PDF** opens the phone's print window; choose "Save as PDF" there to keep a file. This also works without an account,
on the phone you ordered with.

**On the website.** Complaints, downloading your data and deleting the account open in the browser, and so
do help and terms (Account, **Help and about this app**). For the personal ones you sign in there once more.

- After a quiet time the server sleeps. A page that you open for the first time can then take up to half a
  minute.
- "This app is too old": tap **Update now**, or get the app from the website again. New products, prices and
  sales need no new version.
- Signing out removes your searches, the products you looked at and the saved pages from the phone. To
  remove the app, do it like with any other; orders and account stay in the shop.
- It is a demo with sample data and no real money. Do not enter real personal details.

## Buyer

1. **Find a product.** Type in the search box in English, Romanized Nepali or Devanagari:
   `juta` and `जुत्ता` both find shoes, and so does the spelling `जुता`. After a typing mistake such as `shose` you see
   “Showing results for shoes”, with a link to search for exactly what you typed. Narrow the list by category, price, size, rating and brand,
   then sort it. With a size chosen you see what is in stock in it, at that size's price, and a
   product opens with the size already chosen. On a phone, open **Filters**, enter a price range and tap **Show results**.
   A lowest price above the highest is not taken: the page says so, also when it comes from a shared link.
   Remove a filter by tapping its chip. Cards show ratings when available and an estimated total including base delivery.
   The home page shows up to four recently viewed items from this browser. Use **How it works** for an explanation of buyer protection. Sign out to clear viewing history.
   **Deals and festival sales.** From Deals, open a running or upcoming festival or browse
   discounts against each seller's 30-day median. Use the category and price filters to narrow
   the selection. Festival offers show the seller's regular price crossed out. Prices exclude
   delivery. Opening the product selects the advertised seller and variant when available.
   Preview prices apply only after the sale starts. Expired sales link back to current deals.
   **Festivals.** From two weeks before a festival, shopping pages carry its decorations: snow
   and candy canes for Christmas, kites for Dashain. The pause button at the right end of the
   decorations stops their motion in this browser. Checkout, payment, order tracking and
   messages stay calm. Dashain and Tihar have their kites and petals from the first day; for the
   other festivals they come in the last three days. The home page greets you and shows things
   people buy for the festival. Under each product is the last day to order it and still have it
   the day before. Choose your district there to see the dates for it. A product that can't arrive
   in time isn't shown. When nothing can any more, the shelf says when each gift should arrive.
   **Gifts.** The festival's name in the menu ("Dashain gifts", "Gifts" on a phone) opens its gift
   page. Choose who it is for and up to how much. Copy the address to share the page as you see it.
   **Will it arrive in time?** Near a festival, choose your district on a product page: under the
   delivery days it says "Should arrive before Dashain Tika" with the last day to order, or that it
   should arrive after. These days are estimates.
2. **Compare offers.** A product page lists every seller's offer by total landed price, with
   stock, a delivery estimate for your area and 30 days of price history.
   For shoes and clothes, choose a size first: each has its own stock, and a crossed-out size is
   sold out. Not sure? **Size guide** shows how to measure: type your foot, chest or waist in cm or
   inches and it names the size. Once three buyers have said how it fits, a line under the sizes says
   whether it runs small, true to size or large. The size shows in the cart and on the order. Then choose a district. Compare the updated delivery totals and check cash availability. "Lowest price in 30 days"
   marks a real low: at least 5% less than it cost for a week or more of those days, from a seller
   with stock. The page also shows the shop, its ratings, reviews with photos, and
   questions and answers. Ask a question if you have one, and use the heart to save the product.
   Some products show what goes with them: untick what you do not want and add the rest with one button.
   **Photos.** Most products have several. Swipe through them on a phone, or select the small
   photos under the large one on a computer. Tap a photo to open it full screen, then tap the
   part you want to see up close. Drag to move around, or move the mouse. Close it with the
   cross, Escape or the phone's Back button.
3. **Cart and checkout.** Add to cart and open the cart. Removed something by mistake? Press **Undo**. Choose a quantity on the product page. **Buy now** takes only that product to checkout; anything else stays in your cart, unticked. Checkout works without an account. On phones the first amount is the item subtotal. Check the delivery fee for the chosen address. If it differs from the estimate, the review shows both amounts. Wait for coupon pricing to finish before placing the order. Give
   a landmark address: province, district, municipality, ward, Tole or Chowk, and the nearest
   landmark. Ward, Tole and landmark are optional, but they help the rider find you. If a
   required detail is missing, Continue takes you to it. Apply a coupon if you have one, then
   pick cash on delivery, eSewa or Khalti
   (sandbox). Riskier cash orders may ask for a deposit. The checkout says why. At the review
   step you can choose **Collect from a pickup point** instead of delivery to the address:
   points in your district come first, and each parcel's delivery costs up to Rs. 50 less. You are
   told when the parcel is ready for collection. Open it at the counter first, pay any cash that is
   due, and give your delivery code only if everything is right.
4. **Track the order.** Open the parcel icon, the mobile tracking shortcut or **My orders** in your account.
   Ordered without an account and now on another phone? **Find an order by its number** asks for the
   order number and the mobile number of the delivery address, and shows where the order is. Use the whole
   number with its last part, like CM-001001-1: every seller's parcel has its own. The delivery
   code stays on the device you ordered with.
   Search your history by order number, seller or product. Status filters apply before pagination.
   Open an order for its timeline, cash due after any deposit and printable receipt.
   Once the last expected day has passed, the page says the order is late.
   Until the parcel leaves, the page also names the last day the seller can send it. After that day
   the order is cancelled by itself and you get everything back. If the seller could not send it,
   the page says why.
   An online order that is not paid yet shows **Pay now** with the time left: after 30 minutes it
   is cancelled. If a payment is cancelled or runs out of time, the items go back in your cart,
   and the page names any that did not. When the rider is there, open the parcel together: the
   order page lists what has to be in it. If everything is right, pay any cash and give the rider your
   six-digit code. If not, press **Something is wrong** and give the parcel back; the code stops
   working and the seller has three days to send the right one. If the code expires, ask the rider for another. It comes by SMS, or where no SMS is sent,
   such as on a hosted demo, press **Show my code** on the order page when the rider is at the door.
5. **After delivery.** Open the order and choose **Rate this product** (only verified purchases can
   be reviewed). For shoes and clothes it also asks how your size fits, if you want to say. For 7 days you can ask for a return or report a problem, with up to three photos
   that only the seller and Cartmandu see. The order page says by when the seller answers, how the
   item goes back, and what became of it. If the seller misses the last day, Cartmandu decides.
6. **Message the seller.** Use "Message <shop>" on a product's offer, your order or the shop
   page. Conversations are under Messages (the speech-bubble icon, on a phone in your account). Text only: phone numbers,
   emails and links are hidden, so payment stays in checkout. Report a message that asks you to
   pay outside Cartmandu.
   **Complaints.** If nobody helped, or it is about something else, open **Complaints** at the bottom
   of any page. No account is needed. You get a number and the last day for the answer. With an
   account the answer is on the same page and in your notifications; without one, read it there with
   the number and the mobile number or email you gave.
7. **Wishlist and alerts.** Saved products are under Wishlist. Add one to the cart from there, or tap
   its heart again to remove it. You get a notification when one drops in price or comes back in
   stock.
8. **My account.** Open your name or the person icon. Orders, Wishlist and Messages are
   in the sidebar on desktop and below your name on phones. Track the most recent active
   order or view your latest order once all are settled.
   - **Personal details** lets you change your name and mobile number. Enter the ten digits
     after +977. Save changes or use Cancel to discard edits. Your sign-in email is read-only.
   - **Saved addresses** lets you add, edit or set a default address. Select Remove and
     confirm with Delete address to remove one. If loading fails, tap Retry.
   - **Notifications** lets you change order and price alerts. Choose individual alerts to
     adjust a single event. **Privacy** includes data download and account deletion.
   - On phones, tap Password & security, Notifications or Privacy to expand each section.
     The language selector and Sign out are at the bottom.

Signing in by mobile number: enter any 10-digit number starting with 9, press "Send code", then
read the code with `make otp`. No real SMS is sent. On the hosted demo, where nobody can read the
code, this way is not shown.

**Forgot password?** Enter your email, then open the link in the email and choose a new password. The
link works once, for 30 minutes; look in the spam folder too. Where the shop sends no real emails,
the page says what to do instead. Accounts with a mobile number alone have no email for a link.

## Seller

On a phone, tap **Seller panel** above the page title to open the grouped menu. On larger
screens the menu stays on the left. Select Overview to return to your shop summary. When the seven-day analytics view is empty, switch to 30 days or open your listings. Tap **Products**, **Low stock**
or **Hidden** in the summary to open that inventory view.

1. **Overview and orders.** The menu counts orders to ship, returns to decide, questions to
   answer and listings to restock. On a phone the order queue comes first; on a computer
   low stock goes ahead of it when the queue is clear. Edit a low quantity right there and tap
   **Save stock**. Tap an order count to open that group. Orders opens on **To ship**, the one that must leave first at the top; the other groups are
   Send again, On the way, Waiting for payment and All orders. Search every order by number or
   product. Each line shows the photo and the size or colour: pack that one. Print the packing slip (it shows
   the cash to collect for cash-on-delivery orders), then tap **Ship**: a message confirms it.
   An order update in the bell opens that order.
   Each order says until which day you can send it. You get a reminder the day before. An order that
   has not left by the end of that day is cancelled and the buyer refunded. If you can't send one,
   tap **I can't send this** and choose why: the buyer gets everything back at once, and what is
   sold out gets a stock of 0. Both count in the record that buyers see. Closing for a
   holiday? Raise your delivery days or hide your products first.
2. **Products and stock.** Edit prices and stock. A product that comes in sizes has a line per
   size: **Edit** changes one, **Edit all sizes** changes the stock of each and the price and
   delivery of all of them in one go. A new product that comes in sizes takes a stock for each: tap
   the sizes you have, or type your own ("500 ml"). **Add sizes** gives a product you added more of
   them later; **Edit**, then **Divide it into sizes**, does it for one that had none. Upload product
   photos (checked, resized and stripped of location data), or import and export a CSV in bulk.
   If the shop has your product already, you don't need photos or a description: tap **Sell this
   too** on its page, or find it under **Add a product**, **Find an existing product**. Then set
   your price, stock and delivery. Leave a size empty if you don't have it.
   While you type the name of a new product, the page asks **Is it one of these?** if the shop has
   something with nearly the same name. Tap **No, mine is different** to go on.
   **To improve** lists the products you added that have fewer than 3 photos, a short description or
   no Nepali name. Tap what is missing to add it.
   **Details** corrects a product you added: its names, brand, description and MRP. Once buyers
   have reviewed it, its English name stays as it is.
   In the CSV a product that comes in sizes has one line per size, with the size in its own column.
   A product you have not finished stays in this browser tab, without its photos, until you add it
   or tap **Start again**.
3. **Questions and reviews.** Answer buyers' questions, and reply once to each review. Replies
   show under the review. Buyers' messages are under Messages (the speech-bubble icon, with the
   unread count). Reply there; contact details and links are hidden in both directions.
4. **Returns.** Each request shows the buyer's words and photos and your last day to answer (3
   days). **Accept the return** and say how the item comes back; the buyer reads that. When it is
   there, tap **Item received, refund** (within 7 days). Or reject it with a reason, or send it to
   Cartmandu. Orders Cartmandu is deciding are listed below: **Tell your side**, once, with photos.
   **Show more** opens the rest of a long list.
5. **Payouts and restock.** Payouts starts with what is ready to be paid out, less the commission.
   **Download as a file (CSV)** gives you the whole history for your own books: date, order, commission
   and what came to you.
   Money of an order that the buyer can still return, or that has an open return or dispute, is on
   hold: the list shows on which day how much becomes ready. Money of orders not yet delivered is
   held until delivery. This demo makes no bank transfers. Restock shows what to order now, from the demand forecast, and what is
   out of stock. One button shows the other listings.
6. **Shop page.** Buyers see your public shop at `/shops/<your-shop>`: your listings, rating and
   record: how many orders of the last 90 days went well, and why the others did not. It shows once
   10 orders have ended, also beside your prices. **How your orders went** on the overview has your
   own numbers from the first order, and a link to your shop page. Once Cartmandu has verified you, the
   page also shows your PAN/VAT number and district under **Who is behind this shop**.
7. **Sales.** Under a festival sale, press **Add a product**, find it by name or SKU and set your
   sale price, at least 5% below today's, and how many units you sell at it. A product that comes in
   sizes joins in all of them, or in one that you pick. Each sale lists your products with what they
   sold, and for sizes what each of them sold.
8. **Ads.** Promote your own in-stock products on the home page: choose where the ad shows
   (sponsored cards, home banner, side banner or a shop row of three products), find and tick
   the products (they show as chips you can remove), a shopping area for "Why this ad?", a bid
   per click (Rs. 5 to Rs. 200) and a daily budget. A preview beside the form sketches the ad as
   you fill it in. An admin approves each campaign before it shows; a rejected one shows the
   admin's reason. The table shows impressions, clicks and spend, and a switch turns a campaign
   off or back on. Spend is for information only: nothing is charged. Your shop must be verified
   to advertise.
9. **Analytics.** For the last 7 or 30 days: totals at the top, then two graphs, then each
   product's views, add-to-carts, orders, item sales, conversion (orders per view) and returns
   rate. Choose Views, Added to cart, Orders or Item sales above the graphs: the first shows every
   day, the second your five best products. To read one day, point at it, slide a finger along the
   graph or use the arrow keys. A day runs from midnight to midnight in Nepal, and an order counts
   on the day it was placed. Under the graphs, press a column heading to sort by it. Products with no views, carts or orders are folded away; tick the box
   under the table to show them. A dash means there is nothing to divide by yet.

New sellers register with a business name and a PAN or VAT number. An admin verifies the
application before the shop can sell.

## Rider

1. Sign in. Deliveries lists the orders assigned to you, with the address, landmark and, for cash
   orders, the amount to collect.
   Cash in hand shows collections less cash handed to the hub. If a refresh fails, check
   the time of the last balance and tap Retry.
2. At the door, let the buyer open the parcel and check it. If they find something wrong, your page
   says **Take the parcel back** within a few seconds: collect no cash and press **I have the parcel
   back**. Otherwise ask for the six-digit code. On a hosted demo the buyer opens it on their order page. If it expired, press **Send the buyer a new code**. Enter English or Nepali digits. For a cash order,
   collect the amount shown and tick the cash box before confirming. Open **Address and parcel**
   to check the destination or items again. The right code completes the
   delivery, and escrow releases the money to the seller. After 5 wrong tries the order goes to
   an admin as a dispute.
3. A task marked "To pickup point" goes to the counter shown, not the buyer's door. Press
   "I have arrived" when the parcel is at the counter: the buyer is told and comes with the
   code, which is entered as at a door.
4. If you cannot deliver, record why (buyer not home, refused the parcel, wrong or unclear
   address, could not reach the buyer, something wrong with the parcel, or other). The order becomes a
   failed delivery for the seller and admin to follow up.

## Admin

On phones, tap **Admin panel** to open the menu. On larger screens it stays on the left.
The drawer groups management, delivery, moderation, marketing and system tools.
Select a user or seller to review details and act on the record. Escape closes the drawer.
Export CSV downloads the rows currently loaded. Use More to load additional records first.

1. **Overview.** Select 7, 14 or 30 Kathmandu days. Orders use their placement date.
   Delivered sales use the confirmation date, include delivery fees and exclude refunded
   orders. Gross amounts precede coupon discounts. User and verified seller counts are
   current totals. Use the arrow keys on the chart to inspect adjacent dates.
   Queues with pending decisions appear first. Check Ads separately. The latest decisions come
   from the audit log.
2. **Sellers.** Approve or reject applications after checking the business name and PAN/VAT
   number. Filter by Waiting, Verified or Rejected, or search; "No certificate yet" shows when
   the seller has not uploaded one. Verify opens a check of the shop name and certificate
   status. Choose Confirm verification or Cancel.
3. **Orders, disputes and returns.** When someone calls, find the order under **Orders** by its
   number, shop, product or delivery phone. Tap it for the payment, delivery and phone numbers.
   Under **Returns** the seller goes first: a return says until when, and "Late" once that day is
   over. In a dispute, read both sides and their photos, call if you need to, then refund the buyer
   or release the money to the seller. If the seller was already paid, the second choice is
   **Close without a refund**. The escrow ledger records each decision.
4. **Orders to review and reviews.** Cash orders the risk model marked high, with its reasons.
   Reviews the fake-review detector held back, to publish or remove. You can also hide a question
   or an answer, with a reason.
5. **Coupons.** Create and end coupons.
   **Categories.** Groups start closed; open one, or search by name. Rename, reorder or hide a
   category. Delete appears only when it has no products and no subcategories, and asks twice.
   **Festival sales.** In Marketing → Sales, search the latest 50 campaigns or select a status.
   Counts include enrolled offers even after they sell out. Choose Create sale to schedule
   up to 31 days in Nepal time. Manage opens a buyer preview and actions for the current
   status. Upcoming sales can be renamed, rescheduled or cancelled. Running sales can be
   renamed or end early. Editing keeps the original link and enrolled offers. Changes appear in
   the audit log. Shoppers see a sale once sellers have at least one product in it.

   **Festival look.** At the top of Marketing → Sales. It decides the decorations, the greeting
   and the festival products every shopper sees. Choose Change look:
   - **Follow the calendar** (the default) dresses the shop from two weeks before each festival
     until its last day. The next four are listed. When two share a day, each has its own days
     before it, and the banner greets for both.
   - **No festival look** keeps Cartmandu's own look.
   - **One festival** stays until you change it, whatever the date. Far from its date it shows
     no order dates.

   It doesn't depend on a sale: the shop can look like Tihar without one, and a sale can run
   while the shop is plain. Changes appear in the audit log. A page that is already open
   follows when it is reloaded, or after five minutes when the visitor comes back to the tab or
   opens the home page.

   **Sale themes and names.** Choose artwork in Create sale or Edit sale. Once both dates are
   set, festivals near them show their date, and a new sale takes the nearest one until you pick.
   Its name is filled in too, in English and Nepali, until you type your own. If you choose a
   festival that isn't near the dates, a note says when it next falls and offers the nearest one.
   To change the name or the artwork later, also while the sale runs, open Manage → Change name
   or theme. **Use “Holi Sale”** puts the festival's name in both languages. Then choose Save
   changes. Use Classic for the standard design. Each sale keeps its own theme, on its own page,
   its Deals link and its place in the home banner. The home page leads with the
   earliest-starting running sale that has something to buy. The rest of the shop follows the
   Festival look above.
   Use the Nepal-time start and end fields for the festival dates each year. A theme does
   not add products or change prices. Sellers still opt in their offers.

   Shopping pages, the selected preview, campaign banner and homepage hero use seasonal
   motion. The thumbnail grid stays still. On shopping pages one pause button, at the right
   end of the decorations, pauses all festival motion in this browser; the admin preview has
   its own. The button remembers your choice when local storage is available. Devices set
   to reduce motion show still artwork and decorations, without the moving layer. The sale
   clock keeps tracking the scheduled end time either way.
   **Chat reports.** Messages a buyer or seller reported, with the messages before them. Remove
   or keep each one; the reason goes in the audit log.
   **Complaints.** What buyers and people without an account wrote to Cartmandu. The one whose last
   day comes first is on top, and late ones are marked. Each gets one answer, which can't be changed.
   **Ads.** Sellers' campaigns waiting for approval are at the top. Check the headline, products
   and link, then approve, or reject with a reason the seller sees. Both are audited. Below,
   every campaign with impressions, clicks and spend (never charged); its switch turns any
   campaign off or back on.
   **Rider cash.** Enter the rupees received from the rider and an optional note. Choose
   Record handover, check the rider and amount, then confirm or cancel. The cash balance
   updates separately from the order ledger.
   **Money check.** Once a day the shop adds up the money of every order. The page says whether it
   is right, what came in and where it is now: the two totals must be equal. Orders whose money is
   wrong are listed with the reason and a link. **Check now** does it at once; it changes no order.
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
