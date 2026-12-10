// Einspeisetarife: Marktwerte mit Verlauf (OeMAG-Marktpreis, Referenzmarktwert PV, ÖSPI) und die Angebote
// der Abnehmer mit ihrer Preisformel. Die App rechnet damit deine echte Einspeisung bei jedem Abnehmer durch.
//
// Ein Angebot beschreibt seinen Preis mit calc:
//   { kind: 'index', index: 'oemag' | 'rmw' | 'oespi' | 'oespiQPeak', mult, cutPct, cutMin, floor, tiers, yearStart }
//   { kind: 'spot', interval: 15 | 60, mult, cutPct, cutMin, floor }
//   { kind: 'fixed', ct, tiers, yearStart }
//   { kind: 'published' }   (der Abnehmer veröffentlicht jeden Monat einen Preis; Verlauf in published)
// Preis = Basis × mult − max(|Basis| × cutPct %, cutMin), nicht unter floor, nicht über cap.
// basis: woher die Formel stammt, wenn nicht aus dem Preisblatt des Abnehmers (dann ohne Prüfung). Basis: Marktwert, Börsenpreis
// (Cent/kWh netto) oder ct. tiers: [{upTo: kWh im Jahr, …Abweichungen}], das Jahr beginnt mit Monat yearStart.
// Alle Preise so, wie sie ausbezahlt werden (Cent je kWh, ohne Umsatzsteuer: bei der Einspeisung gilt
// Reverse Charge, Privatpersonen bekommen den Nettobetrag). gp: Grundgebühr in Euro je Monat, so wie sie bezahlt wird.

const MONTHS = { jan: 1, jän: 1, jänner: 1, januar: 1, feb: 2, februar: 2, mrz: 3, mär: 3, märz: 3, apr: 4, april: 4, mai: 5, jun: 6, juni: 6, jul: 7, juli: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, nov: 11, november: 11, dez: 12, dezember: 12 };
const num = (s) => parseFloat(String(s).replace(/\./g, '').replace(',', '.'));
const pad = (n) => String(n).padStart(2, '0');
export const monthOf = (name, year) => { const m = MONTHS[String(name).toLowerCase()]; return m ? `${year}-${pad(m)}` : null; };

/* ------------------------------------------------------------------ Marktwerte */

/** ÖSPI (Indizes 2.0), Monatswerte-PDF der Energieagentur → { oespi: {JJJJ-MM: Base}, oespiQPeak: {JJJJ-Qn: Peak} } in €/MWh */
export function parseOespi(text) {
  const oespi = {};
  const oespiQPeak = {};
  for (const line of String(text).split('\n')) {
    const m = /^\s*(\d{4})-([A-Za-zÄÖÜäöü]{3})\s+(-?[\d.,]+(?:\s+-?[\d.,]+){3,})\s*$/.exec(line);
    if (!m) continue;
    const key = monthOf(m[2], m[1]);
    if (!key) continue;
    const n = m[3].trim().split(/\s+/).map(num);
    // je Gruppe: ÖSPI, Base, Peak, Off-Peak; Monat, dann (am Quartalsbeginn) Quartal und Jahr
    if (n.length >= 4 && isFinite(n[1])) oespi[key] = n[1];
    if (n.length >= 8 && isFinite(n[6])) {
      const q = Math.floor((Number(key.slice(5)) - 1) / 3) + 1;
      oespiQPeak[`${m[1]}-Q${q}`] = n[6];
    }
  }
  return { oespi, oespiQPeak };
}

/** E-Control: „lag der aktuelle Referenzmarktwert im Oktober 2026 … für Photovoltaikanlagen bei 17,71 Cent/kWh“ */
export function parseRmw(text) {
  const out = {};
  const t = String(text).replace(/\s+/g, ' ');
  for (const m of t.matchAll(/Referenzmarktwert im ([A-Za-zäöüÄÖÜ]+) (\d{4})\b[^]{0,240}?Photovoltaik(?:anlagen)? bei (-?[\d.,]+) ?(?:Cent|ct)/gi)) {
    const key = monthOf(m[1], m[2]);
    if (key) out[key] = num(m[3]);
  }
  return out;
}

