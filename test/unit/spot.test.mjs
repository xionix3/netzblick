// Börsenpreise und dynamischer Tarif
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SpotStore, parseSpot, smardMonth, spotSource, dynamicPrice, SPOT_URL, SMARD_URL, SPOT_SOURCE, SMARD_SOURCE, ZONES } from '../../src/spot.js';
import { meterCost, supplierFor, sumCosts, yearCost, anyDynamic } from '../../src/costs.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

/** Antwort wie von Energy-Charts: Tage [from, to] inklusive, Preis in EUR/MWh = f(t) */
function fakeResponse(from, to, step, f) {
  const t = [], p = [];
  for (let ms = from.getTime(); ms < to.getTime() + 86400000; ms += step) { t.push(ms / 1000); p.push(f(new Date(ms))); }
  return { unix_seconds: t, price: p, unit: 'EUR / MWh', license_info: 'CC BY 4.0' };
}
function fakeHttp(step = 900000, f = (d) => 100 + d.getHours()) {
  const calls = [];
  const http = async ({ url }) => {
    calls.push(url);
    const q = new URL(url).searchParams;
    const [ys, ms, ds] = q.get('start').split('-').map(Number);
    const [ye, me, de] = q.get('end').split('-').map(Number);
    return { status: 200, data: fakeResponse(new Date(ys, ms - 1, ds), new Date(ye, me - 1, de), step, f) };
  };
  return { http, calls };
}

test('Börsenpreise: Umrechnung EUR/MWh → Cent/kWh, Monate getrennt, Lücken', () => {
  const data = fakeResponse(new Date(2026, 9, 31), new Date(2026, 10, 1), 900000, (d) => (d.getDate() === 1 && d.getHours() === 3 ? null : 123.456));
  const m = parseSpot(data);
  assert.deepEqual(Object.keys(m), ['2026-10', '2026-11']);
  assert.equal(m['2026-10'].step, 900000);
  assert.equal(m['2026-10'].p.length, 96);
  near(m['2026-10'].p[0], 12.346, 1e-9);
  assert.equal(m['2026-11'].p[12], null);
  const hourly = parseSpot(fakeResponse(new Date(2025, 2, 1), new Date(2025, 2, 1), 3600000, () => 80));
  assert.equal(hourly['2025-03'].step, 3600000);
  assert.equal(hourly['2025-03'].p.length, 24);
});

test('Börsenpreise: eine Abfrage für alle fehlenden Monate, dann aus dem Speicher', async () => {
  localStorage.clear();
  const { http, calls } = fakeHttp();
  const now = new Date(2026, 10, 18, 15);
  const s = new SpotStore(http, { now: () => now });
  await s.ensure(new Date(2026, 8, 1), new Date(2026, 10, 19));
  assert.equal(calls.length, 1);
  assert.match(calls[0], new RegExp(`^${SPOT_URL.replace(/\./g, '\\.')}\\?bzn=AT&start=2026-09-01&end=2026-11-19$`));
  near(s.at(new Date(2026, 9, 5, 7, 20)), 10.7); // 107 EUR/MWh = 10,7 ct/kWh
  near(s.at(new Date(2026, 9, 5, 7, 20), 60), 10.7);
  near(s.dayAvg(new Date(2026, 9, 5)), (100 + 11.5) / 10);
  assert.equal(s.at(new Date(2026, 10, 20)), null); // übermorgen gibt es noch nicht
  // zweiter Aufruf: alles da, keine Abfrage; neuer Store liest aus dem Gerätespeicher
  await s.ensure(new Date(2026, 8, 1), new Date(2026, 10, 19));
  const s2 = new SpotStore(http, { now: () => now });
  await s2.ensure(new Date(2026, 8, 1), new Date(2026, 10, 1));
  assert.equal(calls.length, 1);
  near(s2.at(new Date(2026, 8, 30, 23, 45)), 12.3);
  // vor Oktober 2018 gibt es keine Preiszone AT: keine Abfrage
  await s2.ensure(new Date(2017, 0, 1), new Date(2018, 0, 1));
  assert.equal(calls.length, 1);
});

/**
 * SMARD.de nachgebaut: je Woche eine Datei ab Montag 0 Uhr, Viertelstunden und Stunden getrennt, Preis in EUR/MWh = f(t).
 * known: so weit sind die Preise veröffentlicht; broken: Montage, deren Datei fehlt
 */
