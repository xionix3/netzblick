import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.mjs';
import { analyse, readFile, formatReport, parseNumber, parseDateTime, parseTime, splitRows, decodeBytes } from '../../src/dateiimport.js';
import { binaryKind } from '../../src/tabellen.js';
import { ImportStore, importHttp, toQuarters } from '../../src/importquelle.js';
import { PortalApi } from '../../src/api.js';
import { meterPointsFrom, DataStore } from '../../src/model.js';

const p2 = (n) => String(n).padStart(2, '0');
const de = (d) => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
const hm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const komma = (v, n = 3) => v.toFixed(n).replace('.', ',');
/** n Viertelstunden ab einem Tag, als Zeilen aus einer Funktion */
const quarters = (start, n, line) => Array.from({ length: n }, (_, i) => line(new Date(start.getTime() + i * 900000), i)).join('\n');
const flow = (r, f = 'consumption', i = 0) => r.meters[i].flows[f];

test('Zahlen: Komma, Punkt, Tausendertrennzeichen, Einheit', () => {
  assert.equal(parseNumber('1.234,56'), 1234.56);
  assert.equal(parseNumber('0,123 kWh'), 0.123);
  assert.equal(parseNumber('1,234.56'), 1234.56);
  assert.equal(parseNumber('12'), 12);
  assert.equal(parseNumber('-0,5'), -0.5);
  assert.equal(parseNumber('1.234', true), 1234);
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('01.12.2026'), null);
});

test('Datum und Zeit in den üblichen Schreibweisen', () => {
  assert.deepEqual({ ...parseDateTime('31.12.26 23:45') }, { y: 2026, m: 12, d: 31, H: 23, M: 45, S: 0, time: true, off: null });
  assert.equal(parseDateTime('2026-12-31').time, false);
  assert.equal(parseDateTime('2026-12-31T23:45:00+01:00').off, 60);
  assert.equal(parseDateTime('2026-12-31T22:45:00Z').off, 0);
  assert.equal(parseDateTime('31/12/2026 23:45:00').H, 23);
  assert.equal(parseDateTime('31.12.2026 23:45 - 00:00').range, true);
  assert.equal(parseDateTime('0,123'), null);
  assert.equal(parseDateTime('Datum'), null);
  assert.equal(parseDateTime('25.10.2026 02:15 MEZ').off, 60);
  assert.deepEqual(parseTime('00:15 - 00:30'), { H: 0, M: 15, range: true, till: { H: 0, M: 30 } });
  assert.deepEqual(parseTime('0:15 Uhr'), { H: 0, M: 15, range: false });
  assert.equal(parseTime('12,5'), null);
});

test('Trennzeichen: Strichpunkt, Tabulator, Komma mit Anführungszeichen', () => {
  assert.equal(splitRows('a;b\n1;2\n3;4').delim, ';');
  assert.equal(splitRows('a\tb\n1\t2\n3\t4').delim, '\t');
  const c = splitRows('t,v\n"2026-01-01 00:00","1,5"\n"2026-01-01 00:15","2,5"');
  assert.equal(c.delim, ',');
  assert.deepEqual(c.rows[1], ['2026-01-01 00:00', '1,5']);
});

test('Datum, Zeit von, Zeit bis, Verbrauch: Viertelstunden ab dem Anfang', () => {
  const start = new Date(2026, 11, 1);
  const text = 'Datum;Zeit von;Zeit bis;Verbrauch [kWh]\n' + quarters(start, 96, (d, i) => `${de(d)};${hm(d)}:00;${hm(new Date(d.getTime() + 900000))}:00;${komma(0.1 + i / 1000)}`);
  const r = analyse(text);
  assert.equal(r.ok, true);
  assert.equal(r.info.interval, 900);
  assert.equal(r.info.stamp, 'start');
  assert.equal(flow(r).points.length, 96);
  assert.equal(flow(r).points[0].t, start.getTime());
  assert.ok(Math.abs(flow(r).points[95].v - 0.195) < 1e-9);
  assert.equal(r.meters[0].id, 'IMPORT');
});