/** OeMAG: „Der Marktpreis für November 2026 für Photovoltaik … beträgt 14,874 ct/kWh“ */
export function parseOemag(text) {
  const out = {};
  const t = String(text).replace(/\s+/g, ' ');
  for (const m of t.matchAll(/Marktpreis für ([A-Za-zäöüÄÖÜ]+) (\d{4}) für Photovoltaik[^]{0,120}?beträgt (-?[\d.,]+) ?ct\/kWh/gi)) {
    const key = monthOf(m[1], m[2]);
    if (key) out[key] = num(m[3]);
  }
  return out;
}

// Werte vor dem ersten Lauf: von den Seiten der OeMAG und der E-Control nachgetragen (die Seiten zeigen nur den
// neuesten Monat). Referenzmarktwert ab 11/2025 gegengeprüft mit dem Verlauf von vkw „PV-Einspeisetarif Flex“
// (Referenzmarktwert − 0,6 ct), OeMAG 2026 mit den Gutschriften aus dem Forum energiesparhaus.at.
export const SEED = {
  oemag: { '2025-09': 5.892, '2025-10': 9.008, '2025-11': 9.167, '2025-12': 9.167, '2026-01': 8.842, '2026-02': 8.457, '2026-03': 5.72, '2026-04': 6.772, '2026-05': 6.772, '2026-06': 6.772, '2026-07': 6.146, '2026-08': 8.997, '2026-09': 10.168, '2026-10': 14.874, '2026-11': 14.874 },
  rmw: { '2024-10': 6.19, '2024-11': 12.08, '2024-12': 13.32, '2025-01': 13.15, '2025-02': 12.52, '2025-03': 6.41, '2025-04': 2.63, '2025-05': 1.49, '2025-06': 1.61, '2025-07': 5.91, '2025-08': 3.21, '2025-09': 4.84, '2025-10': 8.85, '2025-11': 10.24, '2025-12': 11.26, '2026-01': 13.95, '2026-02': 8.16, '2026-03': 5.94, '2026-04': 1.7, '2026-05': 3.76, '2026-06': 5.55, '2026-07': 6.85, '2026-08': 9.42, '2026-09': 10.53, '2026-10': 17.71 },
};

export const INDICES = [
  { id: 'oemag', name: 'OeMAG-Marktpreis für Photovoltaik', unit: 'ct', web: 'https://www.oem-ag.at/marktpreis', ignoreRobots: true,
    sources: ['https://www.oem-ag.at/marktpreis', { url: 'https://www.oem-ag.at/', optional: true }],
    parse: (pages) => ({ oemag: Object.assign({}, ...pages.map((p) => parseOemag(p.text))) }) },
  { id: 'rmw', name: 'Referenzmarktwert Photovoltaik (§ 13 EAG)', unit: 'ct', web: 'https://www.e-control.at/referenzmarktwert',
    sources: ['https://www.e-control.at/referenzmarktwert'],
    parse: (pages) => ({ rmw: parseRmw(pages[0].text) }) },
  { id: 'oespi', name: 'ÖSPI Monat Base (Indizes 2.0)', unit: '€/MWh', web: 'https://www.energyagency.at/fakten/strompreisindizes',
    sources: ['https://www.energyagency.at/fileadmin/1_energyagency/presseaussendungen/strompreisindex/oespi_gruppe/oespi_gruppe_monatswerte.pdf'],
    parse: (pages) => parseOespi(pages[0].text) },
];
export const INDEX_NAMES = {
  oemag: { name: 'OeMAG-Marktpreis', unit: 'ct', src: 'https://www.oem-ag.at/marktpreis' },
  rmw: { name: 'Referenzmarktwert Photovoltaik', unit: 'ct', src: 'https://www.e-control.at/referenzmarktwert' },
  oespi: { name: 'ÖSPI Monat Base', unit: '€/MWh', src: 'https://www.energyagency.at/fakten/strompreisindizes' },
  oespiQPeak: { name: 'ÖSPI Quartal Peak', unit: '€/MWh', src: 'https://www.energyagency.at/fakten/strompreisindizes' },
};

/* ------------------------------------------------------------------ Angebote */

const flat = (t) => String(t).replace(/\s+/g, ' ');
const findCt = (text, re) => { const m = re.exec(flat(text)); return m ? num(m[1]) : null; };
/** „für November 2026“ → '2026-11' */
const findMonth = (text, re) => { const m = re.exec(flat(text)); return m ? monthOf(m[1], m[2]) : null; };

