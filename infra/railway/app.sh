#!/usr/bin/env bash
# Puts the newest Android app among the live shop's files, where older ones fetch it to update
# themselves (ADR 0053). Usage: app.sh FOLDER. Stops when the app is missing or not the right one:
# the shop must not speak of a version that nobody can get.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
source "$ROOT/scripts/android_env.sh"
folder=$1

newest="$(sed -n 's/^ *app_newest_version: int = \([0-9]*\).*/\1/p' "$ROOT/apps/api/app/core/config.py")"
version="$(sed -n 's/^ *versionName = "\(.*\)"/\1/p' "$ROOT/apps/android/app/build.gradle.kts")"
apk="${CARTMANDU_APK:-$ROOT/apps/android/app/build/Cartmandu-$version.apk}"
[[ -s "$apk" ]] || { echo "No app at $apk. Run make android first." >&2; exit 1; }

about="$("$TOOLS/aapt2" dump badging "$apk" | sed -n '/^package:/p')"
name="$(sed -n "s/^package: name='\([^']*\)'.*/\1/p" <<<"$about")"
number="$(sed -n "s/.* versionCode='\([0-9]*\)'.*/\1/p" <<<"$about")"
[[ "$name" == com.cartmandu.shop ]] || { echo "This is $name, not the shop's app." >&2; exit 1; }
[[ "$number" == "$newest" ]] || {
  echo "The app has number $number, but the shop names $newest as the newest (app_newest_version)." >&2
  exit 1
}
signed_by_shop "$apk"

mkdir -p "$folder/downloads"
cp "$apk" "$folder/downloads/cartmandu-$number.apk"
