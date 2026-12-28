// Exportdateien aus den Portalen der Netzbetreiber lesen (CSV), ohne etwas über den einzelnen Netzbetreiber zu wissen:
// Trennzeichen, Kopfzeile, Zeit- und Wertspalten, Einheit und Zeitraster werden aus dem Inhalt erkannt.
// Reine Logik ohne Oberfläche und ohne Speicher. Zeiten gelten als Ortszeit des Geräts (in Österreich mit Sommerzeit).

const Q = 900000;
const HOUR = 3600000;
const DAY = 86400000;

/** Bytes → Text: UTF-8 (mit oder ohne Kennung), UTF-16, sonst Windows-1252 (ältere Exporte mit Umlauten) */
export function decodeBytes(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2));
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^﻿/, ''); }
  catch { return new TextDecoder('windows-1252').decode(u8); }
}

/** Ist das eine Excel-Datei (ZIP) oder eine alte .xls? Die kann der Import nicht lesen. */
export function binaryKind(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8[0] === 0x50 && u8[1] === 0x4b) return 'xlsx';
  if (u8[0] === 0xd0 && u8[1] === 0xcf) return 'xls';
  if (u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) return 'pdf';
  return null;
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
  let x = String(s == null ? '' : s).trim().replace(/[   ]/g, '').replace(/[a-zA-Zµ%/€²³]+$/, '');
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
 * Datum und Zeit aus einer Zelle → {y, m, d, H, M, S, time: hat Uhrzeit, off: Minuten zu UTC | null, end: Ende eines Bereichs}
 * Versteht 31.12.2026, 31.12.26, 2026-12-31, 31/12/2026, jeweils mit „ 23:45[:00]“, ISO mit „T“ und Zone,
 * und Bereiche „31.12.2026 23:45 - 00:00“.
 */
export function parseDateTime(s) {
  const x = String(s == null ? '' : s).trim();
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
  const rest = x.slice(m[0].length);
  const end = /^\s*(?:-|–|bis)\s*(?:\d{1,2}[./]\d{1,2}[./]\d{2,4}\s+)?(\d{1,2}):(\d{2})/.exec(rest);
  if (end) r.range = true;
  return r;
}

/** Nur eine Uhrzeit: „23:45“, „23:45:00“, „00:00 - 00:15“, „0:15 Uhr“ → {H, M, range} */
export function parseTime(s) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*Uhr)?(\s*(?:-|–|bis)\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*Uhr)?)?$/.exec(String(s == null ? '' : s).trim());
  if (!m || +m[1] > 24 || +m[2] > 59) return null;
  return { H: +m[1], M: +m[2], range: !!m[3] };
}

const METER_ID = /AT\d{6}[0-9A-Z]{25}/i; // Zählpunktnummer: AT + 31 Zeichen
const meterIdIn = (s) => { const m = METER_ID.exec(String(s).replace(/[\s.]/g, '')); return m ? m[0].toUpperCase() : null; };

const SKIP_COL = /zählerstand|zaehlerstand|z[äa]hlerst|\bstand\b|reading|status|qualit|plausib|ersatz|kennz|\bart\b|typ\b|obis|temperatur|preis|kosten|€|eur\b|co2|blind|kvar/i;
const FEED_COL = /einsp|feed.?in|einliefer|lieferung|erzeug|rückliefer|rueckliefer|überschuss|ueberschuss|export|generation|produktion|2\.8\.\d|(?:^|[^a-z])-a(?:$|[^a-z])/i;
const USE_COL = /verbrauch|bezug|consumption|entnahme|wirkenergie|energie|menge|wert|value|kwh|\bwh\b|1\.8\.\d|(?:^|[^a-z])\+a(?:$|[^a-z])|leistung|\bkw\b/i;
const TARIFF_COL = /\b(ht|nt|hochtarif|niedertarif|tarif\s*[12]|t[12])\b|[12]\.8\.[12]/i;
const COUNTER_COL = /zählerstand|zaehlerstand|z[äa]hlerst|\bstand\b|reading/i;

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

