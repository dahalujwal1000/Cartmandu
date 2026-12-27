# ADR 0049: An Android app that shows the live shop

Status: replaced by ADR 0051 (2026-12-27). The proof that app and website belong together (`assetlinks.json`), the app's id and its signing key stay as described here.

## Context

The owner wants a buyer app that works from anywhere, with the live shop's data, to send to people as a file (APK). `AGENTS.md` section 4 keeps native mobile apps out of scope: a second program with its own screens, tests and releases is too much for one person in 14 weeks.

The shop already works like an app on a phone (R87), has an icon and a manifest, and is online.

## Decision

**A Trusted Web Activity.** `apps/android` holds one manifest and no code of its own. Google's library `androidbrowserhelper` opens the live shop in the phone's Chrome, on the whole screen and without an address bar. The app has its own icon, name and start screen.

**The app knows one thing: the shop's public address.** It talks to the website, never to the API or the database by itself. Anybody can open an APK and read it, so nothing secret may be inside. `make android` searches every build for local addresses, passwords and keys.

**No permissions.** Chrome does the work, including the internet, the photo chooser and the sign-in with Google.

**App and website prove that they belong together.** The website publishes the app's id and the fingerprint of its signing key in `/.well-known/assetlinks.json`; the app names the website. If either side is wrong, the app still works but shows an address bar. `src/tests/androidApp.test.ts` compares the two sides, and `infra/railway/smoke.sh` checks the file before every deploy.

**The signing key lives outside the project**, on the owner's computer and readable only by them (`docs/android.md`).

**In the app you stay signed in.** With email and password the box "Keep me signed in on this device" starts ticked when the shop runs as an app, and unticked in a browser, which may be on a shared computer.

## Alternatives considered

- **A native app or React Native.** Every screen a second time, and out of scope.
- **Capacitor or a plain WebView.** Google refuses its sign-in inside a WebView, sessions and photo uploads need code of their own, and the web engine depends on the app.
- **Only "Add to home screen".** Works today without a file. The owner wants an app to send.
- **Google Play.** Needs an account, a check by Google and a public listing. Possible later with the same project.

## Consequences

- A change to the website is in the app at once. A new APK is needed only for a new icon, name or web address.
- `com.cartmandu.shop` can't change: a phone would take it for another app. The same is true of the key. Without it, a new version can only be installed after removing the old one.
- A phone without Chrome or a similar browser shows the shop with an address bar.
- No push messages and no shopping without internet. Without internet the app says "You're offline" and continues by itself.
- Google plans to let phones install only apps of registered developers: since 30 September 2026 in Brazil, Indonesia, Singapore and Thailand, elsewhere from 2027. An unregistered app then needs a longer way with a one-day wait. Google offers a free account for students and hobbyists, for up to 50 devices. Only the owner can open it.

## Tests

Web `src/tests/androidApp.test.ts`, `auth.test.tsx`; API `tests/unit/test_storefront_server.py`; `scripts/android.sh`; by hand in the Android emulator (`docs/android.md`).
