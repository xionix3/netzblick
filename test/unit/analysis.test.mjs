import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyMinimum, baseLoad, peakStats, simulate, paybackYears, perYear, weekdayMon0 } from '../../src/analysis.js';
import { parsePvgis, hourOfYear, pvAtFrom, regionFor, yieldPerKwp } from '../../src/pvgis.js';

const Q = 900000;
/** Viertelstunden von from für days Tage, kw(t) → Leistung */
function series(from, days, kw) {
  const out = [];
  for (let t = from.getTime(); t < from.getTime() + days * 86400000; t += Q) out.push({ t: new Date(t), v: kw(new Date(t)) / 4, s: 'W' });
  return out;
}

test('Grundlast: niedrigste Stunde je Tag, Median der letzten 28 Tage', () => {
  // 0,2 kW in der Nacht (2–5 Uhr), sonst 1 kW; an einem Tag nachts 0,1 kW (Ausreißer zählt im Median kaum)
  const pts = series(new Date(2026, 9, 1), 40, (t) => (t.getHours() >= 2 && t.getHours() < 5 ? (t.getDate() === 15 ? 0.1 : 0.2) : 1));
  const mins = dailyMinimum(pts);
  assert.equal(mins.length, 40);
  assert.ok(Math.abs(mins[0].kw - 0.2) < 1e-9);
  const b = baseLoad(pts);
  assert.ok(Math.abs(b.kw - 0.2) < 1e-9);
  assert.equal(b.days, 28);
  assert.ok(Math.abs(b.yearKwh - 0.2 * 8760) < 1e-6);
  // Anteil: 3 von 24 Stunden 0,2 kW, sonst 1 kW → Tagesverbrauch 21,6 kWh, Grundlast 4,8 kWh
  assert.ok(Math.abs(b.shareOfTotal - 4.8 / 21.6) < 0.01);
  assert.deepEqual(b.perMonth.map((m) => m.key), ['2026-10', '2026-11']);
});

test('Grundlast: Tage mit Lücken zählen nicht', () => {
  const pts = series(new Date(2026, 9, 1), 3, () => 0.5);
  for (let i = 96; i < 96 + 40; i++) pts[i].v = null; // zweiter Tag halb leer
  assert.equal(dailyMinimum(pts).length, 2);
});

test('Spitzen: Viertelstunden über 10 kW, Uhrzeit und Wochentag', () => {
  // jeden Abend 18:00–18:30 12 kW, sonst 2 kW; Oktober 2026 beginnt an einem Donnerstag
  const pts = series(new Date(2026, 9, 1), 14, (t) => (t.getHours() === 18 && t.getMinutes() < 30 ? 12 : 2));
  const s = peakStats(pts, 10);
  assert.equal(s.over, 28);
  assert.equal(s.overDays, 14);
  assert.equal(s.band.from === 17 || s.band.from === 18, true);
  assert.equal(s.band.count, 28);
  assert.equal(s.top.length, 5);
  assert.equal(new Set(s.top.map((x) => x.t.getDate())).size, 5); // je Tag nur einmal
  assert.equal(s.grid[weekdayMon0(new Date(2026, 9, 1))][18], 4); // zwei Donnerstage × zwei Viertelstunden
  assert.ok(Math.abs(s.weekendShare - 8 / 28) < 1e-9);
  assert.equal(s.months[0].kw, 12);
});

test('Spitzen: nie über der Grenze', () => {
  const s = peakStats(series(new Date(2026, 9, 1), 2, () => 3), 10);
  assert.equal(s.over, 0);
  assert.equal(s.band, null);
  assert.equal(s.top[0].kw, 3);
});

