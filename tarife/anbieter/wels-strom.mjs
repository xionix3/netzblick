// Wels Strom (eww Gruppe): Produkt- und Preisblätter Ökostrom Fix 26, Ökostrom Sunshine 26 (Sommerpreis April bis
// September) und Spot. Die Tarifseiten bauen ihre Links per Skript auf, daher mit Chrome ohne Fenster gelesen.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

const BASE = 'https://www.eww.at/privat/strom/strompreise/';

export default {
  id: 'wels-strom',
  name: 'Wels Strom (eww)',
  web: 'https://www.eww.at/privat/strom/strompreise',
  areas: ['eww-wels'],
  sources: [
    { url: `${BASE}strom-standard`, render: true, links: /Preisblatt-OEkostrom-Fix/i, linksOnly: true, max: 1 },
    // Den Tarif „Ökostrom Sunshine“ bietet die eww seit Dezember 2026 nicht mehr an (Seite gibt 404, kein Link mehr in der Übersicht)
    { url: `${BASE}smart-meter`, render: true, links: /Preisblatt-Spot/i, linksOnly: true, max: 1 },
  ],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const vf = /Vertragsabschlüsse ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t) || /Preise gültig ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const garantie = /Preisgarantie:? bis (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const base = { bindung: 0, eco: true, validFrom: vf ? parseDate(vf[1]) : undefined, src: p.url };
      if (/Spot/i.test(p.url)) {
        const gp = /Grundpreis\s+[\d,]+\s+([\d,]+)/i.exec(t);
        const fee = /([\d,]+)\s*ct\/kWh \(brutto\)/i.exec(t);
        if (gp && fee) out.push({ ...base, id: 'spot', name: 'Spot-Tarif', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: num(gp[1]), interval: /viertelst/i.test(t) ? 15 : 60 });
        continue;
      }
      const gp = /([\d,]+)\s*€\/Monat\s+([\d,]+)\s*€\/Monat\s*\n(?:\s*Grundpreis\s*\n)?\s*\(= [\d,]+ €\/Jahr\)/i.exec(t);
      const sunshine = /Sunshine/i.test(p.url);
      const ap = sunshine ? /Arbeitspreis Basistarif\s+[\d,]+\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(t) : /Arbeitspreis\s+[\d,]+\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/i.exec(t);
      if (!gp || !ap) continue;
      const summer = /Arbeitspreis Sommertarif\s+[\d,]+\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh\s*\n\s*(April bis September[^\n]*)?/i.exec(t);
      const note = [garantie ? `Preisgarantie bis ${garantie[1]}` : null, sunshine && summer ? `${(summer[2] || 'April bis September').trim().replace(/(\d+)-(\d+) Uhr/, '$1 bis $2 Uhr')} ${summer[1]} ct` : null].filter(Boolean).join('; ');
      out.push({ ...base, id: sunshine ? 'oekostrom-sunshine' : 'oekostrom-fix', name: sunshine ? 'Ökostrom Sunshine' : 'Ökostrom Fix', kind: 'fixed', ap: num(ap[1]), gp: num(gp[2]), note: note || undefined });
    }
    return out;
  },
};
