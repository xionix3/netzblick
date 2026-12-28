// Österreichische Stromnetzbetreiber: die Netzbereiche der E-Control und alle kleinen Netzbetreiber (Stand 2.12.2026).
// ready: Netzblick kann sich dort anmelden und die Daten holen (mit echtem Konto getestet).
// api: offizielle Schnittstelle des Netzbetreibers mit einem Schlüssel, den man sich selbst erstellt (Beta, siehe salzburg.js).
// portal: Adresse des Portals für Kundinnen und Kunden (dort lädt man die Datei für den Import herunter).
// portal2: zweites Portal, falls der Netzbetreiber Messwerte und Verträge getrennt anbietet (Netz Burgenland).
// Alle anderen erscheinen in der Auswahl ausgegraut, bis sie angebunden und getestet sind.
// Recherche zu Portalen und Schnittstellen: netzblick-intern/NETZBETREIBER.md
//
// powerSince: Umstellung auf den Leistungspreis laut Systemnutzungsentgelte-Grundsatzverordnung, § 6 Abs. 3a
// idF BGBl. II Nr. 372/2026 (Tag nach dem Ende der Pauschale je Netzbereich).

export const DEFAULT_OPERATOR = 'burgenland';

/** Bundesländer (Kennung = Netzbereich des Landesnetzbetreibers) */
export const LAND_NAMES = {
  burgenland: 'Burgenland', wien: 'Wien', noe: 'Niederösterreich', ooe: 'Oberösterreich', salzburg: 'Salzburg',
  steiermark: 'Steiermark', kaernten: 'Kärnten', tirol: 'Tirol', vorarlberg: 'Vorarlberg',
};

/** Die Netzbereiche der E-Control mit ihrem Netzbetreiber (Netzentgelte, Umstellung auf den Leistungspreis) */
export const OPERATORS = [
  { id: 'burgenland', portal: 'https://smartmeter.netzburgenland.at/enview/enView.Portal/', portal2: 'https://portal.netzburgenland.at/', name: 'Netz Burgenland', area: 'Burgenland', code: 'AT009000', land: 'burgenland', ready: true, powerSince: '2028-01-01' },
  { id: 'wien', name: 'Wiener Netze', area: 'Wien', code: 'AT001000', land: 'wien', portal: 'https://smartmeter-web.wienernetze.at/', powerSince: '2028-01-01' },
  { id: 'noe', name: 'Netz Niederösterreich', area: 'Niederösterreich', code: 'AT002000', land: 'noe', portal: 'https://smartmeter.netz-noe.at/', powerSince: '2028-01-01' },
  { id: 'ooe', name: 'Netz Oberösterreich', area: 'Oberösterreich', code: 'AT003000', land: 'ooe', portal: 'https://eservice.netzooe.at/app/', powerSince: '2028-01-01' },
  { id: 'linz', name: 'LINZ NETZ', area: 'Linz', code: 'AT003100', land: 'ooe', powerSince: '2028-01-01' },
  { id: 'salzburg', name: 'Salzburg Netz', area: 'Salzburg', code: 'AT004000', land: 'salzburg', portal: 'https://www.salzburgnetz.at/portal', api: 'salzburg', powerSince: '2027-10-01' },
  { id: 'steiermark', name: 'Energienetze Steiermark', area: 'Steiermark', code: 'AT008000', land: 'steiermark', portal: 'https://portal.e-netze.at/', powerSince: '2028-01-01' },
  { id: 'graz', name: 'Stromnetz Graz', area: 'Graz', code: 'AT008100', land: 'steiermark', portal: 'https://webportal.stromnetz-graz.at/', powerSince: '2028-01-01' },
  { id: 'kaernten', name: 'Kärnten Netz', area: 'Kärnten', code: 'AT007000', land: 'kaernten', portal: 'https://services.kaerntennetz.at/meinPortal/', powerSince: '2027-07-01' },
  { id: 'klagenfurt', name: 'Energie Klagenfurt', area: 'Klagenfurt', code: 'AT007100', land: 'kaernten', portal: 'https://www.stw.at/', powerSince: '2027-07-01' },
  { id: 'tirol', name: 'TINETZ', area: 'Tirol', code: 'AT005000', land: 'tirol', portal: 'https://netzkundenportal.tinetz.at/', powerSince: '2028-01-01' },
  { id: 'innsbruck', name: 'Innsbrucker Kommunalbetriebe', area: 'Innsbruck', code: 'AT005100', land: 'tirol', portal: 'https://www.ikb.at/netzkundenportal', powerSince: '2028-01-01' },
  { id: 'vorarlberg', name: 'Vorarlberger Energienetze', area: 'Vorarlberg', code: 'AT006000', land: 'vorarlberg', portal: 'https://webportal.vorarlbergnetz.at/', powerSince: '2028-01-01' },
].map((o) => ({ ...o, bereich: o.id }));

