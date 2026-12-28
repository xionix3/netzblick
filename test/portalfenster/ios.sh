#!/usr/bin/env bash
# Startet die Test-App im iPhone-Simulator. Er teilt sich das Netz mit dem Rechner und erreicht das Testportal direkt.
set -e
APP="$1"
xcrun simctl install booted "$APP"
(sleep 25; xcrun simctl io booted screenshot "${BILD:-/tmp/portalfenster.png}") &
exec xcrun simctl launch --console-pty booted at.xionix.netzblick
