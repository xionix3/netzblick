// wüsterstrom (laut E-Control österreichweit): Preisblätter „One“ (variabel, optional 12 Monate Bindung) und „Spot“
// (Viertelstundenpreis EPEX + Aufschlag), verlinkt auf der Tarifübersicht.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'wuesterstrom',
  name: 'wüsterstrom',
  web: 'https://www.wuesterstrom.at/tarifuebersicht/',
  areas: null,
  ignoreRobots: true,
  sources: [{ url: 'https://www.wuesterstrom.at/ueber_wuesterstrom/downloadcenter/', links: /Preisblatt wüsterstrom (One|Spot)|wuester\w*_(one|Spot_privat)/i, linksOnly: true, max: 3 }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const vf = /gültig ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const spot = /([\d,]+)\s*ct\/kWh brutto/i.exec(t);
      const gp = /([\d,]+)\s*Euro pro Monat brutto/i.exec(t);
      if (/EPEX/i.test(t) && /Spot/i.test(p.url) && spot && gp) {
        out.push({ id: 'spot', name: 'wüsterstrom Spot', kind: 'dynamic', ct: num(spot[1]), pct: 0, gp: num(gp[1]), interval: 15, bindung: 0, eco: true, src: p.url });
        continue;
      }
      const prices = [...t.matchAll(/([\d,]+)\s*cent\/kWh brutto\s+([\d,]+)\s*Euro pro Monat brutto/gi)];
      if (!prices.length) continue;
      const base = { kind: 'variable', eco: true, validFrom: vf ? parseDate(vf[1]) : undefined, src: p.url };
      out.push({ ...base, id: 'one', name: 'wüsterstrom One', ap: num(prices[0][1]), gp: num(prices[0][2]), bindung: 0 });
      if (prices[1] && /12 Monate Vertragsbindung/i.test(t)) out.push({ ...base, id: 'one-12', name: 'wüsterstrom One (12 Monate Bindung)', ap: num(prices[1][1]), gp: num(prices[1][2]), bindung: 12 });
    }
    return out;
  },
};
