// Naturkraft (österreichweit): ÖkoStrom/NaturStrom Garant (Fixpreis), Aktiv (Monatspreis nach ÖSPI),
// Voll Aktiv (Börse je Viertelstunde). Die Preisblätter kommen aus einem Dokumentensystem, das zu jedem
// Stichtag das damals gültige Blatt liefert (reference_date) – daraus entsteht der Verlauf.
import { splitBy, numberAfter, validFrom } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

const SHEET_IDS = ['5761', '5762', '5693', '5695'];
const sheetUrl = (id, date = '') => `https://joules.naturkraft.at/index.php?r=documentSet/documentSetTariff/getHashedFile&client_type=MA%3D%3D&base_tariff_id=${encodeURIComponent(Buffer.from(id).toString('base64'))}&counter=MQ%3D%3D&document_type=cHJpY2Vfc2hlZXQ%3D&unzipped_files=MQ%3D%3D&reference_date=${date}`;
// Tarifname ohne Versionsnummer: „ÖkoStrom Garant 8.0“ → Kennung „ÖkoStrom Garant“ (Verlauf über Versionen hinweg)
const stem = (name) => name.replace(/\s+[\d.]+$/, '').trim();
const kindOf = (name) => (/Voll Aktiv/i.test(name) ? 'dynamic' : /Aktiv/i.test(name) ? 'variable' : 'fixed');

/** Preisblatt (PDF-Text) → Tarif */
export function parseSheet(text, src) {
  const name = /Informations- und Preisblatt\s*\n\s*((?:Öko|Natur)Strom [^\n]+?)\s*$/m.exec(text);
  if (!name) return null;
  const n = name[1].replace(/\s+Armin Winkler.*$/i, '').trim();
  const kind = kindOf(n);
  const row = /inkl\.\s*20\s*%\s*USt\.?\s+([\d.,]+)\s+([\d.,]+)/i.exec(text);
  if (!row || kind === 'dynamic') return null;
  const gpY = num(row[1]);
  const ap = num(row[2]);
  if (!(gpY >= 0 && gpY < 300 && ap > 1 && ap < 90)) return null;
  return { id: stem(n), name: n, kind, ap, gp: Math.round((gpY / 12) * 10000) / 10000, bindung: kind === 'fixed' ? 12 : 0, eco: true, validFrom: validFrom(text) || undefined, src };
}

export default {
  id: 'naturkraft',
  name: 'Naturkraft',
  web: 'https://www.naturkraft.at',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.naturkraft.at/oekostromtarife/oekostrom-beziehen'],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (p.pdf) { const t = parseSheet(p.text, p.url); if (t) out.push(t); continue; }
      const done = new Set();
      for (const b of splitBy(p.text, /\n((?:Öko|Natur)Strom (?:Garant|Aktiv|Voll Aktiv) [\d.]+)\n/)) {
        if (done.has(b.name)) continue;
        const kind = kindOf(b.name);
        const gpY = numberAfter(b.text, /Grundpreis/i, { within: 30, max: 300 }) ?? numberAfter(b.text, /EUR\/Jahr Grundpreis inkl\. USt\.?/i, { within: 30, max: 300 });
        if (gpY == null) continue;
        const base = { id: stem(b.name), name: b.name, kind, gp: Math.round((gpY / 12) * 10000) / 10000, eco: true, src: p.url };
        if (kind === 'dynamic') {
          const m = /Aufschlag iHv\s*([\d,]+)\s*%[^.]*?Aufschlag iHv\s*([\d,]+)\s*ct\/kWh/i.exec(b.text);
          if (m) out.push({ ...base, ct: num(m[2]), pct: num(m[1]), interval: 15 });
        } else {
          const ap = /\n\s*([\d,]+)\s*\n\s*ct\/kWh/.exec(b.text);
          if (ap) out.push({ ...base, ap: num(ap[1]), bindung: kind === 'fixed' ? 12 : 0, note: kind === 'variable' ? 'Monatspreis nach ÖSPI' : '12 Monate Preisgarantie' });
        }
        done.add(b.name);
      }
    }
    return out;
  },
  /** Verlauf: Preisblätter zum Monatsersten seit `since` → [{…tarif, asOf}] */
  async history(fetch, { since = '2022-01-01', pdfToText }) {
    const out = [];
    const today = new Date().toISOString().slice(0, 10);
    for (const id of SHEET_IDS) {
      let last = null;
      for (let d = new Date(`${since}T00:00:00Z`); d.toISOString().slice(0, 10) <= today; d.setUTCMonth(d.getUTCMonth() + 1)) {
        const date = d.toISOString().slice(0, 10);
        const r = await fetch(sheetUrl(id, date));
        if (!r.ok || !r.pdf) continue;
        const t = parseSheet(await pdfToText(r.body), sheetUrl(id, date));
        if (!t) continue;
        const key = `${t.name}|${t.ap}|${t.gp}`;
        if (key === last) continue; // nur Änderungen
        last = key;
        out.push({ ...t, asOf: date });
      }
    }
    return out;
  },
};
