// Börsenpreise EPEX Spot Day-Ahead für Österreich, für dynamische Stromtarife.
// Quelle: Energy-Charts (Fraunhofer ISE), Daten: Bundesnetzagentur | SMARD.de, Lizenz CC BY 4.0.
// Seit 1.10.2025 in Viertelstunden, davor in Stunden. Die Preise für morgen gibt es ab etwa 13 Uhr.
//
//   GET https://api.energy-charts.info/price?bzn=AT&start=JJJJ-MM-TT&end=JJJJ-MM-TT
//   → {unix_seconds: [...], price: [EUR/MWh ...], unit: 'EUR / MWh', license_info}
//   start und end sind lokale Kalendertage (beide inklusive).
//
// Die API bremst viele Abfragen kurz hintereinander (HTTP 429). Darum lädt Netzblick fehlende Monate
// in einer einzigen Abfrage und hält jeden Monat im Gerät vor.
//
// Fällt Energy-Charts aus, holt Netzblick dieselben Preise direkt bei SMARD.de, der Plattform der Bundesnetzagentur.
// Dort liegt je Woche eine Datei, nr ist die Nummer der Preiszone (siehe ZONES):
//
//   GET https://www.smard.de/app/chart_data/{nr}/AT/index_quarterhour.json
//   → {timestamps: [Montag 0 Uhr in ms, ...]}
//   GET https://www.smard.de/app/chart_data/{nr}/AT/{nr}_AT_quarterhour_{Montag}.json
//   → {series: [[ms, EUR/MWh | null], ...]}
//   Stundenpreise vor Oktober 2025: hour statt quarterhour.

export const SPOT_URL = 'https://api.energy-charts.info/price';
export const SMARD_URL = 'https://www.smard.de/app/chart_data';
export const SPOT_SOURCE = {
  label: 'Energy-Charts (Fraunhofer ISE), Daten: Bundesnetzagentur | SMARD.de, CC BY 4.0',
  url: 'https://www.energy-charts.info/charts/price_spot_market/chart.htm?l=de&c=AT',
};
/** Quelle, solange SMARD für Energy-Charts einspringt */
export const SMARD_SOURCE = { label: 'Bundesnetzagentur | SMARD.de, CC BY 4.0', url: 'https://www.smard.de/home' };
/** Ab hier gibt es die Preiszone Österreich (Trennung von Deutschland) */
export const SPOT_SINCE = new Date(2018, 9, 1);
/** Ab hier gibt es Preise je Viertelstunde, davor je Stunde */
const QUARTER_SINCE = new Date(2025, 9, 1);
/** Nach einem Ausfall fragt Netzblick so lange gleich bei SMARD und erst dann wieder bei Energy-Charts */
const OUTAGE_MS = 10 * 60000;
/** Mehr Wochen lädt Netzblick bei SMARD nicht auf einmal (rund 14 Monate), die neuesten zuerst */
const MAX_WEEKS = 62;

/**
 * Preiszonen zum Vergleich: Österreich und die Nachbarn, deren Preise Energy-Charts frei (CC BY 4.0) weitergibt.
 * Die Slowakei fehlt: Für sie gibt es dort nur Daten zur privaten Nutzung.
 * smard: Nummer derselben Preiszone bei SMARD.de
 */
export const ZONES = [
  { id: 'AT', name: 'Österreich', short: 'AT', smard: 4170 },
  { id: 'DE-LU', name: 'Deutschland', short: 'DE', smard: 4169 },
  { id: 'CH', name: 'Schweiz', short: 'CH', smard: 259 },
  { id: 'CZ', name: 'Tschechien', short: 'CZ', smard: 261 },
  { id: 'HU', name: 'Ungarn', short: 'HU', smard: 262 },
  { id: 'SI', name: 'Slowenien', short: 'SI', smard: 260 },
  { id: 'IT-North', name: 'Italien Nord', short: 'IT', smard: 255 },
];

const PREFIX = 'nb.spot.';
const MAX_MONTHS = 40;
const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const nextMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1);
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export class SpotError extends Error {
  constructor(msg, { busy = false, retryAfter = null } = {}) {
    super(msg);
    this.busy = busy;
    this.retryAfter = retryAfter; // Sekunden, laut Antwort des Dienstes
  }
}

/**
 * Preis einer Kilowattstunde Energie im dynamischen Tarif, brutto in Cent.
 * spot: Börsenpreis in Cent/kWh netto; sup: {ct: Aufschlag Cent/kWh brutto, pct: Aufschlag % auf den Betrag des Börsenpreises}
 * Der Prozentaufschlag wirkt wie bei den Anbietern auf den Absolutbetrag, ist also auch bei negativen Preisen ein Aufschlag.
 */
