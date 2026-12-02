// Stadtwerke Judenburg (laut E-Control österreichweit): Blatt „Unsere Standardprodukte Privat“ mit Basispreis
// (€/Monat) und Energiepreis (ct/kWh), je exkl. und inkl. MwSt.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'stw-judenburg',
  name: 'Stadtwerke Judenburg',
  web: 'https://stadtwerke.co.at/service-fuer-mich/mein-strom/',
  areas: null,
  sources: [{ url: 'https://stadtwerke.co.at/service-fuer-mich/mein-strom/', links: /PrivatFIX/i, linksOnly: true, max: 1 }],
  parse(pages) {
    const p = pages.find((x) => x.pdf);
    if (!p) return [];
    const row = /PRIVAT FIX[^\n]*exkl\. MwSt\.\s*([\d,]+)\s+([\d,]+)\s*\n\s*inkl\. MwSt\.\s*([\d,]+)\s+([\d,]+)/i.exec(p.text);
    if (!row || !/EURO \/ Monat/i.test(p.text)) return [];
    const vf = /Gültig ab\s*(\d{1,2}\.\s*\d{1,2}\.\s*\d{4})/i.exec(p.text);
    return [{ id: 'privat-fix', name: 'Privat Fix', kind: 'fixed', ap: num(row[4]), gp: num(row[3]), bindung: 0, validFrom: vf ? parseDate(vf[1]) : undefined, src: p.url }];
  },
};
