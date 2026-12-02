// W.E.B Grünstrom (WEB energy sales, österreichweit): basic (Fixpreis), floater Q (Quartalspreis), Spot.
// „premium“ gibt es nur für Investoren der W.E.B und Standortgemeinden – nicht in der Liste.
// robots.txt sperrt alle Crawler, die Preise sind öffentlich.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'web',
  name: 'W.E.B Grünstrom',
  web: 'https://www.web.energy/at-de/privatkunde/gruenstrom-privat',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.web.energy/at-de/privatkunde/gruenstrom-privat', { url: 'https://www.web.energy/at-de/privatkunde/gruenstrom-privat/gruenstrom-spot', optional: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (/gruenstrom-spot/.test(p.url)) {
        const auf = /([\d,]+)\s*ct\/kWh[^\n]{0,40}(?:inkl|brutto)[^\n]*\n?[^\n]*Aufschlag|Aufschlag[^\n]{0,80}?([\d,]+)\s*ct\/kWh\s*(?:inkl|brutto)/i.exec(p.text);
        const net = /Aufschlag[^\n]{0,80}?([\d,]+)\s*ct\/kWh\s*(?:exkl|netto)/i.exec(p.text);
        const gp = /Grundpreis:?\s*€?\s*([\d,]+)\s*(?:€\s*)?\/\s*Monat\s*inkl/i.exec(p.text);
        const ct = auf ? num(auf[1] || auf[2]) : net ? Math.round(num(net[1]) * 1.2 * 10000) / 10000 : null;
        if (ct != null && gp) out.push({ id: 'spot', name: 'Grünstrom Spot', kind: 'dynamic', ct, pct: 0, gp: num(gp[1]), interval: 15, eco: true, src: p.url });
        continue;
      }
      const re = /Grünstrom Privat\s*\n\s*(basic|floater Q|premium)\s*\n[^\n]*\n\s*([\d,]+)\s*ct\/kWh exkl\.[^\n]*\n\s*([\d,]+)\s*ct\/kWh inkl\.[^\n]*\n\s*Grundpreis:\s*€\s*([\d,]+)\/Monat inkl/gi;
      const seen = new Set();
      for (const m of p.text.matchAll(re)) {
        const v = m[1].toLowerCase();
        if (v === 'premium' || seen.has(v)) continue;
        seen.add(v);
        const floater = v.startsWith('floater');
        out.push({ id: v, name: `Grünstrom ${m[1]}`, kind: floater ? 'variable' : 'fixed', ap: num(m[3]), gp: num(m[4]), eco: true, validFrom: validFrom(p.text) || undefined, note: floater ? 'Preis je Quartal' : undefined, src: p.url });
      }
    }
    return out;
  },
};
