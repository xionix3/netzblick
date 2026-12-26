// Kostenmodell Strom: Energie (Lieferant, brutto eingegeben) + Netz + Steuern und Abgaben + USt
import { GRID, SNAP_WINDOW, WINAP_WINDOW, POWER_TARIFF, POWER_YEAR, LEVIES, VAT } from './netzdaten.js';
import { dynamicPrice } from './spot.js';
import { normalizeZones, zoneCtAt, zoneIndexAt, zoneMeanCt } from './zones.js';

// Preiszonen-Tarife, deren Preise jeden Monat der Tarifliste folgen: (Kennung) → (Zeitpunkt) → {zones, map, mapWe, gp} | null.
// Setzt main.js, sobald die Tarifliste geladen ist; ohne Liste gelten die gespeicherten Werte.
let zoneSource = null;
export function setZoneSource(fn) { zoneSource = fn; }
/** Werte eines Preiszonen-Tarifs zu einem Zeitpunkt: aus der Tarifliste, sonst die gespeicherten (oder null) */
export const zonesAt = (sp, t) => (sp.at && sp.at(t)) || (sp.zones && sp.zones.length ? sp : null);

const DAY = 86400000;

/** Werte eines Jahres; außerhalb der Tabelle das nächstliegende Jahr (approx = true) */
export function forYear(table, year) {
  const years = Object.keys(table).map(Number).sort((a, b) => a - b);
  const y = Math.min(Math.max(year, years[0]), years[years.length - 1]);
  return { year: y, data: table[y], approx: y !== year };
}

/**
 * Netzpreise zu einem Zeitpunkt. Stellt der Netzbereich schon unter dem Jahr 2027 um (Kärnten, Klagenfurt, Salzburg),
 * gelten ab dem Tag der Umstellung die Preise des neuen Systems, die in der Tabelle unter POWER_YEAR stehen.
 * draft: Preise für dieses Jahr sind noch nicht verordnet.
 */
export function gridAt(t) {
  const y = t.getFullYear();
  if (y < POWER_YEAR && t >= POWER_TARIFF.since) return { year: y, data: GRID[POWER_YEAR], approx: false, draft: false };
  // Kleinwalsertal stellt erst Mitte 2028 um: bis dahin gilt die Pauschale weiter, gerechnet mit den Preisen von 2027
  if (y >= POWER_YEAR && t < POWER_TARIFF.since) return { year: y, data: GRID[POWER_YEAR - 1], approx: false, draft: true };
  const g = forYear(GRID, y);
  return { ...g, draft: !!g.data.draft };
}

/** Liegt der Zeitpunkt im Sommer-Niedertarif (1.4.–30.9., 10–16 Uhr)? */
export function inSnapWindow(t) {
  const m = t.getMonth();
  const h = t.getHours();
  return m >= SNAP_WINDOW.fromMonth && m <= SNAP_WINDOW.toMonth && h >= SNAP_WINDOW.fromHour && h < SNAP_WINDOW.toHour;
}

/** Liegt der Zeitpunkt im Winter-Niedertarif (1.10.–31.3., 23–5 Uhr, ab 1.10.2027)? */
export function inWinapWindow(t) {
  if (t < WINAP_WINDOW.since) return false;
  const m = t.getMonth();
  const h = t.getHours();
  return (m >= WINAP_WINDOW.fromMonth || m <= WINAP_WINDOW.toMonth) && (h >= WINAP_WINDOW.fromHour || h < WINAP_WINDOW.toHour);
}

/* ------------------------------------------------------------------ Leistungspreis */
export const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Verrechnungsleistung: kW auf zwei Kommastellen gerundet */
export const billingKw = (kw) => Math.round(kw * 100) / 100;

/** Leistungspreis eines Monats in Euro netto: Anteil bis zur Grenze zum niedrigen, darüber zum höheren Satz */
export function powerCharge(kw, lpKw, limit = POWER_TARIFF.limitKw) {
  if (!lpKw || kw == null || !(kw > 0)) return 0;
  const p = billingKw(kw);
  return Math.min(p, limit) * lpKw.low + Math.max(p - limit, 0) * lpKw.high;
}

/**
 * Leistungspreis im Jahr (netto), hochgerechnet aus den Spitzen abgeschlossener Kalendermonate (kW): Mittel je Monat × 12.
 * above: was der Anteil über der Grenze davon ausmacht. Ohne Spitzen null.
 */