export function dynamicPrice(spot, sup, vat = 0.2) {
  return (spot + Math.abs(spot) * ((sup.pct || 0) / 100)) * (1 + vat) + (sup.ct || 0);
}

/** Antwort von Energy-Charts → Monate {key: {start (ms), step (ms), p: [ct netto | null]}} */
export function parseSpot(data) {
  const t = (data && data.unix_seconds) || [];
  const v = (data && data.price) || [];
  const out = {};
  for (let i = 0; i < t.length; i++) {
    const ms = t[i] * 1000;
    const d = new Date(ms);
    const k = monthKey(d);
    let m = out[k];
    if (!m) {
      const next = i + 1 < t.length ? t[i + 1] * 1000 - ms : 900000;
      m = out[k] = { start: ms, step: next === 3600000 ? 3600000 : 900000, p: [] };
    }
    const idx = Math.round((ms - m.start) / m.step);
    m.p[idx] = v[i] == null ? null : Math.round(v[i] * 100) / 1000; // EUR/MWh → ct/kWh (3 Stellen)
  }
  for (const m of Object.values(out)) for (let i = 0; i < m.p.length; i++) if (m.p[i] === undefined) m.p[i] = null;
  return out;
}

/** Wochen von SMARD → ein Monat in derselben Form wie bei parseSpot; ohne Preise null. step: Raster in ms */
export function smardMonth(series, start, step) {
  const from = start.getTime(), to = nextMonth(start).getTime();
  const p = [];
  for (const [ms, eur] of series) if (ms >= from && ms < to && eur != null) p[Math.round((ms - from) / step)] = Math.round(eur * 100) / 1000;
  for (let i = 0; i < p.length; i++) if (p[i] === undefined) p[i] = null;
  return p.length ? { start: from, step, p } : null;
}

/** Woher die Preise gerade kommen, für den Quellenhinweis */
export const spotSource = (store) => (store && store.main.viaSmard ? SMARD_SOURCE : SPOT_SOURCE);

export class SpotStore {
  /**
   * http: wie platform.http ({method, url}) → {status, data, headers}
   * bzn: Preiszone; Österreich behält den alten Speicherplatz, Nachbarländer halten nur wenige Monate vor.
   * main: Speicher für Österreich. Er merkt sich für alle Länder, ob Energy-Charts gerade ausfällt.
   */
  constructor(http, { now = () => new Date(), bzn = 'AT', maxMonths, main = null } = {}) {
    this.http = http;
    this.now = now;
    this.bzn = bzn;
    this.prefix = bzn === 'AT' ? PREFIX : `${PREFIX}${bzn}.`;
    this.maxMonths = maxMonths || (bzn === 'AT' ? MAX_MONTHS : 3);
    this.months = new Map(); // 'JJJJ-MM' → {start, step, p, at, full}
    this.tried = new Map(); // 'JJJJ-MM' → {until, error}: bis dahin nicht neu fragen; error, wenn die Abfrage scheiterte
    this.pending = null;
    this.main = main || this;
    this.downUntil = 0; // so lange gilt Energy-Charts als ausgefallen
    this.viaSmard = false; // kamen die letzten Preise von SMARD?
  }

  /** Letzter Tag mit Preisen: morgen (ab etwa 13 Uhr veröffentlicht) */
  lastDay() {
    const n = this.now();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
  }

  /** Ist der Monat vollständig und alt genug, dass er sich nicht mehr ändert? */
  stable(start) {
    return nextMonth(start).getTime() + 2 * DAY < this.now().getTime();
  }

  read(key) {
    if (this.months.has(key)) return this.months.get(key);
    try {
      const raw = localStorage.getItem(this.prefix + key);
      if (raw) {
        const m = JSON.parse(raw);
        this.months.set(key, m);
        return m;
      }
    } catch { /* ignorieren */ }
    return null;
  }

  write(key, m) {
    this.months.set(key, m);
    try {
      let idx = JSON.parse(localStorage.getItem(this.prefix + 'index') || '[]').filter((k) => k !== key);
      idx.push(key);
      while (idx.length > this.maxMonths) {
        const old = idx.shift();
        localStorage.removeItem(this.prefix + old);
        this.months.delete(old);
      }
      localStorage.setItem(this.prefix + key, JSON.stringify(m));
      localStorage.setItem(this.prefix + 'index', JSON.stringify(idx));
    } catch { /* Speicher voll: nur im Speicher behalten */ }
  }

