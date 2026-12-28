// Seite „Sparen“ (Grundlast, Leistungsspitzen, Tarifvergleich, günstige Stunden) und Seite „PV-Rechner“.
// Alles mit den Viertelstundenwerten der letzten 12 Monate eines Zählpunkts.
import { h, icon, toast, row, fillIcons } from './ui.js';
import * as charts from './charts.js';
import { baseLoad, baseWindow, validWindow, windowHours, NIGHT, peakStats, simulate, paybackYears } from './analysis.js';
import { meterCost, powerChargeYear, tariffClassOf, firstYearEnd } from './costs.js';
import { operatorById } from './netzbetreiber.js';
import { GRID, POWER_TARIFF, POWER_YEAR, DYNAMIC_PROVIDERS } from './netzdaten.js';
import { dynamicPrice } from './spot.js';
import { windows } from './spotstats.js';
import { editPeriod } from './periods.js';
import { SUPPLIER_KINDS } from './pages.js';
import { normalizeZones } from './zones.js';
import { meterLabel } from './model.js';
import { addDays, startOfDay, daysBetween } from './time.js';
import { num, kwh, kw, watt, euro, pct, dateNum, time, WEEKDAYS_SHORT, WEEKDAYS_LONG } from './format.js';
import { scheduleReminder, isNative, http, openExternal } from './platform.js';
import { feedinPeriods } from './feedin.js';
import { loadCatalog, offersFor, periodAt, supplierOf, timelineOf, priceText, firstYearAp } from './catalog.js';
import { loadPvYield, regionFor, regionByName, REGION_NAMES, ORIENTATIONS, PVGIS_SOURCE, pvAtFrom, yieldPerKwp } from './pvgis.js';

const VAT = 1.2;
const section = (title, sub, ...kids) => h('section', { class: 'panel' },
  title ? h('div', { class: 'panel-head' }, h('h2', { text: title })) : null,
  sub ? h('p', { class: 'panel-sub', text: sub }) : null,
  ...kids);
const dl = (...rows) => h('dl', { class: 'dl' }, ...rows.filter(Boolean));
const infoOnly = (el) => { el.setAttribute('data-info', ''); return el; };
const big = (value, unit, label) => h('div', { class: 'big-block' },
  h('div', { class: 'big-figure' }, h('span', { class: 'big-value', text: value }), unit ? h('span', { class: 'big-unit', text: unit }) : null),
  label ? h('p', { class: 'big-label', text: label }) : null);
const kpiTile = (label, value, sub) => h('div', { class: 'kpi' },
  h('p', { class: 'kpi-label', text: label }),
  h('p', { class: 'kpi-value', text: value }),
  sub ? h('p', { class: 'kpi-sub', text: sub }) : null);
