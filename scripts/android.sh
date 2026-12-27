#!/usr/bin/env bash
# Builds the Android app of the shop (ADR 0051, docs/android.md) and checks what is inside before
# anybody gets it. Needs JDK 21, the Android SDK and the release key.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
if [[ -z "${JAVA_HOME:-}" ]]; then
  JAVA_HOME="$(ls -d "$HOME"/jdks/jdk-21* /usr/lib/jvm/java-21-openjdk* 2>/dev/null | head -1 || true)"
fi
[[ -x "$JAVA_HOME/bin/javac" ]] || { echo "JDK 21 not found; set JAVA_HOME." >&2; exit 1; }
[[ -d "$ANDROID_HOME" ]] || { echo "Android SDK not found; set ANDROID_HOME." >&2; exit 1; }
export JAVA_HOME

cd "$ROOT/apps/android"
./gradlew --no-daemon --quiet :app:assembleRelease

APK="app/build/outputs/apk/release/app-release.apk"
TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"

# Signed with the key whose fingerprint the shop publishes? With any other, links open in the browser.
plain() { tr -d ':\n ' | tr '[:upper:]' '[:lower:]'; }
published="$(grep -oE '([0-9A-F]{2}:){31}[0-9A-F]{2}' ../web/public/.well-known/assetlinks.json | plain)"
signed="$("$TOOLS/apksigner" verify --print-certs "$APK" 2>/dev/null |
  sed -n 's/^Signer #1 certificate SHA-256 digest: //p' | plain)"
[[ "$signed" == "$published" ]] || { echo "The key is not the one the shop publishes." >&2; exit 1; }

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
# asks the buyer first), which Firebase brings while the phone sleeps; the fingerprint lock. The last
# one the app gives itself.
allowed='android.permission.(INTERNET|ACCESS_NETWORK_STATE|POST_NOTIFICATIONS|WAKE_LOCK|USE_BIOMETRIC|USE_FINGERPRINT)'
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
