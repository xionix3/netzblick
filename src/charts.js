// Diagramme (ECharts, nur benötigte Module → kleines Bundle)
import * as echarts from 'echarts/core';
import { BarChart, LineChart, HeatmapChart, PieChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, VisualMapComponent, CalendarComponent, MarkPointComponent, MarkLineComponent, DataZoomComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { num, time, dateLong, dateShort, dateNum, WEEKDAYS_SHORT, MONTHS_SHORT, MONTHS_LONG, isoDate } from './format.js';
import { STATUS_LABEL } from './model.js';
import { textScale } from './schrift.js';

echarts.use([BarChart, LineChart, HeatmapChart, PieChart, GridComponent, TooltipComponent, VisualMapComponent, CalendarComponent, MarkPointComponent, MarkLineComponent, DataZoomComponent, CanvasRenderer]);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Farb- und Schrift-Tokens aus dem CSS lesen (hell/dunkel) */
export function tokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  return {
    surface: v('--surface'), ink: v('--ink'), ink2: v('--ink-2'), muted: v('--muted'), line: v('--line'), axis: v('--axis'),
    s: [v('--series-1'), v('--series-2'), v('--series-3'), v('--series-4')],
    compare: v('--compare'), older: v('--older'),
    seq: v('--seq').split(',').map((x) => x.trim()),
    div: v('--div').split(',').map((x) => x.trim()),
    divBar: v('--div-bar').split(',').map((x) => x.trim()),
    font: v('--font-ui') || 'sans-serif',
  };
}

const hosts = new WeakMap();
const live = new Set();

/**
 * Tooltip und Achsenzeiger ausblenden. Auf dem Handy bleibt ein angetippter Tooltip sonst stehen, bis man wieder
 * ins Diagramm tippt, und ein ausgeblendetes Diagramm behält ihn beim nächsten Anzeigen.
 */
export function hideTips(except = null) {
  for (const c of live) {
    if (c === except) continue;
    if (c.isDisposed()) { live.delete(c); continue; }
    c.dispatchAction({ type: 'hideTip' });
    c.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' });
  }
}

function chartAt(node) {
  for (let n = node; n && n !== document.body; n = n.parentElement) { const c = hosts.get(n); if (c) return c; }
  return null;
}

if (typeof document !== 'undefined') {
  // Tippen oder Klicken außerhalb eines Diagramms, Scrollen, Wegschalten: alle Tooltips weg
  document.addEventListener('pointerdown', (e) => { if (live.size) hideTips(chartAt(e.target)); }, true);
  window.addEventListener('scroll', () => { if (live.size) hideTips(); }, { passive: true, capture: true });
  window.addEventListener('blur', () => hideTips());
  document.addEventListener('visibilitychange', () => { if (document.hidden) hideTips(); });
}
const ro = typeof ResizeObserver !== 'undefined'
  ? new ResizeObserver((entries) => entries.forEach((e) => { const c = hosts.get(e.target); if (c && !c.isDisposed()) c.resize(); }))
  : null;

export function render(el, option) {
  let c = hosts.get(el);
  if (!c) {
    c = echarts.init(el, null, { renderer: 'canvas' });
    hosts.set(el, c);
    live.add(c);
    el.addEventListener('mouseleave', () => hideTips());
    if (ro) ro.observe(el);
    // Doppelklick setzt den Zoom zurück
    c.getZr().on('dblclick', () => {
      const dz = c.getOption().dataZoom;
      if (dz && dz.length) c.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
    });
    el.addEventListener('wheel', (e) => wheelZoom(c, el, e), { passive: false });
  }
  hideTips();
  c.setOption(option, true);
  c.off('datazoom');
  const relabel = relabelers.get(option);
  const count = option.xAxis && option.xAxis.data ? option.xAxis.data.length : 0;
  if (relabel && option.dataZoom && count) {
    let last = count;
    c.on('datazoom', () => {
      const dz = (c.getOption().dataZoom || [])[0];
      if (!dz) return;
      const span = Math.max(2, Math.round(((dz.end - dz.start) / 100) * count));
      if (Math.abs(span - last) < Math.max(2, last * 0.05)) return;
      last = span;
      c.setOption({ xAxis: { axisLabel: relabel(span) } });
    });
  }
  return c;
}

/* ------------------------------------------------------------ Zoomen */
// Regler unter dem Diagramm (Maus und Touch). Dazu mit Maus/Touchpad: Strg + Mausrad oder zwei Finger spreizen zoomt,
// Umschalt + Mausrad oder seitlich wischen verschiebt, Doppelklick setzt zurück. Das normale Mausrad scrollt weiter die Seite
// (ECharts' eigener „inside“-Zoom würde es abfangen, darum eigene Behandlung in wheelZoom()).

function rgba(hex, a) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex).trim());
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : hex;
}

/** Strg + Rad zoomt um den Mauszeiger, Umschalt + Rad bzw. seitliches Wischen verschiebt; sonst nichts tun (Seite scrollt) */
function wheelZoom(c, el, e) {
  const opt = c.getOption();
  const dz = opt.dataZoom && opt.dataZoom[0];
  if (!dz) return;
  const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
  if (!e.ctrlKey && !e.shiftKey && !sideways) return;
  e.preventDefault();
  const count = (opt.xAxis && opt.xAxis[0] && opt.xAxis[0].data ? opt.xAxis[0].data.length : 0) || 1;
  const minWidth = Math.min(100, ((dz.minValueSpan || 4) / count) * 100);
  let start = dz.start, end = dz.end;
  const width = end - start;
  if (e.ctrlKey) {
    const rect = el.getBoundingClientRect();
    const idx = c.convertFromPixel({ xAxisIndex: 0 }, e.clientX - rect.left);
    const p = Number.isFinite(idx) ? Math.min(100, Math.max(0, (idx / Math.max(1, count - 1)) * 100)) : start + width / 2;
    const factor = Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.002))));
    const w = Math.min(100, Math.max(minWidth, width * factor));
    start = p - ((p - start) * w) / width;
    end = start + w;
  } else {
    const d = sideways ? e.deltaX : e.deltaY;
    const shift = (width * Math.max(-1, Math.min(1, d * (e.deltaMode === 1 ? 0.05 : 0.002)))) / 2;
    start += shift;
    end += shift;
  }
  if (start < 0) { end -= start; start = 0; }
  if (end > 100) { start -= end - 100; end = 100; }
  c.dispatchAction({ type: 'dataZoom', start: Math.max(0, start), end: Math.min(100, end) });
}