const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });

/** Zeitpunkte einer Folge von Zeilen in Ortszeit; die doppelte Stunde im Herbst wird weitergezählt */
function stampsOf(rows, dCol, tCol, hasTime) {
  const out = [];
  let prev = -Infinity, shift = 0;
  for (const r of rows) {
    const p = parseDateTime(r[dCol]);
    let H = p.H, M = p.M;
    if (tCol >= 0) { const t = parseTime(r[tCol]); if (!t) { out.push(null); continue; } H = t.H; M = t.M; }
    let t = p.off != null ? Date.UTC(p.y, p.m - 1, p.d, H, M, p.S) - p.off * 60000 : new Date(p.y, p.m - 1, p.d, H, M, p.S).getTime();
    if (p.off == null && hasTime) {
      if (shift && t > prev) shift = 0; // die doppelte Stunde ist vorbei
      else if (!shift && t <= prev && prev - t < 2 * HOUR) shift = HOUR; // zweite 02:00-Stunde bei der Zeitumstellung
      t += shift;
    }
    out.push(t);
    prev = t;
  }
  return out;
}

/* ------------------------------------------------------------ Lastprofil mit OBIS-Spalte */
// Eine Zeile je Zeitpunkt, Zählpunkt und Kennzahl. So liefert Salzburg Netz die Werte:
//   Datum;Uhrzeit;UTC;Zählpunktbezeichnung;OBIS;OBIS Kurzbeschreibung;Wert;Einheit;Qualität Beschreibung
//   03.11.2022;00:00:00;+1;AT004000…;1-1:1.9.0 P.01;Restverbrauch/-einspeisung;0,02300000000000;kWh;Wert ist gültig(L1)
// Die Richtung steht in der Kennzahl, nicht in der Beschreibung („Restverbrauch/-einspeisung“ passt auf beide).

/**
 * OBIS-Kennzahl → {flow, rank} (kleinerer Rang geht vor) oder null, wenn die Zeile nichts über diesen Zähler sagt.
 * 1.x ist Bezug, 2.x Einspeisung. Mit Energiegemeinschaft: G.01 ist die Gesamtmenge am Zähler, P.01 der Rest vom oder
 * ans Netz; G.02 und G.03 sind gerechnete Anteile an der Gemeinschaft und keine Messwerte.
 */
export function obisRole(code) {
  const m = /(?:^|:)\s*([12])\.\d{1,2}\.\d{1,3}(?:\*\w+)?(?:\s*([GP])\.?(\d{2}))?\s*$/i.exec(String(code == null ? '' : code).trim());
  if (!m) return null;
  const rank = { G01: 0, '': 1, P01: 2 }[m[2] ? m[2].toUpperCase() + m[3] : ''];
  return rank === undefined ? null : { flow: m[1] === '2' ? 'feedin' : 'consumption', rank };
}

/** „+1“, „+2“, „+01:00“, „1“ → Minuten zu UTC, sonst null */
function utcMinutes(s) {
  const m = /^(?:UTC)?\s*([+-]?)(\d{1,2})(?::?(\d{2}))?$/i.exec(String(s == null ? '' : s).trim());
  return m && +m[2] <= 14 ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + Number(m[3] || 0)) : null;
}

/** Häufigster Abstand zweier Zeitpunkte (aufsteigend sortiert) */
function commonStep(ts) {
  const diffs = new Map();
  for (let i = 1; i < ts.length; i++) { const d = ts[i] - ts[i - 1]; if (d > 0) diffs.set(d, (diffs.get(d) || 0) + 1); }
  let step = null, top = 0;
  for (const [d, n] of diffs) if (n > top) { top = n; step = d; }
  return step;
}

const HEAD_OBIS = /^\W*obis(?:[ -]?(?:code|kennzahl|kennziffer))?$/i;

/**
 * Zeilen mit OBIS-Spalte auswerten. header: Spaltennamen, rows: Zellen als Text.
 * → wie analyse(), oder null, wenn es kein solches Lastprofil ist
 */