const signedEuro = (x) => (Math.abs(x) < 0.005 ? euro(0) : `${x > 0 ? '+' : '−'}${euro(Math.abs(x))}`);
export const spinnerLine = (text) => h('p', { class: 'hint load-line' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', { text }));
const parseNum = (v) => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };

/* ------------------------------------------------------------ Zählpunkt und Daten */
export const consumptionMeters = (state) => state.mps.filter((m) => m.flows.consumption);

/** Gewählter Zählpunkt: gespeichert, sonst der erste nicht unterbrechbare */
export function chosenMeter(ctx) {
  const list = consumptionMeters(ctx.state);
  const id = ctx.state.settings.savingsMeter;
  return list.find((m) => m.id === id) || list.find((m) => tariffClassOf(ctx.podFor(m.id)) !== 'u') || list[0] || null;
}

/** Einspeisung zur selben Anlage: am selben Zählpunkt, sonst gleiche Adresse, sonst der einzige */
function feedMeterFor(ctx, mp) {
  if (mp.flows.feedin) return mp;
  const feeds = ctx.state.mps.filter((m) => m.flows.feedin);
  const addr = (m) => (m.address ? `${m.address.street || ''}${m.address.houseNumber || ''}${m.address.postalCode || ''}`.toLowerCase() : '');
  return feeds.find((m) => addr(m) && addr(m) === addr(mp)) || (feeds.length === 1 ? feeds[0] : null);
}

/** Letzte 12 Monate bis heute 0 Uhr */
function yearRange() {
  const to = startOfDay(new Date());
  return { from: new Date(to.getFullYear() - 1, to.getMonth(), to.getDate()), to };
}

const fineCache = new Map();
export const clearFineCache = () => fineCache.clear();
/** Viertelstundenwerte der letzten 12 Monate (in der Sitzung 20 Minuten gemerkt) */
async function yearData(ctx, mp, flow, onProgress) {
  const { from, to } = yearRange();
  const key = `${mp.id}|${flow}|${from.getTime()}`;
  const hit = fineCache.get(key);
  if (hit && Date.now() - hit.at < 20 * 60000) return hit;
  const r = await ctx.state.store.loadFine(mp, flow, from, to, { onProgress });
  const pts = r.points.filter((p) => p.v != null);
  const first = pts.length ? startOfDay(pts[0].t) : null;
  const out = { points: r.points, from: first || from, to, days: first ? daysBetween(first, to) : 0, at: Date.now() };
  fineCache.set(key, out);
  return out;
}

/** Grundlage für Kostenrechnungen mit dem Tarif des Zählpunkts */
function costBase(ctx, mp, data) {
  const o = ctx.costOptions(mp);
  return { ...o, fine: true, from: data.from, to: data.to };
}

/** Mittlerer Preis je kWh (Lieferant, Netz, Abgaben, brutto) aus dem echten Verbrauch; ohne Lieferant nur Netz und Abgaben */
function pricePerKwh(ctx, mp, data) {
  const o = ctx.costOptions(mp);
  const r = meterCost(data.points, { ...o, fine: true });
  const full = r.total != null && !(r.supplier && r.supplier.missingKwh > r.kwh * 0.05);
  const total = full ? r.total : r.withoutSupplier;
  return { ct: r.kwh > 0 ? (total / r.kwh) * 100 : null, full };
}

function meterPicker(ctx, list, mp) {
  return h('div', { class: 'chips chips--meters', role: 'group', 'aria-label': 'Zählpunkt' }, ...list.map((m) => h('button', {
    type: 'button', class: `chip${m.id === mp.id ? ' on' : ''}`, 'aria-pressed': m.id === mp.id ? 'true' : 'false',
    onclick: () => { ctx.state.settings.savingsMeter = m.id; ctx.saveSettings(); ctx.renderPage(); },
  }, h('span', { class: 'lg-key', style: `background:${ctx.meterColor(m)}` }), meterLabel(m, ctx.names, { compact: !ctx.names[m.id] }))));
}

/* ================================================================ Fakten für den Ratgeber */
/** Zahlen für ratgeber.js aus den Viertelstundenwerten der letzten 12 Monate (null ohne Werte) */
export async function adviceFacts(ctx, mp) {
  const data = await yearData(ctx, mp, 'consumption');
  if (!data.days) return null;
  await ctx.ensureSpot(data.from, addDays(data.to, 2), [mp.id], { force: false }).catch(() => {});
  const base = costBase(ctx, mp, data);
  const o = ctx.costOptions(mp);
  const mine = o.supplier || o.supplierAt ? supplierYearCost(data.points, base, o.supplier, data.days, { supplierAt: o.supplierAt }) : null;
  const operator = ctx.state.settings.operator || 'burgenland';
  let best = null, bestDynamic = null;
  try {
    const catalog = await loadCatalog(http);
    for (const t of offersFor(catalog, operator)) {
      const cur = periodAt(t, new Date()) || t.periods[t.periods.length - 1];
      const c = (t.kind === 'variable' || t.kind === 'zones') && t.periods.length > 1
        ? supplierYearCost(data.points, base, null, data.days, { supplierAt: timelineOf(t) })
        : supplierYearCost(data.points, base, supplierOf(t, cur), data.days);
      if (!c || c.missingKwh >= c.kwh * 0.05) continue;
      const first = firstYearCost(t, cur, c, (sup) => supplierYearCost(data.points, base, sup, data.days));
      const row = { id: t.id, name: `${t.supplierName} ${t.name}`, total: (first || c).total, later: first ? c.total : null };
      if (!best || row.total < best.total) best = row;
      if (t.kind === 'dynamic' && (!bestDynamic || row.total < bestDynamic.total)) bestDynamic = row;
      await new Promise((r) => setTimeout(r, 0));
    }
  } catch { /* ohne Tarifliste keine Tarif-Hinweise */ }
  const cur = baseFor(ctx, data.points);
  const bl = cur.b;
  // Am Muster erkannte PV merken, damit auch die Kennzahl Grundlast in der Übersicht nachts misst
  if (cur.why === 'pattern' || cur.why === 'auto') {
    const st = ctx.state.settings;
    if (!!st.baseSolar !== (cur.why === 'pattern')) {
      if (cur.why === 'pattern') st.baseSolar = true; else delete st.baseSolar;
      ctx.saveSettings();
    }
  }
  const ps = peakStats(data.points, POWER_TARIFF.limitKw);
  const maxKw = ps.top && ps.top.length ? ps.top[0].kw : null;
  const op = operatorById(operator);
  const all = (ctx.state.settings.supplier && ctx.state.settings.supplier.all) || {};
  const end = firstYearEnd(all);
  return {
    days: data.days, // so viele Tage mit Werten in den letzten 12 Monaten
    yearCost: mine && mine.missingKwh < mine.kwh * 0.05 ? mine.total : null,
    best, bestDynamic,
    isDynamic: !!(o.supplier && o.supplier.kind === 'dynamic'),
    firstYearEnd: end, firstYearAp: end ? Number(all.ap1) : null, regularAp: end ? Number(all.ap) : null,
    baseW: bl ? bl.kw * 1000 : null,
    baseDays: bl ? bl.days : null,
    baseGridKwh: bl && fromGridOnly(cur) ? bl.gridYearKwh : null,
    priceCt: pricePerKwh(ctx, mp, data).ct,
    peak: maxKw != null ? { maxKw, over: ps.over, limitKw: POWER_TARIFF.limitKw, powerSince: op && op.powerSince ? new Date(op.powerSince) : null } : null,
    hasPv: ctx.state.mps.some((m) => m.flows.feedin),
  };
}

/* ================================================================ Seite „Sparen“ */
export function renderSavings(body, ctx) {
  const { state } = ctx;
  body.append(h('p', { class: 'page-lead', text: 'Wo du sparen kannst, gerechnet mit deinen Viertelstundenwerten der letzten 12 Monate.' }));
  const list = consumptionMeters(state);
  const mp = chosenMeter(ctx);
  if (!mp) {
    body.append(section('Keine Verbrauchswerte', null, h('p', { class: 'panel-text', text: 'Für deine Zählpunkte gibt es keine Verbrauchswerte.' })));
    return;
  }
  if (list.length > 1) body.append(meterPicker(ctx, list, mp));
  const forecast = h('div');
  body.append(forecast);
  if (ctx.billingBanner) ctx.billingBanner(forecast, [mp]);
  const status = spinnerLine('Lade Viertelstundenwerte …');
  const box = h('div', { class: 'stack' });
  body.append(status, box);
  yearData(ctx, mp, 'consumption', (d, n) => { status.lastChild.textContent = `Lade Viertelstundenwerte: ${d} von ${n} Monaten …`; })
    .then(async (data) => {
      if (!box.isConnected) return;
      if (!data.days) {
        status.remove();
        box.append(section('Keine Viertelstundenwerte', null, h('p', { class: 'panel-text', text: `Für diesen Zählpunkt gibt es keine Viertelstundenwerte. Die braucht Netzblick für diese Auswertungen. ${ctx.quarterHint ? ctx.quarterHint() : ''}`.trim() })));
        return;
      }
      status.lastChild.textContent = 'Lade Börsenpreise …';
      const [monthPeaks] = await Promise.all([lastMonthPeaks(ctx, mp), ctx.ensureSpot(data.from, addDays(data.to, 2), [mp.id], { force: true })]);
      if (!box.isConnected) return;
      status.remove();
      const post = [];
      if (data.days < 330) box.append(h('p', { class: 'note', text: `Viertelstundenwerte gibt es erst seit ${dateNum(data.from)} (${num(data.days, 0)} Tage). Jahreswerte sind hochgerechnet.` }));
      box.append(...[
        baseSection(ctx, mp, data, post),
        peakSection(ctx, mp, data, monthPeaks),
        tariffSection(ctx, mp, data),
        cheapSection(ctx, mp),
        pvTeaser(ctx, mp),
        eegSection(ctx, mp),
      ].filter(Boolean));
      fillIcons(box);
      post.forEach((f) => f());
    })
    .catch((e) => {
      status.remove();
      box.append(h('p', { class: 'empty', text: e && e.message ? e.message : 'Die Werte konnten nicht geladen werden.' }));
    });
}

/* ---- Grundlast */
const hasPv = (ctx) => ctx.state.mps.some((m) => m.flows.feedin);
/** Grundlast mit dem Stundenfenster aus den Einstellungen (oder selbst erkannt) → {b, why, window, solar} */
function baseFor(ctx, points) {
  const w = baseWindow(points, ctx.state.settings.baseHours, { hasPv: hasPv(ctx) });
  return { b: baseLoad(points, { window: w.window }), ...w, solar: ['pv', 'pattern'].includes(w.why) || (w.why !== 'auto' && (hasPv(ctx) || solarDays(points) >= 10)) };
}
/** Deckt tagsüber die Sonne einen merklichen Teil der Grundlast? Dann zählt für die Kosten nur, was aus dem Netz kommt. */
const fromGridOnly = ({ b, solar }) => solar && b.gridYearKwh != null && b.gridYearKwh < b.yearKwh * 0.9;
const hoursText = (w) => `zwischen ${w.from} und ${w.to === 24 ? 0 : w.to} Uhr`;
const BASE_WHY = {
  pv: () => `Gemessen wird die ruhigste Stunde nachts ${hoursText(NIGHT)}. Tagsüber deckt deine PV-Anlage den Verbrauch, dann käme hier fast nichts heraus.`,
  pattern: () => `Gemessen wird die ruhigste Stunde nachts ${hoursText(NIGHT)}. Tagsüber fällt dein Netzbezug oft auf fast null, wie mit einer PV-Anlage oder einem Balkonkraftwerk.`,
  custom: (w) => `Gemessen wird ${windowHours(w) > 1 ? 'die ruhigste Stunde ' : ''}${hoursText(w)}, wie von dir eingestellt.`,
  all: () => 'Gemessen wird die ruhigste Stunde jedes Tages, wie von dir eingestellt.',
  auto: () => 'Gemessen wird die ruhigste Stunde jedes Tages.',
};
let baseEditOpen = false;

/** Zeile „Gemessen wird …“ mit der Auswahl der Stunden */
function baseHoursControl(ctx, cur) {
  const s = ctx.state.settings;
  const own = validWindow(s.baseHours);
  const mode = own ? 'custom' : s.baseHours === 'all' ? 'all' : 'auto';
  const set = (v) => {
    if (v && typeof v === 'object' && !validWindow(v)) v = 'all'; // 0 bis 0 Uhr ist der ganze Tag
    if (v == null) delete s.baseHours; else s.baseHours = v;
    ctx.state.facts = null; // Ratgeber und Helfer rechnen mit der neuen Grundlast
    delete s.ratgeberCache;
    ctx.saveSettings();
    ctx.renderPage();
  };
  const wrap = h('div', { class: 'base-hours' });
  const line = h('p', { class: 'note base-hours-line' }, h('span', { text: `${BASE_WHY[cur.why](cur.window)} ` }),
    h('button', { class: 'link-btn link-btn--inline', type: 'button', 'aria-expanded': baseEditOpen ? 'true' : 'false', onclick: () => { baseEditOpen = !baseEditOpen; ctx.renderPage(); } }, baseEditOpen ? 'Fertig' : 'Zeit ändern'));
  wrap.append(line);
  if (!baseEditOpen) return wrap;
  const modes = [['auto', 'Automatisch'], ['all', 'Ganzer Tag'], ['custom', 'Eigene Zeit']];
  const start = own || cur.window || NIGHT;
  wrap.append(h('div', { class: 'seg seg--small', role: 'group', 'aria-label': 'Stunden für die Grundlast' }, ...modes.map(([id, label]) => h('button', {
    type: 'button', class: id === mode ? 'on' : '', 'aria-pressed': id === mode ? 'true' : 'false',
    onclick: () => set(id === 'auto' ? null : id === 'all' ? 'all' : { from: start.from, to: start.to }),
  }, label))));
  if (mode === 'custom') {
    const sel = (val, list, label, onChange) => h('select', { class: 'select', 'aria-label': label, onchange: (e) => onChange(Number(e.target.value)) },
      ...list.map((x) => h('option', { value: String(x), selected: x === val ? true : null, text: `${x === 24 ? 0 : x} Uhr` })));
    const hours = Array.from({ length: 24 }, (_, i) => i);
    wrap.append(h('div', { class: 'base-hours-pick' },
      h('span', { text: 'von' }), sel(own.from, hours, 'von', (v) => set({ from: v, to: v === own.to ? (v + 1) : own.to })),
      h('span', { text: 'bis' }), sel(own.to, hours.map((x) => x + 1), 'bis', (v) => set({ from: own.from === v ? (v + 23) % 24 : own.from, to: v }))),
      h('p', { class: 'hint', text: 'Nimm Stunden, in denen bei dir nichts Besonderes läuft, also kein Warmwasser, kein Laden, keine Waschmaschine. Über Mitternacht geht auch, etwa von 23 bis 4 Uhr.' }));
  } else if (mode === 'auto') {
    wrap.append(h('p', { class: 'hint', text: 'Netzblick nimmt die ruhigste Stunde jedes Tages. Mit einer PV-Anlage nur die Nachtstunden von 0 bis 5 Uhr, weil tagsüber die Sonne den Verbrauch deckt.' }));
  }
  return wrap;
}

function baseSection(ctx, mp, data, post) {
  const cur = baseFor(ctx, data.points);
  const b = cur.b;
  if (!b || b.kw == null) {
    return section('Grundlast', null,
      h('p', { class: 'empty', text: cur.window ? `Für die Stunden ${hoursText(cur.window)} gibt es zu wenige vollständige Tage.` : 'Zu wenige vollständige Tage, um die Grundlast zu bestimmen.' }),
      baseHoursControl(ctx, cur));
  }
  const price = pricePerKwh(ctx, mp, data);
  const grid = fromGridOnly(cur);
  const paidKwh = grid ? b.gridYearKwh : b.yearKwh;
  const perYearEuro = price.ct != null ? (paidKwh * price.ct) / 100 : null;
  const perWatt = price.ct != null ? (8.76 * price.ct * (paidKwh / b.yearKwh)) / 100 : null;
  const chart = h('div', { class: 'chart chart--small', role: 'img', 'aria-label': 'Grundlast je Monat in Watt' });
  post.push(() => {
    const T = charts.tokens();
    charts.render(chart, charts.monthBarsOption(T, {
      axis: shown.map((m) => m.start), unit: 'W',
      series: [{ name: 'Grundlast', color: T.s[0], data: shown.map((m) => (m.kw == null ? null : Math.round(m.kw * 1000))) }],
    }));
  });
  const months = b.perMonth.filter((m) => m.days >= 10 && m.kw != null);
  const shown = b.perMonth.filter((m) => m.days >= 10);
  let trend = null;
  if (months.length >= 4) {
    const first = months.slice(0, 2).reduce((a, m) => a + m.kw, 0) / 2;
    const last = months.slice(-2).reduce((a, m) => a + m.kw, 0) / 2;
    const ch = first > 0 ? (last - first) / first : 0;
    trend = Math.abs(ch) < 0.1 ? 'Über das Jahr etwa gleich.' : ch > 0 ? `Zuletzt ${pct(ch)} höher als vor einem Jahr. Ist ein Gerät dazugekommen?` : `Zuletzt ${pct(-ch)} niedriger als vor einem Jahr.`;
  }
  const cost = perYearEuro != null ? `, ${price.full ? 'ca.' : 'nur Netz und Abgaben ca.'} ${euro(perYearEuro)}` : '';
  const solar = cur.why === 'pv' || cur.why === 'pattern';
  return section('Grundlast', 'Was dein Haushalt ständig braucht, Tag und Nacht: Kühlschrank, Router, Pumpen, Geräte im Standby.',
    big(watt(b.kw), null, 'dauernd, Mittel der letzten 4 Wochen'),
    baseHoursControl(ctx, cur),
    solar && b.kw < 0.02 ? h('p', { class: 'note', text: 'Auch nachts kommt bei dir fast nichts aus dem Netz. Mit einem Speicher lässt sich die Grundlast aus den Zählerwerten nicht bestimmen.' }) : null,
    dl(
      row('Im Jahr', grid ? `${kwh(Math.round(b.yearKwh))}, davon ${kwh(Math.round(b.gridYearKwh))} aus dem Netz${cost}` : `${kwh(Math.round(b.yearKwh))}${cost}`),
      row(grid ? 'Anteil an deinem Netzbezug' : 'Anteil an deinem Verbrauch', grid ? (b.gridShare != null ? pct(b.gridShare) : null) : (b.shareOfTotal != null ? pct(b.shareOfTotal) : null)),
      row('Jedes Watt weniger spart', perWatt != null ? `${euro(perWatt)} im Jahr` : null),
      row('Verlauf', trend),
    ),
    chart,
    price.full ? null : h('button', { class: 'pill pill--link', type: 'button', onclick: () => ctx.goto('tariff') }, 'Preis deines Lieferanten eintragen, um alle Kosten zu sehen'),
    infoOnly(h('p', { class: 'note', text: 'So findest du Dauerverbraucher: abends alle Geräte ausschalten, die nicht laufen müssen, und am nächsten Tag hier nachsehen. Häufig sind es alte Kühl- und Gefriergeräte, Heizungspumpen, Aquarien, Netzwerkgeräte und Fernseher oder Spielkonsolen im Standby.' })));
}

/* ---- Leistungsspitzen */
/** Spitzen (kW) der letzten 12 abgeschlossenen Monate, dieselben wie auf der Seite „Leistung“ */
async function lastMonthPeaks(ctx, mp) {
  const now = new Date();
  const list = await ctx.state.store.monthlyPeaks(mp, 'consumption', new Date(now.getFullYear(), now.getMonth() - 12, 1), new Date(now.getFullYear(), now.getMonth(), 1)).catch(() => []);
  return list.map((m) => m.kw).filter((k) => k != null);
}

function peakSection(ctx, mp, data, monthPeaks) {
  const limit = POWER_TARIFF.limitKw;
  const st = peakStats(data.points, limit);
  const interruptible = tariffClassOf(ctx.podFor(mp.id)) === 'u';
  // Der Leistungspreis zählt je Kalendermonat: mit den abgeschlossenen Monaten rechnen, sonst käme ein angefangener dazu
  const charge = powerChargeYear(monthPeaks.length ? monthPeaks : st.months.map((m) => m.kw), GRID[POWER_YEAR].nm.lpKw, limit);
  const kids = [];
  if (st.over) {
    kids.push(big(num(st.over, 0), st.over === 1 ? 'Viertelstunde' : 'Viertelstunden', `über ${limit} kW an ${num(st.overDays, 0)} ${st.overDays === 1 ? 'Tag' : 'Tagen'}`));
    const parts = [];
    if (st.band) parts.push(`Meist zwischen ${st.band.from} und ${st.band.to} Uhr (${pct(st.band.share)} der Fälle)`);
    if (st.weekendShare != null) parts.push(st.weekendShare > 0.5 ? 'vor allem am Wochenende' : st.weekendShare < 0.2 ? 'fast nur an Werktagen' : 'an Werktagen wie am Wochenende');
    kids.push(h('p', { class: 'panel-text', text: `${parts.join(', ')}.` }));
    kids.push(heatmap(st.grid, limit));
  } else {
    const best = st.top[0];
    kids.push(big(kw(best ? best.kw : 0), null, `höchste Viertelstunde, ${best ? `${dateNum(best.t)} um ${time(best.t)} Uhr` : '–'}`));
    kids.push(h('p', { class: 'panel-text', text: `In den letzten 12 Monaten nie über ${limit} kW. Abstand zur Grenze: ${kw(Math.max(0, limit - (best ? best.kw : 0)))}.` }));
  }
  if (st.top.length) {
    kids.push(h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl' },
      h('caption', { class: 'sr-only', text: 'Höchste Viertelstunden' }),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Höchste Viertelstunden' }), h('th', { scope: 'col', text: 'Uhrzeit' }), h('th', { scope: 'col', class: 'num', text: 'Leistung' }))),
      h('tbody', {}, ...st.top.map((x) => h('tr', {},
        h('td', { text: `${WEEKDAYS_SHORT[(x.t.getDay() + 6) % 7]}, ${dateNum(x.t)}` }),
        h('td', { text: `${time(x.t)}–${time(new Date(x.t.getTime() + 900000))}` }),
        h('td', { class: `num${x.kw > limit ? ' is-over' : ''}`, text: kw(x.kw) })))))));
  }
  if (interruptible) kids.push(h('p', { class: 'note', text: 'Unterbrechbarer Zählpunkt: laut Verordnung ohne Leistungspreis.' }));
  else if (charge) {
    kids.push(dl(
      row(`Leistungspreis ab ${POWER_TARIFF.fromShort}`, `ca. ${euro(charge.total * VAT)} im Jahr mit diesen Spitzen`),
      charge.above * VAT > 0.5 ? row(`davon über ${limit} kW`, `ca. ${euro(charge.above * VAT)}`) : null,
    ));
  }
  kids.push(infoOnly(h('p', { class: 'note', text: 'Spitzen entstehen, wenn große Verbraucher gleichzeitig laufen: Auto laden, Herd und Backrohr, Durchlauferhitzer, Heizstab, Sauna. Was sich verschieben lässt, versetzt starten; die Wallbox lässt sich meist auf weniger Leistung stellen.' })));
  kids.push(h('button', { class: 'pill pill--link', type: 'button', onclick: () => ctx.goto('power') }, 'Monatsspitzen und Leistungspreis im Detail'));
  return section(`Spitzen über ${limit} kW`, `Ab ${POWER_TARIFF.fromText} kostet jedes kW über ${limit} kW in der höchsten Viertelstunde eines Monats mehr.`, ...kids);
}

