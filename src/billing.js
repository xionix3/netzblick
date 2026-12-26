// Abrechnungsjahr: Smart-Meter-Messwerte mit den Abrechnungsdaten des Kundenportals verbinden
import { addDays, startOfDay, daysBetween } from './time.js';

const sumOf = (pts) => pts.reduce((a, p) => a + (p.v || 0), 0);

/**
 * Hochgerechnete Menge Monat für Monat: bis „upto“ gemessen, danach der Verlauf des Vorjahrs (mal factor), ohne Vorjahr
 * gleichmäßig nach Tagen. So trifft jeder Monat die Preise, die dann gelten (Jahreswechsel, Tarifwechsel).
 * Der Zeitpunkt 6 Uhr liegt außerhalb der Niedertarife. → [{t, v}], die Summe ist die Hochrechnung
 */
function projectMonths({ curStart, curEnd, upto, cur, prev, factor, perDay }) {
  const yearBack = (d) => new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
  const within = (pts, a, b) => sumOf(pts.filter((p) => p.t >= a && p.t < b));
  const out = [];
  for (let a = curStart; a < curEnd;) {
    const next = new Date(a.getFullYear(), a.getMonth() + 1, 1);
    const b = next < curEnd ? next : curEnd;
    let v = within(cur, a, b);
    const open = upto > a ? upto : a; // erster Tag ohne Messwert in diesem Monat
    if (open < b) v += factor != null ? within(prev, yearBack(open), yearBack(b)) * factor : daysBetween(open, b) * perDay;
    out.push({ t: new Date(a.getFullYear(), a.getMonth(), a.getDate(), 6), v });
    a = b;
  }
  return out;
}

/**
 * Laufendes Abrechnungsjahr aus den Smart-Meter-Tageswerten.
 * Hochgerechnet mit dem Verlauf der 12 Monate davor (Winter zählt mehr als Sommer); months: dieselbe Menge je Monat.
 * Die letzte Abrechnung kann kürzer als ein Jahr sein (Zwischenabrechnung); ihre Summe steht in lastSum.
 */
export async function billingYearStatus(store, mp, lastPeriod, now = new Date()) {
  const curStart = lastPeriod.to;
  const curEnd = new Date(curStart.getFullYear() + 1, curStart.getMonth(), curStart.getDate());
  const prevFrom = new Date(curStart.getFullYear() - 1, curStart.getMonth(), curStart.getDate());
  const today = startOfDay(now);
  if (curStart >= today) return null;
  const [cur, prev, last] = await Promise.all([
    store.load(mp, 'consumption', curStart, curEnd < today ? curEnd : addDays(today, 1), 'daily'),
    store.load(mp, 'consumption', prevFrom, curStart, 'daily'),
    store.load(mp, 'consumption', lastPeriod.from, lastPeriod.to, 'daily'),
  ]);
  const lastDays = daysBetween(lastPeriod.from, lastPeriod.to);
  const lastSum = sumOf(last.points) || null;
  const curPts = cur.points.filter((p) => p.v != null);
  if (!curPts.length) return { curStart, curEnd, sum: null, lastSum, lastDays };
  const lastT = curPts[curPts.length - 1].t;
  const upto = addDays(startOfDay(lastT), 1); // erster Tag ohne Werte
  const sum = sumOf(curPts);
  const covered = daysBetween(curStart, upto);
  const prevTotal = sumOf(prev.points);
  const prevCut = new Date(upto.getFullYear() - 1, upto.getMonth(), upto.getDate());
  const prevSame = sumOf(prev.points.filter((p) => p.t < prevCut));
  const prevComplete = prev.points.some((p) => p.v != null && p.t < addDays(prevFrom, 7));
  let projection = null, method = null, months = null;
  if (covered >= 14) {
    const shape = { curStart, curEnd, upto, cur: curPts, prev: prev.points };
    if (prevTotal > 0 && prevSame > 0 && prevComplete) {
      projection = sum * (prevTotal / prevSame);
      months = projectMonths({ ...shape, factor: sum / prevSame });
      method = 'vorjahr';
    } else {
      projection = (sum / covered) * daysBetween(curStart, curEnd);
      months = projectMonths({ ...shape, factor: null, perDay: sum / covered });
      method = 'linear';
    }
  }
  return { curStart, curEnd, upto, covered, sum, prevTotal: prevComplete && prevTotal ? prevTotal : null, prevSame: prevSame || null, projection, months, method, lastSum, lastDays };
}

/** Vertragskonto zu einem Zählpunkt finden (Adresse, sonst eindeutig) */
export function consumptionFor(kpData, pod) {
  const list = kpData ? kpData.consumption : [];
  if (!pod) return null;
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
  const byAddr = list.filter((c) => c.description && norm(pod.address).startsWith(norm(c.description).slice(0, 12)));
  if (byAddr.length === 1) return byAddr[0];
  const byPeriod = list.filter((c) => c.periods.some((p) => p.label === pod.lastBillingPeriod));
  if (byPeriod.length === 1) return byPeriod[0];
  return list.length === 1 ? list[0] : null;
}

