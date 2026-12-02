// Text aus HTML und PDF, Zahlen im deutschen Format, Preise finden.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', ndash: '–', mdash: '—', shy: '', deg: '°', sup2: '²', middot: '·', bdquo: '„', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', bull: '•', hellip: '…', thinsp: ' ', ensp: ' ', emsp: ' ' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] != null ? ENTITIES[e] : m;
  });
}

/** HTML → lesbarer Text, Blöcke als Zeilen, Tabellenzellen mit „ | “ getrennt */
export function htmlToText(html) {
  let s = String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|li|tr|h[1-6]|section|article|header|footer|table|tbody|thead|ul|ol|dl|dt|dd|main|aside|nav|figure|figcaption|label|button)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s).replace(/ /g, ' ');
  return s.split('\n').map((l) => l.replace(/[ \t\r\f\v]+/g, ' ').trim()).filter(Boolean).join('\n');
}

/** Eingebettete JSON-Daten (z. B. __NEXT_DATA__, application/ld+json) aus HTML */
export function jsonScripts(html) {
  const out = [];
  for (const m of String(html).matchAll(/<script\b[^>]*type=["'](application\/(?:ld\+)?json)["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { out.push(JSON.parse(m[2])); } catch { /* kein gültiges JSON */ }
  }
  const next = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(String(html));
  if (next) { try { out.push(JSON.parse(next[1])); } catch { /* */ } }
  return out;
}

let pdfjs = null;
/** PDF → Text; Zeilen nach der Höhe auf der Seite zusammengesetzt */
export async function pdfToText(buffer) {
  const text = await pdfText(buffer);
  // gescannte Preisblätter (kaum Text): Texterkennung mit pdftoppm + tesseract, wenn vorhanden
  if (text.replace(/\s+/g, '').length < 80 && process.env.OCR !== '0') {
    const ocr = await ocrPdf(buffer).catch(() => '');
    if (ocr.replace(/\s+/g, '').length > text.replace(/\s+/g, '').length) return ocr;
  }
  return text;
}

async function ocrPdf(buffer) {
  const { execFile } = await import('node:child_process');
  const { mkdtemp, writeFile, readdir, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, { maxBuffer: 32 << 20 }, (e, out) => (e ? rej(e) : res(out))));
  const dir = await mkdtemp(join(tmpdir(), 'ocr-'));
  try {
    await writeFile(join(dir, 'in.pdf'), Buffer.from(buffer));
    await run('pdftoppm', ['-r', '250', '-png', '-l', '6', join(dir, 'in.pdf'), join(dir, 'p')]);
    const imgs = (await readdir(dir)).filter((f) => f.endsWith('.png')).sort();
    const parts = [];
    for (const f of imgs) parts.push(await run('tesseract', [join(dir, f), '-', '-l', 'deu', '--psm', '6']));
    return parts.join('\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function pdfText(buffer) {
  if (!pdfjs) pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer).slice(), // Kopie: pdf.js übernimmt den Speicher
    isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const rows = new Map();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 3) * 3;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ x: it.transform[4], w: it.width || 0, size: Math.abs(it.transform[0]) || 10, s: it.str });
    }
    // Zeile zusammensetzen; gesperrt gesetzte Zeichen („1 7 , 9 0“) ohne Leerzeichen, wenn sie fast aneinanderstoßen
    const joinRow = (items) => {
      let out = '', end = null;
      for (const it of items.sort((a, b) => a.x - b.x)) {
        const gap = end == null ? 0 : it.x - end;
        if (end != null) out += gap > it.size * 0.18 ? ' ' : '';
        out += it.s;
        end = it.x + it.w;
      }
      return out.replace(/\s+/g, ' ').trim();
    };
    const lines = [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, items]) => joinRow(items));
    pages.push(lines.join('\n'));
  }
  await doc.destroy();
  return pages.join('\n\f\n');
}

/** "19,90" | "1.234,5" | "19.90" → Zahl */
export function num(s) {
  if (s == null) return null;
  let t = String(s).trim().replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  const x = parseFloat(t);
  return isFinite(x) ? x : null;
}