test('Zeitpunkt am Ende der Viertelstunde wird auf den Anfang gerückt', () => {
  const start = new Date(2026, 11, 1);
  const text = 'Messzeitpunkt;Verbrauch (kWh);Qualität\n' + quarters(new Date(start.getTime() + 900000), 96, (d) => `${de(d)} ${hm(d)};0,25;L1`);
  const r = analyse(text);
  assert.equal(r.info.stamp, 'end');
  assert.equal(flow(r).points[0].t, start.getTime());
  assert.equal(flow(r).points.at(-1).t, new Date(2026, 11, 1, 23, 45).getTime());
});

test('Tageswerte mit Vorspann: Zählpunkt aus der Datei, Zählerstand bleibt draußen', () => {
  let text = 'Zählpunkt;AT0020000000000000000000012345678\nKunde;Max Mustermann\n\nDatum;Verbrauch in kWh;Zählerstand in kWh\n';
  for (let i = 1; i <= 30; i++) text += `${p2(i)}.11.2026;${komma(8 + i / 10, 2)};${komma(12000 + i * 9, 1)}\n`;
  const r = analyse(text);
  assert.equal(r.ok, true);
  assert.equal(r.meters[0].id, 'AT0020000000000000000000012345678');
  assert.equal(r.info.interval, 86400);
  assert.deepEqual(r.info.columns, ['Verbrauch in kWh']);
  assert.equal(flow(r).points.length, 30);
  assert.ok(Math.abs(flow(r).points[0].v - 8.1) < 1e-9);
});

test('ISO-Zeit mit Zone, Komma als Trennzeichen, Verbrauch und Einspeisung', () => {
  let text = 'timestamp,consumption_kwh,feedin_kwh\n';
  for (let i = 0; i < 48; i++) text += `${new Date(Date.UTC(2026, 5, 1, 0, i * 15)).toISOString()},${(0.1 + i / 1000).toFixed(3)},${(i % 10 / 100).toFixed(2)}\n`;
  const r = analyse(text);
  assert.equal(r.info.delim, ',');
  assert.equal(flow(r).points[0].t, Date.UTC(2026, 5, 1));
  assert.ok(Math.abs(flow(r).points[1].v - 0.101) < 1e-9);
  assert.ok(Math.abs(flow(r, 'feedin').points[3].v - 0.03) < 1e-9);
});

test('Stundenwerte in kW werden zu kWh; die doppelte Stunde im Herbst geht nicht verloren', () => {
  let text = 'Zeit;Leistung [kW]\n';
  for (const t of ['00:00', '01:00', '02:00', '02:00', '03:00', '04:00']) text += `25.10.2026 ${t};2,000\n`;
  const r = analyse(text);
  assert.equal(r.info.interval, 3600);
  assert.equal(flow(r).points.length, 6);
  assert.equal(flow(r).points[0].v, 2);
  const ts = flow(r).points.map((x) => x.t);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] > ts[i - 1]);
  // in Österreich (und überall mit dieser Umstellung) sind es sechs aufeinanderfolgende Stunden
  if (new Date(2026, 9, 25, 4).getTime() - new Date(2026, 9, 25, 0).getTime() === 5 * 3600000) {
    for (let i = 1; i < ts.length; i++) assert.equal(ts[i] - ts[i - 1], 3600000);
  }
});

test('Neueste Zeile zuerst: wird umgedreht', () => {
  const start = new Date(2026, 2, 1);
  const lines = Array.from({ length: 96 }, (_, i) => { const d = new Date(start.getTime() + i * 900000); return `${de(d)} ${hm(d)};${komma(i / 100)}`; }).reverse();
  const r = analyse('Beginn;kWh\n' + lines.join('\n'));
  assert.equal(flow(r).points[0].t, start.getTime());
  assert.equal(flow(r).points[0].v, 0);
  assert.equal(r.info.stamp, 'start');
});

