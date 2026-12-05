// Auswertungen aus Viertelstundenwerten: Grundlast, Leistungsspitzen, PV-Anlage und Speicher.
// Reine Funktionen ohne Oberfläche, damit sie sich testen lassen. Punkte: {t: Date (Beginn), v: kWh je Viertelstunde}
import { monthKey } from './costs.js';

const Q = 15 * 60 * 1000;
const dayKey = (t) => `${t.getFullYear()}-${t.getMonth()}-${t.getDate()}`;
const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Nachtstunden, in denen keine PV-Anlage liefert und im Haus am wenigsten läuft */
export const NIGHT = { from: 0, to: 5 };

/**
 * Stundenfenster {from, to}: volle Stunden von `from` bis vor `to`, auch über Mitternacht (22 bis 5).
 * Ungültig oder der ganze Tag → null.
 */
export function validWindow(w) {
  if (!w || typeof w !== 'object') return null;
  const from = Number(w.from), to = Number(w.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 23 || to < 1 || to > 24) return null;
  if (from === to || (from === 0 && to === 24)) return null;
  return { from, to };
}
const inWindow = (t, w) => {
  const hr = t.getHours();
  return w.from < w.to ? hr >= w.from && hr < w.to : hr >= w.from || hr < w.to;
};
/** Stunden im Fenster (22 bis 5 → 7) */
export const windowHours = (w) => (w.from < w.to ? w.to - w.from : 24 - w.from + w.to);

/**
 * Niedrigste Stunde je Tag in kW: kleinstes Mittel aus vier aufeinanderfolgenden Viertelstunden.
 * Mit `window` zählen nur Stunden, die ganz im Fenster liegen.
 * Tage mit weniger als 80 Werten (Lücken, Zeitumstellung zählt mit 92/100) bleiben weg. → [{day: Date, kw, t}]
 */
export function dailyMinimum(points, { window = null } = {}) {
  const days = new Map();
  for (const p of points) {
    if (p.v == null) continue;
    const k = dayKey(p.t);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(p);
  }
  const out = [];
  for (const list of days.values()) {
    if (list.length < 80) continue;
    let best = null;
    for (let i = 0; i + 4 <= list.length; i++) {
      if (list[i + 3].t - list[i].t !== 3 * Q) continue; // nur zusammenhängende Stunden
      if (window && !(inWindow(list[i].t, window) && inWindow(list[i + 3].t, window))) continue;
      const kw = list[i].v + list[i + 1].v + list[i + 2].v + list[i + 3].v; // kWh je Stunde = mittlere kW
      if (!best || kw < best.kw) best = { kw, t: list[i].t };
    }
    if (best) out.push({ day: new Date(list[0].t.getFullYear(), list[0].t.getMonth(), list[0].t.getDate()), ...best });
  }
  return out.sort((a, b) => a.day - b.day);
}

/**
 * An wie vielen Tagen fällt der Netzbezug tagsüber auf fast null, während nachts deutlich mehr läuft?
 * Das Muster einer PV-Anlage oder eines Balkonkraftwerks: mittags deckt sie den Verbrauch, und die niedrigste
 * Stunde des Tages sagt dann nichts über die Grundlast.
 */
export function solarDays(points) {
  const noon = new Map(dailyMinimum(points, { window: { from: 9, to: 16 } }).map((m) => [+m.day, m.kw]));
  let n = 0;
  for (const m of dailyMinimum(points, { window: NIGHT })) {
    const d = noon.get(+m.day);
    if (d != null && d < 0.03 && m.kw >= 0.03 && d < m.kw * 0.25) n++;
  }
  return n;
}

/**
 * In welchen Stunden wird die Grundlast gemessen?
 * setting: nichts oder 'auto' (selbst erkennen), 'all' (ganzer Tag) oder {from, to}. hasPv: es gibt einen Einspeisezähler.
 * → {window: {from, to} | null, why: 'custom' | 'all' | 'pv' | 'pattern' | 'auto'}
 */