function fakeSmard({ f = (d) => 100 + d.getHours(), known = new Date(2027, 11, 31), broken = [] } = {}) {
  const calls = [];
  const mondays = [];
  for (let d = new Date(2018, 9, 1); d < known; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) mondays.push(d.getTime());
  const answer = (url) => {
    calls.push(url.slice(SMARD_URL.length + 1));
    const [, nr, name] = /\/(\d+)\/AT\/(\w+)\.json$/.exec(url);
    const index = /^index_(quarterhour|hour)$/.exec(name);
    if (index) return { status: 200, data: { timestamps: mondays } };
    const [, n2, res, monday] = /^(\d+)_AT_(quarterhour|hour)_(\d+)$/.exec(name);
    assert.equal(n2, nr);
    assert.ok(mondays.includes(Number(monday)), `keine Woche ab ${monday}`);
    if (broken.includes(Number(monday))) return { status: 404, data: '' };
    const from = new Date(Number(monday));
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7).getTime();
    const series = [];
    for (let t = from.getTime(); t < to; t += res === 'hour' ? 3600000 : 900000) series.push([t, t < known.getTime() ? f(new Date(t)) : null]);
    return { status: 200, data: { meta_data: { version: 1 }, series } };
  };
  return { answer, calls };
}
/** Energy-Charts antwortet mit charts(url), SMARD wie oben */
function twoSources(charts, smard) {
  const chartCalls = [];
  const http = async ({ url }) => {
    if (url.startsWith(SMARD_URL)) return smard.answer(url);
    chartCalls.push(url);
    return charts(url);
  };
  return { http, chartCalls };
}
const DOWN = () => ({ status: 503, data: '503 Service Unavailable' });

test('Börsenpreise: Fällt Energy-Charts aus, kommen dieselben Preise von SMARD', async () => {
  localStorage.clear();
  const now = new Date(2026, 11, 26, 14);
  const smard = fakeSmard({ known: new Date(2026, 11, 28) });
  const { http, chartCalls } = twoSources(DOWN, smard);
  const s = new SpotStore(http, { now: () => now });
  assert.equal(spotSource(s), SPOT_SOURCE);
  await s.ensure(new Date(2026, 10, 1), new Date(2026, 11, 28));
  // gleiche Werte wie aus der Antwort von Energy-Charts
  const own = parseSpot(fakeResponse(new Date(2026, 10, 1), new Date(2026, 11, 27), 900000, (d) => 100 + d.getHours()));
  assert.deepEqual(s.read('2026-11').p, own['2026-11'].p);
  assert.deepEqual(s.read('2026-12').p, own['2026-12'].p);
  assert.equal(s.read('2026-11').start, own['2026-11'].start);
  assert.equal(s.read('2026-11').full, true);
  assert.equal(s.read('2026-12').full, false);
  near(s.at(new Date(2026, 11, 27, 23, 45)), 12.3);
  assert.equal(s.at(new Date(2026, 11, 28)), null); // noch nicht veröffentlicht
  // Verzeichnis, dann jede Woche einmal: 26.10. bis 21.12.
  assert.equal(smard.calls[0], '4170/AT/index_quarterhour.json');
  assert.equal(smard.calls.length, 1 + 9);
  assert.equal(new Set(smard.calls).size, smard.calls.length);
  assert.equal(chartCalls.length, 1);
  assert.equal(spotSource(s), SMARD_SOURCE);
  // Nachbarland während des Ausfalls: gleich zu SMARD, ohne neuen Versuch bei Energy-Charts
  const hu = new SpotStore(http, { now: () => now, bzn: 'HU', main: s });
  await hu.ensure(new Date(2026, 11, 26), new Date(2026, 11, 27));
  near(hu.at(new Date(2026, 11, 26, 7)), 10.7);
  assert.equal(smard.calls[10], '262/AT/index_quarterhour.json');
  assert.equal(chartCalls.length, 1);
  assert.equal(spotSource(hu), SMARD_SOURCE);
  // nach zehn Minuten wieder Energy-Charts, wenn es antwortet
  const back = fakeHttp();
  s.http = back.http;
  s.downUntil = Date.now() - 1;
  await s.ensure(new Date(2026, 8, 1), new Date(2026, 9, 1));
  assert.equal(back.calls.length, 1);
  assert.equal(spotSource(s), SPOT_SOURCE);
});

