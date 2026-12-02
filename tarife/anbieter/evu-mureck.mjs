// EVU der Stadtgemeinde Mureck (laut E-Control österreichweit): Produkt- und Informationsblätter „Privat <Jahr>“ und
// „ÖkoStyria Privat <Jahr>“ und die Preisliste Privat. Je Produkt zählt das Blatt, das heute gilt (spätestes „gültig
// ab“ bis heute); ein schon veröffentlichtes Blatt für das nächste Jahr kommt erst ab seinem Datum dazu.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'evu-mureck',
  name: 'EVU Mureck',
  web: 'https://evu-mureck.at/strombelieferung/',
  areas: null,
  sources: [{ url: 'https://evu-mureck.at/strombelieferung/', links: /Informationsblatt_(OekoStyria_)?Privat_\d{4}|Preisliste-Tarife-privat-ht/i, linksOnly: true, max: 4 }],
  parse(pages, { date } = {}) {
    const today = date || new Date().toISOString().slice(0, 10);
    const best = new Map();
    // heute gültig: spätestes Datum gewinnt; nur künftige: frühestes; ohne Datum: zuletzt
    const invert = (d) => d.replace(/\d/g, (c) => String(9 - Number(c)));
    const rank = (t) => (!t.validFrom ? '0' : t.validFrom <= today ? `2${t.validFrom}` : `1${invert(t.validFrom)}`);
    const add = (t) => { const o = best.get(t.id); if (!o || rank(t) > rank(o)) best.set(t.id, t); };
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const vf = /Preisblatt gültig ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const validFrom = vf ? parseDate(vf[1]) : undefined;
      const info = /Arbeitspreis HT – Basisversorgung\s*\n\s*[\d,]+\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(t);
      const infoGp = /[\d,]+\s*€\/Monat\s+([\d,]+)\s*€\/Monat\s*\n\s*Grundpreis – Basisversorgung/i.exec(t);
      if (info && infoGp) {
        const eco = /ÖkoStyria/i.test(p.url) || /Produkt:\s*ÖkoStyria/i.test(t);
        add({ id: eco ? 'oekostyria-privat' : 'privat', name: eco ? 'ÖkoStyria Privat' : 'Privat', kind: 'variable', ap: num(info[1]), gp: num(infoGp[1]), bindung: 0, ...(eco ? { eco: true } : {}), validFrom, src: p.url });
        continue;
      }
      const list = /Basisversorgung:\s*\n\s*exkl\. UST\s*[\d,]+\s+[\d,]+\s*\n[^\n]*\n\s*inkl\. UST\s*([\d,]+)\s+([\d,]+)/i.exec(t);
      if (list) add({ id: 'privat', name: 'Privat', kind: 'variable', ap: num(list[2]), gp: num(list[1]), bindung: 0, validFrom, src: p.url });
    }
    return [...best.values()];
  },
};
