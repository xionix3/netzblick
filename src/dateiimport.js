// Exportdateien aus den Portalen der Netzbetreiber lesen, ohne etwas über den einzelnen Netzbetreiber zu wissen:
// Trennzeichen, Kopfzeile, Zeit- und Wertspalten, Einheit, Richtung und Zeitraster werden aus dem Inhalt erkannt.
// Excel-Dateien kommen als Zeilen aus tabellen.js. Reine Logik ohne Oberfläche und ohne Speicher.
// Zeiten gelten als Ortszeit des Geräts (in Österreich mit Sommerzeit).
import { binaryKind, markupTables, openBinary } from './tabellen.js';

const Q = 900000;
const HALF = 1800000;
const HOUR = 3600000;
const DAY = 86400000;

/** Bytes → Text: UTF-8 (mit oder ohne Kennung), UTF-16 (auch ohne Kennung), sonst Windows-1252 (ältere Exporte mit Umlauten) */
export function decodeBytes(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2));
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8.subarray(2));
  // UTF-16 ohne Kennung: jedes zweite Byte ist null
  const n = Math.min(u8.length, 400);
  let even = 0, odd = 0;
  for (let i = 0; i < n; i++) if (u8[i] === 0) { if (i % 2) odd++; else even++; }
  if (n >= 8 && Math.max(even, odd) > n * 0.3) return new TextDecoder(odd > even ? 'utf-16le' : 'utf-16be').decode(u8);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^\uFEFF/, ''); }
  catch { return new TextDecoder('windows-1252').decode(u8); }
}