const NUM = String.raw`(-?\d{1,3}(?:[.\s]\d{3})+(?:,\d+)?(?!\d)|-?\d+(?:[.,]\d+)?)`;
export const NUM_RE = NUM;

/**
 * Alle Preise mit Einheit im Text: Cent/kWh, Euro/kWh, Euro pro Monat/Jahr.
 * → [{value, unit: 'ct/kWh'|'€/Monat'|'€/Jahr', index, raw, gross: true|false|null}]
 * „netto“/„exkl.“ bzw. „brutto“/„inkl.“ in der Nähe setzt gross.
 */
export function findPrices(text) {
  const out = [];
  const res = [
    // 19,90 Cent/kWh · 2,50 €/Monat · 30 Euro pro Jahr
    [new RegExp(String.raw`${NUM}\s*(ct|cent|cents|eur(?:o)?|€)\s*(?:\/|je|pro|per|in der|im)\s*(kwh|monat|mon\.|mo\.|jahr|j\.|a\b)`, 'gi'), 1, 2, 3],
    // € 2,50 pro Monat
    [new RegExp(String.raw`(€|eur(?:o)?)\s*${NUM}\s*(?:\/|je|pro|per|im)\s*(kwh|monat|mon\.|mo\.|jahr|j\.)`, 'gi'), 2, 1, 3],
    // 2,50 € monatlich
    [new RegExp(String.raw`${NUM}\s*(€|eur(?:o)?)\s*(monatlich|jährlich)`, 'gi'), 1, 2, 3],
  ];
  for (const [re, iv, ic, ip] of res) for (const m of text.matchAll(re)) {
    let value = num(m[iv]);
    const cur = m[ic].toLowerCase();
    const per = m[ip].toLowerCase().replace('monatlich', 'monat').replace('jährlich', 'jahr');
    let unit;
    if (per === 'kwh') { unit = 'ct/kWh'; if (cur.startsWith('eur') || cur === '€') value *= 100; }
    else if (per.startsWith('mo')) unit = '€/Monat';
    else unit = '€/Jahr';
    const gross = vatNear(text, m.index, m.index + m[0].length);
    out.push({ value: Math.round(value * 1e6) / 1e6, unit, index: m.index, raw: m[0], gross });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** brutto/netto-Angabe, die dem Preis am nächsten steht (bis 50 Zeichen davor, 30 danach) → true | false | null */
function vatNear(text, start, end) {
  const before = text.slice(Math.max(0, start - 50), start).toLowerCase();
  const after = text.slice(end, end + 30).toLowerCase();
  const G = /brutto|inkl(?:\.|usive)?\s*(?:\d+\s*%\s*)?(?:ust|mwst|umsatzsteuer)/g;
  const N = /netto|exkl(?:\.|usive)?|zzgl\.?|ohne\s*(?:ust|mwst|umsatzsteuer)/g;
  let best = null;
  const scan = (str, re, val, fromEnd) => {
    for (const m of str.matchAll(re)) {
      const between = fromEnd ? str.slice(m.index + m[0].length) : str.slice(0, m.index);
      // Abstand in Zeichen; über einen Zeilenumbruch hinweg zählt es kaum (gehört meist zum Nachbarn)
      const d = between.length + (between.includes('\n') ? 100 : 0);
      if (!best || d < best.d) best = { d, val };
    }
  };
  scan(before, G, true, true); scan(before, N, false, true);
  scan(after, G, true, false); scan(after, N, false, false);
  return best ? best.val : null;
}

/** Erster Preis einer Einheit nach einem Stichwort (innerhalb von `within` Zeichen) */
export function priceAfter(text, keyword, unit, { within = 220, from = 0 } = {}) {
  const re = keyword instanceof RegExp ? new RegExp(keyword.source, keyword.flags.includes('g') ? keyword.flags : keyword.flags + 'g') : new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  re.lastIndex = from;
  const m = re.exec(text);
  if (!m) return null;
  const seg = text.slice(m.index, m.index + m[0].length + within);
  const p = findPrices(seg).find((x) => x.unit === unit);
  return p ? { ...p, index: p.index + m.index } : null;
}

/** Netto → brutto (20 % USt) */
export const gross = (x) => (x == null ? null : Math.round(x * 1.2 * 10000) / 10000);
export const round = (x, d = 4) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
