#!/usr/bin/env bash
# Baut aus dem fertigen Windows-Programm (Tauri, target/release) das Paket für den Microsoft Store.
# Aufruf (Windows, Git Bash): bash scripts/msix.sh <Version X.Y.Z> <Zieldatei.msix>
# Das Paket ist nicht signiert: der Store signiert es bei der Einreichung. Zum Testen am eigenen PC
# lässt es sich nur im Entwicklermodus mit selbst erstelltem Zertifikat installieren.
set -euo pipefail
V="$1"; OUT="$2"
REL="${REL:-src-tauri/target/release}" # test/portalfenster/msix.ps1 verpackt damit den Entwicklungsstand
DIR="$(mktemp -d)"
cp "$REL/netzblick.exe" "$DIR/"
# KI-Programme liegen nach dem Build neben dem Programm
for f in netzblick-ki.exe netzblick-ki-compat.exe; do [ -f "$REL/$f" ] && cp "$REL/$f" "$DIR/"; done
mkdir "$DIR/Assets"
cp src-tauri/msix/Assets/*.png "$DIR/Assets/"
sed "s/Version=\"VERSION\"/Version=\"$V.0\"/" src-tauri/msix/AppxManifest.xml > "$DIR/AppxManifest.xml"
grep -q "Version=\"$V.0\"" "$DIR/AppxManifest.xml"

KIT="$(ls -d "/c/Program Files (x86)/Windows Kits/10/bin/10."*/x64 | sort -V | tail -1)"
echo "Windows SDK: $KIT"
W="$(cygpath -w "$DIR")"
# Bildvarianten (Größen, ohne Kachel) brauchen ein Verzeichnis der Ressourcen
(cd "$DIR" && MSYS_NO_PATHCONV=1 "$KIT/makepri.exe" createconfig /cf "$W\\priconfig.xml" /dq de-DE /o)
# ohne Aufteilung nach Bildgröße: alle Varianten in ein Verzeichnis (sonst entstehen resources.scale-200.pri usw.,
# die nur in einem Paket-Bündel wirken)
perl -0pi -e 's/<packaging>.*?<\/packaging>//s' "$DIR/priconfig.xml"
! grep -q '<packaging>' "$DIR/priconfig.xml"
(cd "$DIR" && MSYS_NO_PATHCONV=1 "$KIT/makepri.exe" new /pr "$W" /cf "$W\\priconfig.xml" /of "$W\\resources.pri" /o)
rm -f "$DIR/priconfig.xml"
[ "$(ls "$DIR"/*.pri | wc -l)" = 1 ]
ls -la "$DIR"
mkdir -p "$(dirname "$OUT")"
MSYS_NO_PATHCONV=1 "$KIT/makeappx.exe" pack /d "$W" /p "$(cygpath -w "$OUT")" /o
ls -la "$OUT"