/** Zeitachse zoombar machen, sobald es viele Werte sind. Ändert und liefert option. */
export function zoomable(option, T, count, { min = 48 } = {}) {
  if (count <= min) return option;
  const span = Math.min(12, Math.max(4, Math.round(count / 40)));
  option.dataZoom = [
    {
      type: 'slider', xAxisIndex: 0, filterMode: 'none', minValueSpan: span,
      height: 22, bottom: 4, left: 44, right: 18,
      showDetail: false, brushSelect: false, throttle: 60,
      borderColor: T.line, borderRadius: 6, backgroundColor: 'transparent',
      fillerColor: rgba(T.s[0], 0.12),
      dataBackground: { lineStyle: { color: T.axis, width: 1, opacity: 0.6 }, areaStyle: { color: T.line, opacity: 0.6 } },
      selectedDataBackground: { lineStyle: { color: T.s[0], width: 1, opacity: 0.8 }, areaStyle: { color: T.s[0], opacity: 0.18 } },
      handleSize: '120%', handleStyle: { color: T.surface, borderColor: T.axis, borderWidth: 1 },
      moveHandleSize: 6, moveHandleStyle: { color: T.axis, opacity: 0.5 },
      emphasis: { handleStyle: { borderColor: T.s[0] }, moveHandleStyle: { color: T.s[0], opacity: 0.8 } },
      textStyle: { color: T.muted },
    },
  ];
  option.grid = { ...option.grid, bottom: 38 };
  return option;
}

export function dispose(el) {
  const c = hosts.get(el);
  if (!c) return;
  live.delete(c);
  hosts.delete(el);
  if (ro) ro.unobserve(el);
  if (c.isDisposed()) return;
  // Lange Reihen zeichnet zrender über mehrere Bilder verteilt. Ein Schritt, der noch aussteht, liefe nach dispose()
  // ins Leere („Cannot read properties of null (reading 'layerStack')“). Mit einer neuen Kennung bricht er vorher ab.
  try { const painter = c.getZr().painter; if (painter) painter._redrawId = NaN; } catch { /* anderer Aufbau: dann wie bisher */ }
  c.dispose();
}

function baseTooltip(T, extra = {}) {
  return {
    trigger: 'axis',
    confine: true,
    backgroundColor: T.surface,
    borderColor: T.line,
    borderWidth: 1,
    padding: [8, 10],
    textStyle: { color: T.ink, fontFamily: T.font, fontSize: 13 }, // normaler Text, wächst von selbst
    extraCssText: 'box-shadow:0 6px 24px rgba(0,0,0,.14);border-radius:10px;',
    ...extra,
  };
}

/** Beschriftungen wachsen mit der Schriftgröße des Geräts, bis zum Eineinhalbfachen */
const px = (n) => Math.round(n * Math.min(1.5, Math.max(1, textScale())));
const row = (color, value, label, dashed) =>
  `<div class="tt-row"><span class="tt-key${dashed ? ' tt-key--cmp' : ''}" style="background:${color}"></span><b>${esc(value)}</b><span>${esc(label)}</span></div>`;

/** So viele Nachkommastellen, wie die Zahl braucht: 0 · 0,5 · 1 · 1,5. Mindestens drei Stellen breit, sonst hat die Einheit darüber keinen Platz. */
const tick = (x) => num(x, [0, 1, 2].find((d) => Math.abs(x - Number(x.toFixed(d))) < 1e-9) ?? 2).padStart(3, '\u2007');

/** Oberes Ende einer Achse auf einem ganzen Schritt. Rechnet wie ECharts, sonst steht oben eine krumme Zahl. */
export function roundTop(max) {
  if (!(max > 0) || !Number.isFinite(max)) return undefined;
  const nice = (x) => { const e = 10 ** Math.floor(Math.log10(x)), f = x / e; return (f < 1.5 ? 1 : f < 2.5 ? 2 : f < 4 ? 3 : f < 7 ? 5 : 10) * e; };
  const step = nice(max / 4);
  for (let k = Math.ceil(max / step), end = k + 8; k < end; k++) {
    const n = (k * step) / nice((k * step) / 4);
    if (Math.abs(n - Math.round(n)) < 1e-6) return k * step;
  }
  return Math.ceil(max);
}

function yAxis(T, unit) {
  return {
    type: 'value',
    name: unit,
    nameLocation: 'end',
    nameGap: 10,
    nameTextStyle: { color: T.muted, fontFamily: T.font, fontSize: px(11), align: 'left', padding: [0, 0, 0, px(-28)] },
    splitNumber: 4,
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { lineStyle: { color: T.line, width: 1 } },
    axisLabel: { color: T.muted, fontFamily: T.font, fontSize: px(11), formatter: tick },
  };
}

