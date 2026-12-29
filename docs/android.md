# The Android app

A real app for buyers (ADR 0051, 0052 and 0053), in Kotlin with Jetpack Compose. It lives in `apps/android` and gets its data from the live shop's API. How to install and use it is in the [user guide](user-guide.md#the-android-app).

## Build it

You need JDK 21, the Android SDK, and the release key (below).

```bash
make android
```

This builds and signs the app, then checks that it is signed with the key the shop publishes, holds no local address, password or key, and asks for no permission that is not on the list in `scripts/android.sh`. The result is `apps/android/app/build/Cartmandu-<version>.apk`.

## Release a new version

The shop carries the file, and the apps fetch it from there (ADR 0053).

1. Raise `versionCode` by one and set `versionName` in `apps/android/app/build.gradle.kts`. Phones refuse a file whose `versionCode` is lower.
2. Raise `app_newest_version` in `apps/api/app/core/config.py` to the same number. A test compares them.
3. Run `make android`, and try the file on a phone.
4. Package and deploy the shop ([Railway](railway.md)). `infra/railway/package.sh` puts the file into the package as `/downloads/cartmandu-<versionCode>.apk`, and stops if it is missing, has another number or isn't signed with the shop's key.
5. After the deploy, open `/app` on the live shop and download it once.

Then everybody who has 2.6.0 or newer reads "There is a new version of this app" and gets it with one tap. Apps from 2.4.0 to 2.5.1 say that there is one, but can't fetch it: send their owners the link to `/app`. Older ones say nothing. To hand out the file itself, use a chat app, Google Drive or a cable; Gmail refuses APK files.

When an old app can't work with the shop any more, set `APP_OLDEST_VERSION` on the server to the lowest `versionCode` that can. Older apps then say "This app is too old", with the same button.

## Test it

```bash
make test-android
```

Style, Android's own checks (every warning is an error) and all tests. They need no phone and no key, and also run in CI (job `android`).

To try it by hand, start a throwaway shop on port 5184 and install the test build. It has its own id (`com.cartmandu.shop.test`), so both can be on one phone. It opens `http://localhost:5184`, which `adb` leads to your computer:

```bash
cd apps/android && ./gradlew :app:installDebug
adb reverse tcp:5184 tcp:5184
```

Look at these before you send a new version, in English and Nepali, and once with the phone's largest text:

- Search, choose a size, order with cash on delivery, as a guest and signed in.
- Sign in, close the app completely, open it again: still signed in.
- Back: a product, the list, the start page, out of the app.
- Flight mode: "You're offline", opened pages can be read, nothing can be bought, and it goes on by itself afterwards.
- Closed by Android: scroll far down in a list with a filter, open a product, leave the app with the Home button, run `adb shell am kill com.cartmandu.shop.test`, and open it again from the list of recent apps. The product is there, and behind it the list at the same place. Do the same with a half-filled sign-up.
- The fingerprint lock: a wrong finger stays out, the right one and the PIN open the orders.
- A link to a product in a message opens in the app.
- A return with a photo, a review with a photo, a message and a question: they arrive on the seller's pages, and the answer comes back.
- An order message with the app closed: a tap opens the order.
- An update, when something about it has changed: two signed builds with different numbers that talk to a throwaway shop, once with an Android before 12. Allow it, say no, cut the line in the middle; afterwards you are still signed in and the cart is there.

If links open in the browser although the shop is online: open `/.well-known/assetlinks.json` on the live shop and compare the fingerprint with the output of `apksigner verify --print-certs`.

## Where things are

| Folder in `app/src/main/kotlin/com/cartmandu/shop` | What |
| --- | --- |
| `data` | API, session, cart, orders, what the phone keeps |
| `rules` | Money, dates, Nepali calendar, addresses, choice of size and seller |
| `texts` | Texts in both languages and words for errors |
| `ui` | One folder for each part of the app; `parts` and `theme` are shared |

Most texts come from the website (`apps/web/src/i18n`). A text that only the app needs goes into `app/src/main/texts`. A rule that website and app share gets its examples in `tests/shared/shopRules.json`, which both test.

## The release key

- It is in `~/.local/share/cartmandu/android/`: `release.p12`, and `signing.properties` with its password. Both files are readable only by the owner of the computer. `CARTMANDU_ANDROID_SIGNING` names another place for `signing.properties`.
- **Keep a copy of the folder on a USB stick or in a password manager.** Without the key nobody can make an update that installs over the old app.
- Never put it into Git, a message or the hosting service. The website needs only the fingerprint, which is public.

## Order messages

Needs a Firebase project, which is free and asks for no card. Without it the app hides the switch. Only the owner can do this; it takes two files.

**For the app:**

1. Open <https://console.firebase.google.com> and sign in with the Google account that made the shop's Google sign-in.
2. Choose to create a project. At the bottom of that page take **Add Firebase to Google Cloud project** and select the project that already exists for Cartmandu. Google Analytics is optional; leave it off.
3. On the project's page select the Android icon (or **Add app**). Android package name: `com.cartmandu.shop`. Select **Register app**.
4. Select **Download google-services.json** and save it as `~/.local/share/cartmandu/android/google-services.json`. Skip the steps after that; the build does them.
5. Run `make android` again. The note about missing settings is gone.

**For the server:**

1. In the same project: **Settings**, tab **Service accounts**, **Generate new private key**, **Generate key**. A second file is downloaded.
2. Open it in a text editor and copy everything. In Railway open the web service, **Variables**, add `FIREBASE_SERVICE_ACCOUNT` and paste it as the value.
3. Delete the downloaded file. **It is a password:** never put it into Git, a chat or the app.

The server checks the key when it starts and stops with a message if it can't be used; the hosting service then keeps the old version online. In the app: Account, **Notification settings**, **Messages on this phone**.

## Continue with Google

The shop already has Google sign-in for the website. The app needs one more entry in the same Google Cloud project; without it the app hides the button.

1. Open <https://console.cloud.google.com/auth/clients>, choose the project, and select **Create client**.
2. Application type: **Android**. Package name: `com.cartmandu.shop`.
3. SHA-1 fingerprint: `73:C9:51:C3:98:CD:FF:36:6E:18:6B:7D:DA:15:D9:F8:AE:A8:D9:69`. It belongs to the release key and is not secret. Select **Create**. The app needs nothing from the page that follows.
4. In Railway set `GOOGLE_ANDROID` to `true` for the web service. `GOOGLE_CLIENT_ID` stays the website's.

It can take from five minutes to a few hours until Google knows the entry. Test it with the signed app: the test build has another id and key.

## When the shop gets a new address

1. Change `shop` in `apps/android/app/build.gradle.kts`.
2. Raise the version and release it from the old address, as above.
3. Leave the old address online until people have the new app.

`/.well-known/assetlinks.json` stays the same: it names the app, not the address.
