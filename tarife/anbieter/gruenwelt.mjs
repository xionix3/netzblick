// Grünwelt Energie: je Tarif ein Preisblatt; Neukundenrabatt in Prozent auf das erste Jahr.
import { findPrices } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

const SHEETS = [
  ['grünstrom 12', 'https://www.gruenwelt.at/docs/Preisblaetter/Preisblatt_gruenstrom12.pdf'],
  ['grünstrom 24', 'https://www.gruenwelt.at/docs/Preisblaetter/Preisblatt_gruenstrom24.pdf'],
  ['grünstrom classic', 'https://www.gruenwelt.at/docs/Preisblaetter/Preisblatt_gruenstromclassic.pdf'],
];

export default {
  id: 'gruenwelt',
  name: 'Grünwelt Energie',
  web: 'https://www.gruenwelt.at',
  areas: null,
  sources: SHEETS.map(([, url]) => ({ url, optional: true })),
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const s = SHEETS.find(([, u]) => u === p.url);
      if (!s) continue;
      const prices = findPrices(p.text);
      const ap = prices.find((x) => x.unit === 'ct/kWh' && x.gross === true);
      const gpM = prices.find((x) => x.unit === '€/Monat' && x.gross === true);
      const gpY = prices.find((x) => x.unit === '€/Jahr' && x.gross === true);
      if (!ap) continue;
      const rabatt = /(\d{1,2}),00\s*%/.exec(p.text.slice(p.text.search(/Neukundenrabatt/i)) || '');
      const t = { name: s[0], kind: 'fixed', ap: ap.value, gp: gpM ? gpM.value : gpY ? gpY.value / 12 : 0, eco: true, src: p.url };
      if (rabatt && +rabatt[1] > 0) t.note = `Neukundenrabatt bis ${rabatt[1]} % im ersten Jahr (je nach Jahresverbrauch)`;
      const stand = /Stand:\s*([\d.]+)/.exec(p.text);
      if (stand && parseDate(stand[1])) t.validFrom = parseDate(stand[1]);
      out.push(t);
    }
    return out;
  },
};
