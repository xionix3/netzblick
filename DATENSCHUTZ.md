# Datenschutzerklärung für Netzblick

Stand: 16. Dezember 2026

Netzblick ist eine nicht-kommerzielle App von Patrick Schlögl (geister-it), für Android, iPhone und iPad und als Programm für Windows, macOS und Linux. Sie zeigt die Smart-Meter-Daten an, die Netz Burgenland in seinem Verbrauchsdatenportal bereitstellt, sowie Anlagen-, Vertrags- und Abrechnungsdaten aus dem Kundenportal von Netz Burgenland.
Diese Erklärung beschreibt, welche Daten die App verarbeitet und wohin sie fließen.

## Kurz gesagt

- Netzblick hat **keinen eigenen Server für deine Daten**. Der Entwickler erhält nichts von dir, außer du schickst selbst etwas ab: Feedback oder einen Bericht über den Aufbau eines Portals oder einer Datei (ohne Inhalte).
- Die App verbindet sich mit den Portalen von Netz Burgenland, **smartmeter.netzburgenland.at** und **api.portal.netzburgenland.at**, und zwar verschlüsselt über HTTPS.
- Wenn du die Seite **Börsenpreis** öffnest oder einen **dynamischen Stromtarif** einträgst, lädt die App zusätzlich die öffentlichen Börsenpreise von **api.energy-charts.info** (Fraunhofer ISE), für Österreich und für den Vergleich auch für Nachbarländer. Dabei werden nur Preiszone und Zeitraum abgefragt, keine Daten über dich.
- Wenn du den **PV-Rechner** verwendest, lädt die App Sonnendaten von **re.jrc.ec.europa.eu** (PVGIS, Gemeinsame Forschungsstelle der Europäischen Kommission). Abgefragt werden nur die Mitte deines Bundeslands, Dachneigung und Ausrichtung, nicht deine Adresse und keine Messwerte.
- Die **Tarifliste** (öffentliche Preise der Lieferanten) lädt die App von **raw.githubusercontent.com** (GitHub). Dabei wird nichts über dich übertragen.
- **Energiegemeinschaft in der Nähe** (Seite „Sparen“) öffnet auf deinen Tipp die Plattform „Strom verbindet“ des Klima- und Energiefonds (**stromverbindet.energiegemeinschaften.gv.at**) im Browser. Im Link steht die Postleitzahl deines Zählpunkts, sonst nichts.
- **KI-Chat** (freiwillig, nur auf geeigneten Geräten): Schaltest du ihn ein, lädt die App einmalig ein Sprachmodell von **huggingface.co** (Hugging Face). Dabei sieht Hugging Face wie jeder Webserver deine IP-Adresse; es wird nichts über dich oder deinen Zähler übertragen. Fragen, Antworten und die dafür verwendeten Messwerte werden nur auf deinem Gerät gerechnet und verlassen es nicht. Den Fortschritt des Downloads zeigt eine Benachrichtigung; ab Android 14 läuft er als vom Nutzer gestartete Datenübertragung auch bei geschlossener App.
- Vom Kundenportal werden Daten nur **gelesen**. Die App ändert dort nichts.
- Es gibt **keine Werbung, kein Tracking, keine Analyse- oder Absturzdienste** von Dritten.

## Welche Daten verarbeitet werden

| Daten | Zweck | Wo sie gespeichert werden |
|---|---|---|
| Benutzername bzw. E-Mail-Adresse und Passwort deines Portal-Zugangs | Anmeldung beim Portal von Netz Burgenland | Nur wenn „Angemeldet bleiben“ aktiv ist: auf deinem Gerät, verschlüsselt (AES-256-GCM, Schlüssel im Android Keystore) |
| Optional: eigene Zugangsdaten für das Kundenportal (nur wenn du sie eingibst) | Anmeldung beim Kundenportal, falls es ein anderes Konto ist | wie oben, verschlüsselt auf deinem Gerät |
| Sitzungs-Token beider Portale | Abruf deiner Daten nach der Anmeldung. Das Smart-Meter-Portal liefert bei der Anmeldung auch ein Token für das Kundenportal (gleiche Anmeldung von Netz Burgenland). | nur im Arbeitsspeicher, bis die App beendet wird |
| Zählpunkte, Adresse, Messwerte, Zählerstände | Anzeige, Diagramme, Auswertungen | Zwischenspeicher auf deinem Gerät für die Offline-Anzeige |
| Aus dem Kundenportal: Name, Kundennummer, E-Mail, Adresse, Zählernummer, Lieferant, Verträge, abgerechnete Verbräuche, Rechnungsbeträge, Teilbeträge | Anzeige auf den Seiten Anlagen, Abrechnung und Konto, Hochrechnung des Abrechnungsjahres | nur im Arbeitsspeicher, bis die App beendet wird |
| Einstellungen (Lieferant, Strompreis oder Aufschlag beim dynamischen Tarif, Namen der Zählpunkte, Darstellung) und das Datum für die Erinnerung | Berechnung der Kosten, Anzeige, Erinnerung | auf deinem Gerät |
| Börsenpreise EPEX Spot Österreich und Nachbarländer (öffentliche Marktdaten) | Seite Börsenpreis, Kosten beim dynamischen Tarif, Preisanzeige für heute und morgen, Tarifvergleich | Zwischenspeicher auf deinem Gerät |
| Sonnendaten von PVGIS (öffentliche Daten der EU) | PV-Rechner | Zwischenspeicher auf deinem Gerät |
| Tarifliste der Lieferanten (öffentliche Preise) | Tarif wählen, Tarifvergleich | Zwischenspeicher auf deinem Gerät |
| Kennzahlen für das Widget (Verbrauch gestern und im Monat, höchste Viertelstunde) | Anzeige am Startbildschirm (Android). Ist ein Widget eingerichtet und „Angemeldet bleiben“ aktiv, holt die App diese Werte etwa alle 4 Stunden im Hintergrund beim Smart-Meter-Portal, mit den verschlüsselt gespeicherten Zugangsdaten. | auf deinem Gerät |
| Eigene Tarifangebote und Angaben im PV-Rechner (Anlagengröße, Kosten, Region) | Tarifvergleich und PV-Rechner auf der Seite Sparen | auf deinem Gerät |
| Gespräche mit dem Geist („Frag den Geist“: Fragen und Antworten) | Antworten aus deinen Daten, beim KI-Chat mit dem Sprachmodell auf dem Gerät; frühere Gespräche wieder aufrufen | auf deinem Gerät (die letzten 40 Gespräche), bis du sie löschst oder dich abmeldest |
| Sprachmodell für den KI-Chat (öffentliche Datei, etwa 2,4 GB) | KI-Chat | auf deinem Gerät, bis du es in den Einstellungen entfernst |

