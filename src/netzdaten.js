// Feste Daten zu Netzentgelten und Abgaben (nur Strom), Stand 26.12.2026.
// Bei neuen Preisblättern hier ergänzen; die Tests prüfen Aufbau und Plausibilität.

export const STAND = '26.12.2026';

/* ------------------------------------------------------------------ Netzentgelte
 * Quelle: Preisblatt der Netz Burgenland GmbH, Bereich Strom, gültig ab 01.01.2025 bzw. 01.01.2026
 * (SNE-V 2018, Novelle 2025/2026), Netzebene 7. Alle Werte netto, zzgl. 20 % USt.
 *  lp    Netznutzung Leistungspreis als Pauschale in Euro pro Jahr (nicht gemessene Leistung)
 *  ap    Netznutzung Arbeitspreis in Cent/kWh
 *  snap  Sommer-Nieder-Arbeitspreis in Cent/kWh (1.4.–30.9., 10–16 Uhr), ab 2026
 *  loss  Netzverlustentgelt in Cent/kWh
 *  metering  Messentgelt in Euro je Monat (Drehstrom / Wechselstrom)
 *  Klassen: nm = nicht gemessene Leistung (Haushalt), u = unterbrechbar (z. B. Wärmepumpe)
 *
 * 2027: bis zur Umstellung (SNE-T-V 2027, BGBl. II Nr. 381/2026, § 5 Abs. 1 Z 6, nicht gemessene Leistung):
 *  Pauschale 690 Cent im Monat, also 82,80 Euro pro Jahr; ein Messentgelt wird nicht mehr verordnet (metering daher 0);
 *  SNAP und WiNAP gleich hoch.
 *
 * Ab 1.1.2028 Leistungspreis statt Pauschale (siehe POWER_TARIFF). Netz Burgenland stellt mit den meisten Netzbereichen
 *  2028 um (Kärnten und Klagenfurt 1.7.2027, Salzburg 1.10.2027, Kleinwalsertal 1.7.2028; SNE-G-V § 6 Abs. 3a idF
 *  BGBl. II Nr. 372/2026).
 *  lpKw    Euro je kW und Monat: low für den Anteil bis 10 kW, high für den Anteil darüber
 *  winap   Winter-Niedertarif in Cent/kWh (1.10.–31.3., 23–5 Uhr), ab 1.10.2027
 *  Die Preise 2028 sind noch nicht verordnet. Bis dahin rechnet Netzblick mit dem neuen System aus dem Entwurf
 *  der SNE-T-V 2027 (§ 5 Abs. 1 Z 6 lit. a, Bereich Burgenland) als Annahme (assumed).
 *  Die Preise 2028 kommen im Herbst 2027; dann hier nachziehen.
 */