  /** Ist ein Monat vorhanden und aktuell genug? */
  fresh(start) {
    const m = this.read(monthKey(start));
    if (!m) return false;
    if (m.full) return true; // vollständiger, abgeschlossener Monat
    if (this.stable(start)) return false; // während des Monats gespeichert: einmal vollständig nachladen
    // laufender Monat: bis morgen vorhanden? Sonst nach einer Stunde erneut versuchen
    const lastNeeded = Math.min(nextMonth(start).getTime(), this.lastDay().getTime() + DAY) - m.step;
    const lastHave = m.start + (m.p.length - 1) * m.step;
    return lastHave >= lastNeeded || Date.now() - (m.at || 0) < 3600000;
  }

  /**
   * Lädt die Preise für [from, to), soweit es sie gibt (ab Oktober 2018 bis morgen).
   * Scheitert mit SpotError, wenn etwas davon nicht zu holen ist; schon geladene Monate bleiben verfügbar.
   */
  async ensure(from, to) {
    const first = from < SPOT_SINCE ? SPOT_SINCE : from;
    const lastDay = this.lastDay();
    const end = to > new Date(lastDay.getTime() + DAY) ? new Date(lastDay.getTime() + DAY) : to;
    if (first >= end) return;
    while (this.pending) await this.pending.catch(() => {});
    const missing = [];
    let failed = null;
    for (let m = monthStart(first); m < end; m = nextMonth(m)) {
      if (this.fresh(m)) continue;
      // nicht ständig neu fragen, wenn es (noch) keine Preise gibt oder kein Dienst antwortet
      const t = this.tried.get(monthKey(m));
      if (!t || t.until <= Date.now()) missing.push(m);
      else if (t.error) failed = t.error;
    }
    if (missing.length) {
      this.pending = this.load(missing);
      try { await this.pending; } finally { this.pending = null; }
    }
    if (failed) throw failed;
  }

  /** „Erneut versuchen“: nach einem Ausfall sofort wieder fragen. Wartezeiten, die der Dienst nennt, gelten weiter. */
  retry() {
    for (const [k, t] of this.tried) if (t.error && !t.error.busy) this.tried.delete(k);
  }

  /** Fehlende Monate holen: von Energy-Charts, bei einem Ausfall dieselben Preise von SMARD */
  async load(missing) {
    const wait = (ms, error = null) => { for (const m of missing) this.tried.set(monthKey(m), { until: Date.now() + ms, error }); };
    const main = this.main;
    wait(15 * 60000);
    let busy = null;
    for (const smard of main.downUntil > Date.now() ? [true, false] : [false, true]) {
      try {
        const months = await (smard ? this.fromSmard(missing) : this.fromCharts(missing));
        const at = Date.now();
        for (const m of missing) {
          const e = months[monthKey(m)];
          // fertig ist ein vergangener Monat von SMARD nur mit Preisen bis zum letzten Tag
          const whole = !smard || (e && e.start + e.p.length * e.step >= nextMonth(m).getTime());
          if (e) this.write(monthKey(m), { ...e, at, full: whole && this.stable(m) });
        }
        main.viaSmard = smard;
        if (!smard) main.downUntil = 0;
        else if (!busy) main.downUntil = Date.now() + OUTAGE_MS;
        return;
      } catch (e) {
        if (!e.busy) continue;
        busy = e;
        if (this !== main) break; // Nachbarländer warten kurz und fragen noch einmal, siehe spotpage.js
      }
    }
    main.downUntil = 0;
    // nach der Wartezeit des Dienstes wieder fragen dürfen, nach einem Ausfall in drei Minuten
    const error = busy || new SpotError('Die Börsenpreise sind gerade nicht erreichbar. Prüf deine Internetverbindung oder versuch es später noch einmal.');
    wait(busy ? Math.max(1, busy.retryAfter ?? 60) * 1000 : 3 * 60000, error);
    throw error;
  }

  /** Energy-Charts: alle fehlenden Monate in einer Abfrage */
  async fromCharts(missing) {
    const a = missing[0];
    const b = new Date(Math.min(nextMonth(missing[missing.length - 1]).getTime() - DAY, this.lastDay().getTime()));
    const r = await this.http({ method: 'GET', url: `${SPOT_URL}?bzn=${encodeURIComponent(this.bzn)}&start=${ymd(a)}&end=${ymd(startOfDay(b))}` });
    if (r.status === 429) {
      const ra = Number((r.headers && r.headers['retry-after']) || NaN);
      throw new SpotError('Der Dienst für Börsenpreise ist gerade ausgelastet. Bitte später erneut versuchen.', { busy: true, retryAfter: Number.isFinite(ra) && ra >= 0 ? ra : null });
    }
    if (r.status !== 200 || !r.data || !Array.isArray(r.data.unix_seconds)) throw new SpotError(`Energy-Charts: HTTP ${r.status}`);
    return parseSpot(r.data);
  }

