// Dateien, die keine reine CSV sind, in Zeilen aus Text verwandeln: Excel (.xlsx und das alte .xls), Tabellen im HTML- oder
// XML-Format mit der Endung .xls und ZIP-Archive mit Dateien darin. Alles hier im Gerät, ohne fremde Bibliothek.
// Datum und Uhrzeit kommen als „2026-12-31 23:45“ heraus, Zahlen mit Punkt als Dezimalzeichen.

/** Fehler mit Kennung: 'locked' (Kennwort), 'unreadable' (beschädigt oder unbekannter Aufbau) */
export class TableError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const bad = (code = 'unreadable') => { throw new TableError(code); };

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/* ------------------------------------------------------------ ZIP und DEFLATE */

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_BITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** Codelängen → Nachschlagetabelle: Index sind die nächsten Bits, Inhalt (Symbol << 4) | Länge */
function huffman(lengths) {
  const count = new Uint16Array(16), next = new Uint16Array(16);
  let max = 0;
  for (const l of lengths) { count[l]++; if (l > max) max = l; }
  count[0] = 0;
  for (let i = 1, code = 0; i <= max; i++) { code = (code + count[i - 1]) << 1; next[i] = code; }
  const table = new Uint16Array(1 << max);
  for (let s = 0; s < lengths.length; s++) {
    const l = lengths[s];
    if (!l) continue;
    let c = next[l]++, r = 0;
    for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1; }
    for (let i = r; i < table.length; i += 1 << l) table[i] = (s << 4) | l;
  }
  return { table, max, mask: (1 << max) - 1 };
}

let fixed = null;
const fixedTables = () => (fixed ||= {
  lit: huffman(Uint8Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))),
  dist: huffman(new Uint8Array(30).fill(5)),
});

const MAX_FILE = 300e6; // entpackt; mehr hat kein Lastprofil

/** DEFLATE entpacken (RFC 1951). Selbst gemacht, weil „deflate-raw“ in älteren Browsern und Systemen fehlt. */
export function inflate(src, size = 0) {
  let out = new Uint8Array(size || Math.max(1024, src.length * 4));
  let o = 0, i = 0, hold = 0, have = 0, last = false;
  const room = (n) => {
    if (o + n <= out.length) return;
    if (o + n > MAX_FILE) bad();
    const bigger = new Uint8Array(Math.max(out.length * 2, o + n));
    bigger.set(out);
    out = bigger;
  };
  const take = (n) => {
    while (have < n) { if (i >= src.length) bad(); hold |= src[i++] << have; have += 8; }
    const v = hold & ((1 << n) - 1);
    hold >>>= n; have -= n;
    return v;
  };
  const symbol = (h) => {
    while (have < h.max && i < src.length) { hold |= src[i++] << have; have += 8; }
    const e = h.table[hold & h.mask], l = e & 15;
    if (!l || l > have) bad();
    hold >>>= l; have -= l;
    return e >> 4;
  };
  while (!last) {
    last = take(1) === 1;
    const type = take(2);
    if (type === 0) {
      i -= have >> 3; hold = 0; have = 0; // weiter am nächsten ganzen Byte
      const n = u16(src, i);
      if (i + 4 + n > src.length || (n ^ 0xffff) !== u16(src, i + 2)) bad();
      room(n);
      out.set(src.subarray(i + 4, i + 4 + n), o);
      o += n; i += 4 + n;
      continue;
    }
    if (type === 3) bad();
    let { lit, dist } = type === 1 ? fixedTables() : {};
    if (type === 2) {
      const nl = take(5) + 257, nd = take(5) + 1, nc = take(4) + 4;
      const cl = new Uint8Array(19);
      for (let k = 0; k < nc; k++) cl[CODE_ORDER[k]] = take(3);
      const ch = huffman(cl), all = new Uint8Array(nl + nd);
      for (let k = 0; k < all.length;) {
        const s = symbol(ch);
        if (s < 16) { all[k++] = s; continue; }
        const v = s === 16 ? all[k - 1] : 0;
        const n = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7);
        if ((s === 16 && !k) || k + n > all.length) bad();
        all.fill(v, k, k += n);
      }
      lit = huffman(all.subarray(0, nl));
      dist = huffman(all.subarray(nl));
    }
    for (;;) {
      const s = symbol(lit);
      if (s === 256) break;
      if (s < 256) { if (o >= out.length) room(1); out[o++] = s; continue; }
      if (s > 285) bad();
      const n = LEN_BASE[s - 257] + take(LEN_BITS[s - 257]);
      const ds = symbol(dist);
      if (ds > 29) bad();
      const d = DIST_BASE[ds] + take(DIST_BITS[ds]);
      if (d > o) bad();
      room(n);
      for (let k = 0; k < n; k++, o++) out[o] = out[o - d];
    }
  }
  return out.subarray(0, o);
}

