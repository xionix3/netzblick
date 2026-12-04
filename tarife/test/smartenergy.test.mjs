import { test } from 'node:test';
import assert from 'node:assert/strict';
import adapter, { parseZoneMap, parseChart, zoneYear, TIMES_MAPS } from '../anbieter/smartenergy.mjs';
import { validate } from '../lib/validate.mjs';
import { emptyStore, addObservations, publicView } from '../lib/store.mjs';

// Ausschnitte der echten Seiten (Stand 4. 12. 2026)
const CHART = '<div id="price-chart-wrapper-4" class="price-trend-chart-wrapper" data-product-id="4" data-product-type="flex" data-lines-labels="Off-Peak pro kWh (ct/kWh)|Shoulder pro kWh (ct/kWh)|Peak pro kWh (ct/kWh)" data-chart-labels="2026-01-01|2026-02-01|2026-03-01|2026-04-01|2026-05-01|2026-06-01|2026-07-01|2026-08-01|2026-09-01|2026-10-01|2026-11-01|2026-12-01" data-chart-values="14.23|15.64|11.27|11.46|9.77|11.32|12.24|15.41|17.99|22.15|27.78|30.01xxx16.37|17.99|12.96|13.18|11.24|13.02|14.08|17.41|20.69|25.48|31.94|34.51xxx19.92|21.90|15.78|16.04|13.68|15.85|17.14|21.19|25.18|31.02|38.89|42.01" data-chart-max-price-label=""></div>';
const TIMES_TEXT = `smartTIMES
Grundgebühr pro Monat 2,99 Euro inkl. 20% Ust
Off-Peak
pro kWh
30,01 Cent inkl. 20% Ust
Shoulder pro kWh 34,51 Cent inkl. 20% Ust
Peak pro kWh 42,01 Cent inkl. 20% Ust
Alle Preisangaben inkl. 20% USt.
Preiszonen für smartTIMES
Dem Tarif smartTIMES liegen drei fixe Energie-Preiszonen zugrunde.
Off-Peak (€)
02:00 – 04:00 Uhr
10:00 – 16:00 Uhr
Shoulder (€€)
00:00 – 02:00 Uhr
09:00 – 10:00 Uhr
16:00 – 17:00 Uhr
22:00 – 24:00 Uhr
Peak (€€€)
06:00 – 09:00 Uhr
17:00 – 22:00 Uhr`;
const PDF_TEXT = `Haupttarif gültig ab 01.12.2026
Produkterklärung smartTIMES: smartTIMES unterteilt sich in drei Preiszonen: Off-Peak als die günstigste Zone, Shoulder als Mittelpreiszone
Preiszonen smartTIMES
Off-Peak (günstig) 02:00–03:59 Uhr & 10:00–15:59 Uhr
Shoulder (mittelpreisig) 00:00–01:59 Uhr, 04:00–05:59 Uhr, 09:00–09:59 Uhr, 16:00–16:59 Uhr & 22:00–23:59 Uhr
Peak (Höchstpreis-Zeit) 06:00–08:59 Uhr & 17:00–21:59 Uhr
00:00 02:00 04:00 06:00 08:00 10:00 12:00 14:00 16:00 18:00 20:00 22:00 24:00
Preis – Off-Peak (aktuell) = Austrian Power Future Base Front Month
Preis – Shoulder (aktuell) = Austrian Power Future Base Front Month + 15 % Aufschlag
Preis – Peak (aktuell) = Austrian Power Future Base Front Month + 40 % Aufschlag`;
const NIGHT_TEXT = `smartNIGHT
Grundgebühr pro Monat 2,99 Euro inkl. 20% Ust
Off-Peak pro kWh
30,01 Cent inkl. 20% Ust
Peak pro kWh 39,01 Cent inkl. 20% Ust
Preiszonen für smartNIGHT
Dem Tarif smartNIGHT liegen zwei Energie-Preiszonen zugrunde.
Off-Peak (€)
23:00 – 07:00 Uhr
Peak (€€€)
07:00 – 23:00 Uhr`;
const NIGHT_CHART = '<div data-lines-labels="Off-Peak pro kWh (ct/kWh)|Peak pro kWh (ct/kWh)" data-chart-labels="2026-10-01|2026-11-01|2026-12-01" data-chart-values="22.15|27.78|30.01xxx28.80|36.12|39.01"></div>';
const U = { times: 'https://www.smartenergy.at/smarttimes', pdf: 'https://www.smartenergy.at/fileadmin/user_upload/downloads/Kundeninformation_und_Preisblatt_-_smartTIMES.pdf', night: 'https://www.smartenergy.at/smartnight' };

test('Stunden der Zonen: Preisblatt vollständig, Seite unvollständig, über Mitternacht', () => {
  const names = ['Off-Peak', 'Shoulder', 'Peak'];
  assert.equal(parseZoneMap(PDF_TEXT.slice(PDF_TEXT.indexOf('Preiszonen smartTIMES')), names), TIMES_MAPS[2026]);
  // auf der Seite fehlen 4–6 Uhr bei Shoulder: lieber kein Ergebnis als ein falsches
  assert.equal(parseZoneMap(TIMES_TEXT.slice(TIMES_TEXT.indexOf('Preiszonen für')), names), null);
  assert.equal(parseZoneMap('Off-Peak (€) 23:00 – 07:00 Uhr Peak (€€€) 07:00 – 23:00 Uhr', ['Off-Peak', 'Peak']), '000000011111111111111110');
  // archivierte Seite 2025
  assert.equal(parseZoneMap('Off-Peak (€) 01:00 – 05:00 Uhr 11:00 – 15:00 Uhr Shoulder (€€) 00:00 – 01:00 Uhr 05:00 – 07:00 Uhr 09:00 – 11:00 Uhr 15:00 – 17:00 Uhr 23:00 – 24:00 Uhr Peak (€€€) 07:00 – 09:00 Uhr 17:00 – 23:00 Uhr', names), TIMES_MAPS[2025]);
  assert.equal(zoneYear('2026-01-15'), 2025);
  assert.equal(zoneYear('2026-02-01'), 2026);
});

