// Tarifliste aller Lieferanten (vom Netzblick-Tarifcrawler, täglich aktualisiert, mit Verlauf).
// Die App lädt eine Datei; sie enthält nur öffentliche Preise, keine Daten über dich.
import { cacheGet, cachePut } from './cache.js';
import { operatorById } from './netzbetreiber.js';
import { zonesPriceText } from './zones.js';

export const CATALOG_HOST = 'raw.githubusercontent.com';
export const CATALOG_URL = `https://${CATALOG_HOST}/xionix3/netzblick/tarife-daten/tarife.json`;
const MAX_AGE = 12 * 3600000;
const KEY = 'catalog|v1';

let memo = null;
let demo = null;
/** Demo: erfundene Lieferanten statt der echten Liste */
export function useDemoCatalog(on) { demo = on ? demoCatalog() : null; memo = null; }

/** Tarife mit Preiszonen stehen in der Datei getrennt (zoned, für ältere App-Versionen); hier kommen sie zu den übrigen */
function merged(data) {
  if (data && Array.isArray(data.zoned)) {
    data.tariffs = [...data.tariffs.filter((t) => t.kind !== 'zones'), ...data.zoned].sort((a, b) => (a.id < b.id ? -1 : 1));
    delete data.zoned;
  }
  return data;
}

/** Tarifliste laden (12 Stunden im Gerät); bei Fehlern die letzte bekannte. → {suppliers, tariffs, updated} | null */
export async function loadCatalog(http, { force = false } = {}) {
  if (demo) return demo;
  if (memo && !force && Date.now() - memo.at < MAX_AGE) return memo.data;
  const hit = cacheGet(KEY, MAX_AGE);
  if (hit && hit.fresh && !force) { memo = { at: hit.at, data: merged(hit.value) }; return memo.data; }
  try {
    const r = await http({ method: 'GET', url: CATALOG_URL, headers: { Accept: 'application/json' } });
    const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    if (r.status >= 400 || !data || !Array.isArray(data.tariffs)) throw new Error(`Status ${r.status}`);
    cachePut(KEY, merged(data));
    memo = { at: Date.now(), data };
    return data;
  } catch (e) {
    if (hit) return merged(hit.value);
    throw new Error('Die Tarifliste ist gerade nicht erreichbar.');
  }
}

const isoOf = (d) => (typeof d === 'string' ? d : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);

/**
 * Gilt ein Tarif/Lieferant im Netzgebiet? areas: null = ganz Österreich, sonst Netzbetreiber-Kennungen
 * (z. B. 'burgenland', 'eww-wels') und ganze Bundesländer als 'land:<bundesland>' (alle Netzbetreiber dort).
 */
export const inArea = (areas, operator) => {
  if (!areas || !operator || areas.includes(operator)) return true;
  const op = operatorById(operator);
  return !!op && areas.includes(`land:${op.land}`);
};

/** Zeitraum eines Tarifs, der an einem Tag galt (oder null) */
export function periodAt(t, day) {
  const d = isoOf(day);
  return t.periods.find((p) => p.from <= d && (!p.to || d <= p.to)) || null;
}

/** Aktuell angeboten? (letzter Zeitraum offen, nicht beendet) */
export const isCurrent = (t) => !t.ended && t.periods.length > 0 && !t.periods[t.periods.length - 1].to;

/** Preis eines Zeitraums → Tarif für die Kostenrechnung (wie in den Einstellungen) */
export function supplierOf(t, p) {
  if (!p) return null;
  if (t.kind === 'dynamic') return { kind: 'dynamic', ct: p.ct || 0, pct: p.pct || 0, gp: p.gp || 0, interval: p.interval || 15, ...(p.gpOnce ? { gpOnce: true } : {}) };
  if (t.kind === 'zones') return { kind: 'zones', zones: p.zones, map: p.map, ...(p.mapWe ? { mapWe: p.mapWe } : {}), gp: p.gp || 0 };
  return { kind: 'fixed', ap: p.ap, gp: p.gp || 0 };
}

