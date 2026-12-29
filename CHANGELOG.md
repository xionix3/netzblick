# Änderungen

Alle nennenswerten Änderungen an Netzblick. Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/),
Versionsnummern nach [Semantic Versioning](https://semver.org/lang/de/).

## [1.22.1] – 2026-12-29

### Neu
- **Stimmen die Werte?** Bei den meisten Netzbetreibern hat das Projekt selbst keinen Zugang. Darum fragt Netzblick nach dem ersten Einlesen einmal auf der Übersicht, ob alles passt: nach „Im Portal holen“, nach einer eigenen Datei und bei Salzburg Netz. Ein Tipp genügt, bei „Nein“ sucht man den Grund aus einer Liste aus. Gesendet wird nur auf Tippen, und nur Antwort, Netzbetreiber, Adresse des Portals, Art der Datei, Version und Art des Geräts. Messwerte, Zählpunktnummer und Dateiname sind nie dabei.
- **Im Portal holen: Problem melden.** Kommt im Fenster des Portals keine Datei an oder geht das Fenster nicht auf, lässt sich mit zwei Tipps sagen, woran es lag.

## [1.22.0] – 2026-12-28

### Neu
- **Im Portal holen (Beta).** Netzblick öffnet das Portal deines Netzbetreibers in einem eigenen Fenster. Du meldest dich dort an und lädst die Datei mit deinen Werten herunter, Netzblick übernimmt sie gleich. Den Umweg über den Ordner für Downloads gibt es damit nicht mehr, auch nicht für neue Werte. Die Anmeldung geht direkt an den Netzbetreiber, Netzblick liest dein Passwort nicht, und nach dem Schließen ist die Anmeldung in diesem Fenster gelöscht. Geprüft auf allen Geräten mit einem nachgebauten Portal, aber noch nicht mit den echten, darum Beta. Von LINZ NETZ und den kleinen Netzbetreibern kennt Netzblick die Adresse des Portals nicht, dort trägt man sie einmal ein.
- **Salzburg Netz direkt verbinden (Beta).** Salzburg Netz bietet seinen Kundinnen und Kunden eine offizielle Schnittstelle an. Mit der Kundennummer und einem API-Schlüssel, den man sich im Serviceportal selbst erstellt, holt Netzblick die Viertelstundenwerte bis zu drei Jahre zurück und danach von selbst, was neu dazukommt. Ein Passwort braucht es dafür nicht. Läuft der Schlüssel ab (höchstens zwei Jahre), bleiben die Werte da, und in den Einstellungen trägt man einen neuen ein. Gebaut nach der Beschreibung des Netzbetreibers und noch mit keinem echten Zugang geprüft, darum Beta: Versteht Netzblick eine Antwort nicht, kann man ihren Aufbau ohne Inhalte schicken.
- **Datei-Import liest jetzt auch Excel.** Dateien mit den Endungen .xlsx und .xls gehen direkt, auch mit mehreren Blättern, ebenso ZIP-Archive mit solchen Dateien. So liefern zum Beispiel Netz OÖ, eww Wels, Ebner Strom, Hall AG, Stadtwerke Kufstein und KWG ihre Werte. Bisher musste man die Datei zuerst in Excel als CSV speichern.
- **Datei-Import am Computer: Datei ins Fenster ziehen.** Das geht beim ersten Import genauso wie später für neue Werte.
- **Datei-Import: sehen, was erkannt wurde.** Nach dem Import und in den Einstellungen steht je Zähler, ob es Verbrauch oder Einspeisung ist, in welchem Raster und für welchen Zeitraum. Stimmt die Richtung nicht, lässt sie sich dort umstellen.
- **Datei-Import: Erinnerung an neue Werte.** Sind die importierten Werte älter als zwei Wochen, sagt das der Ratgeber auf der Startseite. Von dort und aus der Fußzeile geht es mit einem Tipp zu den neuen.
- **Große Schrift.** Wer am Gerät eine größere Schrift eingestellt hat, bekommt sie jetzt überall, bis zum Doppelten. Am iPhone übernimmt Netzblick die Einstellung erstmals, und auf allen Geräten wachsen die Beschriftungen in den Diagrammen mit. Nichts steht mehr über den Rand oder wird abgeschnitten.
- **Einspeisung mit eigenen Kennzahlen.** Die Startseite zeigt für die PV-Anlage den besten Tag und den Anteil der Mittagsstunden, statt Grundlast und Nachtverbrauch.
- **Ersatz, wenn die Börsenpreise ausfallen.** Antwortet Energy-Charts nicht, holt Netzblick dieselben Preise direkt bei SMARD.de, der Plattform der deutschen Bundesnetzagentur: für Österreich und die Nachbarländer, auch rückwirkend für die Kosten mit dynamischem Tarif. Unten auf der Seite „Börsenpreis“ steht, woher die Preise gerade kommen.

### Geändert
- **Datei-Import: auf die Formate der Netzbetreiber abgestimmt.** Geprüft am Aufbau von Exportdateien aus 19 österreichischen Netzen und aus dem Kundenportal der TIWAG. Stehen in einer Datei Tageswerte neben Viertelstundenwerten, übernimmt Netzblick beides. Nennt eine Datei keine Richtung, erkennt Netzblick eine PV-Anlage am Tagesgang.
- **Datei-Import: der Weg zur Datei.** Für jedes Portal steht da, wo der Export steckt und wie man Viertelstundenwerte einschaltet. Verrät die Zählpunktnummer einen anderen Netzbetreiber als den gewählten, rechnet Netzblick mit dessen Netzpreisen und sagt das dazu.
- **Vergleiche nur über Tage, für die es beide Werte gibt.** Beginnen die Werte mitten im Vorjahr, hieß es bisher „viel mehr als im Vorjahr“. Jetzt zählen nur gemeinsame Tage, und ihre Zahl steht dabei.
- **Hochrechnung fürs Jahr.** Gibt es Werte vom Vorjahr, verteilt Netzblick den Verbrauch nach dessen Verlauf auf die Monate. Ohne sie rechnet es erst ab 90 Tagen hoch.
- **Aus wenigen Tagen wird nichts auf ein Jahr hochgerechnet.** Ratgeber und Geist vergleichen Tarife erst ab vier Wochen mit Werten und nennen eine Grundlast erst ab einer Woche.
- **Besser lesbar am Handy.** Die Tabelle der Werte braucht je Tag nur noch eine Zeile, auch mit mehreren Zählern. Zahl und Einheit stehen immer in derselben Zeile, und an den Achsen der Diagramme stehen glatte Zahlen.
- Schickt man den Aufbau einer nicht gelesenen Datei, bleibt auch der selbst gewählte Name des Zählers draußen.
- Sind beide Dienste nicht erreichbar oder ist das Gerät offline, steht das verständlich da, mit dem Knopf „Erneut versuchen“. Bisher hieß es beim zweiten Öffnen, für diesen Tag gebe es keine Börsenpreise.

### Behoben
- **Netzblick startet auch auf älteren iPhones und Macs.** Mit iOS 15 bis 16.3 und auf Macs mit einem älteren System als macOS 13.3 blieb nur das Logo stehen. Auf Android-Geräten mit sehr alter Web-Ansicht gingen die Auswahl des Netzbetreibers und die Einstellungen nicht auf. Ab jetzt prüft jede Änderung auch alte Geräte.
- **Datei-Import: falsch gelesene Dateien.** Wer Werte von TINETZ, Stromnetz Graz oder den Innsbrucker Kommunalbetrieben importiert hat, sollte den Import beenden und die Dateien noch einmal einlesen. Netzblick weist beim Öffnen darauf hin.
  - TINETZ: Standen die Tageswerte links, landeten sie als Viertelstundenwerte in der App und die echten Viertelstunden fehlten.
  - Stromnetz Graz: Alle Werte lagen um 15 Minuten zu spät, und Viertelstunden ohne Verbrauch fehlten.
  - Innsbrucker Kommunalbetriebe: Alle Werte lagen um 15 Minuten zu spät.
  - Vorarlberger Energienetze: Die Datei wurde gar nicht gelesen (Zeichensatz UTF-16).
  - Wiener Netze: Begann die Datei mit Tagen ohne Werte, wurde sie abgelehnt.
  - Kärnten Netz: Einspeisung landete als Verbrauch, weil die Richtung nur über der Tabelle steht.
- **Datei-Import: Lastprofile mit OBIS-Kennzahl.** Dateien mit der Spalte „OBIS“ (so liefert Salzburg Netz die Werte) liest Netzblick jetzt nach dieser Kennzahl. Bisher landete der Verbrauch als Einspeisung, weil in der Beschreibung „Restverbrauch/-einspeisung“ steht. Die Spalte mit dem Abstand zu UTC macht die Zeitumstellung eindeutig, und die gerechneten Anteile einer Energiegemeinschaft zählen nicht als Messwerte.
- **Ratgeber und Geist mit alten Zahlen.** Wer seinen Tarif geändert oder neue Werte importiert hat, bekam bis zu einen Tag lang noch Hinweise und Antworten zum alten Stand. Jetzt wird gleich neu gerechnet.
- **Zurück-Geste unter Android 16** funktioniert auch im Fenster eines Portals.
- **Datumsfelder am iPhone** standen über den Rand, dadurch ließ sich die Seite „Strompreis“ zur Seite schieben.
- **Grundlast ohne PV-Anlage.** Schwankte der Verbrauch stark, hieß es manchmal, nur ein Teil der Grundlast komme aus dem Netz. Das steht jetzt nur noch da, wenn es eine PV-Anlage gibt.
- Fehlermeldungen in Rot sind besser lesbar, und lange Meldungen am unteren Rand bleiben länger stehen.

## [1.21.3] – 2026-12-26

### Behoben
- **Steuern und Abgaben 2027.** Bisher hätte Netzblick auch 2027 mit den Abgaben von 2026 gerechnet. Ab 1. Jänner 2027 gilt für alle wieder die volle Elektrizitätsabgabe von 1,5 Cent je kWh (netto), Erneuerbaren-Förderpauschale und -Förderbeitrag sind für 2027 ausgesetzt (BGBl. I Nr. 112/2026). Die Kostenaufstellung und die Seite Strompreis sagen das jetzt dazu.
- **Abrechnung über den Jahreswechsel.** Die voraussichtliche Nachzahlung rechnet Monat für Monat mit den Preisen, die dann gelten. Vorher zählte das ganze Abrechnungsjahr mit den Preisen vom Beginn.
- **Sparen: Leistungspreis.** Die Seite zählte einen angefangenen Monat zusätzlich und zeigte dadurch mehr als die Seite Leistung. Beide zeigen jetzt denselben Betrag.
- **Kärnten, Klagenfurt, Salzburg: Jahreskosten.** „Was dich ein Jahr kostet“ rechnet den Leistungspreis ab der Umstellung mit.
- **Am Monatsersten keine leere Startseite.** Gibt es vom laufenden Monat noch keine Werte, beginnt Netzblick mit dem Vormonat. Ein leerer Zeitraum sagt gleich oben, warum nichts da ist.
- **Ausfälle verständlich gemeldet.** Sind die Sonnendaten der EU-Kommission (PVGIS) oder die Börsenpreise gerade nicht erreichbar, steht das in klaren Worten da, statt einer technischen Meldung.

### Geändert
- **Texte für alle Netzbetreiber.** Mit importierter Datei stehen Name, Preise und Quellen deines Netzes da, nicht mehr die von Netz Burgenland.
- **Leistung.** Verglichen wird mit der Pauschale des laufenden Jahres. Die Umstellungstermine je Netzbereich stehen jetzt im Bundesgesetzblatt (BGBl. II Nr. 372/2026), auch das Kleinwalsertal hat seinen eigenen Termin (1. Juli 2028).
- **Besser lesbar und bedienbar.** Kräftigere Farben für Links und kleine Texte, größere Tippflächen. Menü und Fenster lassen sich ganz mit der Tastatur bedienen, Vorleseprogramme bekommen Überschriften und Bereiche genannt. In den Diagrammen bleiben Beschriftungen auch am Rand und über Säulen lesbar.
- **iPhone, iPad und Mac:** Dialoge des Systems erscheinen auf Deutsch.

## [1.21.2] – 2026-12-22

### Neu
- **Leistung: flexible Entnahme.** Die Seite Leistung erklärt die flexible Entnahme (ein Teil der Leistung wird zweimal täglich für je zwei Stunden eingeschränkt, dafür kostet er nur 25 % des Leistungspreises) und schätzt aus deinen Monatsspitzen, ob sie für dich in Frage kommt und was sie im Jahr bringt. Regeln aus der Grundsatzverordnung der E-Control, Abschlag und Überschreitungsregel aus der Tarifverordnung 2027.

### Geändert
- **Kärnten, Klagenfurt, Salzburg: Leistungspreis schon 2027.** In diesen Netzbereichen rechnet Netzblick die Umstellung jetzt zum verordneten Termin (Kärnten und Klagenfurt 1. Juli 2027, Salzburg 1. Oktober 2027): bis dahin Pauschale, danach Leistungspreis und neuer Arbeitspreis. Die Texte nennen den jeweiligen Termin.
- **Netzentgelte 2027 laut Verordnung.** Die Netzpreise 2027 aller 14 Netzbereiche stammen jetzt aus der beschlossenen Tarifverordnung der E-Control vom 17. Dezember 2026 statt aus dem Entwurf (Netz Burgenland: 8,43 statt 8,44 Cent/kWh netto). Kärnten, Klagenfurt und Salzburg haben die verordneten Preise für das neue System; für alle anderen Bereiche bleibt der Leistungspreis ab 2028 eine Annahme aus dem Entwurf.
- **App Store und Mac App Store:** Die Pakete für die Stores von Apple enthalten keine Spendenlinks und keine Update-Suche mehr; im Mac-App-Store-Paket ist der Code für eigene Updates nicht mehr eingebaut.

## [1.21.1] – 2026-12-20

### Geändert
- **Datenschutz neu gefasst.** Die Erklärung gilt jetzt erkennbar für alle Stromnetze in Österreich (Netz Burgenland mit Anmeldung, alle anderen über die Datei), beschreibt jedes Gerät in einem eigenen Abschnitt und nennt die Stores. Sie steht auf [netzblick.at](https://netzblick.at/#datenschutz); die Seite „Info“ verlinkt dorthin.
- **Info: Karte „Datenschutz“ passt zum Modus.** Mit importierter Datei steht dort, dass die Werte am Gerät bleiben, statt eines Hinweises auf die Portale von Netz Burgenland.
- **Kontakt:** info@netzblick.at für Feedback, Berichte und Lizenzanfragen.

### Neu
- **macOS: Paket für den Mac App Store.** Dasselbe Programm in der Sandbox; der App Store aktualisiert es, im Store-Paket sucht Netzblick nicht selbst nach neuen Versionen. Der direkte Download bleibt.

## [1.21.0] – 2026-12-16

### Neu
- **macOS: signiert und von Apple beglaubigt.** Netzblick startet am Mac ohne Warnung und ohne Umweg über die Systemeinstellungen.
- **iPhone: Portal erkunden.** Das Fenster mit dem Portal gibt es jetzt auch am iPhone und iPad, mit eigenem, flüchtigem Speicher.
- **iPhone über TestFlight:** Jedes Release wird signiert und zu TestFlight hochgeladen.
- **Windows: Paket für den Microsoft Store** (MSIX). Der Store signiert und aktualisiert es; im Store-Paket sucht Netzblick nicht selbst nach neuen Versionen. Der direkte Download bleibt.

## [1.20.9] – 2026-12-15

### Neu
- **Berichte direkt senden:** „An Netzblick senden“ schickt den angezeigten Bericht aus „Portal erkunden“ und dem Datei-Import mit einem Tipp an das Projekt. Ohne Konto, ohne Absender; E-Mail, Teilen und Kopieren bleiben.

## [1.20.7] – 2026-12-15

### Neu
- **„Portal erkunden“ steht jetzt direkt im Menü**, nicht mehr nur in den Einstellungen.
- Vorbereitet: Berichte mit einem Tipp direkt an das Projekt senden („An Netzblick senden“). Der Knopf erscheint, sobald die Gegenstelle eingerichtet ist.

### Geändert
- Der Bericht heißt nach dem erkundeten Portal (etwa `netzblick-portal-prod.eda-portal.at.txt`), nicht mehr nach dem eigenen Netzbetreiber.
- Der Bericht zeigt bei Datenzeilen jede Stelle einzeln (Zeitpunkt, Wert, Status) und lässt Auswahlwerte wie `groupBy: day` lesbar. Gelernt aus dem ersten Bericht zum EDA-Portal.

## [1.20.6] – 2026-12-15

### Neu
- **Portal erkunden für jedes Portal:** Im Dialog wählt man jetzt, welches Portal: das des Netzbetreibers, bei Netz Burgenland auch das Kundenportal, das **EDA-Portal** oder „Andere Adresse“ für jedes weitere Portal mit Stromdaten.

## [1.20.5] – 2026-12-12

### Neu
- **Portal erkunden mit mehreren Portalen:** Hat ein Netzbetreiber zwei Portale (etwa eines für Messwerte und eines für Verträge, Rechnungen oder Freigaben), erkundet man nach dem ersten mit „Weiteres Portal erkunden“ auch das zweite. Beides landet in einem Bericht. Bei Netz Burgenland ist das Kundenportal schon eingetragen.

## [1.20.4] – 2026-12-12

### Geändert
- **Portal erkunden:** Abrufe mit gleicher Adresse, aber anderem Register oder anderem Zeitraster (Tag, Monat, Jahr) stehen jetzt einzeln im Bericht. Bisher war nur der erste zu sehen. Bei wiederholten Abrufen zählt die Antwort mit Inhalt, nicht eine leere Liste.
- Der Datei-Import liest die CSV-Exporte aus dem Smart-Meter-Portal von Netz Burgenland (Viertelstunden- und Tageswerte). Geprüft am Aufbau aus dem ersten echten Bericht.

## [1.20.3] – 2026-12-12

### Geändert
- **Portal erkunden, besserer Bericht:** Schnittstellen stehen zuerst. Öffentliche Konfigurationsdateien des Portals (ohne Anmeldung abgerufen) zeigen ihre Adressen und Kennungen, etwa die Anmeldeseite. Sprachdateien werden nur gezählt, fremde Zähldienste wie Google Analytics nur mit Namen genannt. Neu sind die Ansichten, die man im Portal öffnet, und Eingabefelder außerhalb von Formularen.
- Wird der Bericht zu lang für einen Chat, kürzt Netzblick zuerst die öffentlichen Dateien und rät dazu, ihn als Datei zu schicken.

## [1.20.2] – 2026-12-12

### Geändert
- Die Bibliotheken der lokalen KI laden jetzt auch auf Geräten mit Speicherseiten von 16 KB. Google Play verlangt das für die Veröffentlichung in der Produktion. Jeder Build prüft das jetzt selbst.

## [1.20.1] – 2026-12-10

### Geändert
- **Berichte direkt weitergeben:** Den Bericht aus „Portal erkunden“ sieht man vollständig und gibt ihn mit einem Tipp weiter. „Per E-Mail senden“ öffnet das E-Mail-Programm mit Empfänger und Bericht, „Teilen“ schickt ihn über jede andere App (zum Beispiel WhatsApp), „Kopieren“ legt ihn in die Zwischenablage. Am Desktop speichert und kopiert „Per E-Mail senden“ den Bericht und öffnet die vorbereitete E-Mail.
- Auch der Aufbau einer nicht gelesenen Datei lässt sich in der App teilen.

## [1.20.0] – 2026-12-10

### Neu
- **Portal erkunden:** Wer bei einem anderen Netzbetreiber ist, kann helfen, ihn anzubinden. Netzblick öffnet das Portal des Netzbetreibers in einem eigenen Fenster, man meldet sich dort selbst an und sieht sich seinen Verbrauch an. Netzblick notiert dabei, wie das Portal seine Daten liefert: Adressen, Feldnamen, Art der Werte, die Folge der Seiten bei der Anmeldung und den Kopf exportierter Dateien. Messwerte, Zählpunktnummern, Namen, Passwörter und Tokens werden schon im Fenster des Portals ersetzt. Den Bericht sieht man, bevor man ihn per E-Mail sendet. Danach ist die Anmeldung in diesem Fenster wieder gelöscht. Android und Desktop.
- **Netzentgelte aller 14 Netzbereiche:** Beim Datei-Import rechnet Netzblick mit den Preisen des gewählten Netzbereichs statt mit Netz Burgenland. 2026 aus der SNE-V 2018, Novelle 2026 (BGBl. II Nr. 305/2025), 2027 und der Leistungspreis aus dem Entwurf der SNE-T-V 2027, jeweils Netznutzung, Nieder-Arbeitspreis, unterbrechbar und Netzverlust. Kleine Netzbetreiber gehören zum Netzbereich ihres Bundeslands.

### Geändert
- Der Hinweis auf „Kosten“, „Sparen“, „Leistung“ und „Strompreis“ nennt jetzt den Netzbereich und die Quelle der Preise. Bei Kärnten, Salzburg und dem Kleinwalsertal weist er darauf hin, dass der Leistungspreis dort zu einem anderen Termin beginnt, Netzblick die Umstellung aber noch zum 1. Jänner 2028 rechnet.

## [1.19.0] – 2026-12-10

### Neu
- **Datei-Import für alle anderen Netzbetreiber:** Wer nicht bei Netz Burgenland ist, wählt seinen Netzbetreiber und startet mit der CSV-Datei aus dessen Portal. Netzblick erkennt Trennzeichen, Kopfzeile, Datum und Uhrzeit (auch „von/bis“, Zeitpunkt am Ende des Intervalls, neueste Zeile zuerst, Zeitumstellung), Verbrauch und Einspeisung, kWh, Wh und kW, Viertelstunden-, Stunden- und Tageswerte, mehrere Zählpunkte und reine Zählerstände. Die Werte bleiben auf dem Gerät.
- Weitere Dateien ergänzen die Werte (Einstellungen, „Importierte Dateien“), auch für einen zweiten Zähler. „Import beenden“ löscht sie wieder.
- Liest Netzblick eine Datei nicht, zeigt es den **Aufbau der Datei ohne Inhalte** (Buchstaben und Ziffern ersetzt) und bietet an, ihn per E-Mail zu schicken. Erst ansehen, dann selbst senden.
- **Feedback geben:** im Menü ganz unten und in den Einstellungen. Eigener Text, auf Wunsch mit Version und Art des Geräts, geht als E-Mail an geister-it. Keine Messwerte, kein Zählpunkt, keine Zugangsdaten.
- Bei den Netzbetreibern mit Datei-Import steht der Link zum jeweiligen Portal und ein Aufruf, beim Testen der direkten Anmeldung zu helfen.

### Geändert
- Beim Datei-Import zeigt das Menü nur, was ohne die Portale von Netz Burgenland geht. Auf „Kosten“, „Sparen“, „Leistung“ und „Strompreis“ steht der Hinweis, dass Netzentgelte und Abgaben noch mit den Werten von Netz Burgenland gerechnet sind.

## [1.18.0] – 2026-12-08

### Geändert
- **Der Geist hält sich zurück:** Die Erklärung oben auf jeder Seite kommt nicht mehr von selbst. Wer unten auf den Geist tippt, bekommt sie als erste Nachricht, mit dem nächsten Schritt als Knopf, und kann gleich weiterfragen.
- Auf Wunsch gibt es die Erklärung weiter oben auf jeder Seite: Einstellungen, „Erklärung vom Geist oben auf jeder Seite“. Die Einstellung ist jetzt aus, solange man sie nicht einschaltet.
- **Ersteinrichtung:** Bei einer neuen Installation bietet Netzblick mit der Wahl der Ansicht einen Rundgang an: Der Geist erklärt jede Seite einmal, beim ersten Öffnen. Das Häkchen lässt sich gleich wegnehmen, und in jeder Erklärung steht „Keine Erklärungen mehr“.
- In der Erklärung steht nur noch der nächste Schritt und „Verstanden“; „Frag den Geist“ ist der Knopf unten.

### Behoben
- „Neu in Netzblick“ zeigte seit 1.11.0 bei jeder neuen Version eine veraltete Liste. Sie nennt jetzt, was seit 1.15 dazugekommen ist.

### Intern
- Demo-Link mit `&erststart=1` zeigt die Ersteinrichtung.

## [1.17.0] – 2026-12-05

### Neu
- **Grundlast mit PV-Anlage:** Netzblick misst die Grundlast dann nachts zwischen 0 und 5 Uhr. Bisher zählte die niedrigste Stunde des ganzen Tages, und die liegt mit PV mittags, wenn die Sonne den Verbrauch deckt: heraus kamen ein paar Watt. Erkannt wird das am Einspeisezähler oder am Muster in den Werten (tagsüber fast null, nachts deutlich mehr), also auch bei einem Balkonkraftwerk.
- **Stunden selbst wählen:** unter „Zeit ändern“ bei der Grundlast auf der Seite Sparen: Automatisch, Ganzer Tag oder eigene Stunden, zum Beispiel 2 bis 3 Uhr, auch über Mitternacht. Ratgeber, Geist und die Kennzahl Grundlast in der Übersicht rechnen damit.
- Mit PV steht bei der Grundlast, wie viel davon im Jahr aus dem Netz kommt. Kosten und „Jedes Watt weniger spart“ rechnen nur mit diesem Teil.
- Kommt auch nachts fast nichts aus dem Netz (Speicher), sagt Netzblick dazu, dass sich die Grundlast aus den Zählerwerten nicht bestimmen lässt.

### Behoben
- Im Tarifvergleich stand unter der Tabelle „null“, wenn es im Netz höchstens acht Tarife gab.
- Wurde eine Seite neu aufgebaut, während ein Diagramm mit vielen Werten noch zeichnete, meldete das Diagramm im Hintergrund einen Fehler. Der ausstehende Zeichenschritt wird jetzt vorher abgebrochen.

## [1.16.1] – 2026-12-04

### Behoben
- Ein aus der Tarifliste gewählter Tarif mit Preiszonen rechnete in der Übersicht erst nach dem nächsten Laden mit den Monatspreisen der Liste. Jetzt sofort nach dem Speichern.
- Speichern eines Tarifs bleibt nicht mehr hängen, wenn die Übersicht im Hintergrund nicht neu gezeichnet werden kann.

## [1.16.0] – 2026-12-04

### Neu
- **Tarife mit Preiszonen nach Uhrzeit:** neue Tarifart neben Fixpreis und dynamisch, mit zwei oder drei Zonen (z. B. smartTIMES mit Off-Peak, Shoulder und Peak, oder ein Tag-/Nachttarif). Je Zone Name und Preis, die Stunden ordnest du in einem Raster per Tippen zu; auf Wunsch gelten am Samstag und Sonntag andere Zeiten. Für deinen aktuellen Tarif, frühere Tarife und eigene Angebote im Vergleich.
- Netzblick rechnet jede Viertelstunde mit dem Preis ihrer Zone. Wo nur Tageswerte vorliegen, mit dem Mittel der Zonen (steht dann dabei).
- **smartENERGY smartTIMES und smartNIGHT in der Tarifliste**, mit den Monatspreisen und den Zonen-Stunden je Jahr. Aus der Liste gewählt, übernimmt Netzblick die Preise jeden Monat von selbst; änderst du etwas von Hand, gelten deine Werte.
- **„Deine Preiszonen heute“** auf der Seite Strompreis: welche Zone gerade gilt und bis wann, der Tag als Streifen, und wie sich dein Verbrauch der letzten 30 Tage auf die Zonen verteilt.
- In der Kostenaufstellung steht der Verbrauch je Zone; der Tarifvergleich rechnet Zonentarife mit deinen Viertelstundenwerten durch.

### Behoben
- Nach einer Suche im Webarchiv fehlten in der Tarifliste die Einspeisetarife bis zum nächsten Lauf.

## [1.15.1] – 2026-12-03

### Neu
- **Preise inkl. oder exkl. USt eingeben:** Umschalter bei deinem Stromlieferanten, bei früheren Tarifen und eigenen Angeboten. Netzblick rechnet um und speichert brutto.
- **Neukundenrabatt im 1. Jahr:** eigenes Feld für den Rabatt (z. B. 6 ct); den Preis im 1. Jahr rechnet Netzblick aus und verwendet ihn zwölf Monate ab „Gilt seit“.
- **Einspeisung auch in der einfachen Ansicht:** Menüpunkt immer sichtbar; dort die besten Einspeisetarife im Netzgebiet und „Alle Tarife anzeigen“. Ohne PV-Anlage steht ganz oben deutlich, warum es nichts einzustellen gibt.
- **Mehr Einspeisetarife:** Burgenland Energie SET1 2.0 für Gewerbe, EVN Mega, HOFER GRÜNSTROM, eFriends, W.E.B, X-POWR, smartENERGY, Kelag Sonnenplus Smart, VERBUND, TIWAG, IKB, Energie Ried, E-Werk Gösting, Stadtwerke Kapfenberg und Amstetten, AAE, Gutmann, Drei, go green, Lidl, Unsere Wasserkraft. Wo die Formel aus einem Vergleich stammt, steht das dabei.
- Über dem Vergleich steht, bei welchem Abnehmer du am meisten bekommen hättest.

### Behoben
- Tarifliste: VERBUND V-Strom ÖSTERREICH hatte für Oktober und November den Neukundenrabatt nicht und ab Mitte Oktober den alten Preis.

## [1.15.0] – 2026-12-03

### Neu
- **Einspeisetarife im Vergleich** (Seite Einspeisung): OeMAG-Marktpreis und die Einspeisetarife von Burgenland Energie, Wien Energie, EVN, Energie AG, Energie Steiermark, aWATTar, Salzburg AG, LINZ AG und vkw, jeder mit seiner Preisformel und deinen echten Viertelstundenwerten der letzten 12 Monate durchgerechnet, zu den Bedingungen von heute. Sortiert nach Erlös, mit Unterschied zu deinem Tarif, Grundgebühren abgezogen. Filter „nur ohne Stromvertrag“ und „auch außerhalb deines Netzgebiets“.
- Je Tarif Details: Formel, zuletzt bekannter Preis, Bedingungen, Gebiet, deine Monate, Link zum Preisblatt, und **„Als meinen Einspeisetarif eintragen“**. Netzblick rechnet deinen Erlös dann mit den echten Monatswerten weiter.
- **Marktwerte der letzten Monate:** OeMAG-Marktpreis, Referenzmarktwert PV (E-Control) und ÖSPI Monat Base (Energieagentur), täglich vom Tarif-Crawler gelesen, mit Verlauf. Der Crawler prüft die Formeln gegen die veröffentlichten Preise der Abnehmer.
- Ohne PV-Anlage zeigt die Seite die Einspeisetarife mit ihrem aktuellen Preis.
- **Darstellung mit Symbolen im Menü:** Wie System, Hell, Dunkel; auch in den Einstellungen mit Symbolen.

## [1.14.1] – 2026-12-03

### Geändert
- **Einstellungen** sehen jetzt aus wie die anderen Seiten: je Thema eine Karte mit Überschrift und kurzer Erklärung (Ansicht und Darstellung, Namen der Zählpunkte, Geist und Ratgeber, KI-Chat, Kosten), auf Computer, Android und iPhone gleich.
- Unten ist Platz für den Geist-Knopf, er verdeckt keine Inhalte mehr.

## [1.14.0] – 2026-12-03

### Neu
- **Frag den Geist im Menü:** eigene Seite zum Plaudern mit dem Geist, mit früheren Gesprächen zum Wieder-Aufrufen, „Neues Gespräch“ und Löschen (einzeln oder alle). Die Gespräche bleiben nur auf dem Gerät; Abmelden löscht sie mit.
- **Geist-Knopf unten rechts** wie auf einer Website, am Handy und am Computer. Am Computer öffnet er ein kleines Chat-Fenster (mit „Neu“ und „Alle“), am Handy das Chat-Blatt. Abschaltbar auf der Seite „Frag den Geist“ oder in den Einstellungen; dann gibt es den Geist nur über das Menü.
- Mit KI-Chat plaudert der Geist auch über andere Themen und lenkt dann zurück auf Strom und Sparen. Ohne KI sagt der Daten-Chat ehrlich, wenn eine Frage nicht zu deinen Daten passt.

### Geändert
- **Einstellungen** sind eine eigene Seite wie alle anderen Menüpunkte statt eines Fensters; Namen der Zählpunkte werden beim Verlassen des Felds gespeichert.
- Der Sparcheck wird nach dem Öffnen nicht mehr automatisch angeboten; er steht im Ratgeber.

## [1.13.4] – 2026-12-03

### Geändert
- **KI-Chat am Handy:** Beim ersten Start bietet der Geist den KI-Chat an („Der Geist kann mehr“), mit Hinweis auf Größe, Download im Hintergrund und, im Mobilfunknetz, der Empfehlung, besser im WLAN zu laden. Wer „Später“ wählt, findet im Ratgeber den Knopf „KI-Chat einrichten“ (bzw. „KI-Download fortsetzen“), bis das Modell geladen ist.

## [1.13.3] – 2026-12-03

### Geändert
- **KI am Computer ohne Umweg:** Das Sprachmodell lädt beim Start automatisch im Hintergrund, der KI-Chat ist am Computer gleich eingeschaltet. Pausieren und Fortsetzen über die Leiste unten; wer pausiert oder das Modell entfernt, wird nicht wieder automatisch beladen.
- **Breite Bildschirme:** Der Ratgeber steht über die volle Breite unter den Kennzahlen, die Hinweise nebeneinander, statt in einer schmalen Spalte neben leerem Platz.
- **KI-Bereich aufgeräumt:** keine doppelte Überschrift, Knöpfe in normaler Größe, die Beschreibung ist immer sichtbar.

### Behoben
- **Fenster unter Windows:** Netzblick passt das Fenster an den sichtbaren Bereich ohne Taskleiste an, auch wenn eine früher gespeicherte Größe zu groß war. Fenster unten (z. B. der KI-Chat) wurden sonst abgeschnitten.

## [1.13.2] – 2026-12-03

### Behoben
- **Ältere Geräte:** 1.13.1 hätte Google Play nur noch auf 64-Bit-Geräten angeboten. Jetzt läuft Netzblick wieder auf allen bisherigen Geräten; auf 32-Bit-Geräten antwortet der Daten-Chat, den KI-Chat gibt es dort nicht.

### Geändert
- **Modellwechsel bei wenig Platz:** Reicht der freie Speicher nicht für das bisherige und das neue Sprachmodell, entfernt Netzblick zuerst das bisherige und lädt dann das neue. Bis dahin antwortet der Daten-Chat.

## [1.13.1] – 2026-12-03

### Geändert
- **KI-Modell im Hintergrund laden:** Der Download läuft im Hintergrund weiter, auf Android ab Version 14 auch bei geschlossener App. Fortschritt in einer kleinen Leiste unten und in der Benachrichtigung, mit „Pausieren“ und „Fortsetzen“; geladene Teile bleiben erhalten. Ist das Modell fertig und geprüft, meldet sich der Geist („Der Geist ist bereit“) und der KI-Chat ist an.
- **Austauschbares Modell:** Jede Modellversion hat ihre eigene Datei. Kommt mit einem Update ein neues Sprachmodell, antwortet das bisherige weiter, bis das neue geladen ist; danach wird das alte entfernt.

## [1.13.0] – 2026-12-03

### Neu
- **Ratgeber:** Hinweise aus deinen eigenen Daten auf der Startseite: Tarifwechsel mit Ersparnis, auslaufender Neukundenpreis, hohe Grundlast, Leistungsspitzen vor dem Leistungspreis, dynamischer Tarif, PV. Dosierbar in den Einstellungen (Aus, Nur Wichtiges, Normal, Alles); auf dem Handy auf Wunsch mit Benachrichtigung, höchstens einmal pro Woche (Nur Wichtiges: einmal im Monat) und 30 Tage vor Ende des Neukundenpreises. Gerechnet wird auf dem Gerät.
- **Helfer:** Sparcheck führt in sieben Schritten durch Tarif, Grundlast, Spitzen, Tarifvergleich, dynamischen Tarif und PV und endet mit deinen Vorschlägen (beim ersten Start angeboten, sonst im Ratgeber). Oben auf jeder Seite eine kurze Erklärung mit dem nächsten Schritt, je Seite mit „Verstanden“ ausblendbar und in den Einstellungen abschaltbar.
- **Der Geist:** Der Helfer hat ein Gesicht, den Geist aus dem geister-it-Logo. Er begleitet Ratgeber, Sparcheck, Seitenhilfe und Chat.
- **Frag den Geist (Daten-Chat):** Fragen in eigenen Worten zu deinen geladenen Daten: „Wie viel im Oktober?“, „Was hat mein Strom dieses Jahr gekostet?“, „Wann war meine höchste Spitze letzte Woche?“, „Wann brauche ich am meisten Strom?“, „Wo kann ich sparen?“, Einspeisung, Grundlast, Tarif. Antworten mit Vergleich zum Zeitraum davor und Sprung zur passenden Seite. Läuft auf jedem Gerät.
- **KI-Chat, lokal:** Auf Android-Geräten ab 8 GB Arbeitsspeicher und am Computer plaudert der Geist auf Wunsch frei, erklärt deine Zahlen und gibt Tipps. Dafür lädt Netzblick einmalig ein Sprachmodell (Gemma 3 4B von Google, etwa 2,4 GB, geprüft per Prüfsumme); gerechnet wird nur auf dem Gerät, Fragen und Daten verlassen es nicht. Die Zahlen liefert weiter Netzblick, die KI formuliert. Ein- und ausschaltbar, Modell jederzeit entfernbar; „Antwort melden“ unter jeder KI-Antwort. Auf älteren Geräten antwortet der Daten-Chat.
- **Einfache Ansicht:** Ratgeber zeigt nur den wichtigsten Hinweis, der Sparcheck hat vier Schritte, jede Seitenerklärung kommt nur einmal.

### Behoben
- Ein Fenster, das direkt nach dem Schließen eines anderen aufging, verschwand gleich wieder.
- Der Knopf „Sparcheck starten“ im Ratgeber war ohne lesbare Schrift.

## [1.12.2] – 2026-12-03

### Geändert
- **Desktop-Updates ohne Klick:** Windows und Linux (AppImage) installieren eine neue Version beim Start im Hintergrund und starten neu. Abschaltbar unter Info („Neue Versionen beim Start automatisch installieren“); klappt es nicht, kommt das Fenster mit „Jetzt aktualisieren“.

## [1.12.1] – 2026-12-02

### Geändert
- **Neukundenrabatte:** Tarife mit Rabatt im ersten Jahr (z. B. VERBUND 12 statt 18 ct, Gratistage, Prozent-Rabatte) rechnet der Tarifvergleich jetzt fürs erste Jahr ein; darunter steht, was der Tarif ab dem zweiten Jahr kostet.
- **Eigener Tarif:** Neues Feld „Im 1. Jahr (Neukundenpreis)“. Übernimmst du einen Tarif aus der Liste, ist es schon ausgefüllt. Netzblick rechnet ab Vertragsbeginn zwölf Monate mit diesem Preis, danach mit dem regulären.

### Behoben
- **Desktop-Updates:** Windows und Linux aktualisieren sich im Programm selbst, auch wenn der Build für macOS ausfällt.

## [1.12.0] – 2026-12-02

### Neu
- **Alle Netzbetreiber Österreichs:** Neben den großen Netzen stehen jetzt auch über 100 Stadtwerke und kleine Netzbetreiber in der Liste, mit Suche. Angebunden ist weiterhin Netz Burgenland; die anderen kommen später dazu.
- **Energiegemeinschaft in der Nähe:** Auf „Sparen“ ein Link zur Plattform „Strom verbindet“ mit der Postleitzahl deines Zählpunkts; mit PV-Anlage direkt zum Teilen des Überschusses.

### Geändert
- **Tarifliste:** 57 Lieferanten mit rund 130 aktuellen Tarifen aus ganz Österreich, je nach Netzgebiet; Stadtwerke mit eigenem Liefergebiet erscheinen nur dort. Hinweise wie Preisgarantie, Neukundenrabatt oder befristeter Bonus stehen beim Tarif, gelistet ist der reguläre Preis.

## [1.11.1] – 2026-12-02

### Geändert
- **Widget holt selbst:** Etwa alle 4 Stunden (mit Internet) holt das Widget die Werte im Hintergrund, auch ohne die App zu öffnen. Voraussetzung ist „Angemeldet bleiben“; die Zugangsdaten bleiben verschlüsselt im Gerät.

## [1.11.0] – 2026-12-02

### Neu
- **Sparen:** neue Seite mit deinen Viertelstundenwerten der letzten 12 Monate.
  - **Grundlast:** was dein Haushalt ständig braucht, in Watt, was das im Jahr kostet, und wie sich die Grundlast über die Monate verändert.
  - **Spitzen über 10 kW:** wie oft, an welchen Tagen und zu welcher Uhrzeit (Wochentag × Stunde), die höchsten Viertelstunden und was der Leistungspreis ab 2028 damit kosten würde.
  - **Tarifvergleich:** was dein Verbrauch bei anderen Tarifen gekostet hätte, mit echten Viertelstunden und Börsenpreisen. Eigene Angebote lassen sich eintragen.
  - **Günstige Stunden:** mit dynamischem Tarif die günstigsten 1 bis 4 Stunden heute und morgen, mit Erinnerung.
- **Tarifliste:** Tarife der Lieferanten in deinem Netz, mit Preisverlauf, gelesen von deren Seiten und Preisblättern (eigener Tarif-Crawler, täglich). Unter Strompreis wählst du deinen Tarif oder einen früheren aus der Liste; der Tarifvergleich zeigt die Neukundentarife.
- **PV-Rechner:** Lohnt sich eine PV-Anlage? Mit deinem Verbrauch und den Sonnendaten von PVGIS (EU) für deine Region: Ertrag, Eigenverbrauch, Unabhängigkeit, Amortisation, mit und ohne Speicher. Mit vorhandener Anlage rechnet er einen Speicher mit deiner echten Einspeisung durch.
- **Jahresabrechnung voraussichtlich:** Nachzahlung oder Guthaben als Hinweis auf der Startseite und unter Sparen und Abrechnung.
- **Widget** für den Startbildschirm (Android): Verbrauch gestern und im Monat, höchste Viertelstunde.
- **Erinnerung** an günstige Zeitfenster auch auf der Seite Börsenpreis.
- In der einfachen Ansicht steht beim 10-kW-Balken, zu welcher Uhrzeit die Spitzen meist auftreten.

## [1.10.1] – 2026-11-29

### Neu
- **Leistung in der einfachen Ansicht:** Das Leistungsdiagramm mit der 10-kW-Linie wie in der ausführlichen Ansicht, darunter je Zählpunkt ein Balken mit der höchsten Viertelstunde und der 10-kW-Grenze und ein Satz dazu, was ab Jänner 2028 über 10 kW mehr kostet.
- **Schalter „Hinweise anzeigen“:** Im Menü unten und in den Einstellungen. Ausgeschaltet verschwinden Erklärtexte und Zusatzinfos unter den Überschriften; Werte, Ladeanzeigen und Warnungen bleiben.
- **Menüpunkt Einspeisung:** Einspeisetarif und Erlös haben eine eigene Seite (vorher unter Strompreis). In der einfachen Ansicht erscheint sie nur mit PV-Anlage.
- **Energiegemeinschaft je Gemeinschaft:** Für jede EEG und BEG ist Platz für „aus der Gemeinschaft bezogen“ und „an die Gemeinschaft abgegeben“, mit Anteil an Verbrauch und Einspeisung. Die Mengen liefert nur das EDA-Portal; bis Netzblick es anbindet, sind die Felder ausgegraut.

### Behoben
- Diagramme: Der Hinweiskasten beim Antippen oder Überfahren blieb stehen, wenn man danach woanders hintippte, scrollte oder die Seite wechselte (vor allem auf dem Handy). Er verschwindet jetzt.

### Geändert
- Nimmt ein Zählpunkt in beiden Richtungen an derselben Gemeinschaft teil, steht er dort nur einmal, mit „Bezug und Einspeisung“.

## [1.10.0] – 2026-11-29

### Neu
- **Einfache Ansicht:** Nur Verbrauch und Kosten für Tag, Woche, Monat und Jahr, dazu Strompreis, Abrechnung, Störung und Kontakt. Vergleiche, Filter, Leistung, Börsenpreis, Kennzahlen, Tabellen, Anlagen und Energiegemeinschaft gibt es in der ausführlichen Ansicht. Umschalten im Menü unten oder in den Einstellungen; bei einer neuen Installation fragt Netzblick beim ersten Start. Wer Netzblick schon nutzt, bleibt bei der ausführlichen Ansicht.

### Behoben
- Ältere Jahre (z. B. 2023 und 2024) wurden nicht vollständig angezeigt, obwohl die Leistungsgrafik Daten hatte. Wenn die Tageswerte des Portals später beginnen oder Lücken haben, ergänzt Netzblick sie jetzt aus den Viertelstundenwerten und umgekehrt. Lückenhafte ältere Zeiträume fragt Netzblick nach 6 Stunden neu ab statt erst nach 30 Tagen.

## [1.9.0] – 2026-11-29

### Neu
- **Netzbetreiber wählen:** Beim ersten Start wählst du deinen Netzbetreiber. Angebunden ist Netz Burgenland; die anderen österreichischen Netzbetreiber stehen grau in der Liste und kommen später dazu.
- **Frühere Tarife:** Für jeden früheren Stromtarif trägst du ein, ab wann er galt, den Lieferanten und den Preis. Netzblick rechnet jeden Zeitraum mit dem damals gültigen Preis, auch bei einem Wechsel unter dem Jahr. Beim aktuellen Tarif gibt es dafür das Feld „Gilt seit“.
- **Einspeisung:** Mit PV-Anlage trägst du deinen Einspeisetarif ein, fest oder nach Börsenpreis, auch frühere. Die Übersicht zeigt bei „Einspeisung“ deinen Erlös, die Seite Strompreis den Erlös der letzten 12 Monate.
- Energiegemeinschaft: Das EDA-Portal ist als künftige Datenquelle vorgemerkt.

### Geändert
- **Leistungspreis erst ab Jänner 2028:** Laut Verordnungsentwurf der E-Control vom 19.11.2026 stellt Netz Burgenland am 1. Jänner 2028 um, nicht schon 2027. 2027 rechnet Netzblick mit der Übergangspauschale (82,80 € netto im Jahr, Messentgelt inklusive, Arbeitspreis 8,44 ct, Niedertarife 6,75 ct laut Entwurf der Tarifverordnung 2027).

## [1.8.9] – 2026-11-24

### Behoben
- Android: Die randlose Anzeige aus 1.8.8 ist wieder zurückgenommen. Damit sahen die Ränder oben und unten falsch aus, und beim Anmelden schob die Tastatur das Formular aus dem Bild. Die App verhält sich wieder wie in 1.8.7.

## [1.8.8] – 2026-11-24

### Geändert
- Android: Die App läuft jetzt auf allen Android-Versionen randlos (Inhalt hinter Status- und Navigationsleiste, mit passenden Abständen), nicht erst ab Android 15. Damit sieht sie überall gleich aus.

## [1.8.7] – 2026-11-24

### Geändert
- **Neue Lizenz: alle Rechte vorbehalten.** Der Quellcode bleibt öffentlich einsehbar, kopieren, weitergeben oder eigene Fassungen veröffentlichen ist aber nur mit Zustimmung von geister-it erlaubt. Versionen bis 1.8.6 bleiben unter der MIT-Lizenz.
- Android gibt es nur noch über Google Play. APK und App-Bundle liegen nicht mehr öffentlich auf GitHub, sondern in einem privaten Entwurf; auch die Debug-APK der Prüfläufe wird nicht mehr abgelegt.
- Desktop-Programm: „Kaffee spendieren“ jetzt auch über PayPal.

## [1.8.6] – 2026-11-24

### Geändert
- Desktop-Programm: sucht bei jedem Start nach einer neuen Version, auch schon vor der Anmeldung (bisher einmal am Tag nach der Anmeldung). Ist gerade ein anderes Fenster offen, kommt der Hinweis danach.

## [1.8.5] – 2026-11-24

### Neu
- Desktop-Programm: „Kaffee spendieren“ in der Seitenleiste und unter Info (über GitHub Sponsors). In der Android-App gibt es das nicht, weil Google Play Links zu Zahlungen außerhalb von Play nicht erlaubt.

### Geändert
- Android: Der Hinweis auf das Desktop-Programm nennt keine GitHub-Adresse mehr.
- Info im Desktop-Programm: Datenschutz-Hinweis nennt den Schlüsselbund des Computers statt des Android-Schlüsselspeichers.

## [1.8.4] – 2026-11-24

### Neu
- Desktop-Programm: Das Fenster „Neue Version“ zeigt jetzt auch, was sich geändert hat. Diese Version ist zugleich die erste, die sich über „Jetzt aktualisieren“ von 1.8.3 aus selbst installiert.

## [1.8.3] – 2026-11-24

### Neu
- **Updates im Desktop-Programm sind aktiv.** Bei einer neuen Version zeigt Netzblick „Jetzt aktualisieren“, lädt sie, prüft die Signatur (eigener Schlüssel von geister-it), installiert und startet neu. Windows, macOS und Linux (AppImage). Diese Version selbst musst du noch einmal von Hand installieren.

## [1.8.2] – 2026-11-24

### Neu
- **Desktop-Programm aktualisiert sich selbst** (sobald der Update-Schlüssel eingerichtet ist): Bei einer neuen Version lädt Netzblick sie auf Knopfdruck, prüft die Signatur, installiert und startet neu. Unter Info gibt es „Nach neuer Version suchen“. Ohne Schlüssel und beim .deb-Paket bleibt es beim Link zur Download-Seite.

### Geändert
- Strompreis: Das Feld „Lieferant“ ist wieder mit dem Lieferanten aus dem Kundenportal vorbelegt (seit 1.5.0 stand er nur als Hinweis darunter).
- Strompreis: „Stromanschluss“ statt „Zähler“, mit Erklärung, was Drehstrom und Wechselstrom bedeuten und wie viel das Messentgelt ausmacht.

## [1.8.1] – 2026-11-24

### Neu
- **Zoomen in den Diagrammen.** Verbrauch, Leistung und Börsenpreis haben bei vielen Werten einen Regler unter dem Diagramm (auch am Handy). Mit Maus oder Touchpad zusätzlich Strg + Mausrad bzw. zwei Finger spreizen, Umschalt + Mausrad zum Verschieben, Doppelklick setzt zurück. Die Achsenbeschriftung passt sich dem Ausschnitt an (Tage, Stunden).
- Desktop-Programm: Strg + Plus/Minus/0 vergrößert, verkleinert oder setzt die ganze Ansicht zurück.

### Geändert
- Große Bildschirme: Die Kennzahlen stehen als Leiste unter Summe und Diagramm, das Diagramm ist so hoch wie die Summe daneben. Keine leere Fläche mehr unter dem Diagramm, und auf sehr breiten Bildschirmen nutzt die Ansicht mehr Breite.
- Desktop-Programm: Das Fenster passt beim ersten Start zum Bildschirm (auf kleinen Bildschirmen maximiert) und bekommt gleich den Fokus, damit Mausrad und Tastatur sofort scrollen.

## [1.8.0] – 2026-11-23

### Neu
- **Netzblick für Windows, macOS und Linux.** Dieselbe Oberfläche und dieselben Funktionen wie die App, als eigenes Programm. Die Anfragen gehen wie am Handy direkt vom Computer an Netz Burgenland, ohne Server dazwischen. Zugangsdaten liegen bei „Angemeldet bleiben“ im Schlüsselbund des Systems. Exporte speichert das Programm über den gewohnten Speichern-Dialog, Links öffnen im Browser.
- Downloads im Release: Installer für Windows, DMG für macOS (Apple Silicon und Intel), AppImage und DEB-Paket für Linux. Die Dateien entstehen auf GitHub aus dem öffentlichen Quellcode, mit Herkunftsnachweis (Attestation) und Prüfsummen. Anleitung zur Warnmeldung beim ersten Start im README.
- Das Programm sieht einmal am Tag auf GitHub nach einer neuen Version und weist darauf hin.

### Geändert
- Datenschutzerklärung um das Desktop-Programm ergänzt.

## [1.7.2] – 2026-11-20

### Geändert
- **Amtliche Quellen und Hinweis**, gefordert von Google Play für Behördeninformationen: Die Seiten „Info“ und „Kosten“ verlinken die Originalquellen der Netzentgelte (Systemnutzungsentgelte-Verordnung im RIS, E-Control), der Abgaben (Bundesministerium für Finanzen, Bundesministerium für Wirtschaft, Energie und Tourismus) und der Börsenpreise (SMARD.de der Bundesnetzagentur). Dazu der Hinweis, dass Netzblick keine Behörde vertritt, auch auf der Anmeldeseite und bei den Börsenpreisen.
- Die Seite „Info“ nennt statt des Namens nur noch geister-it.

## [1.7.1] – 2026-11-18

### Geändert
- **Paketname jetzt `at.xionix.netzblick`** (vorher `at.netzblick.app`), passend zur App in der Play Console. Wer Netzblick als APK von GitHub installiert hat, bekommt damit eine neue App: die alte bitte deinstallieren und sich in der neuen einmal neu anmelden.

## [1.7.0] – 2026-11-18

### Neu
- **Startbildschirm** mit dem Logo von geister-it. Auch die Seite „Info“ zeigt das Logo und verlinkt www.geister-it.at.
- **Börsenpreis:** Der Tag lässt sich zwischen Viertelstunden und Stunden umschalten. Die Wahl bleibt gespeichert; die günstigsten und teuersten Zeiten folgen dem Raster. Bei einem Stundentarif zeigt „Dein Preis“ immer Stunden.
- README: Knopf „Kaffee spendieren“ über GitHub Sponsors, dazu der Sponsor-Knopf auf der Seite des Repositorys. In der App gibt es bewusst keinen Spendenlink (Zahlungsrichtlinie von Google Play).

## [1.6.1] – 2026-11-18

### Geändert
- Seite „Info“: Datenschutz-Abschnitt nennt jetzt auch die Börsenpreise (Energy-Charts) und verlinkt die vollständige Datenschutzerklärung.

## [1.6.0] – 2026-11-18

### Neu
- **Seite „Börsenpreis“** im Menü mit den Day-Ahead-Preisen EPEX Spot Österreich:
  - jeder Tag seit Oktober 2018, heute und ab etwa 13 Uhr auch morgen; Säulen je Viertelstunde, blau günstiger und rot teurer als der Tagesschnitt
  - Durchschnitt, günstigste und teuerste Viertelstunde, Preis jetzt, negative Preise
  - die günstigsten und teuersten 1, 2, 3 und 4 Stunden am Stück, heute ab jetzt
  - **Wo ist es günstiger?** Tagesschnitt in Österreich und den Nachbarländern Deutschland, Schweiz, Tschechien, Ungarn, Slowenien und Norditalien, als Diagramm und Tabelle
  - **Wann ist es meist günstig?** Teppich mit jedem Tag Stunde für Stunde und typischer Tagesverlauf für Werktage und Wochenende, über 7 Tage bis 12 Monate
  - mit dynamischem Tarif wahlweise dein Endpreis mit Aufschlag und USt
- Seite „Strompreis“: Schaltfläche „Alle Börsenpreise“.

### Geändert
- Bremst der Dienst für Börsenpreise, wartet Netzblick die angegebene Zeit und versucht es dann erneut, statt 15 Minuten zu pausieren.

## [1.5.0] – 2026-11-18

### Neu
- **Dynamischer Stromtarif:** Auf der Seite „Strompreis“ zwischen Fixpreis und dynamisch wählen. Dynamisch: Börsenpreis EPEX Spot Österreich plus Aufschlag in Cent und/oder Prozent (wie bei den Anbietern auf den Betrag des Börsenpreises), Grundgebühr, Preis je Viertelstunde oder Stunde. Vorlagen für aWATTar HOURLY, smartENERGY smartCONTROL, VERBUND V-Strom Spot und oekostrom oekoSpot+; alle Werte änderbar.
- Die Börsenpreise holt Netzblick von Energy-Charts (Fraunhofer ISE, Daten Bundesnetzagentur/SMARD, CC BY 4.0): seit Oktober 2025 in Viertelstunden, davor in Stunden. Fehlende Monate kommen in einer einzigen Abfrage und bleiben im Gerät gespeichert.
- **Dein Strompreis heute und morgen:** Energiepreis jetzt, Tagesschnitt, günstigste zwei Stunden heute und morgen, Diagramm.
- Alle Kosten (Übersicht, Seite „Kosten“, Jahreskosten, Abrechnung) rechnen den dynamischen Tarif mit; in der Aufstellung stehen der mittlere Börsenpreis und der mittlere Energiepreis.
- Grundgebühr auf Wunsch nur einmal für die Adresse statt je Zählpunkt (z. B. aWATTar).

### Behoben
- Das Feld „Lieferant“ ist nicht mehr mit dem Lieferanten aus dem Kundenportal vorbelegt (z. B. VERBUND). Der dort gemeldete Lieferant steht nur noch als Hinweis darunter.

## [1.4.0] – 2026-11-18

### Neu
- **Seite „Kosten“** im Menü, für die letzten 12 Monate oder ein Kalenderjahr:
  - Summe mit Anteilen von Energie, Netz und Abgaben; Kosten je kWh, pro Monat und pro Tag; was der Niedertarif gespart hat
  - Diagramm Monat für Monat, gestapelt nach Energie, Netz Burgenland, Steuern und Abgaben
  - Kosten je Zählpunkt mit eigenem Netztarif (z. B. unterbrechbare Wärmepumpe)
  - vollständige Aufstellung und Tabelle aller Monate, als CSV teilbar (jeder Zählpunkt einzeln)
  - gerechnet Monat für Monat aus Viertelstundenwerten, die Niedertarife also genau
- Übersicht: Schaltfläche „Alle Kosten“ in der Kostenaufstellung.

### Geändert
- Kostenaufstellung von Übersicht und Seite „Kosten“ aus einem gemeinsamen Baustein (`src/costview.js`).

## [1.3.1] – 2026-11-18

### Geändert
- **Leistung als eigenes Diagramm** direkt unter dem Verbrauch, immer sichtbar. Der Umschalter kWh/kW entfällt. Tag, Woche und Monat zeigen die Viertelstunden in kW, Jahr und Gesamt die höchste Viertelstunde je Monat. Die 10-kW-Linie schaltest du oben rechts im Diagramm ein und aus.

### Behoben
- Kommen die Daten aus dem Kundenportal erst nach der ersten Anzeige, rechnet die Übersicht jetzt sofort neu. Vorher galt für einen unterbrechbaren Zählpunkt (z. B. Wärmepumpe) bis zum nächsten Zeitraumwechsel der Haushaltstarif.

## [1.3.0] – 2026-11-18

### Neu
- **Leistungsansicht:** Über dem Diagramm zwischen „kWh“ und „kW“ umschalten. In kW zeigt Netzblick die mittlere Leistung jeder Viertelstunde, auch für einen ganzen Monat; in Jahr und Gesamt die höchste Viertelstunde je Monat. Die höchste Spitze ist markiert.
- **10-kW-Linie** zum Ein- und Ausblenden: Ab 2027 wird für den Anteil der Monatsspitze über 10 kW ein höherer Leistungspreis fällig. Unter dem Diagramm steht je Zählpunkt die höchste Viertelstunde und wie oft sie über 10 kW lag.
- **Seite „Leistung“:** Monatsspitzen der letzten 13 Monate je Zählpunkt, Monate über 10 kW, Spitze im laufenden Monat, Leistungspreis pro Jahr, Netzkosten 2026 gegen ab 2027, Rechenweg, Tipps und Quellen.
- **Kosten ab 2027** nach dem Entwurf der Tarifverordnung (E-Control, 29.10.2026), Netzbereich Burgenland: Leistungspreis 3,40 € je kW und Monat bis 10 kW, 5,10 € darüber (netto), Arbeitspreis 6,60 ct, Niedertarif 5,28 ct, Winter-Niedertarif ab 1.10.2027 (23–5 Uhr). Pauschale und Messentgelt entfallen. Unterbrechbare Zählpunkte ohne Leistungspreis.

### Geändert
- Spitzenleistung bei mehreren Zählpunkten: der höchste einzelne Zählpunkt, weil der Leistungspreis je Zählpunkt gilt.
- Demo-Daten mit gelegentlichem Laden des E-Autos mit 11 kW.

## [1.2.0] – 2026-11-18

### Neu
- **Strompreis und Kosten:** Arbeitspreis und Grundpreis des Lieferanten eintragen (auch je Zählpunkt, z. B. für eine Wärmepumpe). Netzkosten rechnet Netzblick selbst nach dem Preisblatt von Netz Burgenland 2025/2026, samt Sommer-Niedertarif (1.4.–30.9., 10–16 Uhr) aus den Viertelstundenwerten, Pauschale und Messentgelt. Dazu Elektrizitätsabgabe, Erneuerbaren-Förderpauschale und -Förderbeitrag sowie 20 % USt.
- **Kostenaufstellung** in der Übersicht: Energie, Netz Burgenland, Steuern und Abgaben mit Anteilsbalken; Kosten pro Tag und Hochrechnung auf den Zeitraum.
- **Was dich ein Jahr kostet:** aus den Messwerten der letzten 12 Monate mit den aktuellen Preisen.
- **Erinnerung an Rabatt- oder Bindungsende:** Benachrichtigung am Handy, Hinweis in der Übersicht, Kalendereintrag (.ics), Link zum Tarifkalkulator der E-Control.
- **Seite „Energiegemeinschaft“:** alle Teilnahmen aus dem Kundenportal mit Art der Gemeinschaft, Gemeinschafts-ID, Marktpartner, Richtung, Aufteilung (dynamisch/statisch), Status, Teilnahmefaktor je Zählpunkt und Verlauf.
- **Seite „Störung“:** Störungsdienst und Stromnotruf direkt anrufen, Hinweise vor dem Anruf, Störungskarte, Online-Meldung.
- **Seite „Kontakt“:** Kundentelefon, E-Mail, Kontaktformular, Servicezentren mit Karte, Themen-Links.
- Netztarif je Zählpunkt aus dem Kundenportal (Haushalt oder unterbrechbar) fließt in die Kosten ein.

### Geändert
- Abrechnungsjahr: Hochrechnung immer mit den 12 Monaten davor; Zwischenabrechnungen (z. B. „Oktober 2026 bis Oktober 2026“) werden erkannt.
- Der bisherige Gesamtpreis in den Einstellungen gilt weiter, bis ein Lieferantenpreis eingetragen ist.
- Menü in Gruppen: Verbrauch, Strompreis, Abrechnung · Anlagen, Energiegemeinschaft · Störung, Kontakt · Konto, Einstellungen, Info.
- `npm run build` und `npm run sync` installieren fehlende Pakete selbst (z. B. nach einem `git pull` mit neuer Abhängigkeit).
- `aktualisieren.cmd`: unter Windows mit einem Doppelklick auf den neuesten Stand.
- Releases entstehen automatisch, sobald eine neue Version in `package.json` auf `main` ankommt (Tag weiterhin möglich).
- Projektbeschreibung neu, auf Deutsch (README.md) und Englisch (README.en.md), mit eigenen Bildern (`scripts/readme-images.mjs`).

## [1.1.1] – 2026-11-18

### Behoben
- Auf Handys mit hoher Statusleiste war die Kopfzeile mit Menü, Zählpunktwahl und Neu-laden-Knopf verdeckt. Dadurch waren Menü, Mehrfachauswahl und die Seiten zum Kundenportal nicht erreichbar.
- Standard-Versionsnummer im Android-Projekt war ungültig; der Build in Android Studio und in der CI brach ab.

### Neu
- Einmaliger Hinweis „Neu in Netzblick 1.1“ mit den wichtigsten Neuerungen und einem Knopf zum Menü.

### Geändert
- `proguard-android-optimize.txt` statt `proguard-android.txt` (Hinweis von Android Studio).
- npm 12: esbuild darf sein Installationsskript ausführen (`allowScripts`).

## [1.1.0] – 2026-11-17

### Neu
- **Kundenportal von Netz Burgenland eingebunden.** Beide Portale nutzen dieselbe Anmeldung, darum reicht normalerweise der Smart-Meter-Zugang. Wer im Kundenportal ein anderes Konto hat, trägt es bei der Anmeldung oder unter „Konto“ ein.
- **Seite „Anlagen“:** Zählpunktnummer (kopierbar), Adresse, Zählernummer, Gerät, Zählerstand, Messwerte seit, Netzebene, Lastprofil, Lieferant, Vertragsbeginn, letzte Abrechnung, Energiegemeinschaft.
- **Seite „Abrechnung“:** laufendes Abrechnungsjahr aus den Smart-Meter-Werten mit Hochrechnung (nach dem Verlauf des Vorjahres), Vergleich gemessen gegen abgerechnet, Kosten gegen Teilbeträge, abgerechnete Jahresverbräuche, Rechnungen und Teilbeträge. Externe Rechnungssteller werden erkannt.
- **Seite „Konto“** mit dem Status beider Portale, Wahl des Zugangs zum Kundenportal und Abmelden; **Seite „Info“** mit Marke, Version, Kontakt, Datenschutz und Lizenzen.
- **Menü:** auf dem Handy als Schublade (Knopf oder Wischen vom linken Rand), auf dem Tablet fest am Rand.
- **Mehrfachauswahl der Zählpunkte:** in der Diagrammlegende ein- und ausblenden, im Filter und in der Zählpunktwahl („nur dieser“). Farben bleiben je Zählpunkt gleich.
- **Diagrammart umschaltbar:** Balken, Linien (Zählpunkte einzeln), Fläche (gestapelt) und Kreis mit Aufteilung nach Zählpunkt, Tageszeit oder Werktag/Wochenende samt Tabelle. Die Wahl wird je Auflösung gemerkt.
- Eigener Zeitraum „Seit der letzten Abrechnung“.
- Tablet- und Querformat-Layout: Summe und Kennzahlen neben dem Diagramm, Analysen zweispaltig.
- Animiertes Markenzeichen beim Start, im Menü und auf der Info-Seite.

### Geändert
- Zählpunkte heißen ohne eigenen Namen jetzt nach ihrer Zählpunktnummer (wie im Smart-Meter-Portal), in engen Stellen gekürzt (AT0090…12345678).
- Einstellungen und Abmelden sind ins Menü gewandert.

## [1.0.0] – 2026-11-17

Erste Version.

### Neu
- Anmeldung mit dem Zugang zum Verbrauchsdatenportal von Netz Burgenland, optional verschlüsselt gespeichert (Android Keystore), automatische Neuanmeldung nach Ablauf der Sitzung.
- Zeiträume Tag, Woche, Monat, Jahr, Gesamt und eigener Zeitraum; Blättern per Pfeil oder Wischen.
- Vergleich mit Vorperiode oder Vorjahr („bis zum gleichen Zeitpunkt“), Hochrechnung und Kostenschätzung.
- Diagramme: Leistungskurve (15 min), Tages-, Monats- und Jahresbalken; Lastgang-Teppich, typischer Tagesverlauf, Wochentage, Jahreskalender, Jahre im Vergleich.
- Kennzahlen: Ø pro Tag, Spitzenleistung, Grundlast, Nachtanteil, Ø Leistung, Kosten pro Tag.
- Filter nach Wochentagen und Tageszeit.
- Mehrere Zählpunkte einzeln oder gestapelt, eigene Namen.
- Zählerstand als Rollenzählwerk.
- Wertetabelle und CSV-Export.
- Kennzeichnung von Ersatz-, vorläufigen und fehlenden Werten.
- Offline-Anzeige zuletzt geladener Werte, Dunkelmodus, Demo-Modus.

[Unveröffentlicht]: https://github.com/xionix3/netzblick/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/xionix3/netzblick/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/xionix3/netzblick/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/xionix3/netzblick/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/xionix3/netzblick/releases/tag/v1.0.0