/** Wochentag × Stunde: wie oft die Grenze überschritten wurde (Farbe plus Zahl im Tooltip-Text) */
function heatmap(grid, limit) {
  const max = Math.max(1, ...grid.flat());
  const cells = [];
  cells.push(h('span', { class: 'hm-corner' }));
  for (let hr = 0; hr < 24; hr++) cells.push(h('span', { class: 'hm-hour', text: hr % 3 === 0 ? String(hr) : '' }));
  grid.forEach((rowArr, wd) => {
    cells.push(h('span', { class: 'hm-day', text: WEEKDAYS_SHORT[wd] }));
    rowArr.forEach((c, hr) => cells.push(h('span', {
      class: `hm-cell${c ? ' on' : ''}`,
      style: c ? `--a:${(0.25 + 0.75 * (c / max)).toFixed(2)}` : null,
      title: `${WEEKDAYS_LONG[wd]} ${hr}–${hr + 1} Uhr: ${c} × über ${limit} kW`,
    })));
  });
  return h('div', { class: 'heatmap', role: 'img', 'aria-label': `Wann die ${limit}-kW-Grenze überschritten wurde, nach Wochentag und Uhrzeit` }, ...cells);
}

/* ---- Tarifvergleich */
const OFFER_KINDS = SUPPLIER_KINDS.map((k) => ({ ...k, fields: [...k.fields, { key: 'bonus', label: 'Neukundenbonus (Euro, einmalig)', ph: 'z. B. 50', min: 0, money: true }] }));

