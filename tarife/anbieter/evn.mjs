// EVN (Niederösterreich): Optima Garant (Fixpreis), Optima Aktiv (Monatspreis nach ÖSPI), Optima Voll Aktiv (Börse),
// Optima Garant Sonne (Sonnenzeittarif). Die Tarifseiten zeigen Bruttopreise.
// Die Preisblätter kommen aus einer Schnittstelle mit Stichtag (requestDate) – daraus der Verlauf.
import { numberAfter } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

const PAGES = {
  optimagarantstrom: { id: 'optima-garant', name: 'Optima Garant', kind: 'fixed', bindung: 12, note: '12 Monate Preisgarantie' },
  optimaaktivstrom: { id: 'optima-aktiv', name: 'Optima Aktiv', kind: 'variable', note: 'Monatspreis nach ÖSPI' },
  'optima-voll-aktiv-strom': { id: 'optima-voll-aktiv', name: 'Optima Voll Aktiv', kind: 'dynamic' },
  optimagarantsonnestrom: { id: 'optima-garant-sonne', name: 'Optima Garant Sonne', kind: 'fixed', bindung: 12 },
};

export default {
  id: 'evn',
  name: 'EVN',
  web: 'https://www.evn.at/home/strom',
  // Preisblätter gelten „im Verteilnetzgebiet der Netz Niederösterreich GmbH“
  areas: ['noe'],
  ignoreRobots: true,
  sources: Object.keys(PAGES).map((k) => `https://www.evn.at/home/strom/${k}`).concat([{ url: 'https://www.evn.at/home/strom/optima-voll-aktiv-strom', links: /Preisblatt Optima Voll Aktiv/i, max: 1, linksOnly: true, optional: true }]),
  parse(pages) {
    const out = [];
    let spotSheet = null;
    for (const p of pages) {
      if (p.pdf || /pricesheet/.test(p.url)) { spotSheet = p; continue; }
      const key = Object.keys(PAGES).find((k) => p.url.endsWith(`/${k}`));
      if (!key || !/Preise inkl\. 20\s*% USt/i.test(p.text)) continue;
      const d = PAGES[key];
      const gpY = numberAfter(p.text, /\nGrundpreis\s*\n/, { within: 30, max: 300 });
      if (gpY == null) continue;
      const t = { ...d, gp: Math.round((gpY / 12) * 10000) / 10000, eco: true, src: p.url };
      if (d.kind === 'dynamic') { t.pending = true; out.push(t); continue; }
      if (key === 'optimagarantsonnestrom') {
        const hz = numberAfter(p.text, /\nHauptzeittarif\s*\n/, { within: 30, min: 1, max: 90 });
        const nz = numberAfter(p.text, /\nNebenzeittarif\s*\n/, { within: 30, min: 1, max: 90 });
        if (hz == null) continue;
        t.ap = hz;
        if (nz != null) t.note = `Sonnenzeit April bis September 10 bis 16 Uhr ${nz.toFixed(2).replace('.', ',')} ct`;
      } else {
        t.ap = numberAfter(p.text, /\nVerbrauchspreis\s*\n/, { within: 30, min: 1, max: 90 });
        if (t.ap == null) continue;
      }
      out.push(t);
    }
    // Börsentarif: Aufschlag steht nur im Preisblatt
    const spot = out.find((t) => t.pending);
    if (spot) {
      out.splice(out.indexOf(spot), 1);
      const s = spotSheet && spotSheet.text;
      const m = s && (/Aufschlag[^\n]{0,60}?([\d,]+)\s*(?:Cent|ct)\/kWh[^\n]{0,30}?(?:inkl|brutto)/i.exec(s) || /([\d,]+)\s*(?:Cent|ct)\/kWh[^\n]{0,20}?(?:inkl|brutto)[^\n]{0,40}Aufschlag/i.exec(s));
      const net = s && /Aufschlag[^\n]{0,60}?([\d,]+)\s*(?:Cent|ct)\/kWh[^\n]{0,30}?(?:exkl|netto)/i.exec(s);
      const ct = m ? num(m[1]) : net ? Math.round(num(net[1]) * 1.2 * 10000) / 10000 : null;
      delete spot.pending;
      if (ct != null) out.push({ ...spot, ct, pct: 0, interval: 15 });
    }
    return out;
  },
};