// Netzebene 7 je Netzbereich. Reihenfolge der Zahlen steht jeweils dabei, alles netto.
// 2026: SNE-V 2018 – Novelle 2026, BGBl. II Nr. 305/2025, § 5 Abs. 1 Z 6 und § 6 (Netzverlust).
//   [Arbeitspreis, Sommer-Nieder-Arbeitspreis, unterbrechbar Arbeitspreis, unterbrechbar Sommer-Nieder, Netzverlust] in Cent/kWh
const AREA_2026 = {
  burgenland: [8.46, 6.77, 5.3, 4.24, 0],
  kaernten: [9.67, 7.74, 5.47, 4.38, 0.368],
  klagenfurt: [6.9, 5.52, 4.36, 3.49, 0.578],
  noe: [8.79, 7.03, 6.65, 5.32, 0.384],
  ooe: [6.29, 5.03, 4.09, 3.27, 0.528],
  linz: [5.57, 4.46, 4.85, 3.88, 0.487],
  salzburg: [6.59, 5.27, 3.91, 3.13, 0.357],
  steiermark: [8.82, 7.06, 5.6, 4.48, 0.336],
  graz: [5.17, 4.14, 3.16, 2.53, 0.658],
  tirol: [6.81, 5.45, 5.5, 4.4, 0.293],
  innsbruck: [8.03, 6.42, 4.61, 3.69, 0.453],
  vorarlberg: [4.96, 3.97, 3.6, 2.88, 0.393],
  wien: [6.98, 5.58, 4.21, 3.37, 0.7],
  kleinwalsertal: [17.73, 14.18, 8.7, 6.96, 0.401],
};
// 2027, noch mit Pauschale: Systemnutzungsentgelte-Tarife-Verordnung 2027 (SNE-T-V 2027, BGBl. II Nr. 381/2026 vom 22.12.2026),
// § 5 Abs. 1 Z 6 (nicht gemessene Leistung, unterbrechbar) und § 11 lit. b (Netzverlust). Gleiche Reihenfolge wie 2026;
// der Nieder-Arbeitspreis gilt im Sommer und ab 1.10.2027 auch im Winter.
const AREA_2027 = {
  burgenland: [8.43, 6.74, 6.1, 4.88, 0],
  kaernten: [10.52, 8.42, 6.39, 5.11, 0.667],
  klagenfurt: [6.26, 5.01, 4.79, 3.83, 0.629],
  noe: [7.52, 6.02, 6.8, 5.44, 0.269],
  ooe: [6.42, 5.14, 4.85, 3.88, 0.559],
  linz: [5.96, 4.77, 5.7, 4.56, 0.306],
  salzburg: [6.4, 5.12, 4.49, 3.59, 0.494],
  steiermark: [8.29, 6.63, 6.42, 5.14, 0.346],
  graz: [5.36, 4.29, 4.1, 3.28, 0.707],
  tirol: [6.66, 5.33, 5.82, 4.66, 0.514],
  innsbruck: [8.31, 6.65, 5.45, 4.36, 0.612],
  vorarlberg: [4.21, 3.37, 3.95, 3.16, 0.487],
  wien: [6.58, 5.26, 4.88, 3.9, 0.588],
  kleinwalsertal: [16.67, 13.34, 9.6, 7.68, 0.35],
};
// Neues System mit Leistungspreis. Verordnet ist es erst für Kärnten, Klagenfurt (beide ab 1.7.2027) und Salzburg
// (ab 1.10.2027): SNE-T-V 2027, § 5 Abs. 2. Alle anderen Bereiche stellen 2028 um, ihre Preise sind noch nicht verordnet;
// dort steht als Annahme der Begutachtungsentwurf der SNE-T-V 2027 vom 29.10.2026 (§ 5 Abs. 1 Z 6).
//   [Arbeitspreis, Nieder-Arbeitspreis (Sommer und Winter)] in Cent/kWh, [Leistungspreis bis 10 kW, darüber] in Euro je kW und Monat
const AREA_NEW = {
  burgenland: [6.6, 5.28, 3.4, 5.1],
  kaernten: [7.79, 6.23, 3.51, 5.27],
  klagenfurt: [5.68, 4.54, 2.5, 3.75],
  noe: [6.11, 4.89, 2.61, 3.92],
  ooe: [5.41, 4.33, 2.41, 3.62],
  linz: [5.28, 4.22, 2.57, 3.86],
  salzburg: [5.18, 4.14, 2.1, 3.15],
  steiermark: [6.59, 5.27, 3.21, 4.82],
  graz: [5.17, 4.14, 2.28, 3.42],
  tirol: [4.98, 3.98, 2.45, 3.68],
  innsbruck: [6.74, 5.39, 3.26, 4.89],
  vorarlberg: [3.77, 3.02, 2.0, 3.0],
  wien: [5.58, 4.46, 2.46, 3.69],
  kleinwalsertal: [11.1, 8.88, 5.83, 8.75],
};

function areaTable(id) {
  const a = AREA_2026[id], b = AREA_2027[id], n = AREA_NEW[id];
  const t = {
    2026: {
      nm: { lp: 54.0, ap: a[0], snap: a[1], loss: a[4] },
      u: { lp: 0, ap: a[2], snap: a[3], loss: a[4] },
      metering: { three: 2.4, single: 1.0 },
    },
    2027: {
      nm: { lp: 82.8, ap: b[0], snap: b[1], winap: b[1], loss: b[4] },
      u: { lp: 0, ap: b[2], snap: b[3], winap: b[3], loss: b[4] },
      metering: { three: 0, single: 0 },
    },
    2028: {
      // noch nicht verordnet (in Kärnten, Klagenfurt und Salzburg gelten diese Preise ab der Umstellung schon 2027, siehe gridAt)
      draft: true,
      assumed: true,
      nm: { lp: 0, ap: n[0], snap: n[1], winap: n[1], loss: b[4], lpKw: { low: n[2], high: n[3] } },
      u: { lp: 0, ap: b[2], snap: b[3], winap: b[3], loss: b[4], lpKw: null },
      metering: { three: 0, single: 0 },
    },
  };
  // 2025 ist nur für Netz Burgenland hinterlegt; in den anderen Bereichen rechnet Netzblick ältere Jahre mit 2026
  if (id === 'burgenland') {
    t[2025] = {
      nm: { lp: 48.0, ap: 7.26, snap: null, loss: 0 },
      u: { lp: 0, ap: 4.49, snap: null, loss: 0 },
      metering: { three: 2.4, single: 1.0 },
    };
  }
  return t;
}