/** Eigenes Angebot → Tarif für die Kostenrechnung */
export function offerTariff(o) {
  if (o.kind === 'zones') { const z = normalizeZones(o); return z ? { kind: 'zones', ...z, gp: o.zgp || 0 } : null; }
  return o.kind === 'dynamic'
    ? { kind: 'dynamic', ct: o.ct || 0, pct: o.pct || 0, gp: o.dgp || 0, interval: o.interval || 15 }
    : { kind: 'fixed', ap: o.ap, gp: o.gp || 0 };
}

/**
 * Kosten im ersten Jahr mit Neukundenrabatt (null ohne Rabatt). Rabatt nur bis zu einer Menge: der Nachlass auf die
 * kWh bis zu dieser Grenze. cost: Kosten ohne Rabatt; yearCost(supplier) rechnet einen anderen Preis durch.
 */
export function firstYearCost(t, p, cost, yearCost) {
  if (!cost || !p || t.kind === 'dynamic') return null;
  const ap1 = firstYearAp(t, p);
  if (ap1 != null) return yearCost({ ...supplierOf(t, p), ap: ap1 });
  if (p.rabatt1 && p.rabattKwh && p.ap != null) {
    const off = (Math.min(cost.kwh, p.rabattKwh) * p.ap * p.rabatt1) / 10000;
    return { ...cost, total: cost.total - off, energy: cost.energy - off };
  }
  return null;
}

/** Kosten des Lieferanten (Energie und Grundgebühr, brutto) im Zeitraum, auf ein Jahr gerechnet */
export function supplierYearCost(points, base, supplier, days, { supplierAt = null } = {}) {
  const r = meterCost(points, { ...base, supplier, supplierAt });
  if (!r.supplier) return null;
  const scale = 365 / Math.max(1, days);
  return { total: r.supplier.total * scale, energy: r.supplier.energy * scale, base: r.supplier.base * scale, missingKwh: r.supplier.missingKwh, kwh: r.kwh * scale, avgCt: r.kwh > 0 ? (r.supplier.energy / r.kwh) * 100 : null };
}

