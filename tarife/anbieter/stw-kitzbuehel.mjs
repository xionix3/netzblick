// Stadtwerke Kitzbühel (Tirol): KitzAktuell (Arbeitspreis wird angepasst) und KitzDynamisch (EPEX + Handling Fee).
// Die Blätter rechnen die örtliche Gebrauchsabgabe (6 %) in den Bruttopreis ein; gelistet wird netto × 1,2 ohne
// Gebrauchsabgabe wie bei allen anderen Lieferanten. Der befristete Bonusabschlag steht im Hinweis.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

const g = (net) => Math.round(net * 1.2 * 10000) / 10000;

export default {
  id: 'stw-kitzbuehel',
  name: 'Stadtwerke Kitzbühel',
  web: 'https://www.stadtwerke-kitzbuehel.at/de/strom/kitzdynamisch.html',
  areas: ['stw-kitzbuehel'],
  sources: [
    { url: 'https://www.stadtwerke-kitzbuehel.at/de/downloads.html', links: /KitzAktuell[^/]*Preisblatt/i, linksOnly: true, max: 1 },
    { url: 'https://www.stadtwerke-kitzbuehel.at/de/strom/kitzdynamisch.html', links: /KitzDynamisch[^/]*Preisblatt/i, linksOnly: true, max: 1 },
  ],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const vf = /Tarif gültig ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const base = { bindung: 0, validFrom: vf ? parseDate(vf[1]) : undefined, src: p.url };
      if (/KitzDynamisch, Tarif/i.test(t)) {
        const gp = /Grundpreis [\d,]+ €\/Monat brutto \(([\d,]+) €\/Monat netto/i.exec(t);
        const fee = /Handling Fee [\d,]+ Cent\/kWh brutto \(([\d,]+) Cent\/kWh netto/i.exec(t);
        if (gp && fee) out.push({ ...base, id: 'kitzdynamisch', name: 'KitzDynamisch', kind: 'dynamic', ct: g(num(fee[1])), pct: 0, gp: g(num(gp[1])), interval: 15, note: 'zuzüglich Gebrauchsabgabe der Gemeinde' });
        continue;
      }
      const name = /(KitzAktuell [\d.]+), Tarif/i.exec(t);
      const gp = /\nGrundpreis\s+([\d,]+)\s*€\/Monat/i.exec(t);
      const ap = /\nArbeitspreis\s+([\d,]+)\s*Cent\/kWh/i.exec(t);
      if (!name || !gp || !ap) continue;
      const bonus = /Bonusabschlag von -?([\d,]+) Cent\/kWh netto[\s\S]{0,160}?bis (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      out.push({ ...base, id: 'kitzaktuell', name: name[1], kind: 'variable', ap: g(num(ap[1])), gp: g(num(gp[1])), note: [bonus ? `bis ${bonus[2]} ${bonus[1].replace(/,0$/, '')} ct netto Bonusabschlag` : null, 'zuzüglich Gebrauchsabgabe der Gemeinde'].filter(Boolean).join('; ') });
    }
    return out;
  },
};
