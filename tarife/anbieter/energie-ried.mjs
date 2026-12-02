// Energie Ried (österreichweit): Power+ (Fixpreis mit Gratistagen) und INN4TLER POWER SPOT (Stundenpreis + Aufschlag).
// Die Produktseiten verlinken die Preisblätter; gelistet wird der Grundpreis ohne Rabatt für E-Mail-Rechnung und SEPA.
import { num } from '../lib/text.mjs';
import { pricePair, validFrom } from '../lib/sheet.mjs';

const BASE = 'https://www.energie-ried.at/index.php/start/strom-privat/';

export default {
  id: 'energie-ried',
  name: 'Energie Ried',
  web: `${BASE}strompreise-privat`,
  areas: null,
  sources: [
    { url: `${BASE}power-26`, render: true, links: /\.pdf/i, linksOnly: true, max: 2 },
    { url: `${BASE}power-spot`, render: true, links: /tarifblatt_inn4tler_power_spot/i, linksOnly: true, max: 1 },
  ],
  parse(pages) {
    const out = [];
    const seen = new Set();
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const gpm = /Grundpreis\s*\n\s*([\d,]+)\s*\n\s*([\d,]+)/i.exec(t);
      if (/POWER SPOT/i.test(t)) {
        const fee = /Aufschlag\s*\n?\s*\+\s*[\d,]+\s*\+\s*([\d,]+)/i.exec(t);
        if (fee && gpm && !seen.has('spot')) { seen.add('spot'); out.push({ id: 'inn4tler-power-spot', name: 'INN4TLER POWER SPOT', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: num(gpm[2]), interval: 60, bindung: 0, eco: true, note: '1,20 € im Monat weniger je für E-Mail-Rechnung und SEPA', src: p.url }); }
        continue;
      }
      const name = /(Power\s*\+\s*\d{2})/i.exec(t);
      const ap = pricePair(t, /(?:Arbeitspreis|Energiepreis|Verbrauchspreis)/i, { min: 3, max: 90 });
      const gp = gpm && Math.abs(num(gpm[2]) - num(gpm[1]) * 1.2) < 0.011 ? num(gpm[2]) : pricePair(t, /Grundpreis/i, { min: 0, max: 50 })?.gross;
      if (!name || !ap || gp == null || seen.has('power')) continue;
      seen.add('power');
      const gratis = /(\d+)\s*Gratistage/i.exec(t);
      out.push({ id: 'power-plus', name: name[1].replace(/\s+/g, ''), kind: 'fixed', ap: ap.gross < 1 ? ap.gross * 100 : ap.gross, gp, bindung: 0, eco: true, validFrom: validFrom(t) || undefined, note: gratis ? `bis zu ${gratis[1]} Gratistage für Neukunden` : undefined, src: p.url });
    }
    return out;
  },
};