function tariffSection(ctx, mp, data) {
  const { state } = ctx;
  const s = state.settings;
  const base = costBase(ctx, mp, data);
  const o = ctx.costOptions(mp);
  const mine = o.supplier || o.supplierAt ? supplierYearCost(data.points, base, o.supplier, data.days, { supplierAt: o.supplierAt }) : null;
  const rows = [];
  for (const p of DYNAMIC_PROVIDERS) {
    if (p.id === 'other') continue;
    rows.push({ name: p.name, sub: p.info, cost: supplierYearCost(data.points, base, { kind: 'dynamic', ct: p.ct, pct: p.pct, gp: p.gp || 0, interval: p.interval }, data.days) });
  }
  (s.offers || []).forEach((x, i) => {
    const first = x.kind !== 'dynamic' && x.ap1 != null;
    const c = supplierYearCost(data.points, base, first ? { ...offerTariff(x), ap: x.ap1 } : offerTariff(x), data.days);
    if (c && x.bonus) c.total -= x.bonus;
    rows.push({ name: x.name || 'Eigenes Angebot', sub: `${x.kind === 'dynamic' ? 'Börsenpreis' : x.kind === 'zones' ? `Preiszonen ${(x.zones || []).map((z) => num(z.ct, 2)).join(' / ')} ct` : `Fixpreis ${num(x.ap, 2)} ct`}${first ? `, im 1. Jahr ${num(x.ap1, 2)} ct` : ''}${x.bonus ? `, Bonus ${euro(x.bonus)} abgezogen` : ''}`, cost: c, own: i });
  });
  const valid = rows.filter((r) => r.cost && r.cost.missingKwh < r.cost.kwh * 0.05);
  valid.sort((a, b) => a.cost.total - b.cost.total);
  const missingSpot = rows.some((r) => r.cost && r.cost.missingKwh > 0);
  const editOffer = (i) => editPeriod({
    title: i == null ? 'Angebot eintragen' : 'Angebot ändern',
    item: i == null ? { kind: 'fixed' } : s.offers[i],
    kinds: OFFER_KINDS,
    nameLabel: 'Anbieter und Tarif',
    namePlaceholder: 'z. B. Lieferant Strom Fix 12',
    fromLabel: null,
    intro: 'Brutto, wie im Angebot oder auf dem Preisblatt. Netzblick rechnet damit deinen echten Verbrauch der letzten 12 Monate durch.',
    onSave: (x) => {
      const list = [...(s.offers || [])];
      if (i == null) list.push(x); else list[i] = x;
      s.offers = list;
      ctx.saveSettings();
      toast('Gespeichert');
      ctx.renderPage();
    },
    onDelete: i == null ? null : () => { s.offers = s.offers.filter((_, j) => j !== i); ctx.saveSettings(); ctx.renderPage(); },
  });
  const all = mine ? [{ name: 'Dein Tarif', sub: o.supplierAt ? 'mit deinen Tarifen im Zeitraum' : o.supplier.kind === 'dynamic' ? 'Börsenpreis, wie eingetragen' : o.supplier.kind === 'zones' ? 'Preiszonen, wie eingetragen' : `Fixpreis ${num(o.supplier.ap, 2)} ct`, cost: mine, mine: true }, ...valid] : valid;
  all.sort((a, b) => a.cost.total - b.cost.total);
  const table = h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl tbl--tariffs' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Tarif' }), h('th', { scope: 'col', class: 'num', text: 'pro Jahr' }), mine ? h('th', { scope: 'col', class: 'num', text: 'zu deinem' }) : null)),
    h('tbody', {}, ...all.map((r) => h('tr', { class: r.mine ? 'is-mine' : '' },
      h('td', {},
        r.own != null ? h('button', { class: 'link-btn', type: 'button', onclick: () => editOffer(r.own) }, r.name) : h('b', { text: r.name }),
        h('br'), h('span', { class: 'win-sub', text: `${r.sub}${r.cost.avgCt != null ? `; Energie Ø ${num(r.cost.avgCt, 1)} ct` : ''}` })),
      h('td', { class: 'num', text: euro(r.cost.total) }),
      mine ? h('td', { class: `num${r.mine ? '' : r.cost.total < mine.total ? ' is-better' : ' is-worse'}`, text: r.mine ? '' : signedEuro(r.cost.total - mine.total) }) : null)))));
  const best = mine && valid.length ? valid[0] : null;
  const verdict = !mine ? null
    : best && best.cost.total < mine.total - 1
      ? h('p', { class: 'panel-text' }, 'Mit deinem Verbrauch wäre ', h('b', { text: best.name }), ` um ca. ${euro(mine.total - best.cost.total)} im Jahr günstiger gewesen.`)
      : h('p', { class: 'panel-text', text: 'Dein Tarif ist mit deinem Verbrauch der günstigste in dieser Liste.' });
  return section('Tarifvergleich', `Was der Lieferant mit deinem Verbrauch der letzten 12 Monate verrechnet hätte (Energie und Grundgebühr, brutto). Netz und Abgaben sind bei jedem Lieferanten gleich.`,
    mine ? null : h('p', { class: 'note', text: 'Trag deinen eigenen Tarif ein, dann siehst du, was du mit einem anderen sparen würdest.' }),
    verdict,
    table,
    missingSpot ? h('p', { class: 'note', text: 'Für einen Teil der Zeit fehlen Börsenpreise; diese Tarife sind ungenau oder fehlen.' }) : null,
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => editOffer(null) }, icon('plus'), 'Angebot eintragen'),
      mine ? null : h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => ctx.goto('tariff') }, 'Deinen Tarif eintragen')),
    catalogBox(ctx, mp, data, base, mine),
    infoOnly(h('p', { class: 'note', text: 'Börsentarife sind mit deinen echten Viertelstunden und den Börsenpreisen dieser Zeit gerechnet, die Vorlagen mit den Werten aus den Preisblättern der Anbieter (Stand siehe Strompreis). Bindungen, Rabatte und Preisänderungen der Anbieter sind nicht berücksichtigt.' })));
}

/* ---- Günstige Stunden (dynamischer Tarif) */
function cheapSection(ctx, mp) {
  const sup = ctx.costOptions(mp).supplier;
  if (!sup || sup.kind !== 'dynamic' || !ctx.state.spot) return null;
  const box = h('div', { class: 'stack' }, spinnerLine('Lade Börsenpreise …'));
  const el = section('Günstige Stunden', 'Wann dein Strompreis heute und morgen am niedrigsten ist. Praktisch für Waschmaschine, Geschirrspüler oder das Auto.', box);
  const now = new Date();
  const today = startOfDay(now);
  ctx.ensureSpot(today, addDays(today, 2), [mp.id]).then(() => {
    if (!box.isConnected) return;
    box.textContent = '';
    box.append(cheapTable(ctx.state.spot, sup, now));
    fillIcons(box);
  });
  return el;
}

/** Tabelle günstigste 1–4 Stunden heute ab jetzt und morgen, mit Erinnerung (Handy) */
export function cheapTable(spot, sup, now = new Date()) {
  const today = startOfDay(now);
  const q = new Date(Math.floor(now.getTime() / 900000) * 900000);
  const days = [
    { label: 'Heute ab jetzt', from: q, to: addDays(today, 1), idx: 0 },
    { label: 'Morgen', from: addDays(today, 1), to: addDays(today, 2), idx: 1 },
  ];
  const price = (net) => (sup ? dynamicPrice(net, sup) : net);
  const unit = sup ? 'ct brutto' : 'ct netto';
  const rows = [];
  for (const d of days) {
    const pts = spot.series(d.from, d.to).map((x) => ({ t: x.t, v: x.p, step: x.step }));
    if (!pts.length) {
      rows.push(h('tr', {}, h('th', { scope: 'row', text: d.label }), h('td', { colspan: '2', class: 'win-sub', text: d.idx ? 'Preise für morgen gibt es ab etwa 13 Uhr.' : 'keine Preise' })));
      continue;
    }
    [1, 2, 3, 4].forEach((hrs, k) => {
      const w = windows(pts, hrs).cheap;
      const label = k === 0 ? d.label : '';
      if (!w) { rows.push(h('tr', {}, h('th', { scope: 'row', text: label }), h('td', { text: `${hrs} h` }), h('td', { class: 'win-sub', text: '–' }))); return; }
      const avg = price(w.avg);
      const remindAt = new Date(w.from.getTime() - 5 * 60000);
      const bell = isNative && remindAt > new Date() ? h('button', {
        class: 'icon-btn icon-btn--small', type: 'button', 'aria-label': `Um ${time(remindAt)} Uhr erinnern`, title: 'Erinnern',
        onclick: async () => {
          const r = await scheduleReminder({ id: 5100 + d.idx * 10 + hrs, at: remindAt, title: 'Günstiger Strom', body: `${hrs === 1 ? '1 Stunde' : `${hrs} Stunden`} ab ${time(w.from)} Uhr: Ø ${num(avg, 1)} ${unit} je kWh` });
          toast(r === 'ok' ? `Erinnerung um ${time(remindAt)} Uhr` : r === 'denied' ? 'Benachrichtigungen sind nicht erlaubt' : 'Erinnerungen gibt es nur in der App');
        },
      }, icon('bell')) : null;
      rows.push(h('tr', {},
        h('th', { scope: 'row', text: label }),
        h('td', { text: hrs === 1 ? '1 Stunde' : `${hrs} Stunden` }),
        h('td', { class: 'win-cheap' }, h('b', { text: `${time(w.from)}–${time(w.to)} Uhr` }), h('br'), h('span', { class: 'win-sub', text: `Ø ${num(avg, 1)} ${unit}` })),
        h('td', { class: 'num' }, bell)));
    });
  }
  return h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl tbl--win' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Tag' }), h('th', { scope: 'col', text: 'Dauer' }), h('th', { scope: 'col', text: 'Am günstigsten' }), h('th', { scope: 'col', class: 'num' }, h('span', { class: 'sr-only', text: 'Erinnerung' })))),
    h('tbody', {}, ...rows)));
}