/** Inhalt eines ZIP-Archivs → Map(Name → Funktion, die den Inhalt liefert) */
export function unzip(b) {
  let e = b.length - 22;
  while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
  if (e < 0) bad();
  const files = new Map();
  const n = u16(b, e + 10);
  for (let k = 0, p = u32(b, e + 16); k < n; k++) {
    if (u32(b, p) !== 0x02014b50) bad();
    const flags = u16(b, p + 8), method = u16(b, p + 10), packed = u32(b, p + 20), size = u32(b, p + 24), at = u32(b, p + 42);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + u16(b, p + 28))).replace(/\\/g, '/');
    p += 46 + u16(b, p + 28) + u16(b, p + 30) + u16(b, p + 32);
    files.set(name, () => {
      if (flags & 1) bad('locked');
      if (size > MAX_FILE || u32(b, at) !== 0x04034b50) bad();
      const from = at + 30 + u16(b, at + 26) + u16(b, at + 28);
      const data = b.subarray(from, from + packed);
      return method === 0 ? data : method === 8 ? inflate(data, size) : bad();
    });
  }
  return files;
}

/* ------------------------------------------------------------ Gemeinsames */

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€', ndash: '–' };
const unescapeXml = (s) => (s.includes('&') ? s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec, hex, name) => (dec || hex ? String.fromCodePoint(Math.min(0x10ffff, dec ? +dec : parseInt(hex, 16))) : NAMED[name] ?? m)) : s);
const attr = (s, name) => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(s); return m ? m[1] : null; };
/** Dasselbe schnell, für Hunderttausende Zellen */
const quick = (s, key) => { const i = s.indexOf(key); return i < 0 ? null : s.slice(i + key.length, s.indexOf('"', i + key.length)); };
const p2 = (n) => String(n).padStart(2, '0');

/** Zahl aus einer Zelle, die als Datum formatiert ist → „2026-12-31 23:45“, nur Datum oder nur Uhrzeit */
export function serialText(n, date1904 = false) {
  const sec = Math.round(n * 86400);
  const d = new Date((date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + sec * 1000);
  const time = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}${d.getUTCSeconds() ? `:${p2(d.getUTCSeconds())}` : ''}`;
  if (n >= 0 && n < 1) return time;
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}${sec % 86400 ? ` ${time}` : ''}`;
}

/** Zeigt dieses Zahlenformat ein Datum oder eine Uhrzeit? */
const isDateFormat = (id, code) => (code != null
  ? /[dmyhs]/i.test(code.replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]|general/gi, ''))
  : (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58));

const columnIndex = (ref) => { let c = 0; for (let i = 0; i < ref.length; i++) { const x = ref.charCodeAt(i) & 0xdf; if (x < 65 || x > 90) break; c = c * 26 + x - 64; } return c - 1; };
const filled = (rows) => rows.map((r) => Array.from(r, (x) => (x == null ? '' : x))).filter((r) => r.some((x) => x !== ''));

