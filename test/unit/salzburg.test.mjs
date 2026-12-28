import './setup.mjs'; // feste Zeitzone: die Schnittstelle liefert Ortszeit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SalzburgApi, syncSalzburg, syncDue, readProfile, metersIn, cleanCustomer, cleanKey, cleanMeter, SB_BASE } from '../../src/salzburg.js';
import { analyse, obisRole } from '../../src/dateiimport.js';
import { ImportStore, importHttp } from '../../src/importquelle.js';
import { PortalApi } from '../../src/api.js';
import { meterPointsFrom, DataStore } from '../../src/model.js';

const ZP = 'AT0040000502000000000000001234567';
const ZP2 = 'AT0040000502000000000000007654321';
const KEY = 'schluessel-nur-fuer-tests-1234';
const p2 = (n) => String(n).padStart(2, '0');
const HEAD = 'Datum;Uhrzeit;UTC;Zählpunktbezeichnung;OBIS;OBIS Kurzbeschreibung;Wert;Einheit;Qualität Beschreibung';
/** Zeile wie im Beispiel des Netzbetreibers: Ortszeit mit dem Abstand zu UTC */
function line(t, v, { zp = ZP, obis = '1-1:1.9.0 P.01', text = 'Restverbrauch/-einspeisung', unit = 'kWh' } = {}) {
  const d = new Date(t);
  const wert = v === null ? '' : `${v.toFixed(14).replace('.', ',')}`;
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()};${p2(d.getHours())}:${p2(d.getMinutes())}:00;+${-d.getTimezoneOffset() / 60};${zp};${obis};${text};${wert};${unit};Wert ist gültig(L1)`;
}
const profile = (from, to, value, opts, step = 900000) => {
  const out = [HEAD];
  for (let t = from.getTime(); t < to.getTime(); t += step) out.push(line(t, value(t), opts));
  return out.join('\r\n');
};
const flow = (r, f = 'consumption') => r.meters[0].flows[f];

test('Lastprofil: das Beispiel aus der Beschreibung von Salzburg Netz', () => {
  const text = `${HEAD}
