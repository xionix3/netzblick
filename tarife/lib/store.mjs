// Tarifdaten mit Verlauf: je Tarif Zeiträume mit gleichen Preisen.
// Jede Beobachtung (heute oder aus dem Webarchiv) kommt mit Datum; daraus entstehen Zeiträume
// {from, to, …Preise, seen: [erstes, letztes Datum gesehen], approx}. approx: der Wechsel liegt
// zwischen zwei Beobachtungen, die mehr als 7 Tage auseinander liegen (genauer Tag unbekannt).

// ap1: Arbeitspreis im 1. Jahr (Neukunden); rabatt1: % auf den Arbeitspreis im 1. Jahr, rabattKwh: nur bis zu dieser Menge;
// gratisTage: Tage ohne Energiepreis im 1. Jahr
// Preiszonen nach Uhrzeit (kind 'zones'): zones [{name, ct}], map (24 Zeichen, Zone je Stunde), mapWe (Samstag, Sonntag)
export const VALUE_KEYS = ['ap', 'gp', 'ct', 'pct', 'interval', 'gpOnce', 'bindung', 'bonus', 'apNt', 'ap1', 'rabatt1', 'rabattKwh', 'gratisTage', 'zones', 'map', 'mapWe'];
const DAY = 86400000;
export const iso = (d) => new Date(d).toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(`${s}T00:00:00Z`).getTime() + n * DAY);
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / DAY);

export function slug(s) {
  return String(s).toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

const r4 = (x) => Math.round(x * 10000) / 10000;
const pick = (o) => {
  const v = {};
  for (const k of VALUE_KEYS) {
    if (o[k] == null || o[k] === '') continue;
    v[k] = typeof o[k] === 'number' ? r4(o[k]) : Array.isArray(o[k]) ? o[k].map((z) => ({ name: String(z.name), ct: r4(z.ct) })) : o[k];
  }
  return v;
};
export const sameValues = (a, b) => VALUE_KEYS.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));

export function emptyStore() {
  return { version: 1, updated: null, suppliers: {}, tariffs: {} };
}

/**
 * Beobachtungen eines Lieferanten eintragen.
 * obs: [{name, kind, …Preise, validFrom?, eco?, note?, src}], date: 'JJJJ-MM-TT'
 * complete: true, wenn der Lauf vollständig war (dann gelten fehlende Tarife als beendet; nicht beim Webarchiv)
 */
export function addObservations(store, supplier, obs, date, { complete = false, source = 'live', keep = null } = {}) {
  const sid = supplier.id;
  const seenNow = new Set();
  for (const o of obs) {
    const id = `${sid}/${o.id ? slug(o.id) : slug(o.name)}`;
    seenNow.add(id);
    let t = store.tariffs[id];
    if (!t) t = store.tariffs[id] = { id, supplier: sid, name: o.name, kind: o.kind, periods: [] };
    // Name und Art folgen der neuesten Beobachtung
    if (!t.lastObs || date >= t.lastObs) {
      t.name = o.name;
      t.kind = o.kind;
      if (o.eco != null) t.eco = !!o.eco;
      if (o.note) t.note = o.note; else delete t.note;
      if (o.areas !== undefined) t.areas = o.areas;
      if (o.newCustomers === false) t.newCustomers = false; else delete t.newCustomers;
      t.lastObs = date;
      if (source === 'live') delete t.ended;
    }
    insertPoint(t, { date, values: pick(o), validFrom: o.validFrom || null, src: o.src || null });
  }
  if (complete) {
    for (const t of Object.values(store.tariffs)) {
      if (t.supplier === sid && !seenNow.has(t.id) && !t.ended && !(keep && keep.has(t.name))) t.ended = t.lastObs && t.lastObs < date ? t.lastObs : date; // zuletzt gesehen
    }
  }
}

/**
 * Tarife, die nur noch aus dem Webarchiv bekannt sind (beim neuesten Lauf des Lieferanten nicht mehr gesehen),
 * enden mit ihrer letzten Beobachtung – sonst gälten alte Tarife aus dem Archiv als heute erhältlich.
 */
