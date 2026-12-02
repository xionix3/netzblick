// smartENERGY (Marke der Energie Steiermark, österreichweit): smartCONTROL – Börse je Stunde + Abwicklungsgebühr.
// smartTIMES und smartNIGHT haben Preiszonen und fehlen deshalb in der Liste.
import { num } from '../lib/text.mjs';

export default {
  id: 'smartenergy',
  name: 'smartENERGY',
  web: 'https://www.smartenergy.at/smartcontrol',
  areas: null,
  sources: ['https://www.smartenergy.at/smartcontrol'],
  parse(pages) {
    const t = pages[0].text;
    const gp = /Grundpauschale pro Monat\s*\|?\s*([\d,]+)\s*Euro/i.exec(t);
    const fee = /Abwicklungsgebühr pro kWh\s*\|?\s*([\d,]+)\s*Cent/i.exec(t) || /Abwicklungsgebühr in Höhe von\s*([\d,]+)\s*ct\/kWh inkl/i.exec(t);
    if (!gp || !fee || !/inkl\.\s*20\s*%\s*USt/i.test(t)) return [];
    return [{ id: 'smartcontrol', name: 'smartCONTROL', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: num(gp[1]), interval: 60, eco: true, src: pages[0].url }];
  },
};
