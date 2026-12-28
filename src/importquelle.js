// Importierte Dateien als Datenquelle, ebenso Werte, die Netzblick über eine offizielle Schnittstelle holt (salzburg.js):
// Sie liegen nur auf dem Gerät. Nach außen sieht die Quelle aus wie das Smart-Meter-Portal (dieselben Adressen, dieselben
// Antworten), damit der Rest der App nichts davon wissen muss.

const Q = 900000;
const DAY = 86400000;
const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

/** Speicher im Arbeitsspeicher (Tests, und wenn das Gerät keine Datenbank anbietet) */
export function memoryBackend() {
  const m = new Map();
  return {
    kind: 'memory',
    get: async (k) => m.get(k),
    set: async (k, v) => { m.set(k, v); },
    clear: async () => { m.clear(); },
  };
}

/** Speicher in der Datenbank des Geräts (IndexedDB); fällt auf den Arbeitsspeicher zurück, wenn es sie nicht gibt */
export function deviceBackend(name = 'netzblick-import') {
  if (typeof indexedDB === 'undefined') return memoryBackend();
  let dbp = null;
  const fallback = memoryBackend();
  const open = () => (dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  }));
  const run = async (mode, fn, fb) => {
    let db;
    try { db = await open(); } catch { return fb(); }
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    kind: 'device',
    get: (k) => run('readonly', (s) => s.get(k), () => fallback.get(k)),
    set: (k, v) => run('readwrite', (s) => s.put(v, k), () => fallback.set(k, v)),
    clear: () => run('readwrite', (s) => s.clear(), () => fallback.clear()),
  };
}

/** Stunden- und Halbstundenwerte gleichmäßig auf Viertelstunden verteilen (die Energie bleibt gleich) */
export function toQuarters(points, intervalSec) {
  const n = Math.round(intervalSec / 900);
  if (n <= 1) return points;
  const out = [];
  for (const p of points) for (let i = 0; i < n; i++) out.push({ t: p.t + i * Q, v: p.v / n });
  return out;
}

const keyOf = (meter, flow, kind) => `s|${meter}|${flow}|${kind}`;
const VID = { consumption: { q: '1-0:1.8.0*H15', d: '1-0:1.8.0*H24' }, feedin: { q: '1-0:2.8.0*H15', d: '1-0:2.8.0*H24' } };

/** Stand der Leselogik. Fehlt er im Speicher, stammen die Werte aus Version 1.21 oder älter, siehe staleFor(). */
const READER = 2;

export class ImportStore {
  constructor(backend = memoryBackend()) {
    this.b = backend;
    this.meta = { v: 1, meters: [], operator: null };
    this.mem = new Map();
    this.epoch = 0; // steigt mit jedem Leeren: was davor begonnen hat, schreibt danach nichts mehr
  }

  async open() {
    try { const m = await this.b.get('meta'); if (m && Array.isArray(m.meters)) this.meta = m; } catch { /* leer anfangen */ }
    return this;
  }

  get empty() { return !this.meta.meters.length; }

  async series(meter, flow, kind) {
    const k = keyOf(meter, flow, kind);
    if (!this.mem.has(k)) {
      let s = null;
      try { s = await this.b.get(k); } catch { /* */ }
      this.mem.set(k, s && s.t && s.v ? s : { t: new Float64Array(0), v: new Float64Array(0) });
    }
    return this.mem.get(k);
  }