export function powerChargeYear(peaksKw, lpKw, limit = POWER_TARIFF.limitKw) {
  const ps = (peaksKw || []).filter((k) => k != null);
  if (!ps.length || !lpKw) return null;
  const perYear = (f) => (ps.reduce((a, k) => a + f(k), 0) * 12) / ps.length;
  const total = perYear((k) => powerCharge(k, lpKw, limit));
  return { total, above: total - perYear((k) => powerCharge(Math.min(billingKw(k), limit), lpKw, limit)) };
}

/**
 * Flexible Entnahme, grobe Schätzung aus Monatsspitzen (kW): Der Anteil über dem festen Anteil kostet nur
 * flex.priceShare des Leistungspreises bis 10 kW. Möglich erst, wenn die höchste Spitze den festen Anteil plus
 * den kleinsten flexiblen Anteil erreicht (4 + 4 = 8 kW).
 * → { eligible, maxKw, flexKw, regular, withFlex, saving } (Summen über die übergebenen Monate, netto)
 */
export function flexEstimate(peaksKw, lpKw, flex, limit = POWER_TARIFF.limitKw) {
  const ps = (peaksKw || []).filter((k) => k != null && k > 0).map(billingKw);
  const maxKw = ps.length ? Math.max(...ps) : 0;
  const eligible = !!lpKw && maxKw >= flex.minFixedKw + flex.minFlexKw;
  let regular = 0, withFlex = 0;
  for (const k of ps) {
    const full = powerCharge(k, lpKw, limit);
    regular += full;
    withFlex += k > flex.minFixedKw ? powerCharge(flex.minFixedKw, lpKw, limit) + (k - flex.minFixedKw) * lpKw.low * flex.priceShare : full;
  }
  return { eligible, maxKw, flexKw: Math.max(maxKw - flex.minFixedKw, 0), regular, withFlex: eligible ? withFlex : regular, saving: eligible ? regular - withFlex : 0 };
}

/** Höchste Viertelstunde je Monat aus Viertelstundenwerten (kWh) → Map 'JJJJ-MM' → {kw, t} */
export function peaksByMonth(points) {
  const out = new Map();
  for (const p of points) {
    if (p.v == null) continue;
    const kw = p.v * 4;
    const k = monthKey(p.t);
    const e = out.get(k);
    if (!e || kw > e.kw) out.set(k, { kw, t: p.t });
  }
  return out;
}

/** Monate, die [from, to) berühren: [{key, start, end, days, share}] */
export function monthsIn(from, to) {
  const out = [];
  let m = new Date(from.getFullYear(), from.getMonth(), 1);
  while (m < to) {
    const next = new Date(m.getFullYear(), m.getMonth() + 1, 1);
    const a = from > m ? from : m;
    const b = to < next ? to : next;
    const days = Math.round((b - a) / DAY);
    const all = Math.round((next - m) / DAY);
    if (days > 0) out.push({ key: monthKey(m), start: m, end: next, days, share: days / all });
    m = next;
  }
  return out;
}

/** Tarifklasse aus dem Kundenportal: U = unterbrechbar, sonst Haushalt ohne Leistungsmessung */
export const tariffClassOf = (pod) => (pod && String(pod.tariffClass || '').toUpperCase() === 'U' ? 'u' : 'nm');

/** Tage je Kalenderjahr im Zeitraum [from, to) */
export function daysByYear(from, to) {
  const out = new Map();
  let t = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = to.getTime();
  while (t.getTime() < end) {
    const y = t.getFullYear();
    const next = new Date(y + 1, 0, 1);
    const stop = Math.min(next.getTime(), end);
    out.set(y, (out.get(y) || 0) + Math.round((stop - t.getTime()) / DAY));
    t = next;
  }
  return out;
}
const daysInYear = (y) => (new Date(y + 1, 0, 1) - new Date(y, 0, 1)) / DAY;

