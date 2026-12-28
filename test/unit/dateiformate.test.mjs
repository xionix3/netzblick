// Exportformate der österreichischen Netzbetreiber. Der Aufbau entspricht echten Dateien, alle Werte sind erfunden.
// Geprüft wird je Format: Richtung, Zeitraster, erster Zeitpunkt, Anzahl und Summe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.mjs';
import { analyse, analyseRows, formatReport, decodeBytes } from '../../src/dateiimport.js';
import { ImportStore, importHttp } from '../../src/importquelle.js';
import { PortalApi } from '../../src/api.js';
import { meterPointsFrom, DataStore } from '../../src/model.js';

const Q = 900000;
const p2 = (n) => String(n).padStart(2, '0');
const de = (d) => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
const hm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const zone = (d) => { const o = -d.getTimezoneOffset(); return `+${p2(o / 60)}:00`; };
const k = (v, n = 3) => v.toFixed(n).replace('.', ',');
const at = (start, i, step = 15) => new Date(start.getTime() + i * step * 60000);
const times = (start, n, step = 15) => Array.from({ length: n }, (_, i) => [at(start, i, step), at(start, i + 1, step), i]);
/** Erfundener Verbrauch: Grundlast und ein Hügel am Abend */
const use = (i) => Math.round((0.05 + (i % 96 >= 70 && i % 96 < 82 ? 0.3 : 0) + (i % 7) / 1000) * 1000) / 1000;
const total = (n, f = use) => Array.from({ length: n }, (_, i) => f(i)).reduce((a, b) => a + b, 0);
const only = (r, flow = 'consumption') => { assert.equal(r.ok, true, r.reason); assert.equal(r.meters.length, 1); return r.meters[0].flows[flow]; };
const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} statt ${b}`);
/** Reihe prüfen: Beginn, Anzahl, Summe, Raster, lückenlos */
function check(f, { start, n, sum, interval = 900 }) {
  assert.equal(f.interval, interval);
  assert.equal(f.points.length, n);
  assert.equal(new Date(f.points[0].t).toString(), start.toString());
  near(f.points.reduce((a, p) => a + p.v, 0), sum);
  for (let i = 1; i < f.points.length; i++) assert.equal(f.points[i].t - f.points[i - 1].t, interval * 1000);
}
const MP = 'AT0010000000000000001000000012345';
const day = new Date(2026, 10, 2);

test('Wiener Netze: eigener Name in der Überschrift, leere Werte am Anfang, Einspeiser', () => {
  const file = (head, f) => `Datum;Zeit von;Zeit bis;${head}\n` + times(day, 96 * 40).map(([a, b, i]) => `${de(a)};${hm(a)}:00;${hm(b)}:00;${f(i)}`).join('\n');
  // die ersten 30 Tage gibt es noch keine Viertelstundenwerte
  const r = analyse(file(`Haus am See - ${MP} - Verbrauch [kWh]`, (i) => (i < 96 * 30 ? '' : k(use(i - 96 * 30)))));
  assert.equal(r.meters[0].id, MP);
  assert.equal(r.info.stamp, 'start');
  check(only(r), { start: new Date(2026, 11, 2), n: 960, sum: total(960) });
  const feed = analyse(file(`${MP} (1234567890) - Einspeiser [kWh]`, (i) => k(use(i))));
  assert.deepEqual(Object.keys(feed.meters[0].flows), ['feedin']);
  // der Name zählt nicht, nur was hinter der Nummer steht
  const pv = analyse(file(`PV-Überschuss Heizung - ${MP} - Verbrauch [kWh]`, (i) => k(use(i))));
  assert.deepEqual(Object.keys(pv.meters[0].flows), ['consumption']);
});

test('Wiener Netze, Format für E-Control: Ende des Ablesezeitraums mit Zone', () => {
  const text = `Ende Ablesezeitraum;Messintervall;Abrechnungsmaßeinheit;Wohnung - ${MP} (0000000000) - Verbrauch [kWh]\n`
    + times(day, 96).map(([, b, i]) => `${iso(b)}T${hm(b)}${zone(b)};QH;KWH;${k(use(i))}`).join('\n');
  const r = analyse(text);
  assert.equal(r.info.stamp, 'end');
  assert.equal(r.meters[0].id, MP);
  check(only(r), { start: day, n: 96, sum: total(96) });
});

test('Netz NÖ: Zeitpunkt am Ende; mit Energiegemeinschaft zählt der ganze Verbrauch', () => {
  const rows = times(day, 96 * 2);
  const plain = analyse('Messzeitpunkt;Gemessener Verbrauch (kWh);Ersatzwert;\n' + rows.map(([, b, i]) => `${de(b)} ${hm(b)};${k(use(i))};;`).join('\n'));
  check(only(plain), { start: day, n: 192, sum: total(192) });
  const eeg = analyse('Messzeitpunkt;Verbrauch (kWh);Restnetzbezug (kWh);Eigendeckung (kWh);Ideeller Anteil (kWh);Eigendeckung erneuerb. Energie (kWh);\n'
    + rows.map(([, b, i]) => `${de(b)} ${hm(b)};${k(use(i))};${k(use(i) / 2)};${k(use(i) / 2)};0,010;;`).join('\n'));
  assert.deepEqual(eeg.info.columns, ['Verbrauch (kWh)']);
  check(only(eeg), { start: day, n: 192, sum: total(192) });
  const feed = analyse('Messzeitpunkt;Einspeisung (kWh);\n' + rows.map(([, b, i]) => `${de(b)} ${hm(b)};${k(use(i))};`).join('\n'));
  check(only(feed, 'feedin'), { start: day, n: 192, sum: total(192) });
});

test('Kärnten Netz: Richtung und Zählpunkt stehen im Vorspann', () => {
  const file = (dir) => `Kundennummer;12345678;;\nKundenname;Muster Max;;\nZP-Nummer;AT0070000907310000000000000012345;;\nBeginn;02.11.2026;;\nEnde;03.11.2026;;\nEnergierichtung;${dir};;\n;;;\n;;;\nDatum;Zeit;kWh;Status\n`
    + times(day, 96).map(([a, , i]) => `${de(a)};${hm(a)}:00;${k(use(i))};Der Wert ist gültig`).join('\n');
  for (const dir of ['Netzbezug', 'Verbrauch gemessen']) {
    const r = analyse(file(dir));
    assert.equal(r.meters[0].id, 'AT0070000907310000000000000012345');
    check(only(r), { start: day, n: 96, sum: total(96) });
  }
  assert.deepEqual(Object.keys(analyse(file('Netzeinspeisung')).meters[0].flows), ['feedin']);
  // neues Format mit leerer OBIS-Spalte
  const neu = analyse('Startdatum;Enddatum;Zählpunktbezeichnung;Name der Energiegemeinschaft;ID der Energiegemeinschaft;OBIS;OBIS Kurzbeschreibung;Wert;Einheit;Qualität;Qualität Beschreibung\n'
    + times(day, 96).map(([a, b, i]) => `${de(a)} ${hm(a)};${de(b)} ${hm(b)};AT0070000907310000000000000012345;;;;;${k(use(i))};kWh;L1;Echtwert gemessen`).join('\n'));
  check(only(neu), { start: day, n: 96, sum: total(96) });
});

test('Kärnten Netz mit Energiegemeinschaft: eine Zeile je Kennzahl oder je Beschreibung', () => {
  const line = (a, b, code, text, v) => `${de(a)} ${hm(a)};${de(b)} ${hm(b)};AT0070000907310000000000000012345;Dorfstrom;AT00700000000RC1;${code};${text};${k(v)};kWh;L1;Echtwert gemessen`;
  const head = 'Startdatum;Enddatum;Zählpunktbezeichnung;Name der Energiegemeinschaft;ID der Energiegemeinschaft;OBIS;OBIS Kurzbeschreibung;Wert;Einheit;Qualität;Qualität Beschreibung\n';
  const kinds = [['1-1:1.9.0 G.01', 'Gesamtverbrauch lt. Messung', 1], ['1-1:2.9.0 G.02', 'Anteil gemeinschaftliche Erzeugung', 0.7], ['1-1:2.9.0 G.03', 'Eigendeckung gemeinschaftliche Erzeugung', 0.4], ['1-1:1.9.0 P.01', 'Restverbrauch', 0.6]];
  const rows = (code) => times(day, 96).flatMap(([a, b, i]) => kinds.map(([c, t, f]) => line(a, b, code ? c : '', t, use(i) * f)));
  for (const code of [true, false]) check(only(analyse(head + rows(code).join('\n'))), { start: day, n: 96, sum: total(96) });
  // Beitritt mitten in der Datei: davor steht nur der Bezug vom Netz (P.01)
  const mixed = head + times(day, 96).flatMap(([a, b, i]) => (i < 48 ? kinds.slice(3) : kinds).map(([c, t, f]) => line(a, b, c, t, use(i) * (i < 48 ? 1 : f)))).join('\n');
  check(only(analyse(mixed)), { start: day, n: 96, sum: total(96) });
});

test('TINETZ: Tageswerte und Viertelstunden nebeneinander, in beiden Reihenfolgen', async () => {
  const id = 'AT0050000000000000000000000012345';
  const first = new Date(2026, 9, 24); // mit Zeitumstellung am 25. Oktober
  const days = Array.from({ length: 5 }, (_, i) => new Date(2026, 9, 24 + i));
  const fineFrom = new Date(2026, 9, 25);
  const n = (new Date(2026, 9, 29).getTime() - fineFrom.getTime()) / Q; // vier Tage, einer davon mit 25 Stunden
  assert.equal(n, 388);
  const q = times(fineFrom, n).map(([a, b, i]) => { const e = new Date(b.getTime() - 1000); return `${de(a)} ${hm(a)}:00;${de(a)} ${hm(e)}:59;${k(use(i))}`; });
  const d = days.map((x, i) => `${de(x)} 00:00:00;${de(x)} 23:59:59;${k(10 + i)}`);
  for (const [l, r] of [[d, q], [q, d]]) {
    const pre = [`Weg 1 [${id}];;;Weg 1 [${id}];;`, `${id};;;${id};;`, 'Strom - Wirkenergie (kWh);;;Strom - Wirkenergie (kWh);;', 'kWh;;;kWh;;', 'DATE_FROM;DATE_TO;VALUE;DATE_FROM;DATE_TO;VALUE'];
    const res = analyse([...pre, ...Array.from({ length: Math.max(l.length, r.length) }, (_, i) => `${l[i] || ';;'};${r[i] || ';;'}`)].join('\n'));
    assert.equal(res.meters[0].id, id);
    const f = only(res);
    check(f, { start: fineFrom, n: 388, sum: total(388) });
    assert.deepEqual(f.daily.map((p) => [new Date(p.t).toString(), p.v]), days.map((x, i) => [x.toString(), 10 + i]));
    assert.equal(res.info.days, 5);
    // im Speicher ergänzen die Tageswerte die Zeit davor
    const store = await new ImportStore().open();
    await store.add(res);
    const mp = meterPointsFrom(await new PortalApi(importHttp(store)).login('i', 'i'))[0];
    const got = await new DataStore(new PortalApi(importHttp(store)), { cache: false }).load(mp, 'consumption', first, new Date(2026, 9, 26), 'daily');
    assert.equal(got.points.length, 2);
    assert.equal(got.points[0].v, 10);
  }
});

test('Stromnetz Graz: Ablesezeitpunkt ist das Ende, leere Zellen heißen kein Verbrauch, Zählerstand hilft', () => {
  const head = 'Ablesezeitpunkt;Zaehlerstand Gesamt - 1.8.0;Verbrauch Gesamt - 1.8.0;Status Gesamt - 1.8.0;Zaehlerstand Hochtarif - 1.8.1;Verbrauch Hochtarif - 1.8.1;Status Hochtarif - 1.8.1;Zaehlerstand Niedertarif - 1.8.2;Verbrauch Niedertarif - 1.8.2;Status Niedertarif - 1.8.2';
  let stand = 11447.713;
  const v = (i) => (i % 96 >= 40 && i % 96 < 56 ? 0 : use(i)); // zu Mittag deckt die eigene Anlage alles
  const lines = [`${iso(day)}T00:00:00.000${zone(day)};${k(stand)};;;;;;;;`];
  for (const [, b, i] of times(day, 192)) {
    stand += v(i);
    // einmal fehlen dem Zählerstand die Nachkommastellen
    lines.push(`${iso(b)}T${hm(b)}:00.000${zone(b)};${i === 20 ? Math.floor(stand) : k(stand)};${v(i) ? k(v(i)) : ''};VAL;;;;;;`);
  }
  const r = analyse(['Lieferrichtung: Bezug;;;;;;;;;', head, ...lines].join('\n'));
  assert.equal(r.info.stamp, 'end');
  check(only(r), { start: day, n: 192, sum: total(192, v) });
  // ein Wert mitten drin fehlt ganz: der Zählerstand kennt ihn
  const gap = lines.slice();
  gap[100] = gap[100].replace(/;0,\d+;VAL/, ';;');
  check(only(analyse([head, ...gap].join('\n'))), { start: day, n: 192, sum: total(192, v) });
  // Doppeltarif: „Einheitstarif“ bleibt null, es gelten HT und NT zusammen
  const ht = analyse('Ablesezeitpunkt,Zaehlerstand Einheitstarif,Zaehlerstand Hochtarif,Zaehlerstand Niedertarif,Verbrauch Einheitstarif,Verbrauch Hochtarif,Verbrauch Niedertarif\n'
    + times(day, 96).map(([, b, i]) => `${iso(b)}T${hm(b)}:00.000${zone(b)},0,${(100 + i).toFixed(3)},${(200 + i).toFixed(3)},0,${i < 40 ? 0 : use(i)},${i < 40 ? use(i) : 0}`).join('\n'));
  check(only(ht), { start: day, n: 96, sum: total(96) });
});

test('Energienetze Steiermark: Leistung in KW wird umgerechnet, Zählpunkt nur in der ersten Zeile', () => {
  const rows = [['Anlagennummer', 'Zählpunkt', 'Tarif', 'Leistungszeitraum Beginn', 'Leistungszeitraum Ende', 'Leistung', 'Einheit', 'Messwert: VAL...gemessen, EST...rechnerisch ermittelt'],
    ...times(day, 96).map(([a, b, i]) => [i ? '' : '123456789', i ? '' : 'AT0080000123400000000000000012345', '', `${iso(a)}${hm(a) === '00:00' ? '' : ` ${hm(a)}`}`, `${iso(b)}${hm(b) === '00:00' ? '' : ` ${hm(b)}`}`, String(use(i) * 4), 'KW', 'VAL'])];
  const r = analyseRows(rows);
  assert.equal(r.meters[0].id, 'AT0080000123400000000000000012345');
  assert.deepEqual(r.info.units, ['kW']);
  check(only(r), { start: day, n: 96, sum: total(96) });
  const csv = analyse('sep=;\nAnlagennummer;Zaehlpunkt;Tarif;Verbrauchszeitraum Beginn;Verbrauchszeitraum Ende;Verbrauch;Einheit;Messwert: VAL...gemessen, EST...rechnerisch ermittelt\n'
    + times(day, 96).map(([a, b, i]) => `12345678;AT0080000123400000000000000012345;;${de(a)} ${hm(a)};${de(b)} ${hm(b)};${k(use(i))};KWH;VAL`).join('\n'));
  check(only(csv), { start: day, n: 96, sum: total(96) });
});

test('eww Wels: Tageswerte zwischen den Viertelstunden, Anteile der Energiegemeinschaft bleiben draußen', () => {
  const head = ['BeginDate', 'EndDate', 'Restnetzbezug (1-1:1.9.0 P.01)', 'Status', 'Gemeinschaftsnutzung', 'Status', 'Restnetzlieferung (1-1:2.9.0 P.01)', 'Status', 'gemessene Gesamterzeugung (1-1:2.9.0 G.01)', 'Status', 'tatsächliche Deckung durch EG (1-1:2.9.0 G.03)', 'Status', 'gemessener Gesamtverbrauch (1-1:1.9.0 G.01)', 'Status', 'Unit'];
  const t = (d) => `${iso(d)} ${hm(d)}:00`;
  const rows = [head];
  for (let d = 0; d < 2; d++) {
    const a = new Date(2026, 10, 2 + d), eg = d === 1; // am zweiten Tag beginnt die Teilnahme
    const line = (x, y, v) => [t(x), t(y), String(eg ? v / 2 : v), 'gemessen', '0.0', 'berechnet', eg ? '0.1' : '', '', eg ? '0.3' : '', '', eg ? '0.2' : '', '', eg ? String(v) : '', '', 'kWh'];
    rows.push(line(a, new Date(2026, 10, 3 + d), total(96)));
    for (const [x, y, i] of times(a, 96)) rows.push(line(x, y, use(i)));
  }
  const r = analyseRows(rows);
  const f = only(r);
  check(f, { start: day, n: 192, sum: total(96) * 2 });
  assert.equal(f.daily.length, 2);
  near(f.daily[0].v, total(96));
  near(r.meters[0].flows.feedin.points.reduce((a, p) => a + p.v, 0), 96 * 0.3); // Gesamterzeugung, nicht der Rest
});

test('Ebner Strom: Kennzahl je Zeile, Zählpunkt in einer Zwischenzeile', () => {
  const rows = [['Zeitstempel String', 'Obiscode', 'Wert (kWh)', 'Angezeigter Zeitraum'], ['Zählpunkt: AT0034600000000000000000012345678']];
  for (const [, b, i] of times(day, 96)) rows.push([`${de(b)} ${hm(b)}`, '1.8.0', String(use(i)), '01.11.2026 - 30.11.2026'], [`${de(b)} ${hm(b)}`, '2.8.0', '0.1', '01.11.2026 - 30.11.2026']);
  rows.push(['04.11.2026 00:15', '1.8.0', '', '01.11.2026 - 30.11.2026']);
  const r = analyseRows(rows);
  assert.equal(r.meters[0].id, 'AT0034600000000000000000012345678');
  assert.equal(r.info.stamp, 'end');
  check(only(r), { start: day, n: 96, sum: total(96) });
  check(r.meters[0].flows.feedin, { start: day, n: 96, sum: 9.6 });
  // Hoch- und Niedertarif in eigenen Zeilen werden zusammengezählt
  const ht = analyseRows([rows[0], ...times(day, 96).flatMap(([, b, i]) => [[`${de(b)} ${hm(b)}`, '1.8.1', String(i < 24 ? 0 : use(i)), ''], [`${de(b)} ${hm(b)}`, '1.8.2', String(i < 24 ? use(i) : 0), '']])]);
  check(only(ht), { start: day, n: 96, sum: total(96) });
});

test('Stundenwerte: Bereich in einer Zelle (Hall AG, Kufstein) und Zeitpunkt am Ende (KWG)', () => {
  const id = 'AT0051400000000000000000000012345';
  const h = `${id} - 12345678 Verbrauch (IME, 11.11.2025 - 11.05.2026) (`;
  const r = analyseRows([['Datum', `${h}Verbrauch - Einheit kWh)`, `${h}Zählerstand)`],
    ...times(day, 72, 60).map(([a, b, i]) => [`${de(a)} ${hm(a)} - ${de(b)} ${hm(b)}`, String(use(i)), hm(b) === '00:00' ? String(4000 + i) : ''])]);
  assert.equal(r.meters[0].id, id);
  check(only(r), { start: day, n: 72, sum: total(72), interval: 3600 });
  const kwg = (what) => analyseRows([['Lastprofil'], [`Daten 1:  ${what} lt. Messung IME`], ['Datum', 'Daten 1'], ...times(day, 72, 60).map(([, b, i]) => [`${de(b)} ${hm(b)}`, String(use(i))])]);
  check(only(kwg('Verbrauch')), { start: day, n: 72, sum: total(72), interval: 3600 });
  check(only(kwg('Einspeisung'), 'feedin'), { start: day, n: 72, sum: total(72), interval: 3600 });
});

test('Stadtwerke Klagenfurt: „Wirk Lieferung“ ist Einspeisung, auch wenn die Spalte „Verbrauch“ heißt', () => {
  const file = (kind) => 'Typ;Anlage;Zähler;Zählpunkt;OBIS-Code;DatumUhrzeit;Verbrauch;Einheit\n'
    + times(day, 98).map(([a, , i]) => `Strom;9405399;;AT0071000902000000000000000012345;Lastprofil Wirk ${kind};${de(a)} ${hm(a)};${k(use(i), 6)};kWh`).join('\n');
  check(only(analyse(file('Lieferung')), 'feedin'), { start: day, n: 98, sum: total(98) });
  check(only(analyse(file('Bezug'))), { start: day, n: 98, sum: total(98) });
});

test('Vorarlberg Netz: UTF-16 ohne Kennung', () => {
  const text = 'Vertragskonto;123456789012\r\nZählpunkt;AT0060000000000000000000000012345\r\n\r\nBeginn der Messreihe;Ende der Messreihe;Messwert in kWh\r\n'
    + times(day, 96).map(([a, b, i]) => `${de(a)} ${hm(a)};${de(b)} ${hm(b)};${k(use(i))}`).join('\r\n');
  const bytes = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) { bytes[i * 2] = text.charCodeAt(i) & 255; bytes[i * 2 + 1] = text.charCodeAt(i) >> 8; }
  const r = analyse(decodeBytes(bytes));
  assert.equal(r.meters[0].id, 'AT0060000000000000000000000012345');
  check(only(r), { start: day, n: 96, sum: total(96) });
  // dasselbe in der anderen Bytefolge
  for (let i = 0; i < bytes.length; i += 2) [bytes[i], bytes[i + 1]] = [bytes[i + 1], bytes[i]];
  assert.equal(decodeBytes(bytes), text);
});

test('IKB: ohne Kopf für die Zeit, nach Text statt nach Zeit sortiert', () => {
  const lines = times(new Date(2026, 1, 21, 0, 15), 96 * 8 - 1).map(([, b, i]) => `"${de(b)} ${hm(b)}","${use(i)}"`).sort();
  assert.match(lines[0], /^"01\.03/); // der letzte Zeitpunkt steht dadurch ganz oben
  const r = analyse(`"Datum","AT0051000602000000000000000012345 ab 21.02.2026 00:30"\n${lines.join('\n')}`);
  assert.equal(r.meters[0].id, 'AT0051000602000000000000000012345');
  assert.equal(r.info.stamp, 'end');
  check(only(r), { start: new Date(2026, 1, 21, 0, 15), n: 767, sum: total(767) });
});

test('Netz Burgenland: mehrere Kennzahlen untereinander in einer Datei', () => {
  const zp = 'AT0090000000000000000000000012345';
  const part = (code, f) => ['Zählpunktbezeichnung;Kennzahl;Zählernummer;Exportiere ab;Exportiere bis;Exportiere ab;Exportiere bis', `${zp};${code};;02.11.2026;03.11.2026;00:00;00:00`, 'Startdatum;Startuhrzeit;Enddatum;Enduhrzeit;Verbrauch (in kWh); Status',
    ...times(day, 96).map(([a, b, i]) => `${de(a)};${hm(a)};${de(b)};${hm(b)};${f(i)};Wahrer Wert`)].join('\n');
  // Gesamtmenge vor Rest, der gerechnete Anteil zählt nicht, Einspeisung laut Kennzahl
  const r = analyse([part('1-1:1.9.0 P.01', (i) => k(use(i) / 2)), part('1-1:2.9.0 G.02', () => '9,999'), part('1-1:1.9.0 G.01', (i) => k(use(i))), part('1-1:2.9.0 P.01', () => '0,250')].join('\n'));
  check(only(r), { start: day, n: 96, sum: total(96) });
  check(r.meters[0].flows.feedin, { start: day, n: 96, sum: 24 });
  // zweiter Teil ohne Werte
  const e = analyse([part('1-1:1.9.0 P.01', (i) => k(use(i))), part('1-1:1.9.0 P.01', () => '-')].join('\n'));
  check(only(e), { start: day, n: 96, sum: total(96) });
});

test('LINZ NETZ, Clam Strom, TIWAG, Netz OÖ, Salzburg: Anfang und Ende richtig gedeutet', () => {
  const files = {
    linz: 'Datum von;Datum bis;Verbrauch in kWh;Ersatzwert\n' + times(day, 96).map(([a, b, i]) => `${de(a)} ${hm(a)};${de(b)} ${hm(b)};${k(use(i))}; `).join('\n'),
    clam: 'Start;Ende;Vorschub (kWh) - Verbrauch;Zählerstand (kWh) - Verbrauch\n' + times(day, 96).map(([a, b, i]) => ` ${de(a)} ${hm(a)}:00; ${de(b)} ${hm(b)}:00;${k(use(i), 15)};`).join('\n'),
    tiwag: 'AT0051200000000000000000012345678;;\nAT0051200000000000000000012345678;;\nWirkenergie;;\nkWh;;\nDATE_FROM;DATE_TO;VALUE\n' + times(day, 96).map(([a, b, i]) => { const e = new Date(b - 1000); return `${de(a)} ${hm(a)}:00;${de(e)} ${hm(e)}:59;${k(use(i))}`; }).join('\n'),
    ooe: 'Datum;kWh;kW;Status\n' + times(day, 96).map(([a, , i]) => `${de(a)} ${hm(a)};${k(use(i))};${k(use(i) * 4)};VALID`).join('\n'),
    salzburg: '"Datum";"Restverbrauch (kWh)";"Status";"Zeitumstellung"\n' + times(day, 96).map(([a, , i]) => `"${de(a)} ${hm(a)}:00";${k(use(i))};"Wert ist gültig(L1)";""`).join('\n'),
  };
  for (const [name, text] of Object.entries(files)) {
    const r = analyse(text);
    assert.equal(r.info.stamp, 'start', name);
    check(only(r), { start: day, n: 96, sum: total(96) });
  }
});

test('Tabelle mit einem Zählpunkt je Spalte: Nummer, Richtung und Einheit stehen darüber', () => {
  const a = 'AT0030000000000000000000000381701', b = 'AT0030000000000000000000000381702';
  const total2 = 'Gesamtverbrauch lt. Messung (bei Teilnahme gem. Erzeugung) [KWH]';
  const rows = [
    ['Gemeinschafts-ID', 'AT00300000000RC100298000000012345'],
    ['MeteringpointID', a, a, a, b, b],
    ['Energy direction', 'CONSUMPTION', 'CONSUMPTION', 'CONSUMPTION', 'GENERATION', 'GENERATION'],
    ['Metercode', total2, 'Anteil gemeinschaftliche Erzeugung [KWH]', 'Eigendeckung gemeinschaftliche Erzeugung [KWH]', 'Gesamte gemeinschaftliche Erzeugung [KWH]', 'Gesamt/Überschusserzeugung, Gemeinschaftsüberschuss [KWH]'],
    ...times(day, 96).map(([x, , i]) => [`${de(x)} ${hm(x)}:00`, String(use(i)), '0.4', '0.3', '0.5', '0.1']),
  ];
  const r = analyseRows(rows);
  assert.deepEqual(r.meters.map((m) => m.id), [a, b]);
  assert.deepEqual(r.meters.map((m) => Object.keys(m.flows)), [['consumption'], ['feedin']]);
  near(r.meters[0].flows.consumption.points.reduce((s, p) => s + p.v, 0), total(96));
  near(r.meters[1].flows.feedin.points.reduce((s, p) => s + p.v, 0), 48);
});

test('Zeitumstellung: doppelte Stunde im Herbst, übersprungene im Frühjahr, Zeitpunkt am Anfang und am Ende', () => {
  const autumn = new Date(2026, 9, 25), spring = new Date(2027, 2, 28);
  for (const [start, n] of [[autumn, 100], [spring, 92]]) {
    for (const end of [false, true]) {
      const text = `${end ? 'Ablesezeitpunkt' : 'Beginn'};Verbrauch (kWh)\n` + times(start, n).map(([a, b, i]) => { const x = end ? b : a; return `${de(x)} ${hm(x)};${k(use(i))}`; }).join('\n');
      check(only(analyse(text)), { start, n, sum: total(n) });
    }
    // Anfang und Ende in einer Zeile; im Herbst steht dort einmal „02:45 bis 02:00“
    const both = 'Datum;Zeit von;Zeit bis;Verbrauch [kWh]\n' + times(start, n).map(([a, b, i]) => `${de(a)};${hm(a)}:00;${hm(b)}:00;${k(use(i))}`).join('\n');
    const f = only(analyse(both));
    check(f, { start, n, sum: total(n) });
    assert.equal(f.daily, undefined);
  }
  // Datei, die alle 96 Viertelstunden auflistet, auch die es im Frühjahr nicht gibt: sie bleiben leer
  const slots = Array.from({ length: 192 }, (_, i) => ({ d: i < 96 ? 28 : 29, m: (i % 96) * 15 }));
  const wall = (m, d) => `${p2(d)}.03.2027 ${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
  const skipped = (m, d) => d === 28 && m >= 120 && m < 180;
  const s = analyse('Beginn;Verbrauch (kWh)\n' + slots.map(({ d, m }) => `${wall(m, d)};${skipped(m, d) ? '0,000' : '0,100'}`).join('\n'));
  check(only(s), { start: spring, n: 188, sum: 18.8 });
  const e = analyse('Ablesezeitpunkt;Verbrauch (kWh)\n' + slots.map(({ d, m }) => `${m + 15 === 1440 ? wall(0, d + 1) : wall(m + 15, d)};${skipped(m, d) ? '0,000' : '0,100'}`).join('\n'));
  check(only(e), { start: spring, n: 188, sum: 18.8 });
});

