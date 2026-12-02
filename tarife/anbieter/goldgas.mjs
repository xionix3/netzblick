// goldgas (österreichweit): Preise nur im Tarifrechner. Der Rechner ist eine einfache Abfrage mit Postleitzahl
// und Verbrauch; das Ergebnis enthält Arbeits- und Grundpreis netto und brutto. Abgefragt wird mit einer
// Beispiel-Postleitzahl (Eisenstadt, 3.500 kWh) – die Energiepreise hängen nicht vom Ort ab.
import { num } from '../lib/text.mjs';

const CALC = 'https://goldgas.at/strom/?formBlockID=26475&heating_type=pump&slider_counter=2&consumption=3500&zip=7000&city=Eisenstadt&submit_tariff_form_strom_ggat=&tariff_type=1';

export default {
  id: 'goldgas',
  name: 'goldgas',
  web: 'https://goldgas.at/strom/',
  areas: null,
  sources: [CALC],
  parse(pages) {
    const out = [];
    const t = pages[0].text;
    const seen = new Set();
    for (const m of t.matchAll(/\n(Strom [^\n]{2,30})\n\s*[\d,]+ ct\/kWh\s*\nArbeitspreis\*/g)) {
      const name = m[1].trim();
      if (seen.has(name)) continue;
      const block = t.slice(m.index, m.index + 3000);
      const ap = /\nArbeitspreis\s*\n\s*([\d,]+) ct\/kWh\s*\n\s*([\d,]+) ct\/kWh/.exec(block);
      const gp = /\nGrundpreis\s*\n\s*([\d,]+) €\/Monat\s*\n\s*([\d,]+) €\/Monat/.exec(block);
      if (!ap || !gp) continue;
      const garantie = /Preisgarantie\s*\n\s*(\d+) Monate/.exec(block);
      seen.add(name);
      out.push({ id: name.replace(/\s+\d+$/, ''), name, kind: /fix/i.test(name) ? 'fixed' : 'variable', ap: num(ap[2]), gp: num(gp[2]), bindung: 12, eco: true, note: garantie ? `${garantie[1]} Monate Preisgarantie` : undefined, src: 'https://goldgas.at/strom/' });
    }
    return out;
  },
};
