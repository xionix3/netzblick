// oekostrom AG: Tarifübersicht als Tabelle (Name, Arbeitspreis brutto/netto, Grundpreis brutto/netto).
import { findPrices } from '../lib/text.mjs';

export default {
  id: 'oekostrom',
  name: 'oekostrom AG',
  web: 'https://oekostrom.at',
  areas: null,
  sources: ['https://oekostrom.at/strom/'],
  parse(pages) {
    const out = [];
    const lines = pages[0].text.split('\n').map((l) => l.replace(/\|/g, '').trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const m = /^(oeko [A-Za-z0-9.+ ]{2,24})$/.exec(lines[i]);
      if (!m || !/^Strom$/.test(lines[i + 1] || '')) continue;
      const block = lines.slice(i + 2, i + 8).join('\n');
      const pr = findPrices(block);
      const ap = pr.find((x) => x.unit === 'ct/kWh' && x.gross);
      const gp = pr.find((x) => x.unit === '€/Monat' && x.gross);
      const name = m[1].trim();
      const variable = /variabler Preis|^ab /i.test(block);
      if (/spot/i.test(name)) {
        // Spot+: Börsenpreis je Stunde + 1,50 ct netto; angezeigt wird nur ein Beispielpreis
        out.push({ name, kind: 'dynamic', ct: 1.8, pct: 0, gp: gp ? gp.value : 0, interval: 60, eco: true, src: pages[0].url, note: 'Aufschlag laut Preisblatt 1,50 ct netto' });
        continue;
      }
      if (!ap || variable) continue; // „ab … Cent“ (zeitabhängig) lässt sich nicht als ein Preis abbilden
      out.push({ name, kind: 'fixed', ap: ap.value, gp: gp ? gp.value : 0, eco: true, src: pages[0].url });
    }
    return out;
  },
};
