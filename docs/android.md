# The Android app

The app shows the live shop on the whole screen (ADR 0049). It lives in `apps/android` and has no code of its own: one manifest, an icon, colours and the shop's address. How to install it is in the [user guide](user-guide.md#the-android-app).

## Build it

You need JDK 21, the Android SDK with platform 36, and the release key (below).

```bash
make android
```

This builds and signs the app, then checks that it is signed with the key the shop publishes, holds no local address, password or key, and asks for no permission. The result is `apps/android/app/build/Cartmandu-<version>.apk`.

Send it by a chat app, Google Drive or a cable; Gmail refuses APK files.

For a new version, raise `versionCode` by one and set `versionName` in `apps/android/app/build.gradle.kts`. Phones refuse a file whose `versionCode` is lower.

## The release key

- It is in `~/.local/share/cartmandu/android/`: `release.p12`, and `signing.properties` with its password. Both files are readable only by the owner of the computer. `CARTMANDU_ANDROID_SIGNING` names another place for `signing.properties`.
- **Keep a copy of the folder on a USB stick or in a password manager.** Without the key nobody can make an update that installs over the old app.
- Never put it into Git, a message or the hosting service. The website needs only the fingerprint, which is public.

## When the shop gets a new address

1. Change `shop` in `apps/android/app/build.gradle.kts` and the address in `res/values/strings.xml`.
2. Raise the version, run `make android`, and send the new file.
3. Leave the old address online until people have the new app.

`/.well-known/assetlinks.json` stays the same: it names the app, not the address.

## Try it without the live shop

A test build has its own id (`com.cartmandu.shop.test`), so both can be on one phone. It opens `http://localhost:5184` on the phone, which `adb` leads to a shop on your computer:

```bash
cd apps/android && ./gradlew :app:installDebug
adb reverse tcp:5184 tcp:5184
```

The address bar shows, because no website vouches for a test build. To see the app without it, switch on "Enable command line on non-rooted devices" in `chrome://flags`, then run this and restart Chrome:

```bash
adb shell "echo '_ --disable-digital-asset-link-verification-for-url=\"http://localhost:5184\"' > /data/local/tmp/chrome-command-line"
```

## What to look at before sending a new version

- Icon and start screen, no address bar, and Back: a product, the list, the start page, out of the app.
- The keyboard in search and checkout: the field stays visible, and its "next" key goes to the next field.
- Sign in, close the app completely, open it again: still signed in.
- A photo from the phone's gallery.
- Flight mode: "You're offline", and the shop comes back by itself.
- A link to a product in a message opens in the app.

If the address bar is there although the shop is online: open `/.well-known/assetlinks.json` on the live shop, compare the fingerprint with the output of `apksigner verify --print-certs`, and open the app once more. The phone may keep an old answer for a while.
