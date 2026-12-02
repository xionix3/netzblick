// eFRIENDS (österreichweit): Tarifblatt „der bessere Tarif“ (PDF) mit Bezugspreis netto und brutto; die
// Preisseite nennt die monatliche Grundgebühr samt Plattform-Nutzungsentgelt für Privatkunden.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'efriends',
  name: 'eFriends',
  web: 'https://www.efriends.at/new/prices/',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.efriends.at/new/prices/', { url: 'https://www.efriends.at/private/', links: /derbessereTarif/i, linksOnly: true, max: 1 }],
  parse(pages) {
    const sheet = pages.find((p) => p.pdf && /Bezugspreis/i.test(p.text));
    if (!sheet) return [];
    const ap = /Bezugspreis:?\s*[\d,]+\s*ct\/kWh netto\s*\(entspricht\s*([\d,]+)\s*ct\/kWh brutto/i.exec(sheet.text);
    if (!ap) return [];
    const site = pages.find((p) => !p.pdf);
    const total = site && /bis 100\.000 kWh\s*\n?\s*€\s*([\d,]+)\s*\(inkl\. USt\.\)/i.exec(site.text);
    const base = /Grundgebühr des Tarifs beträgt[^.]*?monatlich\s*([\d,]+)\s*€/i.exec(sheet.text);
    const gp = total ? num(total[1]) : base ? num(base[1]) : null;
    if (gp == null) return [];
    const d = /_(\d{2})(\d{2})(\d{4})\.pdf/.exec(sheet.url);
    return [{ id: 'der-bessere-tarif', name: 'der bessere Tarif', kind: 'variable', ap: num(ap[1]), gp, bindung: 0, eco: true, validFrom: d ? parseDate(`${d[1]}.${d[2]}.${d[3]}`) : undefined, note: `Grundgebühr inkl. Plattform-Nutzungsentgelt${total && base ? ` (Tarif ${base[1]} €)` : ''}; Strom auch direkt aus der eFriends-Community`, src: sheet.url }];
  },
};
