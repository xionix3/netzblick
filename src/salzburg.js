// Salzburg Netz: offizielle Programmierschnittstelle (API) des Serviceportals, für Kundinnen und Kunden und von ihnen
// beauftragte Programme. Beschreibung des Netzbetreibers, gelesen am 28.12.2026:
// https://www.salzburgnetz.at/service/serviceportal/programmierschnittstelle.html (dort auch das PDF mit den Feldern)
//
//  POST https://api.salzburgnetz.at/api/v1/<Kategorie>
//       Authorization: Bearer <API-Schlüssel>      erstellt man selbst im Serviceportal, gilt höchstens zwei Jahre
//       {"GPNR": "12345678", "ZP": "AT004000…", "AB": "2025-11-03", "BIS": "2025-11-04", "FORMAT": "csv"}
//  anlage   Anlagendetails, auch je Kundennummer (daraus nimmt Netzblick nur die Zählpunktnummern)
//  profile  Lastprofil, nur je Zählpunkt, höchstens drei Jahre zurück; Aufbau der Zeilen: siehe dateiimport.js
//  Fehler:  {"error": "Unauthorized", "status": 401, "detail": "API-Token ist abgelaufen oder ungültig."}
//  Neue Werte gibt es einmal am Tag, zwischen 10 und 12 Uhr sind es laut Beschreibung mehr als 90 %. Mehrmals täglich
//  denselben Zeitraum abzufragen, soll man lassen: Netzblick holt nur, was fehlt, und die letzten Tage noch einmal.
//
// Gebaut nach der Beschreibung, noch ohne Probe mit einem echten Konto. Darum merkt sich der Client den Aufbau der
// Antworten (ohne Inhalte), damit man ihn schicken kann, wenn etwas nicht gelesen wird.

import { ApiError } from './api.js';
import { analyse, analyseObis, splitRows } from './dateiimport.js';
import { shape } from './erkundung.js';

export const SB_BASE = 'https://api.salzburgnetz.at/api/v1/';
export const SB_PORTAL = 'https://www.salzburgnetz.at/portal';
export const SB_INFO = 'https://www.salzburgnetz.at/service/serviceportal/programmierschnittstelle.html';

const DAY = 86400000;
const WINDOW = 92; // Tage je Abfrage
const HISTORY = 3 * 365; // so weit zurück gibt es Lastprofile (drei Jahre, ohne den Schalttag)
const AGAIN = 7; // die letzten Tage noch einmal holen: manche Werte kommen später oder werden ersetzt
const PREFIX = 'AT004000'; // Zählpunkte von Salzburg Netz (Strom)

const p2 = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const dayOf = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Kundennummer ohne Leerzeichen und Punkte */
export const cleanCustomer = (s) => String(s || '').replace(/[\s.\-/]/g, '');
/** Schlüssel so, wie er kopiert wurde: ohne Umbrüche und ohne ein mitkopiertes „Bearer“ */
export const cleanKey = (s) => String(s || '').replace(/^\s*bearer\s+/i, '').replace(/\s+/g, '');
/** Zählpunktnummer ohne Leerzeichen, null wenn sie nicht stimmen kann */
export function cleanMeter(s) {
  const x = String(s || '').replace(/[\s.]/g, '').toUpperCase();
  return /^AT\d{6}[0-9A-Z]{25}$/.test(x) ? x : null;
}

/** Alle Zählpunktnummern in einer Antwort, egal in welchem Feld; Strom von Salzburg Netz geht vor */
export function metersIn(data) {
  const text = typeof data === 'string' ? data : JSON.stringify(data == null ? '' : data);
  const find = (t) => [...new Set((t.match(/AT\d{6}[0-9A-Z]{25}/gi) || []).map((x) => x.toUpperCase()))];
  let all = find(text);
  if (!all.length) all = find(text.replace(/[\s.]/g, ''));
  const own = all.filter((x) => x.startsWith(PREFIX));
  return own.length ? own : all;
}