/** Netzentgelte aller 14 Netzbereiche: Kennung des Bereichs → Jahr → Preise (Aufbau wie oben beschrieben) */
export const GRID_BY_AREA = Object.fromEntries(Object.keys(AREA_2026).map((id) => [id, areaTable(id)]));
export const GRID_AREAS = Object.keys(GRID_BY_AREA);

/** Netzentgelte des Netzbereichs, in dem gerade gerechnet wird. Ohne Wahl: Burgenland. */
export let GRID = GRID_BY_AREA.burgenland;
export let GRID_AREA = 'burgenland';
/** Name des Netzbetreibers für Überschriften und Aufstellungen */
export let GRID_NAME = 'Netz Burgenland';
/** Netzbereich wechseln (nach der Wahl des Netzbetreibers). Unbekannte Bereiche rechnen mit Burgenland → false */
export function setGridArea(id, name = 'Netz Burgenland') {
  const known = Object.prototype.hasOwnProperty.call(GRID_BY_AREA, id);
  GRID_AREA = known ? id : 'burgenland';
  GRID = GRID_BY_AREA[GRID_AREA];
  GRID_NAME = name;
  applyPowerSwitch(GRID_AREA);
  return known;
}

/** Entgelt für Messleistungen je Kalendermonat (netto), bis 2026 */
export const METERING = GRID_BY_AREA.burgenland[2026].metering; // Drehstromzählung / Wechselstromzählung

/** Sommer-Niedertarif: April bis September, 10 bis 16 Uhr */
export const SNAP_WINDOW = { fromMonth: 3, toMonth: 8, fromHour: 10, toHour: 16 };
/** Winter-Niedertarif: Oktober bis März, 23 bis 5 Uhr, erstmals ab 1. Oktober 2027 */
export const WINAP_WINDOW = { fromMonth: 9, toMonth: 2, fromHour: 23, toHour: 5, since: new Date(2027, 9, 1) };

/* ------------------------------------------------------------------ Leistungspreis ab 2028
 * Verrechnet wird je Zählpunkt und Monat die höchste Viertelstunde (kWh × 4 = kW), auf zwei
 * Kommastellen gerundet. Der Anteil bis 10 kW kostet lpKw.low, der Anteil darüber lpKw.high.
 * Quellen: SNE-T-V 2027 (BGBl. II Nr. 381/2026, § 5; für die Preise 2028 der Begutachtungsentwurf), FAQ der E-Control
 * zur neuen Tarifstruktur, Umstellungstermine je Netzbereich: SNE-G-V § 6 Abs. 3a idF BGBl. II Nr. 372/2026.
 */
export const POWER_YEAR = 2028;
/** Netzbereiche mit eigenem Termin (SNE-G-V § 6 Abs. 3a). Alle anderen stellen am 1. Jänner POWER_YEAR um. */
export const POWER_SWITCH = { kaernten: new Date(2027, 6, 1), klagenfurt: new Date(2027, 6, 1), salzburg: new Date(2027, 9, 1), kleinwalsertal: new Date(2028, 6, 1) };
const MONTH_NAMES = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/**
 * since, early, fromText, fromShort, status und when gelten für den gewählten Netzbereich (setGridArea):
 *   since: Tag der Umstellung, early: schon 2027 und damit verordnet,
 *   fromText: „Jänner 2028“ oder „Juli 2027“, fromShort: „2028“ oder „Juli 2027“.
 */
