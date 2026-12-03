// Einspeisetarife im Vergleich: die Preisformeln der Abnehmer (aus der Tarifliste) mit den Marktwerten
// (OeMAG-Marktpreis, Referenzmarktwert PV, ÖSPI) und Börsenpreisen, durchgerechnet mit deiner echten Einspeisung.
// Formel eines Angebots (calc), wie im Tarif-Crawler (tarife/einspeisung.mjs):
//   Preis = Basis × mult − max(|Basis| × cutPct %, cutMin), nicht unter floor; tiers je Menge im Jahr.
import { inArea } from './catalog.js';

const pad = (n) => String(n).padStart(2, '0');
export const monthKeyOf = (t) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
export const quarterKeyOf = (t) => `${t.getFullYear()}-Q${Math.floor(t.getMonth() / 3) + 1}`;
const keyOf = (id, t) => (id === 'oespiQPeak' ? quarterKeyOf(t) : monthKeyOf(t));
/** Monat 'JJJJ-MM' → Date (1. des Monats) */
export const monthStart = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);

export const INDEX_LABEL = {
  oemag: 'OeMAG-Marktpreis',
  rmw: 'Referenzmarktwert PV',
  oespi: 'ÖSPI Monat Base',
  oespiQPeak: 'ÖSPI Quartal Peak',
};

/** Marktwerte und Angebote aus der Tarifliste (catalog.feedin) */
export function makeMarket(feedin) {
  const idx = (feedin && feedin.indices) || {};
  const offers = (feedin && feedin.offers) || [];
  return {
    available: !!feedin && offers.length > 0,
    updated: feedin ? feedin.updated : null,
    indices: idx,
    offers,
    offer: (id) => offers.find((o) => o.id === id) || null,
    /** Marktwert zum Zeitpunkt t, oder null */
    index(id, t) {
      const x = idx[id];
      const v = x && x.values ? x.values[keyOf(id, t)] : null;
      return v == null ? null : v;
    },
    /** neuester Wert: {key, value} */
    latest(id) {
      const x = idx[id];
      const keys = x && x.values ? Object.keys(x.values).sort() : [];
      return keys.length ? { key: keys[keys.length - 1], value: x.values[keys[keys.length - 1]] } : null;
    },
  };
}

export function calcPrice(calc, base) {
  if (base == null || !isFinite(base)) return null;
  let p = base * (calc.mult ?? 1) - Math.max((Math.abs(base) * (calc.cutPct ?? 0)) / 100, calc.cutMin ?? 0);
  if (calc.floor != null) p = Math.max(p, calc.floor);
  if (calc.cap != null) p = Math.min(p, calc.cap);
  return p;
}

/** Jahr für Mengenstufen: beginnt mit Monat yearStart (1 = Kalenderjahr) */
const tierYear = (calc, t) => (t.getMonth() + 1 >= (calc.yearStart || 1) ? t.getFullYear() : t.getFullYear() - 1);
function tierAt(calc, cum) {
  if (!calc.tiers || !calc.tiers.length) return { calc, room: Infinity };
  let lower = 0;
  for (const tier of calc.tiers) {
    if (tier.upTo == null || cum < tier.upTo) return { calc: { ...calc, ...tier, tiers: null }, room: tier.upTo == null ? Infinity : tier.upTo - cum };
    lower = tier.upTo;
  }
  const last = calc.tiers[calc.tiers.length - 1];
  return { calc: { ...calc, ...last, tiers: null }, room: Infinity, lower };
}

/**
 * Preis je kWh (Cent, wie ausbezahlt) eines Angebots zum Zeitpunkt t, ohne Mengenstufen.
 * ctx: { market, spotAt(t, 15|60|'day'), fine, estimate(t) → Ersatz für fehlende Monats-Marktwerte }
 * → { ct, est } oder null
 */