export function baseWindow(points, setting, { hasPv = false } = {}) {
  const own = validWindow(setting);
  if (own) return { window: own, why: 'custom' };
  if (setting === 'all') return { window: null, why: 'all' };
  if (hasPv) return { window: NIGHT, why: 'pv' };
  if (solarDays(points) >= 10) return { window: NIGHT, why: 'pattern' };
  return { window: null, why: 'auto' };
}

/**
 * Grundlast: was das Haus ständig braucht (Kühlschrank, Router, Standby, Pumpen).
 * Median der niedrigsten Stunde je Tag (mit `window` nur in diesen Stunden), für die letzten `recentDays` Tage und je Monat.
 * gridYearKwh: was davon im Jahr aus dem Netz kommt. Ohne PV fast alles, mit PV deutlich weniger.
 * → {kw, days, perMonth: [{key, start, kw, days}], shareOfTotal, totalKwh, yearKwh, gridYearKwh, gridShare, window}
 */
export function baseLoad(points, { recentDays = 28, window = null } = {}) {
  const mins = dailyMinimum(points, { window });
  if (!mins.length) return null;
  const last = mins[mins.length - 1].day;
  const cut = new Date(last.getFullYear(), last.getMonth(), last.getDate() - recentDays + 1);
  const recent = mins.filter((m) => m.day >= cut);
  const byMonth = new Map();
  for (const m of mins) {
    const k = monthKey(m.day);
    if (!byMonth.has(k)) byMonth.set(k, { key: k, start: new Date(m.day.getFullYear(), m.day.getMonth(), 1), vals: [] });
    byMonth.get(k).vals.push(m.kw);
  }
  const perMonth = [...byMonth.values()].map((x) => ({ key: x.key, start: x.start, kw: median(x.vals), days: x.vals.length }));
  const kw = median(recent.map((m) => m.kw));
  let totalKwh = 0, n = 0, gridKwh = 0;
  for (const p of points) if (p.v != null) { totalKwh += p.v; n++; gridKwh += Math.min(p.v, kw / 4); }
  const coveredHours = n / 4;
  const baseKwh = kw * coveredHours;
  return {
    kw,
    days: recent.length,
    perMonth,
    totalKwh,
    yearKwh: kw * 8760,
    gridYearKwh: coveredHours > 0 ? (gridKwh / coveredHours) * 8760 : null,
    shareOfTotal: totalKwh > 0 ? Math.min(1, baseKwh / totalKwh) : null,
    gridShare: totalKwh > 0 ? gridKwh / totalKwh : null,
    window,
  };
}

/** Wochentag mit Montag = 0 */
export const weekdayMon0 = (t) => (t.getDay() + 6) % 7;

/**
 * Leistungsspitzen: Viertelstunden über der Grenze, wann sie auftreten, höchste Werte je Monat.
 * → {over, overDays, grid[7][24] (Anzahl über der Grenze), months: [{key, kw, t}], top: [{t, kw}],
 *    band: {from, to, share} (zwei Stunden mit den meisten Überschreitungen), weekendShare}
 */
export function peakStats(points, limitKw = 10, { topN = 5 } = {}) {
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const months = new Map();
  const overDays = new Set();
  const all = [];
  let over = 0, weekend = 0;
  for (const p of points) {
    if (p.v == null) continue;
    const kw = p.v * 4;
    all.push({ t: p.t, kw });
    const k = monthKey(p.t);
    const m = months.get(k);
    if (!m || kw > m.kw) months.set(k, { key: k, kw, t: p.t });
    if (kw > limitKw) {
      over++;
      overDays.add(dayKey(p.t));
      const wd = weekdayMon0(p.t);
      grid[wd][p.t.getHours()]++;
      if (wd >= 5) weekend++;
    }
  }
  // höchste Viertelstunden, höchstens eine je Tag (sonst zeigt die Liste fünfmal denselben Abend)
  const top = [];
  const seen = new Set();
  for (const x of all.sort((a, b) => b.kw - a.kw)) {
    const d = dayKey(x.t);
    if (seen.has(d)) continue;
    seen.add(d);
    top.push(x);
    if (top.length >= topN) break;
  }
  // zwei Stunden am Stück mit den meisten Überschreitungen
  let band = null;
  if (over) {
    const perHour = new Array(24).fill(0);
    for (const row of grid) row.forEach((c, hr) => { perHour[hr] += c; });
    for (let hr = 0; hr < 24; hr++) {
      const c = perHour[hr] + perHour[(hr + 1) % 24];
      if (!band || c > band.count) band = { from: hr, to: (hr + 2) % 24, count: c };
    }
    band.share = band.count / over;
  }
  return {
    over,
    overDays: overDays.size,
    grid,
    months: [...months.values()].sort((a, b) => (a.key < b.key ? -1 : 1)),
    top,
    band,
    weekendShare: over ? weekend / over : null,
  };
}