/**
 * Für Tarife, die den Monatspreisen der Liste folgen (Preiszonen): (Kennung) → (Zeitpunkt) → Werte des damals
 * gültigen Zeitraums, oder null vor dem ersten bekannten Zeitraum (dann gelten die eigenen Werte).
 */
export function zoneSourceOf(catalog) {
  const memo = new Map();
  return (id) => {
    if (memo.has(id)) return memo.get(id);
    const t = catalog && catalog.tariffs.find((x) => x.id === id && x.kind === 'zones');
    let fn = null;
    if (t && t.periods.length) {
      const per = t.periods.map((p) => ({ from: new Date(`${p.from}T00:00:00`), sup: supplierOf(t, p) }));
      fn = (time) => {
        let cur = null;
        for (const p of per) { if (p.from <= time) cur = p.sup; else break; }
        return cur;
      };
    }
    memo.set(id, fn);
    return fn;
  };
}

/** Werte für die Eingabefelder (dynamisch: Grundgebühr heißt dort dgp) */
export function formValues(t, p) {
  if (t.kind === 'dynamic') return { kind: 'dynamic', ct: p.ct ?? null, pct: p.pct ?? 0, dgp: p.gp ?? null, interval: p.interval || 15 };
  if (t.kind === 'zones') return { kind: 'zones', zones: p.zones.map((z) => ({ ...z })), map: p.map, ...(p.mapWe ? { mapWe: p.mapWe } : {}), zgp: p.gp ?? null, follow: true };
  const ap1 = firstYearAp(t, p);
  return { kind: 'fixed', ap: p.ap, gp: p.gp ?? null, ...(ap1 != null ? { ap1 } : {}) };
}

/**
 * Arbeitspreis im ersten Jahr für Neukunden (ct/kWh): eigener Preis (ap1), Prozent-Rabatt (rabatt1) oder Gratistage
 * (gratisTage, auf das Jahr verteilt). null ohne Rabatt oder wenn er von der Menge abhängt (rabattKwh).
 */
export function firstYearAp(t, p) {
  if (!p || !t || t.kind === 'dynamic' || t.kind === 'zones' || p.ap == null) return null;
  const r = (x) => Math.round(x * 10000) / 10000;
  if (p.ap1 != null) return p.ap1;
  if (p.rabatt1 && !p.rabattKwh) return r(p.ap * (1 - p.rabatt1 / 100));
  if (p.gratisTage) return r((p.ap * (365 - p.gratisTage)) / 365);
  return null;
}

/** Hat der Tarif einen Neukundenrabatt im ersten Jahr? */
export const hasFirstYear = (t, p) => !!p && t.kind !== 'dynamic' && t.kind !== 'zones' && (p.ap1 != null || !!p.rabatt1 || !!p.gratisTage);

/**
 * Preis je Zeitpunkt, wenn sich der Tarif im Zeitraum geändert hat (Floater mit Monatspreis, Preisänderungen):
 * (t) → Tarif für die Kostenrechnung. Vor dem ersten bekannten Zeitraum gilt der erste.
 */
export function timelineOf(t) {
  const per = t.periods.map((p) => ({ from: new Date(`${p.from}T00:00:00`), sup: supplierOf(t, p) }));
  return (time) => {
    let cur = per[0] ? per[0].sup : null;
    for (const p of per) { if (p.from <= time) cur = p.sup; else break; }
    return cur;
  };
}

/** Lieferanten und ihre aktuellen Tarife im Netzgebiet, nach Name sortiert */
export function offersFor(catalog, operator, { currentOnly = true } = {}) {
  const sup = new Map(catalog.suppliers.map((s) => [s.id, s]));
  return catalog.tariffs
    .filter((t) => (!currentOnly || isCurrent(t)) && t.newCustomers !== false)
    .filter((t) => inArea(t.areas !== undefined ? t.areas : sup.get(t.supplier) && sup.get(t.supplier).areas, operator))
    .map((t) => ({ ...t, supplierName: (sup.get(t.supplier) || {}).name || t.supplier }))
    .sort((a, b) => a.supplierName.localeCompare(b.supplierName, 'de') || a.name.localeCompare(b.name, 'de'));
}

