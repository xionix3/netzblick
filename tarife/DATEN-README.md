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
