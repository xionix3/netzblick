// Einspeisung (PV-Anlage): Einspeisetarif mit Zeiträumen und Erlös.
// settings.feedin.periods: [{ from: 'JJJJ-MM-TT', name, kind: 'fixed' | 'spot', ct, pct, minus }]
//  fixed  ct     Vergütung in Cent je kWh, so wie sie ausbezahlt wird
//  spot   pct    Anteil am Börsenpreis (EPEX Spot Österreich) in Prozent, minus: Abzug in Cent je kWh
//  offer  offer  Angebot aus der Tarifliste (Kennung) mit seiner Preisformel calc (Kopie, falls die Liste fehlt), gp
// Der jüngste Eintrag ist der aktuelle; ein Eintrag gilt bis zum Beginn des nächsten, vor dem ersten gilt der früheste.
import { periodsOf, timelineOf } from './costs.js';
import { priceAt, offerFormula } from './feedin-offers.js';

// Marktwerte und Angebote aus der Tarifliste (für Einträge der Art 'offer'); setzt main.js, sobald die Liste da ist
let market = null;
export function setFeedinMarket(m) { market = m; }
export const feedinMarket = () => market;
/** Angebot eines Eintrags: aus der Tarifliste, sonst die gespeicherte Formel */
const offerOf = (t) => (market && market.offer(t.offer)) || { id: t.offer, calc: t.calc || { kind: 'fixed' } };

const num = (x) => (x != null && x !== '' && isFinite(x) ? Number(x) : null);

/** Einspeisetarife, aufsteigend nach Beginn */
export function feedinPeriods(settings) {
  return periodsOf((settings.feedin && settings.feedin.periods) || [], null);
}

/** Vergütung je kWh in Cent für einen Tarif und Börsenpreis (Cent/kWh netto), oder null ohne Preis */
export function feedinPrice(t, spot) {
  if (!t) return null;
  if (t.kind === 'spot') {
    if (spot == null) return null;
    return (spot * (num(t.pct) ?? 100)) / 100 - (num(t.minus) ?? 0);
  }
  return num(t.ct);
}

/** Tarif je Zeitpunkt, oder null ohne Einspeisetarif */
export function feedinTimeline(settings) {
  return timelineOf(feedinPeriods(settings).map((p) => ({ start: p.start, value: p.tariff })));
}

export const feedinNeedsSpot = (settings) => feedinPeriods(settings).some((p) => p.tariff.kind === 'spot' || (p.tariff.kind === 'offer' && (offerOf(p.tariff).calc || {}).kind === 'spot'));
/** Braucht ein Eintrag die Tarifliste (Marktwerte, Monatspreise)? */
export const feedinNeedsMarket = (settings) => feedinPeriods(settings).some((p) => p.tariff.kind === 'offer');

/**
 * Erlös für Einspeisewerte [{t, v (kWh)}]. spotAt(t, interval|'day') liefert den Börsenpreis.
 * → { kwh, revenue (Euro), pricedKwh, missingKwh, spot, approx }
 */
export function feedinRevenue(points, settings, { spotAt = null, fine = true } = {}) {
  const at = feedinTimeline(settings);
  const r = { kwh: 0, revenue: 0, pricedKwh: 0, missingKwh: 0, spot: false, approx: false };
  const cum = new Map(); // Mengenstufen: Angebot|Jahr → kWh
  for (const p of points) {
    if (!(p.v > 0)) continue;
    r.kwh += p.v;
    const t = at ? at(p.t) : null;
    if (!t) { r.missingKwh += p.v; continue; }
    if (t.kind === 'offer') {
      const offer = offerOf(t);
      const calc = offer.calc || {};
      if (calc.kind === 'spot') { r.spot = true; if (!fine) r.approx = true; }
      let left = p.v;
      const year = p.t.getMonth() + 1 >= (calc.yearStart || 1) ? p.t.getFullYear() : p.t.getFullYear() - 1;
      const key = `${offer.id}|${year}`;
      while (left > 1e-9) {
        const c = cum.get(key) || 0;
        let use = calc;
        let room = Infinity;
        if (calc.tiers && calc.tiers.length) {
          const tier = calc.tiers.find((x) => x.upTo == null || c < x.upTo) || calc.tiers[calc.tiers.length - 1];
          use = { ...calc, ...tier, tiers: null };
          if (tier.upTo != null && c < tier.upTo) room = tier.upTo - c;
        }
        const take = Math.min(left, room);
        cum.set(key, c + take);
        left -= take;
        const pr = priceAt(offer, use, p.t, { market, spotAt, fine });
        if (!pr) { r.missingKwh += take; continue; }
        if (pr.est) r.approx = true;
        r.revenue += (take * pr.ct) / 100;
        r.pricedKwh += take;
      }
      continue;
    }
    let spot = null;
    if (t.kind === 'spot') {
      r.spot = true;
      spot = spotAt ? spotAt(p.t, fine ? 60 : 'day') : null;
      if (!fine) r.approx = true;
    }
    const price = feedinPrice(t, spot);
    if (price == null) { r.missingKwh += p.v; continue; }
    r.revenue += (p.v * price) / 100;
    r.pricedKwh += p.v;
  }
  return r;
}

/** Kurzbeschreibung eines Einspeisetarifs */
export function feedinText(t, { num: n = (x, d) => String(x) } = {}) {
  if (!t) return 'noch kein Preis';
  if (t.kind === 'offer') return offerFormula(offerOf(t));
  if (t.kind === 'spot') {
    const share = num(t.pct) ?? 100;
    const minus = num(t.minus);
    return `Börsenpreis${share !== 100 ? ` × ${n(share, 0)} %` : ''}${minus ? ` − ${n(minus, 2)} ct` : ''}`;
  }
  return num(t.ct) != null ? `${n(num(t.ct), 2)} ct je kWh` : 'noch kein Preis';
}