/**
 * Kosten eines Zählpunkts.
 * @param points  Messwerte [{t, v}] in kWh
 * @param o.fine        Viertelstundenwerte (nur dann ist der Sommer-Niedertarif genau)
 * @param o.from, o.to  Zeitraum für Fixkosten; ohne from/to keine Fixkosten (z. B. bei Filtern)
 * @param o.tariffClass 'nm' | 'u'
 * @param o.household   Haushalt (Lastprofil H0): ermäßigte Elektrizitätsabgabe 2026
 * @param o.supplier    Fixpreis {kind: 'fixed', ap: Cent/kWh brutto, gp: Euro/Monat brutto}
 *                      dynamisch {kind: 'dynamic', ct: Aufschlag Cent/kWh brutto, pct: Aufschlag %, gp, interval: 15|60}
 *                      Preiszonen {kind: 'zones', zones: [{name, ct}], map, mapWe, gp, at} (siehe zones.js) oder null
 * @param o.zoneFlat    Preiszonen mit dem Mittel über den Tag rechnen (Hochrechnungen ohne Uhrzeit)
 * @param o.spotAt      (t, interval|'day') → Börsenpreis Cent/kWh netto oder null (für dynamische Tarife)
 * @param o.spotFlat    fester Börsenpreis Cent/kWh netto statt spotAt (Hochrechnungen)
 * @param o.meterType   'three' (Drehstrom) | 'single' (Wechselstrom)
 * @param o.peaks       Map 'JJJJ-MM' → kW (höchste Viertelstunde), für den Leistungspreis ohne Viertelstundenwerte
 * @param o.finePeaks   false: Spitzen nicht aus den Punkten ableiten (z. B. eine Jahresmenge als ein Punkt)
 */