test('Tageswerte vor der Freischaltung der Viertelstunden, ohne Ende je Zeile', () => {
  const q = new Date(2026, 10, 11);
  // Zeitpunkt am Ende: der Tag endet um 00:00 des nächsten
  const end = 'Messzeitpunkt;Verbrauch (kWh);\n' + Array.from({ length: 10 }, (_, i) => `${p2(i + 2)}.11.2026 00:00;${k(10 + i)};\n`).join('')
    + times(q, 96 * 3).map(([, b, i]) => `${de(b)} ${hm(b)};${k(use(i))};`).join('\n');
  const f = only(analyse(end));
  check(f, { start: q, n: 288, sum: total(288) });
  assert.deepEqual(f.daily.map((p) => [new Date(p.t).getDate(), p.v]), Array.from({ length: 10 }, (_, i) => [i + 1, 10 + i]));
  // Zeitpunkt am Anfang
  const start = 'Beginn;Verbrauch (kWh);\n' + Array.from({ length: 10 }, (_, i) => `${p2(i + 1)}.11.2026 00:00;${k(10 + i)};\n`).join('')
    + times(q, 96 * 3).map(([a, , i]) => `${de(a)} ${hm(a)};${k(use(i))};`).join('\n');
  const g = only(analyse(start));
  check(g, { start: q, n: 288, sum: total(288) });
  assert.deepEqual(g.daily.map((p) => [new Date(p.t).getDate(), p.v]), Array.from({ length: 10 }, (_, i) => [i + 1, 10 + i]));
});

