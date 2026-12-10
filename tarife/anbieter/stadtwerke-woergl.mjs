// Stadtwerke Wörgl: alle Produktblätter „strom…“ aus dem Downloadcenter, derzeit stromREGIONAL und stromGRUNDVERSORGUNG.
// stromFIX28 (mit günstigerem Sommerpreis) steht seit 9. 12. 2026 nicht mehr dort; ein Nachfolger käme von selbst dazu.
// stromSONNE ist ein Einspeisetarif und hat keine Arbeitspreis-Zeile.
import { findPrices } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'stadtwerke-woergl',
  name: 'Stadtwerke Wörgl',
  web: 'https://www.stww.at',
  areas: ['land:tirol', 'tirol', 'innsbruck'],
  sources: [{ url: 'https://www.stww.at/services/downloadcenter/', links: /Produktblatt_strom/i, max: 6, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const name = (/Produktblatt_(strom[A-Za-z0-9]+)/i.exec(p.url) || [])[1];
      if (!name) continue;
      const line = /Arbeitspreis(?: Standard)?\s+[\d,]+\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(p.text);
      const gp = /Grundpreis\s+[\d,]+\s*€\/Monat\s+([\d,]+)\s*€\/Monat/i.exec(p.text);
      if (!line) continue;
      const t = { id: name.toLowerCase(), name, kind: 'fixed', ap: findPrices(line[0]).slice(-1)[0].value, gp: gp ? findPrices(gp[0]).slice(-1)[0].value : 0, src: p.url };
      if (/Arbeitspreis Sommer/i.test(p.text)) t.note = 'günstigerer Arbeitspreis im Sommer';
      const vf = validFrom(p.text);
      if (vf) t.validFrom = vf;
      out.push(t);
    }
    return out;
  },
};