export function meterCost(points, o = {}) {
  const cls = o.tariffClass === 'u' ? 'u' : 'nm';
  const household = o.household !== false;
  const sup = o.supplier && (o.supplier.kind === 'dynamic' || o.supplier.kind === 'zones' || isFinite(o.supplier.ap)) ? o.supplier : null;
  // Tarif-Historie: je Zeitpunkt der damals gültige Tarif (Wechsel unter dem Jahr)
  const supAt = typeof o.supplierAt === 'function' ? o.supplierAt : null;
  const r = emptyCost(!!(sup || supAt));
  if (!supAt && sup && sup.kind === 'dynamic') r.supplier.dynamic = true;
  const finePeaks = new Map();
  for (const p of points) {
    if (p.v == null) continue;
    const y = p.t.getFullYear();
    const g = gridAt(p.t);
    const tariff = g.data[cls];
    if (o.fine && o.finePeaks !== false && tariff.lpKw) {
      const k = monthKey(p.t);
      const kw = p.v * 4;
      if (!finePeaks.has(k) || kw > finePeaks.get(k)) finePeaks.set(k, kw);
    }
    if (!(p.v > 0)) continue;
    const l = forYear(LEVIES, y);
    r.approx = r.approx || g.approx || l.approx;
    r.draft = r.draft || g.draft;
    r.years.add(g.year);
    let ap = tariff.ap;
    if (tariff.snap != null) {
      if (o.fine && inSnapWindow(p.t)) {
        ap = tariff.snap;
        r.snapKwh += p.v;
        r.snapSaving += (p.v * (tariff.ap - tariff.snap)) / 100;
      } else if (!o.fine && p.t.getMonth() >= SNAP_WINDOW.fromMonth && p.t.getMonth() <= SNAP_WINDOW.toMonth) {
        r.snapUnknown = true;
      }
    }
    if (tariff.winap != null && ap === tariff.ap && p.t >= WINAP_WINDOW.since) {
      if (o.fine && inWinapWindow(p.t)) {
        ap = tariff.winap;
        r.winapKwh += p.v;
        r.winapSaving += (p.v * (tariff.ap - tariff.winap)) / 100;
      } else if (!o.fine && (p.t.getMonth() >= WINAP_WINDOW.fromMonth || p.t.getMonth() <= WINAP_WINDOW.toMonth)) {
        r.winapUnknown = true;
      }
    }
    r.kwh += p.v;
    r.grid.usage += (p.v * ap) / 100;
    r.grid.loss += (p.v * tariff.loss) / 100;
    r.levies.eAbgabe += (p.v * (household ? l.data.eAbgabe.household : l.data.eAbgabe.other)) / 100;
    const b = l.data.beitrag[cls];
    r.levies.beitrag += (p.v * (b.ap + b.loss)) / 100;
    const sp = supAt ? supAt(p.t) : sup;
    if (sp && sp.kind === 'dynamic') {
      r.supplier.dynamic = true;
      const spot = o.spotFlat != null ? o.spotFlat : o.spotAt ? o.spotAt(p.t, o.fine ? sp.interval || 15 : 'day') : null;
      if (spot == null) r.supplier.missingKwh += p.v;
      else {
        r.supplier.energy += (p.v * dynamicPrice(spot, sp, VAT)) / 100;
        r.supplier.spotKwh += p.v;
        r.supplier.spotSum += p.v * spot;
        if (!o.fine && o.spotFlat == null) r.supplier.spotApprox = true;
        if (o.spotFlat != null) r.supplier.spotFlat = true;
      }
    } else if (sp && sp.kind === 'zones') {
      const z = zonesAt(sp, p.t);
      if (!z) r.supplier.missingKwh += p.v;
      else {
        const exact = !!o.fine && !o.zoneFlat;
        r.supplier.energy += (p.v * (exact ? zoneCtAt(z, p.t) : zoneMeanCt(z))) / 100;
        if (exact) {
          const i = zoneIndexAt(z, p.t);
          r.supplier.zoneKwh[i] = (r.supplier.zoneKwh[i] || 0) + p.v;
          r.supplier.zoneNames = z.zones.map((x) => x.name);
        } else r.supplier.zonesApprox = true;
      }
    } else if (sp) r.supplier.energy += (p.v * sp.ap) / 100;
  }
  if (o.from && o.to && o.to > o.from) {
    for (const [y, days] of daysByYear(o.from, o.to)) {
      const share = days / daysInYear(y);
      const l = forYear(LEVIES, y);
      // Netz-Pauschale und Messentgelt: bei einer Umstellung unter dem Jahr nur für die Tage davor
      const a = Math.max(new Date(o.from.getFullYear(), o.from.getMonth(), o.from.getDate()).getTime(), new Date(y, 0, 1).getTime());
      const b = Math.min(o.to.getTime(), new Date(y + 1, 0, 1).getTime());
      const sw = POWER_TARIFF.since.getTime();
      const parts = sw > a && sw < b ? [[a, sw], [sw, b]] : [[a, b]];
      let base = 0, metering = 0;
      for (const [pa, pb] of parts) {
        const g = gridAt(new Date(pa));
        const ps = parts.length === 1 ? share : Math.round((pb - pa) / DAY) / daysInYear(y);
        r.approx = r.approx || g.approx || l.approx;
        r.draft = r.draft || g.draft;
        base += g.data[cls].lp * ps;
        metering += (g.data.metering[o.meterType === 'single' ? 'single' : 'three'] * 12) * ps;
      }
      const pauschale = l.data.pauschale * share;
      const beitragYear = l.data.beitrag[cls].year * share;
      r.grid.base += base;
      r.grid.metering += metering;
      r.levies.pauschale += pauschale;
      r.levies.beitrag += beitragYear;
      r.fixedNet += base + metering + pauschale + beitragYear;
      if (r.supplier && !supAt && sup.kind !== 'zones') r.supplier.base += ((sup.gp || 0) * 12) * share;
    }
    // Grundpreis Tag für Tag mit dem jeweils gültigen Tarif
    if (r.supplier && (supAt || sup.kind === 'zones')) {
      for (let d = new Date(o.from.getFullYear(), o.from.getMonth(), o.from.getDate()); d < o.to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
        const x = supAt ? supAt(d) : sup;
        if (x) r.supplier.base += ((gpAt(x, d) || 0) * 12) / daysInYear(d.getFullYear());
      }
    }
    // Leistungspreis: je Monat die höchste Viertelstunde, anteilig nach Tagen im Zeitraum
    for (const m of monthsIn(o.from, o.to)) {
      const g = gridAt(m.start);
      const lpKw = g.data[cls].lpKw;
      if (!lpKw || m.start < POWER_TARIFF.since) continue;
      const kw = finePeaks.has(m.key) ? finePeaks.get(m.key) : o.peaks && o.peaks.get(m.key) != null ? o.peaks.get(m.key) : null;
      if (kw == null) { r.peakUnknown = true; continue; }
      const charge = powerCharge(kw, lpKw) * m.share;
      r.grid.power += charge;
      r.fixedNet += charge;
      r.powerMonths.push({ key: m.key, kw: billingKw(kw), charge, share: m.share });
      if (r.peakKw == null || kw > r.peakKw) r.peakKw = billingKw(kw);
    }
  }
  return finish(r);
}