test('Mehrere Zählpunkte und Richtungen in eigenen Spalten', () => {
  const a = 'AT0010000000000000000000000000001', b = 'AT0010000000000000000000000000002';
  let text = 'Zählpunkt;Richtung;Datum;Wert (kWh)\n';
  for (const [id, dir, v] of [[a, 'Verbrauch', 1], [a, 'Einspeisung', 2], [b, 'Verbrauch', 3]]) {
    for (let i = 1; i <= 10; i++) text += `${id};${dir};${p2(i)}.01.2026;${v},5\n`;
  }
  const r = analyse(text);
  assert.equal(r.ok, true);
  assert.equal(r.meters.length, 2);
  const ma = r.meters.find((m) => m.id === a);
  assert.equal(ma.flows.consumption.points[0].v, 1.5);
  assert.equal(ma.flows.feedin.points.length, 10);
  assert.equal(ma.flows.feedin.points[0].v, 2.5);
  assert.equal(r.meters.find((m) => m.id === b).flows.consumption.points[9].v, 3.5);
});

test('Nur Zählerstände: Verbrauch ist der Unterschied von Tag zu Tag', () => {
  let text = 'Datum;Zählerstand (kWh)\n';
  let stand = 5000;
  for (let i = 1; i <= 12; i++) { text += `${p2(i)}.02.2026;${komma(stand, 1)}\n`; stand += i; }
  const r = analyse(text);
  assert.equal(r.ok, true);
  assert.equal(r.info.fromReadings, true);
  assert.equal(flow(r).points.length, 11);
  assert.ok(Math.abs(flow(r).points[0].v - 1) < 1e-9);
  assert.ok(Math.abs(flow(r).points[10].v - 11) < 1e-9);
});

test('kWh und kW nebeneinander: es zählt die Energie; HT und NT werden addiert', () => {
  const start = new Date(2026, 0, 5);
  const r = analyse('Datum;kW;kWh;Status\n' + quarters(start, 20, (d) => `${de(d)} ${hm(d)};1,2;0,3;VALID`));
  assert.deepEqual(r.info.columns, ['kWh']);
  assert.deepEqual(r.info.ignored, ['kW']);
  assert.equal(flow(r).points[0].v, 0.3);
  let text = 'Datum;Verbrauch HT (kWh);Verbrauch NT (kWh)\n';
  for (let i = 1; i <= 10; i++) text += `${p2(i)}.01.2026;4,0;1,5\n`;
  assert.equal(flow(analyse(text)).points[0].v, 5.5);
});

test('Wh, Vorzeichen für Einspeisung, Monatswerte werden abgelehnt', () => {
  const start = new Date(2026, 5, 1);
  const r = analyse('Zeit;Wert [Wh]\n' + quarters(start, 20, (d, i) => `${de(d)} ${hm(d)};${i % 2 ? -250 : 500}`));
  // je Viertelstunde steht entweder Bezug oder Einspeisung in der Datei, die andere Richtung ist dann null
  assert.deepEqual(flow(r).points.slice(0, 3).map((p) => p.v), [0.5, 0, 0.5]);
  assert.deepEqual(flow(r, 'feedin').points.slice(0, 3).map((p) => p.v), [0, 0.25, 0]);
  // ein einzelner negativer Ausreißer ist keine Einspeisung
  const o = analyse('Zeit;Verbrauch [kWh]\n' + quarters(start, 96, (d, i) => `${de(d)} ${hm(d)};${i === 7 ? '-0,001' : '0,1'}`));
  assert.equal(o.meters[0].flows.feedin, undefined);
  assert.equal(flow(o).points[7].v, 0);
  let text = 'Monat;kWh\n';
  for (let i = 1; i <= 12; i++) text += `01.${p2(i)}.2026;300\n`;
  assert.equal(analyse(text).reason, 'too-coarse');
  assert.equal(analyse('nur text\nohne daten\nwirklich').reason, 'no-dates');
  assert.equal(analyse('').reason, 'empty');
});

test('Bericht über den Aufbau: keine Ziffern, keine Namen, aber die Spaltentitel', () => {
  let text = 'Zählpunkt;AT0020000000000000000000012345678\nKunde;Max Mustermann\nDatum;Verbrauch in kWh\n';
  for (let i = 1; i <= 30; i++) text += `${p2(i)}.11.2026;${komma(8 + i / 10, 2)}\n`;
  const rep = formatReport(text, analyse(text), { name: 'C:\\Users\\max\\Export_12345678.csv' });
  assert.match(rep, /Datum;Verbrauch in kWh/);
  assert.match(rep, /99\.99\.9999;9,99/);
  assert.doesNotMatch(rep, /Mustermann|Max|12345678/);
  assert.doesNotMatch(rep.split('\n\n')[1], /[0-8]/); // im Abbild der Datei steht keine echte Ziffer
  assert.doesNotMatch(rep, /Users/);
  assert.match(formatReport('a;b\nc;d\ne;f', analyse('a;b\nc;d\ne;f')), /Erkannt: nein \(no-dates\)/);
});

