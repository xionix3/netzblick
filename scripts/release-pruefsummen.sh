#!/usr/bin/env bash
# Prüfsummen und Update-Beschreibung (latest.json) für ein Release; erwartet GH_TOKEN, GH_REPO, TAG.
# latest.json enthält jede Plattform, deren signierte Datei schon am Release hängt; fehlt eine (z. B. macOS noch nicht
# gebaut), aktualisieren sich die anderen trotzdem. Ein späterer Lauf ergänzt sie.
set -euo pipefail
mkdir files && cd files
gh release download "$TAG" --pattern '*' --skip-existing
rm -f SHA256SUMS.txt latest.json
# Update-Beschreibung für das Programm (nur wenn signierte Update-Dateien da sind)
if ls *.sig >/dev/null 2>&1; then
  # Was ist neu: der Teil der Release-Beschreibung vor den Installationshinweisen
  export NOTES="$(gh release view "$TAG" --json body --jq .body || true)"
  python3 - <<'PY'
import json, os, datetime, re
tag = os.environ["TAG"]; v = tag.lstrip("v")
body = os.environ.get("NOTES", "").split("\n### Android")[0]
body = re.sub(r"\*\*|`", "", body).replace("### ", "").strip()
notes = body[:900].rsplit("\n", 1)[0] if len(body) > 900 else body
base = f"https://github.com/{os.environ['GH_REPO']}/releases/download/{tag}/"
files = {
    "windows-x86_64": f"Netzblick-{v}-Windows-Setup.exe",
    "darwin-aarch64": f"Netzblick-{v}-macOS.app.tar.gz",
    "darwin-x86_64": f"Netzblick-{v}-macOS.app.tar.gz",
    "linux-x86_64": f"Netzblick-{v}-Linux-x86_64.AppImage",
}
platforms = {}
for key, name in files.items():
    if os.path.exists(name + ".sig"):
        platforms[key] = {"signature": open(name + ".sig").read().strip(), "url": base + name}
doc = {"version": v, "notes": notes or f"Netzblick {v}", "pub_date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "platforms": platforms}
json.dump(doc, open("latest.json", "w"), indent=2)
print(json.dumps(doc, indent=2)[:2000])
PY
  gh release upload "$TAG" latest.json --clobber
fi
sha256sum * > SHA256SUMS.txt
cat SHA256SUMS.txt
gh release upload "$TAG" SHA256SUMS.txt --clobber
