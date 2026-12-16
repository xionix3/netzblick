#!/usr/bin/env bash
# Macht aus dem gebauten Netzblick.app das Paket für den Mac App Store:
# Version und Build-Nummer eintragen, Profil einbetten, für die Sandbox signieren, als .pkg verpacken.
# Aufruf: scripts/macstore.sh <Netzblick.app> <Version> <Build-Nummer> <Ziel.pkg>
# Umgebung (aus scripts/ios-signing.mjs mit PLATFORM=mac): SIGN_APP, SIGN_INSTALLER, MAC_PROFILE_FILE
set -euo pipefail
APP="$1"; VERSION="$2"; BUILD="$3"; OUT="$4"
: "${SIGN_APP:?}" "${SIGN_INSTALLER:?}" "${MAC_PROFILE_FILE:?}"
DIR="$(cd "$(dirname "$0")/../src-tauri/macstore" && pwd)"
PL="$APP/Contents/Info.plist"
pb() { /usr/libexec/PlistBuddy -c "$1" "$PL"; }
put() { pb "Set :$1 $3" 2>/dev/null || pb "Add :$1 $2 $3"; }

put CFBundleShortVersionString string "$VERSION"
put CFBundleVersion string "$BUILD"
put LSApplicationCategoryType string public.app-category.utilities
put ITSAppUsesNonExemptEncryption bool false
test "$(pb 'Print :CFBundleIdentifier')" = "at.xionix.netzblick"

cp "$MAC_PROFILE_FILE" "$APP/Contents/embedded.provisionprofile"
xattr -cr "$APP"

MAIN="$(pb 'Print :CFBundleExecutable')"
# zuerst alles im Paket außer dem Hauptprogramm (Hilfsprogramme, Bibliotheken), dann das Programm selbst
while IFS= read -r -d '' f; do
  [ "$f" = "$APP/Contents/MacOS/$MAIN" ] && continue
  file -b "$f" | grep -q 'Mach-O' || continue
  echo "Hilfsprogramm: ${f#"$APP"/}"
  codesign --force --timestamp --options runtime --sign "$SIGN_APP" --entitlements "$DIR/Helfer.plist" "$f"
done < <(find "$APP/Contents" -type f -print0)
codesign --force --timestamp --options runtime --sign "$SIGN_APP" --entitlements "$DIR/Entitlements.plist" "$APP"

codesign --verify --deep --strict --verbose=2 "$APP"
codesign -dvv "$APP" 2>&1 | grep -E 'Authority|TeamIdentifier|^Identifier' | head -n 6
codesign -d --entitlements - "$APP" 2>/dev/null | grep -c 'app-sandbox'
lipo -archs "$APP/Contents/MacOS/$MAIN"

mkdir -p "$(dirname "$OUT")"
productbuild --component "$APP" /Applications --sign "$SIGN_INSTALLER" "$OUT"
pkgutil --check-signature "$OUT" | head -n 6
ls -la "$OUT"
