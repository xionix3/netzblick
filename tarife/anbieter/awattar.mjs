// aWATTar: HOURLY = Börsenpreis je Stunde + Aufschlag; Grundgebühr einmal je Lieferadresse.
import { findPrices } from '../lib/text.mjs';

export default {
  id: 'awattar',
  name: 'aWATTar',
  web: 'https://www.awattar.at',
  areas: null,
  sources: ['https://www.awattar.at/tariffs/hourly'],
  parse(pages) {
    const t = pages[0].text;
    const auf = /\+\s*([\d,]+)\s*Cent\/kWh/i.exec(t);
    const gp = findPrices(t.slice(t.search(/Grundgebühr/i))).filter((x) => x.unit === '€/Monat');
    if (!auf || gp.length < 2) return [];
    const net = parseFloat(auf[1].replace(',', '.'));
    return [{ id: 'hourly', name: 'HOURLY', kind: 'dynamic', ct: Math.round(net * 1.2 * 10000) / 10000, pct: 0, gp: gp[1].value, gpOnce: true, interval: 60, eco: true, src: pages[0].url }];
  },
};
