# Datenschutzerklärung für Netzblick

Stand: 29. Dezember 2026

Netzblick ist eine nicht-kommerzielle App von Patrick Schlögl (geister-it), für Android, iPhone und iPad und als Programm für Windows, macOS und Linux. Sie zeigt dir die Daten deines Smart Meters, für alle Stromnetze in Österreich:

- **Netz Burgenland:** Netzblick meldet sich mit deinem Zugang direkt an und liest die Messwerte aus dem Verbrauchsdatenportal sowie Anlagen-, Vertrags- und Abrechnungsdaten aus dem Kundenportal.
- **Salzburg Netz (Beta):** Netzblick holt deine Messwerte über die offizielle Schnittstelle des Netzbetreibers. Dafür gibst du deine Kundennummer und einen API-Schlüssel ein, den du dir im Serviceportal selbst erstellst. Dein Passwort erfährt Netzblick nicht. Du kannst stattdessen auch mit einer Datei arbeiten.
- **Alle anderen Netzbetreiber:** Netzblick liest die Datei mit deinen Verbrauchswerten, die du im Portal deines Netzbetreibers herunterlädst. Auf Wunsch öffnet es das Portal dafür in einem eigenen Fenster („Im Portal holen“). Anmelden und herunterladen kannst nur du selbst.

Diese Erklärung beschreibt, welche Daten die App verarbeitet und wohin sie fließen. Sie gilt für alle Fassungen: aus Google Play, dem App Store, dem Mac App Store, dem Microsoft Store und für die Downloads von GitHub.

## Kurz gesagt

- Netzblick hat **keinen eigenen Server für deine Daten**. Der Entwickler erhält nichts von dir, außer du schickst selbst etwas ab: Feedback, eine kurze Rückmeldung, ob die Werte stimmen, oder einen Bericht über den Aufbau eines Portals oder einer Datei (ohne Inhalte).
- Bei Netz Burgenland verbindet sich die App mit den Portalen **smartmeter.netzburgenland.at** und **api.portal.netzburgenland.at**, bei Salzburg Netz mit der Schnittstelle **api.salzburgnetz.at**, jeweils verschlüsselt über HTTPS. Bei allen anderen Netzbetreibern verbindet sie sich von sich aus mit keinem Portal: Deine Werte kommen aus der Datei, die du selbst herunterlädst, und bleiben auf deinem Gerät. Wählst du „Im Portal holen“, öffnet die App das Portal deines Netzbetreibers in einem eigenen Fenster, und du meldest dich dort selbst an.
- Wenn du die Seite **Börsenpreis** öffnest oder einen **dynamischen Stromtarif** einträgst, lädt die App zusätzlich die öffentlichen Börsenpreise von **api.energy-charts.info** (Fraunhofer ISE), für Österreich und für den Vergleich auch für Nachbarländer. Antwortet dieser Dienst nicht oder ist er ausgelastet, kommen dieselben Preise von **www.smard.de** (Bundesnetzagentur). Dabei werden nur Preiszone und Zeitraum abgefragt, keine Daten über dich.
- Wenn du den **PV-Rechner** verwendest, lädt die App Sonnendaten von **re.jrc.ec.europa.eu** (PVGIS, Gemeinsame Forschungsstelle der Europäischen Kommission). Abgefragt werden nur die Mitte deines Bundeslands, Dachneigung und Ausrichtung, nicht deine Adresse und keine Messwerte.
- Die **Tarifliste** (öffentliche Preise der Lieferanten) lädt die App von **raw.githubusercontent.com** (GitHub). Dabei wird nichts über dich übertragen.
- **Energiegemeinschaft in der Nähe** (Seite „Sparen“) öffnet auf deinen Tipp die Plattform „Strom verbindet“ des Klima- und Energiefonds (**stromverbindet.energiegemeinschaften.gv.at**) im Browser. Im Link steht die Postleitzahl deines Zählpunkts, sonst nichts.
- **KI-Chat** (freiwillig, nur auf geeigneten Geräten): Schaltest du ihn ein, lädt die App einmalig ein Sprachmodell von **huggingface.co** (Hugging Face). Dabei sieht Hugging Face wie jeder Webserver deine IP-Adresse; es wird nichts über dich oder deinen Zähler übertragen. Fragen, Antworten und die dafür verwendeten Messwerte werden nur auf deinem Gerät gerechnet und verlassen es nicht. Den Fortschritt des Downloads zeigt eine Benachrichtigung; ab Android 14 läuft er als vom Nutzer gestartete Datenübertragung auch bei geschlossener App.
- Vom Kundenportal und von der Schnittstelle von Salzburg Netz werden Daten nur **gelesen**. Die App ändert dort nichts.
- Es gibt **keine Werbung, kein Tracking, keine Analyse- oder Absturzdienste** von Dritten.

