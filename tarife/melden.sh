#!/usr/bin/env bash
# Meldung als GitHub-Issue (Label „tarife-meldung“, dem Repo-Inhaber zugewiesen, damit GitHub benachrichtigt).
# Neue Probleme → Kommentar (Benachrichtigung); gleiche Probleme → nur Text aktualisieren; alles gut → schließen.
# Erwartet: GH_TOKEN, OUT (Ordner von melden.mjs), NUR (leer = voller Lauf), OWNER.
set -euo pipefail
N=$(cat "$OUT/anzahl.txt")
IDS=$(cat "$OUT/ids.txt")
NR=$(gh issue list --label tarife-meldung --state open --json number --jq '.[0].number // empty' 2>/dev/null || true)

if [ -n "${NUR:-}" ]; then
  # Reparatur-Lauf für einzelne Lieferanten: nur ins offene Issue schreiben
  [ -n "$NR" ] && gh issue comment "$NR" --body-file "$OUT/body.md"
  exit 0
fi

if [ "$N" -gt 0 ]; then
  if [ -z "$NR" ]; then
    gh label create tarife-meldung --color D93F0B --description "Tarif-Crawler braucht Hilfe" --force >/dev/null
    gh issue create --title "Tarif-Crawler: Lieferanten brauchen Hilfe" --label tarife-meldung --assignee "$OWNER" --body-file "$OUT/body.md"
  else
    OLD=$(gh issue view "$NR" --json body --jq .body | sed -n 's/.*tarife-meldung ids: \([^ ]*\) -->.*/\1/p' | head -1)
    gh issue edit "$NR" --body-file "$OUT/body.md" >/dev/null
    NEW=$(comm -13 <(tr ',' '\n' <<<"$OLD" | sort -u) <(tr ',' '\n' <<<"$IDS" | sort -u) | paste -sd, -)
    if [ -n "$NEW" ]; then gh issue comment "$NR" --body "Neu betroffen: $NEW (Details und Befehle oben im Issue)."; fi
  fi
elif [ -n "$NR" ]; then
  gh issue comment "$NR" --body "Alle Lieferanten laufen wieder ($(date -u +%F))."
  gh issue close "$NR"
fi