/** Die längste Liste gleichartiger Datensätze in einer JSON-Antwort */
function recordsIn(data, depth = 0) {
  if (!data || typeof data !== 'object' || depth > 5) return null;
  if (Array.isArray(data)) {
    const flat = data.filter((x) => x && typeof x === 'object' && !Array.isArray(x) && Object.values(x).filter((v) => v === null || typeof v !== 'object').length >= 3);
    if (flat.length && flat.length >= data.length / 2) return flat;
  }
  let best = null;
  for (const v of Object.values(data)) {
    const r = recordsIn(v, depth + 1);
    if (r && (!best || r.length > best.length)) best = r;
  }
  return best;
}

/** Steckt irgendwo in der Antwort eine leere Liste (und sonst kein Datensatz)? Dann gibt es für den Zeitraum nichts. */
const hasEmptyList = (v, depth = 0) => !!v && typeof v === 'object' && depth < 6
  && ((Array.isArray(v) && !v.length) || Object.values(v).some((x) => hasEmptyList(x, depth + 1)));

/** Antwort auf eine Lastprofil-Abfrage auswerten → wie analyse(); reason 'empty' heißt: für diesen Zeitraum gibt es nichts */
export function readProfile(data) {
  const nothing = { ok: false, reason: 'empty' };
  if (data == null) return nothing;
  let r;
  if (typeof data === 'string') {
    if (splitRows(data).rows.length < 3) return nothing; // leer, nur die Kopfzeile oder ein, zwei Werte
    r = analyse(data);
  } else {
    const rows = recordsIn(data);
    if (!rows) return hasEmptyList(data) || !Object.keys(data).length ? nothing : { ok: false, reason: 'format' };
    const header = [...new Set(rows.flatMap((x) => Object.keys(x)))];
    r = analyseObis(header, rows.map((x) => header.map((k) => (x[k] == null ? '' : String(x[k]))))) || { ok: false, reason: 'format' };
  }
  // Zeilen ohne einen einzigen Wert: der Zeitraum ist leer, die Antwort aber in Ordnung
  return !r.ok && (r.reason === 'no-values' || r.reason === 'too-few') ? nothing : r;
}

export class SalzburgApi {
  /** @param http async ({method, url, headers, data}) => {status, data} */
  constructor(http, { customer, key }) {
    this.http = http;
    this.customer = cleanCustomer(customer);
    this.key = cleanKey(key);
    this.log = [];
  }

  /** Aufbau einer Antwort festhalten, ohne Inhalte: Kopfzeile und Feldnamen ja, Werte nein */
  note(kind, res) {
    const d = res.data;
    let what;
    if (res.status >= 400 && d && typeof d === 'object') {
      // Fehlermeldungen sind allgemeine Sätze; Ziffern könnten Nummern der Kundin sein
      what = `${d.error || ''} ${d.detail || d.message || ''}`.trim().replace(/\d/g, '9').slice(0, 300);
    } else if (typeof d === 'string') {
      const lines = d.split(/\r\n|\n|\r/);
      const mask = (l) => l.replace(/[A-Za-zÄÖÜäöüß]/g, 'a').replace(/\d/g, '9');
      // die erste Zeile nur dann im Klartext, wenn sie eine Kopfzeile ist (keine längeren Ziffernfolgen)
      what = [`Text, ${lines.length} Zeilen`, ...lines.slice(0, 5).map((l, i) => (i === 0 && !/\d{3}/.test(l) ? l : mask(l)).slice(0, 220))].join('\n  ');
    } else what = JSON.stringify(shape(d), null, 1).slice(0, 4000);
    this.log = [...this.log.filter((x) => x.kind !== kind || x.status !== res.status), { kind, status: res.status, what }].slice(-6);
  }