03.11.2022;00:00:00;+1;${ZP};1-1:1.9.0 P.01;Restverbrauch/-einspeisung;0,02300000000000 ;kWh;Wert ist gültig(L1)
03.11.2022;00:15:00;+1;${ZP};1-1:1.9.0 P.01;Restverbrauch/-einspeisung;0,01700000000000 ;kWh;Wert ist gültig(L1)
03.11.2022;00:30:00;+1;${ZP};1-1:1.9.0 P.01;Restverbrauch/-einspeisung;0,02500000000000 ;kWh;Wert ist gültig(L1)
03.11.2022;00:45:00;+1;${ZP};1-1:1.9.0 P.01;Restverbrauch/-einspeisung;0,01400000000000 ;kWh;Wert ist gültig(L1)`;
  const r = readProfile(text);
  assert.equal(r.ok, true);
  assert.equal(r.meters[0].id, ZP);
  // „Restverbrauch/-einspeisung“ heißt es bei beiden Richtungen: entscheidend ist die Kennzahl
  assert.deepEqual(Object.keys(r.meters[0].flows), ['consumption']);
  assert.equal(r.info.interval, 900);
  assert.equal(flow(r).points[0].t, Date.UTC(2022, 10, 2, 23, 0));
  assert.deepEqual(flow(r).points.map((p) => Math.round(p.v * 1000)), [23, 17, 25, 14]);
  // dieselbe Datei über den Datei-Import
  assert.deepEqual(analyse(text).meters, r.meters);
});

test('Kennzahlen: Richtung, Gesamtmenge vor Rest, Anteile der Energiegemeinschaft zählen nicht', () => {
  assert.deepEqual(obisRole('1-1:1.9.0 P.01'), { flow: 'consumption', rank: 2 });
  assert.deepEqual(obisRole('1-1:2.9.0 P.01'), { flow: 'feedin', rank: 2 });
  assert.deepEqual(obisRole('1-1:1.9.0 G.01'), { flow: 'consumption', rank: 0 });
  assert.deepEqual(obisRole('1-0:1.8.0*255'), { flow: 'consumption', rank: 1 });
  assert.deepEqual(obisRole('2.8.0'), { flow: 'feedin', rank: 1 });
  assert.equal(obisRole('1-1:2.9.0 G.02'), null);
  assert.equal(obisRole('1-1:2.9.0 G.03'), null);
  assert.equal(obisRole('1-1:3.8.0'), null);
  assert.equal(obisRole('Wirkarbeit'), null);
  const a = new Date(2026, 10, 1), b = new Date(2026, 10, 3);
  const body = (v, opts) => profile(a, b, () => v, opts).split('\r\n').slice(1).join('\n');
  const r = analyse([HEAD,
    body(0.1, { obis: '1-1:1.9.0 P.01' }),
    body(0.3, { obis: '1-1:1.9.0 G.01', text: 'Gesamtverbrauch lt. Messung' }),
    body(0.25, { obis: '1-1:2.9.0 G.02', text: 'Anteil gemeinschaftliche Erzeugung' }),
    body(0.2, { obis: '1-1:2.9.0 G.03', text: 'Eigendeckung' })].join('\n'));
  assert.deepEqual(Object.keys(r.meters[0].flows), ['consumption']);
  assert.equal(flow(r).points[0].v, 0.3);
  const f = analyse([HEAD, body(0.7, { obis: '1-1:2.9.0 P.01' })].join('\n'));
  assert.deepEqual(Object.keys(f.meters[0].flows), ['feedin']);
});

test('Zeitumstellung: 100 und 92 Viertelstunden, nichts doppelt, mit und ohne Spalte UTC', () => {
  for (const [day, n] of [[new Date(2026, 9, 25), 100], [new Date(2026, 2, 29), 92]]) {
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    const text = profile(day, next, () => 0.1);
    const r = analyse(text);
    assert.equal(flow(r).points.length, n);
    assert.equal(flow(r).points[0].t, day.getTime());
    assert.equal(flow(r).points[n - 1].t, next.getTime() - 900000);
    // ohne Angabe zur Zeitzone wird die doppelte Stunde weitergezählt
    const plain = text.split('\r\n').map((l) => l.split(';').filter((_, i) => i !== 2).join(';')).join('\n');
    assert.deepEqual(flow(analyse(plain)).points.map((p) => p.t), flow(r).points.map((p) => p.t));
  }
});

test('Andere Formen derselben Daten: JSON, Tageswerte, kW, Zeitpunkt am Ende, zerstörter Umlaut', () => {
  const a = new Date(2026, 10, 1), b = new Date(2026, 10, 2);
  const csv = profile(a, b, (t) => 0.05 + (new Date(t).getHours()) / 100);
  const want = flow(analyse(csv)).points;
  const heads = HEAD.split(';');
  const json = { status: 200, data: csv.split('\r\n').slice(1).map((l) => Object.fromEntries(l.split(';').map((v, i) => [heads[i], i === 6 ? Number(v.replace(',', '.')) : v]))) };
  assert.deepEqual(flow(readProfile(json)).points.map((p) => [p.t, Math.round(p.v * 1e6)]), want.map((p) => [p.t, Math.round(p.v * 1e6)]));
  assert.equal(readProfile(csv.replace(/ä/g, '�')).meters[0].id, ZP);
  const kw = analyse(profile(a, b, () => 2, { unit: 'kW' }));
  assert.equal(flow(kw).points[0].v, 0.5);
  const days = analyse(profile(a, new Date(2026, 10, 15), () => 9, {}, 86400000));
  assert.equal(days.info.interval, 86400);
  assert.equal(flow(days).points.length, 14);
  const end = analyse([HEAD, ...Array.from({ length: 96 }, (_, i) => line(a.getTime() + (i + 1) * 900000, 0.2))].join('\n'));
  assert.equal(end.info.stamp, 'end');
  assert.equal(flow(end).points[0].t, a.getTime());
});

test('Leere Antworten sind kein Fehler, unlesbare schon', () => {
  const a = new Date(2026, 10, 1), b = new Date(2026, 10, 2);
  for (const x of [null, '', HEAD, `${HEAD}\n`, [], {}, { data: [] }, { status: 'ok', profile: [] }, profile(a, b, () => null)]) assert.equal(readProfile(x).reason, 'empty', JSON.stringify(x).slice(0, 60));
  assert.equal(readProfile('<html>\n<body>\nWartung\n</body>').ok, false);
  assert.notEqual(readProfile('<html>\n<body>\nWartung\n</body>').reason, 'empty');
  assert.equal(readProfile({ hinweis: 'etwas anderes' }).reason, 'format');
});

test('Zählpunkte aus der Antwort, Eingaben säubern', () => {
  assert.deepEqual(metersIn({ d: [{ zp: ZP, ort: 'Hallein' }, { zp: ZP2 }, { zp: ZP.toLowerCase() }] }), [ZP, ZP2]);
  // Gas hat eine andere Kennung und bleibt weg, solange es Strom gibt
  assert.deepEqual(metersIn(`Anlage;Zählpunkt\n0030001234;${ZP}\n0030001235;AT9040000000000000000000000000001`), [ZP]);
  assert.deepEqual(metersIn('AT 004000 05020 00000000000001234567'), [ZP]);
  assert.deepEqual(metersIn(null), []);
  assert.equal(cleanCustomer(' 1234 5678 '), '12345678');
  assert.equal(cleanKey('  Bearer abc.def\n ghi '), 'abc.defghi');
  assert.equal(cleanMeter('at 004000 05020 00000000000001234567'), ZP);
  assert.equal(cleanMeter('AT004000'), null);
});

/** Nachgebaute Schnittstelle: Werte von `since` bis gestern, mit der Fehlermeldung des echten Diensts bei falschem Schlüssel */
function fakeService({ since, now, meters = [ZP], value = () => 0.1, inclusive = true, limitDays = Infinity } = {}) {
  const calls = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const http = async ({ method, url, headers, data }) => {
    assert.equal(method, 'POST');
    assert.equal(headers.Authorization.startsWith('Bearer '), true);
    if (headers.Authorization !== `Bearer ${KEY}`) return { status: 401, data: { error: 'Unauthorized', status: 401, detail: 'API-Token ist abgelaufen oder ungültig.' } };
    const kind = url.replace(SB_BASE, '');
    calls.push({ kind, ...data });
    assert.equal(data.GPNR, '12345678');
    if (kind === 'anlage') return { status: 200, data: meters.map((zp, i) => ({ ANLAGE: `003000000${i}`, ZAEHLPUNKT: zp })) };
    assert.equal(data.FORMAT, 'csv');
    let a = day(data.AB), b = day(data.BIS);
    if (inclusive) b = new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1);
    if ((today - a) / 86400000 > limitDays) return { status: 400, data: { error: 'Bad Request', status: 400, detail: 'Der Zeitraum liegt zu weit zurück.' } };
    if (a < since) a = since;
    if (b > today) b = today;
    return { status: 200, data: a < b ? profile(a, b, value, { zp: data.ZP }) : HEAD };
  };
  return { http, calls };
}
const creds = { customer: '1234 5678', key: ` Bearer ${KEY}\n` };

test('Erster Abruf: neueste Werte zuerst, danach zurück bis zum ersten Smart-Meter-Tag, ohne Lücken', async () => {
  const now = new Date(2026, 11, 28, 11);
  for (const inclusive of [true, false]) {
    const since = new Date(2025, 5, 10);
    const svc = fakeService({ since, now, inclusive, meters: [ZP, ZP2] });
    const api = new SalzburgApi(svc.http, creds);
    const meters = await api.meters();
    assert.deepEqual(meters, [ZP, ZP2]);
    const store = new ImportStore();
    const first = await syncSalzburg(store, api, { meters, now, back: 4 });
    assert.equal(first.done, false);
    assert.equal(first.empty, false);
    assert.equal(svc.calls.filter((c) => c.kind === 'profile').length, 8);
    assert.equal(store.lastData, new Date(2026, 11, 28).getTime());
    assert.equal(syncDue(store, new Date(now.getTime() + 6 * 60000)), true); // ältere Werte fehlen noch
    const rest = await syncSalzburg(store, api, { now });
    assert.equal(rest.done, true);
    // Viertelstunden vom ersten Tag bis gestern, die Zeitumstellungen gleichen sich nicht aus: Oktober hat eine Stunde mehr
    const n = (new Date(2026, 11, 28) - since) / 900000;
    for (const zp of meters) assert.equal((await store.range(zp, 'consumption', 'q', 0, Infinity)).length, n, inclusive ? 'BIS einschließlich' : 'BIS ausschließlich');
    // nach zwei leeren Abschnitten ist Schluss, nicht erst nach drei Jahren
    const asked = svc.calls.filter((c) => c.kind === 'profile' && c.ZP === ZP).map((c) => c.AB).sort()[0];
    assert.ok(asked > '2024-09-01', `unnötig weit zurück gefragt: ${asked}`);
  }
});

test('Nächster Tag: nur die letzten Tage, geänderte Werte zählen, höchstens alle drei Stunden', async () => {
  const day1 = new Date(2026, 11, 28, 11);
  const store = new ImportStore();
  const a = fakeService({ since: new Date(2026, 8, 1), now: day1 });
  await syncSalzburg(store, new SalzburgApi(a.http, creds), { meters: [ZP], now: day1 });
  const before = store.count;
  assert.equal(syncDue(store, new Date(2026, 11, 28, 18)), false); // gestern ist schon da
  const day2 = new Date(2026, 11, 29, 11);
  assert.equal(syncDue(store, day2), true);
  const fixed = new Date(2026, 11, 27, 12).getTime();
  const b = fakeService({ since: new Date(2026, 8, 1), now: day2, value: (t) => (t === fixed ? 0.4 : 0.1) });
  const r = await syncSalzburg(store, new SalzburgApi(b.http, creds), { now: day2 });
  assert.equal(b.calls.length, 1);
  assert.deepEqual([b.calls[0].AB, b.calls[0].BIS], ['2026-12-21', '2026-12-29']);
  assert.deepEqual([r.added, r.changed], [96, 1]);
  assert.equal(store.count, before + 96);
  assert.equal(syncDue(store, new Date(2026, 11, 29, 12)), false);
  // eine Woche nicht geöffnet: dieselbe eine Abfrage, ohne Lücke
  const day3 = new Date(2027, 0, 9, 11);
  const c = fakeService({ since: new Date(2026, 8, 1), now: day3 });
  await syncSalzburg(store, new SalzburgApi(c.http, creds), { now: day3 });
  assert.equal(c.calls.length, 1);
  assert.equal(store.count, before + 96 * 12);
});

test('Kein Smart Meter mit Werten: leer, und später wird wieder nachgesehen', async () => {
  const now = new Date(2026, 11, 28, 11);
  const svc = fakeService({ since: new Date(2027, 0, 5), now });
  const store = new ImportStore();
  const r = await syncSalzburg(store, new SalzburgApi(svc.http, creds), { meters: [ZP], now });
  assert.equal(r.empty, true);
  assert.equal(svc.calls.length, 2);
  const later = new Date(2027, 0, 20, 11);
  assert.equal(syncDue(store, later), true);
  const svc2 = fakeService({ since: new Date(2027, 0, 5), now: later });
  const r2 = await syncSalzburg(store, new SalzburgApi(svc2.http, creds), { now: later });
  assert.equal(r2.added, 96 * 15);
});

test('Fehler: falscher Schlüssel, falsche Kundennummer, keine Verbindung, zu alter Zeitraum', async () => {
  const now = new Date(2026, 11, 28, 11);
  const svc = fakeService({ since: new Date(2024, 0, 1), now, limitDays: 200 });
  await assert.rejects(new SalzburgApi(svc.http, { customer: '12345678', key: 'falscher-schluessel' }).meters(), (e) => e.code === 'KEY_INVALID' && /abgelaufen, gelöscht oder nicht vollständig/.test(e.message));
  // Zeichen, die nie in einer Kopfzeile stehen dürfen, gehen gar nicht erst hinaus
  await assert.rejects(new SalzburgApi(() => assert.fail('nicht senden'), { customer: '12345678', key: 'schlüssel…' }).meters(), { code: 'KEY_INVALID' });
  const always = (status, data) => new SalzburgApi(async () => ({ status, data }), creds);
  await assert.rejects(always(403, { detail: 'x' }).meters(), { code: 'FORBIDDEN' });
  await assert.rejects(always(429, '').meters(), { code: 'LIMIT' });
  await assert.rejects(always(503, '<html>').meters(), { code: 'SERVER' });
  await assert.rejects(always(400, { detail: 'GPNR fehlt' }).meters(), (e) => e.code === 'REJECTED' && /GPNR fehlt/.test(e.message));
  await assert.rejects(new SalzburgApi(async () => { throw new Error('offline'); }, creds).meters(), { code: 'NETWORK' });
  // lehnt der Dienst ältere Zeiträume ab, ist das das Ende der Aufzeichnung
  const store = new ImportStore();
  const r = await syncSalzburg(store, new SalzburgApi(svc.http, creds), { meters: [ZP], now });
  assert.equal(r.done, true);
  assert.ok(r.added > 96 * 180);
  // der heutige Tag als Ende wird nicht angenommen: dann bis gestern
  const picky = fakeService({ since: new Date(2026, 10, 1), now });
  const http = async (req) => (req.data.BIS === '2026-12-28' ? { status: 400, data: { detail: 'BIS liegt in der Zukunft' } } : picky.http(req));
  const s2 = new ImportStore();
  await syncSalzburg(s2, new SalzburgApi(http, creds), { meters: [ZP], now });
  assert.equal(s2.lastData, new Date(2026, 11, 28).getTime());
});

test('Abbruch mittendrin: Geholtes bleibt, der nächste Abruf macht dort weiter; Abmelden schreibt nichts mehr', async () => {
  const now = new Date(2026, 11, 28, 11);
  const svc = fakeService({ since: new Date(2024, 0, 1), now });
  let n = 0;
  const flaky = async (req) => { if (++n === 4) throw new Error('weg'); return svc.http(req); };
  const store = new ImportStore();
  await assert.rejects(syncSalzburg(store, new SalzburgApi(flaky, creds), { meters: [ZP], now }), { code: 'NETWORK' });
  assert.ok(store.count > 96 * 270);
  const r = await syncSalzburg(store, new SalzburgApi(svc.http, creds), { now });
  assert.equal(r.done, true);
  assert.equal(store.count, (new Date(2026, 11, 28) - new Date(2024, 0, 1)) / 900000);
  // Abmelden, während ein Abruf läuft
  const s2 = new ImportStore();
  let k = 0;
  const slow = async (req) => { if (++k === 2) await s2.clear(); return svc.http(req); };
  await assert.rejects(syncSalzburg(s2, new SalzburgApi(slow, creds), { meters: [ZP], now }), { code: 'ABORTED' });
  assert.equal(s2.empty, true);
  assert.equal(s2.count, 0);
  assert.equal(s2.meta.api, undefined);
});

test('Bericht: Aufbau ja, Kundennummer, Schlüssel, Zählpunkt und Werte nein', async () => {
  const now = new Date(2026, 11, 28, 11);
  const svc = fakeService({ since: new Date(2026, 10, 1), now, value: () => 0.123 });
  const api = new SalzburgApi(svc.http, creds);
  await api.meters();
  await api.profile(ZP, new Date(2026, 11, 1), new Date(2026, 11, 3));
  await new SalzburgApi(svc.http, { customer: '12345678', key: 'falscher-schluessel' }).meters().catch(() => {});
  const rep = api.report('1.0.0');
  assert.match(rep, /^Netzblick: Aufbau der Antworten von Salzburg Netz/);
  assert.match(rep, /POST anlage → 200/);
  assert.match(rep, /ZAEHLPUNKT/);
  assert.match(rep, /Datum;Uhrzeit;UTC;Zählpunktbezeichnung;OBIS/);
  assert.ok(!/1234|0,123|AT0040|schluessel/i.test(rep), rep);
});

test('Quelle für die App: Zählpunkt, Tag, Monat und Lastspitze aus den geholten Werten', async () => {
  const now = new Date(2026, 11, 28, 11);
  const svc = fakeService({ since: new Date(2026, 9, 1), now, value: (t) => (new Date(t).getHours() === 18 ? 0.8 : 0.1) });
  const fresh = new ImportStore();
  await syncSalzburg(fresh, new SalzburgApi(svc.http, creds), { meters: [ZP], now });
  const store = await new ImportStore().open();
  await store.adopt(fresh);
  assert.equal(store.meta.api.id, 'salzburg');
  assert.equal(store.meta.operator, 'salzburg');
  const portal = new PortalApi(importHttp(store, { displayName: 'Salzburg Netz (Beta)' }));
  const [mp] = meterPointsFrom(await portal.login('import', 'import'));
  assert.equal(mp.id, ZP);
  const data = new DataStore(portal, { cache: false });
  const nov = await data.load(mp, 'consumption', new Date(2026, 10, 1), new Date(2026, 11, 1), 'daily');
  assert.equal(nov.points.length, 30);
  assert.ok(Math.abs(nov.points[0].v - (92 * 0.1 + 4 * 0.8)) < 1e-9);
  const peak = await data.maxPower(mp, 'consumption', new Date(2026, 10, 1), new Date(2026, 11, 1));
  assert.ok(Math.abs(peak.kw - 3.2) < 1e-9);
});
