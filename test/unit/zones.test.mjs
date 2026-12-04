import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeZones, zoneIndexAt, zoneCtAt, zoneMeanCt, rangesText, zoneRanges, zoneEnd, validMap } from '../../src/zones.js';
import { meterCost, yearCost, supplierFor, supplierTimeline, setZoneSource, needsZoneCatalog } from '../../src/costs.js';
import { formValues, supplierOf, zoneSourceOf, priceText, periodAt, loadCatalog } from '../../src/catalog.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
// smartTIMES Dezember 2026
const T = { kind: 'zones', zones: [{ name: 'Off-Peak', ct: 30.01 }, { name: 'Shoulder', ct: 34.51 }, { name: 'Peak', ct: 42.01 }], map: '110011222100000012222211', zgp: 2.99 };
const at = (h, d = 2) => new Date(2026, 11, d, h, 15); // 2. 12. 2026 ist ein Mittwoch

test('Preiszonen: Zone und Preis je Uhrzeit, Zeiträume, Mittel', () => {
  const z = normalizeZones(T);
  assert.equal(zoneIndexAt(z, at(3)), 0);
  assert.equal(zoneIndexAt(z, at(5)), 1);
  assert.equal(zoneIndexAt(z, at(18)), 2);
  assert.equal(zoneCtAt(z, at(12)), 30.01);
  assert.deepEqual(zoneRanges(z.map, 0), [[2, 4], [10, 16]]);
  assert.equal(rangesText(z.map, 0), '02–04 und 10–16 Uhr');
  assert.equal(rangesText(z.map, 1), '00–02, 04–06, 09–10, 16–17 und 22–24 Uhr');
  near(zoneMeanCt(z), (30.01 + 34.51 + 42.01) / 3); // je acht Stunden
  assert.equal(zoneEnd(z, at(18)).getHours(), 22);
  assert.equal(normalizeZones({ ...T, map: '0123' }), null);
  assert.equal(normalizeZones({ ...T, zones: [{ name: 'A', ct: 1 }, { name: 'B' }, { name: 'C', ct: 3 }] }), null);
  assert.equal(validMap('000000111111111111111100', 2), true);
  assert.equal(validMap('000000111111111111111102', 2), false);
});

test('Preiszonen: am Wochenende andere Zeiten', () => {
  const z = normalizeZones({ kind: 'zones', zones: [{ name: 'Nieder', ct: 10 }, { name: 'Hoch', ct: 20 }], map: '000000111111111111111100', mapWe: '000000000000000000000000' });
  assert.equal(zoneCtAt(z, at(12, 2)), 20); // Mittwoch
  assert.equal(zoneCtAt(z, at(12, 5)), 10); // Samstag
  near(zoneMeanCt(z), ((8 * 10 + 16 * 20) / 24 * 5 + 10 * 2) / 7);
});

test('Kosten mit Preiszonen: Viertelstunden genau, Tageswerte mit dem Mittel', () => {
  const settings = { supplier: { all: T, meters: {} } };
  const sup = supplierFor(settings, 'a');
  assert.equal(sup.kind, 'zones');
  assert.equal(sup.gp, 2.99);
  const pts = [{ t: at(3), v: 1 }, { t: at(5), v: 2 }, { t: at(18), v: 3 }];
  const c = meterCost(pts, { supplier: sup, fine: true, from: new Date(2026, 11, 1), to: new Date(2027, 0, 1) });
  near(c.supplier.energy, (1 * 30.01 + 2 * 34.51 + 3 * 42.01) / 100);
  assert.deepEqual(c.supplier.zoneKwh, [1, 2, 3]);
  assert.deepEqual(c.supplier.zoneNames, ['Off-Peak', 'Shoulder', 'Peak']);
  near(c.supplier.base, (2.99 * 12 * 31) / 365, 1e-6);
  assert.equal(c.supplier.zonesApprox, false);
  const day = meterCost([{ t: new Date(2026, 11, 2), v: 6 }], { supplier: sup, fine: false });
  near(day.supplier.energy, (6 * (30.01 + 34.51 + 42.01)) / 3 / 100);
  assert.equal(day.supplier.zonesApprox, true);
  // Hochrechnung ohne Uhrzeit: Mittel der Zonen
  const y = yearCost(3000, { supplier: sup, year: 2026 });
  near(y.supplier.energy, (3000 * (30.01 + 34.51 + 42.01)) / 3 / 100, 1e-6);
  near(y.supplier.base, 2.99 * 12, 1e-6);
});