export function analyseObis(header, rows, { delim = ';' } = {}) {
  const at = (re) => header.findIndex((x) => re.test(String(x)));
  const cObis = at(HEAD_OBIS);
  const cValue = at(/^\W*(?:wert|messwert|value|verbrauch|menge)\b/i);
  const cDate = at(/datum|^\W*date\b|zeitpunkt|zeitstempel|timestamp|^\W*(?:von|beginn|start)/i);
  if (cObis < 0 || cValue < 0 || cDate < 0) return null;
  const cTime = at(/uhrzeit|^\W*(?:zeit|time)$/i);
  const cUtc = at(/^\W*utc|offset/i);
  const cMeter = at(/hlpunkt|metering.?point|^\W*zp\b/i); // auch mit zerstörtem „ä“
  const cUnit = at(/einheit|\bunit\b/i);
  const sample = rows.slice(0, 200).map((r) => String(r[cValue] == null ? '' : r[cValue]));
  const commaDecimal = sample.some((x) => /\d,\d/.test(x)) ? true : sample.some((x) => /\d\.\d/.test(x)) ? false : null;

  // steht in der Spalte gar keine Kennzahl, passt die allgemeine Auswertung besser
  if (!rows.some((r) => /(?:^|:)\s*[12]\.\d{1,2}\.\d/.test(String(r[cObis] == null ? '' : r[cObis])))) return null;

  const groups = new Map();
  let used = 0;
  for (const r of rows) {
    const role = obisRole(r[cObis]);
    const d = role && parseDateTime(r[cDate]);
    const v = d && parseNumber(r[cValue], commaDecimal);
    if (!d || v == null) continue;
    let { H, M } = d;
    if (cTime >= 0) { const t = parseTime(r[cTime]); if (!t) continue; H = t.H; M = t.M; }
    const unit = (cUnit >= 0 && unitOf(String(r[cUnit]))) || 'kWh';
    const meter = (cMeter >= 0 && meterIdIn(r[cMeter] || '')) || 'IMPORT';
    const key = `${meter}|${String(r[cObis]).trim()}|${unit}`;
    let g = groups.get(key);
    // Energie geht vor Leistung, falls beides in der Datei steht
    if (!g) { g = { meter, unit, flow: role.flow, rank: role.rank + (isPower(unit) ? 10 : 0), map: new Map(), prev: -Infinity, shift: 0 }; groups.set(key, g); }
    const off = d.off != null ? d.off : cUtc >= 0 ? utcMinutes(r[cUtc]) : null;
    let t;
    if (off != null) t = Date.UTC(d.y, d.m - 1, d.d, H, M) - off * 60000;
    else {
      // ohne Angabe zur Zeitzone: Ortszeit, die doppelte Stunde im Herbst wird weitergezählt
      t = new Date(d.y, d.m - 1, d.d, H, M).getTime();
      if (g.shift && t > g.prev) g.shift = 0;
      else if (!g.shift && t <= g.prev && g.prev - t < 2 * HOUR) g.shift = HOUR;
      t += g.shift;
    }
    g.prev = t;
    g.map.set(t, v);
    used++;
  }
  if (!used) return fail('no-values', { info: { delim, rows: rows.length, header } });

  // je Zählpunkt und Richtung die beste Kennzahl, bei Gleichstand die mit den meisten Werten
  const best = new Map();
  for (const g of groups.values()) {
    const k = `${g.meter}|${g.flow}`;
    const b = best.get(k);
    if (!b || g.rank < b.rank || (g.rank === b.rank && g.map.size > b.map.size)) best.set(k, g);
  }
  const meters = new Map();
  const units = [];
  let from = Infinity, to = -Infinity, count = 0, coarse = 0, stamp = 'start', skipped = null;
  for (const g of best.values()) {
    const ts = [...g.map.keys()].sort((a, b) => a - b);
    const step = commonStep(ts);
    if (step == null) { skipped = skipped || 'too-few'; continue; }
    if (step > DAY * 1.5) { skipped = 'too-coarse'; continue; }
    const interval = step <= Q * 1.5 ? Q : step <= HOUR * 0.75 ? 1800000 : step <= HOUR * 1.5 ? HOUR : DAY;
    // Zeitpunkte am Ende des Intervalls: die Reihe beginnt um 00:15 und endet um 00:00
    const minutes = (t) => { const x = new Date(t); return x.getHours() * 60 + x.getMinutes(); };
    const atEnd = interval < DAY && minutes(ts[0]) === interval / 60000 && minutes(ts[ts.length - 1]) === 0;
    if (atEnd) stamp = 'end';
    const factor = g.unit === 'MWh' ? 1000 : g.unit === 'Wh' ? 0.001 : g.unit === 'kW' ? interval / HOUR : g.unit === 'W' ? interval / HOUR / 1000 : 1;
    const points = ts.map((t) => ({ t: t - (atEnd ? interval : 0), v: g.map.get(t) * factor }));
    if (!units.includes(g.unit)) units.push(g.unit);
    const m = meters.get(g.meter) || { id: g.meter, flows: {} };
    meters.set(g.meter, m);
    m.flows[g.flow] = { interval: interval / 1000, points };
    from = Math.min(from, points[0].t);
    to = Math.max(to, points[points.length - 1].t + interval);
    count += points.length;
    coarse = Math.max(coarse, interval / 1000);
  }
  if (!meters.size) return fail(skipped || 'too-few', { info: { delim, rows: rows.length, header } });
  return {
    ok: true,
    meters: [...meters.values()],
    info: { delim, rows: rows.length, header, interval: coarse, stamp, units, from, to, count, fromReadings: false, columns: [String(header[cValue])], ignored: [] },
  };
}

