// Stadtwerke Bruck an der Mur (laut E-Control österreichweit): Energiepreise Privat & Gewerbe, ein Blatt je Jahr.
// Spalten: Basispreis €/Jahr netto/brutto, Energiepreis netto/brutto, Energiepreis abzüglich befristetem Tarifbonus.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'stw-bruck',
  name: 'Stadtwerke Bruck an der Mur',
  web: 'https://www.stadtwerke-bruck.at/downloads/',
  areas: null,
  sources: [{ url: 'https://www.stadtwerke-bruck.at/downloads/', links: /Energiepreise-Privat/i, linksOnly: true, max: 1 }],
  parse(pages) {
    const p = pages.find((x) => x.pdf);
    if (!p) return [];
    const row = /\nPRIVAT\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/.exec(p.text);
    if (!row) return [];
    const bonus = /Gültig bis (\d{1,2}\.\d{1,2}\.\d{4}) für Neu- und Bestandskunden/i.exec(p.text);
    return [{ id: 'privat', name: 'Ökostrom Privat', kind: 'variable', ap: num(row[4]), gp: Math.round((num(row[2]) / 12) * 10000) / 10000, bindung: 0, eco: true, validFrom: validFrom(p.text) || undefined, note: bonus ? `bis ${bonus[1]} mit Tarifbonus ${row[6]} ct` : undefined, src: p.url }];
  },
};