/** Grundgebühr eines Tarifs an einem Tag (Preiszonen aus der Tarifliste: die damals gültige; ein eigener Wert geht vor) */
function gpAt(x, d) {
  if (x.kind !== 'zones' || x.ownGp || !x.at) return x.gp;
  const z = x.at(d);
  return z && z.gp != null ? z.gp : x.gp;
}

function emptyCost(withSupplier) {
  return {
    kwh: 0, snapKwh: 0, snapSaving: 0, winapKwh: 0, winapSaving: 0,
    grid: { usage: 0, loss: 0, base: 0, metering: 0, power: 0 },
    levies: { eAbgabe: 0, pauschale: 0, beitrag: 0 },
    supplier: withSupplier ? { energy: 0, base: 0, dynamic: false, spotKwh: 0, spotSum: 0, missingKwh: 0, spotApprox: false, spotFlat: false, zoneKwh: [], zoneNames: null, zonesApprox: false } : null,
    approx: false, draft: false, snapUnknown: false, winapUnknown: false, peakUnknown: false,
    peakKw: null, powerMonths: [], years: new Set(), fixedNet: 0,
  };
}

function finish(r) {
  r.grid.total = r.grid.usage + r.grid.loss + r.grid.base + r.grid.metering + r.grid.power;
  r.levies.total = r.levies.eAbgabe + r.levies.pauschale + r.levies.beitrag;
  r.vat = (r.grid.total + r.levies.total) * VAT;
  r.gridGross = r.grid.total * (1 + VAT);
  r.leviesGross = r.levies.total * (1 + VAT);
  r.snapSaving *= 1 + VAT;
  r.winapSaving *= 1 + VAT;
  if (r.supplier) r.supplier.total = r.supplier.energy + r.supplier.base;
  r.withoutSupplier = r.gridGross + r.leviesGross;
  // Fixanteil (zeitabhängig) und mengenabhängiger Anteil, für Hochrechnungen
  r.fixedGross = r.fixedNet * (1 + VAT) + (r.supplier ? r.supplier.base : 0);
  r.total = r.supplier ? r.supplier.total + r.withoutSupplier : null;
  return r;
}

/** Kosten mehrerer Zählpunkte addieren */
export function sumCosts(list) {
  const r = emptyCost(list.length > 0 && list.every((x) => x.supplier));
  for (const x of list) {
    r.fixedNet += x.fixedNet;
    r.kwh += x.kwh; r.snapKwh += x.snapKwh; r.snapSaving += x.snapSaving / (1 + VAT);
    r.winapKwh += x.winapKwh; r.winapSaving += x.winapSaving / (1 + VAT);
    for (const k of Object.keys(r.grid)) r.grid[k] += x.grid[k];
    for (const k of Object.keys(r.levies)) r.levies[k] += x.levies[k];
    if (r.supplier) {
      const a = r.supplier, b = x.supplier;
      a.energy += b.energy; a.base += b.base;
      a.dynamic = a.dynamic || !!b.dynamic;
      a.spotKwh += b.spotKwh || 0; a.spotSum += b.spotSum || 0; a.missingKwh += b.missingKwh || 0;
      a.spotApprox = a.spotApprox || !!b.spotApprox; a.spotFlat = a.spotFlat || !!b.spotFlat;
      (b.zoneKwh || []).forEach((v, i) => { if (v) a.zoneKwh[i] = (a.zoneKwh[i] || 0) + v; });
      a.zoneNames = a.zoneNames || b.zoneNames || null;
      a.zonesApprox = a.zonesApprox || !!b.zonesApprox;
    }
    r.approx = r.approx || x.approx;
    r.snapUnknown = r.snapUnknown || x.snapUnknown;
    r.winapUnknown = r.winapUnknown || x.winapUnknown;
    r.peakUnknown = r.peakUnknown || x.peakUnknown;
    r.draft = r.draft || x.draft;
    if (x.peakKw != null && (r.peakKw == null || x.peakKw > r.peakKw)) r.peakKw = x.peakKw;
    r.powerMonths.push(...x.powerMonths);
    x.years.forEach((y) => r.years.add(y));
  }
  return finish(r);
}