export function priceAt(offer, calc, t, ctx) {
  switch (calc.kind) {
    case 'fixed': return calc.ct != null ? { ct: calc.ct, est: false } : null;
    case 'published': {
      const v = offer && offer.published ? offer.published[monthKeyOf(t)] : null;
      return v == null ? null : { ct: v, est: false };
    }
    case 'spot': {
      const s = ctx.spotAt ? ctx.spotAt(t, ctx.fine === false ? 'day' : calc.interval || 60) : null;
      const ct = calcPrice(calc, s);
      return ct == null ? null : { ct, est: ctx.fine === false };
    }
    case 'index': {
      let base = ctx.market ? ctx.market.index(calc.index, t) : null;
      let est = false;
      // Monatswerte im Nachhinein (OeMAG, Referenzmarktwert) gibt es für den letzten Monat oft noch nicht
      if (base == null && (calc.index === 'rmw' || calc.index === 'oemag') && ctx.estimate) { base = ctx.estimate(t); est = base != null; }
      const ct = calcPrice(calc, base);
      return ct == null ? null : { ct, est };
    }
    default: return null;
  }
}

/** Einspeisungsgewichteter Börsenpreis je Monat (Ersatz für noch nicht veröffentlichte Monatswerte) */
export function weightedSpot(points, spotAt) {
  const acc = new Map();
  if (!spotAt) return acc;
  for (const p of points) {
    if (!(p.v > 0)) continue;
    const s = spotAt(p.t, 60);
    if (s == null) continue;
    const k = monthKeyOf(p.t);
    const a = acc.get(k) || { v: 0, sv: 0 };
    a.v += p.v; a.sv += p.v * s;
    acc.set(k, a);
  }
  return new Map([...acc].map(([k, a]) => [k, a.v > 0 ? a.sv / a.v : null]));
}

/**
 * Erlös eines Angebots für Einspeisewerte [{t, v (kWh)}], zeitlich sortiert.
 * → { kwh, eur, pricedKwh, missingKwh, estKwh, months: Map(JJJJ-MM → {kwh, eur}) }
 */
export function offerRevenue(offer, points, ctx) {
  const r = { kwh: 0, eur: 0, pricedKwh: 0, missingKwh: 0, estKwh: 0, months: new Map() };
  const cum = new Map(); // Stufenjahr → kWh
  for (const p of points) {
    if (!(p.v > 0)) continue;
    r.kwh += p.v;
    let left = p.v;
    const year = tierYear(offer.calc, p.t);
    while (left > 1e-9) {
      const c = cum.get(year) || 0;
      const { calc, room } = tierAt(offer.calc, c);
      const take = Math.min(left, room > 0 ? room : left);
      cum.set(year, c + take);
      left -= take;
      const pr = priceAt(offer, calc, p.t, ctx);
      if (!pr) { r.missingKwh += take; continue; }
      const eur = (take * pr.ct) / 100;
      r.eur += eur;
      r.pricedKwh += take;
      if (pr.est) r.estKwh += take;
      const k = monthKeyOf(p.t);
      const m = r.months.get(k) || { kwh: 0, eur: 0 };
      m.kwh += take; m.eur += eur;
      r.months.set(k, m);
    }
  }
  return r;
}

/** Ganze Monate zwischen from (inkl.) und to (exkl.) */
export const monthsBetween = (from, to) => Math.max(0, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth());

/**
 * Alle Angebote mit deiner Einspeisung durchrechnen.
 * opts: { offers, points, market, spotAt, fine, operator, from, to }
 * → { rows: [{offer, kwh, eur, fee, net, avg, coverage, estShare, local}], open: [{offer, why}] }
 * rows absteigend nach Erlös; open: Angebote ohne genug Preise für den Zeitraum.
 */
