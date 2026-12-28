// LINZ AG (LINZ STROM Vertrieb, Oberösterreich): Tarifkarten mit Bruttopreisen („56 28 EUR / Jahr“ = 56,28).
import { splitBy } from '../lib/sheet.mjs';

/** „56 28“ (Euro und Cent in getrennten Elementen) → 56.28 */
const split = (s) => { const m = /(\d+)\s+(\d{2})\b/.exec(s); return m ? Number(`${m[1]}.${m[2]}`) : null; };

export default {
  id: 'linzag',
  name: 'LINZ AG',
  web: 'https://www.linzag.at/portal/de/privatkunden/zuhause/strom/stromtarife',
  // regionaler Lieferant; Belieferung außerhalb Oberösterreichs nicht bestätigt
  areas: ['land:ooe', 'linz', 'ooe'],
  heim: true, // seit 24.12.2026 keine Verbindung von GitHub-Rechnern
  sources: ['https://www.linzag.at/portal/de/privatkunden/zuhause/strom/stromtarife'],
  parse(pages) {
    const out = [];
    const t = pages[0].text.split('Stromtarife unserer Bestandskund')[0];
    for (const b of splitBy(t, /\n(Mein (?:Strom|Naturstrom|Smartstrom) [A-Za-zäöü]+)\n/)) {
      const gpM = /Energie-Grundpreis inkl\. USt\s*\n\s*(\d+\s+\d{2})\s*\n\s*EUR \/ Jahr/.exec(b.text);
      if (!gpM) continue;
      const gp = Math.round((split(gpM[1]) / 12) * 10000) / 10000;
      const fee = /Handlingfee\s*([\d,]+)\s*Cent pro kWh inkl\. USt/i.exec(b.text);
      if (fee) { out.push({ id: b.name, name: b.name, kind: 'dynamic', ct: Number(fee[1].replace(',', '.')), pct: 0, gp, interval: 15, src: pages[0].url }); continue; }
      const apM = /Energie-Arbeitspreis inkl\. USt\s*\n\s*(\d+\s+\d{2})\s*\n\s*ct \/ kWh/.exec(b.text);
      if (!apM) continue;
      const garantie = /(\d+) Monate Preisgarantie/.exec(b.text);
      out.push({ id: b.name, name: b.name, kind: 'fixed', ap: split(apM[1]), gp, eco: /Naturstrom/.test(b.name) || undefined, bindung: garantie ? Number(garantie[1]) : undefined, note: garantie ? `${garantie[1]} Monate Preisgarantie` : undefined, src: pages[0].url });
    }
    return out;
  },
};
