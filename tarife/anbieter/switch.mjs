// switch (Energie-Allianz, österreichweit): Nur Sicher (Fixpreis), Nur Flexibel (Monatspreis), Nur Dynamisch (Börse).
// Tarifkarten mit Bruttopreisen für Privatkunden; robots.txt sperrt alle Crawler, die Preise sind öffentlich.
import { splitBy, numberAfter } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

export default {
  id: 'switch',
  name: 'switch',
  web: 'https://www.switch.at',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.switch.at/strom'],
  parse(pages) {
    const out = [];
    const t = pages[0].text;
    const done = new Set();
    for (const b of splitBy(t, /\nPrivat Strom: (Nur [A-Za-zäöü]+)\n/)) {
      if (done.has(b.name) || /Dynamisch/i.test(b.name)) continue;
      const ap = /^\s*Privat Strom: [^\n]+\n\s*([\d,]+)\s*\n\s*Cent\/kWh/.exec(b.text);
      const gpY = numberAfter(b.text, /Grundpreis/i, { within: 30, max: 300 });
      if (!ap || gpY == null || !/inkl\. 20\s*% USt/i.test(b.text)) continue;
      const flex = /Flexibel/.test(b.name);
      out.push({ id: b.name, name: b.name, kind: flex ? 'variable' : 'fixed', ap: num(ap[1]), gp: Math.round((gpY / 12) * 10000) / 10000, bindung: flex ? 0 : 12, eco: true, note: flex ? 'Monatspreis' : '12 Monate Preisgarantie', src: pages[0].url });
      done.add(b.name);
    }
    const dyn = /Strom: Nur Dynamisch[\s\S]{0,900}?Aufschlag iHv\s*([\d,]+)\s*%[^.]*?Aufschlag iHv\s*([\d,]+)\s*ct\/kWh\s*\(inkl[^)]*\)[\s\S]{0,600}?Grundpreis\s*\n?\s*([\d,]+)\s*\n?\s*Eur\/Jahr/i.exec(t);
    if (dyn) out.push({ id: 'Nur Dynamisch', name: 'Nur Dynamisch', kind: 'dynamic', ct: num(dyn[2]), pct: num(dyn[1]), gp: Math.round((num(dyn[3]) / 12) * 10000) / 10000, interval: 15, eco: true, src: pages[0].url });
    return out;
  },
};
