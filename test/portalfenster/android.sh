#!/usr/bin/env bash
# Startet die Test-App im laufenden Emulator. Das Testportal läuft auf dem Rechner, der Emulator erreicht es über adb reverse.
set -e
APK="${1:-android/app/build/outputs/apk/debug/app-debug.apk}"
adb wait-for-device
for p in 8765 8766; do adb reverse "tcp:$p" "tcp:$p"; done
adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true
adb install -r -t "$APK" # -t: für einen einzelnen Prozessor gebaut, gilt als Testpaket
adb logcat -c
adb shell am start -W -n at.xionix.netzblick/.MainActivity
# Bild vom Fenster, solange der Test läuft
(until [ -f /tmp/netzblick-portal-offen ]; do sleep 1; done; sleep 20; adb exec-out screencap -p > "${BILD:-/tmp/portalfenster.png}") &
# zweimal kurz hintereinander: von der Übersicht zur Anmeldung, von dort hinaus
(until [ -f /tmp/netzblick-zurueck ]; do sleep 1; done; for i in 1 2 3; do adb shell 'input keyevent 4; sleep 0.3; input keyevent 4'; sleep 3; done) &
exec adb logcat -v time Capacitor:D Capacitor/Console:D AndroidRuntime:E chromium:I PortalScout:D '*:S'
