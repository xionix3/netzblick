// E-Werk Gösting „Franz“ (Graz): Franz Regional gilt im eigenen Netzgebiet, Franz Überregional österreichweit.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'ewg-franz',
  name: 'E-Werk Gösting (Franz)',
  web: 'https://www.ewg.at/service/downloads/',
  areas: null,
  sources: [{ url: 'https://www.ewg.at/service/downloads/', links: /Preisblatt-Franz-(Regional|Ueberregional)-\d/i, linksOnly: true, max: 2 }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const head = /Franz (Regional|Überregional|Ueberregional) ([\d.]+) Basispreis Energie/i.exec(t);
      const row = /inkl\. UST \(brutto\)\s*([\d,]+)\s*€\/Monat\s*([\d,]+)\s*Cent\/kWh/i.exec(t);
      if (!head || !row) continue;
      const regional = /^regional$/i.test(head[1]);
      const vf = /gültig ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const garantie = /Preisgarantie bis (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      out.push({ id: regional ? 'franz-regional' : 'franz-ueberregional', name: `Franz ${regional ? 'Regional' : 'Überregional'} ${head[2]}`, kind: 'fixed', ap: num(row[2]), gp: num(row[1]), bindung: 0, ...(regional ? { areas: ['ew-goesting'] } : {}), validFrom: vf ? parseDate(vf[1]) : undefined, note: garantie ? `Preisgarantie bis ${garantie[1]}, ohne Bindung` : undefined, src: p.url });
    }
    return out;
  },
};