const CATALOG = {
  suppliers: [{ id: 's', name: 'S', areas: null }],
  tariffs: [{ id: 's/zeiten', supplier: 's', name: 'Zeiten', kind: 'zones', periods: [
    { from: '2026-11-01', to: '2026-11-30', gp: 2.99, map: T.map, zones: [{ name: 'Off-Peak', ct: 27.78 }, { name: 'Shoulder', ct: 31.94 }, { name: 'Peak', ct: 38.89 }] },
    { from: '2026-12-01', to: null, gp: 3.49, map: T.map, zones: T.zones },
  ] }],
};

test('Tarifliste: Preiszonen wählen, Monatspreise folgen der Liste', () => {
  const t = CATALOG.tariffs[0];
  const v = formValues(t, periodAt(t, '2026-11-15'));
  assert.equal(v.kind, 'zones');
  assert.equal(v.follow, true);
  assert.equal(v.zones[2].ct, 38.89);
  assert.equal(v.zgp, 2.99);
  assert.equal(supplierOf(t, t.periods[1]).gp, 3.49);
  assert.match(priceText(t, t.periods[1], (x, d) => x.toFixed(d).replace('.', ',')), /Off-Peak 30,01 \/ Shoulder 34,51 \/ Peak 42,01 ct, 3,49 €\/Monat/);
  const src = zoneSourceOf(CATALOG);
  assert.equal(src('s/zeiten')(new Date(2026, 9, 31)), null); // vor dem ersten bekannten Monat
  assert.equal(src('s/zeiten')(new Date(2026, 10, 30, 23)).zones[0].ct, 27.78);
  assert.equal(src('gibts/nicht'), null);

  // gespeichert mit den Novemberpreisen, Liste bekannt: Dezember rechnet mit den Dezemberpreisen
  const settings = { supplier: { all: { ...v, from: '2026-10-01', catalog: 's/zeiten' }, meters: {} } };
  assert.equal(needsZoneCatalog(settings), true);
  const pts = [{ t: new Date(2026, 9, 10, 18), v: 1 }, { t: new Date(2026, 10, 10, 18), v: 1 }, { t: new Date(2026, 11, 10, 18), v: 1 }];
  setZoneSource(null);
  near(meterCost(pts, { supplier: supplierFor(settings, 'a'), fine: true }).supplier.energy, (3 * 38.89) / 100);
  setZoneSource(src);
  const c = meterCost(pts, { supplier: supplierFor(settings, 'a'), fine: true, from: new Date(2026, 10, 1), to: new Date(2027, 0, 1) });
  near(c.supplier.energy, (38.89 + 38.89 + 42.01) / 100); // Oktober: eigene Werte, da die Liste noch nichts kennt
  near(c.supplier.base, (2.99 * 12 * 30 + 3.49 * 12 * 31) / 365, 1e-6);
  // „nicht folgen“: nur die eigenen Werte
  const fixed = { supplier: { all: { ...settings.supplier.all, follow: false }, meters: {} } };
  assert.equal(needsZoneCatalog(fixed), false);
  near(meterCost(pts, { supplier: supplierFor(fixed, 'a'), fine: true }).supplier.energy, (3 * 38.89) / 100);
  setZoneSource(null);
});

test('Wechsel von Fixpreis zu Preiszonen unter dem Jahr', () => {
  const settings = { supplier: { all: { ...T, from: '2026-12-01' }, history: [{ from: '2026-01-01', kind: 'fixed', ap: 20, gp: 4 }], meters: {} } };
  const at2 = supplierTimeline(settings, 'a');
  const c = meterCost([{ t: new Date(2026, 10, 30, 18), v: 1 }, { t: new Date(2026, 11, 1, 18), v: 1 }], { supplierAt: at2, fine: true });
  near(c.supplier.energy, (20 + 42.01) / 100);
});

test('Tarifliste laden: Preiszonen-Tarife (zoned) kommen zu den übrigen', async () => {
  const file = { version: 1, updated: '2026-12-04T05:00:00Z', suppliers: CATALOG.suppliers, tariffs: [{ id: 's/fix', supplier: 's', name: 'Fix', kind: 'fixed', periods: [{ from: '2026-01-01', to: null, ap: 15 }] }], zoned: CATALOG.tariffs };
  const c = await loadCatalog(async () => ({ status: 200, data: JSON.parse(JSON.stringify(file)) }), { force: true });
  assert.deepEqual(c.tariffs.map((t) => t.id), ['s/fix', 's/zeiten']);
  assert.equal(c.zoned, undefined);
});