test('Börsenpreise von SMARD: Stundenpreise vor Oktober 2025, Zeitumstellung, höchstens 14 Monate', async () => {
  localStorage.clear();
  const smard = fakeSmard();
  const { http } = twoSources(DOWN, smard);
  const s = new SpotStore(http, { now: () => new Date(2026, 11, 26, 14) });
  await s.ensure(new Date(2025, 8, 1), new Date(2025, 10, 1));
  assert.equal(s.read('2025-09').step, 3600000);
  assert.equal(s.read('2025-09').p.length, 30 * 24);
  assert.equal(s.read('2025-10').step, 900000);
  assert.equal(s.read('2025-10').p.length, 31 * 96 + 4); // 25 Stunden am 26. Oktober
  near(s.at(new Date(2025, 9, 31, 23, 45)), 12.3);
  assert.ok(smard.calls.some((c) => c === '4170/AT/index_hour.json') && smard.calls.some((c) => c === '4170/AT/index_quarterhour.json'));
  // lange Zeiträume: die neuesten Monate zuerst, der Rest später
  localStorage.clear();
  const long = fakeSmard();
  const l = new SpotStore(twoSources(DOWN, long).http, { now: () => new Date(2026, 11, 26, 14) });
  await l.ensure(new Date(2019, 0, 1), new Date(2026, 11, 27));
  assert.ok(l.read('2026-12') && l.read('2025-11') && !l.read('2025-06'), 'neueste Monate zuerst');
  assert.ok(long.calls.length <= 64, `zu viele Abrufe: ${long.calls.length}`);
});

test('Börsenpreise von SMARD: Fehlt eine Woche, bleibt der Monat offen statt lückenhaft', async () => {
  localStorage.clear();
  const smard = fakeSmard({ broken: [new Date(2026, 9, 12).getTime()] });
  const s = new SpotStore(twoSources(DOWN, smard).http, { now: () => new Date(2026, 11, 26, 14) });
  await s.ensure(new Date(2026, 9, 1), new Date(2026, 11, 1));
  assert.equal(s.read('2026-10'), null);
  assert.equal(s.read('2026-11').p.length, 30 * 96);
  assert.equal(smardMonth([[new Date(2026, 9, 1).getTime(), null]], new Date(2026, 9, 1), 900000), null);
  assert.deepEqual(smardMonth([[new Date(2026, 9, 1).getTime(), -5.5], [new Date(2026, 9, 1, 0, 30).getTime(), 123.456], [new Date(2026, 9, 1, 0, 45).getTime(), null]], new Date(2026, 9, 1), 900000).p, [-0.55, null, 12.346]);
});

test('Börsenpreise: Beide Dienste weg → verständliche Meldung, ohne Dauerabfragen, „Erneut versuchen“ fragt wieder', async () => {
  localStorage.clear();
  let n = 0;
  let online = false;
  const good = fakeHttp();
  const http = async (req) => { n++; if (!online) throw new Error('Unable to resolve host'); return good.http(req); };
  const s = new SpotStore(http, { now: () => new Date(2026, 11, 26, 14) });
  const day = [new Date(2026, 11, 26), new Date(2026, 11, 27)];
  await assert.rejects(s.ensure(...day), /gerade nicht erreichbar.*Internetverbindung/);
  assert.equal(n, 2); // je einmal
  await assert.rejects(s.ensure(...day), /gerade nicht erreichbar/); // gleich danach: Meldung bleibt, keine neue Abfrage
  assert.equal(n, 2);
  online = true;
  s.retry();
  await s.ensure(...day);
  near(s.at(new Date(2026, 11, 26, 7)), 10.7);
  assert.equal(spotSource(s), SPOT_SOURCE);
});

test('Börsenpreise: Energy-Charts ausgelastet → Österreich gleich von SMARD, Nachbarländer warten kurz', async () => {
  localStorage.clear();
  const busy = () => ({ status: 429, data: 'Too Many Requests', headers: { 'retry-after': '7' } });
  const smard = fakeSmard();
  const { http, chartCalls } = twoSources(busy, smard);
  const now = () => new Date(2026, 11, 26, 14);
  const at = new SpotStore(http, { now });
  await at.ensure(new Date(2026, 11, 26), new Date(2026, 11, 27));
  near(at.at(new Date(2026, 11, 26, 7)), 10.7);
  const before = smard.calls.length;
  const ch = new SpotStore(http, { now, bzn: 'CH', main: at });
  await assert.rejects(ch.ensure(new Date(2026, 11, 26), new Date(2026, 11, 27)), (e) => e.busy && e.retryAfter === 7 && /ausgelastet/.test(e.message));
  assert.equal(smard.calls.length, before);
  assert.equal(chartCalls.length, 2);
  ch.retry(); // die Wartezeit des Dienstes gilt weiter
  await assert.rejects(ch.ensure(new Date(2026, 11, 26), new Date(2026, 11, 27)), /ausgelastet/);
  assert.equal(chartCalls.length, 2);
});

