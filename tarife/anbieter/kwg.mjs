// Kraftwerk Glatzing-Rüstorf (KWG, Oberösterreich): Tarifblatt „Strom Einfach“, Preise inkl. MwSt.
// Neukunden aus dem Regionalgebiet (eigenes Netz); außerhalb nur auf Empfehlung eines Genossenschaftsmitglieds.
import { num } from '../lib/text.mjs';

export default {
  id: 'kwg',
  name: 'KWG Kraftwerk Glatzing-Rüstorf',
  web: 'https://www.kwg.at/',
  areas: ['kraftwerk-glatzing-ruestorf-kwg'],
  sources: [{ url: 'https://www.kwg.at/', links: /Strom-EINFACH-\d{4}|Tarifblatt-Strom-Einfach/i, linksOnly: true, max: 2 }],
  parse(pages) {
    for (const p of pages) {
      if (!p.pdf || !/inkl\. MwSt/i.test(p.text)) continue;
      const ap = /Energiearbeitspreis\s*\n?\s*([\d,]+)\s*Euro\/kWh/i.exec(p.text);
      const gp = /Monatlicher Grundpreis[^\n]*\n?\s*([\d,]+)\s*Euro/i.exec(p.text);
      const name = /Strombezug:\s*(Strom Einfach(?: \d{4})?)/i.exec(p.text);
      if (!ap || !gp) continue;
      return [{ id: 'strom-einfach', name: name ? name[1] : 'Strom Einfach', kind: 'variable', ap: Math.round(num(ap[1]) * 1e6) / 1e4, gp: num(gp[1]), bindung: 0, eco: true, note: 'außerhalb des Regionalgebiets auf Empfehlung eines Genossenschaftsmitglieds', src: p.url }];
    }
    return [];
  },
};