/** Beschriftung einer Kategorie-Achse je nach Bucket */
// Beschriftung der Zeitachse. Datum aus dem Kategoriewert (Zeitstempel), nicht aus dem Index:
// beim Zoomen zählt ECharts den Index ab dem sichtbaren Ausschnitt.
// span = Anzahl sichtbarer Werte (beim Zoomen kleiner als axis.length)
const dateOf = (v) => new Date(Number(v));
const midnight = (d) => d.getHours() === 0 && d.getMinutes() === 0;
function axisLabelFor(bucket, axis, days, span = axis.length) {
  const zoomed = span < axis.length;
  if (bucket === 'quarter') {
    const visDays = span / 96;
    if (!zoomed) {
      const multiDay = days > 1;
      const long = days > 7; // Monat in Viertelstunden: jede Woche ein Datum
      return {
        interval: (_, v) => {
          const d = dateOf(v);
          if (long) return midnight(d) && (d.getDate() - 1) % 7 === 0;
          if (multiDay) return midnight(d);
          return d.getMinutes() === 0 && d.getHours() % 6 === 0;
        },
        formatter: (v) => {
          const d = dateOf(v);
          return long ? `${d.getDate()}.${d.getMonth() + 1}.` : multiDay ? WEEKDAYS_SHORT[(d.getDay() + 6) % 7] : time(d);
        },
      };
    }
    // Gezoomt: Abstände nach sichtbarer Spanne, an Tagesgrenzen immer das Datum
    const hours = visDays > 14 ? 0 : visDays > 4 ? 24 : visDays > 2 ? 12 : visDays > 1 ? 6 : visDays > 0.5 ? 3 : 1;
    const everyDays = visDays > 28 ? 7 : visDays > 14 ? 2 : 1;
    return {
      interval: (_, v) => {
        const d = dateOf(v);
        if (hours === 0 || hours === 24) return midnight(d) && (d.getDate() - 1) % everyDays === 0;
        return d.getMinutes() === 0 && d.getHours() % hours === 0;
      },
      formatter: (v) => {
        const d = dateOf(v);
        if (midnight(d)) return visDays > 4 ? `${d.getDate()}.${d.getMonth() + 1}.` : `${WEEKDAYS_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}.`;
        return time(d);
      },
    };
  }
  if (bucket === 'day') {
    const step = span > 120 ? 30 : span > 40 ? 14 : span > 14 ? 7 : 1;
    const first = axis.length ? axis[0].getTime() : 0;
    const idx = (v) => Math.round((Number(v) - first) / 86400000);
    return {
      interval: (_, v) => (span <= 14 ? true : idx(v) % step === 0),
      formatter: (v) => {
        const d = dateOf(v);
        return axis.length <= 7 ? WEEKDAYS_SHORT[(d.getDay() + 6) % 7] : axis.length <= 31 ? String(d.getDate()) : dateShort(d);
      },
    };
  }
  if (bucket === 'month') {
    const step = span <= 12 ? 1 : span <= 48 ? 3 : 6;
    return {
      interval: (_, v) => { const d = dateOf(v); return step === 1 || d.getMonth() % step === 0; },
      formatter: (v) => { const d = dateOf(v); return axis.length <= 12 ? MONTHS_SHORT[d.getMonth()] : `${MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; },
    };
  }
  return { interval: 0, formatter: (v) => { const d = dateOf(v); return axis.length > 6 ? `’${String(d.getFullYear()).slice(2)}` : String(d.getFullYear()); } };
}

/** Beschriftung neu berechnen, wenn gezoomt wird (render() ruft das bei „datazoom“ auf) */
const relabelers = new WeakMap();

export function bucketLabel(bucket, d) {
  if (bucket === 'quarter') return `${dateLong(d)}, ${time(d)}–${time(new Date(d.getTime() + 900000))}`;
  if (bucket === 'hour') return `${dateLong(d)}, ${time(d)}–${time(new Date(d.getTime() + 3600000))}`;
  if (bucket === 'day') return dateLong(d);
  if (bucket === 'month') return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
  return String(d.getFullYear());
}

/** Welche Darstellung „automatisch“ bedeutet */
export function autoChartType(bucket) {
  return bucket === 'quarter' ? 'area' : 'bar';
}

/**
 * Hauptdiagramm.
 * cfg: {bucket, axis:[Date], days, type:'bar'|'line'|'area',
 *       series:[{name, color, data:[{v,s}]}], compare:{name, data:[number|null], axis:[Date]}|null}
 * Balken und Flächen stapeln mehrere Zählpunkte (Summe), Linien zeigen sie einzeln (Vergleich).
 */
export function mainOption(T, cfg) {
  const { bucket, axis, series, compare } = cfg;
  const type = cfg.type || autoChartType(bucket);
  const power = bucket === 'quarter';
  const factor = power ? 4 : 1; // kWh je Viertelstunde → kW
  const unit = power ? 'kW' : 'kWh';
  const multi = series.length > 1;
  const stacked = multi && type !== 'line';
  const continuous = type !== 'bar';
  // Blass nur bei Tages-/Viertelstundenwerten; ein Ersatzwert soll keinen ganzen Monat einfärben
  const est = (s) => (bucket === 'day' || bucket === 'quarter') && s && s !== 'W';
  const fewPoints = axis.length <= 31;
  const out = [];

  if (compare) {
    out.push({
      name: compare.name,
      type: 'line',
      data: compare.data.map((v) => (v == null ? null : v * factor)),
      step: continuous ? false : 'middle',
      showSymbol: false,
      lineStyle: { color: T.compare, width: 1.5, type: continuous ? [4, 3] : 'solid' },
      itemStyle: { color: T.compare },
      z: 1,
      silent: true,
      animation: false,
    });
  }
  series.forEach((s, si) => {
    if (continuous) {
      out.push({
        name: s.name,
        type: 'line',
        stack: stacked ? 'sum' : undefined,
        data: s.data.map((p) => (p.v == null ? null : p.v * factor)),
        showSymbol: !power && fewPoints,
        symbol: 'circle',
        symbolSize: 8,
        smooth: power ? false : 0.2,
        lineStyle: { color: s.color, width: 2, join: 'round', cap: 'round' },
        itemStyle: { color: s.color, borderColor: T.surface, borderWidth: 2 },
        areaStyle: type === 'area' ? { color: s.color, opacity: stacked ? 0.3 : 0.14 } : undefined,
        emphasis: { disabled: true },
        z: 3 + si,
        connectNulls: false,
      });
    } else {
      out.push({
        name: s.name,
        type: 'bar',
        stack: stacked ? 'sum' : undefined,
        barMaxWidth: 24,
        barCategoryGap: axis.length > 60 ? '12%' : axis.length > 20 ? '28%' : '40%',
        data: s.data.map((p) => ({
          value: p.v == null ? null : p.v * factor,
          itemStyle: {
            color: s.color,
            opacity: est(p.s) ? 0.45 : 1,
            borderRadius: axis.length > 120 ? 0 : stacked ? (si === series.length - 1 ? [4, 4, 0, 0] : 0) : [4, 4, 0, 0],
            borderColor: stacked ? T.surface : undefined,
            borderWidth: stacked ? 1 : 0,
          },
        })),
        emphasis: { itemStyle: { opacity: 0.85 } },
        z: 3,
      });
    }
  });

  const fmtVal = (v) => (v == null ? '–' : `${num(v, power && v < 10 ? 2 : undefined)} ${unit}`);
  const option = {
    animationDuration: 450,
    animationEasing: 'cubicOut',
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 10, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: continuous
        ? { type: 'line', lineStyle: { color: T.axis, width: 1 }, snap: true }
        : { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.5 } },
      formatter: (params) => {
        const i = params[0].dataIndex;
        const d = axis[i];
        let html = `<div class="tt-title">${esc(bucketLabel(bucket, d))}</div>`;
        let sum = 0, any = false;
        series.forEach((s) => {
          const p = s.data[i];
          if (p.v != null) { sum += p.v; any = true; }
          html += row(s.color, fmtVal(p.v == null ? null : p.v * factor), s.name + (est(p.s) ? ` (${STATUS_LABEL[p.s]})` : ''));
        });
        if (multi && any) html += row('transparent', fmtVal(sum * factor), 'zusammen');
        if (power && any) html += `<div class="tt-sub">${num(sum, 3)} kWh in 15 Minuten</div>`;
        if (compare) {
          const cv = compare.data[i];
          const cd = compare.axis[i];
          html += row(T.compare, fmtVal(cv == null ? null : cv * factor), cd ? bucketLabel(bucket, cd) : compare.name, true);
        }
        return html;
      },
    }),
    xAxis: {
      type: 'category',
      data: axis.map((d) => d.getTime()),
      boundaryGap: !continuous,
      axisLine: { lineStyle: { color: T.axis } },
      axisTick: { show: false },
      axisLabel: { color: T.muted, fontFamily: T.font, fontSize: px(11), hideOverlap: true, ...axisLabelFor(bucket, axis, cfg.days) },
    },
    yAxis: yAxis(T, unit),
    series: out,
  };
  relabelers.set(option, (span) => axisLabelFor(bucket, axis, cfg.days, span));
  return option;
}

/** Heller Rand um Beschriftungen, die über Säulen oder Linien stehen können */
const halo = (T) => ({ textBorderColor: T.surface, textBorderWidth: 3 });

/**
 * Marke für den höchsten ('max') oder niedrigsten ('min') Wert. Liegt er ganz am Rand des Diagramms,
 * steht der Text nach innen, sonst wird er abgeschnitten. vals: Werte in der Reihenfolge der Achse
 */
export function extremeMark(type, vals, extra = {}) {
  const sign = type === 'min' ? -1 : 1;
  const i = vals.reduce((a, v, k) => (v != null && (a < 0 || v * sign > vals[a] * sign) ? k : a), -1);
  const at = i >= 0 && vals.length > 1 ? i / (vals.length - 1) : 0.5;
  const label = at > 0.97 ? { align: 'right', offset: [10, 0] } : at < 0.03 ? { align: 'left', offset: [8, 0] } : null;
  return { type, ...extra, ...(label ? { label } : {}) };
}

/**
 * Leistungsansicht: Viertelstunden-Leistung (bucket 'quarter') oder Monatsspitzen (bucket 'month') in kW,
 * je Zählpunkt einzeln (der Leistungspreis gilt je Zählpunkt), mit Grenzlinie und markierter Spitze.
 * cfg: {bucket, axis:[Date], days, series:[{name, color, data:[{v: kW|null, s, t?}]}], limit: kW|null}
 */
export function powerOption(T, cfg) {
  const { bucket, axis, series, limit } = cfg;
  const months = bucket === 'month';
  const single = series.length === 1;
  // Nur die höchste Spitze beschriften, sonst überlappen die Marken mehrerer Zählpunkte
  const maxOf = (s) => s.data.reduce((a, p) => (p.v != null && p.v > a ? p.v : a), -Infinity);
  const top = series.reduce((bi, s, i) => (maxOf(s) > maxOf(series[bi]) ? i : bi), 0);
  const out = series.map((s, si) => {
    const base = {
      name: s.name,
      z: 3 + si,
      data: s.data.map((p) => (p.v == null ? null : p.v)),
      markPoint: {
        symbol: 'circle',
        symbolSize: 9,
        itemStyle: { color: s.color, borderColor: T.surface, borderWidth: 2 },
        label: { show: true, position: 'top', distance: 6, color: T.ink, ...halo(T), fontFamily: T.font, fontSize: px(12), fontWeight: 600, formatter: (p) => `${num(p.value, 1)} kW` },
        data: si !== top ? [] : [months ? { type: 'max' } : extremeMark('max', s.data.map((p) => p.v))],
        animation: false,
      },
    };
    if (months) {
      return {
        ...base,
        type: 'bar',
        barMaxWidth: 18,
        barGap: '12%',
        barCategoryGap: axis.length > 24 ? '20%' : '36%',
        itemStyle: { color: s.color, borderRadius: [4, 4, 0, 0] },
        emphasis: { itemStyle: { opacity: 0.85 } },
      };
    }
    return {
      ...base,
      type: 'line',
      showSymbol: false,
      smooth: false,
      connectNulls: false,
      lineStyle: { color: s.color, width: single ? 1.5 : 1.25, join: 'round' },
      itemStyle: { color: s.color },
      areaStyle: single ? { color: s.color, opacity: 0.14 } : undefined,
      emphasis: { disabled: true },
    };
  });
  if (limit != null && out.length) {
    // Beschriftung auf die Seite, auf der nichts über die Linie ragt; sonst hält der Rand sie lesbar
    const n = axis.length, edge = Math.ceil(n * 0.12);
    const over = (from, to) => series.some((s) => s.data.slice(from, to).some((p) => p.v != null && p.v > limit));
    const left = over(n - edge, n) && !over(0, edge);
    out[0].markLine = {
      silent: true,
      symbol: 'none',
      animation: false,
      lineStyle: { color: T.ink2, width: 1.5, type: [6, 4] },
      label: { show: true, position: left ? 'insideStartTop' : 'insideEndTop', color: T.ink2, ...halo(T), fontFamily: T.font, fontSize: px(11), fontWeight: 600, formatter: `${num(limit, 0)} kW` },
      data: [{ yAxis: limit }],
    };
  }
  const y = yAxis(T, 'kW');
  if (limit != null) y.max = (v) => roundTop(Math.max(v.max, limit) * 1.12);
  const option = {
    animationDuration: 450,
    animationEasing: 'cubicOut',
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 16, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: months
        ? { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.5 } }
        : { type: 'line', lineStyle: { color: T.axis, width: 1 }, snap: true },
      formatter: (params) => {
        const i = params[0].dataIndex;
        let html = `<div class="tt-title">${esc(months ? `Höchste Viertelstunde ${MONTHS_LONG[axis[i].getMonth()]} ${axis[i].getFullYear()}` : bucketLabel('quarter', axis[i]))}</div>`;
        series.forEach((s) => {
          const p = s.data[i];
          const when = months && p.t ? `${dateNum(p.t)}, ${time(p.t)} Uhr` : '';
          html += row(s.color, p.v == null ? '–' : `${num(p.v, 2)} kW`, [single ? '' : s.name, when].filter(Boolean).join(', ') || (months ? '' : 'mittlere Leistung'));
          if (limit != null && p.v != null && p.v > limit) html += `<div class="tt-sub">${esc(single ? '' : s.name + ': ')}${num(p.v - limit, 2)} kW über ${num(limit, 0)} kW</div>`;
        });
        return html;
      },
    }),
    xAxis: {
      type: 'category',
      data: axis.map((d) => d.getTime()),
      boundaryGap: months,
      axisLine: { lineStyle: { color: T.axis } },
      axisTick: { show: false },
      axisLabel: { color: T.muted, fontFamily: T.font, fontSize: px(11), hideOverlap: true, ...axisLabelFor(months ? 'month' : 'quarter', axis, cfg.days) },
    },
    yAxis: y,
    series: out,
  };
  relabelers.set(option, (span) => axisLabelFor(months ? 'month' : 'quarter', axis, cfg.days, span));
  return option;
}

/**
 * Energiepreis im dynamischen Tarif (brutto, Cent/kWh) für heute und morgen als Treppenlinie.
 * cfg: {pts: [{t: Date, v: ct brutto, spot: ct netto}], step (ms), now: Date}
 */
export function spotOption(T, cfg) {
  const { pts, step, now } = cfg;
  const axis = pts.map((p) => p.t);
  const nowIdx = pts.findIndex((p) => p.t <= now && now < new Date(p.t.getTime() + step));
  const dayName = (d) => {
    const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - t0) / 86400000);
    return diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : WEEKDAYS_SHORT[(d.getDay() + 6) % 7];
  };
  return {
    animationDuration: 400,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 12, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'line', lineStyle: { color: T.axis, width: 1 } },
      formatter: (params) => {
        const p = pts[params[0].dataIndex];
        const end = new Date(p.t.getTime() + step);
        return `<div class="tt-title">${esc(`${dayName(p.t)}, ${time(p.t)}–${time(end)} Uhr`)}</div>` +
          row(T.s[0], `${num(p.v, 2)} ct/kWh`, 'dein Energiepreis') +
          `<div class="tt-sub">Börse ${num(p.spot, 2)} ct netto</div>`;
      },
    }),
    xAxis: {
      type: 'category',
      data: axis.map((d) => d.getTime()),
      boundaryGap: false,
      axisLine: { lineStyle: { color: T.axis } },
      axisTick: { show: false },
      axisLabel: {
        color: T.muted, fontFamily: T.font, fontSize: px(11), hideOverlap: true,
        interval: (i) => { const d = axis[i]; return !!d && d.getMinutes() === 0 && d.getHours() % 6 === 0; },
        formatter: (_, i) => { const d = axis[i]; return d.getHours() === 0 ? dayName(d) : `${d.getHours()} Uhr`; },
      },
    },
    yAxis: yAxis(T, 'ct/kWh'),
    series: [{
      type: 'line',
      step: 'end',
      data: pts.map((p) => p.v),
      showSymbol: false,
      lineStyle: { color: T.s[0], width: 2 },
      areaStyle: { color: T.s[0], opacity: 0.12 },
      emphasis: { disabled: true },
      markPoint: {
        symbol: 'circle', symbolSize: 8,
        itemStyle: { color: T.s[0], borderColor: T.surface, borderWidth: 2 },
        label: { show: true, position: 'top', distance: 6, color: T.ink, ...halo(T), fontFamily: T.font, fontSize: px(11), fontWeight: 600, formatter: (p) => `${num(p.value, 1)} ct` },
        data: ['min', 'max'].map((t) => extremeMark(t, pts.map((p) => p.v))),
        animation: false,
      },
      markLine: nowIdx >= 0 ? {
        silent: true, symbol: 'none', animation: false,
        lineStyle: { color: T.ink2, width: 1.5, type: [4, 3] },
        label: { show: true, position: 'insideEndTop', color: T.ink2, ...halo(T), fontFamily: T.font, fontSize: px(11), fontWeight: 600, formatter: 'Jetzt' },
        data: [{ xAxis: nowIdx }],
      } : undefined,
    }],
  };
}

/** Unterschied zum Durchschnitt als Text */
function vsAvg(v, mid) {
  const d = v - mid;
  if (Math.abs(d) < 0.05) return 'wie der Durchschnitt';
  return `${num(Math.abs(d), 2)} ct ${d < 0 ? 'unter' : 'über'} dem Durchschnitt`;
}

/**
 * Börsenpreise eines Tages als Säulen, gefärbt von günstig (blau) über den Tagesschnitt (grau) bis teuer (rot).
 * cfg: {pts: [{t, v, spot}], step (ms), now: Date | null, scale: {mid, lo, hi}, label: 'Börse netto' | 'dein Preis brutto'}
 */
export function spotDayOption(T, cfg) {
  const { pts, step, now, scale, label } = cfg;
  const axis = pts.map((p) => p.t);
  const nowIdx = now ? pts.findIndex((p) => p.t <= now && now < new Date(p.t.getTime() + step)) : -1;
  const wide = pts.length <= 30; // Stundenwerte
  return {
    animationDuration: 350,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 12, top: px(32), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.45 } },
      formatter: (params) => {
        const p = pts[params[0].dataIndex];
        if (p.v == null) return `<div class="tt-title">${esc(`${time(p.t)} Uhr`)}</div><div class="tt-sub">kein Preis</div>`;
        const end = new Date(p.t.getTime() + step);
        const color = p.v <= scale.mid ? T.divBar[0] : T.divBar[2];
        let html = `<div class="tt-title">${esc(`${time(p.t)}–${time(end)} Uhr`)}</div>` + row(color, `${num(p.v, 2)} ct/kWh`, label);
        if (p.spot != null && p.spot !== p.v) html += `<div class="tt-sub">Börse ${num(p.spot, 2)} ct netto</div>`;
        else if (p.spot != null) html += `<div class="tt-sub">${num(p.spot * 10, 2)} €/MWh</div>`;
        html += `<div class="tt-sub">${esc(vsAvg(p.v, scale.mid))}</div>`;
        return html;
      },
    }),
    visualMap: {
      show: false, dimension: 1, seriesIndex: 0, min: scale.lo, max: scale.hi,
      inRange: { color: T.divBar }, calculable: false,
    },
    xAxis: {
      type: 'category',
      data: axis.map((d) => d.getTime()),
      axisLine: { lineStyle: { color: T.axis } },
      axisTick: { show: false },
      axisLabel: {
        color: T.muted, fontFamily: T.font, fontSize: px(11), hideOverlap: true,
        interval: (i) => { const d = axis[i]; return !!d && d.getMinutes() === 0 && d.getHours() % 3 === 0; },
        formatter: (_, i) => `${axis[i].getHours()} Uhr`,
      },
    },
    yAxis: yAxis(T, 'ct/kWh'),
    series: [{
      type: 'bar',
      data: pts.map((p, i) => [i, p.v]),
      barCategoryGap: wide ? '18%' : '12%',
      itemStyle: { borderRadius: wide ? [3, 3, 0, 0] : [1, 1, 0, 0] },
      emphasis: { itemStyle: { opacity: 0.85 } },
      markPoint: {
        symbol: 'circle', symbolSize: 7,
        itemStyle: { color: T.ink, borderColor: T.surface, borderWidth: 2 },
        label: { show: true, position: 'top', distance: 5, color: T.ink, ...halo(T), fontFamily: T.font, fontSize: px(11), fontWeight: 600, formatter: (p) => `${num(p.value, 1)} ct` },
        data: ['min', 'max'].map((t) => extremeMark(t, pts.map((p) => p.v), { valueDim: 'y' })),
        animation: false,
      },
      markLine: {
        silent: true, symbol: 'none', animation: false,
        data: [
          { yAxis: scale.mid, lineStyle: { color: T.ink2, width: 1, type: [2, 3] }, label: { show: true, position: 'insideStartTop', color: T.ink2, ...halo(T), fontFamily: T.font, fontSize: px(11), formatter: `Ø ${num(scale.mid, 1)}` } },
          ...(nowIdx >= 0 ? [{ xAxis: nowIdx, lineStyle: { color: T.ink, width: 1.5, type: [4, 3] }, label: { show: true, position: 'insideEndTop', color: T.ink, ...halo(T), fontFamily: T.font, fontSize: px(11), fontWeight: 600, formatter: 'Jetzt' } }] : []),
        ],
      },
    }],
  };
}

/**
 * Teppich der Börsenpreise: Tage (waagrecht) × Stunden (senkrecht), gefärbt um den Durchschnitt des Zeitraums.
 * cfg: {days: [Date], cells: [[tag, stunde, ct]], scale: {mid, lo, hi}, label}
 */
export function spotCarpetOption(T, cfg) {
  const { days, cells, scale, label } = cfg;
  const n = days.length;
  const labelDay = (i) => {
    const d = days[i];
    if (!d) return false;
    if (n <= 10) return true;
    if (n <= 40) return d.getDay() === 1;
    if (n <= 120) return d.getDate() === 1 || d.getDate() === 15;
    return d.getDate() === 1 && d.getMonth() % 2 === 0;
  };
  return {
    animation: false,
    textStyle: { fontFamily: T.font },
    grid: { left: 4, right: 8, top: 6, bottom: 4, containLabel: true },
    tooltip: {
      ...baseTooltip(T),
      trigger: 'item',
      formatter: (p) => {
        const [di, h, v] = p.data;
        return `<div class="tt-title">${esc(dateLong(days[di]))}, ${String(h).padStart(2, '0')}–${String(h + 1).padStart(2, '0')} Uhr</div>`
          + row(v <= scale.mid ? T.divBar[0] : T.divBar[2], `${num(v, 2)} ct/kWh`, label)
          + `<div class="tt-sub">${esc(vsAvg(v, scale.mid))}</div>`;
      },
    },
    xAxis: {
      type: 'category',
      data: days.map((d) => d.getTime()),
      axisLine: { show: false },
      axisTick: { show: false },
      splitArea: { show: false },
      axisLabel: {
        color: T.muted, fontSize: px(11), hideOverlap: true,
        interval: (i) => labelDay(i),
        formatter: (_, i) => {
          const d = days[i];
          if (n <= 10) return `${WEEKDAYS_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.`;
          if (n <= 120) return `${d.getDate()}.${d.getMonth() + 1}.`;
          return MONTHS_SHORT[d.getMonth()];
        },
      },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: Array.from({ length: 24 }, (_, h) => h),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: T.muted, fontSize: px(11), interval: 0, formatter: (h) => (Number(h) % 6 === 0 ? `${h} Uhr` : '') },
    },
    visualMap: { show: false, min: scale.lo, max: scale.hi, dimension: 2, inRange: { color: T.div }, calculable: false },
    series: [{
      type: 'heatmap',
      data: cells,
      itemStyle: n <= 45 ? { borderColor: T.surface, borderWidth: 1, borderRadius: 2 } : { borderWidth: 0 },
      emphasis: { itemStyle: { borderColor: T.ink, borderWidth: 1.5 } },
      progressive: 0,
    }],
  };
}

/** Typischer Tagesverlauf der Börsenpreise: Mittel je Stunde für Werktage und Wochenende */
export function spotProfileOption(T, cfg) {
  const { weekday, weekend, label } = cfg;
  const axis = Array.from({ length: 24 }, (_, h) => h);
  const s = [];
  if (weekday) s.push({ name: 'Werktage', color: T.s[0], data: weekday });
  if (weekend) s.push({ name: 'Wochenende', color: T.s[1], data: weekend });
  return {
    animationDuration: 350,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 14, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'line', lineStyle: { color: T.axis, width: 1 } },
      formatter: (params) => {
        const h = params[0].dataIndex;
        let html = `<div class="tt-title">${String(h).padStart(2, '0')}–${String(h + 1).padStart(2, '0')} Uhr, Durchschnitt</div>`;
        s.forEach((x) => { html += row(x.color, x.data[h] == null ? '–' : `${num(x.data[h], 2)} ct/kWh`, x.name); });
        return html + `<div class="tt-sub">${esc(label)}</div>`;
      },
    }),
    xAxis: {
      type: 'category', data: axis, boundaryGap: false,
      axisLine: { lineStyle: { color: T.axis } }, axisTick: { show: false },
      axisLabel: { color: T.muted, fontSize: px(11), interval: (i) => i % 6 === 0, formatter: (h) => `${h} Uhr` },
    },
    yAxis: yAxis(T, 'ct/kWh'),
    series: s.map((x) => ({
      name: x.name, type: 'line', data: x.data, showSymbol: false, smooth: 0.2,
      lineStyle: { color: x.color, width: 2 }, itemStyle: { color: x.color },
      emphasis: { disabled: true },
    })),
  };
}

/**
 * Tagesmittel der Börsenpreise je Land, günstigstes oben. Österreich in der ersten Reihenfarbe, die anderen grau.
 * cfg: {rows: [{name, avg, min, max, home}]}
 */
export function zonesOption(T, cfg) {
  const rows = cfg.rows;
  const home = rows.find((r) => r.home);
  return {
    animationDuration: 350,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: px(62), top: 6, bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.45 } },
      formatter: (params) => {
        const r = rows[params[0].dataIndex];
        let html = `<div class="tt-title">${esc(r.name)}</div>` + row(r.home ? T.s[0] : T.compare, `${num(r.avg, 2)} ct/kWh`, 'Tagesschnitt netto');
        html += `<div class="tt-sub">${num(r.min, 2)} bis ${num(r.max, 2)} ct</div>`;
        if (home && !r.home) {
          const d = r.avg - home.avg;
          html += `<div class="tt-sub">${num(Math.abs(d), 2)} ct ${d < 0 ? 'günstiger' : 'teurer'} als Österreich</div>`;
        }
        return html;
      },
    }),
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category', inverse: true,
      data: rows.map((r) => r.name),
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: T.ink2, fontFamily: T.font, fontSize: px(13), fontWeight: 500 },
    },
    series: [{
      type: 'bar',
      barWidth: 14,
      data: rows.map((r) => ({
        value: r.avg,
        itemStyle: { color: r.home ? T.s[0] : T.compare, borderRadius: r.avg < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0] },
        label: { fontWeight: r.home ? 700 : 500 },
      })),
      label: { show: true, position: 'right', distance: 6, color: T.ink, fontFamily: T.font, fontSize: px(12), formatter: (p) => `${num(p.value, 2)} ct` },
      emphasis: { itemStyle: { opacity: 0.85 } },
    }],
  };
}

/**
 * Kosten je Monat, gestapelt nach Energie, Netz, Steuern und Abgaben (brutto).
 * cfg: {axis:[Date], parts:[{name, color, data:[€|null]}], kwh:[kWh|null]}
 */
export function costMonthsOption(T, cfg) {
  const { axis, parts, kwh } = cfg;
  const last = parts.length - 1;
  const totals = axis.map((_, i) => parts.reduce((a, p) => (p.data[i] == null ? a : a + p.data[i]), 0));
  return {
    animationDuration: 450,
    animationEasing: 'cubicOut',
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 10, top: px(26), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.5 } },
      formatter: (params) => {
        const i = params[0].dataIndex;
        if (kwh[i] == null) return `<div class="tt-title">${esc(`${MONTHS_LONG[axis[i].getMonth()]} ${axis[i].getFullYear()}`)}</div><div class="tt-sub">noch keine Werte</div>`;
        let html = `<div class="tt-title">${esc(`${MONTHS_LONG[axis[i].getMonth()]} ${axis[i].getFullYear()}`)}</div>`;
        for (let k = parts.length - 1; k >= 0; k--) html += row(parts[k].color, `${num(parts[k].data[i], 2)} €`, parts[k].name);
        html += `<div class="tt-sub"><b>${num(totals[i], 2)} €</b> für ${num(kwh[i], 0)} kWh${kwh[i] > 0 ? `, ${num((totals[i] / kwh[i]) * 100, 1)} ct/kWh` : ''}</div>`;
        return html;
      },
    }),
    xAxis: {
      type: 'category',
      data: axis.map((d) => d.getTime()),
      axisLine: { lineStyle: { color: T.axis } },
      axisTick: { show: false },
      axisLabel: { color: T.muted, fontFamily: T.font, fontSize: px(11), hideOverlap: true, ...axisLabelFor('month', axis, 400) },
    },
    yAxis: yAxis(T, '€'),
    series: parts.map((p, k) => ({
      name: p.name,
      type: 'bar',
      stack: 'kosten',
      barMaxWidth: 26,
      barCategoryGap: '34%',
      data: p.data,
      itemStyle: { color: p.color, borderColor: T.surface, borderWidth: 1, borderRadius: k === last ? [4, 4, 0, 0] : 0 },
      emphasis: { focus: 'series' },
    })),
  };
}

/**
 * Kreisdiagramm (Ring) für eine Aufteilung. items: [{name, value, color}]
 * Beschriftung außen nur mit Prozent; Namen stehen in der Tabelle darunter.
 */
export function donutOption(T, items, { unit = 'kWh' } = {}) {
  const total = items.reduce((a, x) => a + x.value, 0) || 1;
  return {
    animationDuration: 500,
    animationEasing: 'cubicOut',
    textStyle: { fontFamily: T.font },
    tooltip: {
      ...baseTooltip(T), trigger: 'item',
      formatter: (p) => `<div class="tt-title">${esc(p.name)}</div>` + row(p.color, `${num(p.value)} ${unit}`, `${num((p.value / total) * 100, 0)} %`),
    },
    series: [{
      type: 'pie',
      radius: ['52%', '76%'],
      center: ['50%', '52%'],
      avoidLabelOverlap: true,
      minAngle: 3,
      padAngle: 1.2,
      itemStyle: { borderColor: T.surface, borderWidth: 2, borderRadius: 4 },
      label: {
        show: true, position: 'outside', color: T.ink2, fontFamily: T.font, fontSize: px(12), fontWeight: 600,
        formatter: (p) => `${num((p.value / total) * 100, 0)} %`,
      },
      labelLine: { show: true, length: 6, length2: 6, lineStyle: { color: T.axis } },
      emphasis: { scale: true, scaleSize: 4 },
      data: items.map((x) => ({ name: x.name, value: x.value, itemStyle: { color: x.color } })),
    }],
  };
}

/** Lastgang-Teppich: Stunden × Tage */
export function carpetOption(T, cp, filtersHours) {
  const vals = cp.cells.map((c) => c[2]).sort((a, b) => a - b);
  const hi = vals.length ? Math.max(0.2, vals[Math.floor(vals.length * 0.98)] || vals[vals.length - 1]) : 1;
  const days = cp.days;
  return {
    animation: false,
    textStyle: { fontFamily: T.font },
    grid: { left: 4, right: 8, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      ...baseTooltip(T),
      trigger: 'item',
      formatter: (p) => {
        const [h, di, kw] = p.data;
        const d = days[di];
        return `<div class="tt-title">${esc(dateLong(d))}, ${String(h).padStart(2, '0')}–${String(h + 1).padStart(2, '0')} Uhr</div>`
          + row(T.s[0], `${num(kw, 2)} kW`, 'mittlere Leistung')
          + `<div class="tt-sub">${num(kw, 2)} kWh in dieser Stunde</div>`;
      },
    },
    xAxis: {
      type: 'category',
      data: Array.from({ length: 24 }, (_, h) => h),
      axisLine: { show: false },
      axisTick: { show: false },
      splitArea: { show: false },
      axisLabel: { color: T.muted, fontSize: px(11), interval: 0, formatter: (h) => (h % 6 === 0 ? `${h} Uhr` : '') },
      position: 'top',
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: days.map((d) => d.getTime()),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: T.muted,
        fontSize: px(11),
        interval: (i) => days.length <= 10 || (days[i].getDay() === 1),
        formatter: (_, i) => (days.length <= 10 ? `${WEEKDAYS_SHORT[(days[i].getDay() + 6) % 7]} ${days[i].getDate()}.` : dateShort(days[i])),
      },
    },
    visualMap: { show: false, min: 0, max: hi, inRange: { color: T.seq }, calculable: false },
    series: [{
      type: 'heatmap',
      data: cp.cells,
      itemStyle: { borderColor: T.surface, borderWidth: 1, borderRadius: 2 },
      emphasis: { itemStyle: { borderColor: T.ink, borderWidth: 1.5 } },
      progressive: 0,
    }],
    _max: hi,
  };
}

/** Typischer Tagesverlauf (Werktag vs. Wochenende) */
export function profileOption(T, prof) {
  const axis = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
  const s = [];
  if (prof.weekday) s.push({ name: 'Werktage', color: T.s[0], data: prof.weekday });
  if (prof.weekend) s.push({ name: 'Wochenende', color: T.s[1], data: prof.weekend });
  return {
    animationDuration: 400,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 14, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'line', lineStyle: { color: T.axis, width: 1 } },
      formatter: (params) => {
        const i = params[0].dataIndex;
        const next = axis[i + 1] || '24:00';
        let html = `<div class="tt-title">${axis[i]}–${next} Uhr, Durchschnitt</div>`;
        s.forEach((x) => { html += row(x.color, x.data[i] == null ? '–' : `${num(x.data[i], 2)} kW`, x.name); });
        return html;
      },
    }),
    xAxis: {
      type: 'category', data: axis, boundaryGap: false,
      axisLine: { lineStyle: { color: T.axis } }, axisTick: { show: false },
      axisLabel: { color: T.muted, fontSize: px(11), interval: (i) => i % 24 === 0, formatter: (v) => v },
    },
    yAxis: yAxis(T, 'kW'),
    series: s.map((x) => ({
      name: x.name, type: 'line', data: x.data, showSymbol: false, smooth: 0.25,
      lineStyle: { color: x.color, width: 2 }, itemStyle: { color: x.color },
    })),
  };
}

/** Mittlerer Tagesverbrauch je Wochentag */
export function weekdayOption(T, avgs) {
  const max = Math.max(...avgs.filter((x) => x != null));
  return {
    animationDuration: 400,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 10, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.5 } },
      formatter: (params) => {
        const i = params[0].dataIndex;
        return `<div class="tt-title">${['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'][i]}</div>`
          + row(T.s[0], avgs[i] == null ? '–' : `${num(avgs[i])} kWh`, 'im Schnitt pro Tag');
      },
    }),
    xAxis: { type: 'category', data: WEEKDAYS_SHORT, axisLine: { lineStyle: { color: T.axis } }, axisTick: { show: false }, axisLabel: { color: T.muted, fontSize: px(11) } },
    yAxis: yAxis(T, 'kWh'),
    series: [{
      type: 'bar', barMaxWidth: 24,
      itemStyle: { color: T.s[0], borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: 'top', color: T.ink2, fontSize: px(11), fontFamily: T.font, formatter: (p) => (p.value === max ? num(p.value) : '') },
      data: avgs,
    }],
  };
}

/** Kalender eines Jahres (Tageswerte), in zwei Halbjahresreihen */
export function calendarOption(T, year, days) {
  const data = days.map((d) => [isoDate(d.t), d.v]);
  const vals = days.map((d) => d.v).sort((a, b) => a - b);
  const hi = vals.length ? vals[Math.floor(vals.length * 0.98)] || vals[vals.length - 1] : 1;
  const cal = (range, top) => ({
    range, top, left: 34, right: 6, cellSize: ['auto', 13], orient: 'horizontal',
    splitLine: { show: false },
    itemStyle: { color: T.surface, borderColor: T.surface, borderWidth: 2 },
    dayLabel: { firstDay: 1, nameMap: ['S', 'M', 'D', 'M', 'D', 'F', 'S'], color: T.muted, fontSize: px(9), margin: 6 },
    monthLabel: { nameMap: MONTHS_SHORT, color: T.muted, fontSize: px(11), margin: 6 },
    yearLabel: { show: false },
  });
  return {
    animation: false,
    textStyle: { fontFamily: T.font },
    tooltip: {
      ...baseTooltip(T), trigger: 'item',
      formatter: (p) => {
        const d = new Date(p.data[0] + 'T00:00:00');
        return `<div class="tt-title">${esc(dateLong(d))}</div>` + row(T.s[0], `${num(p.data[1])} kWh`, 'Tagesverbrauch');
      },
    },
    visualMap: { show: false, min: 0, max: hi, inRange: { color: T.seq } },
    calendar: [cal([`${year}-01-01`, `${year}-06-30`], 22), cal([`${year}-07-01`, `${year}-12-31`], 150)],
    series: [
      { type: 'heatmap', coordinateSystem: 'calendar', calendarIndex: 0, data: data.filter((x) => x[0] <= `${year}-06-30`) },
      { type: 'heatmap', coordinateSystem: 'calendar', calendarIndex: 1, data: data.filter((x) => x[0] >= `${year}-07-01`) },
    ],
    _max: hi,
  };
}

/** Jahre im Vergleich (Monatssummen je Jahr) – letzte drei Jahre farbig, ältere grau */
export function yearsOption(T, yearsData) {
  const recent = yearsData.slice(-3).reverse(); // neuestes zuerst
  const colorOf = (y) => {
    const i = recent.findIndex((r) => r[0] === y);
    return i >= 0 ? T.s[i] : T.older;
  };
  const series = yearsData.map(([y, months]) => ({
    name: String(y), type: 'line', data: months, showSymbol: false, smooth: 0.2,
    lineStyle: { color: colorOf(y), width: colorOf(y) === T.older ? 1 : 2 },
    itemStyle: { color: colorOf(y) },
    z: colorOf(y) === T.older ? 1 : 3,
  }));
  return {
    animationDuration: 400,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 12, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'line', lineStyle: { color: T.axis, width: 1 } },
      formatter: (params) => {
        const i = params[0].dataIndex;
        let html = `<div class="tt-title">${MONTHS_LONG[i]}</div>`;
        [...yearsData].reverse().forEach(([y, m]) => { if (m[i] != null) html += row(colorOf(y), `${num(m[i])} kWh`, String(y)); });
        return html;
      },
    }),
    xAxis: { type: 'category', data: MONTHS_SHORT, boundaryGap: false, axisLine: { lineStyle: { color: T.axis } }, axisTick: { show: false }, axisLabel: { color: T.muted, fontSize: px(11), interval: 2 } },
    yAxis: yAxis(T, 'kWh'),
    series,
  };
}

/** Abgerechnete Jahresverbräuche: ein Balken je Abrechnungsjahr, nur der neueste beschriftet */
export function billedYearsOption(T, labels, values) {
  const last = values.length - 1;
  return {
    animationDuration: 400,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 10, top: px(30), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.5 } },
      formatter: (params) => {
        const i = params[0].dataIndex;
        const prev = i > 0 ? values[i - 1] : null;
        const ch = prev ? (values[i] - prev) / prev : null;
        return `<div class="tt-title">${esc(labels[i])}</div>` + row(T.s[0], `${num(values[i])} kWh`, 'abgerechnet')
          + (ch != null ? `<div class="tt-sub">${ch >= 0 ? '+' : '−'}${num(Math.abs(ch) * 100, 1)} % zum Jahr davor</div>` : '');
      },
    }),
    xAxis: {
      type: 'category', data: labels.map((l) => (l.match(/\d{4}/g) || [l]).slice(-1)[0]),
      axisLine: { lineStyle: { color: T.axis } }, axisTick: { show: false }, axisLabel: { color: T.muted, fontSize: px(11) },
    },
    yAxis: yAxis(T, 'kWh'),
    series: [{
      type: 'bar', barMaxWidth: 28,
      data: values.map((v, i) => ({ value: v, itemStyle: { color: T.s[0], opacity: i === last ? 1 : 0.55, borderRadius: [4, 4, 0, 0] } })),
      label: { show: true, position: 'top', color: T.ink2, fontSize: px(11), fontFamily: T.font, formatter: (p) => (p.dataIndex === last ? num(p.value) : '') },
    }],
  };
}

/**
 * Monatswerte als Säulen (mehrere Reihen nebeneinander) oder Linie.
 * cfg: {axis: [Date], unit, digits, series: [{name, color, data: [number|null], type: 'bar'|'line'}]}
 */
export function monthBarsOption(T, cfg) {
  const { axis, series, unit = '', digits = 0 } = cfg;
  const label = (i) => `${MONTHS_LONG[axis[i].getMonth()]} ${axis[i].getFullYear()}`;
  return {
    animationDuration: 400,
    textStyle: { fontFamily: T.font },
    grid: { left: 6, right: 10, top: px(26), bottom: 6, containLabel: true },
    tooltip: baseTooltip(T, {
      axisPointer: { type: 'shadow', shadowStyle: { color: T.line, opacity: 0.5 } },
      formatter: (params) => {
        const i = params[0].dataIndex;
        let html = `<div class="tt-title">${esc(label(i))}</div>`;
        for (const s of series) html += row(s.color, s.data[i] == null ? '–' : `${num(s.data[i], digits)} ${unit}`, s.name);
        return html;
      },
    }),
    xAxis: {
      type: 'category',
      data: axis.map((d) => d.getTime()),
      axisLine: { lineStyle: { color: T.axis } },
      axisTick: { show: false },
      axisLabel: { color: T.muted, fontFamily: T.font, fontSize: px(11), hideOverlap: true, ...axisLabelFor('month', axis, 400) },
    },
    yAxis: yAxis(T, unit),
    series: series.map((s) => (s.type === 'line'
      ? { name: s.name, type: 'line', data: s.data, symbol: 'circle', symbolSize: 6, lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color } }
      : { name: s.name, type: 'bar', data: s.data, barMaxWidth: 18, barGap: '10%', itemStyle: { color: s.color, borderRadius: [4, 4, 0, 0] } })),
  };
}
