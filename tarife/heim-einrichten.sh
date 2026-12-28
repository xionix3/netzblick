#!/usr/bin/env bash
# Richtet auf dem Webserver von netzblick.at (Debian mit Nginx und systemd) den täglichen Abruf für tarife/heim.mjs ein:
# ein eigenes Konto ohne Anmeldung, ein Timer um 03:40 UTC und die Adresse /tarife-heim.json. Es gibt keinen Schlüssel und
# keinen Zugang von außen, der Rechner holt sich alles selbst. Als root ausführen; ein zweites Mal schadet nicht.
# Rückgängig machen: heim-einrichten.sh --entfernen
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

KONTO=nbtarife
ORDNER=/srv/nbtarife
SEITE="${SEITE:-/etc/nginx/sites-available/netzblick}"
ZUSATZ=/etc/nginx/netzblick.d
ADRESSE=/tarife-heim.json

sag() { printf '%s\n' "$*"; }
ende() { sag "Abgebrochen: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || ende "Bitte als root ausführen."

if [ "${1:-}" = --entfernen ]; then
  systemctl disable --now nb-tarife.timer 2>/dev/null || true
  rm -f /etc/systemd/system/nb-tarife.service /etc/systemd/system/nb-tarife.timer /usr/local/bin/nb-tarife "$ZUSATZ/tarife.conf"
  systemctl daemon-reload
  if [ -f "$SEITE" ]; then sed -i '\#include /etc/nginx/netzblick\.d/\*\.conf;#d' "$SEITE"; fi
  rmdir "$ZUSATZ" 2>/dev/null || true
  nginx -t -q && systemctl reload nginx
  if id "$KONTO" >/dev/null 2>&1; then userdel -r "$KONTO" 2>/dev/null || true; fi
  sag "Entfernt. Node bleibt installiert."
  exit 0
fi

[ -f "$SEITE" ] || ende "Die Nginx-Datei $SEITE gibt es hier nicht. Ist das der Webserver von netzblick.at?"

sag "1/4 Programme"
fehlt=""
for p in node:nodejs git:git curl:curl; do command -v "${p%%:*}" >/dev/null || fehlt="$fehlt ${p##*:}"; done
if [ -n "$fehlt" ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  # shellcheck disable=SC2086
  apt-get install -y -qq --no-install-recommends ca-certificates $fehlt >/dev/null
fi
[ "$(node -p 'parseInt(process.versions.node)')" -ge 20 ] || ende "Node $(node --version) ist zu alt, nötig ist Version 20."

sag "2/4 Konto und täglicher Lauf"
id "$KONTO" >/dev/null 2>&1 || useradd --system --user-group --home-dir "$ORDNER" --no-create-home --shell /usr/sbin/nologin "$KONTO"
install -d -o "$KONTO" -g "$KONTO" -m 0755 "$ORDNER" "$ORDNER/ausgabe"

cat > /usr/local/bin/nb-tarife <<'SKRIPT'
#!/usr/bin/env bash
# Neuesten Tarif-Leser holen (öffentliches Repository, nur lesend) und die Preise schreiben
set -euo pipefail
cd /srv/nbtarife
if [ -d code/.git ]; then
  git -C code fetch -q --depth=1 origin main
  git -C code reset -q --hard FETCH_HEAD
else
  rm -rf code
  git clone -q --depth=1 --filter=blob:none --sparse https://github.com/xionix3/netzblick code
  git -C code sparse-checkout set tarife
fi
exec node code/tarife/heim.mjs /srv/nbtarife/ausgabe/tarife-heim.json
SKRIPT
chmod 0755 /usr/local/bin/nb-tarife

cat > /etc/systemd/system/nb-tarife.service <<'DIENST'
[Unit]
Description=Netzblick: Strompreise lesen, die GitHub nicht erreicht
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=nbtarife
ExecStart=/usr/local/bin/nb-tarife
NoNewPrivileges=yes
MemoryMax=300M
Nice=10
TimeoutStartSec=15min
DIENST
cat > /etc/systemd/system/nb-tarife.timer <<'TIMER'
[Unit]
Description=Netzblick: Strompreise einmal am Tag lesen

[Timer]
OnCalendar=*-*-* 03:40:00 UTC
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
TIMER
systemctl daemon-reload
systemctl enable -q --now nb-tarife.timer

sag "3/4 Adresse $ADRESSE"
install -d -m 0755 "$ZUSATZ"
cat > "$ZUSATZ/tarife.conf" <<NGINX
location = $ADRESSE {
    alias $ORDNER/ausgabe/tarife-heim.json;
    add_header Cache-Control "no-cache";
}
NGINX
geaendert=nein
if ! grep -q 'include /etc/nginx/netzblick\.d/\*\.conf;' "$SEITE"; then
  cp -a "$SEITE" "$SEITE.vor-tarife"
  geaendert=ja
  sed -i '0,/^[[:space:]]*server[[:space:]]*{/s##&\n    include /etc/nginx/netzblick.d/*.conf;#' "$SEITE"
fi
if ! nginx -t -q; then
  if [ "$geaendert" = ja ]; then mv "$SEITE.vor-tarife" "$SEITE"; fi
  rm -f "$ZUSATZ/tarife.conf"
  ende "Nginx nimmt die Änderung nicht an, der alte Stand ist zurück. Die Website läuft weiter."
fi
systemctl reload nginx

sag "4/4 Erster Lauf (dauert bis zu einer Minute)"
gelesen=ja
beginn=$(date '+%F %T')
systemctl start nb-tarife.service 2>/dev/null || gelesen=nein
journalctl -u nb-tarife.service --since "$beginn" --no-pager -o cat | grep -E '^(✔|✖|fatal|Error)' || true
if ! curl -fsS -m 10 -H 'Host: netzblick.at' "http://127.0.0.1$ADRESSE" >/dev/null; then
  ende "Die Datei ist unter $ADRESSE nicht erreichbar. Schau in: journalctl -u nb-tarife -n 30"
fi
if [ "$gelesen" = ja ]; then
  sag "Fertig. Ab jetzt liest dieser Rechner die Preise jeden Morgen. Zu sehen: https://netzblick.at$ADRESSE"
else
  sag "Eingerichtet, aber nicht alle Lieferanten haben geantwortet (siehe oben). Der Timer versucht es jeden Morgen wieder."
  exit 2
fi
