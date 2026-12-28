#!/usr/bin/env bash
# Verpackt das gebaute Programm wie für den Mac App Store und startet es: in der Sandbox, mit denselben Rechten
# (src-tauri/macstore/Entitlements.plist). Es fehlen nur die beiden Kennungen, die ein Zertifikat von Apple brauchen.
set -euo pipefail
APP="${RUNNER_TEMP:-/tmp}/Netzblick.app"
RIGHTS="${RUNNER_TEMP:-/tmp}/rechte.plist"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS"
cp "$1" "$APP/Contents/MacOS/netzblick"
PL="$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Add :CFBundleIdentifier string at.xionix.netzblick' -c 'Add :CFBundleExecutable string netzblick' \
  -c 'Add :CFBundleName string Netzblick' -c 'Add :CFBundlePackageType string APPL' -c 'Add :CFBundleVersion string 1' \
  -c 'Add :CFBundleShortVersionString string 1.0.0' -c 'Add :NSAppTransportSecurity dict' \
  -c 'Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool true' "$PL" > /dev/null # das Testportal spricht unverschlüsselt
cp src-tauri/macstore/Entitlements.plist "$RIGHTS"
/usr/libexec/PlistBuddy -c 'Delete :com.apple.application-identifier' -c 'Delete :com.apple.developer.team-identifier' "$RIGHTS"
codesign --force --sign - --entitlements "$RIGHTS" "$APP"
codesign -d --entitlements - "$APP" 2>/dev/null | grep -c 'app-sandbox'
"$APP/Contents/MacOS/netzblick" &
PID=$!
sleep 10
# Nachweis: nur in der Sandbox legt macOS diesen Ordner an
ls -d "$HOME/Library/Containers/at.xionix.netzblick" || { echo 'läuft nicht in der Sandbox'; exit 1; }
wait $PID
