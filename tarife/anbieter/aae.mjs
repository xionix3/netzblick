// AAE Naturstrom (Kärnten, österreichweit): Tarifkarten der Privatseite. Zeitzonen-Tarife (community, balance,
// shift – nur „ab“-Preise) lassen sich nicht fair vergleichen und fehlen. Natur.spot: Aufschlag aus dem Tarifblatt.
import { num } from '../lib/text.mjs';
import { splitBy } from '../lib/sheet.mjs';

export default {
  id: 'aae',
  name: 'AAE Naturstrom',
  web: 'https://aae.at/stromprodukte/stromprodukte-privat/',
  areas: null,
  ignoreRobots: true,
  sources: ['https://aae.at/stromprodukte/stromprodukte-privat/', { url: 'https://aae.at/kundenbereich/kundenservice/downloads/', links: /Tarifblatt_AAE_Natur_spot/i, max: 1, linksOnly: true, optional: true }],
  parse(pages) {
    const out = [];
    const sheet = pages.find((p) => p.pdf && /Natur_spot/i.test(p.url));
    const fee = sheet && /Fixpreisanteil beträgt\s*([\d,]+)\s*ct\/kWh netto\s*\(([\d,]+)\s*ct\/kWh inkl/i.exec(sheet.text);
    const page = pages.find((p) => !p.pdf);
    if (!page) return out;
    const done = new Set();
    for (const b of splitBy(page.text, /\n((?:AAE Natur\.[a-z]+|Naturstrom Float) [\d.]+)\n/)) {
      const gg = /([\d.,]+)\s*\n\s*\/Monat brutto/.exec(b.text);
      if (!gg) continue;
      const gp = num(gg[1]);
      if (/Natur\.spot/.test(b.name)) {
        if (done.has('spot') || !fee || gp < 3) continue; // Karte mit Startbonus-Grundgebühr überspringen
        const starter = /Spot-Starter BONUS bis ([^-\n]+?)\s*-/i.exec(b.text);
        out.push({ id: 'natur-spot', name: b.name, kind: 'dynamic', ct: num(fee[2]), pct: 0, gp, interval: 15, eco: true, note: `negative Börsenpreise zählen als 0${starter ? `; Grundgebühr reduziert bis ${starter[1].trim()}` : ''}`, src: page.url });
        done.add('spot');
      } else if (/Float/.test(b.name)) {
        const ap = /aktuell \([^)]*\)\s*\n\s*([\d.,]+)\s*\n\s*Cent\/kWh brutto/i.exec(b.text);
        if (ap) out.push({ id: 'naturstrom-float', name: b.name, kind: 'variable', ap: num(ap[1]), gp, eco: true, note: 'Monatspreis nach Börse (Vormonat)', src: page.url });
      }
    }
    return out;
  },
};