/** Eine CSV-Zeile in Felder teilen, mit Anführungszeichen */
function splitLine(line, delim) {
  if (!line.includes('"')) return line.split(delim).map((x) => x.trim());
  const out = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Text → {delim, rows}. Das Trennzeichen ist jenes, das in den meisten Zeilen gleich viele Spalten ergibt. */
export function splitRows(text) {
  const lines = String(text).split(/\r\n|\n|\r/).filter((l) => l.trim() !== '');
  // manche Portale sagen Excel in der ersten Zeile, welches Trennzeichen gilt
  const sep = lines.length && /^"?sep=(.)"?$/i.exec(lines[0].trim());
  if (sep) { const rest = lines.slice(1); return { delim: sep[1], rows: rest.map((l) => splitLine(l, sep[1])), lines: rest }; }
  let best = { delim: ';', score: -1 };
  for (const delim of [';', '\t', '|', ',']) {
    const counts = new Map();
    for (const l of lines.slice(0, 400)) {
      const n = splitLine(l, delim).length;
      if (n >= 2) counts.set(n, (counts.get(n) || 0) + 1);
    }
    let top = 0;
    for (const c of counts.values()) top = Math.max(top, c);
    // Komma nur, wenn nichts anderes passt: es ist oft das Dezimalzeichen
    const score = top - (delim === ',' ? 0.5 : 0);
    if (score > best.score) best = { delim, score };
  }
  return { delim: best.delim, rows: lines.map((l) => splitLine(l, best.delim)), lines };
}

/** „1.234,56“, „0,123 kWh“, „1,234.56“, „12“ → Zahl. commaDecimal: in der Spalte ist das Komma das Dezimalzeichen. */
export function parseNumber(s, commaDecimal = null) {
  let x = String(s == null ? '' : s).trim().replace(/[   ]/g, '').replace(/[a-zA-Zµ%/€²³]+$/, '');
  if (x === '' || x === '-' || !/^[+-]?[\d.,']+(?:e[+-]?\d+)?$/i.test(x)) return null;
  x = x.replace(/'/g, '');
  const dot = x.lastIndexOf('.'), comma = x.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) x = comma > dot ? x.replace(/\./g, '').replace(',', '.') : x.replace(/,/g, '');
  else if (comma >= 0) x = commaDecimal === false ? x.replace(/,/g, '') : x.replace(',', '.');
  else if (dot >= 0 && commaDecimal === true) x = x.replace(/\./g, '');
  const v = Number(x);
  return Number.isFinite(v) ? v : null;
}

const pad4 = (y) => (y < 100 ? 2000 + y : y);

/**
 * Datum und Zeit aus einer Zelle → {y, m, d, H, M, S, time: hat Uhrzeit, off: Minuten zu UTC | null, range: ist ein Bereich, till: dessen Ende}
 * Versteht 31.12.2026, 31.12.26, 2026-12-31, 31/12/2026, jeweils mit „ 23:45[:00]“, ISO mit „T“ und Zone,
 * und Bereiche „31.12.2026 23:45 - 00:00“.
 */
export function parseDateTime(s) {
  const x = String(s == null ? '' : s).trim();
  if (x.length < 6 || !(x.charCodeAt(0) >= 48 && x.charCodeAt(0) <= 57)) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?/.exec(x)
    || /^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(x);
  let r = null;
  if (m) {
    r = { y: +m[1], m: +m[2], d: +m[3], H: m[4] == null ? 0 : +m[4], M: m[5] == null ? 0 : +m[5], S: m[6] == null ? 0 : +m[6], time: m[4] != null, off: null };
    if (m[7]) r.off = m[7] === 'Z' ? 0 : (m[7][0] === '-' ? -1 : 1) * (Number(m[7].slice(1, 3)) * 60 + Number(m[7].slice(-2)));
  } else {
    m = /^(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(x);
    if (m) r = { y: pad4(+m[3]), m: +m[2], d: +m[1], H: m[4] == null ? 0 : +m[4], M: m[5] == null ? 0 : +m[5], S: m[6] == null ? 0 : +m[6], time: m[4] != null, off: null };
  }
  if (!r || r.m < 1 || r.m > 12 || r.d < 1 || r.d > 31 || r.H > 24 || r.M > 59) return null;
  if (x.length > m[0].length) {
    const rest = x.slice(m[0].length);
    const zone = r.off == null && r.time && /^\s*(?:(MEZ|CET)|MESZ|CEST)\b/.exec(rest);
    if (zone) r.off = zone[1] ? 60 : 120;
    const e = /^\s*(?:-|–|bis)\s*(?:(\d{1,2})[./](\d{1,2})[./](\d{2,4})\s+)?(\d{1,2}):(\d{2})/.exec(rest);
    if (e) {
      r.range = true;
      r.till = { y: e[3] ? pad4(+e[3]) : r.y, m: e[2] ? +e[2] : r.m, d: e[1] ? +e[1] : r.d, H: +e[4], M: +e[5], S: 0, dated: !!e[1] };
    }
  }
  return r;
}

/** Nur eine Uhrzeit: „23:45“, „23:45:00“, „00:00 - 00:15“, „0:15 Uhr“ → {H, M, range, till} */
export function parseTime(s) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*Uhr)?(\s*(?:-|–|bis)\s*(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*Uhr)?)?$/.exec(String(s == null ? '' : s).trim());
  if (!m || +m[1] > 24 || +m[2] > 59) return null;
  return m[3] ? { H: +m[1], M: +m[2], range: true, till: { H: +m[4], M: +m[5] } } : { H: +m[1], M: +m[2], range: false };
}

const METER_ID = /AT\d{6}[0-9A-Z]{25}/i; // Zählpunktnummer: AT + 31 Zeichen
const COMMUNITY_ID = /^AT\d{6}0{2,}[A-Z]C\d/i; // Nummer einer Energiegemeinschaft („…RC100298…“), kein Zählpunkt
const meterIdIn = (s) => { const m = METER_ID.exec(String(s).replace(/[\s.]/g, '')); return m && !COMMUNITY_ID.test(m[0]) ? m[0].toUpperCase() : null; };

/* ------------------------------------------------------------ Was die Überschriften bedeuten */

const SKIP_COL = /zählerstand|zaehlerstand|z[äa]hlerst|\bstand\b|reading|status|qualit|plausib|ersatz|kennz|\bart\b|typ\b|obis|temperatur|preis|kosten|€|eur\b|co2|blind|kvar|nummer\b|\bnr\b|messintervall|auflösung|aufloesung|\bdauer\b|zeitumstellung/i;
// Anteile aus einer Energiegemeinschaft sind gerechnet und keine Messwerte an diesem Zähler
const SHARE_COL = /\banteil|eigendeckung|eigenverbrauch|gemeinschaftsnutzung|\benergiegemeinschaft\b|deckung durch|zugeteilt|zuteilung/i;
const FEED_WORD = /einsp|feed.?in|einliefer|lieferung|erzeug|rückliefer|rueckliefer|überschuss|ueberschuss|export|generation|produktion|2\.8\.\d/i;
const USE_COL = /verbrauch|bezug|consumption|entnahme|wirkenergie|energie|menge|wert|value|kwh|\bwh\b|1\.8\.\d|leistung|\bkw\b|(?:^|\s)(?:[+-]a|a[+-])(?:$|[\s[(])/i;
const TARIFF_COL = /\b(ht|nt|hochtarif|niedertarif|tarif\s*[12]|t[12])\b|[12]\.8\.[12]/i;
const COUNTER_COL = /zählerstand|zaehlerstand|z[äa]hlerst|\bstand\b|reading/i;
const REST_COL = /\brest|überschuss|ueberschuss/i; // „Restnetzbezug“: was die Energiegemeinschaft nicht gedeckt hat
const TOTAL_COL = /\bgesamt/i;
const USE_WORD = /verbrauch|bezug|consumption|entnahme|1\.8\.\d/i;
/** Hinter der Zählpunktnummer steht die Bedeutung, davor ein selbst gewählter Name („PV-Überschuss - AT001… - Verbrauch“) */
const meaning = (hd) => { const m = METER_ID.exec(hd); const rest = m ? hd.slice(m.index + m[0].length) : ''; return /[a-z]{2}/i.test(rest) ? rest : hd; };
/** Richtung laut Text, null = sagt er nicht. „Gesamtverbrauch (bei Teilnahme gem. Erzeugung)“ ist Verbrauch: das erste Wort zählt */
const flowOfText = (text) => {
  const f = text.search(FEED_WORD), u = text.search(USE_WORD);
  if (f < 0 && u < 0) return /(?:^|\s)(?:-a|a-)(?:$|[\s[(])/i.test(text) ? 'feedin' : /(?:^|\s)(?:\+a|a\+)(?:$|[\s[(])/i.test(text) ? 'consumption' : null;
  return f >= 0 && (u < 0 || f <= u) ? 'feedin' : 'consumption';
};
/** Kleinerer Rang geht vor: Gesamtmenge, einfache Angabe, Rest neben einer Energiegemeinschaft */
const rankOfText = (text) => (REST_COL.test(text) ? 2 : TOTAL_COL.test(text) ? 0 : 1);

const unitOf = (head) => {
  const hd = head.toLowerCase();
  if (/mwh/.test(hd)) return 'MWh';
  if (/kwh/.test(hd)) return 'kWh';
  if (/(^|[^a-z])wh([^a-z]|$)/.test(hd)) return 'Wh';
  if (/(^|[^a-z])kw([^a-z]|$)|leistung/.test(hd)) return 'kW';
  if (/(^|[^a-z])w([^a-z]|$)/.test(hd)) return 'W';
  return null;
};
const isPower = (unit) => unit === 'kW' || unit === 'W';
const UNIT_CELL = /^\W*(?:[km]?wh|kw)\W*$/i;

/** Faktor auf kWh; step: wie lange ein Leistungswert gilt (ms) */
const factorOf = (unit, step) => (unit === 'MWh' ? 1000 : unit === 'Wh' ? 0.001 : unit === 'kW' ? step / HOUR : unit === 'W' ? step / HOUR / 1000 : 1);

const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });

/**
 * OBIS-Kennzahl → {flow, rank} (kleinerer Rang geht vor) oder null, wenn die Zeile nichts über diesen Zähler sagt.
 * 1.x ist Bezug, 2.x Einspeisung. Mit Energiegemeinschaft: G.01 ist die Gesamtmenge am Zähler, P.01 der Rest vom oder
 * ans Netz; G.02 und G.03 sind gerechnete Anteile an der Gemeinschaft und keine Messwerte.
 */
export function obisRole(code) {
  const m = /(?:^|:)\s*([12])\.\d{1,2}\.\d{1,3}(?:\*\w+)?(?:\s*([GP])\.?(\d{2})T?)?\s*$/i.exec(String(code == null ? '' : code).trim());
  if (!m) return null;
  const rank = { G01: 0, '': 1, P01: 2 }[m[2] ? m[2].toUpperCase() + m[3] : ''];
  return rank === undefined ? null : { flow: m[1] === '2' ? 'feedin' : 'consumption', rank };
}

/** Kennzahl irgendwo in einem Text, etwa „Restnetzbezug (1-1:1.9.0 P.01)“ → {flow, rank} | 'share' | null */
function obisIn(text) {
  const m = /\d-\d+:\s*([12]\.\d{1,2}\.\d{1,3}(?:\*\w+)?(?:\s*[GP]\.?\d{2}T?)?)/i.exec(String(text));
  return m ? obisRole(m[1]) || 'share' : null;
}

/* ------------------------------------------------------------ Zeitpunkte */

/** Kalenderzeit als Zahl, ohne Zeitzone: zum Rechnen mit dem, was in der Datei steht */
const wallOf = (p) => Date.UTC(p.y, p.m - 1, p.d, p.H, p.M, p.S || 0);

/**
 * Ortszeit → Zeitpunkt, für die Zeilen einer Messreihe der Reihe nach. Die Stunde, die es im Herbst zweimal gibt, steht in den
 * Dateien zweimal mit derselben Uhrzeit: beim zweiten Mal ist die spätere gemeint. Uhrzeiten, die es im Frühjahr nicht gibt:
 * gap 1 = genau der Moment der Umstellung (als Ende von 01:45 brauchbar), gap 2 = mitten in der übersprungenen Stunde.
 */
function localClock() {
  const seen = new Set();
  return (p) => {
    if (p.off != null) return { t: wallOf(p) - p.off * 60000, gap: 0 };
    const x = new Date(p.y, p.m - 1, p.d, p.H, p.M, p.S || 0);
    let t = x.getTime();
    if (p.H < 24 && x.getHours() !== p.H) {
      const before = new Date(p.y, p.m - 1, p.d, p.H, p.M - 1);
      return { t, gap: before.getMinutes() === (p.M + 59) % 60 && before.getHours() === (p.M ? p.H : (p.H + 23) % 24) ? 1 : 2 };
    }
    if (seen.has(t)) {
      const again = new Date(t + HOUR);
      if (again.getHours() === x.getHours() && again.getDate() === x.getDate()) t += HOUR;
    }
    seen.add(t);
    return { t, gap: 0 };
  };
}

/** Dauer einer Zeile in Minuten → Raster: 15, 30, 60 Minuten oder ein Tag; 0 = gröber; null = passt zu nichts (Zeitumstellung) */
function gridOf(min) {
  if (min == null) return null;
  if (min >= 13 && min <= 16) return Q;
  if (min >= 28 && min <= 31) return HALF;
  if (min >= 57 && min <= 61) return HOUR;
  if (min >= 1380 && min <= 1501) return DAY;
  return min > 1501 ? 0 : null;
}

/** Häufigster Abstand zweier Zeitpunkte (aufsteigend sortiert) */
function commonStep(ts) {
  const diffs = new Map();
  for (let i = 1; i < ts.length; i++) { const d = ts[i] - ts[i - 1]; if (d > 0) diffs.set(d, (diffs.get(d) || 0) + 1); }
  let step = null, top = 0;
  for (const [d, n] of diffs) if (n > top) { top = n; step = d; }
  return step;
}

const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const minutesOf = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };

/**
 * Eine Messreihe einordnen: Zeitraster, Zeitpunkt am Anfang oder am Ende, einzelne Tageswerte zwischen den feinen Werten.
 * pts: [{t, v, gap, grid}], grid aus Anfang und Ende der Zeile (undefined, wenn die Datei nur einen Zeitpunkt nennt)
 * hint: 'start' | 'end' | null, was Überschrift oder Zählerstände über den Zeitpunkt verraten
 * strict: ohne Hinweis nur dann „Ende“, wenn die Reihe um 00:15 beginnt und um 00:00 endet
 * → {interval, stamp, step, fine: Map(t → v), daily: Map(Tagesbeginn → v)} oder {reason}
 */
function settle(pts, { hint = null, strict = false, hasTime = true } = {}) {
  const list = pts.filter((p) => p.gap !== 2).sort((a, b) => a.t - b.t || b.gap - a.gap);
  const explicit = list.length > 0 && list[0].grid !== undefined;
  const fine = new Map(), daily = new Map();
  if (explicit) {
    const n = new Map();
    for (const p of list) if (p.grid) n.set(p.grid, (n.get(p.grid) || 0) + 1);
    if (!n.size && list.some((p) => p.grid === 0)) return { reason: 'too-coarse' };
    const base = [...n.keys()].sort((a, b) => n.get(b) - n.get(a))[0];
    if (base) {
      const grid = [...n.keys()].filter((g) => g < DAY && (n.get(g) >= 3 || g === base)).sort((a, b) => a - b)[0] || DAY;
      for (const p of list) {
        if (p.gap || p.v == null) continue;
        const g = p.grid === null ? base : p.grid;
        if (g === DAY) daily.set(dayStart(p.t), p.v);
        else if (g === grid) fine.set(p.t, p.v);
      }
      return { interval: grid, stamp: 'start', step: grid, fine, daily };
    }
  }

  const times = list.filter((p) => !p.gap).map((p) => p.t);
  const step = commonStep(times);
  if (step == null) return { reason: 'too-few' };
  if (step > DAY * 1.5) return { reason: 'too-coarse' };
  const interval = !hasTime || step > HOUR * 1.5 ? DAY : step <= Q * 1.5 ? Q : step <= HOUR * 0.75 ? HALF : HOUR;
  const first = times[0], last = times[times.length - 1];

  if (interval === DAY) {
    // Tageswert um 00:00: der Tag beginnt hier, außer die Reihe läuft vom Zweiten bis zum Ersten oder die Überschrift sagt „Ende“
    const a = new Date(first), b = new Date(last);
    const stamp = hasTime && hint !== 'start' && (hint === 'end' || (a.getDate() === 2 && b.getDate() === 1 && !minutesOf(first) && !minutesOf(last))) ? 'end' : 'start';
    for (const p of list) if (p.v != null) daily.set(dayStart(stamp === 'end' ? p.t - 60000 : p.t), p.v);
    return { interval, stamp, step: DAY, fine, daily };
  }

  // Folgen von Zeitpunkten im Abstand eines Tages mitten in einer feinen Reihe sind Tageswerte
  // (so exportieren Portale die Zeit, bevor Viertelstundenwerte freigeschaltet wurden)
  const runs = [];
  for (let i = 0; i < list.length;) {
    let j = i;
    while (j + 1 < list.length && Math.abs(list[j + 1].t - list[j].t - DAY) <= HOUR * 1.1) j++;
    if (j - i >= 3) runs.push([i, j]);
    i = j + 1;
  }
  const lead = runs.length && runs[0][0] === 0 ? runs[0][1] + 1 : 0; // die feine Reihe beginnt nach den Tageswerten

  // Ohne Hinweis: 00:15 bis 00:00 heißt Ende, 00:00 bis 23:45 heißt Anfang
  const g = interval / 60000, mF = minutesOf(lead && list[lead] ? list[lead].t : first), mL = minutesOf(last);
  const stamp = hint || (lead ? (mL === 0 ? 'end' : 'start')
    : (mF === g && (mL === 0 || !strict)) || (!strict && mL === 0 && mF !== 0) ? 'end' : 'start');
  const back = stamp === 'end' ? interval : 0;

  // An den Rändern einer Folge entscheidet das über einen Eintrag: 00:00 gehört zur feinen Reihe oder zum letzten Tag
  const day = new Uint8Array(list.length);
  for (const [i, j] of runs) {
    const from = i > 0 && list[i].t - list[i - 1].t < HOUR * 1.5 && stamp === 'end' ? i + 1 : i;
    const to = j + 1 < list.length && list[j + 1].t - list[j].t < HOUR * 1.5 && stamp === 'start' ? j - 1 : j;
    day.fill(1, from, to + 1);
  }
  const small = step < Q * 0.9; // feiner als Viertelstunden: je Viertelstunde zusammenzählen
  list.forEach((p, i) => {
    if (p.v == null) return;
    if (day[i]) { daily.set(dayStart(back ? p.t - 60000 : p.t), p.v); return; }
    if (p.gap && !back) return;
    if (small) { const t = Math.floor((p.t - (back ? step : 0)) / Q) * Q; fine.set(t, (fine.get(t) || 0) + p.v); return; }
    // die übersprungene Stunde im Frühjahr: 02:00 und 03:00 sind derselbe Moment, der erste Eintrag ist das Ende von 01:45
    if (back && fine.has(p.t - back) && list[i - 1].gap) return;
    fine.set(p.t - back, p.v);
  });
  return { interval, stamp, step: small ? step : interval, fine, daily };
}

/* ------------------------------------------------------------ Ergebnis zusammensetzen */

/** Tagesgang einer PV-Anlage: zwischen 22 und 4 Uhr so gut wie nichts, der Großteil zwischen 9 und 16 Uhr */
function looksSolar({ interval, points }) {
  if (interval > 3600) return false;
  let sum = 0, night = 0, noon = 0;
  const days = new Set();
  for (const { t, v } of points) {
    const h = new Date(t).getHours();
    sum += v;
    if (h >= 22 || h < 4) night += v;
    else if (h >= 9 && h < 16) noon += v;
    if (v > 0) days.add(Math.floor(t / DAY));
  }
  return days.size >= 3 && sum > 0.5 && night < sum * 0.01 && noon > sum * 0.6;
}

/** Hoch- und Niedertarif als eigene Reihen: zusammenzählen, außer es gibt auch die Gesamtmenge */
function withRegisters(list) {
  const parts = list.filter((s) => s.tariff);
  if (!parts.length) return list;
  const rest = list.filter((s) => !s.tariff);
  if (rest.length || parts.length === 1) return rest.length ? rest : parts;
  const add = (maps) => { const m = new Map(); for (const x of maps) for (const [t, v] of x) m.set(t, (m.get(t) || 0) + v); return m; };
  return [{ ...parts[0], set: { ...parts[0].set, fine: add(parts.map((s) => s.set.fine)), daily: add(parts.map((s) => s.set.daily)) } }];
}

/**
 * Einzelne Reihen → Ergebnis. series: [{meter, flow, rank, unit, set (von settle), column}]
 * Je Zählpunkt und Richtung gilt das feinste Raster. Fehlt der Wert mit dem besten Rang (Gesamtmenge), springt für diesen
 * Zeitpunkt der nächste ein: Vor dem Beitritt zu einer Energiegemeinschaft steht nur der Bezug vom Netz in der Datei.
 */
function assemble(series, info) {
  const targets = new Map();
  for (const s of series) {
    const k = `${s.meter}|${s.flow}`;
    if (!targets.has(k)) targets.set(k, []);
    targets.get(k).push(s);
  }
  const meters = new Map(), units = [], columns = [], ignored = new Set(info.ignored || []);
  let from = Infinity, to = -Infinity, count = 0, days = 0, coarse = 0, stamp = 'start';
  for (const list of targets.values()) {
    // Energie geht vor Leistung, falls beides in der Datei steht
    const energy = withRegisters(list.filter((s) => !isPower(s.unit)));
    const pick = (energy.length ? energy : withRegisters(list)).sort((a, b) => a.rank - b.rank || (b.set.fine.size + b.set.daily.size) - (a.set.fine.size + a.set.daily.size));
    for (const s of list) if (energy.length && isPower(s.unit) && s.column) ignored.add(s.column);
    const grids = pick.filter((s) => s.set.fine.size).map((s) => s.set.interval);
    const interval = grids.length ? Math.min(...grids) : DAY;
    const fine = new Map(), daily = new Map();
    for (const s of pick) {
      const f = factorOf(s.unit, s.set.step);
      let used = 0;
      if (s.set.interval === interval && interval < DAY) for (const [t, v] of s.set.fine) if (!fine.has(t)) { fine.set(t, v * f); used++; }
      // Tageswerte in kW sind keine Energie
      if (!isPower(s.unit)) for (const [t, v] of s.set.daily) if (!daily.has(t)) { daily.set(t, v * f); used++; }
      if (used) {
        if (!units.includes(s.unit)) units.push(s.unit);
        if (s.column && !columns.includes(s.column)) columns.push(s.column);
        if (s.set.stamp === 'end') stamp = 'end';
      } else if (s.column) ignored.add(s.column);
    }
    const sorted = (m) => [...m].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
    const points = sorted(interval < DAY ? fine : daily);
    if (!points.length) continue;
    const { meter, flow } = list[0];
    const m = meters.get(meter) || { id: meter, flows: {} };
    meters.set(meter, m);
    m.flows[flow] = { interval: interval / 1000, points };
    if (pick.every((s) => s.assumed)) m.flows[flow].assumed = true;
    if (interval < DAY && daily.size) { m.flows[flow].daily = sorted(daily); days += daily.size; }
    from = Math.min(from, points[0].t);
    to = Math.max(to, points[points.length - 1].t + interval);
    count += points.length;
    coarse = Math.max(coarse, interval / 1000);
  }
  if (count < 3) return fail('too-few', { info });
  // Die Datei sagt nichts zur Richtung, aber nachts ist nichts und mittags am meisten: Das ist eine PV-Anlage
  for (const m of meters.values()) {
    const f = m.flows.consumption;
    if (f && f.assumed && !m.flows.feedin && looksSolar(f)) m.flows = { feedin: f };
  }
  return {
    ok: true,
    meters: [...meters.values()],
    info: { ...info, interval: coarse, stamp, units, from, to, count, days, fromReadings: series.some((s) => s.fromReadings), columns, ignored: [...ignored].filter((x) => !columns.includes(x)) },
  };
}

const NO_VALUES = ['too-few', 'too-coarse', 'no-times'];
/** Warum hat eine Datei nichts Brauchbares ergeben? Der aussagekräftigste Grund gewinnt. */
const worst = (reasons) => NO_VALUES.slice().reverse().find((r) => reasons.includes(r)) || 'no-values';

/* ------------------------------------------------------------ Lastprofil mit OBIS-Spalte */
// Eine Zeile je Zeitpunkt, Zählpunkt und Kennzahl. So liefert Salzburg Netz die Werte:
//   Datum;Uhrzeit;UTC;Zählpunktbezeichnung;OBIS;OBIS Kurzbeschreibung;Wert;Einheit;Qualität Beschreibung
//   03.11.2022;00:00:00;+1;AT004000…;1-1:1.9.0 P.01;Restverbrauch/-einspeisung;0,02300000000000;kWh;Wert ist gültig(L1)
// Die Richtung steht in der Kennzahl, nicht in der Beschreibung („Restverbrauch/-einspeisung“ passt auf beide).

/** „+1“, „+2“, „+01:00“, „1“ → Minuten zu UTC, sonst null */
function utcMinutes(s) {
  const m = /^(?:UTC)?\s*([+-]?)(\d{1,2})(?::?(\d{2}))?$/i.exec(String(s == null ? '' : s).trim());
  return m && +m[2] <= 14 ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + Number(m[3] || 0)) : null;
}

const HEAD_OBIS = /^\W*obis(?:[ -]?(?:code|kennzahl|kennziffer))?$/i;

/**
 * Zeilen mit OBIS-Spalte auswerten. header: Spaltennamen, rows: Zellen als Text.
 * → wie analyse(), oder null, wenn es kein solches Lastprofil ist
 */
export function analyseObis(header, rows, { delim = ';', meter: known = null } = {}) {
  const at = (re) => header.findIndex((x) => re.test(String(x)));
  const cObis = at(HEAD_OBIS);
  const cValue = at(/^\W*(?:wert|messwert|value|verbrauch|menge)\b/i);
  const cDate = at(/datum|^\W*date\b|zeitpunkt|zeitstempel|timestamp|^\W*(?:von|beginn|start)/i);
  if (cObis < 0 || cValue < 0 || cDate < 0) return null;
  const cTime = at(/uhrzeit|^\W*(?:zeit|time)$/i);
  const cEnd = header.findIndex((x, i) => i !== cDate && /^\W*(?:end|bis\b)/i.test(String(x)));
  const cUtc = at(/^\W*utc|offset/i);
  const cMeter = at(/hlpunkt|metering.?point|^\W*zp\b/i); // auch mit zerstörtem „ä“
  const cUnit = at(/einheit|\bunit\b/i);
  const info = { delim, rows: rows.length, header };
  const cells = sampleOf(rows.map((r) => String(r[cValue] == null ? '' : r[cValue])).filter(Boolean));
  const commaDecimal = decimalOf(cells);

  // steht in der Spalte gar keine Kennzahl, passt die allgemeine Auswertung besser
  if (!rows.some((r) => /(?:^|:)\s*[12]\.\d{1,2}\.\d/.test(String(r[cObis] == null ? '' : r[cObis])))) return null;

  const groups = new Map();
  let used = 0, meterNow = known;
  for (const r of rows) {
    const role = obisRole(r[cObis]);
    if (!role && !r[cValue]) meterNow = meterIdIn(r.join(' ')) || meterNow; // Zwischenzeile „Zählpunkt: AT…“
    const d = role && parseDateTime(r[cDate]);
    const v = d && parseNumber(r[cValue], commaDecimal);
    if (!d || v == null) continue;
    if (cTime >= 0) { const t = parseTime(r[cTime]); if (!t) continue; d.H = t.H; d.M = t.M; }
    if (d.off == null && cUtc >= 0) d.off = utcMinutes(r[cUtc]);
    const unit = (cUnit >= 0 && unitOf(String(r[cUnit]))) || unitOf(String(header[cValue])) || 'kWh';
    const meter = (cMeter >= 0 && meterIdIn(r[cMeter] || '')) || meterNow || 'IMPORT';
    const key = `${meter}|${String(r[cObis]).trim()}|${unit}`;
    let g = groups.get(key);
    if (!g) { g = { meter, unit, flow: role.flow, rank: role.rank, tariff: /\.8\.[12]\b/.test(r[cObis]), clock: localClock(), pts: [] }; groups.set(key, g); }
    const p = { ...g.clock(d), v };
    if (cEnd >= 0) { const e = parseDateTime(r[cEnd]); p.grid = e ? gridOf((wallOf(e) - wallOf(d)) / 60000 + (e.S === 59 ? 1 / 60 : 0)) : null; }
    g.pts.push(p);
    used++;
  }
  if (!used) return fail('no-values', { info });

  const series = [], reasons = [];
  for (const g of groups.values()) {
    const set = settle(g.pts, { strict: true });
    if (set.reason) reasons.push(set.reason);
    else series.push({ meter: g.meter, flow: g.flow, rank: g.rank, unit: g.unit, set, column: String(header[cValue]), tariff: g.tariff });
  }
  return series.length ? assemble(series, info) : fail(worst(reasons), { info });
}

/* ------------------------------------------------------------ Allgemeine Auswertung */

/** Höchstens n Einträge, gleichmäßig über die ganze Liste verteilt */
function sampleOf(list, n = 400) {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]);
}
const decimalOf = (cells) => (cells.some((x) => /\d,\d/.test(x)) ? true : cells.some((x) => /\d\.\d/.test(x)) ? false : null);
const isBlank = (x) => x == null || x === '' || /^(?:-+|n\/?a|null|nan|#nv)$/i.test(x);
const isDate = (x) => !!x && !!parseDateTime(x);
/** Text, der weder Datum noch Uhrzeit noch Zahl ist */
const isLabel = (x) => !isBlank(x) && parseNumber(x) == null && !parseTime(x) && !isDate(x);

/**
 * Was verraten die Zeilen vor der Tabelle? Kennzahl („1-1:2.9.0 P.01“), Richtung („Energierichtung;Netzbezug“,
 * „Lieferrichtung: Bezug“ oder nur „Strom - Einspeisung“), Zählpunkt und Einheit. rows: nur die Zellen, die zum Block gehören
 */
function preamble(rows) {
  const lines = rows.map((r) => r.filter(Boolean)).filter((r) => r.length);
  const last = (f) => lines.map(f).filter(Boolean).pop() || null;
  const text = lines.map((r) => r.join(' ')).join(' ');
  const role = last((r) => obisIn(r.join(' ')) || r.map(obisRole).find(Boolean));
  const labelled = last((r) => {
    const m = /(?:richtung|direction)\W*(.*)/i.exec(r.join(' '));
    return m && (/einspeis|rückliefer|erzeug|generation|feed/i.test(m[1]) ? 'feedin' : USE_WORD.test(m[1]) ? 'consumption' : null);
  });
  return {
    role, flow: labelled,
    hint: !USE_WORD.test(text) && /einspeis|rückliefer|rueckliefer|überschuss|erzeugung/i.test(text) ? 'feedin' : null,
    meter: last((r) => meterIdIn(r.join(' '))),
    unit: last((r) => r.map((x) => (UNIT_CELL.test(x) || /\((?:[km]?wh?)\)/i.test(x) ? unitOf(x) : null)).find(Boolean)),
  };
}

/**
 * Teil einer Tabelle mit einer Kopfzeile und einer Datumsspalte auswerten → [{meter, flow, rank, unit, set, column}]
 * cols: die Spalten, die dazugehören; pre: Zeilen vor der Kopfzeile; weak: Zählpunkt und Richtung aus Dateiname oder Blattname
 */
function analyseBlock(rows, header, pre, cols, dCol, weak, reasons) {
  const head = (c) => String(header[c] || '');
  const cell = (r, c) => (r[c] == null ? '' : r[c]);
  // „Daten 1:  Verbrauch lt. Messung“ vor der Tabelle beschreibt die Spalte „Daten 1“
  const label = (c) => {
    const h = head(c);
    if (!h || USE_COL.test(h) || FEED_WORD.test(h)) return h;
    const d = pre.flat().find((x) => x.startsWith(`${h}:`));
    return d ? `${h} ${d.slice(h.length + 1)}` : h;
  };
  const sample = sampleOf(rows, 200);
  const share = (c, test) => sample.filter((r) => test(cell(r, c))).length / sample.length;
  const others = cols.filter((c) => c !== dCol);

  // Uhrzeit: im Datum selbst oder in eigenen Spalten (von, bis)
  const dateHasTime = share(dCol, (x) => (parseDateTime(x) || {}).time) > 0.8;
  const timeCols = [], dateCols = [];
  let meterCol = -1, dirCol = -1, unitCol = -1;
  for (const c of others) {
    if (share(c, (x) => !!parseTime(x)) > 0.9) timeCols.push(c);
    else if (share(c, isDate) > 0.9) dateCols.push(c);
    else {
      const given = sampleOf(rows.map((r) => cell(r, c)).filter((x) => !isBlank(x)), 200);
      if (!given.length) continue;
      const all = (test) => given.filter(test).length > given.length * 0.9;
      if (meterCol < 0 && all((x) => meterIdIn(x))) meterCol = c;
      else if (unitCol < 0 && all((x) => UNIT_CELL.test(x) || (/^w$/i.test(x) && /einheit|unit/i.test(head(c))))) unitCol = c; // „W“ allein ist oft ein Status
      else if (dirCol < 0 && !/status|qualit|plausib|ersatz|zustand/i.test(head(c)) && share(c, (x) => !isBlank(x)) > 0.9 && all((x) => parseNumber(x) == null && (flowOfText(x) || SHARE_COL.test(x)))) dirCol = c;
    }
  }
  const nameCol = meterCol >= 0 ? -1 : others.find((c) => /hlpunkt|metering.?point/i.test(head(c)) && new Set(rows.map((r) => cell(r, c)).filter(Boolean)).size > 1) ?? -1;
  const tCol = dateHasTime ? -1 : (timeCols.length ? timeCols[0] : -1);
  const hasTime = dateHasTime || tCol >= 0;
  // Gibt es Anfang und Ende je Zeile? Dann ist die erste Zeit der Anfang, und die Dauer sagt, ob es ein Tageswert ist.
  const eDate = dateCols.length ? dateCols[0] : -1;
  const eTime = !dateHasTime && timeCols.length > 1 ? timeCols[1] : -1;
  const ranges = sample.some((r) => (parseDateTime(r[dCol]) || {}).range || (tCol >= 0 && (parseTime(cell(r, tCol)) || {}).range));
  const twoStamps = eDate >= 0 && (dateHasTime ? share(eDate, (x) => (parseDateTime(x) || {}).time) > 0.8 : tCol < 0 || eTime >= 0);
  // Ein zweiter Zeitpunkt ist nur dann das Ende, wenn der Abstand meist derselbe ist (nicht bei „Übertragen am“)
  const spans = new Map();
  if (twoStamps) for (const r of sample) {
    const a = parseDateTime(r[dCol]), b = parseDateTime(cell(r, eDate)), t = eTime >= 0 ? parseTime(cell(r, eTime)) : null, t0 = tCol >= 0 ? parseTime(cell(r, tCol)) : null;
    if (a && b) { const k = Math.round((wallOf(t ? { ...b, ...t } : b) - wallOf(t0 ? { ...a, ...t0 } : a)) / 120000); spans.set(k, (spans.get(k) || 0) + 1); }
  }
  const steady = Math.max(0, ...spans.values()) > sample.length * 0.6 && [...spans.entries()].sort((a, b) => b[1] - a[1])[0][0] >= 0;
  const monthly = !dateHasTime && tCol < 0 && twoStamps && !steady && /bis|end|to\b/i.test(head(eDate)); // Monate sind verschieden lang
  const paired = twoStamps && (steady || monthly);
  const explicit = ranges || (eTime >= 0 && (!twoStamps || paired)) || paired;

  /** Ende nur als Uhrzeit: „23:45 bis 00:00“ geht über Mitternacht, „02:45 bis 02:00“ ist die Zeitumstellung im Herbst */
  const overnight = (e, a) => (e > a ? e : e === a ? e + DAY : e + DAY - a <= 2 * HOUR ? e + DAY : null);
  /** Ende der Zeile als Kalenderzeit, oder null */
  const endOf = (r, p, time) => {
    if (p.till) return p.till.dated ? wallOf(p.till) : overnight(wallOf(p.till), wallOf(p));
    if (time && time.till) return overnight(wallOf({ ...p, ...time.till, S: 0 }), wallOf(p));
    const d = paired ? parseDateTime(cell(r, eDate)) : null;
    if (eTime >= 0) {
      const t = parseTime(cell(r, eTime));
      if (!t) return null;
      const e = wallOf({ ...(d || p), H: t.H, M: t.M, S: 0 });
      return d ? e : overnight(e, wallOf(p));
    }
    if (!d) return null;
    // „bis 23:59“ und „bis 00:14:59“ meinen das Ende der Minute oder Sekunde; ohne Uhrzeit ist der letzte Tag gemeint
    if (!d.time) return wallOf(d) + (wallOf(d) === wallOf(p) ? DAY : 0);
    return wallOf(d) + (d.S === 59 ? 1000 : d.M % 5 === 4 ? 60000 : 0);
  };

  // Zeilen je Zählpunkt, Richtung und Einheit, jeweils aufsteigend nach Zeit
  const groups = new Map();
  let lastMeter = '';
  for (const r of rows) {
    if (meterCol >= 0) lastMeter = meterIdIn(cell(r, meterCol)) || lastMeter; // steht manchmal nur in der ersten Zeile
    else if (nameCol >= 0) lastMeter = cell(r, nameCol).slice(0, 40) || lastMeter;
    const dir = dirCol >= 0 ? cell(r, dirCol) : '';
    if (dir && SHARE_COL.test(dir)) continue; // gerechneter Anteil aus einer Energiegemeinschaft
    const unit = unitCol >= 0 ? unitOf(cell(r, unitCol)) || '' : '';
    const k = `${lastMeter}|${dir}|${unit}`;
    if (!groups.has(k)) groups.set(k, { meter: lastMeter, dir, unit, rows: [] });
    groups.get(k).rows.push(r);
  }
  for (const g of groups.values()) {
    let down = 0;
    const n = Math.min(g.rows.length, 60);
    const time = (r) => { const p = parseDateTime(r[dCol]); const t = tCol >= 0 && parseTime(cell(r, tCol)); return t ? wallOf({ ...p, H: t.H, M: t.M }) : wallOf(p); };
    for (let i = 1; i < n; i++) if (time(g.rows[i]) < time(g.rows[i - 1])) down++;
    if (n > 1 && down > (n - 1) / 2) g.rows.reverse(); // neueste Zeile zuerst
  }

  // Zahlenspalten
  const taken = new Set([dCol, ...timeCols, ...dateCols, meterCol, nameCol, dirCol, unitCol]);
  const list = [];
  for (const c of others) {
    if (taken.has(c)) continue;
    const given = rows.map((r) => cell(r, c)).filter((x) => !isBlank(x));
    const cells = sampleOf(given);
    if (!cells.length || cells.filter((x) => parseNumber(x) != null).length < cells.length * 0.9) continue;
    const commaDecimal = decimalOf(cells);
    const nums = cells.map((x) => parseNumber(x, commaDecimal)).filter((x) => x != null);
    // Zählerstände wachsen von Zeile zu Zeile: keine Verbrauchsspalte
    let rising = 0;
    for (let i = 1; i < nums.length; i++) if (nums[i] >= nums[i - 1]) rising++;
    const top = rows.slice(0, 40).map((r) => parseNumber(cell(r, c)));
    if (top.length > 8 && top.every((v, i) => !i || v - top[i - 1] === 1)) continue; // laufende Nummer
    const hd = meaning(label(c)), role = obisIn(hd);
    const counter = COUNTER_COL.test(hd) || (nums.length > 8 && rising >= (nums.length - 1) * 0.98 && nums[nums.length - 1] - nums[0] > 0 && nums[0] > 50);
    // bei Tabellen mit einem Zählpunkt je Spalte stehen Nummer und Richtung oft in eigenen Zeilen über der Kopfzeile
    const above = pre.map((r) => cell(r, c)).filter(Boolean);
    const o = role && role !== 'share' ? role : null;
    const said = above.find((x) => /^\W*(?:generation|consumption|einspeisung|erzeugung|verbrauch|bezug)\W*$/i.test(x));
    list.push({
      c, head: head(c), n: given.length, commaDecimal, counter, role: o, flow: o ? o.flow : flowOfText(said || hd), sure: !!said,
      skip: SKIP_COL.test(hd.replace(/\d-\d+:[\d.]+(?:\s*[GP]\.?\d{2}T?)?/gi, '')) || role === 'share' || (!o && SHARE_COL.test(hd)),
      use: !!o || USE_COL.test(hd) || FEED_WORD.test(hd), tariff: TARIFF_COL.test(hd),
      unit: unitOf(hd) || above.map((x) => (UNIT_CELL.test(x) ? unitOf(x) : null)).find(Boolean) || null,
      meter: meterIdIn(head(c)) || above.map(meterIdIn).filter(Boolean).pop() || null,
      rank: o ? o.rank : rankOfText(hd),
    });
  }
  let values = list.filter((x) => !x.skip && !x.counter);
  let fromReadings = false;
  if (!values.length) values = list.filter((x) => !x.counter && !COUNTER_COL.test(x.head) && !SHARE_COL.test(x.head));
  if (!values.length) { values = list.filter((x) => x.counter); fromReadings = values.length > 0; }
  if (!values.length) { reasons.push('no-values'); return { series: [], ignored: [] }; }
  // Mehrere Zahlenspalten ohne erkennbare Überschrift: nur jene mit den meisten Werten nehmen
  if (values.length > 1 && values.some((x) => x.use || x.meter)) values = values.filter((x) => x.use || x.meter);
  else if (values.length > 1) values = [values.slice().sort((a, b) => b.n - a.n || a.c - b.c)[0]];

  // Richtung, Zählpunkt und Einheit aus den Zeilen vor der Tabelle: zuerst jene in den Spalten dieses Blocks
  const near = preamble(pre.map((r) => cols.map((c) => cell(r, c)))), far = preamble(pre);
  const before = { role: near.role || far.role, flow: near.flow || far.flow, hint: near.hint || far.hint, meter: near.meter || far.meter, unit: near.unit };
  if (before.role === 'share' && !values.some((x) => x.role)) { reasons.push('no-values'); return { series: [], ignored: values.map((x) => x.head).filter(Boolean) }; }
  const own = before.role && before.role !== 'share' ? before.role : null;

  // Sagt die Überschrift, ob der Zeitpunkt am Anfang oder am Ende steht?
  const stampHead = `${head(dCol)} ${tCol >= 0 ? head(tCol) : ''}`.replace(/_/g, ' ');
  const headHint = /\b(?:von|ab|start\w*|begin\w*|anfang\w*|from)\b/i.test(stampHead) ? 'start' : /\b(?:bis|ende?|end\w*(?:zeit|datum|date|time)\w*|to|until)\b|ablese/i.test(stampHead) ? 'end' : null;

  const ignored = [], series = [];
  let sameTimes = 0, total = 0;
  for (const g of groups.values()) {
    const clock = localClock();
    const base = [];
    const seen = new Map();
    for (const r of g.rows) {
      const p = parseDateTime(r[dCol]);
      let time = null;
      if (tCol >= 0) { time = parseTime(cell(r, tCol)); if (!time) { base.push(null); continue; } p.H = time.H; p.M = time.M; p.S = 0; }
      const x = clock(p);
      const n = (seen.get(x.t) || 0) + 1;
      seen.set(x.t, n);
      total++;
      if (n > 1) sameTimes++;
      if (explicit) {
        const e = endOf(r, p, time);
        const min = e == null ? null : (e - wallOf(p)) / 60000;
        x.grid = !hasTime ? (min != null && min > 1501 ? 0 : DAY) : gridOf(min);
      }
      base.push(x);
    }
    const cellsOf = (col) => g.rows.map((r) => parseNumber(cell(r, col.c), col.commaDecimal));

    // je Richtung und Rang: mehrere Spalten nur addieren, wenn es Tarifregister sind (HT und NT)
    const targets = new Map();
    for (const col of values) {
      // Eine Kennzahl sagt es genau. „Verbrauch“ in der Überschrift ist dagegen ein schwaches Wort: Stadtwerke Klagenfurt
      // nennt die Spalte auch bei der Einspeisung so, die Richtung steht dort in jeder Zeile.
      const role = col.role || (values.length === 1 ? own : null);
      const strong = role ? role.flow : col.sure || col.flow === 'feedin' ? col.flow : null;
      const known = strong || (g.dir && flowOfText(g.dir)) || before.flow || col.flow || before.hint || weak.flow;
      const flow = known || 'consumption';
      const meter = col.meter || g.meter || before.meter || weak.meter || 'IMPORT';
      const unit = g.unit || col.unit || before.unit || 'kWh';
      const rank = role ? role.rank : g.dir && col.rank === 1 ? rankOfText(g.dir) : col.rank;
      const k = `${meter}|${flow}|${rank}|${isPower(unit)}`;
      if (!targets.has(k)) targets.set(k, []);
      targets.get(k).push({ ...col, flow, meter, unit, rank, assumed: !known });
    }
    for (const all of targets.values()) {
      const sum = (cs) => cs.reduce((n, x) => n + cellsOf(x).reduce((a, v) => a + Math.abs(v || 0), 0), 0);
      const single = all.filter((x) => !x.tariff).sort((a, b) => (b.n > a.n * 1.2 ? 1 : a.n > b.n * 1.2 ? -1 : a.c - b.c)).slice(0, 1);
      const parts = all.filter((x) => x.tariff);
      // Steht im „Einheitstarif“ nichts, aber in Hoch- und Niedertarif schon, gelten die beiden zusammen
      const pick = single.length && !(parts.length && sum(single) < sum(parts) * 0.5) ? single : parts.length ? parts : single;
      for (const x of all) if (!pick.includes(x)) ignored.push(x.head || `Spalte ${x.c + 1}`);
      const { flow, meter, unit, rank, assumed } = pick[0];
      const column = pick.map((x) => x.head || `Spalte ${x.c + 1}`);
      let raw = pick.map(cellsOf).reduce((a, b) => a.map((v, i) => (v == null ? b[i] : b[i] == null ? v : v + b[i])));
      let hint = explicit ? null : headHint;

      if (fromReadings) {
        // Zählerstände: der Verbrauch ist der Unterschied zum nächsten Stand
        const at = base.map((x, i) => (x && raw[i] != null ? { ...x, r: raw[i] } : null)).filter(Boolean).sort((a, b) => a.t - b.t);
        const step = commonStep(at.map((x) => x.t));
        const pts = [];
        for (let i = 0; i + 1 < at.length; i++) {
          const d = at[i + 1].r - at[i].r;
          if (d >= 0 && at[i + 1].t - at[i].t <= step * 1.5) pts.push({ t: at[i].t, gap: 0, v: d }); // Lücke: nicht auf einen Tag buchen
        }
        const set = settle(pts, { hint: 'start', hasTime });
        if (set.reason) reasons.push(set.reason);
        else series.push({ meter, flow, rank, unit: isPower(unit) ? 'kWh' : unit, set, column: column[0], fromReadings: true, assumed });
        continue;
      }

      const c = explicit ? null : counterFor(list, pick[0], raw, base, cellsOf);
      if (c) { hint = c.stamp; raw = c.filled; }
      const plus = [], minus = [];
      // Eine Spalte mit Vorzeichen: Minus ist Einspeisung, der Bezug ist dann null. Einzelne Ausreißer zählen nicht.
      const below = flow === 'feedin' ? 0 : raw.filter((v) => v != null && v < 0).length;
      const signed = below >= 3 && below > raw.length * 0.005;
      raw.forEach((v, i) => {
        const x = base[i];
        if (!x) return;
        plus.push({ ...x, v: v == null ? null : flow === 'feedin' ? Math.abs(v) : Math.max(0, v) });
        if (signed) minus.push({ ...x, v: v == null ? null : Math.max(0, -v) });
      });
      for (const [f, pts] of [[flow, plus], ['feedin', minus]]) {
        if (!pts.length) continue;
        const set = settle(pts, { hint, hasTime });
        if (set.reason) reasons.push(set.reason);
        else if (set.fine.size || set.daily.size) series.push({ meter, flow: f, rank, unit, set, column: column.join(' + '), tariff: !!g.dir && TARIFF_COL.test(g.dir), assumed: assumed && !signed });
      }
    }
  }
  // dieselbe Zeit immer wieder, ohne Uhrzeit: Die Werte ließen sich keiner Viertelstunde zuordnen
  if (!hasTime && total && sameTimes > total * 0.5) { reasons.push('no-times'); return { series: [], ignored }; }
  return { series, ignored };
}

/**
 * Passt eine Spalte mit Zählerständen zur Wertspalte? Dann steht fest, ob der Zeitpunkt am Anfang oder am Ende der
 * Viertelstunde liegt, und leere Zellen lassen sich ergänzen (Stromnetz Graz lässt sie leer, wenn nichts verbraucht wurde).
 * → {stamp, filled} oder null
 */
function counterFor(list, col, raw, base, cellsOf) {
  for (const k of list.filter((x) => x.counter && x.c !== col.c)) {
    const stand = cellsOf(k);
    const near = (a, b) => Math.abs(a - b) < 0.0016;
    let n = 0, end = 0, start = 0;
    for (let i = 1; i + 1 < raw.length; i++) {
      if (!raw[i] || stand[i - 1] == null || stand[i] == null || stand[i + 1] == null) continue;
      n++;
      if (near(stand[i] - stand[i - 1], raw[i])) end++;
      if (near(stand[i + 1] - stand[i], raw[i])) start++;
    }
    if (n < 3 || Math.max(end, start) < n * 0.8 || end === start) continue;
    const stamp = end > start ? 'end' : 'start';
    const times = base.filter(Boolean).map((x) => x.t).sort((a, b) => a - b);
    const step = commonStep(times);
    const filled = raw.slice();
    /** Ist der Zählerstand glaubwürdig? In manchen Dateien fehlen ihm die Nachkommastellen. */
    const near4 = (i) => Math.max(0, ...raw.slice(Math.max(0, i - 4), i + 5).filter((v) => v != null));
    const sound = (i) => stand[i] != null && ((raw[i] != null && stand[i - 1] != null && near(stand[i] - stand[i - 1], raw[i]))
      || (raw[i + 1] != null && stand[i + 1] != null && near(stand[i + 1] - stand[i], raw[i + 1])));
    for (let i = 0; i < raw.length; i++) {
      // Platzhalter vor dem ersten echten Wert: Stand 0 und Verbrauch 0
      if (raw[i] === 0 && stand[i] === 0 && (stand[i + 1] || 0) > 0) { filled[i] = null; continue; }
      if (raw[i] != null) continue;
      const [a, b] = stamp === 'end' ? [i - 1, i] : [i, i + 1];
      if (a < 0 || b >= raw.length || stand[a] == null || stand[b] == null || !base[a] || !base[b] || base[b].t - base[a].t !== step) continue;
      const d = stand[b] - stand[a];
      if (near(d, 0) || (d > 0 && ((sound(a) && sound(b)) || d <= near4(i) * 1.5))) filled[i] = Math.max(0, Math.round(d * 1e6) / 1e6);
    }
    return { stamp, filled };
  }
  return null;
}

/**
 * Zeilen einer Tabelle auswerten. weak: {meter, flow} aus Datei- oder Blattnamen, falls in der Tabelle nichts steht
 * → {ok: true, meters: [{id, flows: {consumption?: {interval, points, daily?}, feedin?: …}}], info}
 *   points und daily: [{t: ms, v: kWh}], daily sind Tageswerte neben feineren Werten; assumed: die Datei nennt keine Richtung;
 *   id ist die Zählpunktnummer aus der Datei, sonst „IMPORT“
 * → {ok: false, reason: 'empty' | 'no-dates' | 'no-values' | 'too-few' | 'too-coarse' | 'no-times', info?}
 */
export function analyseRows(rows, { delim = ';', weak = {} } = {}) {
  if (rows.length < 3) return fail('empty');

  // Lastprofil mit eigener Spalte für die OBIS-Kennzahl: die Bedeutung jeder Zeile steht fest, nichts ist zu raten
  const obisHead = rows.slice(0, 40).findIndex((r) => r.some((c) => HEAD_OBIS.test(c)));
  if (obisHead >= 0) {
    const meter = rows.slice(0, obisHead).map((r) => meterIdIn(r.join(' '))).filter(Boolean).pop() || weak.meter || null;
    const r = analyseObis(rows[obisHead], rows.slice(obisHead + 1), { delim, meter });
    if (r) return r;
  }

  // Datumsspalte: jene, in der die meisten Zellen ein Datum sind
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const hits = new Array(width).fill(0);
  for (const r of rows) for (let c = 0; c < r.length; c++) if (isDate(r[c])) hits[c]++;
  const most = Math.max(0, ...hits);
  if (most < 3) return fail('no-dates', { info: { delim, rows: rows.length } });
  // bei Gleichstand die erste, in der sich das Datum ändert (nicht „Erstellt am“)
  const varies = (c) => new Set(sampleOf(rows.map((r) => r[c]).filter(isDate), 60)).size > 1;
  const close = hits.map((n, c) => c).filter((c) => hits[c] >= most * 0.95);
  const main = close.find(varies) ?? close[0];

  // Abschnitte: Vorspann, Kopfzeile, Werte. Manche Dateien hängen mehrere Exporte aneinander.
  const parts = [];
  let part = null, pre = [];
  for (const r of rows) {
    if (isDate(r[main])) {
      if (!part) {
        // Kopfzeile: die letzte Zeile davor mit Text in mehreren Spalten
        let h = -1;
        const before = parts.length ? parts[parts.length - 1].header : null;
        const real = (r) => r.filter(isLabel).length >= 2 && (!before || r[main] === before[main] || /datum|zeit|date|time|beginn|start|von\b|ab\b/i.test(r[main] || ''));
        for (let i = pre.length - 1; i >= 0 && h < 0; i--) if (real(pre[i]) && isLabel(pre[i][main])) h = i;
        for (let i = pre.length - 1; i >= 0 && h < 0; i--) if (real(pre[i])) h = i;
        part = { header: h >= 0 ? pre[h] : before || [], pre: pre.filter((_, i) => i !== h), rows: [] };
        parts.push(part);
      }
      part.rows.push(r);
    } else if (part && (r.filter(isLabel).length >= 2 || meterIdIn(r.join(' ')))) { part = null; pre = [r]; }
    else if (!part) pre.push(r);
  }

  const series = [], ignored = [], reasons = [];
  let header = [];
  for (const p of parts) {
    // Blöcke nebeneinander: Heißt die Datumsspalte in der Kopfzeile mehrmals gleich, beginnt dort jeweils eine neue Tabelle
    const name = String(p.header[main] || '');
    let starts = name ? p.header.map((x, c) => (x === name ? c : -1)).filter((c) => c >= 0 && p.rows.some((r) => isDate(r[c]))) : [main];
    if (!starts.length) starts = [main];
    const lead = starts.length > 1 ? Array.from({ length: starts[0] }, (_, i) => i) : [];
    starts.forEach((dCol, i) => {
      const cols = starts.length > 1 ? [...lead, ...Array.from({ length: (starts[i + 1] ?? width) - dCol }, (_, k) => dCol + k)] : Array.from({ length: width }, (_, k) => k);
      const own = starts.length > 1 ? p.rows.filter((r) => isDate(r[dCol])) : p.rows;
      if (own.length < 1) return;
      const r = analyseBlock(own, p.header, p.pre, cols, dCol, weak, reasons);
      series.push(...r.series);
      ignored.push(...r.ignored);
    });
    if (!header.length) header = p.header;
  }
  const info = { delim, rows: parts.reduce((n, p) => n + p.rows.length, 0), header, ignored };
  return series.length ? assemble(series, info) : fail(worst(reasons), { info });
}

/** Text einer Exportdatei auswerten → wie analyseRows() */
export function analyse(text, opts = {}) {
  const { delim, rows } = splitRows(text);
  return analyseRows(rows, { delim, ...opts });
}

/* ------------------------------------------------------------ Ganze Dateien */

/** Zählpunkt und Richtung aus einem Datei- oder Blattnamen, als letzter Anhaltspunkt */
const weakFrom = (name) => ({
  meter: meterIdIn(String(name).replace(/[_-]/g, ' ')),
  flow: /einspeis|feed.?in|überschuss|ueberschuss|erzeugung/i.test(name) && !USE_WORD.test(name) ? 'feedin' : null,
});

/** Mehrere Ergebnisse (Blätter, Tabellen) zu einem zusammenfassen */
function combine(results) {
  if (results.length === 1) return results[0];
  const meters = new Map();
  for (const r of results) for (const m of r.meters) {
    const to = meters.get(m.id) || { id: m.id, flows: {} };
    meters.set(m.id, to);
    for (const [flow, f] of Object.entries(m.flows)) {
      const e = to.flows[flow];
      const join = (a = [], b = []) => [...new Map([...b, ...a].map((p) => [p.t, p])).values()].sort((x, y) => x.t - y.t);
      if (!e) to.flows[flow] = { ...f };
      else if (e.interval === f.interval) { e.points = join(e.points, f.points); if (e.daily || f.daily) e.daily = join(e.daily, f.daily); }
      else {
        const [a, b] = e.interval < f.interval ? [e, f] : [f, e]; // feiner geht vor, Tageswerte bleiben daneben
        to.flows[flow] = { ...a, ...(b.interval === 86400 ? { daily: join(a.daily, b.points) } : {}) };
      }
    }
  }
  const flows = [...meters.values()].flatMap((m) => Object.values(m.flows));
  const info = { ...results[0].info };
  info.count = flows.reduce((n, f) => n + f.points.length, 0);
  info.days = flows.reduce((n, f) => n + (f.daily ? f.daily.length : 0), 0);
  info.interval = Math.max(...flows.map((f) => f.interval));
  info.from = Math.min(...flows.map((f) => f.points[0].t));
  info.to = Math.max(...flows.map((f) => f.points[f.points.length - 1].t + f.interval * 1000));
  return { ok: true, meters: [...meters.values()], info };
}

/**
 * Datei auswerten, gleich ob CSV, Excel oder ein ZIP mit solchen Dateien.
 * → [{name, ok, reason, text, result}], bei einem ZIP eine Zeile je Datei darin. text: der Inhalt als Zeilen, für formatReport()
 */
export function readFile(name, buf, depth = 0) {
  const kind = binaryKind(buf);
  if (kind === 'pdf') return [{ name, ok: false, reason: 'pdf' }];
  let sheets = null, text = '';
  if (kind) {
    let book;
    try { book = openBinary(buf); } catch (e) { return [{ name, ok: false, reason: e && e.code === 'locked' ? 'locked' : 'unreadable' }]; }
    if (book.kind === 'zip') return depth ? [{ name, ok: false, reason: 'unreadable' }] : book.files.flatMap((f) => readFile(f.name, f.data, 1));
    sheets = book.sheets;
  } else {
    text = decodeBytes(buf);
    sheets = markupTables(text);
  }
  const weak = weakFrom(name);
  if (!sheets) { const result = analyse(text, { weak }); return [{ name, ok: result.ok, reason: result.reason, text, result }]; }
  const all = sheets.map((s) => {
    const w = weakFrom(s.name);
    return { s, r: analyseRows(s.rows, { weak: { meter: w.meter || weak.meter, flow: w.flow || weak.flow } }) };
  });
  const good = all.filter((x) => x.r.ok);
  const lead = (good.length ? good : all).sort((a, b) => b.s.rows.length - a.s.rows.length)[0];
  const lines = lead ? lead.s.rows.slice(0, 2000).map((r) => r.join(';')).join('\n') : '';
  if (good.length) { const result = combine(good.map((x) => x.r)); return [{ name, ok: true, text: lines, result }]; }
  const result = lead ? lead.r : fail('empty');
  return [{ name, ok: false, reason: result.reason, text: lines, result }];
}

/* ------------------------------------------------------------ Bericht über den Aufbau */

/** Wörter, die in Überschriften vorkommen dürfen. Alles andere könnte ein Name oder eine Adresse sein. */
const KNOWN_WORD = /^(?:[a-zäöüß]{1,2}|kwh|mwh|von|bis|und|ohne|mit|zum|der|die|das|des|obis|utc|imes?|valid|sum|summe|start|end|ende|begin|beginn|from|date|time|to|day|tag|monat|jahr|jahres|stunde|uhr|datum|zeit|name|typ|type|art|id|nr|code|unit|value|wert|werte|status|state|strom|gas|wärme|rest|netz|haushalt|anlage|kunde|kunden|vertrag|vertrags|konto|adresse|plz|ort|ab|zu)$/i;
const KNOWN_PART = /datum|zeitpunkt|zeitraum|zeitstempel|uhrzeit|zeitumstell|timestamp|intervall|verbrauch|bezug|einspeis|lieferung|erzeug|überschuss|ueberschuss|gemeinschaft|deckung|anteil|energie|leistung|wirkarbeit|wirkenergie|lastprofil|lastgang|lastgänge|consumption|generation|feed|kwh|messwert|messung|messreihe|gemessen|zähler|zaehler|zählpunkt|zaehlpunkt|hlpunkt|zählerstand|zaehlerstand|qualit|ersatzwert|einheit|kennzahl|kennziffer|beschreibung|bezeichnung|nummer|tarif|abrechnung|ablese|maßeinheit|masseinheit|vorschub|statistik|gesamt|exportiere/i;

/** Kopfzeile fürs Mitschicken: Ziffern werden zu 9, unbekannte Wörter (etwa der Name des Zählers) zu a */
const maskHeader = (l) => l.replace(/\d/g, '9').replace(/[A-Za-zÄÖÜäöüß]+/g, (w) => (KNOWN_WORD.test(w) || KNOWN_PART.test(w) ? w : 'a'.repeat(w.length)));

/**
 * Bericht über den Aufbau einer Datei, ohne Inhalte: in der Kopfzeile bleiben die üblichen Wörter, alle Ziffern werden zu 9,
 * in allen anderen Zeilen auch die Buchstaben zu a. So sieht man Spalten, Trennzeichen und Schreibweise von Datum
 * und Zahlen, aber keine Werte, keine Zählpunktnummer und keine Namen.
 */
export function formatReport(text, result, { name = '', lines: maxLines = 14 } = {}) {
  const { delim, lines } = splitRows(text);
  const header = result && result.info && result.info.header ? result.info.header.join(delim) : null;
  const mask = (l) => l.replace(/[A-Za-zÄÖÜäöüß]/g, 'a').replace(/\d/g, '9');
  const shown = lines.slice(0, maxLines).map((l) => (header && splitLine(l, delim).join(delim) === header ? maskHeader(l) : mask(l)).slice(0, 200));
  const info = result && result.info ? result.info : {};
  return [
    'Netzblick: Aufbau einer Exportdatei (ohne Inhalte)',
    `Datei: ${(/\.[a-z0-9]{1,5}$/i.exec(String(name)) || ['–'])[0]}`,
    `Zeilen: ${lines.length}, Trennzeichen: ${delim === '\t' ? 'Tabulator' : delim}`,
    `Erkannt: ${result && result.ok ? `ja, ${info.count} Werte, Raster ${info.interval} s, Zeitpunkt am ${info.stamp === 'end' ? 'Ende' : 'Anfang'}, Einheiten ${(info.units || []).join('/')}` : `nein (${(result && result.reason) || 'unbekannt'})`}`,
    '',
    ...shown,
  ].join('\n');
}