  /**
   * Ergebnis von analyse() übernehmen. Gleiche Zeitpunkte werden überschrieben, alles andere ergänzt.
   * meterId: wohin die Werte gehören, wenn die Datei keine Zählpunktnummer nennt (id „IMPORT“)
   * → {meters: [id], added: neue Werte, changed: ersetzte Werte mit anderem Betrag, total: Werte in der Datei}
   */
  async add(result, { meterId = null, operator = null } = {}) {
    const epoch = this.epoch;
    if (this.empty) this.meta.reader = READER;
    let added = 0, changed = 0, total = 0;
    const ids = [];
    for (const m of result.meters) {
      const id = m.id === 'IMPORT' ? (meterId || this.nextName()) : m.id;
      ids.push(id);
      let entry = this.meta.meters.find((x) => x.id === id);
      if (!entry) { entry = { id, flows: {} }; this.meta.meters.push(entry); }
      // eine Datei kann feine Werte und daneben Tageswerte enthalten (daily), etwa aus der Zeit vor der Freischaltung
      const sets = Object.entries(m.flows).flatMap(([name, f]) => {
        const flow = f.assumed && entry.dir ? entry.dir : name; // nennt die Datei keine Richtung, gilt, was hier schon einmal richtiggestellt wurde
        return [{ flow, interval: f.interval, points: f.points }, ...(f.daily ? [{ flow, interval: 86400, points: f.daily }] : [])];
      });
      for (const { flow, interval, points } of sets) {
        const kind = interval >= 86400 ? 'd' : 'q';
        const pts = kind === 'd' ? points.map((p) => ({ t: dayStart(p.t), v: p.v })) : toQuarters(points, interval);
        const old = await this.series(id, flow, kind);
        if (epoch !== this.epoch) return { meters: ids, added: 0, changed: 0, total };
        const map = new Map();
        for (let i = 0; i < old.t.length; i++) map.set(old.t[i], old.v[i]);
        const before = map.size;
        for (const p of pts) {
          if (!Number.isFinite(p.v) || !Number.isFinite(p.t)) continue;
          const was = map.get(p.t);
          if (was !== undefined && Math.abs(was - p.v) > 1e-9) changed++;
          map.set(p.t, p.v);
        }
        added += map.size - before;
        total += pts.length;
        const ts = Float64Array.from([...map.keys()].sort((a, b) => a - b));
        const vs = new Float64Array(ts.length);
        for (let i = 0; i < ts.length; i++) vs[i] = map.get(ts[i]);
        const s = { t: ts, v: vs };
        this.mem.set(keyOf(id, flow, kind), s);
        await this.b.set(keyOf(id, flow, kind), s);
        if (epoch !== this.epoch) return { meters: ids, added: 0, changed: 0, total };
        const info = (entry.flows[flow] ||= {});
        info[kind] = { from: ts[0], to: ts[ts.length - 1] + (kind === 'd' ? DAY : Q), count: ts.length, source: kind === 'q' ? Math.max(interval, info[kind]?.source || 0) : 86400 };
      }
    }
    if (operator) this.meta.operator = operator;
    this.meta.at = Date.now();
    await this.b.set('meta', this.meta);
    return { meters: ids, added, changed, total };
  }

  /**
   * Die Richtung war falsch erkannt: Werte eines Zählers von Verbrauch auf Einspeisung legen oder umgekehrt.
   * Gibt es beide, werden sie getauscht. Spätere Dateien ohne Angabe zur Richtung landen dann gleich richtig.
   */
  async turnFlow(meter) {
    const entry = this.meta.meters.find((m) => m.id === meter);
    if (!entry) return;
    for (const kind of ['q', 'd']) {
      const a = await this.series(meter, 'consumption', kind), b = await this.series(meter, 'feedin', kind);
      for (const [flow, s] of [['consumption', b], ['feedin', a]]) { this.mem.set(keyOf(meter, flow, kind), s); await this.b.set(keyOf(meter, flow, kind), s); }
    }
    const { consumption, feedin } = entry.flows;
    entry.flows = { ...(feedin ? { consumption: feedin } : {}), ...(consumption ? { feedin: consumption } : {}) };
    entry.dir = consumption ? 'feedin' : 'consumption';
    await this.b.set('meta', this.meta);
  }

  nextName() {
    for (let i = 1; ; i++) if (!this.meta.meters.some((m) => m.id === `Zähler ${i}`)) return `Zähler ${i}`;
  }

  /** Stand einer Quelle, die selbst nachlädt (salzburg.js): {id, at, meters: {Zählpunkt: {oldest, done}}} */
  async setApi(api) {
    this.meta.api = api;
    await this.b.set('meta', this.meta);
  }

  /** Inhalt eines anderen Speichers übernehmen, der eigene wird ersetzt */
  async adopt(other) {
    await this.clear();
    for (const m of other.meta.meters) for (const [flow, f] of Object.entries(m.flows)) for (const kind of Object.keys(f)) {
      const s = await other.series(m.id, flow, kind);
      this.mem.set(keyOf(m.id, flow, kind), s);
      await this.b.set(keyOf(m.id, flow, kind), s);
    }
    this.meta = other.meta;
    await this.b.set('meta', this.meta);
  }

  async clear() {
    this.epoch++;
    this.meta = { v: 1, meters: [], operator: null };
    this.mem.clear();
    await this.b.clear();
  }

  /** Bis Version 1.21 las Netzblick manche Dateien dieser Netzbetreiber falsch: Tageswerte als Viertelstunden, Zeiten um 15 Minuten versetzt */
  staleFor(operator) {
    return !this.empty && !this.meta.api && !this.meta.reader && ['tirol', 'graz', 'innsbruck'].includes(operator);
  }

  /** Letzter Zeitpunkt mit Werten (ms), über alle Zähler */
  get lastData() {
    let last = 0;
    for (const m of this.meta.meters) for (const f of Object.values(m.flows)) for (const k of Object.values(f)) last = Math.max(last, k.to || 0);
    return last || null;
  }

  /** Gröbstes Zeitraster der feinen Werte in Sekunden (900 = echte Viertelstundenwerte, 3600 = Stundenwerte) */
  get coarsest() {
    let c = 0;
    for (const m of this.meta.meters) for (const f of Object.values(m.flows)) if (f.q) c = Math.max(c, f.q.source || 900);
    return c || null;
  }