## Welche Daten verarbeitet werden

| Daten | Zweck | Wo sie gespeichert werden |
|---|---|---|
| Benutzername bzw. E-Mail-Adresse und Passwort deines Portal-Zugangs (nur Netz Burgenland) | Anmeldung beim Portal von Netz Burgenland | Nur wenn „Angemeldet bleiben“ aktiv ist: auf deinem Gerät, geschützt durch den Schlüsselspeicher des Systems (siehe „Je nach Gerät“) |
| Optional: eigene Zugangsdaten für das Kundenportal (nur wenn du sie eingibst) | Anmeldung beim Kundenportal, falls es ein anderes Konto ist | wie oben, verschlüsselt auf deinem Gerät |
| Kundennummer und API-Schlüssel (nur Salzburg Netz) | Abruf der Messwerte über die offizielle Schnittstelle | Nur wenn „Verbunden bleiben“ aktiv ist: auf deinem Gerät, geschützt durch den Schlüsselspeicher des Systems (siehe „Je nach Gerät“) |
| Sitzungs-Token beider Portale | Abruf deiner Daten nach der Anmeldung. Das Smart-Meter-Portal liefert bei der Anmeldung auch ein Token für das Kundenportal (gleiche Anmeldung von Netz Burgenland). | nur im Arbeitsspeicher, bis die App beendet wird |
| Zählpunkte, Adresse, Messwerte, Zählerstände | Anzeige, Diagramme, Auswertungen | Zwischenspeicher auf deinem Gerät für die Offline-Anzeige |
| Zählpunktnummern und Messwerte von Salzburg Netz | Anzeige, Diagramme, Auswertungen | auf deinem Gerät, bis du dich abmeldest |
| Importierte Datei mit Verbrauchswerten (andere Netzbetreiber) | Anzeige, Diagramme, Auswertungen | auf deinem Gerät, bis du „Import beenden“ wählst |
| Adresse des Portals (nur, wenn du sie bei einem kleinen Netzbetreiber selbst einträgst) | Öffnen des Portals mit „Im Portal holen“ | auf deinem Gerät |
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
Kundennummer und API-Schlüssel gehen nur an Salzburg Netz (api.salzburgnetz.at). Netzblick fragt dort die Anlagen zu deiner Kundennummer ab, behält davon nur die Zählpunktnummern und holt dann deren Messwerte. Den Schlüssel kannst du im Serviceportal jederzeit löschen; danach bekommt Netzblick keine Daten mehr.
Bei der Abfrage der Börsenpreise sieht der Betreiber von api.energy-charts.info (Fraunhofer-Institut für Solare Energiesysteme ISE) wie jeder Webserver deine IP-Adresse, bei einem Ausfall ebenso der Betreiber von www.smard.de (Bundesnetzagentur); Zugangsdaten, Zählpunkte oder Messwerte werden dorthin nicht übertragen.
Beim PV-Rechner gilt dasselbe für den Server von PVGIS (Europäische Kommission): Er sieht deine IP-Adresse und die Mitte deines Bundeslands, sonst nichts. Bei der Tarifliste sieht GitHub deine IP-Adresse, sonst nichts.
Für die Verarbeitung deiner Daten auf den Servern deines Netzbetreibers gilt dessen Datenschutzerklärung.

