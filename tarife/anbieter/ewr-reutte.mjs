// Elektrizitätswerke Reutte (Tirol): strom.PLUS (Staffel bis 10.000 kWh) und strom.DYNAMIX (EPEX viertelstündlich
// + Aufschlag). Die Blätter zeigen Netz und Energie; gelesen wird nur der Energieteil (Energiepreis, Grundpreis Vertrieb).
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'ewr-reutte',
  name: 'EWR Elektrizitätswerke Reutte',
  web: 'https://www.ewr-energie.com/',
  areas: ['ew-reutte'],
  ignoreRobots: true,
  sources: [
    { url: 'https://www.ewr-energie.com/strom/stromplus/', links: /Preisblatt_strom\.PLUS/i, linksOnly: true, max: 1 },
    { url: 'https://www.ewr-energie.com/strom/stromdynamix/', links: /Preisblatt_strom\.DYNAMIX/i, linksOnly: true, max: 1 },
  ],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const gp = /Grundpreis Vertrieb(?: 0-10\.000 kWh\/Jahr)?\s+[\d,]+\s*€\/Monat\s+([\d,]+)\s*€\/Monat/i.exec(t);
      if (!gp) continue;
      const vf = validFrom(t) || undefined;
      if (/DYNAMIX/i.test(p.url)) {
        const fee = /Energiepreis Aufschlag\s+[\d,]+\s*ct\/kWh\s+([\d,]+)\s*ct\/kWh/i.exec(t);
        if (fee) out.push({ id: 'strom-dynamix', name: 'strom.DYNAMIX', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: num(gp[1]), interval: 15, bindung: 0, validFrom: vf, src: p.url });
        continue;
      }
      const ap = /Energiepreis 0-10\.000 kWh\/Jahr\s+[\d,]+\s*ct\/kWh\s+([\d,]+)\s*ct\/kWh/i.exec(t);
      if (ap) out.push({ id: 'strom-plus', name: 'strom.PLUS', kind: 'variable', ap: num(ap[1]), gp: num(gp[1]), bindung: 0, validFrom: vf, note: 'gilt bis 10.000 kWh im Jahr', src: p.url });
    }
    return out;
  },
};
