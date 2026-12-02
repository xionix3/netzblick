import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pricePeriods, supplierFor, supplierTimeline } from '../../src/costs.js';
import { firstYearAp, formValues, priceText } from '../../src/catalog.js';
import { firstYearCost } from '../../src/savings.js';

const num = (x, d) => x.toFixed(d).replace('.', ',');

test('Eigener Tarif mit Neukundenpreis: erstes Jahr ap1, danach regulär', () => {
  const settings = { supplier: { all: { kind: 'fixed', from: '2026-03-01', ap: 18, ap1: 12, gp: 5 } } };
  const p = pricePeriods(settings);
  assert.equal(p.length, 2);
  assert.deepEqual([p[0].tariff.ap, p[1].tariff.ap], [12, 18]);
  assert.equal(p[1].start.getFullYear(), 2027);
  const at = supplierTimeline(settings, 'x');
  assert.equal(at(new Date(2026, 5, 1)).ap, 12);
  assert.equal(at(new Date(2027, 5, 1)).ap, 18);
  assert.equal(supplierFor(settings, 'x', new Date(2026, 5, 1)).ap, 12);
  assert.equal(supplierFor(settings, 'x', new Date(2027, 5, 1)).ap, 18);
});

test('Neukundenpreis endet früher, wenn danach schon ein neuer Tarif beginnt', () => {
  const settings = { supplier: { history: [{ kind: 'fixed', from: '2026-01-01', ap: 18, ap1: 12 }], all: { kind: 'fixed', from: '2026-06-01', ap: 15 } } };
  const p = pricePeriods(settings);
  assert.deepEqual(p.map((x) => x.tariff.ap), [12, 15]);
});

test('Tarifliste: Preis im ersten Jahr aus ap1, Prozent oder Gratistagen', () => {
  const t = { kind: 'fixed' };
  assert.equal(firstYearAp(t, { ap: 18, ap1: 12 }), 12);
  assert.equal(firstYearAp(t, { ap: 20, rabatt1: 25 }), 15);
  assert.equal(firstYearAp(t, { ap: 36.5, gratisTage: 73 }), 29.2);
  assert.equal(firstYearAp(t, { ap: 20, rabatt1: 50, rabattKwh: 3749 }), null);
  assert.equal(formValues(t, { ap: 18, ap1: 12, gp: 5 }).ap1, 12);
  assert.equal(priceText(t, { ap: 18, ap1: 12, gp: 5 }, num), '18,00 ct (1. Jahr 12,00 ct), 5,00 €/Monat');
});

test('Vergleich: Rabatt nur bis zu einer Menge', () => {
  const cost = { total: 1000, energy: 700, kwh: 5000 };
  const r = firstYearCost({ kind: 'fixed' }, { ap: 20, rabatt1: 50, rabattKwh: 3749 }, cost, () => null);
  assert.equal(Math.round(r.total * 100) / 100, 1000 - 374.9);
});