/** Kurzbeschreibung eines Preises: „19,90 ct, 2,50 €/Monat“ */
export function priceText(t, p, num) {
  if (!p) return '';
  const gp = p.gp != null ? `, ${num(p.gp, 2)} €/Monat` : '';
  if (t.kind === 'dynamic') return `Börse${p.pct ? ` + ${num(p.pct, 0)} %` : ''} + ${num(p.ct || 0, 2)} ct${gp}`;
  if (t.kind === 'zones') return `${zonesPriceText(p.zones || [], num)}${gp}`;
  const ap1 = firstYearAp(t, p);
  const first = ap1 != null ? ` (1. Jahr ${num(ap1, 2)} ct)` : p.rabatt1 && p.rabattKwh ? ` (1. Jahr ${num(p.rabatt1, 0)} % Rabatt bis ${num(p.rabattKwh, 0)} kWh)` : '';
  return `${num(p.ap, 2)} ct${first}${gp}`;
}

/** Erfundene Lieferanten für die Demo (keine echten Preise), mit Verlauf */
export function demoCatalog() {
  const today = new Date();
  const y = today.getFullYear();
  return {
    version: 1, updated: today.toISOString(), source: 'Demo',
    suppliers: [
      { id: 'musterstrom', name: 'Musterstrom', areas: null },
      { id: 'sonnenwerk', name: 'Sonnenwerk Energie', areas: null },
      { id: 'pannonia', name: 'Pannonia Strom', areas: ['burgenland'] },
      { id: 'alpenfluss', name: 'Alpenfluss Energie', areas: ['tirol', 'innsbruck', 'vorarlberg'] },
    ],
    tariffs: [
      { id: 'musterstrom/fix-12', supplier: 'musterstrom', name: 'Fix 12', kind: 'fixed', periods: [
        { from: `${y - 2}-01-01`, to: `${y - 1}-03-31`, ap: 24.9, gp: 3.5 },
        { from: `${y - 1}-04-01`, to: `${y - 1}-12-31`, ap: 19.9, gp: 3.5, approx: true },
        { from: `${y}-01-01`, to: null, ap: 15.9, gp: 3.5 }] },
      { id: 'musterstrom/oeko-24', supplier: 'musterstrom', name: 'Öko 24', kind: 'fixed', eco: true, periods: [{ from: `${y - 1}-06-01`, to: null, ap: 16.9, gp: 2.9 }] },
      { id: 'sonnenwerk/boerse', supplier: 'sonnenwerk', name: 'Börse Stunde', kind: 'dynamic', periods: [{ from: `${y - 2}-05-01`, to: null, ct: 1.68, pct: 0, gp: 3.9, interval: 60 }] },
      { id: 'sonnenwerk/monat', supplier: 'sonnenwerk', name: 'Monatsfloater', kind: 'variable', periods: Array.from({ length: 14 }, (_, i) => {
        const a = new Date(y, today.getMonth() - 13 + i, 1);
        const b = new Date(y, today.getMonth() - 12 + i, 0);
        const f = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return { from: f(a), to: i === 13 ? null : f(b), ap: Math.round((13 + 4 * Math.sin(i / 2)) * 100) / 100, gp: 2.5 };
      }) },
      { id: 'pannonia/heimat', supplier: 'pannonia', name: 'Heimatstrom', kind: 'fixed', periods: [{ from: `${y - 1}-01-01`, to: null, ap: 17.4, gp: 4.2 }] },
      { id: 'alpenfluss/wasser', supplier: 'alpenfluss', name: 'Wasserkraft', kind: 'fixed', periods: [{ from: `${y - 1}-01-01`, to: null, ap: 14.2, gp: 3 }] },
      demoZones(today),
    ],
    feedin: demoFeedin(today),
  };
}