export const POWER_TARIFF = {
  since: new Date(POWER_YEAR, 0, 1),
  early: false,
  fromText: `Jänner ${POWER_YEAR}`,
  fromShort: String(POWER_YEAR),
  limitKw: 10,
  status: '',
  when: '',
  sources: [
    { label: 'Fragen und Antworten zur neuen Tarifstruktur (E-Control)', url: 'https://www.e-control.at/konsumenten/faq-neue-tarifstruktur' },
    { label: 'Umstellung je Netzbereich: Verordnung BGBl. II Nr. 372/2026 (Rechtsinformationssystem des Bundes)', url: 'https://www.ris.bka.gv.at/eli/bgbl/II/2026/372' },
    { label: 'Netzpreise 2027: Tarifverordnung BGBl. II Nr. 381/2026 (Rechtsinformationssystem des Bundes)', url: 'https://www.ris.bka.gv.at/eli/bgbl/II/2026/381' },
    { label: 'Preise für 2028 (Annahme): Entwurf der Tarifverordnung vom Oktober 2026 (E-Control, PDF)', url: 'https://www.e-control.at/documents/d/guest/snt-v-2027-begutachtungsentwurf-pdf' },
  ],
};

function applyPowerSwitch(id) {
  const own = POWER_SWITCH[id] || null;
  const since = own || new Date(POWER_YEAR, 0, 1);
  const early = since.getFullYear() < POWER_YEAR;
  POWER_TARIFF.since = since;
  POWER_TARIFF.early = early;
  POWER_TARIFF.fromText = `${MONTH_NAMES[since.getMonth()]} ${since.getFullYear()}`;
  POWER_TARIFF.fromShort = own ? POWER_TARIFF.fromText : String(POWER_YEAR);
  POWER_TARIFF.status = early
    ? 'Preise für 2027 laut Tarifverordnung der E-Control'
    : `Preise für ${POWER_YEAR} noch nicht verordnet, bis dahin Annahme aus dem Entwurf der E-Control vom Oktober 2026`;
  POWER_TARIFF.when = own
    ? `Dein Netzbereich stellt am 1. ${POWER_TARIFF.fromText} um. Bis dahin gilt noch die Pauschale.`
    : `${id === 'burgenland' ? 'Netz Burgenland' : 'Dein Netzbereich'} stellt ${POWER_YEAR} um, Kärnten und Klagenfurt schon am 1. Juli 2027, Salzburg am 1. Oktober 2027. Bis dahin gilt noch die Pauschale.`;
}
applyPowerSwitch('burgenland');

/* ------------------------------------------------------------------ Flexible Entnahme
 * Wer dem Netzbetreiber erlaubt, einen Teil der Leistung zeitweise einzuschränken, zahlt für diesen Teil
 * einen verringerten Leistungspreis.
 * Regeln: SNE-G-V (BGBl. II Nr. 299/2026) § 10 Abs. 2 Z 2 lit. b, Abs. 3 bis 5 und § 32 Abs. 5:
 *   flexibler Anteil mindestens 4 kW, auf Netzebene 7 bleiben mindestens 4 kW fest (also ab 8 kW Leistung), außer die
 *   gesamte Leistung ist einschränkbar,
 *   zwei Zeiträume von je zwei Stunden täglich, Vereinbarung grundsätzlich auf zehn Jahre,
 *   Viertelstundenwerte müssen dafür verarbeitet werden dürfen, anzubieten spätestens ab 1. Oktober 2027.
 * Preis: SNE-T-V 2027 (BGBl. II Nr. 381/2026), § 10: 25 % des Leistungspreises bis 10 kW
 *   (Kärnten 87,75 bei 351 Cent/kW, Klagenfurt 62,50 bei 250, Salzburg 52,50 bei 210). Wer im eingeschränkten Zeitraum
 *   über dem festen Anteil liegt, zahlt nach § 10 Abs. 3 das Zehnfache des Leistungspreises zusätzlich.
 */
export const FLEX = {
  minFlexKw: 4,
  minFixedKw: 4,
  windowsPerDay: 2,
  windowHours: 2,
  years: 10,
  offerBy: new Date(2027, 9, 1),
  priceShare: 0.25,
  penaltyFactor: 10,
  sources: [
    { label: 'Systemnutzungsentgelte-Grundsatzverordnung, § 10 (E-Control, PDF)', url: 'https://www.e-control.at/documents/d/guest/v_sne_01_26__verordnung_zum_beschluss-pdf' },
    { label: 'Tarifverordnung SNE-T-V 2027, § 10 (E-Control, PDF)', url: 'https://www.e-control.at/documents/d/guest/sne-t-v-2027_beschluss_samt_erlaeuterungen-pdf' },
    { label: 'Stromnetztarife: Informationen der E-Control', url: 'https://www.stromnetztarife.at' },
  ],
};

