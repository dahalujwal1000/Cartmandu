# ADR 0053: The shop brings new versions of the Android app

Status: accepted (2026-12-29, approved by the owner with the plan for U1 to U6). Changes two parts of ADR 0051.

## Context

The app is not in Google Play, so nobody gets a new version by themselves. Since 2.4.0 the app says that there is one, and then: "ask whoever gave you this app". The owner had to send every file around by hand and asked whether an update can go straight to the app. They chose their own shop as the source, one tap on "Update now", and a page on the website that offers the app. It must cost nothing.

## Decision

**The shop carries the file.** `infra/railway/app.sh` puts the signed app into the live package as `/downloads/cartmandu-<number>.apk`, where the number is `app_newest_version`. It stops the packing if the file is missing, has another number or name, or is not signed with the key in `assetlinks.json`. So the shop can't announce a version that it doesn't have. The file stays out of Git.

**The app fetches and Android installs.** `data/Updater.kt` streams the file into Android's `PackageInstaller`; no copy is kept on the way. Android itself refuses another app name, a lower number and another key. That is the protection, not our code: even a false file on the shop could not replace the app. The app also refuses an answer that is not an app, for example a Wi-Fi sign-in page.

**One tap, and as few questions as Android allows.** The first time, the owner of the phone has to switch on "Allow from this source" for Cartmandu; the app says so before and opens the right page. From Android 12 on, an app that updates itself then normally isn't asked again (`UPDATE_PACKAGES_WITHOUT_USER_ACTION`). Older phones ask "Install?" each time. Android can ask at any time, so the app is always ready for it.

**Nothing happens without the tap.** The app doesn't load in the background: it closes for a moment while it is replaced, and mobile data costs money. An app that is too old for the shop has the same button.

**The website has a page for it,** `/app`, linked in the footer. It offers the file only when it is really there, and tells an iPhone that the website is the way.

## Alternatives considered

- **Google Play.** The most comfortable for buyers, with updates in the background. It costs US$25 once, needs the owner's identity and Google's review. If the app goes there later, this button has to come out: [Play allows only its own updates](https://support.google.com/googleplay/android-developer/answer/12085295).
- **GitHub Releases.** Free and without a limit on downloads, but a second place to keep in step with the shop, and a name that buyers don't know. It stays the way out if Railway's traffic ever gets tight; then only the address in `Updater.kt` and on the page changes.
- **Send the browser to the file.** No new permission for the app, but the buyer has to find the file and install it by hand every time.
- **Smaller updates that hold only the changes.** The whole file is under 4 MB.

## Consequences

- A new version of the app needs a deploy of the shop, because the file goes online with it (`docs/android.md`).
- The app asks for two more permissions, `REQUEST_INSTALL_PACKAGES` and `UPDATE_PACKAGES_WITHOUT_USER_ACTION`. The first is powerful: the owner of the phone has to allow it, and the app uses it only for itself.
- Apps up to 2.5.1 don't have the button. Their owners install one more file by hand, from the page.
- Anybody can download the app. It holds nothing secret (ADR 0051).
- A download uses the shop's traffic: about 3.5 MB each, so 1,000 downloads are about 3.5 GB.
- **Google's check of developers can stop this.** From 2027 on, phones outside the first four countries are to install only apps of registered developers. Then an unregistered app gets no updates in this way either, unless the owner of the phone switches on a special mode. Google has a [free account for hobby and student apps, for up to 50 devices](https://developer.android.com/developer-verification/guides/limited-distribution). Only the owner can register.

## Tests

Server and package: `tests/unit/test_app_download.py`, `test_storefront_server.py`, `infra/railway/smoke.sh`. App: `NewVersionTest`, `PhoneInstallerTest`. Web: `src/tests/getApp.test.tsx`, `serviceWorker.test.ts`.

By hand on 2026-12-29, with signed test builds and a throwaway shop, on emulators with Android 11 and Android 17: updates from one version to the next, with and without the permission, a line that breaks off, a missing file, "Cancel", a file with a stranger's key and one with a lower number. Sign-in and cart were still there after the updates. Not tested: a real phone, Android 12 to 16, and an update from the live shop.