  /** Anzahl gespeicherter Werte */
  get count() {
    let n = 0;
    for (const m of this.meta.meters) for (const f of Object.values(m.flows)) for (const k of Object.values(f)) n += k.count || 0;
    return n;
  }

  /** Konto mit Zählpunkten, wie es das Portal nach der Anmeldung liefert */
  account(displayName = 'Importierte Daten') {
    return {
      identifier: 'IMPORT', email: '', salutation: '', displayName, token: 'Bearer import',
      operModesAtMeterPts: this.meta.meters.map((m) => ({
        legend: 'Verbrauch', meteringPointIdentifier: m.id, meteringPointDisplayName: m.id, category: 'Consumption', address: null,
        valueIdentifiers: Object.entries(m.flows).flatMap(([flow, f]) => Object.entries(f).map(([kind, k]) => ({
          identifier: VID[flow][kind], type: 'MeterReadingSequence', unit: 'kWh', cumulative: true, isActiveEnergy: true,
          measuringIntervalSeconds: kind === 'q' ? 900 : 86400,
          startTimestamp: new Date(k.from).toISOString(), endTimestamp: new Date(k.to).toISOString(),
        }))),
      })),
    };
  }

  /** Werte im Zeitraum [from, to) */
  async range(meter, flow, kind, from, to) {
    const s = await this.series(meter, flow, kind);
    let lo = 0, hi = s.t.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (s.t[mid] < from) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let i = lo; i < s.t.length && s.t[i] < to; i++) out.push({ t: s.t[i], v: s.v[i] });
    return out;
  }
}

const bucketStart = {
  daily: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()),
  monthly: (d) => new Date(d.getFullYear(), d.getMonth(), 1),
  yearly: (d) => new Date(d.getFullYear(), 0, 1),
};
const bucketEnd = {
  daily: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1),
  monthly: (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
  yearly: (d) => new Date(d.getFullYear() + 1, 0, 1),
};

function respond(vid, rows) {
  return [{
    name: 'Verbrauch', deviceExceptionStatus: null, isBasePrice: false, valueIdentifier: vid, isEmpty: rows.length === 0,
    data: rows.map((x) => ({
      startTimestamp: new Date(x.t).toISOString(), endTimestamp: new Date(x.e).toISOString(),
      value: x.v, reading: null, powerValue: null, price: null, emission: null, status: 'W', readingStatus: null,
    })),
  }];
}

const kindOf = (vid) => (String(vid).endsWith('*H15') ? 'q' : 'd');
const flowOfVid = (vid) => (String(vid).includes(':2.8.') ? 'feedin' : 'consumption');

/** Fake-HTTP über dem Importspeicher: beantwortet Anmeldung, Messreihen und Lastspitze wie das Portal */
export function importHttp(store, { displayName } = {}) {
  return async ({ url }) => {
    const u = new URL(url);
    const p = u.searchParams;
    if (u.pathname.endsWith('/api/account/login')) {
      if (store.empty) return { status: 200, data: { success: true, data: { linkedAccounts: [] } } };
      return { status: 200, data: { success: true, data: { linkedAccounts: [store.account(displayName)] } } };
    }
    const meter = p.get('meteringPointIdentifier');
    const vid = p.get('valueIdentifier');
    const from = new Date(p.get('from')).getTime();
    const to = new Date(p.get('to')).getTime();
    if (!meter || !Number.isFinite(from) || !Number.isFinite(to)) return { status: 400, data: null };
    if (u.pathname.endsWith('/values/normal')) {
      const kind = kindOf(vid), flow = flowOfVid(vid);
      const tp = p.get('timeParameter') || 'original';
      const pts = await store.range(meter, flow, kind, from, to);
      if (tp === 'original' && kind === 'q') return { status: 200, data: respond(vid, pts.map((x) => ({ t: x.t, e: x.t + Q, v: x.v }))) };
      const b = tp === 'original' ? 'daily' : tp;
      const map = new Map();
      for (const x of pts) {
        const k = bucketStart[b](new Date(x.t)).getTime();
        map.set(k, (map.get(k) || 0) + x.v);
      }
      return { status: 200, data: respond(vid, [...map.entries()].map(([t, v]) => ({ t, e: bucketEnd[b](new Date(t)).getTime(), v }))) };
    }
    if (u.pathname.includes('/api/maxPower/')) {
      const pts = await store.range(meter, flowOfVid(vid || p.get('name')), 'q', from, to);
      let best = null;
      for (const x of pts) if (!best || x.v > best.v) best = x;
      if (!best) return { status: 200, data: { value: null } };
      return { status: 200, data: { value: best.v * 4, startTimestamp: new Date(best.t).toISOString(), endTimestamp: new Date(best.t + Q).toISOString(), status: 'W', legend: vid } };
    }
    return { status: 404, data: null };
  };
}
