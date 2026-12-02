// E1 Erste Energie (österreichweit): Tarif „E1 Spotter Flexible H“ (Stundenpreis EPEX + Servicegebühr). Die Tarifseite
// verlinkt die Preisblätter über /api/pdfs/<id>.pdf; gelesen wird das Blatt für Haushalte (Lastprofil H).
import { num } from '../lib/text.mjs';

export default {
  id: 'erste-energie',
  name: 'E1 Erste Energie',
  web: 'https://www.erste-energie.at/tarife/strom',
  areas: null,
  ignoreRobots: true,
  sources: [{ url: 'https://www.erste-energie.at/tarife/strom', render: true, links: /\/api\/pdfs\/[\w-]+\.pdf/i, linksOnly: true, max: 4 }],
  parse(pages) {
    for (const p of pages) {
      if (!p.pdf || !/Spotter Flexible H\b/i.test(p.text)) continue;
      const fee = /Servicegebühr ct\/kWh\s+[\d,]+\s+([\d,]+)/i.exec(p.text);
      const gp = /Monatliche Grundgebühr in €\s+[\d,]+\s+([\d,]+)/i.exec(p.text);
      if (!fee || !gp) continue;
      return [{ id: 'e1-spotter-flexible', name: 'E1 Spotter Flexible', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: num(gp[1]), interval: 60, bindung: 0, eco: true, note: '14 Tage Kündigungsfrist', src: p.url }];
    }
    return [];
  },
};
