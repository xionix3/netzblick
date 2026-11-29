import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedinPeriods, feedinPrice, feedinRevenue, feedinNeedsSpot, feedinText } from '../../src/feedin.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('Einspeisung: fester Tarif, Wechsel auf Börsenpreis, je Zeitpunkt der gültige Preis', () => {
  const settings = { feedin: { periods: [
    { from: '2026-07-01', name: 'Markt', kind: 'spot', pct: 80, minus: 0.5 },
    { from: '2025-01-01', name: 'OeMAG', kind: 'fixed', ct: 7 },
  ] } };
  const ps = feedinPeriods(settings);
  assert.deepEqual(ps.map((p) => [p.name, p.current]), [['OeMAG', false], ['Markt', true]]);
  assert.equal(feedinNeedsSpot(settings), true);
  near(feedinPrice({ kind: 'fixed', ct: 7 }), 7);
  near(feedinPrice({ kind: 'spot', pct: 80, minus: 0.5 }, 10), 7.5);
  assert.equal(feedinPrice({ kind: 'spot' }, null), null);
  const pts = [
    { t: new Date(2026, 5, 20, 12), v: 2 }, // fest 7 ct
    { t: new Date(2026, 6, 20, 12), v: 4 }, // Börse 10 ct × 80 % − 0,5
    { t: new Date(2026, 6, 20, 13), v: 1 }, // kein Börsenpreis
    { t: new Date(2026, 6, 20, 2), v: 0 },
  ];
  const spotAt = (t) => (t.getHours() === 12 ? 10 : null);
  const r = feedinRevenue(pts, settings, { spotAt });
  near(r.kwh, 7);
  near(r.revenue, 2 * 0.07 + 4 * 0.075);
  near(r.pricedKwh, 6);
  near(r.missingKwh, 1);
  assert.equal(r.spot, true);
  // vor dem ersten Datum gilt der früheste Tarif
  near(feedinRevenue([{ t: new Date(2024, 5, 1, 12), v: 1 }], settings).revenue, 0.07);
  // ohne Tarif: alles fehlt
  const none = feedinRevenue(pts, {});
  near(none.missingKwh, 7);
  assert.equal(none.revenue, 0);
  assert.equal(feedinText({ kind: 'spot', pct: 80, minus: 0.5 }, { num: (x) => String(x).replace('.', ',') }), 'Börsenpreis × 80 % − 0,5 ct');
});