  async post(kind, body = {}) {
    // Zeichen, die in keiner Kopfzeile stehen dürfen, ergäben sonst eine irreführende Meldung über die Verbindung
    if (!/^[\x21-\x7e]{8,}$/.test(this.key)) throw new ApiError('KEY_INVALID', 'Das ist kein vollständiger API-Schlüssel. Kopiere ihn im Serviceportal über das Symbol daneben.');
    let res;
    try {
      res = await this.http({
        method: 'POST',
        url: SB_BASE + kind,
        headers: { 'Content-Type': 'application/json', Accept: '*/*', Authorization: `Bearer ${this.key}` },
        data: { GPNR: this.customer, ...body },
      });
    } catch {
      throw new ApiError('NETWORK', 'Keine Verbindung zu Salzburg Netz. Prüfe die Internetverbindung.');
    }
    this.note(kind, res);
    const { status, data } = res;
    if (status >= 200 && status < 300) return data;
    const detail = data && typeof data === 'object' ? String(data.detail || data.message || '').slice(0, 160) : '';
    if (status === 401) throw new ApiError('KEY_INVALID', 'Salzburg Netz nimmt den API-Schlüssel nicht an. Er ist abgelaufen, gelöscht oder nicht vollständig kopiert.', status);
    if (status === 403) throw new ApiError('FORBIDDEN', 'Der API-Schlüssel gilt nicht für diese Kundennummer. Prüfe, ob sie stimmt.', status);
    if (status === 404) return null;
    if (status === 429) throw new ApiError('LIMIT', 'Salzburg Netz nimmt gerade keine weiteren Abfragen an. Versuch es später noch einmal.', status);
    if (status >= 500) throw new ApiError('SERVER', 'Salzburg Netz antwortet gerade nicht. Versuch es in ein paar Minuten noch einmal.', status);
    throw new ApiError('REJECTED', `Salzburg Netz hat die Abfrage abgelehnt${detail ? `: ${detail}` : '. Prüfe Kundennummer und Schlüssel.'}`, status);
  }

  /** Zählpunkte zur Kundennummer */
  async meters() {
    return metersIn(await this.post('anlage'));
  }

  /** Lastprofil eines Zählpunkts, from und to sind Tage */
  async profile(meter, from, to) {
    return readProfile(await this.post('profile', { ZP: meter, AB: isoDay(from), BIS: isoDay(to), FORMAT: 'csv' }));
  }

  /** Bericht über den Aufbau der Antworten, ohne Kundennummer, Schlüssel, Zählpunkt und Werte */
  report(version = '') {
    return ['Netzblick: Aufbau der Antworten von Salzburg Netz (ohne Inhalte)', `Netzblick ${version}`,
      ...this.log.map((x) => `\nPOST ${x.kind} → ${x.status}\n  ${x.what}`)].join('\n');
  }
}

/** Letzter Zeitpunkt mit Werten eines Zählpunkts (ms) */
function lastOf(store, meter) {
  const m = store.meta.meters.find((x) => x.id === meter);
  let last = 0;
  if (m) for (const f of Object.values(m.flows)) for (const k of Object.values(f)) last = Math.max(last, k.to || 0);
  return last;
}

/**
 * Fehlende Werte holen und im Speicher ablegen, die neuesten zuerst. Bricht etwas ab, bleibt das bisher Geholte, und
 * der nächste Aufruf macht dort weiter.
 * back: höchstens so viele Abschnitte in die Vergangenheit je Zählpunkt (Rest beim nächsten Aufruf)
 * onStep: ({meter, from, added}) nach jeder Abfrage
 * Wird der Speicher währenddessen geleert (Abmelden), endet der Abruf mit dem Fehler ABORTED und schreibt nichts mehr.
 * → {added, changed, done: alles bis zum Anfang geholt, empty: kein Zählpunkt hat Werte}
 */
