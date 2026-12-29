<div align="center">

**Deutsch** | [English](README.en.md)

<img src="docs/readme/banner-de.png" alt="Netzblick: Deinen Stromverbrauch im Blick. Drei Handys mit Übersicht, Kosten und Energiegemeinschaft" width="100%" />

<a href="https://github.com/sponsors/xionix3"><img src="docs/readme/sponsor-de.png" alt="☕ Kaffee spendieren über GitHub Sponsors" width="400" /></a><br />
<sub>oder über <a href="https://paypal.me/geisterit">PayPal</a></sub><br />
<sub>☕ Netzblick ist und bleibt kostenlos – ohne Werbung, ohne Abo. Wenn dir die App gefällt, freue ich mich über einen Kaffee. Völlig freiwillig, danke! ❤</sub>

[![CI](https://github.com/xionix3/netzblick/actions/workflows/ci.yml/badge.svg)](https://github.com/xionix3/netzblick/actions/workflows/ci.yml)
[![Release](https://github.com/xionix3/netzblick/actions/workflows/release.yml/badge.svg)](https://github.com/xionix3/netzblick/releases)

</div>

**Netzblick** zeigt deine Smart-Meter-Daten übersichtlich auf Handy, Tablet und Computer: Verbrauch in Viertelstunden, Tagen, Monaten und Jahren, deine Leistungsspitzen für den neuen Leistungspreis und was dich der Strom kostet. Es funktioniert mit allen Stromnetzen in Österreich:

- **Netz Burgenland:** Du meldest dich mit deinem gewohnten Zugang an. Das [Smart-Meter-Portal](https://smartmeter.netzburgenland.at/enview/enView.Portal/) und das [Kundenportal](https://portal.netzburgenland.at/) verwenden dieselbe Anmeldung, Netzblick verbindet beide und zeigt auch deine Anlagen, Abrechnungen und Energiegemeinschaften.
- **Salzburg Netz (Beta):** Du verbindest Netzblick über die [offizielle Schnittstelle](https://www.salzburgnetz.at/service/serviceportal/programmierschnittstelle.html) des Netzbetreibers, mit einem API-Schlüssel, den du dir im Serviceportal selbst erstellst. Dein Passwort braucht Netzblick nicht, neue Werte kommen von selbst.
- **Alle anderen Netzbetreiber:** Netzblick liest die Datei mit deinen Werten (CSV oder Excel) aus dem Portal deines Netzbetreibers. Auf Wunsch öffnet es das Portal gleich selbst („Im Portal holen“, Beta): anmelden, herunterladen, fertig. Gerechnet wird mit den Netzpreisen deines Netzbereichs.

> Netzblick ist ein privates Projekt von geister-it und **keine offizielle App** von Netz Burgenland oder einem anderen Netzbetreiber. Bei Netz Burgenland nutzt es dieselben Schnittstellen wie die Web-Portale. Ändert Netz Burgenland diese, kann die App vorübergehend ausfallen.

## Inhalt

- [So sieht es aus](#so-sieht-es-aus)
- [Funktionen](#funktionen)
- [Installation](#installation)
- [Desktop-Programm](#desktop-programm)
- [Bedienung](#bedienung)
- [Kennzahlen und Kosten erklärt](#kennzahlen-und-kosten-erklärt)
- [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)
- [Immer aktuell bleiben](#immer-aktuell-bleiben)
- [Selbst bauen](#selbst-bauen)
- [Fehlerbehebung](#fehlerbehebung)
- [Entwicklung](#entwicklung)
- [Tests](#tests)
- [Releases](#releases)
- [Lizenz](#lizenz)

## So sieht es aus

Alle Bilder zeigen den Demo-Modus mit erfundenen Beispieldaten.

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/readme/uebersicht.png" width="200" alt="Monatsübersicht mit zwei Zählpunkten" /><br /><sub><b>Übersicht</b><br />Summe, Vergleich, Hochrechnung</sub></td>
    <td align="center" width="25%"><img src="docs/readme/tag.png" width="200" alt="Tagesansicht mit Zählerstand und Leistungskurve" /><br /><sub><b>Tag</b><br />Zählerstand und Viertelstunden</sub></td>
    <td align="center" width="25%"><img src="docs/readme/leistung-monat.png" width="200" alt="Viertelstunden eines Monats in kW mit 10-kW-Linie" /><br /><sub><b>Leistung</b><br />Viertelstunden, 10-kW-Grenze</sub></td>
    <td align="center" width="25%"><img src="docs/readme/leistung.png" width="200" alt="Monatsspitzen und Leistungspreis ab 2028" /><br /><sub><b>Leistung ab 2028</b><br />Monatsspitzen, Kostenvergleich</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/kosten.png" width="200" alt="Kostenaufstellung nach Energie, Netz und Abgaben" /><br /><sub><b>Kosten</b><br />Energie, Netz, Abgaben</sub></td>
    <td align="center"><img src="docs/readme/kosten-seite.png" width="200" alt="Seite Kosten mit Monatsdiagramm" /><br /><sub><b>Kosten im Jahr</b><br />Monat für Monat, je Zählpunkt</sub></td>
    <td align="center"><img src="docs/readme/aufteilung.png" width="200" alt="Kreisdiagramm: Verbrauch nach Tageszeit" /><br /><sub><b>Aufteilung</b><br />nach Zähler, Tageszeit, Wochentag</sub></td>
    <td align="center"><img src="docs/readme/analyse.png" width="200" alt="Lastgang-Teppich und typischer Tagesverlauf" /><br /><sub><b>Analysen</b><br />Lastgang und Tagesverlauf</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/strompreis.png" width="200" alt="Strompreis des Lieferanten und Erinnerung" /><br /><sub><b>Strompreis</b><br />Lieferant und Erinnerung</sub></td>
    <td align="center"><img src="docs/readme/abrechnung.png" width="200" alt="Laufendes Abrechnungsjahr mit Hochrechnung" /><br /><sub><b>Abrechnung</b><br />Hochrechnung und Teilbeträge</sub></td>
    <td align="center"><img src="docs/readme/energiegemeinschaft.png" width="200" alt="Energiegemeinschaften mit Teilnahmefaktor" /><br /><sub><b>Energiegemeinschaft</b><br />Teilnahmen und Faktoren</sub></td>
    <td align="center"><img src="docs/readme/anlagen.png" width="200" alt="Anlagen mit Zählernummer und Lieferant" /><br /><sub><b>Anlagen</b><br />Zähler, Netztarif, Lieferant</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/stoerung.png" width="200" alt="Störungsdienst und Stromnotruf zum Anrufen" /><br /><sub><b>Störung</b><br />direkt anrufen</sub></td>
    <td align="center"><img src="docs/readme/jahr-dunkel.png" width="200" alt="Jahresansicht im Dunkelmodus" /><br /><sub><b>Dunkelmodus</b><br />Jahr im Vergleich</sub></td>
    <td align="center"><img src="docs/readme/menue.png" width="200" alt="Menü mit allen Seiten" /><br /><sub><b>Menü</b><br />alles mit einem Tipp</sub></td>
    <td align="center"><img src="docs/readme/boersenpreis.png" width="200" alt="Börsenpreise des Tages, günstig blau, teuer rot" /><br /><sub><b>Börsenpreis</b><br />günstig und teuer, Nachbarländer</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/readme/tablet.png" width="100%" alt="Tablet im Querformat: Menü am Rand, Summe und Kennzahlen neben dem Diagramm" /><br /><sub><b>Tablet</b>: Menü am Rand, Summe neben dem Diagramm. Auch das Handy im Querformat zeigt beides nebeneinander.</sub></p>

## Funktionen

### Verbrauch

| | |
|---|---|
| **Zeiträume** | Tag, Woche, Monat, Jahr, Gesamt und frei wählbar, auch „seit der letzten Abrechnung“. Blättern mit Pfeilen oder Wischen. |
| **Zählerstand** | Aktueller Stand des Bezugszählers als Rollenzählwerk. |
| **Vergleich** | Mit Vorperiode oder Vorjahr; bei laufenden Zeiträumen fair bis zum gleichen Zeitpunkt. |
| **Diagramme** | Balken, Linien, Fläche oder Kreis. Leistungskurve in Viertelstunden, Balken je Tag, Monat oder Jahr, Vergleich als graue Linie. |
| **Analysen** | Lastgang-Teppich, typischer Tagesverlauf (Werktag, Wochenende), Verbrauch je Wochentag, Jahreskalender, Jahre im Vergleich. |
| **Filter** | Wochentage und Uhrzeiten (z. B. nachts 22–6 Uhr); wirken auf alle Zahlen und Diagramme. |
| **Mehrere Zählpunkte** | Beliebig kombinierbar, in der Legende ein- und ausblenden. Ohne eigenen Namen heißt jeder Zählpunkt nach seiner Nummer. |
| **Werte und Export** | Wertetabelle und CSV-Export (Excel-tauglich). Ersatz-, vorläufige und fehlende Werte sind markiert. |

### Leistung

| | |
|---|---|
| **Leistungsdiagramm** | Eigenes Diagramm direkt unter dem Verbrauch: mittlere Leistung jeder Viertelstunde in kW, auch für einen ganzen Monat. Im Jahr und Gesamt die höchste Viertelstunde je Monat. |
| **10-kW-Linie** | Oben rechts im Diagramm ein- und ausblendbar. Mit dem Leistungspreis (meist ab Jänner 2028) kostet der Anteil der Monatsspitze über 10 kW mehr. Die höchste Spitze ist markiert, darunter steht je Zählpunkt, wie oft sie über 10 kW lag. |
| **Seite „Leistung“** | Monatsspitzen der letzten 13 Monate je Zählpunkt, Monate über 10 kW, Spitze im laufenden Monat, Leistungspreis pro Jahr, Netzkosten mit Pauschale gegen Leistungspreis, flexible Entnahme, Tipps. |
| **Grundlage** | Tarifverordnung 2027 der E-Control ([BGBl. II Nr. 381/2026](https://www.ris.bka.gv.at/eli/bgbl/II/2026/381)) und Umstellungstermine je Netzbereich ([BGBl. II Nr. 372/2026](https://www.ris.bka.gv.at/eli/bgbl/II/2026/372)): Kärnten und Klagenfurt stellen am 1. Juli 2027 um, Salzburg am 1. Oktober 2027, Kleinwalsertal am 1. Juli 2028, alle anderen am 1. Jänner 2028. Bis dahin gilt eine Pauschale (2027: 82,80 € netto im Jahr, Messentgelt inklusive). Die Preise für 2028 sind noch nicht verordnet, Netzblick rechnet bis dahin mit denen aus dem Entwurf vom Oktober 2026. |

### Börsenpreis

| | |
|---|---|
| **Day-Ahead-Preise** | Eigene Seite mit den Börsenpreisen EPEX Spot Österreich für jeden Tag seit Oktober 2018, heute und ab etwa 13 Uhr auch morgen. Säulen je Viertelstunde oder je Stunde (umschaltbar): blau günstiger, rot teurer als der Tagesschnitt. Durchschnitt, günstigste und teuerste Viertelstunde, Preis jetzt. |
| **Günstigste und teuerste Zeiten** | Die besten und die teuersten 1, 2, 3 und 4 Stunden am Stück, heute ab jetzt. Für Waschmaschine, Geschirrspüler, Wärmepumpe oder das Laden des Autos. |
| **Wo ist es günstiger?** | Tagesschnitt in Österreich, Deutschland, der Schweiz, Tschechien, Ungarn, Slowenien und Norditalien, mit Tabelle. |
| **Wann ist es meist günstig?** | Über 7 Tage bis 12 Monate: jeder Tag Stunde für Stunde als Teppich, typischer Tagesverlauf für Werktage und Wochenende, negative Preise. |
| **Dein Preis** | Mit dynamischem Tarif zeigt die Seite auf Wunsch deinen Endpreis mit Aufschlag und USt statt des Börsenpreises. |

### Kosten und Abrechnung

| | |
|---|---|
| **Strompreis** | Fixpreis (Arbeitspreis und Grundpreis), **Preiszonen nach Uhrzeit** (zwei oder drei Zonen, z. B. smartTIMES mit Off-Peak, Shoulder und Peak oder ein Tag-/Nachttarif: Preis je Zone, Stunden per Tippen zuordnen, auf Wunsch andere Zeiten am Wochenende; aus der Tarifliste gewählt folgen die Preise jeden Monat der Liste; dazu „Deine Preiszonen heute“ und dein Verbrauch je Zone) oder **dynamischer Tarif**: Börsenpreis EPEX Spot Österreich plus Aufschlag in Cent und/oder Prozent, je Viertelstunde oder Stunde. Vorlagen für aWATTar, smartENERGY, VERBUND und oekostrom. Eigener Fixpreis je Zählpunkt (z. B. Wärmepumpe) möglich. |
| **Frühere Tarife** | Preise ändern sich und Lieferanten wechseln: Für jeden früheren Tarif trägst du ein, ab wann er galt, den Lieferanten und den Preis (fix, mit Preiszonen oder dynamisch). Netzblick rechnet jede Viertelstunde mit dem damals gültigen Preis, auch bei einem Wechsel unter dem Jahr. |
| **Sparen** | Mit den Viertelstundenwerten der letzten 12 Monate: Grundlast und was sie kostet, Spitzen über 10 kW nach Wochentag und Uhrzeit, Tarifvergleich mit Neukundentarifen und eigenen Angeboten, günstige Stunden mit Erinnerung (dynamischer Tarif), Jahresabrechnung voraussichtlich, Energiegemeinschaften bei deiner Postleitzahl. |
| **Tarifliste** | Tarife der Lieferanten im Netzgebiet mit Preisverlauf, vom eigenen Tarif-Crawler (`tarife/`, täglich, Daten im Zweig `tarife-daten`). Eigenen oder früheren Tarif unter Strompreis aus der Liste wählen. |
| **PV-Rechner** | Lohnt sich PV oder ein Speicher? Eigener Verbrauch mit Sonnendaten von PVGIS (EU, Mittel 2020 bis 2023) für die Region: Ertrag, Eigenverbrauch, Unabhängigkeit, Amortisation; mit vorhandener Anlage Speicher aus der echten Einspeisung. |
| **Widget** | Android-Startbildschirm: Verbrauch gestern und im Monat, höchste Viertelstunde. |
| **Einspeisung** | Eigener Menüpunkt. Mit PV-Anlage: Einspeisetarif fest, nach Börsenpreis oder aus der Liste, ebenfalls mit Zeiträumen. Erlös in der Übersicht und für die letzten 12 Monate. **Einspeisetarife im Vergleich:** OeMAG-Marktpreis und die Tarife der Abnehmer (Burgenland Energie, Wien Energie, EVN, Energie AG, Energie Steiermark, aWATTar, Salzburg AG, LINZ AG, vkw) mit ihrer Preisformel und deinen Viertelstundenwerten der letzten 12 Monate durchgerechnet, gefiltert nach Netzgebiet und „ohne Stromvertrag“; Marktwerte (OeMAG, Referenzmarktwert PV, ÖSPI) mit Verlauf. Ohne PV-Anlage: Liste mit aktuellen Preisen. Abgabe an die Energiegemeinschaft folgt mit dem EDA-Portal. |
| **Börsenpreis heute und morgen** | Bei dynamischem Tarif: dein Energiepreis jetzt, im Schnitt, die günstigsten zwei Stunden heute und morgen, als Diagramm. Börsenpreise von Energy-Charts (Fraunhofer ISE), bei einem Ausfall direkt von SMARD.de, Daten Bundesnetzagentur/SMARD, CC BY 4.0. |
| **Netzkosten** | Rechnet Netzblick selbst nach den verordneten Netzpreisen deines Netzbereichs, samt Sommer-Niedertarif (1. April bis 30. September, 10–16 Uhr) aus den Viertelstundenwerten. Bis zur Umstellung mit Pauschale, danach mit Leistungspreis aus der Monatsspitze; Winter-Niedertarif ab Oktober 2027 (23–5 Uhr). Haushalt oder unterbrechbar kommt bei Netz Burgenland aus dem Kundenportal, importierte Dateien rechnet Netzblick mit dem Haushaltstarif. |
| **Steuern und Abgaben** | Elektrizitätsabgabe, Erneuerbaren-Förderpauschale und -Förderbeitrag (beide 2027 ausgesetzt), 20 % USt. |
| **Kostenaufstellung** | In der Übersicht mit Anteilen; Kosten pro Tag und Hochrechnung auf den Zeitraum. „Was dich ein Jahr kostet“ aus den letzten 12 Monaten. |
| **Seite „Kosten“** | Letzte 12 Monate oder ein Jahr: Summe und Anteile, Kosten je kWh, pro Monat und pro Tag, Diagramm Monat für Monat (Energie, Netz, Abgaben), Kosten je Zählpunkt, vollständige Aufstellung, Tabelle aller Monate als CSV. Gerechnet aus Viertelstundenwerten, die Niedertarife also genau. |
| **Erinnerung** | Benachrichtigung und Hinweis, bevor Neukundenrabatt oder Vertragsbindung enden; Kalendereintrag; Link zum Tarifkalkulator der E-Control. |
| **Abrechnung** | Laufendes Abrechnungsjahr mit Hochrechnung, gemessen gegen abgerechnet, Kosten gegen Teilbeträge, abgerechnete Jahresverbräuche, Rechnungen. |

### Netzbetreiber

Beim ersten Start wählst du deinen Netzbetreiber; neben den großen Netzen sind auch die Stadtwerke und kleinen Netzbetreiber dabei (mit Suche). Direkt anmelden kannst du dich derzeit bei **Netz Burgenland**. **Salzburg Netz** verbindest du mit einem API-Schlüssel aus dem Serviceportal: Netzblick holt damit das Lastprofil bis zu drei Jahre zurück und danach einmal am Tag, was neu ist. Die Anbindung ist nach der Beschreibung des Netzbetreibers gebaut und heißt Beta, bis sie mit echten Zugängen geprüft ist. Bei allen anderen Netzbetreibern startest du mit der **Datei aus dem Portal deines Netzbetreibers** (CSV, Excel oder ZIP): Netzblick erkennt Trennzeichen, Spalten, Einheit und Zeitraster selbst, die Werte bleiben auf dem Gerät. Weitere Dateien ergänzen die Werte. Das geht auch in einem Zug: **„Im Portal holen“** (Beta) öffnet das Portal in einem eigenen Fenster, du meldest dich dort an und lädst die Datei herunter, Netzblick übernimmt sie. Die Anmeldung geht direkt an den Netzbetreiber und ist nach dem Schließen gelöscht. Danach fragt Netzblick einmal, ob die Werte stimmen. Die Antwort ist freiwillig, enthält keine Messwerte und zeigt dem Projekt, bei welchen Netzbetreibern alles passt. Gerechnet wird mit den Netzentgelten deines Netzbereichs (alle 14 Bereiche sind hinterlegt). Liest Netzblick eine Datei nicht, kannst du ihren Aufbau ohne Inhalte per E-Mail schicken. Damit Netzblick sich auch bei weiteren Netzbetreibern direkt anmelden kann, kannst du helfen: Mit **„Portal erkunden“** meldest du dich in einem eigenen Fenster im Portal deines Netzbetreibers an, Netzblick notiert, wie das Portal seine Daten liefert (ohne Messwerte, Zählpunktnummern, Namen oder Passwörter), und du schickst den Bericht nach dem Ansehen direkt aus der App oder per E-Mail. Die Tarifliste gilt schon für jedes Netzgebiet. Das EDA-Portal für Energiegemeinschaften ist als künftige Datenquelle vorgemerkt.

### Netz Burgenland

| | |
|---|---|
| **Anlagen** | Zählpunktnummer, Adresse, Zählernummer, Gerät, Netztarif, Netzebene, Lastprofil, Lieferant, Vertragsbeginn, letzte Abrechnung. |
| **Energiegemeinschaft** | Alle Teilnahmen: Art der Gemeinschaft, Gemeinschafts-ID, Marktpartner, Richtung, Aufteilung, Status, Teilnahmefaktor je Zählpunkt und Verlauf. Bezug aus und Abgabe an jede EEG und BEG sind vorbereitet und kommen mit dem EDA-Portal. |
| **Störung** | Störungsdienst und Stromnotruf direkt anrufen, Hinweise vor dem Anruf, Störungskarte, Online-Meldung. |
| **Kontakt** | Kundentelefon, E-Mail, Kontaktformular, Servicezentren mit Karte, Themen-Links. |

### Komfort

**Einfache oder ausführliche Ansicht** (einfach: Verbrauch, Kosten und 10-kW-Grenze), Hinweise und Erklärtexte abschaltbar, Hoch- und Querformat, für Handy und Tablet gebaut, Dunkelmodus (Hell, Dunkel oder wie das System, mit Symbolen im Menü umschaltbar), Offline-Anzeige der zuletzt geladenen Werte, automatische Neuanmeldung, Demo-Modus mit Beispieldaten, animiertes Markenzeichen beim Start.

## Installation

| Gerät | Woher |
|---|---|
| **Android** 7.0 oder neuer | [Google Play Store](https://play.google.com/store/apps/details?id=at.xionix.netzblick) |
| **Windows** 10/11 | [Microsoft Store](https://apps.microsoft.com/detail/9P6CZRPD1Z5X) oder Download, siehe [Desktop-Programm](#desktop-programm) |
| **macOS** und **Linux** | Download, siehe [Desktop-Programm](#desktop-programm) |
| **iPhone und iPad** | Eingereicht, Apple prüft die App noch |

Beim ersten Start wählst du deinen Netzbetreiber.

- **Netz Burgenland:** mit Benutzername (oder E-Mail-Adresse) und Passwort deines Portal-Zugangs anmelden. Hast du im Kundenportal ein anderes Konto, klapp „Andere Zugangsdaten für das Kundenportal?“ auf. Noch keinen Zugang? Registrieren kannst du dich unter [portal.netzburgenland.at](https://portal.netzburgenland.at/auth/).
- **Salzburg Netz (Beta):** im [Serviceportal](https://www.salzburgnetz.at/portal) unter „Mein Benutzerkonto“ einen API-Schlüssel erstellen und mit der Kundennummer in Netzblick eingeben.
- **Alle anderen:** Datei mit deinen Verbrauchswerten (CSV oder Excel) aus dem Portal deines Netzbetreibers laden und in Netzblick auswählen, oder gleich mit „Im Portal holen“.

Zum Ausprobieren gibt es **„Demo mit Beispieldaten ansehen“**.

## Desktop-Programm

Netzblick gibt es auch für **Windows, macOS und Linux**, mit denselben Funktionen wie die App. Wie am Handy gehen die Anfragen direkt von deinem Computer an das Portal, ohne fremden Server dazwischen.

Unter [**Releases**](https://github.com/xionix3/netzblick/releases) die passende Datei herunterladen:

| System | Datei | Installation |
|---|---|---|
| Windows 10/11 | `Netzblick-X.Y.Z-Windows-Setup.exe` | öffnen, kein Administrator nötig |
| macOS 10.15 oder neuer (Apple Silicon und Intel) | `Netzblick-X.Y.Z-macOS.dmg` | öffnen, Netzblick in „Programme“ ziehen |
| Linux | `Netzblick-X.Y.Z-Linux-x86_64.AppImage` | ausführbar machen (`chmod +x`) und starten |
| Debian, Ubuntu, Mint | `netzblick_X.Y.Z_amd64.deb` | `sudo apt install ./netzblick_X.Y.Z_amd64.deb` |

### Warnung beim ersten Start

Der Windows-Download von GitHub ist nicht von Microsoft beglaubigt, deshalb warnt Windows beim ersten Start. Ohne Warnung geht es über den [Microsoft Store](https://apps.microsoft.com/detail/9P6CZRPD1Z5X). Herausgeber ist in jedem Fall geister-it, und die Dateien entstehen nachprüfbar auf GitHub aus genau diesem Quellcode (siehe unten).

- **Windows:** „Der Computer wurde durch Windows geschützt“ → **Weitere Informationen** → **Trotzdem ausführen**.
- **macOS:** Ab 1.21.0 ist Netzblick signiert und von Apple beglaubigt und startet ohne Warnung. (Ältere Versionen: Meldung mit **Fertig** schließen, dann **Systemeinstellungen** → **Datenschutz & Sicherheit** → **Dennoch öffnen**.)
- **Linux:** keine Warnung.

### Updates

Netzblick sieht bei jedem Start auf GitHub nach einer neuen Version (oder jederzeit unter Info → „Nach neuer Version suchen“). Ab Version 1.8.3 genügt dann ein Klick auf **Jetzt aktualisieren**: Das Programm lädt die neue Version, prüft ihre Signatur, installiert sie und startet neu. Einstellungen und Anmeldung bleiben erhalten, und es gibt dabei keine Warnmeldung. Das DEB-Paket aktualisierst du wie gewohnt über die neue Datei, ältere Versionen bis 1.8.2 einmal von Hand.

### Datei prüfen (freiwillig)

`SHA256SUMS.txt` im Release enthält die Prüfsummen. Mit der [GitHub-CLI](https://cli.github.com) lässt sich außerdem nachweisen, dass eine Datei auf GitHub aus diesem Repository gebaut wurde:

```bash
gh attestation verify Netzblick-X.Y.Z-Windows-Setup.exe --repo xionix3/netzblick
```

## Bedienung

- **Menü:** ☰ oben links oder vom linken Rand wischen. Auf dem Tablet steht es fest am Rand.
  Verbrauch, Leistung, Kosten, Strompreis, Einspeisung, Abrechnung, Anlagen, Energiegemeinschaft, Störung, Kontakt, Konto, Einstellungen, Info, Abmelden.
- **Zeitraum:** Leiste oben. Das Kalendersymbol öffnet einen eigenen Zeitraum mit Schnellwahl.
- **Blättern:** Pfeile neben dem Datum oder auf der Summe wischen. Ein Tipp aufs Datum öffnet die Datumsauswahl.
- **Zählpunkte:** Tipp auf den Namen oben (mehrere ankreuzen oder „nur dieser“), oder in der Diagrammlegende antippen.
- **Leistung:** eigenes Diagramm unter dem Verbrauch; die 10-kW-Linie schaltest du oben rechts darin ein und aus.
- **Diagrammart:** Symbole rechts über dem Diagramm; die Wahl wird je Auflösung gemerkt.
- **Zoomen:** Bei vielen Werten (Viertelstunden über Tage oder Wochen) liegt unter dem Diagramm ein Regler: Enden ziehen zum Zoomen, Mitte ziehen zum Verschieben. Mit Maus oder Touchpad geht es auch mit Strg + Mausrad bzw. zwei Finger spreizen, verschieben mit Umschalt + Mausrad oder seitlich wischen; Doppelklick zeigt wieder alles.
- **Desktop-Programm:** Strg + Plus/Minus (Mac: ⌘) vergrößert oder verkleinert die ganze Ansicht, Strg + 0 setzt sie zurück.
- **Vergleich und Filter:** Chips unter dem Datum. Aktive Filter erscheinen dunkel und lassen sich mit ✕ entfernen.
- **Strompreis:** Preis des Lieferanten (inkl. oder exkl. USt eingeben, gespeichert brutto), Neukundenrabatt im 1. Jahr, Erinnerung an Rabatt- oder Bindungsende, Jahreskosten, Netzpreise.
- **Konto:** Status beider Portale; dort wählst du, ob das Kundenportal die Smart-Meter-Anmeldung nutzt, eigene Zugangsdaten bekommt oder aus ist.
- **Einstellungen:** Namen der Zählpunkte, Hell, Dunkel oder wie das System.

## Kennzahlen und Kosten erklärt

| Kennzahl | Bedeutung und Berechnung |
|---|---|
| **Verbrauch** | Summe aller Messwerte im Zeitraum in kWh, ggf. gefiltert. |
| **Vergleich** | Änderung gegenüber dem Vergleichszeitraum. Läuft der Zeitraum noch, wird der Vergleich auf dieselbe Dauer gekürzt. |
| **Hochrechnung** | Ø pro Tag × Tage des ganzen Zeitraums; ab 1 Tag Daten (Woche), 3 Tagen (Monat) bzw. 14 Tagen (Jahr). |
| **Ø pro Tag** | Verbrauch ÷ Tage mit Messwerten; angebrochene Tage zählen anteilig. |
| **Spitzenleistung** | Höchster Viertelstundenwert × 4 = mittlere Leistung in kW in dieser Viertelstunde. Bei mehreren Zählpunkten der höchste einzelne. |
| **Leistungspreis** | Je Zählpunkt und Monat die höchste Viertelstunde, auf zwei Kommastellen gerundet. Netz Burgenland ab 2028: bis 10 kW × 3,40 €, Anteil darüber × 5,10 € (netto, Entwurf). Beispiel 12 kW: 10 × 3,40 + 2 × 5,10 = 44,20 € netto im Monat. Unterbrechbare Zählpunkte zahlen keinen. |
| **Grundlast** | 10-%-Wert der Viertelstundenleistung: was praktisch immer läuft. Ein guter Ansatzpunkt zum Sparen. Mit PV-Anlage nur aus den Nachtstunden von 0 bis 5 Uhr, weil tagsüber die Sonne den Verbrauch deckt; die Stunden lassen sich auf der Seite Sparen selbst wählen. |
| **Nachts 22–6 Uhr** | Anteil des Verbrauchs zwischen 22 und 6 Uhr. |
| **Kosten** | **Lieferant:** kWh × Arbeitspreis (im 1. Jahr mit Neukundenrabatt) + Grundpreis anteilig (brutto; exkl. USt eingegebene Preise rechnet Netzblick um). **Netz** (Netzebene 7, netto + 20 % USt): kWh × Netznutzung, Viertelstunden von April bis September zwischen 10 und 16 Uhr zum Sommer-Niedertarif, dazu Pauschale pro Jahr anteilig (bis 2026 auch Messentgelt pro Monat). **Abgaben:** Elektrizitätsabgabe je kWh, Erneuerbaren-Förderpauschale pro Jahr, Erneuerbaren-Förderbeitrag pro Jahr und je kWh. Preise in [`src/netzdaten.js`](src/netzdaten.js). Eine Schätzung, maßgeblich ist deine Rechnung. |
| **Abrechnungsjahr** | Verbrauch seit Ende der letzten Abrechnung × (Verbrauch der 12 Monate davor ÷ dieselbe Zeitspanne vor einem Jahr). So zählt der Winter mehr als der Sommer. Ab 14 Tagen. Die Kosten rechnet Netzblick Monat für Monat mit den Preisen, die dann gelten. |

**Datenquellen:** Viertelstundenwerte (Register 1.8.0, ab Mitte 2023) und Tageswerte je Tarif (1.8.1/1.8.2, seit Einbau des Smart Meters); Netzblick nimmt automatisch die feinsten verfügbaren Daten. Messwerte kommen etwa einen Tag verzögert.
**Statuscodes:** W = gemessen, E = Ersatzwert, V = vorläufig, F = fehlend, G = gestört, M = manuell. Alles außer „W“ wird blasser dargestellt bzw. in der Tabelle markiert.

## Datenschutz und Sicherheit

- Bei Netz Burgenland spricht Netzblick mit `smartmeter.netzburgenland.at` und `api.portal.netzburgenland.at`, bei Salzburg Netz mit `api.salzburgnetz.at` (HTTPS). Importierte Dateien bleiben auf deinem Gerät.
- Öffentliche Daten lädt Netzblick ohne Angaben über dich: Börsenpreise von `api.energy-charts.info` (bei einem Ausfall von `www.smard.de`), Tarifliste von `raw.githubusercontent.com`, Sonnendaten von `re.jrc.ec.europa.eu`. Kein Server für deine Daten, keine Werbung, kein Tracking.
- Feedback und Berichte („Portal erkunden“, Aufbau einer Datei) gehen nur ab, wenn du sie selbst sendest.
- Vom Kundenportal werden Daten nur **gelesen**.
- **Zugangsdaten** werden nur bei „Angemeldet bleiben“ gespeichert, verschlüsselt mit AES-256-GCM; der Schlüssel liegt im Android Keystore.
- **Messwerte** werden für die Offline-Anzeige zwischengespeichert. „Abmelden“ löscht Zugangsdaten und Zwischenspeicher.
- Android-Backups sind aus. Berechtigungen: Internet, Benachrichtigungen (nur für die Erinnerung), Neustart-Empfang (damit eine geplante Erinnerung bleibt).
- **Desktop-Programm:** Zugangsdaten liegen bei „Angemeldet bleiben“ im Schlüsselbund des Systems (Windows-Anmeldeinformationsverwaltung, macOS-Schlüsselbund, unter Linux Secret Service wie GNOME-Schlüsselbund oder KWallet). Beim Start fragt das Programm bei GitHub nach einer neuen Version, ohne Daten über dich (im Microsoft Store und im Mac App Store aktualisiert der Store).

Ausführlich in der [Datenschutzerklärung](DATENSCHUTZ.md).

## Immer aktuell bleiben

Für alle, die die App selbst mit Android Studio bauen. Neue Versionen landen auf GitHub im Zweig `main`.

**Unter Windows:** Im Projektordner doppelt auf **`aktualisieren.cmd`** klicken. Das Skript holt den neuesten Stand von GitHub, installiert neue Pakete und kopiert die Oberfläche ins Android-Projekt. Danach in Android Studio auf **Run** ▶ drücken.

**Von Hand** (cmd, PowerShell oder Terminal, im Projektordner):

```bash
git pull
npm run sync
```

`npm run sync` installiert fehlende Pakete selbst und baut die Oberfläche. Dann in Android Studio **Run** ▶.

> Ändere im Projektordner nichts von Hand, dann klappt `git pull` immer. Hat Android Studio Dateien verändert (z. B. ein vorgeschlagenes Gradle-Upgrade), setzt `git checkout -- android` sie zurück.

Ohne Android Studio geht es noch einfacher: Netzblick aus dem [Google Play Store](https://play.google.com/store/apps/details?id=at.xionix.netzblick) installieren.

## Selbst bauen

| Werkzeug | Version | Hinweis |
|---|---|---|
| [Node.js](https://nodejs.org) | 22 oder neuer | siehe `.nvmrc` |
| [Android Studio](https://developer.android.com/studio) | **Otter (2025.2.1) oder neuer** | bringt JDK 21 und das Android-SDK mit |
| Git | aktuell | |

```bash
git clone https://github.com/xionix3/netzblick.git
cd netzblick
npm run sync          # Pakete installieren, Oberfläche bauen, ins Android-Projekt kopieren
```

Dann in Android Studio den Ordner **`android/`** öffnen, warten bis Gradle fertig ist, Handy mit USB-Debugging anschließen und **Run** drücken. Ohne Android Studio, aber mit SDK: `npm run apk`.
Jeder Push baut auf GitHub außerdem eine Debug-APK zur Kontrolle (sie wird nicht veröffentlicht).

**Desktop-Programm:** zusätzlich [Rust](https://rustup.rs) (stabil) und unter Linux die WebKitGTK-Pakete (`libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libdbus-1-dev patchelf`), unter Windows die „Desktopentwicklung mit C++“ aus den Visual Studio Build Tools.

```bash
npm ci
npx tauri build       # fertige Dateien unter src-tauri/target/release/bundle/
```

Ein Push auf einen Branch `desktop/…` baut auf GitHub alle drei Systeme (**Actions** → **Desktop** → **Artifacts**).

## Fehlerbehebung

| Meldung / Problem | Lösung |
|---|---|
| `incompatible version (AGP 8.13.0) of the Android Gradle plugin` | Android Studio ist zu alt: Otter (2025.2.1) oder neuer installieren. |
| Android Studio schlägt ein Upgrade auf AGP 9 vor | Ablehnen. Capacitor 8 ist mit AGP 8.13 getestet. |
| `error: invalid source release: 21` | *Settings → Build Tools → Gradle → Gradle JDK* auf das mitgelieferte JDK 21 stellen. |
| `SDK location not found` | Projekt einmal in Android Studio öffnen oder `ANDROID_HOME` setzen. |
| `Could not resolve "@capacitor/…"` | Neues Paket nach `git pull`. `npm run sync` installiert es ab Version 1.2.0 selbst, sonst einmal `npm install`. |
| `npm warn install-scripts … esbuild … blocked` (npm 12) | Ist in `package.json` freigegeben. Einmal `npm rebuild esbuild`. Nach `npm install-scripts approve`: `git checkout -- package.json`. |
| Anmeldung schlägt fehl, Passwort stimmt | Im [Web-Portal](https://smartmeter.netzburgenland.at/enview/enView.Portal/) anmelden; verlangt es ein neues Passwort, dort ändern. |
| Heute fehlen Werte | Normal, die Werte kommen etwa einen Tag verzögert. |
| „Anlagen“ oder „Abrechnung“ leer | Unter *Konto* den Zugang zum Kundenportal prüfen, ggf. „Eigene Zugangsdaten“ wählen. |
| „Rechnungen stellt … aus“ | Dein Lieferant rechnet direkt ab; Verbräuche und Hochrechnung funktionieren trotzdem. |
| „App nicht installiert“ beim Update | Andere Signatur (Debug statt Release): alte Version deinstallieren und neu installieren. |
| Keine Erinnerung am Handy | Benachrichtigungen für Netzblick in den Android-Einstellungen erlauben; der Hinweis in der Übersicht erscheint trotzdem. |

## Entwicklung

```
netzblick/
├── src/                 App-Logik (JavaScript, mit esbuild gebündelt)
│   ├── api.js           Smart-Meter-API: Anmeldung, Messreihen, Spitzenleistung
│   ├── kundenportal.js  Kundenportal: Profil, Zählpunkte, Energiegemeinschaften, Verträge, Abrechnung
│   ├── model.js         Laden, Zwischenspeichern, Filtern, Kennzahlen, Aufteilung
│   ├── costs.js         Kostenmodell: Lieferant, Netz, Abgaben, Niedertarife, Leistungspreis
│   ├── costview.js      Kostenaufstellung für Übersicht und Seite „Kosten“
│   ├── salzburg.js      Offizielle Schnittstelle von Salzburg Netz (Beta), Werte landen im Speicher des Datei-Imports
│   ├── dateiimport.js   Datei-Import: Exportdateien aller Netzbetreiber lesen (CSV, Excel, ZIP); tabellen.js liest Excel und ZIP
│   ├── importquelle.js  Speicher für importierte Werte, antwortet wie ein Portal
│   ├── portalfenster.js „Im Portal holen“: Skripte für das Fenster des Portals, damit jeder Download ankommt
│   ├── erkundung.js     „Portal erkunden“: notiert den Aufbau eines Portals ohne Inhalte
│   ├── netzbetreiber.js Netzbetreiber, Portale und der Weg zur Datei
│   ├── spot.js          Börsenpreise EPEX Spot AT und Nachbarländer (Energy-Charts, Ersatz SMARD)
│   ├── spotstats.js     Auswertung der Börsenpreise: Zeitfenster, Tagesverlauf, Teppich
│   ├── spotpage.js      Seite „Börsenpreis“
│   ├── netzdaten.js     Netzpreise, Abgaben, Störungs- und Kontaktdaten (mit Quellen)
│   ├── billing.js       Laufendes Abrechnungsjahr und Hochrechnung
│   ├── reminder.js      Erinnerung: Zeitpunkt und Kalenderdatei
│   ├── charts.js        Diagramme (Apache ECharts)
│   ├── main.js          Start, Anmeldung, Menü, Verbrauchsansicht
│   ├── pages.js         Seiten Leistung, Kosten, Strompreis, Einspeisung, Abrechnung, Anlagen, Energiegemeinschaft, Störung, Kontakt, Konto, Info
│   ├── ui.js            DOM-Helfer, Bottom-Sheet, Rollenzählwerk, Markenzeichen
│   ├── platform.js      Native Brücke: HTTP ohne CORS, sicherer Speicher, Teilen, Benachrichtigungen (Android und Desktop)
│   ├── update.js        Desktop: Hinweis auf neue Versionen
│   ├── demo.js          Demo-Daten im Format der echten APIs
│   └── cache.js, format.js, icons.js, time.js
├── www-src/             index.html und app.css
├── android/             Capacitor-Android-Projekt (SecureStorePlugin.java: Keystore-Verschlüsselung, PortalScoutPlugin.java: Fenster für Portale)
├── ios/, native/        Capacitor-iOS-Projekt und eigene Plugins (Schlüsselbund, Fenster für Portale)
├── src-tauri/           Desktop-Programm (Tauri): HTTP, Schlüsselbund, Speichern, Links, Fenster für Portale (src/main.rs)
├── test/unit/           Unit-Tests (node:test)
├── test/e2e/            Oberflächentest im echten Chrome
├── test/portalfenster/  „Im Portal holen“ an den echten Programmen prüfen: nachgebautes Portal für Windows, macOS, Linux, Android, iPhone
├── scripts/             Build-, Release- und Bild-Skripte
└── docs/                Bilder für README und Store, Screenshots
```

```mermaid
flowchart LR
  UI["Oberfläche<br/>main.js, pages.js, charts.js"] --> M["Daten und Rechnungen<br/>model.js, billing.js, costs.js"]
  M --> C[("Zwischenspeicher<br/>localStorage")]
  M --> A["Smart-Meter-Client<br/>api.js"]
  UI --> K["Kundenportal-Client<br/>kundenportal.js"]
  A -- "Anmeldung liefert Cognito-Token" --> K
  A --> H{"platform.js"}
  K --> H
  H -- "App" --> N["CapacitorHttp (nativ)"]
  N --> P[("smartmeter.netzburgenland.at")]
  N --> Q[("api.portal.netzburgenland.at")]
  N --> W[("api.salzburgnetz.at")]
  N -. "Börsenpreise, ohne Nutzerdaten" .-> S[("api.energy-charts.info<br/>Ersatz: www.smard.de")]
  H -- "Demo" --> D["demo.js"]
  M --> R["netzdaten.js<br/>Preisblatt, Abgaben"]
```

| Befehl | Zweck |
|---|---|
| `npm test` | Unit-Tests |
| `npm run build` | Oberfläche nach `www/` bauen (installiert fehlende Pakete) |
| `npm run sync` | Build und Kopie ins Android-Projekt |
| `npm run test:e2e` | Oberflächentest in Chrome |
| `npm run screenshots` | Oberflächentest, aktualisiert `docs/screenshots/` |
| `node scripts/readme-images.mjs` | Bilder dieser README (`docs/readme/`) |
| `node scripts/store-assets.mjs` | Grafiken für Google Play (`docs/store/`) |
| `npm run check` | Tests, Build und Oberflächentest zusammen |
| `npm run apk` | Debug-APK über die Kommandozeile |

**Im Browser:** `npm run build`, dann `www/` mit einem lokalen Webserver ausliefern (z. B. `npx serve www`) und `?demo=1` anhängen (mit `&erststart=1` zeigt die Demo die Ersteinrichtung). Die echte Anmeldung geht nur in der App; der Browser blockiert die Portal-APIs (CORS).

## Tests

Bei jedem Push laufen auf GitHub drei Stufen ([CI](.github/workflows/ci.yml)):

1. **Unit-Tests** (`test/unit/`, rund 210 Fälle): Zeiträume inkl. Zeitumstellung, Zahlenformate, API-Clients mit Fehlerfällen und Neuanmeldung, Datenmodell und Filter, Zwischenspeicher, Kundenportal und Energiegemeinschaften, Abrechnungsjahr inkl. Zwischenabrechnung, Kostenmodell (geprüft gegen die Vergleichsgrafik von Netz Burgenland), Netzpreise aller Netzbereiche gegen die Verordnung, Leistungspreis mit Monatsspitzen, Übergangspauschale 2027 und Winter-Niedertarif, frühere Tarife und Einspeiseerlös, Börsenpreise und dynamischer Tarif, Zeitfenster und Tagesverlauf der Börsenpreise, Erinnerung und Kalenderdatei, Versionsnummern.
2. **Oberflächentest** (`test/e2e/smoke.mjs`, rund 60 Szenarien): alle Zeiträume, Dunkelmodus, Filter, Mehrfachauswahl, Diagrammarten, Leistungsdiagramm mit 10-kW-Linie, einfache Ansicht, Hinweise aus, Einspeisung, Tooltip schließt, Kosten und Erinnerung, Börsenpreise mit Nachbarländern, alle Seiten, Tablet, Querformat, hohe Statusleiste, Abmelden. Prüft auf Konsolenfehler, leere Ansichten und kaputte Texte.
3. **Android-Build**: baut die Debug-APK.

## Releases

Neue Version: Eintrag in [CHANGELOG.md](CHANGELOG.md), Version in `package.json` erhöhen und nach `main` pushen. GitHub baut die Desktop-Programme und legt sie unter **Releases** ab. APK und App-Bundle für Android landen in einem nicht öffentlichen Entwurf, der Weg zu den Nutzern ist der Play Store.

## Lizenz

© 2026 geister-it, **alle Rechte vorbehalten** ([LICENSE](LICENSE)). Der Quellcode ist öffentlich, damit du nachprüfen kannst, was Netzblick tut; kopieren, weitergeben oder eigene Fassungen veröffentlichen ist ohne Zustimmung nicht erlaubt. Versionen bis 1.8.6 stehen weiterhin unter der MIT-Lizenz.
Netzblick steht in keiner Verbindung zu Netz Burgenland, einem anderen Netzbetreiber oder VIVAVIS; genannte Namen gehören ihren Inhabern.
Verwendet [Capacitor](https://capacitorjs.com) (MIT), [Tauri](https://tauri.app) (MIT/Apache-2.0), [Apache ECharts](https://echarts.apache.org) (Apache-2.0) und die Schrift [Barlow](https://github.com/jpt/barlow) (SIL OFL 1.1).
