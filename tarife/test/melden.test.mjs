import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findProblems, report } from '../melden.mjs';

const adapters = [{ id: 'a', name: 'A', sources: ['https://a.at/preise'] }, { id: 'b', name: 'B', sources: [{ url: 'https://b.at/' }] }, { id: 'c', name: 'C', sources: [] }];

test('Meldung: Fehler, weniger Tarife, lange nicht gelesen; Befehle mit Adressen', () => {
  const status = { date: '2026-12-10', suppliers: { a: { ok: false, error: 'https://a.at/preise: 404' }, b: { ok: true, tariffs: 1, problems: [] } } };
  const old = { suppliers: { b: { ok: true, tariffs: 3 } } };
  const store = { suppliers: { a: { lastOk: '2026-12-09' }, c: { name: 'C', lastOk: '2026-12-01' } } };
  const p = findProblems(status, old, store, adapters);
  assert.deepEqual(p.map((x) => [x.id, x.kind]), [['a', 'fehler'], ['b', 'weniger'], ['c', 'veraltet']]);
  const md = report(p, { date: '2026-12-10' });
  assert.match(md, /tarife-meldung ids: a,b,c/);
  assert.match(md, /-f urls="https:\/\/a\.at\/preise"/);
  assert.match(md, /tarife\.yml -R \S+ -f nur=a/);
});

test('Meldung: Teil-Lauf nur für die gewählten Lieferanten, alles gut', () => {
  const status = { date: '2026-12-10', suppliers: { a: { ok: true, tariffs: 2, problems: [] }, b: { ok: false, error: 'x' } } };
  const p = findProblems(status, { suppliers: {} }, null, adapters, { only: new Set(['a']) });
  assert.equal(p.length, 0);
  assert.match(report(p, { date: '2026-12-10', partial: true }), /Alle neu gelesenen Lieferanten laufen/);
});
