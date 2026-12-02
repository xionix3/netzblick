// VOLTINO (eww Wels): Preisblätter Fix und Flexi auf der Download-Seite.
import { findPrices } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'voltino',
  name: 'VOLTINO',
  web: 'https://www.voltino-gastino.at',
  areas: null,
  sources: [{ url: 'https://www.voltino-gastino.at/downloads', links: /produkte\/strom\/privat\/.*Preisblatt|Preisblatt_VOLTINO|VOLTINO_Flexi/i, max: 6, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      // „Arbeitspreis 16,90 Cent/kWh 20,28 Cent/kWh“ (netto, brutto); mehrere Tarife je Blatt (Fix und Fix Wärme)
      const blocks = p.text.split(/\n(?=VOLTINO\s+(?:Fix|Flexi)[^\n]{0,30}\n)/i);
      for (const b of blocks) {
        const name = (/^(VOLTINO\s+(?:Fix|Flexi)[^\n]{0,30})/i.exec(b) || [])[1];
        const ap = /Arbeitspreis[^\n]*?([\d,]+)\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(b);
        const gp = /Grundpreis[^\n]*?([\d,]+)\s*(?:€|Euro|EUR)\s*\/?\s*Monat\s+([\d,]+)\s*(?:€|Euro|EUR)/i.exec(b);
        if (!name || !ap) continue;
        const v = (s) => parseFloat(s.replace(',', '.'));
        if (Math.abs(v(ap[2]) - v(ap[1]) * 1.2) > 0.02) continue;
        const t = { name: name.trim().replace(/\s+/g, ' '), kind: /flexi/i.test(name) ? 'variable' : 'fixed', ap: v(ap[2]), gp: gp ? v(gp[2]) : 0, src: p.url };
        if (/wärme/i.test(name)) t.note = 'für Heizung und Wärmepumpe';
        const vf = validFrom(p.text);
        if (vf) t.validFrom = vf;
        out.push(t);
      }
      void findPrices;
    }
    return out;
  },
};
