// Gutmann (Innsbruck): Ökostrom Ost/West (Preis je Region), Floater mit Monatspreis, Spot je Viertelstunde.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

// Gebiete: ganze Bundesländer ('land:…', alle Netzbetreiber dort) und die großen Netzbetreiber (für ältere App-Versionen)
const WEST = ['land:tirol', 'land:vorarlberg', 'tirol', 'innsbruck', 'vorarlberg'];
const EAST = ['land:burgenland', 'land:wien', 'land:noe', 'land:ooe', 'land:salzburg', 'land:steiermark', 'land:kaernten',
  'burgenland', 'wien', 'noe', 'ooe', 'linz', 'salzburg', 'steiermark', 'graz', 'kaernten', 'klagenfurt'];
const compact = (s) => s.replace(/(\d)\s+(?=[\d,])/g, '$1').replace(/,\s+(?=\d)/g, ',');

export default {
  id: 'gutmann',
  name: 'Gutmann',
  web: 'https://www.gutmann.cc',
  areas: null,
  sources: [{ url: 'https://www.gutmann.cc/gas-strom/gutmann-oekostrom/', links: /preisblatt[-_]o(?:e|)kostrom[-_](?:west|ost|neukunden)|floater[-_](?:strom|oekostrom)|preisblatt[-_]oekostrom[-_]spot|informationsblatt[-_]spot|Preisblatt Ökostrom (West|Ost|Floater|Spot)/i, max: 8, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const t = compact(p.text);
      const vf = validFrom(t) || undefined;
      const where = `${p.finalUrl || ''} ${p.url} ${p.label || ''}`;
      if (/neukunden-(west|ost)|oekostrom-(west|ost)|Ökostrom (West|Ost)/i.test(where)) {
        const west = /west/i.test(where);
        const ap = /Brutto \(inkl\.\s*20\s*%\s*USt\.?\)\s*([\d,]+)\s*Cent/i.exec(t);
        const gp = /Grundgebühr Brutto\s*([\d,]+)\s*Euro/i.exec(t);
        if (ap) out.push({ id: west ? 'oekostrom-west' : 'oekostrom-ost', name: `Ökostrom ${west ? 'West' : 'Ost'}`, kind: 'fixed', ap: num(ap[1]), gp: gp ? num(gp[1]) / 12 : 0, areas: west ? WEST : EAST, eco: true, validFrom: vf, src: p.url });
      } else if (/floater/i.test(where)) {
        const m = /([\d,]+)\s*Cent\s*\/kWh\s*Brutto/i.exec(t) || /Netto[^\n]*\n?\s*([\d,]+)\s*Cent\s*\/kWh\s*Brutto/i.exec(t);
        const vals = [...t.matchAll(/([\d]+,[\d]+)\s*Cent\s*\/kWh/g)].map((x) => num(x[1]));
        const gross = vals.find((v, i) => i > 0 && Math.abs(v - vals[i - 1] * 1.2) < 0.01) || (m && num(m[1]));
        const euros = [...t.matchAll(/([\d]+,[\d]+)\s*Euro/g)].map((x) => num(x[1]));
        const gpY = euros.find((v, i) => i > 0 && Math.abs(v - euros[i - 1] * 1.2) < 0.01);
        if (gross) out.push({ id: 'oekostrom-floater', name: 'Ökostrom Floater', kind: 'variable', ap: gross, gp: gpY ? gpY / 12 : 0, eco: true, validFrom: vf, note: 'Monatspreis nach EEX-Terminmarkt', src: p.url });
      } else if (/spot/i.test(where)) {
        const auf = /Aufschlag\s+([\d,]+)\s*Cent\/kWh/i.exec(t);
        const gp = /Grundgebühr Netto\s*([\d,]+)\s*Euro/i.exec(t);
        if (auf) out.push({ id: 'oekostrom-spot', name: 'Ökostrom Spot', kind: 'dynamic', ct: Math.round(num(auf[1]) * 1.2 * 10000) / 10000, pct: 0, gp: gp ? Math.round(num(gp[1]) * 1.2 * 100) / 100 : 0, interval: 15, eco: true, validFrom: vf, src: p.url });
      }
    }
    return out;
  },
};