/* ---- Verweis auf den PV-Rechner */
/** Postleitzahl des Zählpunkts (Adresse aus dem Portal) oder '' */
function plzOf(ctx, mp) {
  const pod = ctx.podFor(mp.id);
  return (mp.address && mp.address.postalCode) || (pod && pod.address && (pod.address.postalCode || (String(pod.address).match(/\b\d{4}\b/) || [])[0])) || '';
}

/** Plattform „Strom verbindet“ (Klima- und Energiefonds, Bundesländer): Energiegemeinschaften je Postleitzahl */
export const EEG_FINDER = 'https://stromverbindet.energiegemeinschaften.gv.at/';

function eegSection(ctx, mp) {
  const hasPv = !!feedMeterFor(ctx, mp);
  const plz = /^\d{4}$/.test(plzOf(ctx, mp)) ? plzOf(ctx, mp) : '';
  const url = plz ? `${EEG_FINDER}find/${plz}?role=${hasPv ? 'teilen' : 'beziehen'}` : EEG_FINDER;
  return section('Energiegemeinschaft in der Nähe',
    hasPv ? 'In einer Energiegemeinschaft (EEG) verkaufst du deinen Überschuss an Nachbarn, meist besser als die übliche Einspeisevergütung, und die Nachbarn sparen bei den Netzkosten.'
      : 'In einer Energiegemeinschaft (EEG) kaufst du Strom von PV-Anlagen in der Nachbarschaft, oft günstiger als beim Lieferanten, und sparst zusätzlich bei den Netzkosten.',
    h('p', { class: 'panel-text', text: 'Die Plattform „Strom verbindet“ des Klima- und Energiefonds zeigt Gemeinschaften bei deiner Postleitzahl, mit Preis und Kosten für den Beitritt.' }),
    h('button', { class: 'btn', type: 'button', onclick: () => openExternal(url) }, icon('external'), plz ? `Gemeinschaften bei ${plz} suchen` : 'Gemeinschaften suchen'),
    h('p', { class: 'note', text: plz ? 'Öffnet die Seite im Browser. Netzblick gibt dabei nur die Postleitzahl im Link weiter.' : 'Öffnet die Seite im Browser.' }));
}

function pvTeaser(ctx, mp) {
  const hasPv = !!feedMeterFor(ctx, mp);
  return section(hasPv ? 'Lohnt sich ein Speicher?' : 'Lohnt sich eine PV-Anlage?',
    hasPv ? 'Mit deiner echten Einspeisung und deinem Verbrauch durchgerechnet: wie viel ein Speicher bringt und wann er sich bezahlt macht.'
      : 'Mit deinem echten Verbrauch und den Sonnendaten der EU für deine Region durchgerechnet, auf Wunsch mit Speicher.',
    h('button', { class: 'btn', type: 'button', onclick: () => ctx.goto('pv') }, icon('sun'), hasPv ? 'Speicher-Rechner öffnen' : 'PV-Rechner öffnen'));
}

/* ================================================================ Seite „PV-Rechner“ */
const PV_DEFAULTS = { kwp: 6, orientation: 'S', angle: 30, battery: 0, costKwp: 1400, costKwh: 500, feedCt: 5 };

/** Synthetischer Ertrag für die Demo (Browser erreicht PVGIS nicht): Sinusbogen je Tag, Jahreszeit, rund 1.150 kWh/kWp */
export function demoYield() {
  const arr = new Array(8760).fill(0);
  for (let i = 0; i < 8760; i++) {
    const doy = Math.floor(i / 24), hr = i % 24 + 1; // UTC → Ortszeit (Winter)
    const summer = Math.sin((2 * Math.PI * (doy - 80)) / 365);
    const len = 12 + 3.8 * summer, rise = 12.4 - len / 2;
    if (hr <= rise || hr >= rise + len) continue;
    const arc = Math.sin((Math.PI * (hr + 0.5 - rise)) / len);
    const sky = 0.45 + 0.4 * ((Math.sin(doy * 12.9898) * 43758.5453) % 1 + 1) % 1;
    arr[i] = Math.max(0, 0.82 * (0.62 + 0.38 * summer) * arc * sky);
  }
  const sum = yieldPerKwp(arr);
  return arr.map((v) => (v * 1150) / sum);
}