// Netzgebiete wie in src/netzbetreiber.js: Kennung eines Netzbetreibers oder 'land:<bundesland>'
export const OFFERS = [
  { id: 'oemag/marktpreis', supplier: 'OeMAG', name: 'Marktpreis', web: 'https://www.oem-ag.at/marktpreis',
    src: 'https://www.oem-ag.at/marktpreis', calc: { kind: 'index', index: 'oemag' }, contract: null, maxKwp: 500, areas: null,
    note: 'Abwicklungsstelle für Ökostrom, kein Stromlieferant. Preis für jeden Monat im Nachhinein, zwischen 60 und 100 % des Quartals-Marktpreises. Kündigung frühestens nach 12 Monaten.' },
  { id: 'burgenlandenergie/set1-2-0', supplier: 'Burgenland Energie', name: 'SET1 2.0 (Haushalt bis 30 kW)', web: 'https://www.burgenlandenergie.at/de/service/sonnen-einspeisetarif/',
    src: 'https://assets.burgenlandenergie.at/SET_1_2_0_sonnen_einspeise_tarif_4a81582053.pdf',
    calc: { kind: 'index', index: 'oespi', mult: 0.025 }, contract: 'Stromliefervertrag mit Burgenland Energie am gleichen Zähler', maxKwp: 30, areas: ['burgenland'],
    note: 'Ausgangswert 2,5 × ÖSPI Monat Base ÷ 100, jeden Monat im Voraus. Ab 1. 7. 2027 Verrechnungspauschale 5,19 € netto im Monat.',
    check: { url: 'https://www.burgenlandenergie.at/de/service/sonnen-einspeisetarif/',
      read: (t) => ({ month: findMonth(t, /Abnahmepreis für ([A-Za-zä]+) (\d{4})/i), ct: findCt(t, /Abnahmepreis für [A-Za-zä]+ \d{4}:?\s*(-?[\d,]+) ?Cent/i) }) } },
  { id: 'wienenergie/sonnenstrom-monatsfloater', supplier: 'Wien Energie', name: 'SonnenStrom Monatsfloater', web: 'https://www.wienenergie.at',
    src: 'https://dokumente.wienenergie.at/link/sonnenstrom-monatsfloater/',
    calc: { kind: 'index', index: 'oespi', mult: 0.06 }, contract: 'Stromliefervertrag mit Wien Energie am Standort', maxKwp: 25, areas: null,
    note: 'Ausgangswert 6,0 × ÖSPI Monat Base ÷ 100, jeden Monat im Voraus; ab 2028 Ausgangswert 5,0.',
    check: { url: 'https://dokumente.wienenergie.at/link/sonnenstrom-monatsfloater/',
      read: (t) => ({ month: findMonth(t, /Preisblatt für ([A-Za-zä]+) (\d{4})/i), ct: findCt(t, /Lieferpreis in ct\/kWh\*?\s*(-?[\d,]+)/i) }) } },
  { id: 'evn/sonnenstrom-monat-optima', supplier: 'EVN', name: 'SonnenStrom Monat Optima', web: 'https://www.evn.at',
    src: 'https://www.evn.at/getmedia/af773fd9-b29e-4840-9a56-6514bdf2114e/B920_S_SONNENSTROMMONATMEGA_20260801.pdf',
    calc: { kind: 'index', index: 'oespi', mult: 0.06 }, contract: 'EVN-Haushaltstarif am gleichen Zähler', maxKwp: 49.9, areas: ['noe'],
    note: 'Ausgangswert 6,0 × ÖSPI Monat Base ÷ 100; in einer Energiegemeinschaft 5,0, ohne EVN-Stromvertrag 4,0; ab 2028 je 1,0 weniger. Nur im Netz Niederösterreich.' },
  { id: 'energieag/team-sonne-float', supplier: 'Energie AG', name: 'Team Sonne Float', web: 'https://www.energieag.at/privat/photovoltaik/pv-einspeisung',
    src: 'https://www.energieag.at/teamsonnefloat', calc: { kind: 'index', index: 'rmw', cutMin: 1.5, floor: 0 }, contract: null, maxKwp: 50, areas: null,
    note: 'Referenzmarktwert PV minus 1,5 Cent (wertgesichert), nie unter 0. Preis für jeden Monat im Nachhinein.' },
  { id: 'energieag/team-sonne-loyal-float', supplier: 'Energie AG', name: 'Team Sonne Loyal Float', web: 'https://www.energieag.at/privat/photovoltaik/pv-einspeisung',
    src: 'https://www.energieag.at/teamsonnefloat', calc: { kind: 'index', index: 'rmw', cutMin: 1.5, floor: 2 }, contract: 'Stromliefervertrag mit der Energie AG', maxKwp: 50, areas: null,
    note: 'Referenzmarktwert PV minus 1,5 Cent, mindestens 2 Cent. Preis für jeden Monat im Nachhinein.' },
  { id: 'energiesteiermark/sonnenstrom-flex', supplier: 'Energie Steiermark', name: 'SonnenStrom Flex', web: 'https://www.e-steiermark.com',
    src: 'https://www.e-steiermark.com', calc: { kind: 'index', index: 'rmw', cutPct: 15, cutMin: 1.4 }, contract: 'Stromliefervertrag mit der Energie Steiermark', maxKwp: 50, areas: null,
    note: 'Referenzmarktwert PV minus 15 %, mindestens minus 1,4 Cent; kann in sehr billigen Monaten unter 0 fallen. Preis im Nachhinein.' },
  { id: 'vkw/pv-einspeisetarif-flex', supplier: 'illwerke vkw', name: 'PV-Einspeisetarif Flex', web: 'https://www.vkw.at/pv-einspeisetarif-flex',
    src: 'https://www.vkw.at/pv-einspeisetarif-flex', calc: { kind: 'index', index: 'rmw', cutMin: 0.6, floor: 0 }, contract: null, maxKwp: 100, areas: ['vorarlberg'],
    note: 'Referenzmarktwert PV minus 0,6 Cent, nie unter 0. Nur in Vorarlberg, Smart Meter nötig.' },
  { id: 'vkw/einspeisetarif-dynamisch', supplier: 'illwerke vkw', name: 'PV-Einspeisetarif Dynamisch', web: 'https://www.vkw.at/einspeisetarif-dynamisch',
    src: 'https://www.vkw.at/einspeisetarif-dynamisch', calc: { kind: 'spot', interval: 15, cutMin: 0.62 }, contract: null, maxKwp: 100, areas: ['vorarlberg'],
    note: 'Börsenpreis je Viertelstunde minus 0,62 Cent, auch negativ. Nur in Vorarlberg, Smart Meter nötig.' },
  { id: 'awattar/sunny-spot', supplier: 'aWATTar', name: 'SUNNY Spot 60min', web: 'https://www.awattar.at/tariffs/sunnyspot',
    src: 'https://api.awattar.at/v1/templates/21331573-7a91-46ef-97da-60a5dcd6295a/content?accept-override=application/pdf',
    calc: { kind: 'spot', interval: 60, cutPct: 19 }, contract: null, maxKwp: 50, areas: null, gp: 5.75,
    note: 'Börsenpreis je Stunde minus 19 % seines Betrags, bei negativen Preisen also stärker negativ. Grundgebühr 5,75 € im Monat (einmal je Adresse, auch zusammen mit einem aWATTar-Bezugstarif).' },
  { id: 'awattar/sunny', supplier: 'aWATTar', name: 'SUNNY', web: 'https://www.awattar.at/tariffs/sunny',
    src: 'https://api.awattar.at/v1/templates/4216cee4-f8e5-40fe-94bd-c4b8c760eb24/content?accept-override=application/pdf',
    calc: { kind: 'published' }, contract: null, maxKwp: 50, areas: null, gp: 5.75, seed: { '2026-09': 11.8, '2026-12': 23.781 },
    note: 'Monatspreis nach den Terminpreisen der Strombörse (EEX), jeden Monat im Voraus. Grundgebühr 5,75 € im Monat.',
    published: { url: 'https://api.awattar.at/v1/templates/4216cee4-f8e5-40fe-94bd-c4b8c760eb24/content?accept-override=application/pdf',
      read: (t) => { const m = /Einspeisevergütung\s+(-?[\d,]+)\s*Cent\/kWh[^\n]*\n?\s*(\d{2})\/(\d{4})/i.exec(t); return m ? { [`${m[3]}-${m[2]}`]: num(m[1]) } : null; } } },
  { id: 'salzburgag/solar-einspeisetarif', supplier: 'Salzburg AG', name: 'Solar Einspeisetarif', web: 'https://www.salzburg-ag.at/einspeisetarife',
    src: 'https://www.salzburg-ag.at/content/dam/web18/dokumente/pv/Preisblatt%20Solar_Einspeisetarif_2026.pdf',
    calc: { kind: 'fixed', ct: 2, yearStart: 2, tiers: [{ upTo: 1000, ct: 4 }, { upTo: 3500, ct: 3 }, { ct: 2 }] }, contract: null, maxKwp: 100, areas: null,
    note: 'Fixpreis nach Menge im Abrechnungsjahr (Februar bis Jänner): erste 1.000 kWh 4 Cent, nächste 2.500 kWh 3 Cent, darüber 2 Cent. Bestandskund:innen bekommen bis 31. 1. 2027 einen Bonus (10 / 4 / 2 Cent).',
    check: { url: 'https://www.salzburg-ag.at/content/dam/web18/dokumente/pv/Preisblatt%20Solar_Einspeisetarif_2026.pdf',
      read: (t) => ({ ct: findCt(t, /ersten 1\.000 kWh\s+(\d+(?:,\d+)?) Cent/i) }), expect: () => 4 } },
  { id: 'linzag/mein-sonnenstrom-float', supplier: 'LINZ AG', name: 'Mein Sonnenstrom FLOAT', web: 'https://www.linzag.at/strom/photovoltaik',
    src: 'https://www.linzag.at/media/dokumente/strom_3/pv_bestandskunden/preisblatt-mein-sonnenstrom-float-jun26.pdf',
    calc: { kind: 'index', index: 'oespiQPeak', mult: 0.050096, yearStart: 1, tiers: [{ upTo: 5000 }, { mult: 0.032006 }] }, contract: 'Stromliefervertrag mit LINZ STROM', maxKwp: 100, areas: ['linz'], gp: 4.69,
    note: 'Quartalspreis nach dem ÖSPI Quartal Peak (2. Quartal 2026: 2,88 Cent bei 57,49 €/MWh), ab 5.001 kWh im Jahr weniger. Servicepauschale 56,28 € im Jahr. Nur im Zentralraum Oberösterreich.' },
  // Weitere Abnehmer: Formeln aus einem Vergleich, gegen veröffentlichte Monatswerte nachgerechnet; noch ohne eigene Prüfung
  { id: 'burgenlandenergie/set1-2-0-gewerbe', supplier: 'Burgenland Energie', name: 'SET1 2.0 (Gewerbe, über 30 kW)', web: 'https://www.burgenlandenergie.at/de/service/sonnen-einspeisetarif/',
    src: 'https://assets.burgenlandenergie.at/SET_1_2_0_sonnen_einspeise_tarif_4a81582053.pdf',
    calc: { kind: 'index', index: 'oespi', mult: 0.02 }, contract: 'Stromliefervertrag mit Burgenland Energie am gleichen Zähler', maxKwp: 200, areas: ['burgenland'],
    note: 'Ausgangswert 2,0 × ÖSPI Monat Base ÷ 100, für Gewerbe und Anlagen über 30 kW.' },
  { id: 'evn/sonnenstrom-monat-mega', supplier: 'EVN', name: 'SonnenStrom Monat Mega', web: 'https://www.evn.at',
    src: 'https://www.evn.at/getmedia/af773fd9-b29e-4840-9a56-6514bdf2114e/B920_S_SONNENSTROMMONATMEGA_20260801.pdf',
    calc: { kind: 'index', index: 'oespi', mult: 0.05 }, contract: 'EVN-Haushaltstarif und Mitglied einer Energiegemeinschaft', maxKwp: 49.9, areas: ['noe'],
    note: 'Ausgangswert 5,0 × ÖSPI Monat Base ÷ 100, für Mitglieder einer Energiegemeinschaft. Nur im Netz Niederösterreich.' },
  { id: 'hofer/gruenstrom-sonne', supplier: 'HOFER GRÜNSTROM', name: 'SONNE', web: 'https://www.hofer-grünstrom.at/tarife-zum-geld-sparen', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'index', index: 'rmw', cutMin: 1.5, floor: 0 }, contract: null, maxKwp: 50, areas: null,
    note: 'Referenzmarktwert PV minus 1,5 Cent, nie unter 0.' },
  { id: 'efriends/der-bessere-tarif', supplier: 'eFriends', name: 'der bessere Tarif (FLUX)', web: 'https://www.efriends.at/new/prices/', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'index', index: 'rmw', cutMin: 1.25, floor: 1, cap: 10 }, contract: null, maxKwp: 40, areas: null, gp: 5.99,
    note: 'Referenzmarktwert PV minus 1,25 Cent, mindestens 1 und höchstens 10 Cent. Grundgebühr 5,99 € im Monat, entfällt mit eFriends-Strom.' },
  { id: 'web/floater-m', supplier: 'W.E.B', name: 'Lieferant Floater M', web: 'https://www.web.energy/at-de/privatkunde/gruenstrom-privat', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'index', index: 'rmw', mult: 0.6, floor: 0 }, contract: 'Grünstrom-Vertrag mit W.E.B', maxKwp: 25, areas: null, gp: 3,
    note: '60 % des Referenzmarktwerts PV, nie unter 0. Grundgebühr 3 € im Monat, Smart Meter nötig.' },
  { id: 'maxenergy/x-powr-fair-plus', supplier: 'X-POWR', name: 'fair +', web: 'https://www.maxenergy.at/tarifuebersicht.html?tariff_type=electricity', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 6.65 }, contract: 'Stromliefervertrag mit X-POWR', maxKwp: 50, areas: null, gp: 3,
    note: 'Die ersten 12 Monate fix 6,65 Cent, danach Referenzmarktwert PV minus 2 Cent (nie negativ). Grundgebühr 3 € im Monat, 12 Monate Bindung.' },
  { id: 'smartenergy/smartsunhourly', supplier: 'smartENERGY', name: 'smartSUNHOURLY', web: 'https://www.smartenergy.at/smartcontrol', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'spot', interval: 60, cutPct: 20 }, contract: 'Stromliefervertrag mit smartENERGY', maxKwp: 50, areas: null,
    note: 'Börsenpreis je Stunde minus 20 % seines Betrags, auch bei negativen Preisen. Ohne Viertelstundenwerte gilt smartSUNMONTHLY.' },
  { id: 'kelag/sonnenplus-smart', supplier: 'Kelag', name: 'Sonnenplus Smart', web: 'https://www.kelag.at', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'spot', interval: 60 }, contract: 'Energieliefervertrag mit Kelag, Smart Meter mit Viertelstundenwerten', maxKwp: 249, areas: ['kaernten'],
    note: 'Börsenpreis je Stunde. Nur im Netz von Kärnten Netz.' },
  { id: 'verbund/abnahme-float', supplier: 'VERBUND', name: 'Abnahme-Float', web: 'https://www.verbund.com/de/privat/strom/verbund-strom', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'published' }, contract: 'Stromliefervertrag mit VERBUND', maxKwp: 50, areas: null, seed: { '2026-09': 8.41 },
    note: 'Monatspreis, im Nachhinein festgelegt. Netzblick kennt erst einzelne Monate.' },
  { id: 'tiwag/einspeisevertrag', supplier: 'TIWAG', name: 'Einspeisevertrag', web: 'https://www.tiwag.at/privat/strom/stromprodukte/', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'published' }, contract: 'Stromkunde bei TIWAG', maxKwp: 100, areas: ['tirol'], seed: { '2026-10': 15.31, '2026-11': 15.31, '2026-12': 15.31 },
    note: 'Quartalspreis: 80 % der Strom-Terminpreise (EEX, Quartal Base). 4. Quartal 2026: 15,31 Cent. Nur im Netz von TINETZ.' },
  { id: 'ikb/einspeisung', supplier: 'IKB', name: 'PV-Einspeisung', web: 'https://www.ikb.at/energie/stromtarife-privat', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'published' }, contract: 'Stromkunde bei der IKB', maxKwp: 100, areas: ['innsbruck'], seed: { '2026-10': 15.31, '2026-11': 15.31, '2026-12': 15.31 },
    note: 'Quartalspreis, 4. Quartal 2026: 15,31 Cent. Nur im Netz der IKB.' },
  { id: 'energieried/sonne-plus-26', supplier: 'Energie Ried', name: 'Sonne+27', web: 'https://www.energie-ried.at/index.php/start/strom-privat/strompreise-privat/privat-sonne-27',
    calc: { kind: 'fixed', ct: 3, yearStart: 1, tiers: [{ upTo: 1000, ct: 10 }, { upTo: 4000, ct: 5 }, { ct: 3 }] }, contract: 'Energievertrag mit Energie Ried', maxKwp: 30, areas: null, gp: 3,
    note: 'Gestaffelt nach Menge im Jahr: bis 1.000 kWh 10 Cent, bis 4.000 kWh 5 Cent, darüber 3 Cent (bis 30.000 kWh). Garantiert und gebunden bis 31. 12. 2027. Servicepauschale 3 € im Monat. Preisblatt Sonne+27, gültig für Abschlüsse ab 1. 12. 2026.' },
  { id: 'ewg/pv-ueberschuss-2-0', supplier: 'E-Werk Gösting (Franz)', name: 'PV-Überschussenergie 2.0', web: 'https://www.ewg.at/service/downloads/', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 4, yearStart: 1, tiers: [{ upTo: 1000, ct: 6 }, { ct: 4 }] }, contract: 'Stromliefervertrag mit dem E-Werk Gösting', maxKwp: 25, areas: null, gp: 3,
    note: 'Erste 1.000 kWh im Jahr 6 Cent, darüber 4 Cent. Grundgebühr 3 € im Monat; Einspeisung höchstens so viel wie dein Verbrauch.' },
  { id: 'stw-kapfenberg/einspeisung', supplier: 'Stadtwerke Kapfenberg', name: 'PV-Einspeisung', web: 'https://www.stadtwerke-kapfenberg.at/strompreis.html', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 5 }, contract: 'Stromliefervertrag mit den Stadtwerken Kapfenberg', maxKwp: 20, areas: null, gp: 3,
    note: 'Fixpreis 5 Cent, 12 Monate. Außerhalb des Netzes Kapfenberg 3 € Servicegebühr im Monat (hier eingerechnet).' },
  { id: 'aae/sonnenschein-fix-26', supplier: 'AAE Naturstrom', name: 'Sonnenschein FIX 26', web: 'https://aae.at/stromprodukte/stromprodukte-privat/', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 5 }, contract: 'Stromliefervertrag mit AAE', maxKwp: 10, areas: null, gp: 4.68,
    note: 'Fixpreis 5 Cent, garantiert bis 31. 5. 2027. Grundgebühr 4,68 € im Monat.' },
  { id: 'gutmann/pv-einspeisung', supplier: 'Gutmann', name: 'PV-Einspeisung', web: 'https://www.gutmann.cc', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 3.5 }, contract: 'Stromliefervertrag mit Gutmann', maxKwp: 50, areas: null,
    note: 'Fixpreis 3,5 Cent, garantiert bis 30. 6. 2027.' },
  { id: 'drei/sonne', supplier: 'Drei Energie', name: 'Sonne', web: 'https://www.drei-energie.at/strom.html', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 3 }, contract: 'Stromliefervertrag mit Drei Energie', maxKwp: 50, areas: null, note: 'Fixpreis 3 Cent.' },
  { id: 'gogreenenergy/sonne', supplier: 'go green energy', name: 'sonne', web: 'https://www.gogreenenergy.at/strom.html', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 3 }, contract: 'Stromliefervertrag mit go green energy', maxKwp: 50, areas: null, note: 'Fixpreis 3 Cent.' },
  { id: 'lidl/sonne', supplier: 'Lidl Energie', name: 'Sonne', web: 'https://www.lidl-energie.at/strom.html', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 3 }, contract: 'Stromliefervertrag mit Lidl Energie', maxKwp: 50, areas: null, note: 'Fixpreis 3 Cent.' },
  { id: 'wasserkraft/sonne', supplier: 'Unsere Wasserkraft', name: 'sonne', web: 'https://www.wasserkraft.at', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 3 }, contract: 'Stromliefervertrag mit Unsere Wasserkraft', maxKwp: 50, areas: null, note: 'Fixpreis 3 Cent.' },
  { id: 'stw-amstetten/solar-fix', supplier: 'Stadtwerke Amstetten', name: 'Solar Fix', web: 'https://stadtwerke.amstetten.at/versorgungssicherheit/unsere-tarife', basis: 'Vergleich auf solar-now.at, Stand 26. 10. 2026',
    calc: { kind: 'fixed', ct: 5.1 }, contract: null, maxKwp: null, areas: ['stw-amstetten'], gp: 4.2,
    note: 'Fixpreis 5,1 Cent, garantiert bis 31. 12. 2026. Grundgebühr 4,20 € im Monat je Anlage. Nur im Netz der Stadtwerke Amstetten.' },
];