  /** SMARD: je Woche eine Datei, vier zugleich. Ein Monat zählt nur, wenn alle seine Wochen da sind. */
  async fromSmard(missing) {
    const nr = ZONES.find((z) => z.id === this.bzn).smard;
    const get = async (name) => {
      const r = await this.http({ method: 'GET', url: `${SMARD_URL}/${nr}/AT/${name}.json` });
      if (r.status !== 200 || !r.data || typeof r.data !== 'object') throw new SpotError(`SMARD: HTTP ${r.status}`);
      return r.data;
    };
    const out = {};
    let room = MAX_WEEKS;
    for (const [res, step] of [['quarterhour', 900000], ['hour', 3600000]]) {
      const months = missing.filter((m) => (m >= QUARTER_SINCE) === (step === 900000)).reverse();
      if (!months.length || !room) continue;
      const weeks = (await get(`index_${res}`)).timestamps || [];
      const series = new Map(); // Montag → Preise der Woche
      const plan = [];
      for (const m of months) {
        const need = weeks.filter((t, i) => t < nextMonth(m).getTime() && (weeks[i + 1] ?? Infinity) > m.getTime());
        const more = need.filter((t) => !series.has(t));
        if (more.length > room) { room = 0; break; }
        room -= more.length;
        more.forEach((t) => series.set(t, null));
        plan.push([m, need]);
      }
      const queue = [...series.keys()];
      await Promise.all([1, 2, 3, 4].map(async () => {
        while (queue.length) {
          const t = queue.shift();
          try { series.set(t, (await get(`${nr}_AT_${res}_${t}`)).series || null); } catch { /* diese Woche fehlt, der Monat bleibt offen */ }
        }
      }));
      for (const [m, need] of plan) {
        const e = need.every((t) => series.get(t)) ? smardMonth(need.flatMap((t) => series.get(t)), m, step) : null;
        if (e) out[monthKey(m)] = e;
      }
    }
    if (!Object.keys(out).length) throw new SpotError('SMARD: keine Preise');
    return out;
  }

  /** Börsenpreis in Cent/kWh netto: Viertelstunde (15), Stundenmittel (60) oder Tagesmittel ('day') */
  at(t, interval = 15) {
    if (interval === 'day') return this.dayAvg(t);
    const m = this.read(monthKey(t));
    if (!m) return null;
    const i = Math.floor((t.getTime() - m.start) / m.step);
    if (i < 0 || i >= m.p.length) return null;
    if (interval === 60 && m.step === 900000) {
      const h0 = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours()).getTime();
      const j = Math.floor((h0 - m.start) / m.step);
      const vals = m.p.slice(Math.max(0, j), j + 4).filter((x) => x != null);
      return vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
    }
    return m.p[i];
  }

  /** Mittel eines Kalendertags (ungewichtet) */
  dayAvg(t) {
    const d0 = startOfDay(t).getTime();
    const m = this.read(monthKey(t));
    if (!m) return null;
    const i0 = Math.max(0, Math.floor((d0 - m.start) / m.step));
    const i1 = Math.min(m.p.length, Math.floor((d0 + DAY - m.start) / m.step));
    let s = 0, n = 0;
    for (let i = i0; i < i1; i++) if (m.p[i] != null) { s += m.p[i]; n++; }
    return n ? s / n : null;
  }

  /** Alle Werte in [from, to) als [{t, p}] (Cent/kWh netto), z. B. für ein Diagramm */
  series(from, to) {
    const out = [];
    for (let m = monthStart(from); m < to; m = nextMonth(m)) {
      const e = this.read(monthKey(m));
      if (!e) continue;
      e.p.forEach((p, i) => {
        const t = e.start + i * e.step;
        if (t >= from.getTime() && t < to.getTime()) out.push({ t: new Date(t), p, step: e.step });
      });
    }
    return out;
  }

  /** Mittel über [from, to) (ungewichtet), falls geladen */
  avg(from, to) {
    let s = 0, n = 0;
    for (const x of this.series(from, to)) if (x.p != null) { s += x.p; n++; }
    return n ? s / n : null;
  }
}
