// Stadtwerke Amstetten (Niederösterreich): „Wohnen FIX“ und „Wohnen FLEX (Spot)“, Preisblätter netto/brutto.
// Der Stadtwerke-Bonus (gratis Stromtage bei SEPA und E-Mail-Rechnung) steht im Hinweis.
import { num } from '../lib/text.mjs';

export default {
  id: 'stw-amstetten',
  name: 'Stadtwerke Amstetten',
  web: 'https://stadtwerke.amstetten.at/versorgungssicherheit/unsere-tarife',
  areas: ['stw-amstetten'],
  sources: [{ url: 'https://stadtwerke.amstetten.at/versorgungssicherheit/unsere-tarife', links: /wohnen-(fix|flex)-tarif\.pdf/i, linksOnly: true, max: 2 }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const gp = /Grundgebühr\s+[\d,]+\s*Euro\/Monat\s+([\d,]+)\s*Euro\/Monat/i.exec(t);
      const garantie = /Preisgarantie:\s*\n?\s*Bis\s+(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      if (!gp) continue;
      if (/Wohnen FLEX/i.test(t)) {
        const fee = /Servicegebühr\s+[\d,]+\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(t);
        if (fee) out.push({ id: 'wohnen-flex', name: 'Wohnen FLEX', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: num(gp[1]), interval: 15, bindung: 0, note: '0,60 € im Monat weniger je für SEPA und E-Mail-Rechnung', src: p.url });
        continue;
      }
      const ap = /Arbeitspreis\s+[\d,]+\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(t);
      if (ap && /Wohnen FIX/i.test(t)) out.push({ id: 'wohnen-fix', name: 'Wohnen FIX', kind: 'fixed', ap: num(ap[1]), gp: num(gp[1]), bindung: 0, note: [garantie ? `Preisgarantie bis ${garantie[1]}` : null, 'gratis Stromtage mit Stadtwerke-Bonus (SEPA, E-Mail-Rechnung, 12 Monate Bindung)'].filter(Boolean).join('; '), src: p.url });
    }
    return out;
  },
};