test('Nur Tageswerte: 00:00 am Ende des Tages, Anfang und Ende als Datum, Monatswerte', () => {
  const days = (from) => Array.from({ length: 30 }, (_, i) => new Date(2026, 10, from + i));
  const first = (r) => new Date(only(r).points[0].t).getDate();
  assert.equal(first(analyse('Messzeitpunkt;Verbrauch (kWh)\n' + days(2).map((d) => `${de(d)} 00:00;8,5`).join('\n'))), 1);
  assert.equal(first(analyse('Messzeitpunkt;Verbrauch (kWh)\n' + days(1).map((d) => `${de(d)} 00:00;8,5`).join('\n'))), 1);
  assert.equal(first(analyse('Datum von;Datum bis;Verbrauch (kWh)\n' + days(1).map((d) => `${de(d)};${de(new Date(2026, 10, d.getDate() + 1))};8,5`).join('\n'))), 1);
  const months = 'Datum von;Datum bis;Verbrauch (kWh)\n' + Array.from({ length: 12 }, (_, m) => `${de(new Date(2026, m, 1))};${de(new Date(2026, m + 1, 0))};250,5`).join('\n');
  assert.equal(analyse(months).reason, 'too-coarse');
});

test('Zusatzspalten stören nicht: Erstellt am, Übertragen am, laufende Nummer, Vertragsnummer', () => {
  const text = 'Nr;Erstellt am;Vertragsnummer;Messzeitpunkt;Übertragen am;Wert\n'
    + times(day, 192).map(([, b, i]) => `${i + 1};15.12.2026;12345678;${de(b)} ${hm(b)};${de(new Date(b.getTime() + 86400000))} 07:${p2(i % 60)};${k(use(i))}`).join('\n');
  const r = analyse(text);
  assert.deepEqual(r.info.columns, ['Wert']);
  check(only(r), { start: day, n: 192, sum: total(192) });
});