export async function syncSalzburg(store, api, { meters = null, now = new Date(), back = Infinity, onStep = () => {} } = {}) {
  const old = store.meta.api && store.meta.api.id === 'salzburg' ? store.meta.api : { id: 'salzburg', at: 0, meters: {} };
  const info = { ...old, meters: { ...old.meters } };
  for (const m of meters || []) info.meters[m] ||= { oldest: null, done: false };
  const today = dayOf(now);
  const limit = addDays(today, -HISTORY);
  let added = 0, changed = 0;
  const epoch = store.epoch;
  const alive = () => { if (store.epoch !== epoch) throw new ApiError('ABORTED', 'Abgebrochen.'); };
  const save = () => { alive(); return store.setApi({ ...info, meters: { ...info.meters } }); };

  const take = async (meter, from, to) => {
    let r;
    try { r = await api.profile(meter, from, to); }
    catch (e) {
      // falls der heutige Tag als Ende nicht angenommen wird: bis gestern
      if (e.code !== 'REJECTED' || to < today || from >= addDays(today, -1)) throw e;
      r = await api.profile(meter, from, addDays(today, -1));
    }
    if (!r.ok) {
      if (r.reason === 'empty') return 0;
      throw new ApiError('FORMAT', 'Netzblick kann die Antwort von Salzburg Netz nicht lesen.');
    }
    // abgefragt war genau dieser Zählpunkt; fehlt er in den Zeilen oder steht er anders da, gilt trotzdem er
    const flows = Object.assign({}, ...r.meters.map((m) => m.flows));
    alive();
    const res = await store.add({ ok: true, meters: [{ id: meter, flows }] }, { operator: 'salzburg' });
    alive();
    added += res.added;
    changed += res.changed;
    return res.total;
  };

  for (const meter of Object.keys(info.meters)) {
    const st = (info.meters[meter] = { ...info.meters[meter] });
    const last = lastOf(store, meter);
    // bisher gar keine Werte (etwa Viertelstundenwerte erst jetzt eingeschaltet): von vorn nachsehen
    if (!last) Object.assign(st, { oldest: null, done: false });
    // vorwärts: was seit dem letzten Mal dazugekommen ist
    if (last && st.oldest) {
      let from = addDays(dayOf(last), -AGAIN);
      if (from < limit) from = limit;
      while (from < today) {
        const to = addDays(from, WINDOW) < today ? addDays(from, WINDOW) : today;
        await take(meter, from, to);
        await onStep({ meter, from, added });
        from = to;
      }
    }
    // zurück: vom ältesten geholten Tag bis zum Anfang der Aufzeichnung
    let to = st.oldest ? dayOf(st.oldest) : today;
    let gaps = 0;
    for (let n = 0; !st.done && n < back; n++) {
      if (to <= limit) { st.done = true; break; }
      const from = addDays(to, -WINDOW) > limit ? addDays(to, -WINDOW) : limit;
      let total;
      try { total = await take(meter, from, to); }
      catch (e) {
        // ältere Zeiträume, die der Netzbetreiber ablehnt, sind das Ende der Aufzeichnung und kein Fehler
        if (e.code === 'REJECTED' && st.oldest) { st.done = true; break; }
        if (e.code !== 'ABORTED') await save();
        throw e;
      }
      // zweimal hintereinander nichts: vor diesem Tag gab es noch keinen Smart Meter
      gaps = total ? 0 : gaps + 1;
      st.oldest = from.getTime();
      if (gaps >= 2) st.done = true;
      to = from;
      await save();
      await onStep({ meter, from, added });
    }
  }
  info.at = now.getTime();
  await save();
  return { added, changed, done: Object.values(info.meters).every((m) => m.done), empty: Object.keys(info.meters).every((m) => !lastOf(store, m)) };
}

/** Lohnt sich eine neue Abfrage? Nur, wenn gestern noch fehlt oder ältere Werte offen sind, und höchstens alle drei Stunden. */
export function syncDue(store, now = new Date()) {
  const a = store.meta.api;
  if (!a || a.id !== 'salzburg') return false;
  const age = now.getTime() - (a.at || 0);
  if (Object.values(a.meters).some((m) => !m.done)) return age > 5 * 60000;
  if (age < 3 * 3600000) return false;
  const lasts = Object.keys(a.meters).map((m) => lastOf(store, m)).filter(Boolean);
  return !lasts.length || Math.max(...lasts) < dayOf(now).getTime() || age > DAY;
}
