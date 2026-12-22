import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as daten from '../../src/netzdaten.js';
import { OPERATORS, SMALL_OPERATORS, operatorById } from '../../src/netzbetreiber.js';
import { forYear, meterCost, gridAt } from '../../src/costs.js';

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

test('Netzentgelte: Werte aus den Verordnungen 2026 und 2027 (Stichproben)', () => {
  const a = GRID_BY_AREA;
  assert.deepEqual(a.wien[2026].nm, { lp: 54, ap: 6.98, snap: 5.58, loss: 0.7 });
  assert.deepEqual(a.noe[2026].nm, { lp: 54, ap: 8.79, snap: 7.03, loss: 0.384 });
  assert.deepEqual(a.noe[2026].u, { lp: 0, ap: 6.65, snap: 5.32, loss: 0.384 });
  assert.equal(a.innsbruck[2026].nm.ap, 8.03);
  assert.equal(a.innsbruck[2026].u.ap, 4.61);
  assert.equal(a.steiermark[2026].nm.ap, 8.82);
  assert.equal(a.ooe[2026].nm.ap, 6.29);
  assert.equal(a.kleinwalsertal[2026].nm.ap, 17.73);
  assert.equal(a.wien[2027].nm.ap, 6.58);
  assert.equal(a.noe[2027].nm.ap, 7.52);
  assert.equal(a.steiermark[2027].nm.ap, 8.29);
  assert.equal(a.ooe[2027].nm.ap, 6.42);
  assert.deepEqual(a.wien[2028].nm.lpKw, { low: 2.46, high: 3.69 });
  assert.deepEqual(a.kaernten[2028].nm.lpKw, { low: 3.51, high: 5.27 });
  // Netz Burgenland unverändert
  assert.deepEqual(a.burgenland[2025].nm, { lp: 48, ap: 7.26, snap: null, loss: 0 });
  assert.deepEqual(a.burgenland[2026].nm, { lp: 54, ap: 8.46, snap: 6.77, loss: 0 });
  assert.deepEqual(a.burgenland[2027].nm, { lp: 82.8, ap: 8.43, snap: 6.74, winap: 6.74, loss: 0 });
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

test('Umstellung unter dem Jahr: Kärnten und Klagenfurt ab 1.7.2027, Salzburg ab 1.10.2027', () => {
  const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
  try {
    setGridArea('kaernten');
    const P = daten.POWER_TARIFF;
    assert.equal(P.early, true);
    assert.equal(P.fromText, 'Juli 2027');
    assert.equal(P.since.getTime(), new Date(2027, 6, 1).getTime());
    assert.match(P.status, /laut Tarifverordnung/);
    // Arbeitspreis: bis Juni mit Pauschale, ab Juli neues System
    assert.equal(gridAt(new Date(2027, 5, 30, 12)).data.nm.ap, 10.52);
    assert.equal(gridAt(new Date(2027, 6, 1, 0, 15)).data.nm.ap, 7.79);
    assert.deepEqual(gridAt(new Date(2027, 6, 1)).data.nm.lpKw, { low: 3.51, high: 5.27 });
    // ganzes Jahr 2027: Pauschale für 181 Tage, Leistungspreis für sechs Monate (5 kW)
    const peaks = new Map();
    for (let m = 0; m < 12; m++) peaks.set(`2027-${String(m + 1).padStart(2, '0')}`, 5);
    const c = meterCost([{ t: new Date(2027, 2, 1, 12), v: 100 }, { t: new Date(2027, 7, 1, 12), v: 100 }],
      { fine: true, finePeaks: false, peaks, from: new Date(2027, 0, 1), to: new Date(2028, 0, 1) });
    near(c.grid.base, 82.8 * (181 / 365));
    near(c.grid.usage, 10.52 + 6.23); // März: voller Preis; August 12 Uhr: Sommer-Niedertarif im neuen System
    near(c.grid.power, 6 * 5 * 3.51);
    assert.equal(c.powerMonths.length, 6);
    assert.equal(c.powerMonths[0].key, '2027-07');
    setGridArea('salzburg');
    assert.equal(daten.POWER_TARIFF.fromText, 'Oktober 2027');
    assert.equal(gridAt(new Date(2027, 8, 30)).data.nm.ap, 6.4);
    assert.equal(gridAt(new Date(2027, 9, 1)).data.nm.ap, 5.18);
    setGridArea('klagenfurt');
    assert.equal(daten.POWER_TARIFF.since.getTime(), new Date(2027, 6, 1).getTime());
    assert.equal(operatorById('klagenfurt').powerSince, '2027-07-01');
    setGridArea('wien');
    assert.equal(daten.POWER_TARIFF.early, false);
    assert.equal(gridAt(new Date(2027, 10, 1)).data.nm.ap, 6.58);
  } finally {
    setGridArea('burgenland');
  }
  assert.equal(daten.POWER_TARIFF.fromText, 'Jänner 2028');
  assert.equal(daten.POWER_TARIFF.fromShort, '2028');
  assert.equal(daten.POWER_TARIFF.since.getTime(), new Date(2028, 0, 1).getTime());
  assert.match(daten.POWER_TARIFF.when, /^Netz Burgenland stellt 2028 um/);
});