/**
 * Alle übrigen Verteilernetzbetreiber (Stadtwerke, E-Werke, Genossenschaften), Stand 2.12.2026.
 * code: Marktpartnerkennung = Anfang der Zählpunktnummer. Sie gehören zum Netzbereich ihres Bundeslands
 * (gleiche Netzentgelte), nur das Kleinwalsertal ist ein eigener Netzbereich.
 * Quellen: Verzeichnisse auf smartmeter-portal.at und stromliste.at.
 */
export const SMALL_OPERATORS = [
  ['AT007240', 'aae-wasserkraft', 'AAE Wasserkraft', 'kaernten'],
  ['AT008310', 'bad-gleichenberger-energie', 'Bad Gleichenberger Energie', 'steiermark'],
  ['AT008730', 'ew-ebner', 'E-Werk Ebner', 'steiermark'],
  ['AT008210', 'ew-goesting', 'E-Werk Gösting', 'steiermark'],
  ['AT002250', 'ew-schwaighofer', 'E-Werk Schwaighofer', 'noe'],
  ['AT003460', 'ebner-strom', 'Ebner Strom', 'ooe'],
  ['AT008510', 'elektrizitaetsgenossenschaft-laintal', 'Elektrizitätsgenossenschaft Laintal', 'steiermark'],
  ['AT004110', 'ew-bad-hofgastein', 'E-Werk Bad Hofgastein', 'salzburg'],
  ['AT005540', 'ew-gries-am-brenner', 'E-Werk Gries am Brenner', 'tirol'],
  ['AT008110', 'ew-kindberg', 'E-Werk Kindberg', 'steiermark'],
  ['AT008570', 'ew-fernitz', 'E-Werk Fernitz', 'steiermark'],
  ['AT008620', 'ew-groebming', 'E-Werk Gröbming', 'steiermark'],
  ['AT008650', 'ew-mariahof', 'E-Werk Mariahof', 'steiermark'],
  ['AT003310', 'ew-perg', 'E-Werk Perg', 'ooe'],
  ['AT005460', 'ew-prantl', 'E-Werk Prantl', 'tirol'],
  ['AT005340', 'ew-schattwald', 'E-Werk Schattwald', 'tirol'],
  ['AT005480', 'ew-winkler', 'E-Werk Winkler', 'tirol'],
  ['AT008450', 'ew-bad-radkersburg', 'E-Werke Bad Radkersburg', 'steiermark'],
  ['AT002210', 'ew-eisenhuber', 'E-Werke Eisenhuber', 'noe'],
  ['AT005110', 'ew-reutte', 'E-Werke Reutte', 'tirol'],
  ['AT005490', 'elektrowerk-assling', 'Elektrowerk Assling', 'tirol'],
  ['AT005330', 'elektrowerkgenossenschaft-hopfgarten-i-def', 'Elektrowerkgenossenschaft Hopfgarten i. Def.', 'tirol'],
  ['AT003200', 'energie-ried', 'Energie Ried', 'ooe'],
  ['AT006230', 'energieversorgung-kleinwalsertal', 'Energieversorgung Kleinwalsertal', 'vorarlberg'],
  ['AT008580', 'lugitsch-gruppe', 'Lugitsch Gruppe', 'steiermark'],
  ['AT003300', 'eww-wels', 'eww Wels', 'ooe'],
  ['AT008770', 'feistritzthaler-elektrizitaetswerk', 'Feistritzthaler Elektrizitätswerk', 'steiermark'],
  ['AT008130', 'feistritzwerke-steweag', 'Feistritzwerke-STEWEAG', 'steiermark'],
  ['AT005120', 'hallag-kommunal-hall-in-tirol', 'HALLAG Kommunal (Hall in Tirol)', 'tirol'],
  ['AT005650', 'kommunalbetriebe-rinn', 'Kommunalbetriebe Rinn', 'tirol'],
  ['AT003510', 'kraftwerk-glatzing-ruestorf-kwg', 'Kraftwerk Glatzing-Rüstorf (KWG)', 'ooe'],
  ['AT005210', 'kraftwerk-haim', 'Kraftwerk Haim', 'tirol'],
  ['AT002300', 'licht-und-kraftstromvertrieb-opponitz', 'Licht- und Kraftstromvertrieb Opponitz', 'noe'],
  ['AT002130', 'licht-und-kraftvertrieb-hollenstein-an-der-ybbs', 'Licht- und Kraftvertrieb Hollenstein an der Ybbs', 'noe'],
  ['AT008420', 'versorgungsbetriebe-neumarkt', 'Versorgungsbetriebe Neumarkt', 'steiermark'],
  ['AT006220', 'montafonerbahn', 'Montafonerbahn', 'vorarlberg'],
  ['AT008430', 'murauer-stadtwerke', 'Murauer Stadtwerke', 'steiermark'],
  ['AT002270', 'polsterer-kerres-ruttin', 'Polsterer Kerres Ruttin', 'noe'],
  ['AT005370', 'stw-imst', 'Stadtwerke Imst', 'tirol'],
  ['AT008360', 'evu-mureck', 'EVU Mureck', 'steiermark'],
  ['AT002110', 'stw-amstetten', 'Stadtwerke Amstetten', 'noe'],
  ['AT006110', 'stw-feldkirch', 'Stadtwerke Feldkirch', 'vorarlberg'],
  ['AT008470', 'stw-hartberg', 'Stadtwerke Hartberg', 'steiermark'],
  ['AT008160', 'stw-judenburg', 'Stadtwerke Judenburg', 'steiermark'],
  ['AT008170', 'stw-kapfenberg', 'Stadtwerke Kapfenberg', 'steiermark'],
  ['AT005130', 'stw-kitzbuehel', 'Stadtwerke Kitzbühel', 'tirol'],
  ['AT008180', 'stw-koeflach', 'Stadtwerke Köflach', 'steiermark'],
  ['AT005140', 'stw-kufstein', 'Stadtwerke Kufstein', 'tirol'],
  ['AT008190', 'stw-muerzzuschlag', 'Stadtwerke Mürzzuschlag', 'steiermark'],
  ['AT005150', 'stw-schwaz', 'Stadtwerke Schwaz', 'tirol'],
  ['AT008490', 'stw-trofaiach', 'Stadtwerke Trofaiach', 'steiermark'],
  ['AT005160', 'stw-woergl', 'Stadtwerke Wörgl', 'tirol'],
  ['AT002230', 'wuesterstrom-e-werk', 'wüsterstrom E-Werk', 'noe'],
  ['AT008550', 'evu-braunstein', 'EVU Braunstein', 'steiermark'],
  ['AT005550', 'anton-kittel-muehle-plaika-tirol', 'Anton Kittel Mühle Plaika (Tirol)', 'tirol'],
  ['AT002220', 'anton-kittel-muehle-plaika', 'Anton Kittel Mühle Plaika', 'noe'],
  ['AT003900', 'ew-altenfelden', 'E-Werk Altenfelden', 'ooe'],
  ['AT008410', 'ew-unzmarkt-frauenburg', 'E-Werk Unzmarkt-Frauenburg', 'steiermark'],
  ['AT003920', 'ew-dietrichschlag', 'E-Werk Dietrichschlag', 'ooe'],
  ['AT008740', 'ew-gleinstaetten', 'E-Werk Gleinstätten', 'steiermark'],
  ['AT003590', 'ew-ranklleiten', 'E-Werk Ranklleiten', 'ooe'],
  ['AT002900', 'ew-sarmingstein', 'E-Werk Sarmingstein', 'noe'],
  ['AT008540', 'ew-sigl', 'E-Werk Sigl', 'steiermark'],
  ['AT005470', 'ew-stadler', 'E-Werk Stadler', 'tirol'],
  ['AT008910', 'ew-stubenberg', 'E-Werk Stubenberg', 'steiermark'],
  ['AT004130', 'ew-august-lechner', 'E-Werk August Lechner', 'salzburg'],
  ['AT002910', 'ew-clam', 'E-Werk Clam', 'ooe'],
  ['AT008460', 'ew-poelsler', 'E-Werk Pölsler', 'steiermark'],
  ['AT008370', 'ew-muerzsteg', 'E-Werk Mürzsteg', 'steiermark'],
  ['AT006210', 'ew-frastanz', 'E-Werke Frastanz', 'vorarlberg'],
  ['AT005630', 'elektrogenossenschaft-weerberg', 'Elektrogenossenschaft Weerberg', 'tirol'],
  ['AT003910', 'ew-redlmuehle-drack', 'E-Werk Redlmühle (Drack)', 'ooe'],
  ['AT008720', 'elektrowerk-schoeder', 'Elektrowerk Schöder', 'steiermark'],
  ['AT009220', 'energie-guessing', 'Energie Güssing', 'burgenland'],
  ['AT003580', 'energieversorgungs-gmbh-auberg', 'Energieversorgungs GmbH Auberg', 'ooe'],
  ['AT008560', 'envesta', 'ENVESTA', 'steiermark'],
  ['AT008330', 'evu-niklasdorf', 'EVU Niklasdorf', 'steiermark'],
  ['AT003570', 'ew-mathe', 'E-Werk Mathe', 'ooe'],
  ['AT005320', 'ewa-st-anton', 'EWA St. Anton', 'tirol'],
  ['AT002290', 'forstverwaltung-neuhaus', 'Forstverwaltung Neuhaus', 'noe'],
  ['AT002280', 'forstverwaltung-seehof', 'Forstverwaltung Seehof', 'noe'],
  ['AT005350', 'gemeindewerke-kematen', 'Gemeindewerke Kematen', 'tirol'],
  ['AT008690', 'gertraud-schafler', 'Gertraud Schafler', 'steiermark'],
  ['AT006240', 'getzner-textil', 'Getzner Textil', 'vorarlberg'],
  ['AT002400', 'h-polsterer-u-mitgesellschafter', 'H. Polsterer u. Mitgesellschafter', 'noe'],
  ['AT008950', 'ing-peter-boehm', 'Ing. Peter Böhm', 'steiermark'],
  ['AT008930', 'joh-pengg', 'Joh. Pengg', 'steiermark'],
  ['AT003520', 'k-u-f-drack', 'K. u. F. Drack', 'ooe'],
  ['AT003470', 'karlstrom', 'KARLSTROM', 'ooe'],
  ['AT008250', 'klausbauer-wasser-kraft', 'Klausbauer Wasser Kraft', 'steiermark'],
  ['AT005600', 'kommunalbetriebe-hopfgarten', 'Kommunalbetriebe Hopfgarten', 'tirol'],
  ['AT005690', 'kraftwerk-reinisch', 'Kraftwerk Reinisch', 'tirol'],
  ['AT008970', 'kraut-e-werk', 'Kraut E-Werk', 'kaernten'],
  ['AT002120', 'licht-und-kraftstromvertrieb-goestling-an-der-ybbs', 'Licht- und Kraftstromvertrieb Göstling an der Ybbs', 'noe'],
  ['AT004120', 'lichtgenossenschaft-neukirchen', 'Lichtgenossenschaft Neukirchen', 'salzburg'],
  ['AT008990', 'ew-tassotti', 'E-Werk Tassotti', 'steiermark'],
  ['AT008390', 'evu-eibiswald', 'EVU Eibiswald', 'steiermark'],
  ['AT008630', 'p-k-energieversorgung', 'P.K. Energieversorgung', 'steiermark'],
  ['AT003540', 'reverterasches-elektrizitaetswerk', 'Reverterasches Elektrizitätswerk', 'ooe'],
  ['AT008850', 'schwarz-wagendorffer-co-e-werk', 'Schwarz, Wagendorffer & Co E-Werk', 'steiermark'],
  ['AT008440', 'stadtbetriebe-mariazell', 'Stadtbetriebe Mariazell', 'steiermark'],
  ['AT008350', 'staedtische-betriebe-rottenmann', 'Städtische Betriebe Rottenmann', 'steiermark'],
  ['AT008140', 'stw-bruck-an-der-mur', 'Stadtwerke Bruck an der Mur', 'steiermark'],
  ['AT008150', 'stw-fuerstenfeld', 'Stadtwerke Fürstenfeld', 'steiermark'],
  ['AT008120', 'stw-voitsberg', 'Stadtwerke Voitsberg', 'steiermark'],
  ['AT005610', 'wasserkraft-soelden', 'Wasserkraft Sölden', 'tirol'],
  ['', 'alfenzwerke', 'Alfenzwerke', 'vorarlberg'],
  ['', 'ew-koetschach', 'E-Werk Kötschach', 'kaernten'],
  ['', 'ew-neudau', 'E-Werk Neudau', 'steiermark'],
  ['', 'ew-dandler', 'E-Werk Dandler', 'tirol'],
  ['', 'elektrowerk-hechenblaikner', 'Elektrowerk Hechenblaikner', 'tirol'],
  ['', 'kneidinger-1880', 'Kneidinger 1880', 'ooe'],
].map(([code, id, name, land]) => ({ id, name, code: code || null, land, bereich: id === 'energieversorgung-kleinwalsertal' ? 'kleinwalsertal' : land, area: LAND_NAMES[land], small: true }))
  .sort((a, b) => a.name.localeCompare(b.name, 'de'));