/**
 * Datumsspalten, die als bloße Zahl gespeichert sind (45292,0104 statt 01.01.2024 00:15), in Text verwandeln.
 * Nur wenn in der Tabelle sonst nirgends ein Datum steht und die Zahlen im Viertelstunden- oder Tagesraster liegen.
 */
function reviveSerials(rows) {
  if (rows.some((r) => r.some((x) => /^\d{4}-\d\d-\d\d|^\d{1,2}\.\d{1,2}\.\d{2,4}/.test(x)))) return rows;
  const width = Math.max(0, ...rows.map((r) => r.length));
  const cols = [];
  for (let c = 0; c < width; c++) {
    const nums = rows.map((r) => r[c]).filter((x) => x && /^\d{5}(\.\d+)?$/.test(x)).map(Number).filter((n) => n > 36526 && n < 73050 && Math.abs(n * 96 - Math.round(n * 96)) < 0.01);
    if (nums.length >= 3 && nums.length > rows.length / 2) cols.push(c);
  }
  if (cols.length) for (const r of rows) for (const c of cols) if (/^\d{5}(\.\d+)?$/.test(r[c] || '')) r[c] = serialText(+r[c]);
  return rows;
}

/* ------------------------------------------------------------ .xlsx */

function readXlsx(files) {
  const get = (name) => {
    const f = files.get(name);
    if (!f) return '';
    const xml = new TextDecoder().decode(f());
    // manche Programme schreiben jedes Element mit Vorsilbe (<x:row>)
    const p = /<(\w+:)(?:worksheet|sst|styleSheet|workbook)\b/.exec(xml.slice(0, 3000));
    return p ? xml.replaceAll(`<${p[1]}`, '<').replaceAll(`</${p[1]}`, '</') : xml;
  };
  const book = get('xl/workbook.xml');
  const targets = new Map();
  for (const [, a] of get('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)>/g)) targets.set(attr(a, 'Id'), String(attr(a, 'Target')).replace(/^\/?(?:xl\/)?/, 'xl/'));
  const date1904 = /<workbookPr\b[^>]*date1904="(?:1|true)"/.test(book);

  const strings = [];
  for (const [, si] of get('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    let s = '';
    for (const [, t] of si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)) s += t;
    strings.push(unescapeXml(s).trim());
  }

  const styles = get('xl/styles.xml');
  const codes = new Map();
  for (const [, a] of styles.matchAll(/<numFmt\b([^>]*)>/g)) codes.set(+attr(a, 'numFmtId'), unescapeXml(attr(a, 'formatCode') || ''));
  const dates = [];
  for (const [, a] of (/<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(styles) || [''])[0].matchAll(/<xf\b([^>]*)>/g)) { const id = +attr(a, 'numFmtId'); dates.push(isDateFormat(id, codes.get(id))); }

  const sheets = [];
  for (const [, a] of book.matchAll(/<sheet\b([^>]*)>/g)) {
    const file = targets.get(attr(a, 'r:id') || attr(a, 'id'));
    if (!file || !/worksheets\//.test(file)) continue;
    const rows = [];
    let row = null, col = -1;
    const xml = get(file);
    const re = /<row\b[^>]*>|<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    for (let m; (m = re.exec(xml));) {
      if (m[1] === undefined) { rows.push(row = []); col = -1; continue; }
      const ref = quick(m[1], ' r="');
      col = ref ? columnIndex(ref) : col + 1;
      if (!row || m[2] == null || col < 0 || col > 400) continue;
      const type = quick(m[1], ' t="') || 'n';
      if (type === 'inlineStr') { row[col] = unescapeXml([...m[2].matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join('')).trim(); continue; }
      const from = m[2].indexOf('<v>');
      const v = from >= 0 ? m[2].slice(from + 3, m[2].indexOf('</v>', from)) : (/<v\b[^>]*>([^<]*)<\/v>/.exec(m[2]) || [])[1];
      if (v == null) continue;
      if (type === 's') row[col] = strings[+v] ?? '';
      else if (type === 'n') row[col] = v === '' || !Number.isFinite(+v) ? '' : dates[+(quick(m[1], ' s="') || 0)] ? serialText(+v, date1904) : String(+v);
      else if (type !== 'e') row[col] = unescapeXml(v).trim();
    }
    const name = unescapeXml(attr(a, 'name') || '');
    const out = reviveSerials(filled(rows));
    if (out.length) sheets.push({ name, rows: out });
  }
  return sheets;
}

/* ------------------------------------------------------------ .xls (Excel 97 bis 2003) */

/** Datei im OLE-Behälter: liefert den Datenstrom mit der Arbeitsmappe */
function workbookStream(b) {
  const size = 1 << u16(b, 30), mini = 1 << u16(b, 32), cut = u32(b, 56);
  if (size < 512 || size > 4096 || mini > 512) bad();
  const at = (s) => (s + 1) * size;
  const END = 0xfffffffa; // ab hier: Ende der Kette oder frei
  const fatSectors = [];
  for (let i = 0; i < 109; i++) { const s = u32(b, 76 + i * 4); if (s < END) fatSectors.push(s); }
  for (let s = u32(b, 68), n = 0; s < END && n < 10000; n++) {
    for (let i = 0; i < size / 4 - 1; i++) { const x = u32(b, at(s) + i * 4); if (x < END) fatSectors.push(x); }
    s = u32(b, at(s) + size - 4);
  }
  const next = (s) => { const f = fatSectors[Math.floor(s / (size / 4))]; return f === undefined ? END : u32(b, at(f) + (s % (size / 4)) * 4); };
  const chain = (start) => {
    const parts = [];
    let n = 0;
    for (let s = start; s < END; s = next(s)) { if (at(s) >= b.length || ++n > b.length / size + 1) bad(); parts.push(b.subarray(at(s), at(s) + size)); }
    const out = new Uint8Array(parts.reduce((x, y) => x + y.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  const dir = chain(u32(b, 48));
  const entries = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const n = Math.max(0, Math.min(64, u16(dir, p + 64)) - 2);
    entries.push({ name: new TextDecoder('utf-16le').decode(dir.subarray(p, p + n)), type: dir[p + 66], start: u32(dir, p + 116), size: u32(dir, p + 120) });
  }
  if (entries.some((e) => /^Encrypt/.test(e.name))) bad('locked'); // .xlsx mit Kennwort
  const wb = entries.find((e) => e.type === 2 && /^(workbook|book)$/i.test(e.name));
  if (!wb) bad();
  if (wb.size >= cut) return chain(wb.start).subarray(0, wb.size);
  // sehr kleine Mappen liegen im „Mini-Strom“ des Wurzeleintrags
  const root = chain(entries[0].start), miniFat = chain(u32(b, 60));
  const out = new Uint8Array(wb.size);
  for (let s = wb.start, o = 0; s < END && o < out.length; o += mini) {
    out.set(root.subarray(s * mini, s * mini + Math.min(mini, out.length - o)), o);
    if (s * 4 + 4 > miniFat.length) break;
    s = u32(miniFat, s * 4);
  }
  return out;
}

function readXls(b) {
  const s = workbookStream(b);
  const view = new DataView(s.buffer, s.byteOffset, s.byteLength);
  const latin = new TextDecoder('windows-1252'), wide = new TextDecoder('utf-16le');
  const eight = new DataView(new ArrayBuffer(8));
  /** Kurzform einer Zahl: ganze Zahl mit 30 Bit oder die obere Hälfte einer Gleitkommazahl, wahlweise in Hundertsteln */
  const rk = (x) => {
    eight.setUint32(0, (x & 0xfffffffc) >>> 0);
    const v = x & 2 ? (x | 0) >> 2 : eight.getFloat64(0);
    return x & 1 ? v / 100 : v;
  };
  const short = (p, chars, flags) => (flags & 1 ? wide.decode(s.subarray(p, p + chars * 2)) : latin.decode(s.subarray(p, p + chars)));

  if (u16(s, 0) !== 0x0809 || u16(s, 4) !== 0x0600) bad(); // älter als Excel 97
  const strings = [], codes = new Map(), dates = [], bounds = [];
  let date1904 = false;

  /** Gemeinsame Texte: ein Eintrag kann mitten im Wort in den nächsten Datensatz reichen */
  const readStrings = (parts) => {
    let k = 0, p = parts[0].from + 8, left = parts[0].to - p;
    const total = u32(s, parts[0].from + 4);
    const advance = () => { k++; if (k >= parts.length) bad(); p = parts[k].from; left = parts[k].to - p; };
    const skip = (n) => { while (n > left) { n -= left; advance(); } p += n; left -= n; };
    for (let i = 0; i < total; i++) {
      if (!left) { if (k + 1 >= parts.length) break; advance(); }
      let chars = u16(s, p), flags = s[p + 2];
      p += 3; left -= 3;
      let runs = 0, ext = 0;
      if (flags & 8) { runs = u16(s, p); p += 2; left -= 2; }
      if (flags & 4) { ext = u32(s, p); p += 4; left -= 4; }
      let text = '';
      while (chars > 0) {
        if (!left) { advance(); flags = s[p]; p++; left--; }
        const n = Math.min(chars, flags & 1 ? left >> 1 : left);
        if (!n) bad();
        text += short(p, n, flags);
        const bytes = flags & 1 ? n * 2 : n;
        p += bytes; left -= bytes; chars -= n;
      }
      skip(runs * 4 + ext);
      strings.push(text.trim());
    }
  };

  // erster Teil: Verzeichnis der Blätter, Texte und Zahlenformate
  for (let p = 0; p + 4 <= s.length;) {
    const id = u16(s, p), n = u16(s, p + 2), q = p + 4;
    if (id === 0x0a) break;
    if (id === 0x2f) bad('locked');
    if (id === 0x22) date1904 = u16(s, q) === 1;
    else if (id === 0x85) { if (s[q + 5] === 0) bounds.push({ at: u32(s, q), name: short(q + 8, s[q + 6], s[q + 7]) }); }
    else if (id === 0x41e) codes.set(u16(s, q), short(q + 5, u16(s, q + 2), s[q + 4]));
    else if (id === 0xe0) dates.push(u16(s, q + 2));
    else if (id === 0xfc) {
      const parts = [{ from: q, to: q + n }];
      let x = q + n;
      while (u16(s, x) === 0x3c) { parts.push({ from: x + 4, to: x + 4 + u16(s, x + 2) }); x += 4 + u16(s, x + 2); }
      readStrings(parts);
      p = x;
      continue;
    }
    p = q + n;
  }
  const dateStyle = dates.map((id) => isDateFormat(id, codes.get(id)));
  const sheets = [];
  for (const { at, name } of bounds) {
    const rows = [];
    const put = (r, c, x) => { if (c <= 400) (rows[r] ||= [])[c] = x; };
    const number = (r, c, xf, v) => put(r, c, dateStyle[xf] ? serialText(v, date1904) : String(v));
    let pending = null, depth = 0;
    for (let p = at; p + 4 <= s.length;) {
      const id = u16(s, p), n = u16(s, p + 2), q = p + 4;
      p = q + n;
      if (id === 0x0809) { depth++; continue; }
      if (id === 0x0a) { if (--depth <= 0) break; continue; }
      if (depth > 1) continue; // eingebettete Diagramme
      const r = u16(s, q), c = u16(s, q + 2), xf = u16(s, q + 4);
      if (id === 0xfd) put(r, c, strings[u32(s, q + 6)] ?? '');
      else if (id === 0x203) number(r, c, xf, view.getFloat64(q + 6, true));
      else if (id === 0x27e) number(r, c, xf, rk(u32(s, q + 6)));
      else if (id === 0xbd) for (let k = 0; k * 6 + 6 <= n - 6; k++) number(r, c + k, u16(s, q + 4 + k * 6), rk(u32(s, q + 6 + k * 6)));
      else if (id === 0x204) put(r, c, short(q + 9, u16(s, q + 6), s[q + 8]).trim());
      else if (id === 0x06) { // Formel: Ergebnis als Zahl, oder als Text im nächsten Datensatz
        if (u16(s, q + 12) !== 0xffff) number(r, c, xf, view.getFloat64(q + 6, true));
        else pending = s[q + 6] === 0 ? [r, c] : null;
      } else if (id === 0x207 && pending) { put(pending[0], pending[1], short(q + 3, u16(s, q), s[q + 2]).trim()); pending = null; }
    }
    const out = reviveSerials(filled(rows.filter(Boolean)));
    if (out.length) sheets.push({ name, rows: out });
  }
  return sheets;
}

/* ------------------------------------------------------------ Tabellen als HTML oder XML, oft mit der Endung .xls */

const plain = (html) => unescapeXml(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

function readHtml(text) {
  const tables = text.split(/<table\b/i).slice(1).map((t) => ({
    name: '',
    rows: filled((t.split(/<\/table>/i)[0].match(/<tr\b[\s\S]*?(?:<\/tr>|(?=<tr\b)|$)/gi) || []).map((tr) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)(?=<\/t[dh]>|<t[dh]\b|<\/tr>|$)/gi)].map((c) => plain(c[1])))),
  }));
  return tables.filter((t) => t.rows.length);
}

function readXml2003(text) {
  return text.split(/<(?:ss:)?Worksheet\b/).slice(1).map((ws) => ({
    name: unescapeXml((/ss:Name="([^"]*)"/.exec(ws) || [])[1] || ''),
    rows: filled((ws.match(/<(?:ss:)?Row\b[\s\S]*?<\/(?:ss:)?Row>/g) || []).map((row) => {
      const out = [];
      let c = -1;
      for (const m of row.matchAll(/<(?:ss:)?Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:ss:)?Cell>)/g)) {
        const i = attr(m[1], 'ss:Index');
        c = i ? +i - 1 : c + 1;
        const d = /<(?:ss:)?Data\b[^>]*>([\s\S]*?)<\/(?:ss:)?Data>/.exec(m[2] || '');
        if (d && c <= 400) out[c] = plain(d[1]);
      }
      return out;
    })),
  })).filter((t) => t.rows.length);
}

/** Steckt in diesem Text eine HTML- oder XML-Tabelle? → Blätter, sonst null */
export function markupTables(text) {
  const head = text.slice(0, 4000);
  if (/urn:schemas-microsoft-com:office:spreadsheet/.test(head)) return readXml2003(text);
  if (/<(?:html|table|!doctype)\b/i.test(head) && /<tr\b/i.test(text)) return readHtml(text);
  return null;
}

/* ------------------------------------------------------------ Einstieg */

/** Was für eine Datei ist das? 'zip' | 'xls' | 'pdf' | null (Text) */
export function binaryKind(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) return 'zip';
  if (b[0] === 0xd0 && b[1] === 0xcf) return 'xls';
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';
  return null;
}

/**
 * Excel-Datei oder ZIP-Archiv öffnen.
 * → {kind: 'xlsx' | 'xls', sheets: [{name, rows}]} oder {kind: 'zip', files: [{name, data}]}
 */
export function openBinary(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const kind = binaryKind(b);
  if (kind === 'xls') return { kind: 'xls', sheets: readXls(b) };
  if (kind !== 'zip') bad();
  const files = unzip(b);
  if (files.has('xl/workbook.xml')) return { kind: 'xlsx', sheets: readXlsx(files) };
  const inner = [...files.entries()].filter(([name]) => /\.(?:csv|txt|tsv|xlsx|xls)$/i.test(name) && !/(?:^|\/)(?:\.|__MACOSX)/.test(name)).slice(0, 60);
  if (!inner.length) bad();
  return { kind: 'zip', files: inner.map(([name, read]) => ({ name: name.replace(/^.*\//, ''), data: read() })) };
}