/**
 * Jahreskosten für eine Verbrauchsmenge (Hochrechnung): Arbeitspreis ohne Niedertarife.
 * peakKw: höchste Viertelstunde je Monat (eine Zahl für alle Monate oder Map 'MM' → kW), für den Leistungspreis
 */
export function yearCost(kwh, { year = new Date().getFullYear(), peakKw = null, ...o } = {}) {
  const mid = new Date(year, 6, 1, 0, 0); // Juli 00:00 liegt außerhalb der Niedertarif-Fenster
  let peaks = null;
  if (peakKw != null) {
    peaks = new Map();
    for (let m = 0; m < 12; m++) {
      const v = typeof peakKw === 'number' ? peakKw : peakKw.get(String(m + 1).padStart(2, '0'));
      if (v != null) peaks.set(monthKey(new Date(year, m, 1)), v);
    }
  }
  return meterCost([{ t: mid, v: kwh }], { ...o, fine: true, finePeaks: false, zoneFlat: true, peaks, from: new Date(year, 0, 1), to: new Date(year + 1, 0, 1) });
}

/**
 * Netzkosten eines Jahres (brutto) im bisherigen System mit Pauschale, ohne Niedertarife. Für den Vergleich mit dem
 * Leistungspreis, auch in Netzbereichen, die unter dem Jahr umstellen (dort rechnet yearCost mit beiden Systemen).
 */
export function flatGridYear(kwh, year, { tariffClass = 'nm', meterType = 'three' } = {}) {
  const g = GRID[year];
  const t = g[tariffClass === 'u' ? 'u' : 'nm'];
  return ((kwh * (t.ap + t.loss)) / 100 + t.lp + 12 * g.metering[meterType === 'single' ? 'single' : 'three']) * (1 + VAT);
}

const num = (x) => (x != null && x !== '' && isFinite(x) ? Number(x) : null);

/** Ein Tarif (aktuell oder früher) als Rechenwerte; eigener Fixpreis je Zählpunkt (z. B. Wärmepumpe) geht vor */
function supplierOf(t, own = {}) {
  if (num(own.ap) != null) return { kind: 'fixed', ap: num(own.ap), gp: num(own.gp) ?? num(t.gp) ?? 0 };
  if (t.kind === 'dynamic') {
    return { kind: 'dynamic', provider: t.provider || 'other', ct: num(t.ct) ?? 0, pct: num(t.pct) ?? 0, gp: num(t.dgp) ?? num(t.gp) ?? 0, interval: t.interval === 60 ? 60 : 15 };
  }
  if (t.kind === 'zones') {
    const z = normalizeZones(t);
    const at = t.catalog && t.follow !== false && zoneSource ? zoneSource(t.catalog) : null;
    if (!z && !at) return null;
    const ownGp = num(own.gp) != null;
    return { kind: 'zones', ...(z || { zones: [], map: '' }), gp: num(own.gp) ?? num(t.zgp) ?? 0, ownGp, at };
  }
  const ap = num(t.ap);
  return ap != null ? { kind: 'fixed', ap, gp: num(own.gp) ?? num(t.gp) ?? 0 } : null;
}

/** Folgt irgendein Tarif (jetzt oder früher) den Monatspreisen der Tarifliste? Dann braucht die Rechnung die Liste. */
export const needsZoneCatalog = (settings) => {
  const s = settings.supplier || {};
  return [s.all || {}, ...(s.history || [])].some((t) => t.kind === 'zones' && t.catalog && t.follow !== false);
};

/** Aktueller Lieferantenpreis eines Zählpunkts: eigene Werte, sonst die für alle */
export function supplierFor(settings, id, at = new Date()) {
  const s = settings.supplier || {};
  const all = s.all || {};
  const end = firstYearEnd(all);
  const t = end && at < end && dayOf(all.from) <= at ? { ...all, ap: num(all.ap1) } : all;
  return supplierOf(t, (s.meters && s.meters[id]) || {});
}