export function endStale(store, supplierId) {
  const ts = Object.values(store.tariffs).filter((t) => t.supplier === supplierId);
  const newest = ts.reduce((m, t) => ((t.lastObs || '') > m ? t.lastObs : m), '');
  for (const t of ts) if (!t.ended && t.lastObs && t.lastObs < newest) t.ended = t.lastObs;
}

/** Beobachtung einsortieren und Zeiträume neu bilden */
function insertPoint(t, p) {
  const points = [];
  for (const per of t.periods) {
    points.push({ date: per.seen[0], values: pick(per), validFrom: per.validFrom || null, src: per.src || null });
    if (per.seen[1] !== per.seen[0]) points.push({ date: per.seen[1], values: pick(per), validFrom: null, src: per.src || null });
  }
  // Je Tag gilt die neueste Beobachtung: Monatspreise mit Stichtag kommen aus mehreren Ständen einer Seite und
  // unterscheiden sich dort manchmal um einen Cent; zwei Werte am selben Tag ergäben leere Zwischenzeiträume.
  for (let i = points.length - 1; i >= 0; i--) if (points[i].date === p.date && !sameValues(points[i].values, p.values)) points.splice(i, 1);
  points.push(p);
  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const periods = [];
  for (const x of points) {
    const last = periods[periods.length - 1];
    if (last && sameValues(last, x.values)) {
      if (x.date > last.seen[1]) last.seen[1] = x.date;
      if (x.src) last.src = x.src;
      continue;
    }
    periods.push({ ...x.values, seen: [x.date, x.date], validFrom: x.validFrom, src: x.src });
  }
  // Beginn und Ende: angegebenes „gültig ab“, sonst erstes Sehen; Ende = Tag vor dem nächsten Beginn
  periods.forEach((per, i) => {
    const prev = periods[i - 1];
    let from = per.validFrom && (!prev || per.validFrom > prev.seen[1]) ? per.validFrom : per.seen[0];
    let approx = false;
    if (!per.validFrom && prev) {
      const gap = daysBetween(prev.seen[1], per.seen[0]);
      if (gap > 7) approx = true;
      else from = addDays(prev.seen[1], 1);
    }
    per.from = from;
    if (approx) per.approx = true; else delete per.approx;
    if (!per.validFrom) delete per.validFrom;
    if (!per.src) delete per.src;
  });
  periods.forEach((per, i) => { per.to = periods[i + 1] ? addDays(periods[i + 1].from, -1) : null; });
  t.periods = periods;
}

/** Für die App: kompakt, nur was sie braucht; beendete Tarife bleiben mit Enddatum (für „was hatte ich früher“) */
export function publicView(store) {
  const suppliers = Object.values(store.suppliers).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const tariffs = Object.values(store.tariffs).map((t) => {
    const periods = t.periods.map((p) => {
      const o = { from: p.from, to: p.to };
      for (const k of VALUE_KEYS) if (p[k] != null) o[k] = p[k];
      if (p.approx) o.approx = true;
      if (p.src) o.src = p.src;
      return o;
    });
    if (t.ended && periods.length && !periods[periods.length - 1].to) periods[periods.length - 1].to = t.ended;
    const out = { id: t.id, supplier: t.supplier, name: t.name, kind: t.kind, periods };
    for (const k of ['eco', 'note', 'areas', 'newCustomers', 'ended']) if (t[k] != null) out[k] = t[k];
    return out;
  }).sort((a, b) => (a.id < b.id ? -1 : 1));
  // Tarife mit Preiszonen stehen getrennt (zoned): App-Versionen vor 1.16 kennen die Art nicht und lesen nur tariffs
  return {
    version: 1, updated: store.updated, source: 'Netzblick-Tarifcrawler, Preise von den Seiten und Preisblättern der Lieferanten', suppliers,
    tariffs: tariffs.filter((t) => t.kind !== 'zones'), zoned: tariffs.filter((t) => t.kind === 'zones'),
  };
}