test('Bytes: UTF-8, Windows-1252, Excel wird erkannt', () => {
  assert.equal(decodeBytes(new TextEncoder().encode('\uFEFFZähler')), 'Zähler');
  assert.equal(decodeBytes(Uint8Array.from([0x5a, 0xe4, 0x68, 0x6c, 0x65, 0x72])), 'Zähler');
  assert.equal(binaryKind(Uint8Array.from([0x50, 0x4b, 3, 4])), 'zip');
  assert.equal(binaryKind(new TextEncoder().encode('Datum;kWh')), null);
});

/* ------------------------------------------------------------ Speicher und Quelle */

const sampleQ = (start, n, v = 0.25) => ({ ok: true, meters: [{ id: 'IMPORT', flows: { consumption: { interval: 900, points: Array.from({ length: n }, (_, i) => ({ t: start.getTime() + i * 900000, v })) } } }] });

test('Stundenwerte werden auf Viertelstunden verteilt', () => {
  const q = toQuarters([{ t: 0, v: 2 }], 3600);
  assert.equal(q.length, 4);
  assert.equal(q[3].t, 2700000);
  assert.equal(q.reduce((s, x) => s + x.v, 0), 2);
});

test('Speicher: Dateien ergänzen sich, gleiche Zeitpunkte werden ersetzt', async () => {
  const s = await new ImportStore().open();
  assert.equal(s.empty, true);
  const d1 = new Date(2026, 10, 10), d2 = new Date(2026, 10, 11);
  let a = await s.add(sampleQ(d1, 96));
  assert.deepEqual(a, { meters: ['Zähler 1'], added: 96, changed: 0, total: 96 });
  a = await s.add(sampleQ(new Date(2026, 10, 10, 12), 96, 0.5), { meterId: 'Zähler 1' });
  assert.equal(a.added, 48);
  assert.equal(a.changed, 48); // die zweite Hälfte des Tages stand schon da, mit anderem Betrag
  assert.equal(s.count, 144);
  const pts = await s.range('Zähler 1', 'consumption', 'q', d1.getTime(), d2.getTime());
  assert.equal(pts.length, 96);
  assert.equal(pts[0].v, 0.25);
  assert.equal(pts[95].v, 0.5);
  assert.equal(s.lastData, new Date(2026, 10, 11, 12).getTime());
  // ohne Angabe wird ein weiterer Zähler angelegt
  a = await s.add(sampleQ(d1, 4));
  assert.deepEqual(a.meters, ['Zähler 2']);
  await s.clear();
  assert.equal(s.empty, true);
});

test('Quelle: die App liest importierte Werte wie aus dem Portal', async () => {
  const s = await new ImportStore().open();
  const d1 = new Date(2026, 10, 10);
  await s.add({ ok: true, meters: [{ id: 'AT0010000000000000000000000000001', flows: {
    consumption: { interval: 3600, points: Array.from({ length: 48 }, (_, i) => ({ t: d1.getTime() + i * 3600000, v: 1 })) },
    feedin: { interval: 86400, points: [{ t: d1.getTime(), v: 7 }, { t: new Date(2026, 10, 11).getTime(), v: 9 }] },
  } }] });
  assert.equal(s.coarsest, 3600);
  const api = new PortalApi(importHttp(s, { displayName: 'Import (Wiener Netze)' }));
  const accounts = await api.login('import', 'import');
  assert.equal(accounts[0].displayName, 'Import (Wiener Netze)');
  const mps = meterPointsFrom(accounts);
  assert.equal(mps.length, 1);
  assert.equal(mps[0].flows.consumption.q15.interval, 900);
  assert.equal(mps[0].flows.feedin.q15, null);
  assert.equal(mps[0].flows.feedin.daily.length, 1);
  const store = new DataStore(api, { cache: false });
  const day = await store.load(mps[0], 'consumption', d1, new Date(2026, 10, 11), 'original', { preferFine: true });
  assert.equal(day.fine, true);
  assert.equal(day.points.length, 96);
  assert.equal(day.points[0].v, 0.25);
  const month = await store.load(mps[0], 'consumption', d1, new Date(2026, 11, 1), 'daily');
  assert.deepEqual(month.points.map((x) => x.v), [24, 24]);
  const feed = await store.load(mps[0], 'feedin', d1, new Date(2026, 11, 1), 'monthly');
  assert.equal(feed.points[0].v, 16);
  const peak = await store.maxPower(mps[0], 'consumption', d1, new Date(2026, 11, 1));
  assert.equal(peak.kw, 1);
  // leerer Speicher: keine Zählpunkte
  await assert.rejects(new PortalApi(importHttp(await new ImportStore().open())).login('import', 'import'), /keine Zählpunkte/);
});

