// disk.energy: ein Preisblatt; Festpreis im ersten Jahr, danach Floater.
import { num } from '../lib/text.mjs';
import { validFrom, parseDate } from '../lib/sheet.mjs';

export default {
  id: 'disk',
  name: 'disk.energy',
  web: 'https://www.disk.energy',
  areas: null,
  sources: [{ url: 'https://www.disk.energy/produkte', links: /preisblatt[-_]strom/i, max: 2, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const t = p.text.replace(/(\d)\s+(?=[\d,])/g, '$1').replace(/,\s+(?=\d)/g, ',');
      const ap = /\(\s*([\d,]+)\s*Cent\s*\/\s*kWh\s*brutto\)/i.exec(t);
      const gp = /\(\s*([\d,]+)\s*EUR\s*\/\s*Monat\s*brutto\)/i.exec(t);
      if (!ap) continue;
      const stand = /Stand\s*([\d.\s]+\d{4})/.exec(t);
      const vf = validFrom(t) || (stand && parseDate(stand[1].replace(/\s/g, '')));
      out.push({ id: 'disk-strom', name: 'disk strom', kind: 'fixed', ap: num(ap[1]), gp: gp ? num(gp[1]) : 0, note: 'Festpreis 12 Monate, danach Monatspreis (Floater)', ...(vf ? { validFrom: vf } : {}), src: p.url });
    }
    return out;
  },
};
