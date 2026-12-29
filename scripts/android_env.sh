# Sourced by scripts/android.sh and infra/railway/app.sh: where Java and Android's tools are, and
# whose key an app is signed with. Expects ROOT.
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
if [[ -z "${JAVA_HOME:-}" ]]; then
  JAVA_HOME="$(ls -d "$HOME"/jdks/jdk-21* /usr/lib/jvm/java-21-openjdk* 2>/dev/null | head -1 || true)"
fi
[[ -x "$JAVA_HOME/bin/javac" ]] || { echo "JDK 21 not found; set JAVA_HOME." >&2; exit 1; }
[[ -d "$ANDROID_HOME" ]] || { echo "Android SDK not found; set ANDROID_HOME." >&2; exit 1; }
export JAVA_HOME
TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"

plain() { tr -d ':\n ' | tr '[:upper:]' '[:lower:]'; }

# Signed with the key whose fingerprint the shop publishes? With any other, links open in the
# browser, and no phone accepts the app as an update.
signed_by_shop() {
  local published signed
  published="$(grep -oE '([0-9A-F]{2}:){31}[0-9A-F]{2}' "$ROOT/apps/web/public/.well-known/assetlinks.json" | plain)"
  signed="$("$TOOLS/apksigner" verify --print-certs "$1" 2>/dev/null |
    sed -n 's/^Signer #1 certificate SHA-256 digest: //p' | plain)"
  [[ "$signed" == "$published" ]] || { echo "The key is not the one the shop publishes." >&2; return 1; }
}
