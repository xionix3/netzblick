// IKB (Innsbrucker Kommunalbetriebe): Tarifkarten mit Bruttopreisen; Boiler-/Heizungsvarianten weggelassen.
import { num } from '../lib/text.mjs';

const fmt = (v) => v.toFixed(2).replace('.', ',');

export default {
  id: 'ikb',
  name: 'IKB',
  web: 'https://www.ikb.at/energie/stromtarife-privat',
  areas: ['innsbruck'],
  sources: ['https://www.ikb.at/energie/stromtarife-privat'],
  parse(pages) {
    const out = [];
    const t = pages[0].text;
    const re = /Grundpreis \(Euro\/Jahr[^)]*\):\s*([\d,]+)\s*\nArbeitspreis \(Cent\/kWh\):\s*([^\n]+)\n(?:Ermäßigter Arbeitspreis \(Cent\/kWh\):\s*([\d,]+))?/g;
    let prevEnd = 0;
    for (const m of t.matchAll(re)) {
      // Name: letzte Zeile „IKB-…“ vor der Karte; die erste Karte (Sommerpreis) hat keinen eigenen Namen im Text
      const before = t.slice(prevEnd, m.index);
      prevEnd = m.index + m[0].length;
      const names = [...before.matchAll(/^(IKB-[^\n]+)$/gm)].map((x) => x[1].trim());
      const name = names.length ? names[names.length - 1] : m[3] ? 'IKB-dual fix' : null;
      if (!name || /Boiler|Heizung/i.test(name) || /^0+,0+$/.test(m[1])) continue;
      const gp = Math.round((num(m[1]) / 12) * 10000) / 10000;
      const spot = /EPEX Spot AT\*?\s*\+\s*([\d,]+)/i.exec(m[2]);
      if (spot) { out.push({ id: name, name, kind: 'dynamic', ct: num(spot[1]), pct: 0, gp, interval: 15, src: pages[0].url }); continue; }
      const ap = num(m[2]);
      if (!(ap > 1)) continue;
      out.push({ id: name, name, kind: 'fixed', ap, gp, note: m[3] ? `April bis September 10 bis 16 Uhr ${fmt(num(m[3]))} ct` : undefined, src: pages[0].url });
    }
    return out;
  },
};
