import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as daten from '../../src/netzdaten.js';
import { OPERATORS, SMALL_OPERATORS, operatorById } from '../../src/netzbetreiber.js';
import { forYear } from '../../src/costs.js';

const { GRID_BY_AREA, GRID_AREAS, setGridArea } = daten;
const near = (a, b, tol = 0.0051) => Math.abs(a - b) <= tol;

test('Netzentgelte: alle 14 Netzbereiche, in sich stimmig', () => {
  assert.equal(GRID_AREAS.length, 14);
  for (const id of GRID_AREAS) {
    const t = GRID_BY_AREA[id];
    for (const y of [2026, 2027, 2028]) {
      const g = t[y];
      // der Nieder-Arbeitspreis ist 20 % günstiger
      assert.ok(near(g.nm.snap, g.nm.ap * 0.8), `${id} ${y}: Nieder-Arbeitspreis ${g.nm.snap} zu ${g.nm.ap}`);
      assert.ok(near(g.u.snap, g.u.ap * 0.8), `${id} ${y}: unterbrechbar ${g.u.snap} zu ${g.u.ap}`);
      assert.ok(g.nm.ap > 3 && g.nm.ap < 18 && g.nm.loss >= 0 && g.nm.loss < 1, `${id} ${y}: Größenordnung`);
    }
    assert.equal(t[2026].nm.lp, 54);
    assert.equal(t[2027].nm.lp, 82.8);
    assert.equal(t[2027].metering.three, 0);
    // Leistungspreis über 10 kW: das Eineinhalbfache
    assert.ok(near(t[2028].nm.lpKw.high, t[2028].nm.lpKw.low * 1.5), `${id}: Leistungspreis`);
    assert.equal(t[2028].nm.lp, 0);
  }
});

test('Netzentgelte: Werte aus der Verordnung 2026 und dem Entwurf 2027 (Stichproben)', () => {
  const a = GRID_BY_AREA;
  assert.deepEqual(a.wien[2026].nm, { lp: 54, ap: 6.98, snap: 5.58, loss: 0.7 });
  assert.deepEqual(a.noe[2026].nm, { lp: 54, ap: 8.79, snap: 7.03, loss: 0.384 });
  assert.deepEqual(a.noe[2026].u, { lp: 0, ap: 6.65, snap: 5.32, loss: 0.384 });
  assert.equal(a.innsbruck[2026].nm.ap, 8.03);
  assert.equal(a.innsbruck[2026].u.ap, 4.61);
  assert.equal(a.steiermark[2026].nm.ap, 8.82);
  assert.equal(a.ooe[2026].nm.ap, 6.29);
  assert.equal(a.kleinwalsertal[2026].nm.ap, 17.73);
  assert.equal(a.wien[2027].nm.ap, 6.61);
  assert.equal(a.noe[2027].nm.ap, 7.53);
  assert.equal(a.steiermark[2027].nm.ap, 8.31);
  assert.equal(a.ooe[2027].nm.ap, 6.44);
  assert.deepEqual(a.wien[2028].nm.lpKw, { low: 2.46, high: 3.69 });
  assert.deepEqual(a.kaernten[2028].nm.lpKw, { low: 3.51, high: 5.27 });
  // Netz Burgenland unverändert
  assert.deepEqual(a.burgenland[2025].nm, { lp: 48, ap: 7.26, snap: null, loss: 0 });
  assert.deepEqual(a.burgenland[2026].nm, { lp: 54, ap: 8.46, snap: 6.77, loss: 0 });
  assert.deepEqual(a.burgenland[2027].nm, { lp: 82.8, ap: 8.44, snap: 6.75, winap: 6.75, loss: 0 });
  assert.deepEqual(a.burgenland[2028].nm, { lp: 0, ap: 6.6, snap: 5.28, winap: 5.28, loss: 0, lpKw: { low: 3.4, high: 5.1 } });
  assert.deepEqual(a.burgenland[2028].u, { lp: 0, ap: 6.1, snap: 4.88, winap: 4.88, loss: 0, lpKw: null });
});

test('Netzbereich wechseln: die Rechnung nimmt die Preise des gewählten Bereichs', () => {
  try {
    assert.equal(daten.GRID_AREA, 'burgenland');
    assert.equal(setGridArea('wien'), true);
    assert.equal(daten.GRID[2026].nm.ap, 6.98);
    assert.equal(forYear(daten.GRID, 2025).year, 2026); // ältere Jahre: mit 2026 gerechnet
    assert.equal(forYear(daten.GRID, 2025).approx, true);
    assert.equal(setGridArea('gibt-es-nicht'), false);
    assert.equal(daten.GRID_AREA, 'burgenland');
  } finally {
    setGridArea('burgenland');
  }
  assert.equal(daten.GRID[2026].nm.ap, 8.46);
  assert.equal(forYear(daten.GRID, 2025).year, 2025);
});

test('Jeder Netzbetreiber gehört zu einem Netzbereich mit Preisen', () => {
  const small = SMALL_OPERATORS.map((o) => (Array.isArray(o) ? operatorById(o[1]) : o));
  const all = [...OPERATORS, ...small];
  assert.ok(all.length > 110);
  for (const o of all) assert.ok(o && GRID_AREAS.includes(o.bereich), `${o && o.name}: Bereich ${o && o.bereich}`);
  assert.ok(all.some((o) => o.bereich === 'kleinwalsertal'));
});