SMALL_OPERATORS.find((o) => o.bereich === 'kleinwalsertal').powerSince = '2028-07-01';

/** Alle Netzbetreiber Österreichs */
export const ALL_OPERATORS = [...OPERATORS, ...SMALL_OPERATORS];

/** Netzbetreiber aus der Zählpunktnummer (AT + 6 Ziffern Marktpartnerkennung) */
export function operatorForMeter(zaehlpunkt) {
  const m = /^AT(\d{6})/.exec(String(zaehlpunkt || '').replace(/\s+/g, ''));
  return m ? ALL_OPERATORS.find((o) => o.code === `AT${m[1]}`) || null : null;
}

/**
 * Weitere Datenquellen, die später dazukommen sollen.
 * EDA-Portal: nur für Marktteilnehmer, etwa Betreiber einer Energiegemeinschaft (Registrierung über ebUtilities.at).
 */
export const FUTURE_SOURCES = [
  { id: 'eda', name: 'EDA-Portal', area: 'Energiegemeinschaften', why: 'Zugang nur für Betreiber einer Energiegemeinschaft' },
];

export const operatorById = (id) => ALL_OPERATORS.find((o) => o.id === id) || null;

/** So kommt man im jeweiligen Portal zur Datei mit den Messwerten, wo der Weg bekannt ist (Stand 2026) */
const EXPORT_HOW = {
  wien: 'Unter „Verbrauchsdaten“ den „Datenexport“ öffnen, Zeitraum und „Viertelstundenwerte“ wählen und auf „Exportieren“ tippen.',
  noe: 'Den Reiter „Verbrauch“ öffnen, auf „Jahr“ stellen und unter „Download“ die Tabelle mit den 15-Minuten-Werten (CSV) nehmen.',
  ooe: 'Beim Vertrag die „Verbrauchsübersicht“ öffnen, den Zeitraum wählen und die ausgewählten Daten herunterladen.',
  linz: 'Unter „Meine Verbräuche auswerten“ den Zeitraum wählen und die Verbräuche als CSV-Datei exportieren.',
  klagenfurt: 'Oben auf das Zeichen zum Anmelden tippen. Danach „Zu deinen Kunden-, Energie- und Verbrauchsdaten“ und „Zu den Energiedaten“ öffnen und dort die Verbrauchswerte herunterladen.',
  kaernten: 'Unter „meine.messwerte“ den „Profildownload“ öffnen, den Zähler wählen und herunterladen.',
  salzburg: 'Bei „Anlagendetails“ die Anlage wählen und die Daten über das Menü mit den drei Strichen herunterladen.',
  tirol: 'Unter „Zähler“ die „Verbrauchshistorie“ öffnen, den Zeitraum wählen und die Rohdaten als CSV herunterladen.',
  'ew-clam': 'Auf „Strom“ gehen, den Zeitraum auf „Tag“ stellen (nur dann kommen Viertelstundenwerte) und die angezeigten Werte als CSV speichern.',
  'stw-kufstein': 'Die „Verbrauchsübersicht“ öffnen, Zeitraum und „Stundenwerte“ wählen, aktualisieren und ganz unten auf „Excel“ tippen.',
  'hallag-kommunal-hall-in-tirol': 'In der „Verbrauchsübersicht“ die „Expertenvariante“ öffnen, Zeitraum und Auflösung „Stunde“ wählen, aktualisieren und unten auf „Excel“ tippen.',
};
export const exportHow = (o) => EXPORT_HOW[o.id] || null;