test('Börsenpreise: beide Dienste sind in der Oberfläche und im Desktop-Programm freigegeben', () => {
  const file = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(file('www-src/index.html'))[1];
  const hosts = /ALLOWED_HOSTS: &\[&str\] = &\[([\s\S]*?)\];/.exec(file('src-tauri/src/main.rs'))[1];
  for (const url of [SPOT_URL, SMARD_URL]) {
    const { origin, host } = new URL(url);
    assert.ok(csp.split(/[ ;]/).includes(origin), `${origin} fehlt in index.html`);
    assert.ok(hosts.includes(`"${host}"`), `${host} fehlt in main.rs`);
  }
});

test('Preiszonen: jede hat ihre eigene Nummer bei SMARD', () => {
  assert.deepEqual(Object.fromEntries(ZONES.map((z) => [z.id, z.smard])), { AT: 4170, 'DE-LU': 4169, CH: 259, CZ: 261, HU: 262, SI: 260, 'IT-North': 255 });
});

test('Börsenpreise: Dienst ausgelastet → Fehler, kein sofortiger erneuter Versuch', async () => {
  localStorage.clear();
  let n = 0;
  const http = async () => { n++; return { status: 429, data: 'Too Many Requests' }; };
  const s = new SpotStore(http, { now: () => new Date(2026, 10, 18, 15) });
  await assert.rejects(s.ensure(new Date(2026, 5, 1), new Date(2026, 6, 1)), /ausgelastet/);
  await assert.rejects(s.ensure(new Date(2026, 5, 1), new Date(2026, 6, 1)), /ausgelastet/);
  assert.equal(n, 2); // je einmal bei Energy-Charts und SMARD
});

test('Dynamischer Preis: Börse + Prozent auf den Betrag + Cent, mit USt', () => {
  // aWATTar HOURLY: EPEX + 1,5 ct netto → 10 ct Börse: (10 + 1,5) × 1,2 = 13,8
  near(dynamicPrice(10, { ct: 1.8, pct: 0 }), 13.8);
  // VERBUND Spot: EPEX + |EPEX| × 4 % + 1,30 ct netto; Beispiel aus dem Produktblatt: 9,971 → 11,67 netto / 14,00 brutto
  near(dynamicPrice(9.971, { ct: 1.3 * 1.2, pct: 4 }), 14.0, 0.01);
  // negativer Börsenpreis: Prozentaufschlag bleibt ein Aufschlag
  near(dynamicPrice(-3.902, { ct: 1.56, pct: 4 }), (-3.902 + 3.902 * 0.04) * 1.2 + 1.56);
});

test('Kosten mit dynamischem Tarif: je Viertelstunde, Stundenmittel, Tagesmittel, fehlende Preise', () => {
  const settings = { supplier: { all: { kind: 'dynamic', provider: 'awattar', ct: 1.8, pct: 0, gp: 5.75, interval: 15 }, meters: { WP: { ap: 20 } } } };
  const sup = supplierFor(settings, 'HAUS');
  assert.deepEqual(sup, { kind: 'dynamic', provider: 'awattar', ct: 1.8, pct: 0, gp: 5.75, interval: 15 });
  assert.equal(supplierFor(settings, 'WP').kind, 'fixed');
  assert.equal(anyDynamic(settings, ['WP']), false);
  assert.equal(anyDynamic(settings, ['WP', 'HAUS']), true);
  const spotAt = (t, iv) => (iv === 'day' ? 8 : t.getMinutes() === 0 ? 10 : t.getMinutes() === 15 ? 20 : null);
  const pts = [
    { t: new Date(2026, 10, 2, 3, 0), v: 1 },
    { t: new Date(2026, 10, 2, 3, 15), v: 2 },
    { t: new Date(2026, 10, 2, 3, 30), v: 0.5 }, // kein Preis
  ];
  const c = meterCost(pts, { fine: true, supplier: sup, spotAt });
  near(c.supplier.energy, (1 * (10 * 1.2 + 1.8) + 2 * (20 * 1.2 + 1.8)) / 100);
  assert.equal(c.supplier.missingKwh, 0.5);
  assert.equal(c.supplier.spotKwh, 3);
  near(c.supplier.spotSum / c.supplier.spotKwh, (10 + 40) / 3);
  assert.equal(c.supplier.dynamic, true);
  // Tageswerte: Tagesmittel, als Näherung markiert
  const d = meterCost([{ t: new Date(2026, 10, 2), v: 10 }], { fine: false, supplier: sup, spotAt });
  near(d.supplier.energy, (10 * (8 * 1.2 + 1.8)) / 100);
  assert.equal(d.supplier.spotApprox, true);
  // Hochrechnung mit festem Mittelwert, Grundgebühr 12 × 5,75
  const y = yearCost(3500, { year: 2026, supplier: sup, spotFlat: 9 });
  near(y.supplier.energy, (3500 * (9 * 1.2 + 1.8)) / 100);
  near(y.supplier.base, 12 * 5.75);
  const s = sumCosts([c, d]);
  assert.equal(s.supplier.dynamic, true);
  assert.equal(s.supplier.missingKwh, 0.5);
  assert.equal(s.supplier.spotApprox, true);
});