/* ------------------------------------------------------------------ Steuern und Abgaben (bundesweit)
 *  eAbgabe   Elektrizitätsabgabe in Cent/kWh. 2026 für Haushalte 0,1 ct (Lastprofil H0), sonst 0,82 ct; die Senkung gilt
 *            nur für 2026, ab 1.1.2027 wieder 1,5 ct für alle. Quelle: Elektrizitätsabgabegesetz § 4 und § 7 idF BGBl. I Nr. 95/2025
 *  pauschale Erneuerbaren-Förderpauschale in Euro pro Zählpunkt und Jahr, Netzebene 7
 *            Quelle: Erneuerbaren-Förderpauschale-Verordnung 2025 (BGBl. II Nr. 416/2024), gilt 2025–2027.
 *            Für 2027 per Gesetz ausgesetzt: EAG § 73 Abs. 1 idF BGBl. I Nr. 112/2026
 *  beitrag   Erneuerbaren-Förderbeitrag, Netzebene 7: Euro pro Zählpunkt und Jahr, Cent/kWh Arbeit, Cent/kWh Netzverlust
 *            Quellen: Erneuerbaren-Förderbeitragsverordnung 2025 (BGBl. II Nr. 419/2024) und 2026 (BGBl. II Nr. 301/2025).
 *            2027 ausgesetzt: Aussendung des BMWET vom 10.12.2026, Bundesrat 16.12.2026 (Parlamentskorrespondenz 1258)
 *  suspended true: Pauschale und Beitrag werden in diesem Jahr nicht eingehoben (Hinweis in der App)
 */
export const LEVIES = {
  2025: {
    eAbgabe: { household: 1.5, other: 1.5 },
    pauschale: 19.02,
    beitrag: { nm: { year: 4.695, ap: 0.737, loss: 0.059 }, u: { year: 0, ap: 0.435, loss: 0.059 } },
  },
  2026: {
    eAbgabe: { household: 0.1, other: 0.82 },
    pauschale: 19.02,
    beitrag: { nm: { year: 3.796, ap: 0.583, loss: 0.037 }, u: { year: 0, ap: 0.347, loss: 0.037 } },
  },
  2027: {
    suspended: true,
    eAbgabe: { household: 1.5, other: 1.5 },
    pauschale: 0,
    beitrag: { nm: { year: 0, ap: 0, loss: 0 }, u: { year: 0, ap: 0, loss: 0 } },
  },
};

export const VAT = 0.2;

/**
 * Amtliche Quellen für Netzentgelte, Abgaben und Marktdaten. Google Play verlangt bei Behördeninformationen
 * Links zu den Originalquellen und einen Hinweis, dass die App keine Behörde vertritt (in App und Beschreibung).
 */
export const OFFICIAL_SOURCES = [
  { label: 'Netzentgelte 2027: Tarifverordnung BGBl. II Nr. 381/2026 (Rechtsinformationssystem des Bundes)', url: 'https://www.ris.bka.gv.at/eli/bgbl/II/2026/381', levies: true },
  { label: 'Netzentgelte bis 2026: Systemnutzungsentgelte-Verordnung 2018 (Rechtsinformationssystem des Bundes)', url: 'https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=20010107', levies: true },
  { label: 'Neue Tarifstruktur und Leistungspreis (E-Control)', url: 'https://www.e-control.at/konsumenten/faq-neue-tarifstruktur' },
  { label: 'Elektrizitätsabgabe (Bundesministerium für Finanzen)', url: 'https://www.bmf.gv.at/themen/steuern/steuern-von-a-bis-z/elektrizitaetsabgabe.html', levies: true },
  { label: 'Erneuerbaren-Förderbeitrag (Bundesministerium für Wirtschaft, Energie und Tourismus)', url: 'https://www.bmwet.gv.at/Services/Publikationen/publikationen-energie/erneuerbaren-foerderbeitragsverordnung.html', levies: true },
  { label: 'Erneuerbaren-Förderpauschale 2027 ausgesetzt: BGBl. I Nr. 112/2026 (Rechtsinformationssystem des Bundes)', url: 'https://www.ris.bka.gv.at/eli/bgbl/I/2026/112', levies: true },
  { label: 'Börsenpreise: SMARD.de (Bundesnetzagentur)', url: 'https://www.smard.de/home' },
  { label: 'Netzpreise und Preisblatt von Netz Burgenland', url: 'https://netzburgenland.at/strom/netzpreis/', area: 'burgenland' },
];
/** Quellen, die für den gewählten Netzbereich gelten (Einträge mit area nur dort) */
export const sourcesHere = (list) => list.filter((s) => !s.area || s.area === GRID_AREA);
export const GOV_DISCLAIMER = 'Netzblick ist eine private App von geister-it. Sie vertritt keine Behörde oder staatliche Stelle, auch nicht die E-Control, und steht in keiner Verbindung zu Netz Burgenland oder einem anderen Netzbetreiber. Alle Werte ohne Gewähr; maßgeblich sind die verlinkten Originalquellen und deine Rechnung.';

