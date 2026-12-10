// Preisblätter lesen: Die meisten österreichischen Lieferanten drucken je Preis netto und brutto nebeneinander
// („Verbrauchspreis 12,63 15,16 Cent/kWh“). Erkannt wird ein Zahlenpaar, bei dem die zweite Zahl das 1,2-Fache der
// ersten ist; das ist robuster als feste Spalten und funktioniert auch bei alten Ständen aus dem Webarchiv.
import { num, NUM_RE } from './text.mjs';

const MONTHS = { jänner: 1, januar: 1, jan: 1, feber: 2, februar: 2, feb: 2, märz: 3, maerz: 3, mär: 3, april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12 };
const pad = (n) => String(n).padStart(2, '0');

/** „1. April 2026“, „01.04.2026“, „April 2026“ → 'JJJJ-MM-TT' */
export function parseDate(s) {
  if (!s) return null;
  let m = /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}|\d{2}\b)/.exec(s);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = /(?:(\d{1,2})\.\s*)?([a-zäöü]+)\.?\s+(\d{4})/i.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1] || 1)}`;
  return null;
}

/** Gültigkeit des Preisblatts → 'JJJJ-MM-TT' oder null */
export function validFrom(text) {
  // „Vertragsabschluss von Juli bis September 2026“ → Juli 2026
  text = String(text).replace(/von\s+([a-zäöü]+)\s+bis\s+[a-zäöü]+\s+(\d{4})/gi, '$1 $2');
  const re = /(?:gültig|gilt|preise)\s+(?:österreichweit\s+|für\s+neukund\w*\s+)?(?:ab|seit|von|für\s+(?:kunden|verträge)?[^.\n]{0,40}?(?:vertragsabschl(?:uss|üsse)|vertragsbeginn|abschluss|beginn)\s+(?:ab|im|von|vom|am)?)\s*(?:dem\s+)?([0-9]{1,2}\.\s*[0-9]{1,2}\.\s*(?:[0-9]{4}|[0-9]{2}\b)|[0-9]{1,2}\.\s*[a-zäöü]+\.?\s+[0-9]{4}|[a-zäöü]+\.?\s+[0-9]{4})/i;
  const m = re.exec(text);
  return m ? parseDate(m[1]) : null;
}

/** Zahlen in einem Textstück, mit Position */
function numbersIn(seg) {
  const out = [];
  for (const m of seg.matchAll(new RegExp(NUM_RE, 'g'))) {
    const v = num(m[1]);
    if (v != null) out.push({ v, i: m.index, s: m[1] });
  }
  return out;
}

/**
 * Brutto-Preis nach einer Beschriftung: Paar (netto, brutto) mit brutto ≈ 1,2 × netto, sonst eine Zahl mit
 * „inkl./brutto“ davor. → {gross, net, index} | null. within: so weit nach der Beschriftung suchen.
 */
export function pricePair(text, label, { within = 160, from = 0, min = 0, max = Infinity } = {}) {
  const re = label instanceof RegExp ? new RegExp(label.source, label.flags.replace('g', '') + 'g') : new RegExp(label, 'gi');
  re.lastIndex = from;
  let m;
  while ((m = re.exec(text))) {
    let seg = text.slice(m.index + m[0].length, m.index + m[0].length + within);
    // nicht in den nächsten Preis hineinlesen
    const next = /(verbrauchspreis|arbeitspreis|grundpreis|grundpauschale|grundgebühr|leistungspreis|messpreis)/i.exec(seg);
    if (next && next.index > 0) seg = seg.slice(0, next.index);
    const nums = numbersIn(seg).filter((x) => !/^\d{4}$/.test(x.s) && !/^0?[0-9]\.?$/.test(x.s.replace(/,0+$/, '')) || x.s.includes(','));
    for (let i = 0; i + 1 < nums.length; i++) {
      const a = nums[i].v, b = nums[i + 1].v;
      const zero = a === 0 && b === 0;
      if ((zero || (a > 0 && Math.abs(b - a * 1.2) <= Math.max(0.011, b * 0.003))) && b >= min && b <= max) {
        return { net: a, gross: b, index: m.index };
      }
    }
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  return null;
}

/** Verbrauchspreis brutto in Cent/kWh (EUR/kWh wird umgerechnet) */
export function energyPrice(text, label = /(?:verbrauchspreis|arbeitspreis|energiepreis)(?![^\n]{0,30}\b(?:nt|niedertarif|nacht)\b)/i, opts = {}) {
  const p = pricePair(text, label, { min: 0.03, max: 90, ...opts });
  if (!p) return null;
  return p.gross < 1 ? Math.round(p.gross * 1e6) / 1e4 : p.gross; // 0,1990 EUR/kWh → 19,90 ct
}

/** Grundpreis brutto in Euro pro Monat (Jahreswerte werden durch 12 geteilt, wenn „Jahr“ in der Nähe steht) */
export function basePrice(text, label = /(?:grundpreis|grundpauschale|grundgebühr|grundgebuehr|pauschale)/i, opts = {}) {
  const p = pricePair(text, label, { min: 0, max: 400, ...opts });
  if (!p) return null;
  const near = text.slice(p.index, p.index + 200).toLowerCase();
  const perYear = /jahr|\/\s*a\b|p\.\s*a\./.test(near) && !/monat/.test(near.slice(0, near.search(/jahr|\/\s*a\b|p\.\s*a\./)));
  return perYear ? Math.round((p.gross / 12) * 10000) / 10000 : p.gross;
}

/** Mehrere Tarife auf einem Blatt: Text an Überschriften teilen → [{name, text}] */
export function splitBy(text, headingRe) {
  const re = new RegExp(headingRe.source, headingRe.flags.includes('g') ? headingRe.flags : headingRe.flags + 'g');
  const marks = [...text.matchAll(re)].map((m) => ({ name: (m[1] || m[0]).trim(), i: m.index }));
  return marks.map((m, k) => ({ name: m.name, text: text.slice(m.i, k + 1 < marks.length ? marks[k + 1].i : undefined) }));
}

/**
 * Erste Zahl nach einer Beschriftung, für Seiten, die nur Bruttopreise zeigen („Grundpreis 86,4000 EUR/Jahr“).
 * Jahreszahlen werden übersprungen. → Zahl | null
 */
export function numberAfter(text, label, { within = 120, min = -Infinity, max = Infinity, from = 0 } = {}) {
  const re = label instanceof RegExp ? new RegExp(label.source, label.flags.replace('g', '') + 'g') : new RegExp(label, 'gi');
  re.lastIndex = from;
  let m;
  while ((m = re.exec(text))) {
    const seg = text.slice(m.index + m[0].length, m.index + m[0].length + within);
    for (const x of numbersIn(seg)) {
      if (/^(19|20)\d\d$/.test(x.s)) continue;
      if (x.v >= min && x.v <= max) return x.v;
    }
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  return null;
}

/** Spaltenblatt „Euro netto | Euro brutto | Cent netto | Cent brutto“: vier Zahlen a, 1,2a, b, 1,2b → {gpYear, ap} brutto */
export function columnPairs(text, after = /cent\s+brutto|inkl\.\s*20\s*%\s*ust\.?/i) {
  const re = new RegExp(after.source, after.flags.replace('g', '') + 'g');
  let m;
  while ((m = re.exec(text))) {
    const nums = numbersIn(text.slice(m.index + m[0].length, m.index + m[0].length + 120)).map((x) => x.v);
    for (let i = 0; i + 3 < nums.length; i++) {
      const [a, b, c, d] = nums.slice(i, i + 4);
      const pair = (x, y) => x > 0 && Math.abs(y - x * 1.2) <= Math.max(0.011, y * 0.003);
      if (pair(a, b) && pair(c, d)) return { gpYear: b, ap: d < 1 ? Math.round(d * 1e6) / 1e4 : d };
    }
  }
  return null;
}
