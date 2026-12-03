import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMarket, compareOffers, offerRevenue, currentPrice, offerFormula, weightedSpot } from '../../src/feedin-offers.js';
import { feedinRevenue, setFeedinMarket, feedinText, feedinNeedsMarket, feedinNeedsSpot } from '../../src/feedin.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

const feedin = {
  updated: '2026-12-03T05:00:00Z',
  indices: {
    oemag: { values: { '2026-06': 6.772, '2026-07': 6.146 } },
    rmw: { values: { '2026-06': 5.55 } }, // Juli noch nicht veröffentlicht
    oespi: { values: { '2026-06': 86.19, '2026-07': 97.71 } },
    oespiQPeak: { values: { '2026-Q2': 57.49, '2026-Q3': 91.02 } },
  },
  offers: [
    { id: 'a/oemag', supplier: 'OeMAG', name: 'Marktpreis', calc: { kind: 'index', index: 'oemag' }, areas: null, contract: null },
    { id: 'b/float', supplier: 'B', name: 'Float', calc: { kind: 'index', index: 'rmw', cutMin: 1.5, floor: 0 }, areas: null, contract: null },
    { id: 'c/oespi', supplier: 'C', name: 'Monat', calc: { kind: 'index', index: 'oespi', mult: 0.025 }, areas: ['burgenland'], contract: 'Stromvertrag' },
    { id: 'd/spot', supplier: 'D', name: 'Spot', calc: { kind: 'spot', interval: 60, cutPct: 19 }, areas: null, contract: null, gp: 5 },
    { id: 'e/staffel', supplier: 'E', name: 'Staffel', calc: { kind: 'fixed', ct: 2, yearStart: 2, tiers: [{ upTo: 3, ct: 4 }, { upTo: 5, ct: 3 }, { ct: 2 }] }, areas: ['tirol'], contract: null },
    { id: 'f/monat', supplier: 'F', name: 'Monatspreis', calc: { kind: 'published' }, published: { '2026-07': 9 }, areas: null, contract: null },
  ],
};
const pts = [
  { t: new Date(2026, 5, 15, 12), v: 2 }, // Juni
  { t: new Date(2026, 6, 15, 12), v: 4 }, // Juli
];
const spotAt = (t) => (t.getMonth() === 5 ? 4 : 6); // ct netto

test('Einspeiseangebote: Formeln mit Marktwerten, Börsenpreis, Mengenstufen', () => {
  const market = makeMarket(feedin);
  const ctx = { market, spotAt, fine: true, estimate: (t) => weightedSpot(pts, spotAt).get(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`) };
  near(offerRevenue(feedin.offers[0], pts, ctx).eur, (2 * 6.772 + 4 * 6.146) / 100);
  // Juli-Referenzmarktwert fehlt: Ersatz ist der einspeisungsgewichtete Börsenpreis (6 ct) → 4,5 ct
  const fl = offerRevenue(feedin.offers[1], pts, ctx);
  near(fl.eur, (2 * (5.55 - 1.5) + 4 * 4.5) / 100);
  near(fl.estKwh, 4);
  near(offerRevenue(feedin.offers[2], pts, ctx).eur, (2 * 2.15475 + 4 * 2.44275) / 100);
  near(offerRevenue(feedin.offers[3], pts, ctx).eur, (2 * 4 * 0.81 + 4 * 6 * 0.81) / 100);
  // Stufen: 3 kWh zu 4 ct, 2 kWh zu 3 ct, 1 kWh zu 2 ct
  near(offerRevenue(feedin.offers[4], pts, ctx).eur, (3 * 4 + 2 * 3 + 1 * 2) / 100);
  const pub = offerRevenue(feedin.offers[5], pts, ctx);
  near(pub.missingKwh, 2);
});

test('Vergleich: Reihung nach Erlös, Grundgebühr, Gebiet, zu wenig Preise', () => {
  const market = makeMarket(feedin);
  const r = compareOffers({ offers: feedin.offers, points: pts, market, spotAt, operator: 'burgenland', from: new Date(2026, 5, 1), to: new Date(2026, 7, 1) });
  assert.deepEqual(r.open.map((o) => o.offer.id), ['f/monat']);
  const ids = r.rows.map((x) => x.offer.id);
  assert.equal(ids[0], 'a/oemag');
  const spot = r.rows.find((x) => x.offer.id === 'd/spot');
  near(spot.fee, 10); // 2 Monate × 5 €
  near(spot.net, spot.eur - 10);
  assert.equal(r.rows.find((x) => x.offer.id === 'e/staffel').local, false);
  assert.equal(r.rows.find((x) => x.offer.id === 'c/oespi').local, true);
  for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i - 1].net >= r.rows[i].net);
});

test('Aktueller Preis und Formel in Worten', () => {
  const market = makeMarket(feedin);
  near(currentPrice(feedin.offers[2], market).ct, 2.44275);
  assert.equal(currentPrice(feedin.offers[2], market).key, '2026-07');
  assert.equal(currentPrice(feedin.offers[3], market), null);
  assert.equal(currentPrice(feedin.offers[4], market).ct, 4);
  assert.match(offerFormula(feedin.offers[1]), /Referenzmarktwert PV − 1,5 ct, nie unter 0/);
  assert.match(offerFormula(feedin.offers[2]), /2,5 × ÖSPI Monat Base ÷ 100/);
  assert.match(offerFormula(feedin.offers[3]), /Börsenpreis je Stunde − 19 %/);
});

test('Eigener Einspeisetarif aus der Liste: Erlös über die Marktwerte', () => {
  setFeedinMarket(makeMarket(feedin));
  const settings = { feedin: { periods: [{ from: '2026-01-01', name: 'C Monat', kind: 'offer', offer: 'c/oespi', calc: feedin.offers[2].calc }] } };
  assert.equal(feedinNeedsMarket(settings), true);
  assert.equal(feedinNeedsSpot(settings), false);
  near(feedinRevenue(pts, settings, { spotAt }).revenue, (2 * 2.15475 + 4 * 2.44275) / 100);
  assert.match(feedinText(settings.feedin.periods[0]), /ÖSPI/);
  // Stufen auch im eigenen Tarif
  const st = { feedin: { periods: [{ from: '2026-01-01', name: 'E', kind: 'offer', offer: 'e/staffel', calc: feedin.offers[4].calc }] } };
  near(feedinRevenue(pts, st, {}).revenue, 0.2);
  // ohne Tarifliste: gespeicherte Formel
  setFeedinMarket(null);
  near(feedinRevenue(pts, st, {}).revenue, 0.2);
  assert.equal(feedinRevenue(pts, settings, {}).missingKwh, 6);
});