export const PRICE_SOURCES = [
  { label: 'Preisblatt Strom der Netz Burgenland (Downloadcenter)', url: 'https://netzburgenland.at/downloadcenter/', area: 'burgenland' },
  { label: 'Netzpreis erklärt (Netz Burgenland)', url: 'https://netzburgenland.at/strom/netzpreis/', area: 'burgenland' },
  ...OFFICIAL_SOURCES.filter((s) => s.levies),
  { label: 'Tarifkalkulator der E-Control', url: 'https://www.e-control.at/tarifkalkulator' },
];
export const TARIFF_CALCULATOR = 'https://www.e-control.at/tarifkalkulator';

/* ------------------------------------------------------------------ Störung und Kontakt
 * Quellen: netzburgenland.at/service/stoerungs-und-pannendienst/ und netzburgenland.at/kontakt/
 */
export const OUTAGE = {
  hotline: { label: 'Störungsdienst', number: '0800 888 9009', tel: '+438008889009', note: 'rund um die Uhr, 7 Tage die Woche, 365 Tage im Jahr' },
  emergency: { label: 'Stromnotruf', number: '02682 66626', tel: '+43268266626', note: 'im Notfall' },
  map: 'https://analytics.netzburgenland.at/stoerungsinfo',
  report: 'https://netzburgenland.at/service/stoerungs-und-pannendienst/',
  safety: 'https://netzburgenland.at/strom/sicherheitshinweise/',
  source: 'https://netzburgenland.at/service/stoerungs-und-pannendienst/',
};

/** Vollständige Datenschutzerklärung auf der Website (Inhalt wie DATENSCHUTZ.md; derselbe Text liegt zusätzlich im öffentlichen Gist für die Stores) */
export const PRIVACY_URL = 'https://netzblick.at/#datenschutz';

/* global __STORE__ */
/** Paket für einen Store von Apple ('mac': Mac App Store, 'ios': App Store; beim Bauen gesetzt: scripts/build.mjs), sonst leer */
export const STORE = typeof __STORE__ !== 'undefined' ? __STORE__ : '';

/**
 * Unterstützen: nur in den Desktop-Programmen von GitHub und aus dem Microsoft Store. In der Android-App verbieten
 * die Google-Play-Regeln Links zu Zahlungen außerhalb von Google Play, in den Stores von Apple die Regeln von Apple;
 * die Pakete für App Store und Mac App Store enthalten die Links deshalb gar nicht.
 */
export const DONATE = typeof __STORE__ !== 'undefined' && __STORE__ ? [] : [
  { id: 'paypal', label: 'Kaffee spendieren über PayPal', url: 'https://paypal.me/geisterit' },
  { id: 'github', label: 'Über GitHub Sponsors', url: 'https://github.com/sponsors/xionix3' },
];