test('Netzblicks eigener CSV-Export lässt sich wieder einlesen', () => {
  const id = 'AT0090000000000000000000000012345';
  const start = new Date(2026, 11, 1);
  const text = 'Zählpunkt;Name;Beginn;Auflösung;kWh;Status\n' + quarters(start, 96, (d, i) => `${id};Haus;${de(d)} ${hm(d)};15 min;${komma(0.1 + i / 1000)};W`);
  const r = analyse(text);
  assert.equal(r.ok, true);
  assert.equal(r.meters.length, 1);
  assert.equal(r.meters[0].id, id);
  assert.deepEqual(r.info.columns, ['kWh']);
  assert.equal(flow(r).points.length, 96);
  assert.equal(flow(r).points[0].t, start.getTime());
  assert.ok(Math.abs(flow(r).points[95].v - 0.195) < 1e-9);
});

test('Export aus dem Smart-Meter-Portal von Netz Burgenland (Aufbau aus einem Bericht von „Portal erkunden“)', () => {
  // Vorspann mit Zählpunkt und Kennzahl, dann Start und Ende je Zeile, Verbrauch, Zählerstand und Status
  const zp = 'AT0090000000000000000000000012345';
  const rows = (start, n, step, value) => Array.from({ length: n }, (_, i) => {
    const a = new Date(start.getTime() + i * step * 60000), b = new Date(a.getTime() + step * 60000);
    return `${de(a)};${hm(a)};${de(b)};${hm(b)};${komma(value(i))};${komma(12345.678 + i, 3)};Wahrer Wert`;
  });
  const file = (kennzahl, start, lines) => [
    'Zählpunktbezeichnung;Kennzahl;Zählernummer;Exportiere ab;Exportiere bis;Exportiere ab;Exportiere bis',
    `${zp};${kennzahl};;${de(start)};${de(start)};00:00;00:00`,
    'Startdatum;Startuhrzeit;Enddatum;Enduhrzeit;Verbrauch (in kWh);Zählerstand um 24 Uhr (in kWh);Status',
    ...lines,
  ].join('\r\n');
  const start = new Date(2026, 10, 1);
  const q = analyse(file('1-0:1.8.0*H15', start, rows(start, 96 * 3, 15, (i) => (i % 96 >= 72 && i % 96 < 84 ? 0.45 : 0.05))));
  assert.equal(q.ok, true);
  assert.equal(q.meters[0].id, zp);
  assert.equal(q.info.interval, 900);
  assert.equal(q.info.stamp, 'start');
  assert.deepEqual(q.info.columns, ['Verbrauch (in kWh)']);
  assert.equal(flow(q).points.length, 288);
  assert.equal(flow(q).points[0].t, start.getTime());
  assert.ok(Math.abs(flow(q).points.reduce((s, x) => s + x.v, 0) - 3 * (84 * 0.05 + 12 * 0.45)) < 1e-6);
  const d = analyse(file('1-0:1.8.0*H24', start, rows(start, 30, 1440, (i) => 8 + (i % 7))));
  assert.equal(d.info.interval, 86400);
  assert.equal(flow(d).points.length, 30);
  assert.equal(flow(d).points[6].v, 14);
});
