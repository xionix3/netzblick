// STURM ENERGIE (österreichweit): Produktblätter je Quartal. Einfach.Klassisch (Preis je Jahr nach Index),
// Einfach.Smart (Börse + Abwicklungskosten). Spalten: Haushalt Strom | Haushalt Gas | Gewerbe Strom | Gewerbe Gas.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'sturm',
  name: 'STURM ENERGIE',
  web: 'https://www.sturmenergie.at/gruenstrom',
  areas: null,
  sources: ['https://www.sturmenergie.at/Files/pdf/Produktblatt_EK.pdf', 'https://www.sturmenergie.at/Files/pdf/Produktblatt_ES.pdf'],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const t = p.text;
      const vf = validFrom(t) || undefined;
      const gp = /Grundgebühr[^\n]*?\(([\d,]+)\s*€\/Monat inkl\. USt\.\)/i.exec(t);
      if (!gp) continue;
      if (/Einfach\.Klassisch/.test(t)) {
        // erste Bruttozahl der Zeile „(16,39 Cent/kWh inkl. USt.) (9,95 …)“ = Haushalt Strom
        const ap = /\(([\d,]+)\s*Cent\/kWh inkl\. USt\.\)/i.exec(t);
        if (ap) out.push({ id: 'einfach-klassisch', name: 'Einfach.Klassisch', kind: 'fixed', ap: num(ap[1]), gp: num(gp[1]), eco: true, validFrom: vf, note: 'Preis wird jährlich nach Index angepasst', src: p.url });
      } else if (/Einfach\.Smart/.test(t)) {
        const fee = /Abwicklungskosten in der Höhe von aktuell\s*([\d,]+)\s*€\/MWh/i.exec(t);
        if (fee) out.push({ id: 'einfach-smart', name: 'Einfach.Smart', kind: 'dynamic', ct: Math.round((num(fee[1]) / 10) * 1.2 * 10000) / 10000, pct: 0, gp: num(gp[1]), interval: 15, eco: true, validFrom: vf, src: p.url });
      }
    }
    return out;
  },
};