## Je nach Gerät

Was hier über Zugangsdaten und „Angemeldet bleiben“ steht, gilt bei Salzburg Netz genauso für Kundennummer, API-Schlüssel und „Verbunden bleiben“.

**Android**

- Zugangsdaten werden bei „Angemeldet bleiben“ verschlüsselt gespeichert (AES-256-GCM, der Schlüssel liegt im Android Keystore).
- Android-Backups sind für Netzblick deaktiviert. Es landen keine Daten der App in Cloud-Sicherungen.
- Die App kommt über Google Play. Google erfährt dabei, was es bei jeder App erfährt (Installation, Absturzberichte, wenn du sie teilst).

**iPhone und iPad**

- Zugangsdaten liegen bei „Angemeldet bleiben“ im Schlüsselbund des Geräts (nur auf diesem Gerät, nicht in Backups).
- „Im Portal holen“ und „Portal erkunden“ nutzen ein eigenes Fenster mit flüchtigem Speicher: Cookies und Anmeldung im Portal sind weg, sobald du es schließt.
- Die App kommt über den App Store bzw. TestFlight. Apple erfährt dabei, was es bei jeder App erfährt (Installation, Absturzberichte, wenn du sie teilst).

**Windows, macOS und Linux**

- Zugangsdaten werden bei „Angemeldet bleiben“ im **Schlüsselbund des Betriebssystems** gespeichert: Windows-Anmeldeinformationsverwaltung, macOS-Schlüsselbund bzw. unter Linux der Secret Service (z. B. GNOME-Schlüsselbund oder KWallet). Gibt es unter Linux keinen solchen Dienst, speichert Netzblick die Zugangsdaten nicht.
- Einstellungen und Zwischenspeicher liegen im Benutzerordner des Programms auf deinem Computer.
- **Download von GitHub:** Beim Start fragt das Programm bei **GitHub** nach, ob es eine neue Version gibt. Dabei sieht GitHub wie jeder Webserver deine IP-Adresse; Daten über dich oder deinen Zähler werden nicht übertragen.
- **Microsoft Store und Mac App Store:** Hier aktualisiert der Store das Programm, Netzblick fragt nicht selbst bei GitHub nach. Microsoft bzw. Apple erfahren dabei, was sie bei jeder App aus ihrem Store erfahren.
- Exportierte Dateien speicherst du selbst an einem Ort deiner Wahl.
- Beim Deinstallieren unter Windows kannst du auswählen, dass auch die Programmdaten gelöscht werden. Gespeicherte Zugangsdaten entfernt „Abmelden“.

## Antwort melden

Unter jeder Antwort des KI-Chats kannst du „Antwort melden“ wählen. Die Antwort wird dann ausgeblendet, und dein E-Mail-Programm öffnet eine vorbereitete Nachricht mit Frage und Antwort an den Entwickler. Gesendet wird sie nur, wenn du sie selbst abschickst.

## Datei-Import

Bei Netzbetreibern, bei denen sich Netzblick noch nicht selbst anmelden kann, liest die App eine Datei mit deinen Verbrauchswerten, die du selbst aus dem Portal deines Netzbetreibers herunterlädst. Die Datei und die Werte daraus bleiben auf deinem Gerät. „Import beenden“ löscht sie wieder.

