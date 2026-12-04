import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyStore, addObservations, publicView, slug } from '../lib/store.mjs';
import { validate } from '../lib/validate.mjs';
import { findPrices, num, htmlToText } from '../lib/text.mjs';
import { parseRobots } from '../lib/fetch.mjs';

const sup = { id: 'test', name: 'Test Strom' };
const fix = (ap, gp = 2) => ({ name: 'Fix 12', kind: 'fixed', ap, gp });

test('gleiche Preise verlängern den Zeitraum, neue Preise beginnen einen neuen', () => {
  const s = emptyStore();
  addObservations(s, sup, [fix(19.9)], '2026-11-01');
  addObservations(s, sup, [fix(19.9)], '2026-11-02');
  addObservations(s, sup, [fix(17.5)], '2026-11-03');
  const t = s.tariffs['test/fix-12'];
  assert.equal(t.periods.length, 2);
  assert.deepEqual([t.periods[0].from, t.periods[0].to, t.periods[0].ap], ['2026-11-01', '2026-11-02', 19.9]);
  assert.deepEqual([t.periods[1].from, t.periods[1].to, t.periods[1].ap], ['2026-11-03', null, 17.5]);
  assert.equal(t.periods[1].approx, undefined);
});

test('Webarchiv: ältere Beobachtungen sortieren sich ein, große Lücke = ungefähr', () => {
  const s = emptyStore();
  addObservations(s, sup, [fix(17.5)], '2026-11-03');
  addObservations(s, sup, [fix(24)], '2024-02-10', { source: 'archive' });
  addObservations(s, sup, [fix(24)], '2024-08-10', { source: 'archive' });
  addObservations(s, sup, [fix(21, 2.5)], '2025-05-01', { source: 'archive' });
  const p = s.tariffs['test/fix-12'].periods;
  assert.deepEqual(p.map((x) => [x.from, x.to, x.ap]), [['2024-02-10', '2025-04-30', 24], ['2025-05-01', '2026-11-02', 21], ['2026-11-03', null, 17.5]]);
  assert.equal(p[1].approx, true);
  assert.equal(p[1].gp, 2.5);
});

test('„gültig ab“ aus der Quelle gewinnt', () => {
  const s = emptyStore();
  addObservations(s, sup, [fix(19.9)], '2026-10-01');
  addObservations(s, sup, [{ ...fix(18.9), validFrom: '2026-11-01' }], '2026-11-05');
  const p = s.tariffs['test/fix-12'].periods;
  assert.deepEqual(p.map((x) => [x.from, x.to]), [['2026-10-01', '2026-10-31'], ['2026-11-01', null]]);
});

test('vollständiger Lauf ohne den Tarif: beendet mit der letzten Beobachtung; taucht er wieder auf, läuft er weiter', () => {
  const s = emptyStore();
  addObservations(s, sup, [fix(19.9), { name: 'Float', kind: 'dynamic', ct: 1.8, gp: 3 }], '2026-11-01', { complete: true });
  addObservations(s, sup, [fix(19.9)], '2026-11-02', { complete: true });
  assert.equal(s.tariffs['test/float'].ended, '2026-11-01');
  const v = publicView(s);
  const fl = v.tariffs.find((t) => t.id === 'test/float');
  assert.equal(fl.periods[0].to, '2026-11-01');
  addObservations(s, sup, [fix(19.9), { name: 'Float', kind: 'dynamic', ct: 1.8, gp: 3 }], '2026-11-03', { complete: true });
  assert.equal(s.tariffs['test/float'].ended, undefined);
});

test('Plausibilität: falsche Einheiten und Gewerbepreise fliegen raus', () => {
  const r = validate([fix(19.9), fix(0.199), { name: 'Spot', kind: 'dynamic' }, { name: 'X', kind: 'fixed', ap: 20, gp: 120 }], { id: 'x' });
  assert.equal(r.tariffs.length, 1);
  assert.equal(r.problems.length, 3);
});

test('Text: Zahlen, Preise, HTML, robots.txt, Kürzel', () => {
  assert.equal(num('1.234,56'), 1234.56);
  const p = findPrices('Energiepreis: 0,1990 EUR/kWh brutto · Grundpauschale € 3,50 pro Monat');
  assert.deepEqual(p.map((x) => [x.value, x.unit]), [[19.9, 'ct/kWh'], [3.5, '€/Monat']]);
  assert.equal(htmlToText('<td>A</td><td>1,5&nbsp;ct/kWh</td>'), 'A | 1,5 ct/kWh |');
  assert.deepEqual(parseRobots('User-agent: *\nDisallow: /intern\n'), [{ allow: false, path: '/intern' }]);
  assert.equal(slug('Öko Strom Fix 12 – Ökö!'), 'oeko-strom-fix-12-oekoe');
});

test('Webarchiv: nur im Archiv bekannte Tarife enden mit ihrer letzten Beobachtung', async () => {
  const { emptyStore, addObservations, endStale, publicView } = await import('../lib/store.mjs');
  const s = emptyStore();
  const sup = { id: 'x', name: 'X', web: 'w' };
  s.suppliers.x = { id: 'x', name: 'X' };
  addObservations(s, sup, [{ name: 'Neu', kind: 'fixed', ap: 20, gp: 5 }], '2026-12-02', { complete: true });
  addObservations(s, sup, [{ name: 'Alt', kind: 'fixed', ap: 12, gp: 5 }], '2024-03-01', { source: 'archive' });
  addObservations(s, sup, [{ name: 'Alt', kind: 'fixed', ap: 12, gp: 5 }], '2024-09-01', { source: 'archive' });
  endStale(s, 'x');
  const v = publicView(s);
  const alt = v.tariffs.find((t) => t.name === 'Alt');
  assert.equal(alt.ended, '2024-09-01');
  assert.equal(alt.periods.at(-1).to, '2024-09-01');
  assert.equal(v.tariffs.find((t) => t.name === 'Neu').ended, undefined);
});

test('zwei Beobachtungen am selben Tag: die neuere gilt, keine leeren Zwischenzeiträume', () => {
  const store = emptyStore();
  const sup = { id: 's' };
  const obs = (ap, validFrom) => [{ name: 'Monat', kind: 'variable', ap, validFrom }];
  addObservations(store, sup, obs(10, '2026-01-01'), '2026-01-01', { source: 'archive' });
  addObservations(store, sup, obs(12, '2026-02-01'), '2026-02-01', { source: 'archive' });
  addObservations(store, sup, obs(12.01, '2026-02-01'), '2026-02-01', { source: 'archive' }); // anderer Stand, ein Cent mehr
  addObservations(store, sup, obs(12, '2026-02-01'), '2026-02-01', { source: 'archive' });
  addObservations(store, sup, obs(12, '2026-02-01'), '2026-02-20', { source: 'archive' });
  addObservations(store, sup, obs(14, '2026-03-01'), '2026-03-01', { source: 'archive' });
  const p = store.tariffs['s/monat'].periods;
  assert.deepEqual(p.map((x) => [x.from, x.to, x.ap]), [['2026-01-01', '2026-01-31', 10], ['2026-02-01', '2026-02-28', 12], ['2026-03-01', null, 14]]);
});
