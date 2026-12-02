// RZ Ökostrom (RZ Pellets, österreichweit): Preisblatt FIXTARIF, 12 Monate Preisgarantie, netto und brutto.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'rz-oekostrom',
  name: 'RZ Ökostrom',
  web: 'https://www.rz-pellets.at/oekostrom/unser-angebot/',
  areas: null,
  ignoreRobots: true,
  sources: [{ url: 'https://www.rz-pellets.at/oekostrom/unser-angebot/', links: /Preisblatt_FIXTARIF/i, linksOnly: true, max: 1 }],
  parse(pages) {
    const p = pages.find((x) => x.pdf);
    if (!p) return [];
    const gp = /Grundpauschale\s*\n?\s*[\d,]+\s+([\d,]+)\s*\n?\s*Euro pro Monat/i.exec(p.text);
    const ap = /Verbrauchspreis\s*\n?\s*[\d,]+\s+([\d,]+)\s*\n?\s*Cent pro kWh/i.exec(p.text);
    if (!gp || !ap) return [];
    const vf = /ab (\d{1,2}\.\d{1,2}\.\d{4})/.exec(p.text);
    return [{ id: 'fixtarif', name: 'RZ Ökostrom FIXTARIF', kind: 'fixed', ap: num(ap[1]), gp: num(gp[1]), bindung: 12, eco: true, validFrom: vf ? parseDate(vf[1]) : undefined, note: '12 Monate Preisgarantie', src: p.url }];
  },
};
