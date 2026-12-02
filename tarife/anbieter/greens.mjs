// greens :) (Marke der MAXENERGY, österreichweit): Preisblatt mit Brutto- und Nettopreis wie MAXENERGY.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'greens',
  name: 'greens',
  web: 'https://pwc.greens.one/',
  areas: null,
  sources: ['https://www.maxenergy.at/Download/greens_:).pdf'],
  parse(pages) {
    const t = pages[0]?.text || '';
    const ap = /([\d,]+)\s*ct\/kWh\/brutto/i.exec(t);
    const gp = /([\d,]+)\s*€\/Monat\/brutto/i.exec(t);
    if (!ap || !gp) return [];
    const garantie = /Energiepreisgarantie\s+(\d+)\s+Monate/i.exec(t);
    const bindung = /Vertragsbindung\s+(\d+)\s+Monate/i.exec(t);
    const stand = /Preisstand\s+(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
    return [{ id: 'greens', name: 'greens :)', kind: 'fixed', ap: num(ap[1]), gp: num(gp[1]), bindung: bindung ? Number(bindung[1]) : 0, eco: true, validFrom: stand ? parseDate(stand[1]) : undefined, note: garantie ? `${garantie[1]} Monate Preisgarantie` : undefined, src: pages[0].url }];
  },
};
