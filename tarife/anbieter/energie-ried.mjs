// Energie Ried (österreichweit): Power+ (Fixpreis mit Gratistagen) und INN4TLER POWER SPOT (Stundenpreis + Aufschlag).
// Die Produktseiten verlinken die Preisblätter; gelistet wird der Grundpreis ohne Rabatt für E-Mail-Rechnung und SEPA.
import { num } from '../lib/text.mjs';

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
      // Power+: der gedruckte Arbeitspreis enthält schon bis zu 150 Gratistage; regulär ist der Ausgangsarbeitspreis
      const name = /(Power\s*\+\s*\d{2})/i.exec(t);
      const regular = /Ausgangsarbeitspreis\s*([\d,]+)\s*€\/kWh netto/i.exec(t);
      const shown = /([\d,]+)\s*Cent\/kWh\*?\s*brutto/i.exec(t) || /brutto\s+([\d,]+)\s*\n/i.exec(t);
      const gpb = /brutto\s+([\d,]+)\s*€\/Monat/i.exec(t);
      if (!name || !regular || !gpb || seen.has('power')) continue;
      seen.add('power');
      const until = /bis (\d{1,2}\.\d{1,2}\.\d{4})/.exec(t);
      out.push({ id: 'power-plus', name: name[1].replace(/\s+/g, ''), kind: 'fixed', ap: Math.round(num(regular[1]) * 1.2 * 1e4) / 100, ...(shown ? { ap1: num(shown[1]) } : {}), gp: num(gpb[1]), bindung: 0, eco: true, note: [until ? `Preisgarantie und Bindung bis ${until[1]}` : null, shown ? `mit bis zu 150 Gratistagen (E-Mail-Rechnung, SEPA, Bindung) ${shown[1]} ct` : null].filter(Boolean).join('; '), src: p.url });
    }
    return out;
  },
};