Die Zugangsdaten werden nur an die Portale von Netz Burgenland übertragen, genauso wie bei der Anmeldung im Web-Portal.
Bei der Abfrage der Börsenpreise sieht der Betreiber von api.energy-charts.info (Fraunhofer-Institut für Solare Energiesysteme ISE) wie jeder Webserver deine IP-Adresse; Zugangsdaten, Zählpunkte oder Messwerte werden dorthin nicht übertragen.
Beim PV-Rechner gilt dasselbe für den Server von PVGIS (Europäische Kommission): Er sieht deine IP-Adresse und die Mitte deines Bundeslands, sonst nichts.
Für die Verarbeitung deiner Daten auf den Servern von Netz Burgenland gilt deren Datenschutzerklärung.

## Desktop-Programm (Windows, macOS, Linux)

Für das Programm gilt dasselbe wie für die App, mit diesen Unterschieden:

- Zugangsdaten werden bei „Angemeldet bleiben“ im **Schlüsselbund des Betriebssystems** gespeichert: Windows-Anmeldeinformationsverwaltung, macOS-Schlüsselbund bzw. unter Linux der Secret Service (z. B. GNOME-Schlüsselbund oder KWallet). Gibt es unter Linux keinen solchen Dienst, speichert Netzblick die Zugangsdaten nicht.
- **iPhone und iPad:** Zugangsdaten liegen bei „Angemeldet bleiben“ im Schlüsselbund des Geräts (nur auf diesem Gerät, nicht in Backups). „Portal erkunden“ nutzt ein eigenes Fenster mit flüchtigem Speicher: Cookies und Anmeldung im Portal sind weg, sobald du es schließt. Die App kommt über den App Store bzw. TestFlight; Apple erfährt dabei, was es bei jeder App erfährt (Installation, Absturzberichte, wenn du sie teilst).
- Einstellungen und Zwischenspeicher liegen im Benutzerordner des Programms auf deinem Computer.
- Einmal am Tag fragt das Programm bei **api.github.com** nach, ob es eine neue Version gibt. Dabei sieht GitHub wie jeder Webserver deine IP-Adresse; Daten über dich oder deinen Zähler werden nicht übertragen.
- Exportierte Dateien speicherst du selbst an einem Ort deiner Wahl.
- Beim Deinstallieren unter Windows kannst du auswählen, dass auch die Programmdaten gelöscht werden. Gespeicherte Zugangsdaten entfernt „Abmelden“.

## Antwort melden

Unter jeder Antwort des KI-Chats kannst du „Antwort melden“ wählen. Die Antwort wird dann ausgeblendet, und dein E-Mail-Programm öffnet eine vorbereitete Nachricht mit Frage und Antwort an den Entwickler. Gesendet wird sie nur, wenn du sie selbst abschickst.

## Datei-Import

Bei Netzbetreibern, bei denen sich Netzblick noch nicht selbst anmelden kann, liest die App eine Datei mit deinen Verbrauchswerten, die du selbst aus dem Portal deines Netzbetreibers herunterlädst. Die Datei und die Werte daraus bleiben auf deinem Gerät. „Import beenden“ löscht sie wieder.

Erkennt Netzblick eine Datei nicht, zeigt es dir ihren Aufbau: Spaltentitel, Trennzeichen und die Schreibweise von Datum und Zahlen. Alle Buchstaben und Ziffern des Inhalts sind ersetzt. Diesen Bericht kannst du mit „An Netzblick senden“ direkt oder per E-Mail an den Entwickler schicken (siehe „Portal erkunden“). Gesendet wird er nur, wenn du ihn selbst abschickst.

