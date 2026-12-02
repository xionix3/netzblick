// Anton Kittel Mühle Plaika (laut E-Control österreichweit): Fixtarif (12 Monate ohne Preiserhöhung) und Flextarif
// (Viertelstundenpreis EPEX AT + Aufschlag), Preise netto und brutto.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'kittelmuehle',
  name: 'Kittel Mühle',
  web: 'https://kittelmuehle.at/oekostrom/',
  areas: null,
  sources: [{ url: 'https://kittelmuehle.at/oekostrom/', links: /Preisblatt_(Fixtarif|Flextarif)[-_]Verbrauch/i, linksOnly: true, max: 3 }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const gp = /Grundpreis in EUR\/Monat\s+[\d,]+\s+([\d,]+)/i.exec(t);
      const bindung = /Mindestvertragslaufzeit:?\s*(\d+)\s*Monate/i.exec(t);
      const vf = /gültig (?:seit|ab)\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      if (!gp) continue;
      const base = { gp: num(gp[1]), bindung: bindung ? Number(bindung[1]) : 0, eco: true, validFrom: vf ? parseDate(vf[1]) : undefined, src: p.url };
      const flex = /EPEX AT\s*\+\s*([\d,]+)\s*cent\/kWh\s*\+\s*20\s*%/i.exec(t);
      if (flex) { out.push({ ...base, id: 'flex', name: 'Flextarif', kind: 'dynamic', ct: Math.round(num(flex[1]) * 1.2 * 10000) / 10000, pct: 0, interval: 15 }); continue; }
      const ap = /Arbeitspreis in cent\/kWh\s+[\d,]+\s+([\d,]+)/i.exec(t);
      if (ap) out.push({ ...base, id: 'fix', name: 'Fixtarif', kind: 'fixed', ap: num(ap[1]), note: /KEINE Preiserhöhung für die ersten (\d+) Monate/i.test(t) ? `${/ersten (\d+) Monate/i.exec(t)[1]} Monate keine Preiserhöhung` : undefined });
    }
    return out;
  },
};
