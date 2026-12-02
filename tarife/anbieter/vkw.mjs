// vkw (illwerke vkw, Vorarlberg): Strom Duo (Fixpreis mit Sommertarif, Sonderrabatt eingerechnet wie auf der Seite),
// Strom Flex (Monatspreis), Strom Dynamisch (Börse). Öko+-Varianten weggelassen (+0,84 ct).
import { num } from '../lib/text.mjs';

const fmt = (v) => v.toFixed(2).replace('.', ',');

export default {
  id: 'vkw',
  name: 'vkw',
  web: 'https://www.vkw.at/produkte/strom',
  areas: ['land:vorarlberg', 'vorarlberg'],
  sources: ['https://www.vkw.at/produkte/strom/strom-duo', 'https://www.vkw.at/produkte/strom/strom-flex', 'https://www.vkw.at/produkte/strom/strom-dynamisch'],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      // erste Karte (Standard), nicht Öko+
      const i = p.text.indexOf('Energiepreise (inkl. USt)');
      if (i < 0) continue;
      const card = p.text.slice(i, i + 700);
      const gpY = /([\d,]+)\s*\n\s*€ \/ Jahr/.exec(card);
      if (!gpY) continue;
      const gp = Math.round((num(gpY[1]) / 12) * 10000) / 10000;
      if (/strom-dynamisch/.test(p.url)) {
        const m = /Day Ahead \+\s*([\d,]+)\s*ct/i.exec(card);
        if (m) out.push({ id: 'strom-dynamisch', name: 'Strom Dynamisch', kind: 'dynamic', ct: num(m[1]), pct: 0, gp, interval: 15, src: p.url });
      } else if (/strom-flex/.test(p.url)) {
        const ap = /^Energiepreise \(inkl\. USt\)\s*\n\s*([\d,]+)\s*\n\s*ct \/ kWh/.exec(card);
        if (ap) out.push({ id: 'strom-flex', name: 'Strom Flex', kind: 'variable', ap: num(ap[1]), gp, note: 'Monatspreis nach EEX-Terminmarkt', src: p.url });
      } else {
        const ap = /^Energiepreise \(inkl\. USt\)\s*\n\s*([\d,]+)\s*\n\s*ct \/ kWh\s*\nNormaltarif/.exec(card);
        const summer = /\n\s*([\d,]+)\s*\n\s*ct \/ kWh\s*\nreduzierter Sommertarif/.exec(card);
        const until = /Preisgarantie bis\s+([\d.]+)/.exec(card);
        if (ap) out.push({ id: 'strom-duo', name: 'Strom Duo', kind: 'fixed', ap: num(ap[1]), gp, note: [summer ? `Sommertarif ${fmt(num(summer[1]))} ct` : null, until ? `Preisgarantie bis ${until[1]}` : null].filter(Boolean).join('; ') || undefined, src: p.url });
      }
    }
    return out;
  },
};