## Feedback geben

Unter „Feedback geben“ schreibst du eine Nachricht an den Entwickler. Sie öffnet sich in deinem E-Mail-Programm und wird nur gesendet, wenn du sie dort abschickst. Auf Wunsch stehen darunter die Version von Netzblick, die Art des Geräts, dein Netzbetreiber und die Seite, auf der du gerade warst. Messwerte, Zählpunktnummern und Zugangsdaten sind nie dabei. Wie bei jeder E-Mail sieht der Empfänger deine E-Mail-Adresse.

## Portal erkunden

Mit „Portal erkunden“ kannst du freiwillig helfen, dass Netzblick einen weiteren Netzbetreiber anbinden kann. Netzblick öffnet dafür die Seite deines Netzbetreibers in einem eigenen Fenster. Du meldest dich dort selbst an, direkt beim Netzbetreiber. Netzblick liest weder deine Eingaben noch dein Passwort.

Während du dir im Portal deinen Verbrauch ansiehst, notiert Netzblick, wie das Portal seine Daten holt: welche Adressen es abruft, wie die Felder heißen und welche Art von Werten sie enthalten (Text, Zahl, Datum). Messwerte, Zählpunktnummern, Namen, Adressen, Passwörter und Anmelde-Tokens werden schon im Fenster des Portals ersetzt und gelangen nicht in den Bericht. Am Ende siehst du den ganzen Bericht und entscheidest, ob du ihn weitergibst: mit „An Netzblick senden“ direkt an den Entwickler, per E-Mail, über „Teilen“ mit einer App deiner Wahl oder über die Zwischenablage. Ohne dein Zutun verlässt nichts dein Gerät.

Bei „An Netzblick senden“ geht genau der angezeigte Bericht über einen kleinen Empfangsdienst des Entwicklers (bei Cloudflare, ohne Protokoll) in eine private Ablage bei GitHub. Mitgeschickt werden nur der Name des Netzbetreibers, der Name des Portals und die Version von Netzblick. Es gibt dabei kein Konto, keine Kennung und keine Absenderadresse; wie bei jedem Abruf im Internet sieht der Dienst kurz deine IP-Adresse, speichert sie aber nicht. Dasselbe gilt für den Bericht über den Aufbau einer Datei beim Datei-Import.

Nach dem Schließen löscht Netzblick die Anmeldung in diesem Fenster wieder (Cookies und Speicher des Portals). Am Desktop läuft das Fenster im privaten Modus.

## CSV-Export

Wenn du „CSV teilen“ verwendest, erzeugt die App eine Datei mit den angezeigten Messwerten. Du wählst selbst aus, an wen bzw. welche App du sie weitergibst.

## Löschen

- **Abmelden** (Menü oder Konto) löscht gespeicherte Zugangsdaten beider Portale, den Zwischenspeicher der Messwerte und die Gespräche mit dem Geist.
- **Import beenden** (Menü) löscht die importierten Werte vom Gerät.
- **Gespräche löschen** (Seite „Frag den Geist“) entfernt einzelne oder alle Gespräche.
- **Zwischenspeicher leeren** (Konto) löscht nur die zwischengespeicherten Messwerte.
- **Deinstallieren** entfernt alle Daten der App vom Gerät.
- Android-Backups sind für Netzblick deaktiviert. Es landen also keine Daten der App in Cloud-Sicherungen.

## Berechtigungen

Netzblick benötigt die Berechtigung **Internet**, um die Portale zu erreichen. Für die Erinnerung an Rabatt- oder Bindungsende und an günstige Stunden fragt die App einmal nach **Benachrichtigungen**; die Erinnerung wird nur auf deinem Gerät geplant. Damit sie einen Neustart übersteht, darf die App den Neustart des Geräts empfangen. Für den Download des KI-Modells prüft die App, ob eine Netzverbindung besteht, zeigt den Fortschritt als Benachrichtigung und darf ihn ab Android 14 als vom Nutzer gestartete Datenübertragung im Hintergrund fortführen.

Netzpreise, Abgaben und Kontaktdaten von Netz Burgenland sind fest in der App hinterlegt; dafür werden keine Daten übertragen. Links zu Telefon, E-Mail, Karten oder Webseiten öffnen die jeweilige App auf deinem Gerät.

## Deine Rechte

Die App übermittelt von sich aus keine Daten an den Entwickler. Berichte, die du selbst sendest, enthalten keine Angaben über dich und lassen sich keiner Person zuordnen. Dort liegen also keine Daten über dich vor, außer E-Mails, die du selbst geschickt hast.
Fragen zu den Daten im Portal (Auskunft, Berichtigung, Löschung) richtest du an Netz Burgenland.

## Verantwortlich und Kontakt

Patrick Schlögl (geister-it)

E-Mail: [patrick-schloegl@gmx.at](mailto:patrick-schloegl@gmx.at)