export function renderPv(body, ctx) {
  const { state } = ctx;
  const mp = chosenMeter(ctx);
  if (!mp) {
    body.append(section('Keine Verbrauchswerte', null, h('p', { class: 'panel-text', text: 'Für deine Zählpunkte gibt es keine Verbrauchswerte.' })));
    return;
  }
  const feedMp = feedMeterFor(ctx, mp);
  const hasPv = !!feedMp;
  body.append(h('p', { class: 'page-lead', text: hasPv
    ? 'Was ein Speicher an deiner PV-Anlage bringt, gerechnet mit deiner echten Einspeisung und deinem Verbrauch der letzten 12 Monate.'
    : 'Was eine PV-Anlage auf deinem Dach bringt, gerechnet mit deinem echten Verbrauch der letzten 12 Monate und den Sonnendaten der EU (PVGIS) für deine Region.' }));
  const list = consumptionMeters(state);
  if (list.length > 1) body.append(meterPicker(ctx, list, mp));

  const p = { ...PV_DEFAULTS, ...(hasPv ? { battery: 5 } : {}), ...(state.settings.pvCalc || {}) };
  if (hasPv && !(p.battery > 0)) p.battery = 5;
  if (!p.region) {
    p.region = regionFor(plzOf(ctx, mp)).name;
  }
  if (state.settings.pvCalc == null || state.settings.pvCalc.feedCt == null) {
    const cur = feedinPeriods(state.settings).slice(-1)[0];
    if (cur && cur.kind === 'fixed' && cur.ct != null) p.feedCt = cur.ct;
  }
  const field = (label, input, hint) => h('label', { class: 'field' }, h('span', { text: label }), input, hint ? h('small', { class: 'field-hint', text: hint }) : null);
  const numIn = (key, step = '0.1') => h('input', { class: 'input', type: 'number', inputmode: 'decimal', step, min: '0', value: p[key] == null ? '' : String(p[key]) });
  const ins = { kwp: numIn('kwp'), angle: numIn('angle', '1'), battery: numIn('battery', '0.5'), costKwp: numIn('costKwp', '10'), costKwh: numIn('costKwh', '10'), feedCt: numIn('feedCt', '0.1') };
  const regionSel = h('select', { class: 'input' }, ...REGION_NAMES.map((n) => h('option', { value: n, selected: n === p.region ? true : null }, n)));
  const orientSel = h('select', { class: 'input' }, ...ORIENTATIONS.map((o) => h('option', { value: o.id, selected: o.id === p.orientation ? true : null }, o.name)));
  const form = h('div', { class: 'form form--inline pv-form' },
    hasPv ? null : h('div', { class: 'field-row' }, field('Region', regionSel), field('Ausrichtung', orientSel)),
    hasPv ? null : h('div', { class: 'field-row' }, field('Anlage (kWp)', ins.kwp), field('Dachneigung (Grad)', ins.angle)),
    h('div', { class: 'field-row' }, field('Speicher (kWh nutzbar)', ins.battery, '0 = ohne Speicher'), field('Einspeisetarif (Cent pro kWh)', ins.feedCt)),
    h('div', { class: 'field-row' }, hasPv ? null : field('Kosten Anlage (Euro pro kWp)', ins.costKwp, 'inklusive Montage'), field('Kosten Speicher (Euro pro kWh)', ins.costKwh)),
    infoOnly(h('p', { class: 'hint', text: `Die Kosten sind grobe Annahmen für 2026 (Anlagen in Österreich meist 1.200 bis 2.000 Euro pro kWp). Trag am besten die Werte aus deinem Angebot ein.${hasPv ? '' : ' Die Region steht nur für die Sonnendaten; Netzblick schickt PVGIS die Mitte des Bundeslands, nicht deine Adresse.'}` })),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: () => run() }, 'Berechnen')));
  const out = h('div', { class: 'stack' });
  body.append(section(hasPv ? 'Dein Speicher' : 'Deine Anlage', null, form), out);

  const read = () => {
    const q = { ...p, region: regionSel.value, orientation: orientSel.value };
    for (const [k, el] of Object.entries(ins)) { const v = parseNum(el.value); if (v != null && v >= 0) q[k] = v; }
    q.kwp = Math.min(Math.max(q.kwp, 0.5), 100);
    q.angle = Math.min(Math.max(q.angle, 0), 90);
    q.battery = Math.min(q.battery, 100);
    if (hasPv && !(q.battery > 0)) q.battery = 5;
    return q;
  };
  let token = 0;
  async function run() {
    const q = read();
    state.settings.pvCalc = q;
    ctx.saveSettings();
    const my = ++token;
    out.textContent = '';
    const status = spinnerLine('Lade Viertelstundenwerte …');
    out.append(status);
    try {
      const data = await yearData(ctx, mp, 'consumption', (d, n) => { status.lastChild.textContent = `Lade Viertelstundenwerte: ${d} von ${n} Monaten …`; });
      if (!data.days) throw new Error('Für diesen Zählpunkt gibt es keine Viertelstundenwerte.');
      let feed = null, yieldArr = null;
      if (hasPv) {
        status.lastChild.textContent = 'Lade Einspeisung …';
        const f = await yearData(ctx, feedMp, 'feedin');
        feed = new Map(f.points.filter((x) => x.v != null).map((x) => [x.t.getTime(), x.v]));
      } else {
        status.lastChild.textContent = 'Lade Sonnendaten von PVGIS …';
        yieldArr = state.demo ? demoYield() : await loadPvYield(http, { region: regionByName(q.region), angle: q.angle, orientation: q.orientation });
      }
      await ctx.ensureSpot(data.from, data.to, [mp.id]);
      if (my !== token || !out.isConnected) return;
      out.textContent = '';
      out.append(...pvResults(ctx, mp, data, q, { feed, yieldArr }));
      fillIcons(out);
    } catch (e) {
      if (my !== token) return;
      out.textContent = '';
      out.append(h('p', { class: 'empty', text: e && e.message ? e.message : 'Die Berechnung ist fehlgeschlagen.' }),
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => run() }, 'Noch einmal versuchen'));
    }
  }
  if (state.settings.pvCalc) run();
}

/** Ergebnis: Kennzahlen, Speichergrößen im Vergleich, Monate */
function pvResults(ctx, mp, data, q, { feed, yieldArr }) {
  const base = costBase(ctx, mp, data);
  const scale = 365 / Math.max(1, data.days);
  const before = meterCost(data.points, base);
  const full = before.total != null;
  const costOf = (r) => (full ? r.total : r.withoutSupplier);
  const pvAt = yieldArr ? pvAtFrom(yieldArr) : null;
  const feedBefore = feed ? data.points.reduce((a, x) => a + (x.v != null ? feed.get(x.t.getTime()) || 0 : 0), 0) : 0;
  const calc = (battery) => {
    const sim = simulate(data.points, feed ? { battery, extraFeed: feed } : { pvAt, kwp: q.kwp, battery });
    const after = meterCost(sim.gridPoints, base);
    const saved = (costOf(before) - costOf(after)) * scale;
    const revenue = feed ? -((feedBefore - sim.feedKwh) * q.feedCt) / 100 * scale : (sim.feedKwh * q.feedCt) / 100 * scale;
    const invest = (feed ? 0 : q.kwp * q.costKwp) + battery * q.costKwh;
    return { battery, sim, saved, revenue, benefit: saved + revenue, invest, payback: paybackYears(invest, saved + revenue) };
  };
  const main = calc(q.battery);
  const s = main.sim;
  const outs = [];
  const tiles = feed ? [
    kpiTile('Weniger Strombezug', kwh(Math.round(s.fromBatteryKwh * scale)), 'im Jahr aus dem Speicher'),
    kpiTile('Ladezyklen', num(s.cycles * scale, 0), 'im Jahr'),
    kpiTile('Nutzen', euro(main.benefit), `im Jahr${feed ? ', abzüglich weniger Einspeiseerlös' : ''}`),
    kpiTile('Macht sich bezahlt', main.payback ? `${num(main.payback, 1)} Jahre` : 'nie', `bei ${euro(main.invest)} Kosten`),
  ] : [
    kpiTile('PV-Ertrag', kwh(Math.round(s.pvKwh * scale)), `${num(yieldPerKwp(yieldArr), 0)} kWh je kWp`),
    kpiTile('Selbst genutzt', pct(s.selfShare), `${kwh(Math.round(s.selfKwh * scale))} vom Ertrag`),
    kpiTile('Unabhängigkeit', pct(s.autarky), 'deines Verbrauchs vom Dach'),
    kpiTile('Nutzen', euro(main.benefit), `im Jahr: ${euro(main.saved)} gespart, ${euro(main.revenue)} Einspeisung`),
    kpiTile('Kosten', euro(main.invest), q.battery ? `davon Speicher ${euro(q.battery * q.costKwh)}` : 'ohne Speicher'),
    kpiTile('Macht sich bezahlt', main.payback ? `${num(main.payback, 1)} Jahre` : 'nie', main.payback && main.payback > 25 ? 'länger als die übliche Lebensdauer' : 'ohne Förderung, Wartung und Preisänderungen'),
  ];
  outs.push(section('Ergebnis', full ? null : 'Ohne Preis deines Lieferanten zählt nur, was du bei Netz und Abgaben sparst. Trag deinen Strompreis ein, dann stimmt die Ersparnis.', h('div', { class: 'kpis kpis--page' }, ...tiles),
    full ? null : h('button', { class: 'pill pill--link', type: 'button', onclick: () => ctx.goto('tariff') }, 'Strompreis eintragen')));

  // Speichergrößen
  const sizes = [...new Set([0, 5, 10, 15, q.battery].map((x) => Math.round(x * 2) / 2))].sort((a, b) => a - b).filter((x) => !(feed && x === 0));
  const results = sizes.map((b) => (b === q.battery ? main : calc(b)));
  const noBat = feed ? null : results.find((r) => r.battery === 0);
  outs.push(section(feed ? 'Speichergrößen' : 'Mit und ohne Speicher', feed ? 'Was größere oder kleinere Speicher an deiner Anlage bringen.' : 'Ein Speicher erhöht den Eigenverbrauch, kostet aber extra. Die letzte Spalte zeigt, wann sich der Speicher allein bezahlt macht.',
    h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col', text: 'Speicher' }),
        h('th', { scope: 'col', class: 'num', text: feed ? 'weniger Bezug' : 'Unabhängigkeit' }),
        h('th', { scope: 'col', class: 'num', text: 'Nutzen/Jahr' }),
        h('th', { scope: 'col', class: 'num', text: feed ? 'bezahlt in' : 'Speicher bezahlt in' }))),
      h('tbody', {}, ...results.map((r) => {
        const extra = noBat && r.battery > 0 ? paybackYears(r.battery * q.costKwh, r.benefit - noBat.benefit) : r.payback;
        return h('tr', { class: r.battery === q.battery ? 'is-mine' : '' },
          h('td', { text: r.battery ? `${num(r.battery, r.battery % 1 ? 1 : 0)} kWh` : 'ohne' }),
          h('td', { class: 'num', text: feed ? kwh(Math.round(r.sim.fromBatteryKwh * scale)) : pct(r.sim.autarky) }),
          h('td', { class: 'num', text: euro(r.benefit) }),
          h('td', { class: 'num', text: r.battery === 0 && !feed ? '–' : extra ? `${num(extra, 1)} J.` : 'nie' }));
      }))))));

  // Monate
  if (!feed) {
    const months = new Map();
    data.points.forEach((x, i) => {
      if (x.v == null) return;
      const k = `${x.t.getFullYear()}-${x.t.getMonth()}`;
      if (!months.has(k)) months.set(k, { start: new Date(x.t.getFullYear(), x.t.getMonth(), 1), load: 0, pv: 0, grid: 0, n: 0 });
      const m = months.get(k);
      m.n++;
      m.days = m.n / 96;
      m.load += x.v;
      m.pv += pvAt(x.t) * q.kwp;
      m.grid += s.gridPoints[i].v || 0;
    });
    const arr = [...months.values()].filter((m) => m.days >= 15);
    const chart = h('div', { class: 'chart chart--small', role: 'img', 'aria-label': 'Verbrauch, PV-Ertrag und Bezug aus dem Netz je Monat' });
    const T0 = charts.tokens();
    const legend = h('div', { class: 'legend legend--static' }, ...[['Verbrauch', T0.s[0]], ['PV-Ertrag', T0.s[2] || T0.s[1]], ['aus dem Netz', T0.older]].map(([n, c]) => h('span', { class: 'lg' }, h('span', { class: 'lg-key', style: `background:${c}` }), n)));
    outs.push(section('Monat für Monat', 'Dein Verbrauch, was die Anlage erzeugt und was du noch aus dem Netz brauchst.', legend, chart));
    requestAnimationFrame(() => {
      const T = charts.tokens();
      charts.render(chart, charts.monthBarsOption(T, {
        axis: arr.map((m) => m.start), unit: 'kWh',
        series: [
          { name: 'Verbrauch', color: T.s[0], data: arr.map((m) => Math.round(m.load)) },
          { name: 'PV-Ertrag', color: T.s[2] || T.s[1], data: arr.map((m) => Math.round(m.pv)) },
          { name: 'aus dem Netz', color: T.older, data: arr.map((m) => Math.round(m.grid)) },
        ],
      }));
    });
  }
  outs.push(infoOnly(h('p', { class: 'note', text: feed
    ? `Annahmen: Speicher lädt nur aus der Einspeisung und entlädt nur in den Bezug, höchstens mit halber Kapazität je Stunde, 95 % Wirkungsgrad je Richtung. Strompreise wie in den letzten 12 Monaten, Einspeisetarif ${num(q.feedCt, 1)} ct. Ohne Förderung, Wartung und Alterung.`
    : `Annahmen: Sonnendaten von PVGIS (Mittel 2020 bis 2023, 14 % Systemverluste) für ${q.region}, ${ORIENTATIONS.find((x) => x.id === q.orientation).name}, ${num(q.angle, 0)}° Neigung. Speicher höchstens halbe Kapazität je Stunde, 95 % Wirkungsgrad je Richtung. Strompreise wie in den letzten 12 Monaten, Einspeisetarif ${num(q.feedCt, 1)} ct. Ohne Förderung, Wartung und Alterung.` })));
  if (!feed) outs.push(h('p', { class: 'source' }, 'Sonnendaten: ', h('button', { class: 'link-btn', type: 'button', onclick: () => openExternal(PVGIS_SOURCE.url) }, PVGIS_SOURCE.name)));
  return outs;
}