test('Börsenpreise: Stundenmittel aus vier Viertelstunden', async () => {
  localStorage.clear();
  const { http } = fakeHttp(900000, (d) => 100 + d.getMinutes()); // 0, 15, 30, 45 → Mittel 122,5 EUR/MWh
  const s = new SpotStore(http, { now: () => new Date(2026, 10, 18, 15) });
  await s.ensure(new Date(2026, 10, 1), new Date(2026, 10, 2));
  near(s.at(new Date(2026, 10, 1, 9, 30)), 13);
  near(s.at(new Date(2026, 10, 1, 9, 30), 60), 12.25);
  near(s.avg(new Date(2026, 10, 1), new Date(2026, 10, 2)), 12.25);
  assert.equal(s.series(new Date(2026, 10, 1, 9), new Date(2026, 10, 1, 10)).length, 4);
});

test('Börsenpreise: Wartezeit des Dienstes (Retry-After) wird übernommen', async () => {
  localStorage.clear();
  let n = 0;
  const ok = fakeHttp();
  const http = async (req) => {
    if (req.url.startsWith(SMARD_URL)) return { status: 503, data: '' };
    n++;
    return n === 1 ? { status: 429, data: '', headers: { 'retry-after': '1' } } : ok.http(req);
  };
  const s = new SpotStore(http, { now: () => new Date(2026, 10, 18, 15) });
  const err = await s.ensure(new Date(2026, 5, 1), new Date(2026, 6, 1)).catch((e) => e);
  assert.equal(err.busy, true);
  assert.equal(err.retryAfter, 1);
  await assert.rejects(s.ensure(new Date(2026, 5, 1), new Date(2026, 6, 1)), /ausgelastet/);
  assert.equal(n, 1, 'vor Ablauf der Wartezeit nicht erneut fragen');
  await new Promise((r) => setTimeout(r, 1100));
  await s.ensure(new Date(2026, 5, 1), new Date(2026, 6, 1));
  assert.equal(n, 2);
  assert.ok(s.at(new Date(2026, 5, 3, 12)) != null);
});

test('Börsenpreise Nachbarländer: eigene Preiszone, eigener Speicher, nur wenige Monate', async () => {
  localStorage.clear();
  assert.deepEqual(ZONES.map((z) => z.id), ['AT', 'DE-LU', 'CH', 'CZ', 'HU', 'SI', 'IT-North']);
  const { http, calls } = fakeHttp(900000, () => 50);
  const now = () => new Date(2026, 10, 18, 15);
  const at = new SpotStore(http, { now });
  const de = new SpotStore(http, { now, bzn: 'DE-LU' });
  await de.ensure(new Date(2026, 10, 18), new Date(2026, 10, 19));
  assert.match(calls[0], /bzn=DE-LU&start=2026-11-01&end=2026-11-19$/);
  near(de.at(new Date(2026, 10, 18, 9)), 5);
  assert.equal(at.at(new Date(2026, 10, 18, 9)), null, 'Österreich bleibt getrennt');
  assert.ok(localStorage.getItem('nb.spot.DE-LU.2026-11'));
  assert.equal(localStorage.getItem('nb.spot.2026-11'), null);
  // höchstens drei Monate je Nachbarland
  for (const m of [7, 8, 9]) await de.ensure(new Date(2026, m, 5), new Date(2026, m, 6));
  assert.deepEqual(JSON.parse(localStorage.getItem('nb.spot.DE-LU.index')), ['2026-08', '2026-09', '2026-10']);
  assert.equal(localStorage.getItem('nb.spot.DE-LU.2026-11'), null);
});
