# Test on a real Android phone

So far the app has only run on emulators (Android 11 and 17). This page is the checklist and the record for a real phone.

**Status: open.**

| | |
| --- | --- |
| Date | |
| Phone and Android version | |
| App version | |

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
| 1 | Install the file from the shop's "Get the app" page | Android asks for permission, then the app opens | |
| 2 | Have an older version and open the app | It offers the new version; one tap updates it | |
| 3 | Scroll the home page fast, down and up | No stutter, photos appear | |
| 4 | Search "juta", then "जुत्ता" | Shoes both times | |
| 5 | Categories: change the group on the left | The right side changes at once | |
| 6 | Open a product and swipe and zoom its photo | Follows the finger | |
| 7 | Switch to Nepali | All texts change, nothing is cut off | |
| 8 | Set the phone's text size to the largest | Everything can still be read and pressed | |
| 9 | Go Back from a product deep in a list | The list is where you left it | |
| 10 | Airplane mode, open the app | It says it is offline and shows what was seen before | |
| 11 | Airplane mode off | It loads again without a restart | |
| 12 | Leave the app for ten minutes, return | Same page | |

### Test build, throwaway shop

| # | Try this | Expected | Result |
| --- | --- | --- | --- |
| 13 | Create an account and sign in | Signed in; still signed in after closing the app | |
| 14 | Add two items, change one amount | The total is right | |
| 15 | Order with cash on delivery | Order number shown | |
| 16 | Press the order button twice, quickly | One order only | |
| 17 | Pull out the cable while ordering | A clear message; no second order after trying again | |
| 18 | Open the order, then cancel it | "Cancelled" | |
| 19 | Write a review with a photo from the camera | Photo shown upright | |
| 20 | Turn on the fingerprint lock and reopen the app | It asks for the fingerprint | |

## Faults found

| # | What happened | Fix |
| --- | --- | --- |
| | | |