const dayOf = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T00:00:00`) : null);

/**
 * Alle Tarife mit Beginn, aufsteigend: frühere (settings.supplier.history) und der aktuelle (settings.supplier.all).
 * Ein Tarif gilt ab seinem Datum bis zum Beginn des nächsten. Ohne Datum beim aktuellen Tarif beginnt er
 * am 1. Jänner nach dem letzten früheren Tarif. Vor dem ersten Datum gilt der früheste bekannte Tarif.
 * [{ start: Date|null, tariff, name, current }]
 */
export function supplierPeriods(settings) {
  const s = settings.supplier || {};
  return periodsOf(s.history, s.all || {}, (settings.contract && settings.contract.supplier) || '');
}

/** Zeiträume aus früheren Einträgen (mit from) und dem aktuellen (from optional), aufsteigend */
export function periodsOf(history, current, currentName = '') {
  const past = (history || []).map((t) => ({ start: dayOf(t.from), tariff: t, name: t.name || '', current: false })).filter((p) => p.start);
  past.sort((a, b) => a.start - b.start);
  if (!current) return past.map((p, i) => ({ ...p, current: i === past.length - 1 }));
  let start = dayOf(current.from);
  if (!start && past.length) start = new Date(past[past.length - 1].start.getFullYear() + 1, 0, 1);
  return [...past.filter((p) => !start || p.start < start), { start, tariff: current, name: currentName, current: true }];
}

/** Aus Zeiträumen eine Funktion Zeitpunkt → Wert; vor dem ersten Beginn gilt der früheste Eintrag */
export function timelineOf(periods) {
  if (!periods.length) return null;
  if (periods.length === 1) { const only = periods[0].value; return () => only; }
  return (t) => {
    let r = periods[0].value;
    for (const p of periods) if (!p.start || t >= p.start) r = p.value;
    return r;
  };
}

/** Ende des ersten Jahres eines Tarifs mit Neukundenpreis (ap1), sonst null */
export function firstYearEnd(t) {
  const start = t && t.kind !== 'dynamic' && t.kind !== 'zones' && num(t.ap1) != null ? dayOf(t.from) : null;
  if (!start) return null;
  const end = new Date(start);
  end.setMonth(end.getMonth() + (num(t.ap1Months) || 12));
  return end;
}

/**
 * Zeiträume zum Rechnen: wie supplierPeriods, aber ein Tarif mit Neukundenpreis (ap1) gilt im ersten Jahr mit ap1
 * und danach mit dem regulären Preis (bis zum nächsten Tarif).
 */
export function pricePeriods(settings) {
  const periods = supplierPeriods(settings);
  const out = [];
  periods.forEach((p, i) => {
    const end = firstYearEnd(p.tariff);
    if (!end || !p.start) { out.push(p); return; }
    out.push({ ...p, tariff: { ...p.tariff, ap: num(p.tariff.ap1) }, firstYear: true });
    const next = periods[i + 1] ? periods[i + 1].start : null;
    if (!next || end < next) out.push({ ...p, start: end });
  });
  return out;
}

/** Tarif je Zeitpunkt für einen Zählpunkt: (t) => Rechenwerte, oder null ohne jeden Preis */
export function supplierTimeline(settings, id, { skipGp = null } = {}) {
  const s = settings.supplier || {};
  const own = (s.meters && s.meters[id]) || {};
  const periods = pricePeriods(settings)
    .map((p) => { const x = supplierOf(p.tariff, own); return { start: p.start, sup: x && skipGp && skipGp(p.tariff) && own.gp == null ? { ...x, gp: 0 } : x }; })
    .filter((p) => p.sup);
  return timelineOf(periods.map((p) => ({ start: p.start, value: p.sup })));
}

/** Hat irgendein Zählpunkt (jetzt oder früher) einen dynamischen Tarif? */
export const anyDynamic = (settings, ids) => ids.some((id) => {
  const own = ((settings.supplier || {}).meters || {})[id] || {};
  return pricePeriods(settings).some((p) => { const x = supplierOf(p.tariff, own); return x && x.kind === 'dynamic'; });
});

/** Kosten auf einen längeren Zeitraum hochrechnen: Menge skaliert, Fixkosten nach Tagen */
export function projectCost(c, { kwh, days, coveredDays }) {
  const base = c.total != null ? c.total : c.withoutSupplier;
  if (base == null || !c.kwh || !coveredDays) return null;
  const variable = base - c.fixedGross;
  return variable * (kwh / c.kwh) + c.fixedGross * (days / coveredDays);
}
