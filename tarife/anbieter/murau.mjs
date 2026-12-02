// Murauer Stadtwerke (Steiermark): Murauer Naturstrom, Preis auf der Produktseite (exkl. MwSt.).
import { num } from '../lib/text.mjs';

export default {
  id: 'murau',
  name: 'Murauer Stadtwerke',
  web: 'https://www.murauer-stadtwerke.at/leistungsbereiche/murauer-naturstrom',
  areas: ['murauer-stadtwerke'],
  sources: ['https://www.murauer-stadtwerke.at/leistungsbereiche/murauer-naturstrom'],
  parse(pages) {
    const t = pages[0]?.text || '';
    const ap = /Ihr Preis\s*\n\s*([\d,]+)\s*ct\/kWh/i.exec(t);
    const gp = /Grundgebühr\s*([\d,]+)\s*€\s*pro Anlage monatlich/i.exec(t);
    if (!ap || !gp || !/exkl\. MwSt/i.test(t)) return [];
    const r = (x) => Math.round(x * 1.2 * 10000) / 10000;
    return [{ id: 'naturstrom', name: 'Murauer Naturstrom', kind: 'variable', ap: r(num(ap[1])), gp: r(num(gp[1])), bindung: 0, eco: true, note: 'jederzeit kündbar', src: pages[0].url }];
  },
};