export function compareOffers({ offers, points, market, spotAt, fine = true, operator = null, from, to }) {
  const ws = weightedSpot(points, spotAt);
  const ctx = { market, spotAt, fine, estimate: (t) => ws.get(monthKeyOf(t)) ?? null };
  const months = monthsBetween(from, to);
  const rows = [];
  const open = [];
  for (const offer of offers) {
    const local = inArea(offer.areas, operator);
    const x = offerRevenue(offer, points, ctx);
    const coverage = x.kwh > 0 ? x.pricedKwh / x.kwh : 0;
    if (x.kwh > 0 && coverage < 0.9) {
      const known = offer.published ? Object.keys(offer.published).sort() : [];
      open.push({ offer, local, why: offer.calc.kind === 'published' ? (known.length ? `Netzblick kennt die Monatspreise erst ab ${known[0].slice(5)}/${known[0].slice(0, 4)}.` : 'Netzblick kennt noch keine Monatspreise.') : 'Für diesen Zeitraum fehlen Preise.' });
      continue;
    }
    const fee = (offer.gp || 0) * months;
    rows.push({ offer, local, kwh: x.kwh, eur: x.eur, fee, net: x.eur - fee, avg: x.pricedKwh > 0 ? (x.eur / x.pricedKwh) * 100 : null, coverage, estShare: x.kwh > 0 ? x.estKwh / x.kwh : 0, months: x.months, spotApprox: offer.calc.kind === 'spot' && !fine });
  }
  rows.sort((a, b) => b.net - a.net);
  return { rows, open };
}

/** Aktueller Preis eines Angebots (neuester bekannter Monat) → {ct, key} oder null (Börsenpreis) */
export function currentPrice(offer, market) {
  const c = offer.calc;
  if (c.kind === 'fixed') return c.tiers ? { ct: c.tiers[0].ct, key: null, from: true } : { ct: c.ct, key: null };
  if (c.kind === 'published') {
    const keys = Object.keys(offer.published || {}).sort();
    return keys.length ? { ct: offer.published[keys[keys.length - 1]], key: keys[keys.length - 1] } : null;
  }
  if (c.kind === 'index') {
    const l = market.latest(c.index);
    if (!l) return null;
    const calc = c.tiers ? { ...c, ...c.tiers[0], tiers: null } : c;
    return { ct: calcPrice(calc, l.value), key: l.key };
  }
  return null;
}

const fmt = (x, d = 2) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('de-AT', { minimumFractionDigits: 0, maximumFractionDigits: d });

/** Preisformel in Worten, kurz */
export function offerFormula(offer) {
  const c = offer.calc;
  const cut = () => {
    const parts = [];
    if (c.mult != null && c.mult !== 1 && c.index !== 'oespi' && c.index !== 'oespiQPeak') parts.push(` × ${fmt(c.mult * 100, 0)} %`);
    if (c.cutPct && c.cutMin) parts.push(` − ${fmt(c.cutPct, 0)} %, mindestens − ${fmt(c.cutMin)} ct`);
    else if (c.cutPct) parts.push(` − ${fmt(c.cutPct, 0)} % des Betrags`);
    else if (c.cutMin) parts.push(` − ${fmt(c.cutMin)} ct`);
    if (c.floor === 0) parts.push(', nie unter 0');
    else if (c.floor != null) parts.push(`, mindestens ${fmt(c.floor)} ct`);
    if (c.cap != null) parts.push(`, höchstens ${fmt(c.cap)} ct`);
    return parts.join('');
  };
  switch (c.kind) {
    case 'fixed':
      return c.tiers ? `${c.tiers.map((t) => fmt(t.ct)).join(' / ')} ct je kWh, gestaffelt nach Menge im Jahr` : `${fmt(c.ct)} ct je kWh`;
    case 'published': return 'Monatspreis des Abnehmers, im Voraus festgelegt';
    case 'spot': return `Börsenpreis je ${c.interval === 15 ? 'Viertelstunde' : 'Stunde'}${cut()}`;
    case 'index':
      if (c.index === 'oespi') return `${(c.mult * 100).toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} × ÖSPI Monat Base ÷ 100, monatlich im Voraus`;
      if (c.index === 'oespiQPeak') return 'Quartalspreis nach dem ÖSPI Quartal Peak';
      if (c.index === 'oemag') return 'OeMAG-Marktpreis des Monats, im Nachhinein';
      return `${INDEX_LABEL[c.index] || c.index}${cut()}, im Nachhinein`;
    default: return '';
  }
}

/** Art des Preises in einem Wort (für die Liste) */
export const offerKindLabel = (offer) => ({ fixed: 'Fixpreis', published: 'Monatspreis', spot: 'Börse', index: offer.calc.index === 'oespiQPeak' ? 'Quartalspreis' : 'Monatspreis' })[offer.calc.kind] || '';
