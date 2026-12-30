# Test on a real Android phone

The app was built on emulators (Android 11 and 17). This page is the checklist and the record for a real phone.

**Status: partly done.** On 2026-12-30, 12 of the 20 points were done, 3 partly, and 5 are open (1, 5, 6, 19, 20). Two small faults
were found. The taps came from the computer over the cable, so how the app feels in the hand is still for a person to judge.

| | |
| --- | --- |
| Date | 2026-12-30 |
| Phone and Android version | OPPO CPH2637, Android 16, 1080 x 2400 |
| App version | 2.7.0 (live app) and the test build of the same code |

## Before you start

1. On the phone: Settings, About phone, tap **Build number** seven times. Then Developer options, **USB debugging** on.
2. Connect the cable and allow the computer. `adb devices` must show the phone as `device`.
3. Two apps are used. **Cartmandu** shows the live shop: only look there, don't order, register or write. The **test build**
   (`com.cartmandu.shop.test`) shows a throwaway shop on the computer, and there everything may be tried. How to start it:
   [android.md](android.md).

## Checklist

Write "ok", or what happened.

### Cartmandu, live shop, looking only

| # | Try this | Expected | Result |
| --- | --- | --- | --- |
| 1 | Install the file from the shop's "Get the app" page | Android asks for permission, then the app opens | Not watched. The app was already there, installed 2026-12-28 |
| 2 | Have an older version and open the app | From 2.6.0 on it offers the new version. Android asks for permission the first time, then one tap updates it | ok. Updated itself to 2.7.0 on 2026-12-30 at 07:58; Android names the app itself as installer |
| 3 | Scroll the home page fast, down and up | No stutter, photos appear | ok. Products list, live app: 3.9% slow frames the first time, 1.9% the second (Android's own count, about 1,000 frames each) |
| 4 | Search "juta", then "जुत्ता" | Shoes both times | ok, in the test build: the same first shoes both times |
| 5 | Categories: change the group on the left | The right side changes at once | Page opens; changing the group not tried |
| 6 | Open a product and swipe and zoom its photo | Follows the finger | Not tried |
| 7 | Switch to Nepali | All texts change, nothing is cut off | ok, in the test build: home, categories, order and product looked at |
| 8 | Set the phone's text size to the largest | Everything can still be read and pressed | ok at double size, in the test build: product, categories and account looked at |
| 9 | Go Back from a product deep in a list | The list is where you left it | ok, in the test build |
| 10 | Airplane mode, open the app | It says it is offline and shows what was seen before | Partly: cable link cut in the test build, the offline bar appeared. Airplane mode not tried |
| 11 | Airplane mode off | It loads again without a restart | ok, in the test build, but see fault 1 |
| 12 | Leave the app for ten minutes, return | Same page | Closed by Android in the background instead: same page and group, but see fault 2 |

### Test build, throwaway shop

| # | Try this | Expected | Result |
| --- | --- | --- | --- |
| 13 | Create an account and sign in | Signed in; still signed in after closing the app | Signing in ok, also after closing the app. Creating an account not tried |
| 14 | Add two items, change one amount | The total is right | ok. Amount changed from two to one, total right |
| 15 | Order with cash on delivery | Order number shown | ok |
| 16 | Press the order button twice, quickly | One order only | ok. Two presses, one order in the database |
| 17 | Pull out the cable while ordering | A clear message; no second order after trying again | ok. Clear message, no order; one order after trying again |
| 18 | Open the order, then cancel it | "Cancelled" | ok. "Cancelled" in the history and the database |
| 19 | Write a review with a photo from the camera | Photo shown upright | Not tried |
| 20 | Turn on the fingerprint lock and reopen the app | It asks for the fingerprint | Not tried |

## Faults found

| # | What happened | Fix |
| --- | --- | --- |
| 1 | Checkout: the message "Cannot reach the server" stays after the connection is back | Fixed 2026-12-30 with tests; repeated in the emulator, not yet on the phone. Not in a released version yet |
| 2 | Categories: after Android closed the app in the background, the right side starts at the top again | Fixed 2026-12-30 with tests; repeated in the emulator, not yet on the phone. Not in a released version yet |