/**
 * Verbrauch mit PV-Anlage und Speicher durchrechnen, Viertelstunde für Viertelstunde.
 * load: Bezug ohne Anlage; pvAt(t) → kWh je kWp in der Viertelstunde; kwp: Anlagengröße
 * battery: nutzbare kWh (0 = ohne); Lade- und Entladeleistung höchstens 0,5 × Kapazität je Stunde, Wirkungsgrad je Richtung 95 %
 * extraFeed: bestehende Einspeisung je Viertelstunde (für den Speicher an einer vorhandenen Anlage), Map ms → kWh
 * → {pvKwh, loadKwh, selfKwh, directKwh, fromBatteryKwh, feedKwh, gridKwh, autarky, selfShare, cycles, gridPoints, feedPoints}
 */
export function simulate(load, { pvAt = null, kwp = 0, battery = 0, extraFeed = null, eff = 0.95 } = {}) {
  const maxStep = battery * 0.5 / 4; // kWh je Viertelstunde
  let soc = 0, throughput = 0;
  const r = { pvKwh: 0, loadKwh: 0, directKwh: 0, fromBatteryKwh: 0, feedKwh: 0, gridKwh: 0 };
  const gridPoints = [], feedPoints = [];
  for (const p of load) {
    if (p.v == null) { gridPoints.push(p); continue; }
    const l = p.v;
    const ownFeed = extraFeed ? extraFeed.get(p.t.getTime()) || 0 : 0;
    const pv = (pvAt && kwp ? pvAt(p.t) * kwp : 0) + ownFeed;
    r.loadKwh += l;
    r.pvKwh += pvAt && kwp ? pvAt(p.t) * kwp : 0;
    const direct = extraFeed ? 0 : Math.min(l, pv); // vorhandene Anlage: Direktverbrauch steckt schon im Bezug
    let surplus = pv - direct;
    let deficit = l - direct;
    if (battery > 0) {
      const charge = Math.min(surplus, maxStep, (battery - soc) / eff);
      if (charge > 0) { soc += charge * eff; surplus -= charge; throughput += charge; }
      const out = Math.min(deficit, maxStep, soc * eff);
      if (out > 0) { soc -= out / eff; deficit -= out; r.fromBatteryKwh += out; }
    }
    r.directKwh += direct;
    r.feedKwh += surplus;
    r.gridKwh += deficit;
    gridPoints.push({ t: p.t, v: deficit, s: p.s });
    feedPoints.push({ t: p.t, v: surplus });
  }
  r.selfKwh = r.directKwh + r.fromBatteryKwh;
  r.autarky = r.loadKwh > 0 ? 1 - r.gridKwh / r.loadKwh : null;
  const produced = r.pvKwh || (extraFeed ? [...extraFeed.values()].reduce((a, b) => a + b, 0) : 0);
  r.selfShare = produced > 0 ? r.selfKwh / (r.pvKwh || produced) : null;
  r.cycles = battery > 0 ? throughput / battery : 0;
  r.gridPoints = gridPoints;
  r.feedPoints = feedPoints;
  return r;
}

/** Jahre, bis sich eine Anschaffung bezahlt macht (null, wenn sie sich nie rechnet) */
export const paybackYears = (invest, perYear) => (perYear > 0 && invest > 0 ? invest / perYear : null);

/**
 * Hochrechnung auf ein Jahr, wenn weniger als 12 Monate Werte da sind.
 * Ohne ganzen Jahreslauf (Sommer/Winter) ist das ungenau; das zeigt die Oberfläche an.
 */
export const perYear = (value, days) => (days > 0 ? (value * 365) / days : null);