export const CONTACT = {
  company: 'Netz Burgenland GmbH',
  address: 'Kasernenstraße 9, 7000 Eisenstadt',
  phone: { label: 'Kundentelefon', number: '0800 888 9001', tel: '+438008889001', hours: 'Mo–Do 8–16 Uhr, Fr 8–12 Uhr' },
  email: 'info@netzburgenland.at',
  form: 'https://netzburgenland.at/kontaktformular/',
  centers: {
    hours: 'Mo–Fr 8–12 Uhr',
    phone: { number: '05 7790', tel: '+4357790' },
    list: [
      { name: 'Eisenstadt', address: 'Kasernenstraße 9, 7000 Eisenstadt' },
      { name: 'Neusiedl am See', address: 'Wiener Straße 76, 7100 Neusiedl am See' },
      { name: 'Oberpullendorf', address: 'Wiener Straße 11, 7350 Oberpullendorf' },
      { name: 'Oberwart', address: 'Graf Erdödystraße 8, 7400 Oberwart' },
      { name: 'Güssing', address: 'Wiener Straße 47, 7540 Güssing' },
    ],
  },
  topics: [
    { label: 'Smart Meter: Fragen und Antworten', url: 'https://netzburgenland.at/smart-meter/fragen-und-antworten' },
    { label: 'Zählerstand melden', url: 'https://netzburgenland.at/service/zaehlerstand-melden' },
    { label: 'Stromanschluss', url: 'https://netzburgenland.at/strom/stromanschluss' },
    { label: 'Stromeinspeisung (Photovoltaik)', url: 'https://netzburgenland.at/strom/photovoltaik' },
    { label: 'Bürgerenergie und Energiegemeinschaften', url: 'https://netzburgenland.at/service/buergerenergie' },
    { label: 'Netz Kundenportal', url: 'https://portal.netzburgenland.at/' },
    { label: 'Smart-Meter-Portal', url: 'https://smartmeter.netzburgenland.at/' },
  ],
  source: 'https://netzburgenland.at/kontakt/',
};

/* ------------------------------------------------------------------ Energiegemeinschaften */
export const EC_TYPES = {
  CC: 'Bürgerenergiegemeinschaft',
  RC_R: 'Erneuerbare-Energie-Gemeinschaft (regional)',
  RC_L: 'Erneuerbare-Energie-Gemeinschaft (lokal)',
  RC: 'Erneuerbare-Energie-Gemeinschaft',
  GC: 'Gemeinschaftliche Erzeugungsanlage',
};
export const ecTypeLabel = (t) => EC_TYPES[t] || EC_TYPES[String(t || '').split('_')[0]] || (t ? `Gemeinschaft (${t})` : 'Gemeinschaft');

/* ------------------------------------------------------------------ Dynamische Tarife (Vorlagen)
 * Energiepreis brutto = (Börsenpreis EPEX Spot AT + |Börsenpreis| × pct %) × 1,2 + ct
 * ct: Aufschlag in Cent/kWh brutto, gp: Grundgebühr in Euro/Monat brutto, interval: Preisraster in Minuten.
 * Werte laut Preisblättern und Tarifseiten der Anbieter (Stand siehe stand); die App zeigt sie nur als Vorlage,
 * alle Felder sind änderbar. Bei Änderungen der Anbieter hier anpassen.
 */
export const DYNAMIC_PROVIDERS = [
  {
    id: 'awattar', name: 'aWATTar HOURLY', ct: 1.8, pct: 0, gp: 4.58, interval: 60, gpOnce: true,
    info: 'Börsenpreis als Stundenmittel + 1,50 ct netto',
    stand: 'November 2026', url: 'https://www.awattar.at/tariffs/hourly',
  },
  {
    id: 'smartenergy', name: 'smartENERGY smartCONTROL', ct: 1.44, pct: 0, gp: 2.99, interval: 60,
    info: 'Börsenpreis stündlich + Abwicklungsgebühr 1,20 ct netto',
    stand: 'Preisblatt ab Februar 2024', url: 'https://www.smartenergy.at/smartcontrol',
  },
  {
    id: 'verbund', name: 'VERBUND V-Strom Spot', ct: 1.56, pct: 4, gp: null, interval: 15,
    info: 'Börsenpreis + 4 % des Betrags + 1,30 ct netto; Grundpreis laut deinem Vertrag',
    stand: 'Produktblatt 2025', url: 'https://www.verbund.com/de-at/privatkunden/strom',
  },
  {
    id: 'oekostrom', name: 'oekostrom oekoSpot+', ct: 1.8, pct: 0, gp: 2.16, interval: 60,
    info: 'Börsenpreis stündlich + Abwicklungsgebühr 1,50 ct netto',
    stand: 'Produktblatt Oktober 2024', url: 'https://oekostrom.at/spot-preis/',
  },
  { id: 'other', name: 'Anderer Anbieter', ct: null, pct: 0, gp: null, interval: 15, info: 'Werte aus deinem Preisblatt eintragen' },
];