/* ------------------------------------------------------------------ Lauf */

/** Preis einer Formel für einen Marktwert (wie in der App, für die Prüfung gegen veröffentlichte Preise) */
export function calcPrice(calc, base) {
  if (base == null || !isFinite(base)) return null;
  let p = base * (calc.mult ?? 1) - Math.max((Math.abs(base) * (calc.cutPct ?? 0)) / 100, calc.cutMin ?? 0);
  if (calc.floor != null) p = Math.max(p, calc.floor);
  if (calc.cap != null) p = Math.min(p, calc.cap);
  return p;
}

export function emptyFeedin() { return { indices: {}, offers: {} }; }

/** Marktwerte und Angebote lesen. loadPages(adapter) wie im Tarif-Crawler. → status */
export async function crawlFeedin(store, today, loadPages) {
  store.feedin = store.feedin || emptyFeedin();
  const fi = store.feedin;
  const status = { indices: {}, offers: {} };
  // Startwerte, wo der Speicher noch nichts hat
  for (const [id, vals] of Object.entries(SEED)) {
    const x = (fi.indices[id] = fi.indices[id] || { values: {} });
    for (const [k, v] of Object.entries(vals)) if (x.values[k] == null) x.values[k] = v;
  }
  for (const a of INDICES) {
    try {
      const pages = await loadPages(a);
      const got = await a.parse(pages);
      let n = 0;
      for (const [id, vals] of Object.entries(got)) {
        const x = (fi.indices[id] = fi.indices[id] || { values: {} });
        for (const [k, v] of Object.entries(vals)) if (isFinite(v)) { x.values[k] = v; n++; }
        x.lastOk = today;
      }
      if (!n) throw new Error('keine Werte erkannt');
      status.indices[a.id] = { ok: true, values: n };
      console.log(`✔ Marktwert ${a.name}: ${n} Werte`);
    } catch (e) {
      status.indices[a.id] = { ok: false, error: String(e.message || e).slice(0, 300) };
      console.log(`✖ Marktwert ${a.name}: ${status.indices[a.id].error}`);
    }
  }
  const month = today.slice(0, 7);
  for (const o of OFFERS) {
    const x = (fi.offers[o.id] = fi.offers[o.id] || {});
    if (o.seed) { x.published = x.published || {}; for (const [k, v] of Object.entries(o.seed)) if (x.published[k] == null) x.published[k] = v; }
    const probe = o.published || o.check;
    if (!probe) { status.offers[o.id] = { ok: true, checked: false }; continue; }
    try {
      const pages = await loadPages({ id: o.id, sources: [probe.url], ignoreRobots: true });
      const text = pages.map((p) => p.text).join('\n');
      if (o.published) {
        const vals = probe.read(text);
        if (!vals || !Object.keys(vals).length) throw new Error('kein Preis erkannt');
        x.published = { ...(x.published || {}), ...vals };
      } else {
        const { ct: seen, month: m = month } = probe.read(text) || {};
        if (seen == null) throw new Error('kein Preis erkannt');
        const expect = probe.expect ? probe.expect() : calcPrice(o.calc, (fi.indices[o.calc.index] || { values: {} }).values[m || month]);
        // Weicht der veröffentlichte Preis von der Formel ab, hat der Abnehmer wohl die Formel geändert
        if (expect != null && Math.abs(seen - expect) > 0.06) throw new Error(`Preis ${seen} statt ${Math.round(expect * 10000) / 10000} laut Formel – Preisblatt prüfen`);
      }
      x.lastOk = today;
      status.offers[o.id] = { ok: true };
    } catch (e) {
      status.offers[o.id] = { ok: false, error: String(e.message || e).slice(0, 300) };
      console.log(`✖ Einspeisung ${o.supplier} ${o.name}: ${status.offers[o.id].error}`);
    }
  }
  fi.updated = new Date().toISOString();
  return status;
}

/** Für die App: Marktwerte mit Quelle, Angebote mit Formel und Bedingungen */
export function feedinPublic(fi) {
  if (!fi) return null;
  const indices = {};
  for (const [id, x] of Object.entries(fi.indices || {})) {
    const keys = Object.keys(x.values || {}).sort();
    indices[id] = { ...(INDEX_NAMES[id] || { name: id }), values: Object.fromEntries(keys.map((k) => [k, x.values[k]])), ...(x.lastOk ? { lastOk: x.lastOk } : {}) };
  }
  const offers = OFFERS.map((o) => {
    const x = (fi.offers || {})[o.id] || {};
    const out = { id: o.id, supplier: o.supplier, name: o.name, web: o.web, src: o.src, calc: o.calc, contract: o.contract || null, maxKwp: o.maxKwp || null, areas: o.areas || null, note: o.note };
    if (o.gp) out.gp = o.gp;
    if (o.basis) out.basis = o.basis;
    if (x.published) out.published = Object.fromEntries(Object.keys(x.published).sort().map((k) => [k, x.published[k]]));
    if (x.lastOk) out.checked = x.lastOk;
    return out;
  });
  return { updated: fi.updated || null, indices, offers };
}
