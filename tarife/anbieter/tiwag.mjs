// TIWAG (Tirol): dual fix privat (Fixpreis mit ermäßigtem Sommer-Mittagspreis), comfort privat, flex privat (Börse).
// „Unsere Produkte … werden ausschließlich für Zählpunkte in Tirol angeboten.“
import { splitBy, numberAfter } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

const fmt = (v) => v.toFixed(2).replace('.', ',');

export default {
  id: 'tiwag',
  name: 'TIWAG',
  web: 'https://www.tiwag.at/privat/strom/stromprodukte/',
  areas: ['land:tirol', 'tirol', 'innsbruck'],
  sources: ['https://www.tiwag.at/privat/strom/stromprodukte/'],
  parse(pages) {
    const out = [];
    const t = pages[0].text;
    const start = t.indexOf('Unsere Stromprodukte für Ihr Zuhause');
    for (const b of splitBy(start >= 0 ? t.slice(start) : t, /\n((?:dual fix|comfort|flex) privat)\n/)) {
      const gpY = numberAfter(b.text, /\nGrundpreis\s*\n/, { within: 20, max: 300 });
      if (gpY == null) continue;
      const gp = Math.round((gpY / 12) * 10000) / 10000;
      const name = `TIWAG-${b.name}`;
      if (/^flex/.test(b.name)) {
        const m = /EPEX Spot AT\s*\*?\s*\+\s*([\d,]+)\s*\n\s*Cent/i.exec(b.text);
        if (m) out.push({ id: b.name, name, kind: 'dynamic', ct: num(m[1]), pct: 0, gp, interval: 15, eco: true, src: pages[0].url });
        continue;
      }
      const ap = numberAfter(b.text, /\nArbeitspreis\s*\n/, { within: 20, min: 1, max: 90 });
      if (ap == null) continue;
      const red = numberAfter(b.text, /\nErmäßigter Arbeitspreis[^\n]*\n/, { within: 20, min: 0.1, max: 90 });
      out.push({ id: b.name, name, kind: 'fixed', ap, gp, eco: true, note: red != null ? `April bis September 10 bis 16 Uhr ${fmt(red)} ct` : undefined, src: pages[0].url });
    }
    return out;
  },
};