/**
 * Exportdatei auswerten.
 * → {ok: true, meters: [{id, flows: {consumption?: {interval, points}, feedin?: …}}], info} mit points [{t: ms, v: kWh}]
 *   id ist die Zählpunktnummer aus der Datei, sonst „IMPORT“
 * → {ok: false, reason: 'empty' | 'no-dates' | 'no-values' | 'too-few' | 'too-coarse', info?}
 */
export function analyse(text) {
  const { delim, rows, lines } = splitRows(text);
  if (rows.length < 3) return fail('empty');

  // Lastprofil mit eigener Spalte für die OBIS-Kennzahl: die Bedeutung jeder Zeile steht fest, nichts ist zu raten
  const obisHead = rows.slice(0, 40).findIndex((r) => r.some((c) => HEAD_OBIS.test(c)));
  if (obisHead >= 0) {
    const r = analyseObis(rows[obisHead], rows.slice(obisHead + 1), { delim });
    if (r) return r;
  }

  // Datumsspalte: jene, in der die meisten Zellen ein Datum sind
  const width = Math.max(...rows.map((r) => r.length));
  let dCol = -1, dHits = 0;
  for (let c = 0; c < width; c++) {
    let n = 0;
    for (const r of rows) if (r[c] && parseDateTime(r[c])) n++;
    if (n > dHits) { dHits = n; dCol = c; }
  }
  if (dCol < 0 || dHits < 3) return fail('no-dates', { info: { delim, rows: rows.length } });

  const first = rows.findIndex((r) => r[dCol] && parseDateTime(r[dCol]));
  let data = rows.slice(first).filter((r) => r[dCol] && parseDateTime(r[dCol]));
  // Kopfzeile: die letzte Zeile davor mit Text in mehreren Spalten
  let header = [];
  for (let i = first - 1; i >= 0; i--) {
    if (rows[i].filter((x) => x && parseNumber(x) == null).length >= 2) { header = rows[i]; break; }
  }
  const head = (c) => String(header[c] || '');

  // Uhrzeit: im Datum selbst, oder in eigenen Spalten (von, bis)
  const sample = data.slice(0, 200);
  const share = (c, test) => sample.filter((r) => test(r[c])).length / sample.length;
  const dateHasTime = share(dCol, (x) => { const p = parseDateTime(x); return p && p.time; }) > 0.9;
  const timeCols = [], dateCols = [];
  let meterCol = -1, dirCol = -1;
  for (let c = 0; c < width; c++) {
    if (c === dCol) continue;
    if (share(c, (x) => !!parseTime(x)) > 0.9) timeCols.push(c);
    else if (share(c, (x) => { const p = parseDateTime(x); return !!(p && p.time); }) > 0.9) dateCols.push(c);
    else if (meterCol < 0 && share(c, (x) => !!meterIdIn(x || '')) > 0.9) meterCol = c;
    else if (dirCol < 0 && share(c, (x) => !!x && parseNumber(x) == null && (FEED_COL.test(x) || /verbrauch|bezug|consumption|entnahme|1\.8\.\d/i.test(x))) > 0.9) dirCol = c;
  }
  const tCol = dateHasTime ? -1 : (timeCols.length ? timeCols[0] : -1);
  const hasTime = dateHasTime || tCol >= 0;
  // Gibt es Anfang und Ende je Zeile? Dann ist die erste Zeit der Anfang.
  const explicitEnd = (dateHasTime && dateCols.length > 0) || (!dateHasTime && timeCols.length > 1)
    || sample.some((r) => (parseDateTime(r[dCol]) || {}).range || (tCol >= 0 && (parseTime(r[tCol]) || {}).range));

  // Zeilen je Zählpunkt und Richtung (nur wenn die Datei dafür eigene Spalten hat), jeweils aufsteigend nach Zeit
  const groups = new Map();
  for (const r of data) {
    const k = `${meterCol >= 0 ? meterIdIn(r[meterCol] || '') || '' : ''}|${dirCol >= 0 ? (FEED_COL.test(r[dirCol] || '') ? 'feedin' : 'consumption') : ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const rawT = (r) => { const p = parseDateTime(r[dCol]); return Date.UTC(p.y, p.m - 1, p.d, p.H, p.M); };
  for (const g of groups.values()) {
    let down = 0;
    const n = Math.min(g.length, 50);
    for (let i = 1; i < n; i++) if (rawT(g[i]) < rawT(g[i - 1])) down++;
    if (n > 1 && down > (n - 1) / 2) g.reverse(); // neueste Zeile zuerst
  }
  const lead = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  data = lead;

  // Zahlenspalten
  const used = new Set([dCol, ...timeCols, ...dateCols, meterCol, dirCol]);
  const leadSample = lead.slice(0, 200);
  const cols = [];
  for (let c = 0; c < width; c++) {
    if (used.has(c)) continue;
    const cells = leadSample.map((r) => r[c]).filter((x) => x != null && x !== '');
    if (cells.length < leadSample.length * 0.5) continue;
    if (cells.filter((x) => parseNumber(x) != null).length < cells.length * 0.9) continue;
    const commaDecimal = cells.some((x) => /\d,\d/.test(x)) ? true : cells.some((x) => /\d\.\d/.test(x)) ? false : null;
    const nums = cells.map((x) => parseNumber(x, commaDecimal)).filter((x) => x != null);
    // Zählerstände wachsen von Zeile zu Zeile: keine Verbrauchsspalte
    let rising = 0;
    for (let i = 1; i < nums.length; i++) if (nums[i] >= nums[i - 1]) rising++;
    const hd = head(c);
    const counter = COUNTER_COL.test(hd) || (nums.length > 8 && rising >= (nums.length - 1) * 0.98 && nums[nums.length - 1] - nums[0] > 0 && nums[0] > 50);
    cols.push({ c, head: hd, commaDecimal, counter, skip: SKIP_COL.test(hd), feed: FEED_COL.test(hd), use: USE_COL.test(hd), tariff: TARIFF_COL.test(hd), meter: meterIdIn(hd), unit: unitOf(hd) });
  }
  let values = cols.filter((x) => !x.skip && !x.counter);
  let fromReadings = false;
  if (!values.length) values = cols.filter((x) => !x.counter && !COUNTER_COL.test(x.head));
  if (!values.length) { values = cols.filter((x) => x.counter); fromReadings = values.length > 0; }
  if (!values.length) return fail('no-values', { info: { delim, rows: rows.length, header } });
  // Mehrere Zahlenspalten ohne erkennbare Überschrift: nur die erste nehmen
  if (values.length > 1 && values.some((x) => x.use || x.feed || x.meter)) values = values.filter((x) => x.use || x.feed || x.meter);
  else if (values.length > 1) values = [values[0]];
  // Je Zählpunkt und Richtung: Energie vor Leistung; mehrere Spalten nur addieren, wenn es Tarifregister sind (HT/NT)
  const targets = new Map();
  for (const col of values) {
    const k = `${col.meter || ''}|${col.feed ? 'feedin' : 'consumption'}`;
    if (!targets.has(k)) targets.set(k, []);
    targets.get(k).push(col);
  }
  const ignored = [];
  values = [];
  for (const list of targets.values()) {
    let pick = list.some((x) => !isPower(x.unit)) ? list.filter((x) => !isPower(x.unit)) : list;
    if (pick.length > 1 && !pick.every((x) => x.tariff)) pick = [pick[0]];
    for (const x of list) (pick.includes(x) ? values : ignored).push(x);
  }

  // Zeitraster: häufigster Abstand in der größten Gruppe
  const leadStamps = stampsOf(lead, dCol, tCol, hasTime);
  const valid = leadStamps.filter((t) => t != null);
  if (valid.length < 3) return fail('too-few', { info: { delim, rows: rows.length } });
  const diffs = new Map();
  for (let i = 1; i < valid.length; i++) { const d = valid[i] - valid[i - 1]; if (d > 0) diffs.set(d, (diffs.get(d) || 0) + 1); }
  let step = DAY, top = 0;
  for (const [d, n] of diffs) if (n > top) { top = n; step = d; }
  if (step > DAY * 1.5) return fail('too-coarse', { info: { delim, rows: rows.length, header, step: step / 1000 } });
  const interval = !hasTime ? DAY : step <= Q * 1.5 ? Q : step <= HOUR * 0.75 ? 1800000 : step <= HOUR * 1.5 ? HOUR : DAY;

  // Steht der Zeitpunkt am Ende des Intervalls? (erste Zeile 00:15 statt 00:00, oder die Spalte heißt „bis“/„Ende“)
  let stamp = 'start';
  if (interval < DAY && !explicitEnd && !fromReadings) {
    const hd = `${head(dCol)} ${tCol >= 0 ? head(tCol) : ''}`.toLowerCase();
    const f = new Date(valid[0]);
    if (/\b(bis|ende|end|endzeit)\b/.test(hd) && !/\b(von|ab|start|beginn|anfang)\b/.test(hd)) stamp = 'end';
    else if (f.getHours() * 60 + f.getMinutes() === interval / 60000) stamp = 'end';
  }
  const back = stamp === 'end' ? interval : 0;

  // Werte je Gruppe und Spalte in kWh je Intervall
  const meters = new Map();
  const fileMeter = meterIdIn(lines.slice(0, Math.max(first, 1)).join(' ')) || null;
  const units = [];
  for (const [gk, g] of groups) {
    const [gMeter, gFlow] = gk.split('|');
    const stamps = g === lead ? leadStamps : stampsOf(g, dCol, tCol, hasTime);
    for (const col of values) {
      const unit = col.unit || 'kWh';
      const factor = unit === 'MWh' ? 1000 : unit === 'Wh' ? 0.001 : unit === 'kW' ? interval / HOUR : unit === 'W' ? interval / HOUR / 1000 : 1;
      if (!units.includes(unit)) units.push(unit);
      const raw = g.map((r) => parseNumber(r[col.c], col.commaDecimal));
      const id = col.meter || gMeter || fileMeter || 'IMPORT';
      const m = meters.get(id) || { id, flows: {} };
      meters.set(id, m);
      const put = (flow, t, v) => {
        const fl = (m.flows[flow] ||= { map: new Map() });
        fl.map.set(t, (col.tariff && fl.map.has(t) && fl.col !== col.c ? fl.map.get(t) : 0) + v);
      };
      const baseFlow = col.feed || gFlow === 'feedin' ? 'feedin' : 'consumption';
      if (fromReadings) {
        // Zählerstände: der Verbrauch ist der Unterschied zum nächsten Stand
        for (let i = 0; i + 1 < g.length; i++) {
          const d = raw[i + 1] - raw[i];
          if (stamps[i] == null || stamps[i + 1] == null || raw[i] == null || raw[i + 1] == null || d < 0) continue;
          if (stamps[i + 1] - stamps[i] > interval * 1.5) continue; // Lücke: nicht auf einen Tag buchen
          put(baseFlow, stamps[i], d * (isPower(unit) ? 1 : factor));
        }
      } else {
        const signed = !col.feed && raw.some((v) => v != null && v < 0);
        for (let i = 0; i < g.length; i++) {
          const t = stamps[i], v = raw[i];
          if (t == null || v == null) continue;
          const kwh = v * factor;
          // eine Spalte mit Vorzeichen: Minus ist Einspeisung
          put(signed && kwh < 0 ? 'feedin' : baseFlow, t - back, Math.abs(kwh));
        }
      }
      for (const fl of Object.values(m.flows)) if (fl.col == null) fl.col = col.c;
    }
  }
  const out = [];
  let from = Infinity, to = -Infinity, count = 0;
  for (const m of meters.values()) {
    for (const [flow, fl] of Object.entries(m.flows)) {
      const points = [...fl.map.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
      if (!points.length) { delete m.flows[flow]; continue; }
      m.flows[flow] = { interval: interval / 1000, points };
      from = Math.min(from, points[0].t);
      to = Math.max(to, points[points.length - 1].t + interval);
      count += points.length;
    }
    if (Object.keys(m.flows).length) out.push(m);
  }
  if (count < 3) return fail('too-few', { info: { delim, rows: rows.length } });
  return {
    ok: true,
    meters: out,
    info: {
      delim, rows: data.length, header, interval: interval / 1000, stamp, units, from, to, count, fromReadings,
      columns: values.map((x) => x.head || `Spalte ${x.c + 1}`), ignored: ignored.map((x) => x.head || `Spalte ${x.c + 1}`),
    },
  };
}

/**
 * Bericht über den Aufbau einer Datei, ohne Inhalte: in der Kopfzeile bleiben die Wörter, alle Ziffern werden zu 9,
 * in allen anderen Zeilen auch die Buchstaben zu a. So sieht man Spalten, Trennzeichen und Schreibweise von Datum
 * und Zahlen, aber keine Werte, keine Zählpunktnummer und keine Namen.
 */
export function formatReport(text, result, { name = '', lines: maxLines = 14 } = {}) {
  const { delim, lines } = splitRows(text);
  const header = result && result.info && result.info.header ? result.info.header.join(delim) : null;
  const mask = (l) => l.replace(/[A-Za-zÄÖÜäöüß]/g, 'a').replace(/\d/g, '9');
  const shown = lines.slice(0, maxLines).map((l) => (header && splitLine(l, delim).join(delim) === header ? l.replace(/\d/g, '9') : mask(l)).slice(0, 200));
  const info = result && result.info ? result.info : {};
  return [
    'Netzblick: Aufbau einer Exportdatei (ohne Inhalte)',
    `Datei: ${String(name).replace(/\d/g, '9').replace(/^.*[\\/]/, '').slice(-60) || '–'}`,
    `Zeilen: ${lines.length}, Trennzeichen: ${delim === '\t' ? 'Tabulator' : delim}`,
    `Erkannt: ${result && result.ok ? `ja, ${info.count} Werte, Raster ${info.interval} s, Zeitpunkt am ${info.stamp === 'end' ? 'Ende' : 'Anfang'}, Einheiten ${(info.units || []).join('/')}` : `nein (${(result && result.reason) || 'unbekannt'})`}`,
    '',
    ...shown,
  ].join('\n');
}
