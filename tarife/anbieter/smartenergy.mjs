// smartENERGY (Marke der Energie Steiermark, österreichweit):
//   smartCONTROL – Börse je Stunde + Abwicklungsgebühr
//   smartTIMES   – drei Preiszonen nach Uhrzeit (Off-Peak, Shoulder, Peak). Preise jeden Monat neu,
//                  die Stunden der Zonen jedes Jahr am 1. Februar (nach den Börsenpreisen des Vorjahres)
//   smartNIGHT   – Tag-/Nachttarif mit Monatspreis
// Die Seiten zeigen die „Preisentwicklung“ der letzten Monate als Diagramm; daraus kommt der Verlauf.
import { num } from '../lib/text.mjs';

const CONTROL = 'https://www.smartenergy.at/smartcontrol';
const TIMES = 'https://www.smartenergy.at/smarttimes';
const TIMES_PDF = 'https://www.smartenergy.at/fileadmin/user_upload/downloads/Kundeninformation_und_Preisblatt_-_smartTIMES.pdf';
const NIGHT = 'https://www.smartenergy.at/smartnight';

// Zonen von smartTIMES je Zonenjahr (1. 2. bis 31. 1.), je Stunde 0 = Off-Peak, 1 = Shoulder, 2 = Peak.
// Aus den Preisblättern und archivierten Seiten; bis 31. 1. 2025 galt die erste Einteilung.
export const TIMES_MAPS = {
  2024: '000000122211100112222211',
  2025: '100001122110000112222221',
  2026: '110011222100000012222211',
};
const NIGHT_MAP = '000000011111111111111110'; // Off-Peak 23–7 Uhr

/** Zonenjahr eines Tages: beginnt am 1. Februar */
export const zoneYear = (iso) => (Number(iso.slice(5, 7)) >= 2 ? Number(iso.slice(0, 4)) : Number(iso.slice(0, 4)) - 1);

/**
 * Stunden der Zonen aus dem Text („Off-Peak (günstig) 02:00–03:59 Uhr & 10:00–15:59 Uhr“ oder
 * „Off-Peak (€) / 02:00 – 04:00 Uhr“) → 24 Zeichen, oder null, wenn nicht jede Stunde genau eine Zone hat.
 */
export function parseZoneMap(text, names) {
  const map = Array(24).fill(null);
  const re = new RegExp(`(${names.map((n) => n.replace(/[-]/g, '\\-')).join('|')})(?![\\w-])|(\\d{2}):(\\d{2})\\s*[–-]\\s*(\\d{2}):(\\d{2})`, 'g');
  let cur = -1;
  for (const m of String(text).matchAll(re)) {
    if (m[1]) { cur = names.indexOf(m[1]); continue; }
    if (cur < 0) continue;
    const a = Number(m[2]);
    let b = Number(m[4]) + (Number(m[5]) >= 30 ? 1 : 0); // „–03:59“ meint bis 4 Uhr
    if (a > 23 || b > 24) continue;
    if (b <= a) b += 24; // über Mitternacht
    for (let hr = a; hr < b; hr++) map[hr % 24] = cur;
  }
  if (map.some((x) => x == null) || names.some((_, i) => !map.includes(i))) return null;
  return map.join('');
}

/** Diagramm „Preisentwicklung“ → { names, months: [{ date: 'JJJJ-MM-01', ct: [..] }] } oder null */
export function parseChart(html) {
  const tag = /<[^>]*data-chart-labels="[^"]*"[^>]*>/.exec(String(html || ''));
  if (!tag) return null;
  const attr = (n) => { const m = new RegExp(`${n}="([^"]*)"`).exec(tag[0]); return m ? m[1] : ''; };
  const names = attr('data-lines-labels').split('|').map((s) => s.replace(/\s*pro kWh.*$/i, '').trim()).filter(Boolean);
  const labels = attr('data-chart-labels').split('|').filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
  const series = attr('data-chart-values').split('xxx').map((s) => s.split('|').map(Number));
  if (names.length < 2 || series.length !== names.length || !labels.length) return null;
  const months = [];
  labels.forEach((date, i) => {
    const ct = series.map((s) => s[i]);
    if (ct.every((v) => Number.isFinite(v) && v > 0)) months.push({ date: `${date.slice(0, 7)}-01`, ct });
  });
  return { names, months };
}

/** Aktuelle Preise aus dem Seitentext: „Off-Peak pro kWh 30,01 Cent“ */
function parseNow(text, names) {
  const ct = names.map((n) => {
    const m = new RegExp(`(?<![\\w-])${n.replace('-', '\\-')}\\s*pro kWh\\s*([\\d.,]+)\\s*Cent`, 'i').exec(text);
    return m ? num(m[1]) : null;
  });
  return ct.every((v) => v != null) ? ct : null;
}

const r2 = (x) => Math.round(x * 100) / 100;
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.005);

/**
 * Preise einer Zonen-Reihe gegen die Preisformel prüfen: jede Zone ist der Grundpreis mal einem festen Faktor
 * (smartTIMES laut Preisblatt: Shoulder +15 %, Peak +40 %). Seite und Diagramm enthalten gelegentlich Tippfehler
 * oder gemischte Stände. Passt alles → die Preise; weicht genau eine von drei Zonen ab → aus den beiden anderen
 * berichtigt; sonst null (der Monat fehlt dann lieber, als dass er falsch ist).
 */
