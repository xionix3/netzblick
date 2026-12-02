// Stadtwerke Kapfenberg (Steiermark): Preisblätter „Strom-Energie“ (Haushalt, variabel) und „Energy VIP Premium“
// (garantierter Energiepreis bis Jahresende), je netto und brutto.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'stw-kapfenberg',
  name: 'Stadtwerke Kapfenberg',
  web: 'https://www.stadtwerke-kapfenberg.at/strompreis.html',
  areas: ['stw-kapfenberg'],
  sources: [{ url: 'https://www.stadtwerke-kapfenberg.at/strom.html', links: /Energiepreisblatt/i, linksOnly: true, max: 3 }],
  parse(pages) {
    const out = [];
    const seen = new Set();
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const vf = /Gültig ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const gp = /Grundpreispauschale € \/ Monat\s+[\d,]+\s+([\d,]+)/i.exec(t);
      if (!gp) continue;
      const vip = /(Energy VIP[^\n]*?) Tarif[\s\S]{0,40}?Garantierter Energiepreis bis (\d{1,2}\.\d{1,2}\.\d{4}) Cent \/ kWh\s+[\d,]+\s+([\d,]+)/i.exec(t);
      if (vip && !seen.has('vip')) {
        seen.add('vip');
        out.push({ id: 'energy-vip', name: vip[1].trim(), kind: 'fixed', ap: num(vip[3]), gp: num(gp[1]), bindung: 0, validFrom: vf ? parseDate(vf[1]) : undefined, note: `Energiepreis garantiert bis ${vip[2]}`, src: p.url });
        continue;
      }
      const ap = /Haushalt Bereich Haushalt[\s\S]{0,120}?Energiepreis Cent \/ kWh\s+[\d,]+\s+([\d,]+)/i.exec(t);
      if (ap && !seen.has('haushalt')) {
        seen.add('haushalt');
        out.push({ id: 'haushalt', name: 'Haushalt', kind: 'variable', ap: num(ap[1]), gp: num(gp[1]), bindung: 0, validFrom: vf ? parseDate(vf[1]) : undefined, src: p.url });
      }
    }
    return out;
  },
};
