// Stadtwerke Feldkirch (Vorarlberg): Produktblatt „neue Preise ab …“ für bestehende Verträge (Bestandskunden).
// Spalten EINFACH, TAG, NACHT, WÄRME; gelistet wird EINFACH ohne den befristeten Stadtwerke-Rabatt (im Hinweis).
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'stw-feldkirch',
  name: 'Stadtwerke Feldkirch',
  web: 'https://www.stadtwerke-feldkirch.at/strom',
  areas: ['stw-feldkirch'],
  sources: [{ url: 'https://www.stadtwerke-feldkirch.at/strom/etz/stromverteilung/systemnutzungstarife-messpreise', links: /SWF_Produktblatt/i, linksOnly: true, max: 2 }],
  parse(pages) {
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const ap = /Verbrauchspreis Energie je kWh \(netto\)\s+([\d,]+)\s*ct/i.exec(t);
      const gp = /Grundpreis Energie pro Jahr \(inkl\. USt\.\)\s+([\d,]+)\s*€/i.exec(t);
      const rabatt = /Rabatt bis (\d{1,2}\.\d{1,2}\.\d{4})[\s\S]{0,80}?ˉ?\s*([\d,]+)\s*ct/i.exec(t);
      const vf = /AB (\d{1,2}\.\d{1,2}\.\d{4})/.exec(t);
      if (!ap || !gp) continue;
      const t1 = { id: 'einfach', name: 'Strom Einfach', kind: 'variable', ap: Math.round(num(ap[1]) * 1.2 * 100) / 100, gp: Math.round((num(gp[1]) / 12) * 10000) / 10000, bindung: 0, validFrom: vf ? parseDate(vf[1]) : undefined, note: rabatt ? `bis ${rabatt[1]} ${rabatt[2]} ct netto Stadtwerke-Rabatt` : undefined, src: p.url };
      if (/BIS ZUM [\d.]+ ABGESCHLOSSEN/i.test(t)) t1.newCustomers = false;
      return [t1];
    }
    return [];
  },
};
