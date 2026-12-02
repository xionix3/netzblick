// spotty.app (österreichweit, dynamisch): Tarifblätter „Smart Active“ und „Smart Active Pro“ für Haushalte.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'spotty',
  name: 'spotty.app',
  web: 'https://spotty.app/at/haushalte',
  areas: null,
  sources: [{ url: 'https://spotty.app/at/agb-tarifblatter', links: /Tarifblatt_Smart(?:%20|\s)Active(?:%20|\s|_)(?:Pro_|\d)/i, max: 2, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const name = /\n?\s*(Smart Active(?: Pro)?)\s*\n/.exec(t);
      const auf = /Aufschlag pro kWh\s*([\d,]+)\s*ct brutto/i.exec(t);
      const gp = /€\s*([\d,]+)\s*brutto/i.exec(t);
      if (!name || !auf || !gp) continue;
      const balancing = /Ausgleichsenergiebeitrag wird monatlich/i.test(t);
      out.push({ id: name[1], name: name[1], kind: 'dynamic', ct: num(auf[1]), pct: 0, gp: num(gp[1]), interval: 15, validFrom: validFrom(t) || undefined, note: balancing ? 'zusätzlich monatlicher Ausgleichsenergiebeitrag' : undefined, src: p.url });
    }
    return out;
  },
};
