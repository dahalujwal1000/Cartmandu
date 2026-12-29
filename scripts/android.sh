#!/usr/bin/env bash
# Builds the Android app of the shop (ADR 0051, docs/android.md) and checks what is inside before
# anybody gets it. Needs JDK 21, the Android SDK and the release key.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/scripts/android_env.sh"

cd "$ROOT/apps/android"
./gradlew --no-daemon --quiet :app:assembleRelease

APK="app/build/outputs/apk/release/app-release.apk"
signed_by_shop "$APK"

# Everybody can open an app and read it. Nothing of this computer or of the server belongs inside.
inside="$(mktemp -d)"
trap 'rm -rf "$inside"' EXIT
unzip -q "$APK" -d "$inside"
"$TOOLS/aapt2" dump strings "$APK" >"$inside/strings.txt"
if grep -rlaiE 'localhost:|127\.0\.0\.1|192\.168\.|postgres|jwt_secret|storePassword|BEGIN [A-Z ]*PRIVATE KEY' "$inside"; then
  echo "The app holds a local address or a secret; see the files above." >&2
  exit 1
fi

# Every permission is one more thing that a buyer has to trust: the internet; order messages (Android
# asks the buyer first), which Firebase brings while the phone sleeps; the fingerprint lock; new
# versions of this app (the owner has to allow it, ADR 0053). The last one the app gives itself.
allowed='android.permission.(INTERNET|ACCESS_NETWORK_STATE|POST_NOTIFICATIONS|WAKE_LOCK|USE_BIOMETRIC|USE_FINGERPRINT'
allowed+='|REQUEST_INSTALL_PACKAGES|UPDATE_PACKAGES_WITHOUT_USER_ACTION)'
allowed+='|com.google.android.c2dm.permission.RECEIVE|com.cartmandu.shop.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
asked="$("$TOOLS/aapt2" dump permissions "$APK" | sed -n "s/^uses-permission: name='\([^']*\)'.*/\1/p")"
if grep -vxE "$allowed" <<<"$asked"; then
  echo "The app asks for a permission that is not in the list above; see docs/android.md." >&2
  exit 1
fi

[[ -f "$(dirname "${CARTMANDU_ANDROID_SIGNING:-$HOME/.local/share/cartmandu/android/x}")/google-services.json" ]] ||
  echo "Note: without Firebase's settings the app offers no order messages; see docs/android.md."

version="$("$TOOLS/aapt2" dump badging "$APK" | sed -n "s/^package:.* versionName='\([^']*\)'.*/\1/p")"
cp "$APK" "app/build/Cartmandu-$version.apk"
echo "Ready: apps/android/app/build/Cartmandu-$version.apk ($(du -h "$APK" | cut -f1))"
