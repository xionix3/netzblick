// E-Werk Perg (Oberösterreich): Heimatstrom (variabel) und Heimatstrom Fix <Jahr> (12 Monate Preisgarantie).
// Produkt- und Informationsblätter mit Netto- und Bruttopreis; Liefergebiet ist das eigene Netz.
import { num } from '../lib/text.mjs';
import { parseDate, validFrom } from '../lib/sheet.mjs';

export default {
  id: 'ewerk-perg',
  name: 'E-Werk Perg',
  web: 'https://www.ewerk-perg.at/aktuelle-tarifangebote/',
  areas: ['ew-perg'],
  sources: [{ url: 'https://www.ewerk-perg.at/aktuelle-tarifangebote/', links: /Tarifblatt_Heimatstrom/i, linksOnly: true, max: 3 }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const prod = /Produkt:\s*([^\n]+?)\s*(?:Kunden-Hotline|Produktkategorie|\n)/i.exec(t);
      const name = prod ? prod[1].trim() : null;
      if (!name) continue;
      const gpm = /Grundpreis\s+[\d,]+\s*€\/Monat[^\n]*?\)\s+([\d,]+)\s*€\/Monat/i.exec(t);
      const gp = gpm ? { gross: num(gpm[1]) } : null;
      const ab = /Vertragsabschlüsse\s+ab\s+(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const vf = (ab ? parseDate(ab[1]) : validFrom(t)) || undefined;
      const apm = /Arbeitspreis\s+([\d,]+)\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(t);
      const ap = apm ? { gross: num(apm[2]) } : null;
      if (!ap || !gp) continue;
      const fix = /fix/i.test(name);
      const garantie = /Preisgarantie \((\d+) Monate/i.exec(t);
      out.push({ id: fix ? 'heimatstrom-fix' : 'heimatstrom', name, kind: fix ? 'fixed' : 'variable', ap: ap.gross, gp: gp.gross, bindung: 0, validFrom: vf, note: fix && garantie ? `${garantie[1]} Monate Preisgarantie` : undefined, src: p.url });
    }
    return out;
  },
};