test('Datei ohne Uhrzeiten und mit vielen Werten je Tag wird abgelehnt statt falsch gelesen', () => {
  const text = 'Datum;kWh\n' + times(day, 96 * 5).map(([a, , i]) => `${de(a)};${k(use(i))}`).join('\n');
  assert.equal(analyse(text).reason, 'no-times');
});

test('Mehrere Zählpunkte ohne vollständige Nummer bleiben getrennt', () => {
  const text = 'Zählpunkt;Beginn;kWh\n' + ['…12345', '…67890'].flatMap((z, j) => times(day, 96).map(([a, , i]) => `${z};${de(a)} ${hm(a)};${k(use(i) + j)}`)).join('\n');
  const r = analyse(text);
  assert.deepEqual(r.meters.map((m) => m.id), ['…12345', '…67890']);
  near(r.meters[1].flows.consumption.points[0].v, use(0) + 1);
});

test('Keine Angabe zur Richtung: am Tagesgang als PV-Anlage erkannt; falsch Erkanntes lässt sich umstellen', async () => {
  const sun = (i) => { const h = (i % 96) / 4; return h > 8 && h < 17 ? Math.round(Math.sin(((h - 8) / 9) * Math.PI) * 500) / 1000 : 0; };
  const file = (f, head = 'kWh', from = day, n = 96 * 5) => `Datum;${head}\n` + times(from, n).map(([a, , i]) => `${de(a)} ${hm(a)};${k(f(i))}`).join('\n');
  assert.deepEqual(Object.keys(analyse(file(sun)).meters[0].flows), ['feedin']);
  assert.deepEqual(Object.keys(analyse(file(use)).meters[0].flows), ['consumption']);
  // steht „Verbrauch“ dabei, gilt das
  assert.deepEqual(Object.keys(analyse(file(sun, 'Verbrauch (kWh)')).meters[0].flows), ['consumption']);

  const s = await new ImportStore().open();
  await s.add(analyse(file(use)));
  const id = s.meta.meters[0].id;
  await s.turnFlow(id);
  assert.deepEqual(Object.keys(s.meta.meters[0].flows), ['feedin']);
  assert.equal((await s.range(id, 'feedin', 'q', 0, 9e12)).length, 480);
  assert.equal((await s.range(id, 'consumption', 'q', 0, 9e12)).length, 0);
  // eine weitere Datei ohne Angabe landet jetzt gleich richtig, eine mit Angabe bleibt, wie sie ist
  const later = new Date(2026, 10, 10);
  await s.add(analyse(file(use, 'kWh', later)), { meterId: id });
  assert.deepEqual(Object.keys(s.meta.meters[0].flows), ['feedin']);
  await s.add(analyse(file(use, 'Verbrauch (kWh)', later)), { meterId: id });
  assert.deepEqual(Object.keys(s.meta.meters[0].flows).sort(), ['consumption', 'feedin']);
  await s.turnFlow(id); // beide da: tauschen
  assert.equal(s.meta.meters[0].flows.consumption.q.count, 960);
  assert.equal(s.meta.meters[0].flows.feedin.q.count, 480);
});

test('Bericht: der selbst gewählte Name des Zählers bleibt draußen', () => {
  const text = `Datum;Zeit von;Zeit bis;Haus Bisamberg Familie Muster - ${MP} - Verbrauch [kWh]\n01.01.2026;00:00:00;00:15:00;x\n01.01.2026;00:15:00;00:30:00;x\n01.01.2026;00:30:00;00:45:00;x`;
  const r = analyse(text);
  assert.equal(r.ok, false);
  const rep = formatReport(text, r, { name: 'Muster_2026.csv' });
  assert.match(rep, /Datum;Zeit von;Zeit bis;/);
  assert.match(rep, /Verbrauch \[kWh\]/);
  assert.doesNotMatch(rep, /Bisamberg|Muster|12345/);
});
