# Netzblick-Tarifliste

Strompreise österreichischer Lieferanten für Haushalte, mit Verlauf. Erzeugt vom Netzblick-Tarifcrawler
(`tarife/` im Zweig `main`), einmal am Tag. Frühere Preise stammen, wo vorhanden, aus dem Webarchiv
(Internet Archive, Wayback Machine).

- `tarife.json`: für die App. Je Tarif Zeiträume mit gleichen Preisen (`from`, `to`, brutto: `ap` Cent/kWh,
  `gp` Euro/Monat, bei Börsentarifen `ct` Aufschlag Cent/kWh brutto, `pct` Prozent auf den Börsenpreis,
  `interval` 15 oder 60 Minuten). `approx`: Der Wechsel liegt zwischen zwei Beobachtungen, der genaue Tag ist unbekannt.
- `store.json`: alles, auch wann ein Preis zuerst und zuletzt gesehen wurde, und die Quelle.
- `status.json`: Ergebnis des letzten Laufs je Lieferant.

Die Preise stammen von den öffentlichen Seiten und Preisblättern der Lieferanten. Ohne Gewähr; maßgeblich ist
immer das Preisblatt des Lieferanten.

## Tarife mit Preiszonen (`zoned`)

Tarife mit Preiszonen nach Uhrzeit (z. B. smartTIMES) stehen getrennt unter `zoned`, weil App-Versionen vor 1.16 diese Art
nicht kennen und nur `tariffs` lesen. Aufbau wie in `tariffs`, mit `kind: "zones"` und je Zeitraum:

- `zones`: `[{ "name": "Off-Peak", "ct": 30.01 }, …]` (Cent je kWh, brutto)
- `map`: 24 Zeichen, je Stunde des Tages (0–23 Uhr) die Zone als Ziffer; `mapWe` für Samstag und Sonntag, falls abweichend
- `gp`: Grundgebühr in Euro je Monat