/** Demo: Tarif mit drei Preiszonen und Monatspreisen (die letzten 14 Monate) */
function demoZones(today) {
  const periods = [];
  for (let i = -14; i <= 0; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    const next = new Date(today.getFullYear(), today.getMonth() + i + 1, 0);
    const base = Math.round((12 + 3 * Math.cos(((d.getMonth() + 0.5) / 12) * 2 * Math.PI)) * 100) / 100;
    const r2 = (x) => Math.round(x * 100) / 100;
    periods.push({ from: isoOf(d), to: i < 0 ? isoOf(next) : null, gp: 2.99, map: '110011222100000012222211',
      zones: [{ name: 'Off-Peak', ct: base }, { name: 'Shoulder', ct: r2(base * 1.15) }, { name: 'Peak', ct: r2(base * 1.4) }] });
  }
  return { id: 'sonnenwerk/zeiten', supplier: 'sonnenwerk', name: 'Zeiten', kind: 'zones', note: 'Monatspreis, drei Preiszonen', periods };
}

/** Demo: erfundene Abnehmer und Marktwerte mit Jahreszeit (im Sommer billig) */
function demoFeedin(today) {
  const indices = { oemag: { name: 'OeMAG-Marktpreis', unit: 'ct', values: {} }, rmw: { name: 'Referenzmarktwert Photovoltaik', unit: 'ct', values: {} }, oespi: { name: 'ÖSPI Monat Base', unit: '€/MWh', values: {} }, oespiQPeak: { name: 'ÖSPI Quartal Peak', unit: '€/MWh', values: {} } };
  const r2 = (x) => Math.round(x * 1000) / 1000;
  for (let i = -26; i <= 1; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const season = Math.cos(((d.getMonth() + 0.5) / 12) * 2 * Math.PI); // Winter +1, Sommer −1
    indices.oespi.values[k] = r2(105 + 35 * season);
    if (d.getMonth() % 3 === 0) indices.oespiQPeak.values[`${d.getFullYear()}-Q${d.getMonth() / 3 + 1}`] = r2(100 + 45 * season);
    if (i < 0) { indices.rmw.values[k] = r2(8 + 5.5 * season); indices.oemag.values[k] = r2(Math.max(5.5, 7.8 + 2 * season)); }
  }
  const last = (n) => Object.fromEntries(Array.from({ length: n }, (_, j) => { const d = new Date(today.getFullYear(), today.getMonth() - j, 1); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, 9 + j]; }));
  return {
    updated: today.toISOString(), indices,
    offers: [
      { id: 'demo/marktpreis', supplier: 'Musterstrom', name: 'Marktpreis', calc: { kind: 'index', index: 'oemag' }, contract: null, maxKwp: 500, areas: null, note: 'Beispiel: Monatspreis wie der OeMAG-Marktpreis.' },
      { id: 'demo/sonne-float', supplier: 'Musterstrom', name: 'Sonne Float', calc: { kind: 'index', index: 'rmw', cutMin: 1.5, floor: 0 }, contract: null, maxKwp: 50, areas: null, note: 'Beispiel: Referenzmarktwert minus 1,5 Cent.' },
      { id: 'demo/boerse', supplier: 'Sonnenwerk Energie', name: 'Börse Stunde', calc: { kind: 'spot', interval: 60, cutPct: 19 }, contract: null, maxKwp: 50, areas: null, gp: 5.75, note: 'Beispiel: Börsenpreis je Stunde minus 19 %.' },
      { id: 'demo/monatspreis', supplier: 'Sonnenwerk Energie', name: 'Monatspreis', calc: { kind: 'published' }, published: last(2), contract: null, maxKwp: 50, areas: null, gp: 5.75, note: 'Beispiel: Monatspreis des Abnehmers.' },
      { id: 'demo/heimat', supplier: 'Pannonia Strom', name: 'Heimat Sonne', calc: { kind: 'index', index: 'oespi', mult: 0.03 }, contract: 'Stromliefervertrag mit Pannonia Strom', maxKwp: 30, areas: ['burgenland'], note: 'Beispiel: 3,0 × ÖSPI Monat Base ÷ 100.' },
      { id: 'demo/fix', supplier: 'Alpenfluss Energie', name: 'Sonne Fix', calc: { kind: 'fixed', ct: 2, yearStart: 1, tiers: [{ upTo: 1000, ct: 6 }, { upTo: 3500, ct: 4 }, { ct: 2 }] }, contract: null, maxKwp: 100, areas: ['tirol'], note: 'Beispiel: Fixpreis nach Menge im Jahr.' },
    ],
  };
}