test('PV und Speicher: Eigenverbrauch, Einspeisung, Netzbezug', () => {
  // 1 kW Verbrauch rund um die Uhr; PV 4 kW von 10 bis 14 Uhr (je kWp 1 kW, kwp 4)
  const load = series(new Date(2026, 5, 1), 1, () => 1);
  const pvAt = (t) => (t.getHours() >= 10 && t.getHours() < 14 ? 0.25 : 0);
  const a = simulate(load, { pvAt, kwp: 4 });
  assert.ok(Math.abs(a.pvKwh - 16) < 1e-9);
  assert.ok(Math.abs(a.directKwh - 4) < 1e-9);
  assert.ok(Math.abs(a.feedKwh - 12) < 1e-9);
  assert.ok(Math.abs(a.gridKwh - 20) < 1e-9);
  assert.ok(Math.abs(a.autarky - 4 / 24) < 1e-9);
  // mit 10 kWh Speicher: lädt höchstens 5 kW (0,5 C) → aus 12 kWh Überschuss 10 kWh/0,95 nötig, Leistung reicht
  const b = simulate(load, { pvAt, kwp: 4, battery: 10 });
  assert.ok(b.gridKwh < a.gridKwh);
  assert.ok(b.feedKwh < a.feedKwh);
  assert.ok(b.fromBatteryKwh > 8 && b.fromBatteryKwh <= 10 * 0.95 + 1e-9);
  // Energie bleibt erhalten: Verbrauch = Netz + direkt + Speicher
  assert.ok(Math.abs(b.loadKwh - (b.gridKwh + b.directKwh + b.fromBatteryKwh)) < 1e-9);
  assert.equal(b.gridPoints.length, load.length);
});

test('Speicher an vorhandener PV-Anlage: Einspeisung lädt, Bezug entlädt', () => {
  const load = series(new Date(2026, 5, 1), 1, (t) => (t.getHours() >= 18 ? 2 : 0));
  const feed = new Map(series(new Date(2026, 5, 1), 1, (t) => (t.getHours() >= 10 && t.getHours() < 14 ? 3 : 0)).map((p) => [p.t.getTime(), p.v]));
  const r = simulate(load, { battery: 5, extraFeed: feed });
  assert.equal(r.directKwh, 0);
  assert.ok(r.fromBatteryKwh > 4 && r.fromBatteryKwh < 5);
  assert.ok(Math.abs(r.gridKwh - (12 - r.fromBatteryKwh)) < 1e-9);
});

test('Amortisation und Hochrechnung', () => {
  assert.equal(paybackYears(10000, 1000), 10);
  assert.equal(paybackYears(10000, -5), null);
  assert.equal(perYear(100, 73), 500);
});

test('PVGIS: Stundenwerte mehrerer Jahre mitteln, Lücken füllen, 29. Februar weglassen', () => {
  const hourly = [];
  for (const y of [2020, 2021]) {
    for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += 3600000) {
      const d = new Date(t);
      const h = d.getUTCHours();
      const P = h >= 8 && h < 16 ? (y === 2020 ? 400 : 600) : 0;
      hourly.push({ time: `${y}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}:${String(h).padStart(2, '0')}10`, P });
    }
  }
  // Lücke am 30. Juni 2021 um 11 Uhr
  const gap = hourly.findIndex((r) => r.time === '20210630:1110');
  hourly[gap].P = 0;
  const arr = parsePvgis({ outputs: { hourly } });
  assert.equal(arr.length, 8760);
  assert.equal(arr[hourOfYear(new Date(Date.UTC(2023, 5, 30, 11)))], 0.5); // (400 + 600) / 2, Lücke gefüllt
  assert.equal(arr[hourOfYear(new Date(Date.UTC(2023, 5, 30, 3)))], 0);
  assert.ok(Math.abs(yieldPerKwp(arr) - 365 * 8 * 0.5) < 1e-6);
  // Viertelstunde: ein Viertel des Stundenwerts; 29. Februar wie 28.
  const at = pvAtFrom(arr);
  assert.equal(at(new Date(Date.UTC(2024, 1, 29, 10, 15))), 0.125);
  assert.throws(() => parsePvgis({ outputs: { hourly: [] } }));
});

test('PVGIS: Region nach Postleitzahl', () => {
  assert.equal(regionFor('7000').name, 'Burgenland');
  assert.equal(regionFor('2425').name, 'Burgenland');
  assert.equal(regionFor('2700').name, 'Niederösterreich');
  assert.equal(regionFor('1010').name, 'Wien');
  assert.equal(regionFor('6900').name, 'Vorarlberg');
  assert.equal(regionFor('6020').name, 'Tirol');
  assert.equal(regionFor('').name, 'Burgenland');
});
