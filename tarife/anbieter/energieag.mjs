// Energie AG Oberösterreich: Ökostrom SPOT (Viertelstunde) und Feel Good One (Fixpreis).
// Gratistage kommen als gratisTage mit (die App rechnet sie fürs erste Jahr ein); der Feel-Good-Bonus nur im Hinweis.
import { numberAfter } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

export default {
  id: 'energieag',
  name: 'Energie AG',
  web: 'https://www.energieag.at',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.energieag.at/privat/strom/flexible-tarife/spot', 'https://www.energieag.at/privat/strom/standard-tarife/feelgoodone'],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const gp = numberAfter(p.text, /\nGrundpreis\s*\n/, { within: 30, max: 50 });
      if (gp == null || !/BRUTTO/.test(p.text)) continue;
      if (/\/spot/.test(p.url)) {
        const m = /Viertelstündlicher SPOT-Preis \+\s*\n\s*([\d,]+)\s*\n\s*ct\/kWh\s*\n\s*BRUTTO/i.exec(p.text);
        if (m) out.push({ id: 'oekostrom-spot', name: 'Ökostrom SPOT', kind: 'dynamic', ct: num(m[1]), pct: 0, gp, interval: 15, eco: true, note: 'im 1. Jahr 1 ct Feel-Good-Bonus', src: p.url });
      } else if (/feelgoodone/.test(p.url)) {
        const ap = numberAfter(p.text, /\nArbeitspreis\s*\n/, { within: 30, min: 1, max: 90 });
        const bonus = /einmalig\s+(\d+)\s+Gratistage/i.exec(p.text);
        if (ap != null) out.push({ id: 'feel-good-one', name: 'Feel Good One', kind: 'fixed', ap, gp, bindung: 12, eco: true, ...(bonus ? { gratisTage: Number(bonus[1]) } : {}), note: bonus ? `${bonus[1]} Gratistage für Neukunden` : undefined, src: p.url });
      }
    }
    return out;
  },
};