Mit **„Im Portal holen“** öffnet Netzblick das Portal deines Netzbetreibers in einem eigenen Fenster. Du meldest dich dort selbst an, direkt beim Netzbetreiber, und lädst die Datei herunter wie im Browser. Netzblick liest dort weder deine Eingaben noch dein Passwort und schreibt nichts mit. Es übernimmt nur die Dateien, die du in diesem Fenster herunterlädst. Sie landen nicht im Ordner für Downloads. Am iPhone, am iPad und am Computer liegen sie dabei kurz in einem temporären Ordner und werden dort gleich wieder gelöscht. Nach dem Schließen löscht Netzblick die Anmeldung in diesem Fenster (Cookies und Speicher des Portals), am Desktop läuft es im privaten Modus. Was der Netzbetreiber über deinen Besuch in seinem Portal speichert, steht in dessen Datenschutzerklärung.

Erkennt Netzblick eine Datei nicht, zeigt es dir ihren Aufbau: Spaltentitel, Trennzeichen und die Schreibweise von Datum und Zahlen. Alle Buchstaben und Ziffern des Inhalts sind ersetzt. Diesen Bericht kannst du mit „An Netzblick senden“ direkt oder per E-Mail an den Entwickler schicken (siehe „Portal erkunden“). Gesendet wird er nur, wenn du ihn selbst abschickst.

## Stimmen die Werte?

Hast du zum ersten Mal Werte eines Netzbetreibers eingelesen, fragt Netzblick auf der Übersicht einmal, ob sie stimmen. Eine Antwort ist freiwillig. Gesendet wird sie nur, wenn du auf „Ja, passt“ tippst oder bei „Nein“ einen Grund auswählst und auf „Senden“ tippst. Dasselbe gilt für „Problem melden“, wenn im Fenster des Portals keine Datei angekommen ist.

Die Rückmeldung enthält nur feste Angaben: deine Antwort aus der Auswahl, den Namen des Netzbetreibers, den Weg (Portal, Datei oder Schnittstelle), die Adresse des Portals ohne alles, was dahinter steht (zum Beispiel smartmeter-web.wienernetze.at), die Art der Datei (zum Beispiel CSV mit Viertelstundenwerten), die Version von Netzblick und die Art des Geräts mit der Version von System und Browser. Messwerte, Zählpunktnummer, Dateiname und Zugangsdaten sind nie dabei, und ein Feld für freien Text gibt es nicht. Sie nimmt denselben Weg wie ein Bericht aus „Portal erkunden“.

## Feedback geben

Unter „Feedback geben“ schreibst du eine Nachricht an den Entwickler. Sie öffnet sich in deinem E-Mail-Programm und wird nur gesendet, wenn du sie dort abschickst. Auf Wunsch stehen darunter die Version von Netzblick, die Art des Geräts, dein Netzbetreiber und die Seite, auf der du gerade warst. Messwerte, Zählpunktnummern und Zugangsdaten sind nie dabei. Wie bei jeder E-Mail sieht der Empfänger deine E-Mail-Adresse.

## Portal erkunden

Mit „Portal erkunden“ kannst du freiwillig helfen, dass Netzblick einen weiteren Netzbetreiber anbinden kann. Netzblick öffnet dafür die Seite deines Netzbetreibers in einem eigenen Fenster. Du meldest dich dort selbst an, direkt beim Netzbetreiber. Netzblick liest weder deine Eingaben noch dein Passwort.

Während du dir im Portal deinen Verbrauch ansiehst, notiert Netzblick, wie das Portal seine Daten holt: welche Adressen es abruft, wie die Felder heißen und welche Art von Werten sie enthalten (Text, Zahl, Datum). Messwerte, Zählpunktnummern, Namen, Adressen, Passwörter und Anmelde-Tokens werden schon im Fenster des Portals ersetzt und gelangen nicht in den Bericht. Am Ende siehst du den ganzen Bericht und entscheidest, ob du ihn weitergibst: mit „An Netzblick senden“ direkt an den Entwickler, per E-Mail, über „Teilen“ mit einer App deiner Wahl oder über die Zwischenablage. Ohne dein Zutun verlässt nichts dein Gerät.