export function checkedPrices(ct, factors, tol = 0.03) {
  if (!ct || ct.some((v) => !(v > 0))) return null;
  const base = ct.map((v, i) => v / factors[i]);
  const fits = (b) => ct.every((v, i) => Math.abs(v - b * factors[i]) <= tol);
  if (base.some(fits)) return ct;
  if (ct.length < 3) return null;
  for (let odd = 0; odd < ct.length; odd++) {
    const rest = base.filter((_, i) => i !== odd);
    const b = rest.reduce((a, v) => a + v, 0) / rest.length;
    if (rest.every((v, k) => Math.abs(v - b) * factors[k >= odd ? k + 1 : k] <= tol)) return ct.map((v, i) => (i === odd ? r2(b * factors[i]) : v));
  }
  return null;
}

/**
 * Tarif mit Preiszonen: je Monat eine Beobachtung. Frühere Monate aus dem Diagramm mit Stichtag, der laufende
 * Monat als heutige Beobachtung. Das Diagramm geht vor; der Text der Seite zählt für den laufenden Monat nur,
 * wenn das Diagramm ihn noch nicht hat und der Text nicht mehr die Preise des Vormonats zeigt (die Seite wird
 * bis zum 5. des Monats umgestellt). mapFor(tag) → Stunden der Zonen für diesen Tag oder null.
 */
function zoneTariff({ id, name, note, names, factors }, page, date, mapFor) {
  if (!page || page.pdf) return [];
  const text = page.text;
  const gpM = /Grund(?:gebühr|pauschale) pro Monat\s*([\d.,]+)\s*Euro/i.exec(text);
  const gp = gpM ? num(gpM[1]) : null;
  if (gp == null || !/inkl\.\s*20\s*%\s*USt/i.test(text)) return [];
  const month = `${date.slice(0, 7)}-01`;
  const chart = parseChart(page.html);
  const byMonth = new Map();
  if (chart && chart.names.join('|') === names.join('|')) {
    for (const m of chart.months) { const ct = m.date <= month ? checkedPrices(m.ct, factors) : null; if (ct) byMonth.set(m.date, ct); }
  }
  if (!byMonth.has(month)) {
    const now = checkedPrices(parseNow(text, names), factors);
    const before = [...byMonth.keys()].sort().pop();
    if (now && !(before && same(now, byMonth.get(before)))) byMonth.set(month, now);
  }
  const out = [];
  for (const [d, ct] of [...byMonth].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const map = mapFor(d);
    if (!map) continue;
    const t = { id, name, kind: 'zones', zones: names.map((n, i) => ({ name: n, ct: ct[i] })), map, gp, eco: true, note, validFrom: d, src: page.url };
    out.push(d === month ? t : { ...t, asOf: d });
  }
  return out;
}

export default {
  id: 'smartenergy',
  name: 'smartENERGY',
  web: CONTROL,
  areas: null,
  sources: [CONTROL, { url: TIMES, optional: true }, { url: TIMES_PDF, optional: true }, { url: NIGHT, optional: true }],
  archiveSources: [CONTROL, TIMES, NIGHT],
  parse(pages, { date = new Date().toISOString().slice(0, 10) } = {}) {
    const out = [];
    const find = (url) => pages.find((p) => p.url === url);
    const control = find(CONTROL);
    if (control) {
      const t = control.text;
      const gp = /Grundpauschale pro Monat\s*\|?\s*([\d,]+)\s*Euro/i.exec(t) || /Grundgebühr pro Monat\s*([\d,]+)\s*Euro/i.exec(t);
      const fee = /Abwicklungsgebühr pro kWh\s*\|?\s*([\d,]+)\s*Cent/i.exec(t) || /Abwicklungsgebühr in Höhe von\s*([\d,]+)\s*ct\/kWh inkl/i.exec(t);
      if (gp && fee && /inkl\.\s*20\s*%\s*USt/i.test(t)) out.push({ id: 'smartcontrol', name: 'smartCONTROL', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: num(gp[1]), interval: 60, eco: true, src: control.url });
    }
    // smartTIMES: Stunden der Zonen fürs laufende Zonenjahr aus dem Preisblatt (vollständig), sonst von der Seite
    const times = find(TIMES);
    if (times) {
      const names = ['Off-Peak', 'Shoulder', 'Peak'];
      const pdf = find(TIMES_PDF);
      const after = (text) => { const i = text.search(/Preiszonen (für )?smartTIMES|Off-Peak \(günstig\)/); return i < 0 ? '' : text.slice(i); };
      const read = (pdf && parseZoneMap(after(pdf.text), names)) || parseZoneMap(after(times.text), names);
      const year = zoneYear(date);
      // bekannte Zonenjahre aus der Tabelle (die Seite stellt im Februar verspätet um), neue vom Preisblatt
      out.push(...zoneTariff({ id: 'smarttimes', name: 'smartTIMES', names, factors: [1, 1.15, 1.4], note: 'Drei Preiszonen nach Uhrzeit, Preise jeden Monat neu' }, times, date,
        (d) => TIMES_MAPS[Math.max(zoneYear(d), 2024)] || (zoneYear(d) === year && read) || null));
    }
    const night = find(NIGHT);
    if (night) {
      const names = ['Off-Peak', 'Peak'];
      const i = night.text.search(/Preiszonen für smartNIGHT/);
      const read = i < 0 ? null : parseZoneMap(night.text.slice(i), names);
      // Peak = Off-Peak + 30 % (aus allen Monatspreisen seit 2023 abgelesen)
      out.push(...zoneTariff({ id: 'smartnight', name: 'smartNIGHT', names, factors: [1, 1.3], note: 'Tag-/Nachttarif, Preise jeden Monat neu' }, night, date, () => read || NIGHT_MAP));
    }
    return out;
  },
};
