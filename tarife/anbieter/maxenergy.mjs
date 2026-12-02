// MAXENERGY (österreichweit, auch „Heldenstrom“ / MAX Heroes): Preisblätter als PDF mit Brutto- und Nettopreis.
import { num } from '../lib/text.mjs';

export default {
  id: 'maxenergy',
  name: 'MAXENERGY',
  web: 'https://www.maxenergy.at/tarifuebersicht.html?tariff_type=electricity',
  areas: null,
  sources: ['https://www.maxenergy.at/Download/MAX_Heroes_Strom.pdf'],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const t = p.text;
      const ap = /([\d,]+)\s*ct\/kWh\/brutto/i.exec(t);
      const gp = /([\d,]+)\s*€\/Monat\/brutto/i.exec(t);
      if (!ap || !gp) continue;
      const garantie = /Energiepreisgarantie\s+(\d+)\s+Monate/i.exec(t);
      if (/Heroes/i.test(p.url)) out.push({ id: 'max-heroes', name: 'MAX Heroes', kind: 'fixed', ap: num(ap[1]), gp: num(gp[1]), bindung: 0, eco: true, note: `${garantie ? `${garantie[1]} Monate Preisgarantie, ` : ''}1 € im Monat an eine Hilfsorganisation`, src: p.url });
    }
    return out;
  },
};
