// VERBUND (österreichweit): V-Strom ÖSTERREICH, Fixpreis 12 Monate. Neukunden bekommen im ersten Jahr
// einen Rabatt auf den Arbeitspreis; der kommt als ap1 (Preis im 1. Jahr) mit, die App rechnet ihn fürs erste Jahr ein.
import { num } from '../lib/text.mjs';
import { numberAfter } from '../lib/sheet.mjs';

export default {
  id: 'verbund',
  name: 'VERBUND',
  web: 'https://www.verbund.com/de/privat/strom/verbund-strom',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.verbund.com/de/privat/strom/verbund-strom'],
  parse(pages) {
    const t = pages[0].text;
    // Die Zeile hieß bis 12/2026 „Arbeitspreis“, seither „Strompreis“
    const ap = /\n(?:Arbeitspreis|Strompreis)\s*\n?\s*\|\s*([\d,]+)\s*\|\s*([\d,]+)\s*\|/i.exec(t);
    const disc = /rabattierter Arbeitspreis im 1\. Jahr\s*\n(?:\s*0\s*\n)?\s*\|\s*([\d,]+)\s*\|/i.exec(t);
    const gp = numberAfter(t, /\nGrundpreis\s*\n/, { within: 30, max: 50 });
    if (!ap || gp == null || !/€\/Monat/.test(t)) return [];
    // Spalten „inkl. USt. | exkl. USt.“: brutto ist die größere Zahl
    const gross = Math.max(num(ap[1]), num(ap[2]));
    return [{ id: 'v-strom-oesterreich', name: 'V-Strom ÖSTERREICH', kind: 'fixed', ap: gross, gp, bindung: 12, eco: true, ...(disc ? { ap1: num(disc[1]) } : {}), note: '12 Monate Preisgarantie', src: pages[0].url }];
  },
};