/** Adresse eines Portals, wie man sie eintippt → https-Adresse oder null */
export function portalAddress(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+:\d/.test(t) ? t : `https://${t.replace(/^\/+/, '')}`);
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.protocol === 'https:' && /^[^.]+(\.[^.]+)*\.[a-z]{2,}$/i.test(u.hostname) && !u.username ? u.href : null;
  } catch { return null; }
}

/** Wo man Viertelstundenwerte einschaltet */
export const quarterHint = (o) => (o.id === 'burgenland'
  ? 'Einschalten kannst du sie im Kundenportal von Netz Burgenland unter „Zustimmungen“ mit „Aktivierung Opt-In“.'
  : `Einschalten kannst du sie im Portal von ${o.name}, meist unter „Opt-in“ oder „Zustimmungen“.`);

/** Gewählter Netzbetreiber aus den Einstellungen; Bestandsnutzer sind immer Netz Burgenland */
export function currentOperator(settings) {
  const o = operatorById(settings && settings.operator);
  return o && o.ready ? o : operatorById(DEFAULT_OPERATOR);
}

/** Portale, die für alle Netzbetreiber gelten (Vorschläge bei „Portal erkunden“) */
export const SHARED_PORTALS = [
  { id: 'eda', name: 'EDA-Portal', url: 'https://prod.eda-portal.at/' },
];

/** Hat jemand schon gewählt (oder ist schon angemeldet gewesen)? Dann gleich zur Anmeldung */
export const operatorChosen = (settings) => !!(settings && operatorById(settings.operator));

/** Netzbetreiber der laufenden Sitzung, auch wenn er (noch) nur über den Datei-Import geht */
export const chosenOperator = (settings) => operatorById(settings && settings.operator) || operatorById(DEFAULT_OPERATOR);
