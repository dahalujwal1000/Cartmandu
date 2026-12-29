# ADR 0051: An Android app with its own screens

Status: accepted (2026-12-27, approved by the owner). Replaces ADR 0049.

## Context

The first app (ADR 0049) opened the website in the phone's Chrome, without an address bar. The owner installed it and saw what it was: a shortcut to a website. They asked for a full app and chose Kotlin, the complete buying path, and four extras: order messages on the phone, Google sign-in, looking around without internet, and a fingerprint lock.

`AGENTS.md` section 4 keeps native apps out of scope. This app is an exception that the owner decided, for buyers only.

## Decision

**Kotlin with Jetpack Compose and Material 3**, in `apps/android`. All screens, icons, fonts and texts are inside the APK. It opens without Chrome and gets only data from the live shop's API. Few libraries: OkHttp, kotlinx.serialization, Coil, AndroidX, Google's Credential Manager and Firebase Messaging. No database library and no framework that wires classes together.

**One source for what must be the same in app and website.** The build packs the website's texts (`apps/web/src/i18n`) into the app; the app's own few texts are in `app/src/main/texts`. Rules that had to be written twice (money, dates, Nepali calendar, addresses, choice of size and seller) are checked on both sides against `tests/shared/shopRules.json`. A test compares the app's data classes with `docs/api/openapi.json`.

**The app's session travels in a header, the website's stays in cookies.** The app sends `X-Session: header` and gets its tokens back in headers. A session that came by cookie is never answered in a header, so a script on the website still can't read it. CSRF checks stay for cookies; a header session needs none, because a foreign website can't send that header. An app session ends 30 days after its last use, a website session after 7. On the phone it is encrypted with a key that Android keeps.

**Order messages go through Firebase**, Google's free service. The server sends them after the order is saved, beside the request, so a slow Firebase never holds up an order (`app/core/push.py`). A message holds the kind of news, the order number and the order's id; the app words it in the buyer's language. No name, address, price or delivery code goes through Google. The buyer has to turn messages on, and the same choices as for emails count.

**The phone's number for messages is a column of the session** (`auth_sessions.installation_id`), not a table of its own as first planned. However a session ends (signed out, run out, password changed, account deleted), its messages end with it.

**The fingerprint lock is a gate in front of account and orders,** off at first. The phone's PIN works too. It keeps out somebody who holds the unlocked phone; it is not a second encryption.

**Without internet, pages opened before stay readable** for up to 7 days, encrypted on the phone, with a line that says so. Nothing can be bought then. Signing out deletes them.

**The page of the last time comes first** (added 2026-12-29). The live server sleeps when nobody visits and needs about 10 seconds to wake up. So a page shows what the phone still has from the last visit, and the server's answer takes its place. If the server answers with an error or not at all, the old page stays, and a line says that the shop doesn't answer. Two answers do replace it: "this is gone" and "you may not see this". Forms and choices (address, pickup point, own review, message settings) wait for the server, because they must not change under the buyer's hands. Prices and stock are checked by the server at checkout, as before.

**After Android has closed the app, everything is where it was** (added 2026-12-29). Android closes apps in the background when it needs the memory, and the buyer must not notice. Every list remembers how long it was and loads that much again before it goes to the old place. Filters, order, chosen size, search words, the chosen address and half-filled forms are kept with it, also photos that have reached the shop: the phone lends its own only until the app is closed. A password and a code from a message are not kept. What was kept belongs to one person: the phone counts who signs in and out, and the next person's pages start empty.

**Nothing secret in the APK.** Anybody can open and read one. `make android` searches every build for local addresses, passwords and keys, compares its key with the one the shop publishes, and refuses permissions that are not on its list.

**The server can say that an app is too old** (`app_oldest_version` in `GET /site/policies`), because without Google Play nobody gets updates by themselves. The app then shows that it is too old, and since 2.6.0 the button that updates it (ADR 0053).

**It also names the newest app** (`app_newest_version`, added 2026-12-29). An older app says so once and keeps a note in the account; it doesn't stand in anybody's way. Apps before 2.4.0 don't ask for it. Since 2.6.0 the app fetches and installs that version itself (ADR 0053).

**Cash on delivery only**, the one method that is on at the live shop. Returns with photos, complaints, messages to sellers, gift pages, help and deleting the account open the website.

## Alternatives considered

- **React Native.** The project already uses TypeScript, but the owner wanted a light app. In a [comparison from July 2026](https://swmansion.com/blog/we-built-the-same-app-in-kmp-and-react-native-here-s-what-we-found) the same app was 3.9 MB in Kotlin and 33.8 MB in React Native, and used about half the memory.
- **Rust.** Android has no screen tools for it.
- **Keeping the first app.** Not what the owner asked for.
- **Own message service instead of Firebase.** While a phone sleeps, Android stops the background connections of other apps; messages that come through Google's service still arrive.

## Consequences

- A change to a page is built twice from now on, and people need a new APK for it. Products, prices, sales and orders appear at once.
- Kotlin is a third language in the project. An iPhone app would need its own screens.
- Messages need a Firebase project, and Google sign-in an entry in Google Cloud Console. Only the owner can make them. Without them the app hides both.
- `com.cartmandu.shop` and the signing key can't change, as before.
- The migration `e3a5c7d9f1b4` adds a column. Older code runs with it, but its own `alembic upgrade head` doesn't know the revision; go back with `alembic downgrade d2f4b6c8e0a3` first.
- Google plans to let phones install only apps of registered developers: since 30 September 2026 in Brazil, Indonesia, Singapore and Thailand, elsewhere from 2027. It offers a free account for students, for up to 50 devices.

## Measured

Release build of 2026-12-28, with the live shop's products, on the Android 17 emulator: 3.1 MB file (3.5 MB with Firebase's settings; goal under 10), 0.2 to 0.4 seconds from tap to first picture, 68 MB of memory on average while scrolling through products with photos (goal under 150). A real phone can differ.

## Tests

App: `apps/android/app/src/test` (JUnit, Robolectric, Compose), also as Android 7; CI job `android`. API: `tests/integration/test_app_session.py`, `test_push.py` (also in `tests/unit`). Web: `src/tests/androidApp.test.ts`. Build: `scripts/android.sh`. By hand in the emulator: `docs/android.md`.