Bei „An Netzblick senden“ geht genau der angezeigte Bericht über einen kleinen Empfangsdienst des Entwicklers (**netzblick-berichte.geister-it.at**, betrieben bei Cloudflare, ohne Protokoll) in eine private Ablage bei GitHub. Mitgeschickt werden nur der Name des Netzbetreibers, der Name des Portals und die Version von Netzblick. Es gibt dabei kein Konto, keine Kennung und keine Absenderadresse; wie bei jedem Abruf im Internet sieht der Dienst kurz deine IP-Adresse, speichert sie aber nicht. Dasselbe gilt für den Bericht über den Aufbau einer Datei beim Datei-Import und über den Aufbau einer Antwort von Salzburg Netz, die Netzblick nicht lesen kann. Auch darin stehen keine Kundennummer, kein Schlüssel, keine Zählpunktnummer und keine Messwerte.

Nach dem Schließen löscht Netzblick die Anmeldung in diesem Fenster wieder (Cookies und Speicher des Portals). Am Desktop läuft das Fenster im privaten Modus.

## CSV-Export

Wenn du „CSV teilen“ verwendest, erzeugt die App eine Datei mit den angezeigten Messwerten. Du wählst selbst aus, an wen bzw. welche App du sie weitergibst.

## Löschen

- **Abmelden** (Menü oder Konto) löscht gespeicherte Zugangsdaten beider Portale, den Zwischenspeicher der Messwerte und die Gespräche mit dem Geist.
- **Abmelden bei Salzburg Netz** löscht Kundennummer, API-Schlüssel und die geholten Messwerte vom Gerät. Im Serviceportal gilt der Schlüssel weiter, bis er abläuft oder du ihn dort löschst.
- **Import beenden** (Menü) löscht die importierten Werte vom Gerät.
- **Gespräche löschen** (Seite „Frag den Geist“) entfernt einzelne oder alle Gespräche.
- **Zwischenspeicher leeren** (Konto) löscht nur die zwischengespeicherten Messwerte.
- **Deinstallieren** entfernt alle Daten der App vom Gerät.

## Berechtigungen (Android)

Netzblick benötigt die Berechtigung **Internet**, um die Portale zu erreichen. Für die Erinnerung an Rabatt- oder Bindungsende und an günstige Stunden fragt die App einmal nach **Benachrichtigungen**; die Erinnerung wird nur auf deinem Gerät geplant. Damit sie einen Neustart übersteht, darf die App den Neustart des Geräts empfangen. Für den Download des KI-Modells prüft die App, ob eine Netzverbindung besteht, zeigt den Fortschritt als Benachrichtigung und darf ihn ab Android 14 als vom Nutzer gestartete Datenübertragung im Hintergrund fortführen.

Netzpreise, Abgaben und Kontaktdaten der Netzbetreiber sind fest in der App hinterlegt; dafür werden keine Daten übertragen. Links zu Telefon, E-Mail, Karten oder Webseiten öffnen die jeweilige App auf deinem Gerät.

## Deine Rechte

Die App übermittelt von sich aus keine Daten an den Entwickler. Berichte und Rückmeldungen, die du selbst sendest, enthalten keine Angaben über dich und lassen sich keiner Person zuordnen. Dort liegen also keine Daten über dich vor, außer E-Mails, die du selbst geschickt hast.
Fragen zu den Daten im Portal (Auskunft, Berichtigung, Löschung) richtest du an deinen Netzbetreiber.

Wenn du mir schreibst, verarbeite ich deine E-Mail-Adresse und deine Nachricht, um dir zu antworten (Art. 6 Abs. 1 lit. f DSGVO). Du kannst Auskunft, Berichtigung und Löschung verlangen und dich bei der [österreichischen Datenschutzbehörde](https://www.dsb.gv.at/) beschweren.

## Verantwortlich und Kontakt

Patrick Schlögl (geister-it)
Günstalstraße 25, 7442 Hammerteich, Österreich

E-Mail: [info@netzblick.at](mailto:info@netzblick.at)
Website: [netzblick.at](https://netzblick.at/)