test('Diagramm „Preisentwicklung“', () => {
  const c = parseChart(CHART);
  assert.deepEqual(c.names, ['Off-Peak', 'Shoulder', 'Peak']);
  assert.equal(c.months.length, 12);
  assert.deepEqual(c.months[11], { date: '2026-12-01', ct: [30.01, 34.51, 42.01] });
  assert.equal(parseChart('<p>nichts</p>'), null);
});

test('smartTIMES und smartNIGHT: laufender Monat, Verlauf, Zonen je Zonenjahr', () => {
  const pages = [
    { url: U.times, pdf: false, html: `<html>${CHART}</html>`, text: TIMES_TEXT },
    { url: U.pdf, pdf: true, html: null, text: PDF_TEXT },
    { url: U.night, pdf: false, html: NIGHT_CHART, text: NIGHT_TEXT },
  ];
  const { tariffs, problems } = validate(adapter.parse(pages, { date: '2026-12-04' }), adapter);
  assert.deepEqual(problems, []);
  const times = tariffs.filter((t) => t.id === 'smarttimes');
  assert.equal(times.length, 12);
  const now = times.find((t) => !t.asOf);
  assert.deepEqual(now.zones, [{ name: 'Off-Peak', ct: 30.01 }, { name: 'Shoulder', ct: 34.51 }, { name: 'Peak', ct: 42.01 }]);
  assert.equal(now.map, TIMES_MAPS[2026]);
  assert.equal(now.gp, 2.99);
  assert.equal(now.validFrom, '2026-12-01');
  // Jänner 2026 gehört noch zum Zonenjahr 2025
  assert.equal(times.find((t) => t.asOf === '2026-01-01').map, TIMES_MAPS[2025]);
  assert.equal(times.find((t) => t.asOf === '2026-02-01').map, TIMES_MAPS[2026]);
  const night = tariffs.filter((t) => t.id === 'smartnight');
  assert.equal(night.length, 3);
  assert.deepEqual(night.find((t) => !t.asOf).zones.map((z) => z.ct), [30.01, 39.01]);
  assert.equal(night[0].map, '000000011111111111111110');

  // im Speicher: ein Zeitraum je Monat, gleiche Werte am nächsten Tag verlängern nur
  const store = emptyStore();
  const sup = { id: 'smartenergy' };
  for (const t of tariffs.filter((x) => x.asOf)) addObservations(store, sup, [t], t.asOf, { source: 'archive' });
  addObservations(store, sup, tariffs.filter((x) => !x.asOf), '2026-12-04', { complete: true });
  addObservations(store, sup, tariffs.filter((x) => !x.asOf), '2026-12-05', { complete: true });
  const view = publicView(store);
  assert.equal(view.tariffs.some((t) => t.kind === 'zones'), false); // ältere App-Versionen lesen nur tariffs
  const pub = view.zoned.find((t) => t.id === 'smartenergy/smarttimes');
  assert.equal(pub.kind, 'zones');
  assert.equal(pub.periods.length, 12);
  assert.deepEqual([pub.periods[0].from, pub.periods[0].to], ['2026-01-01', '2026-01-31']);
  assert.deepEqual([pub.periods[11].from, pub.periods[11].to], ['2026-12-01', null]);
  assert.equal(pub.periods[11].zones[2].ct, 42.01);
  assert.equal(pub.ended, undefined);
});

test('archivierte Seite allein: Monate bis zum Stichtag, Zonen aus der Tabelle', () => {
  const html = '<div data-lines-labels="Off-Peak pro kWh (ct/kWh)|Shoulder pro kWh (ct/kWh)|Peak pro kWh (ct/kWh)" data-chart-labels="2024-12-01|2025-01-01|2025-02-01" data-chart-values="13.1|14.80|15.2xxx15.07|17.02|17.48xxx18.34|20.71|21.28"></div>';
  const text = 'Grundgebühr pro Monat 2,99 Euro inkl. 20% Ust\nOff-Peak\npro kWh\n14,80 Cent inkl. 20% Ust\nShoulder pro kWh 17,02 Cent inkl. 20% Ust\nPeak pro kWh 20,71 Cent inkl. 20% Ust';
  const out = adapter.parse([{ url: U.times, pdf: false, html, text }], { date: '2025-01-18', archive: true });
  assert.deepEqual(out.map((t) => t.asOf || 'jetzt'), ['2024-12-01', 'jetzt']); // Februar liegt nach dem Stichtag
  assert.equal(out[1].map, TIMES_MAPS[2024]);
  assert.deepEqual(out[1].zones.map((z) => z.ct), [14.8, 17.02, 20.71]);
});

test('Plausibilität: falsche Zonen werden verworfen', () => {
  const base = { name: 'X', kind: 'zones', gp: 3, zones: [{ name: 'A', ct: 10 }, { name: 'B', ct: 20 }], map: '000000111111111111111100' };
  assert.equal(validate([base]).tariffs.length, 1);
  assert.equal(validate([{ ...base, map: '0000' }]).tariffs.length, 0);
  assert.equal(validate([{ ...base, map: '000000000000000000000000' }]).tariffs.length, 0);
  assert.equal(validate([{ ...base, zones: [{ name: 'A', ct: 1000 }, { name: 'B', ct: 20 }] }]).tariffs.length, 0);
});
