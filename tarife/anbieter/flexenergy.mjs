// FLEXENERGY (österreichweit): FlexPower Neo, Viertelstunden-Floater. Arbeitspreis = EPEX × 1,08 + fixe Abwicklungsgebühr.
import { num } from '../lib/text.mjs';

export default {
  id: 'flexenergy',
  name: 'FLEXENERGY',
  web: 'https://www.flexenergy.at/preise',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.flexenergy.at/api/download/tarifblatt-flexpower-neo.pdf'],
  parse(pages) {
    const t = pages[0]?.text || '';
    const factor = /Verbrauchsfaktor\s*([\d,]+)/i.exec(t);
    const fee = /Abwicklungsgebühr[^(]{0,80}?\(\s*([\d,]+)\s*ct\/kWh brutto/i.exec(t);
    const gp = /€\s*[\d,]+\s*netto\/Monat\s*\(€\s*([\d,]+)\s*brutto\/Monat/i.exec(t);
    if (!fee || !gp) return [];
    return [{ id: 'flexpower-neo', name: 'FlexPower Neo', kind: 'dynamic', ct: num(fee[1]), pct: factor ? Math.round((num(factor[1]) - 1) * 1000) / 10 : 0, gp: num(gp[1]), interval: 15, bindung: 0, src: pages[0].url }];
  },
};