/* ---- Neukundentarife aller Lieferanten im Netzgebiet (Tarifliste) */
function catalogBox(ctx, mp, data, base, mine) {
  const box = h('div', { class: 'cat-compare' }, spinnerLine('Lade die Tarife aller Lieferanten …'));
  const operator = ctx.state.settings.operator || 'burgenland';
  (async () => {
    const catalog = await loadCatalog(http);
    const offers = offersFor(catalog, operator);
    const rows = [];
    for (let i = 0; i < offers.length; i++) {
      const t = offers[i];
      const cur = periodAt(t, new Date()) || t.periods[t.periods.length - 1];
      // variable Tarife (Monatspreis): mit den Preisen der Zeit; sonst der heutige Neukundenpreis fürs ganze Jahr
      const c = (t.kind === 'variable' || t.kind === 'zones') && t.periods.length > 1
        ? supplierYearCost(data.points, base, null, data.days, { supplierAt: timelineOf(t) })
        : supplierYearCost(data.points, base, supplierOf(t, cur), data.days);
      // Neukundenrabatt: was du im ersten Jahr zahlst; der Preis danach steht darunter
      const first = c ? firstYearCost(t, cur, c, (sup) => supplierYearCost(data.points, base, sup, data.days)) : null;
      if (c && c.missingKwh < c.kwh * 0.05) rows.push({ t, cur, cost: first || c, later: first ? c : null });
      if (i % 8 === 7) await new Promise((r) => setTimeout(r, 0));
      if (!box.isConnected) return;
    }
    rows.sort((a, b) => a.cost.total - b.cost.total);
    box.textContent = '';
    if (!rows.length) { box.append(h('p', { class: 'empty', text: 'Für dein Netzgebiet kennt die Tarifliste gerade keine Tarife.' })); return; }
    const shown = 8;
    const row = (r) => h('tr', {},
      h('td', {}, h('b', { text: r.t.supplierName }), ` ${r.t.name}`, h('br'),
        h('span', { class: 'win-sub', text: `${priceText(r.t, r.cur, num)}${(r.t.kind === 'variable' || r.t.kind === 'zones') && r.t.periods.length > 1 ? ', Monatspreise der letzten 12 Monate' : ''}${r.later ? `. Ab dem 2. Jahr ${euro(r.later.total)} im Jahr` : ''}${r.t.note ? `. ${r.t.note}` : ''}` })),
      h('td', { class: 'num', text: euro(r.cost.total) }),
      mine ? h('td', { class: `num ${r.cost.total < mine.total ? 'is-better' : 'is-worse'}`, text: signedEuro(r.cost.total - mine.total) }) : null);
    const tbody = h('tbody', {}, ...rows.slice(0, shown).map(row));
    const more = rows.length > shown ? h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: (e) => { tbody.append(...rows.slice(shown).map(row)); e.currentTarget.remove(); } }, `Alle ${rows.length} Tarife zeigen`) : null;
    box.append(...[
      h('h3', { class: 'sub-head', text: `Neukundentarife in deinem Netz (${rows.length})` }),
      h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl tbl--tariffs' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Lieferant und Tarif' }), h('th', { scope: 'col', class: 'num', text: '1. Jahr' }), mine ? h('th', { scope: 'col', class: 'num', text: 'zu deinem' }) : null)),
        tbody)),
      more,
      h('p', { class: 'note', text: `Preise der Lieferanten, Stand ${catalog.updated ? dateNum(new Date(catalog.updated)) : '–'}, gelesen von deren Seiten und Preisblättern (Netzblick-Tarifcrawler), ohne Gewähr. Neukundenrabatte und Gratistage sind fürs erste Jahr eingerechnet, Bindungen nicht.` }),
    ].filter(Boolean)); // ohne „Alle zeigen“ bei wenigen Tarifen kein leerer Eintrag
  })().catch((e) => {
    box.textContent = '';
    box.append(h('p', { class: 'empty', text: e && e.message ? e.message : 'Die Tarifliste ist gerade nicht erreichbar.' }));
  });
  return box;
}
