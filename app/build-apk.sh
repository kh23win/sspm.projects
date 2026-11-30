#!/usr/bin/env bash
# Rebuild the SSPM APK with the web assets in app/www.
# Usage: app/build-apk.sh <base.apk> <keystore.jks> <out.apk>
# Env: KS_PASS (keystore password), KS_ALIAS (default: sspm)
set -euo pipefail
BASE=$(realpath "$1"); KS=$(realpath "$2"); OUT=$(realpath -m "$3")
WWW=$(cd "$(dirname "$0")/www" && pwd)
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
unzip -q "$BASE" -d "$WORK/x"
rm -rf "$WORK/x/META-INF" "$WORK/x/assets/www"
cp -r "$WWW" "$WORK/x/assets/www"
# resources.arsc must stay uncompressed
(cd "$WORK/x" && zip -q -X -0 "$WORK/u.apk" resources.arsc && zip -q -X -r "$WORK/u.apk" . -x resources.arsc)
jarsigner -keystore "$KS" -storepass "${KS_PASS:?set KS_PASS}" -sigalg SHA256withRSA -digestalg SHA-256 \
  -signedjar "$OUT" "$WORK/u.apk" "${KS_ALIAS:-sspm}" >/dev/null
jarsigner -verify "$OUT" | tail -1
