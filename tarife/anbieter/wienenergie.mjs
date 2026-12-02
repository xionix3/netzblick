// Wien Energie (EnergieAllianz): Preisblätter je Gebiet – Wien (Brutto inkl. 7 % Gebrauchsabgabe) und
// Niederösterreich & Burgenland. OPTIMA Entspannt plus (Preis „Keine Vertragsbindung“; mit 12 Monaten Bindung
// gibt es einen Rabatt, steht im Hinweis) und OPTIMA Voll Aktiv (Börse + 7 % + fixer Aufschlag).
import { num } from '../lib/text.mjs';

const area = (url) => (/-w\/?(\?|$)|strom-wien/i.test(url) ? 'wien' : 'noe');
const r4 = (x) => Math.round(x * 10000) / 10000;

export default {
  id: 'wienenergie',
  name: 'Wien Energie',
  web: 'https://www.wienenergie.at/privat/produkte/strom/',
  areas: ['land:wien', 'land:noe', 'land:burgenland', 'wien', 'noe', 'burgenland'],
  ignoreRobots: true,
  sources: [
    { url: 'https://www.wienenergie.at/preisblatt-optimaentspanntplus/', links: /soptb_0002-(w|noe)\//i, max: 2, linksOnly: true },
    { url: 'https://www.wienenergie.at/privat/produkte/strom/optima-voll-aktiv/', links: /sopts_0001-(w|noe)\//i, max: 2, linksOnly: true, optional: true },
  ],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const a = area(p.url);
      const areas = a === 'wien' ? ['land:wien', 'wien'] : ['land:noe', 'land:burgenland', 'noe', 'burgenland'];
      const suffix = a === 'wien' ? 'wien' : 'noe-bgld';
      const wienNote = a === 'wien' ? 'Preis inkl. 7 % Wiener Gebrauchsabgabe' : null;
      if (/OPTIMA Entspannt plus/i.test(t)) {
        const free = /Option\s*[“"„]Keine Vertragsbindung[“"”][\s\S]{0,200}?([\d,]+)\s*EUR\/Jahr brutto[\s\S]{0,60}?([\d,]+)\s*Cent\/kWh brutto/i.exec(t);
        const bound = /reduzierter Verbrauchspreis[\s\S]{0,120}?([\d,]+)\s*Cent\/kWh brutto/i.exec(t);
        if (!free) continue;
        out.push({ id: `optima-entspannt-plus-${suffix}`, name: 'OPTIMA Entspannt plus', kind: 'fixed', ap: num(free[2]), gp: r4(num(free[1]) / 12), eco: true, areas, note: [bound ? `mit 12 Monaten Bindung ${bound[1]} ct` : null, '12 Monate Preisgarantie', wienNote].filter(Boolean).join('; '), src: p.url });
      } else if (/Voll Aktiv/i.test(t)) {
        const pct = /(?:prozentuell\w*|variable\w*)\s+Aufschlag[^\d%]{0,30}([\d,]+)\s*%/i.exec(t) || /([\d,]+)\s*%\s*(?:des|auf den)\s*Börsenpreis/i.exec(t);
        const abs = /(?:absoluter|fixer)\s+Aufschlag[^\d]{0,40}([\d,]+)\s*(?:ct|Cent)\/kWh/i.exec(t);
        const gp = /([\d,]+)\s*EUR\/Jahr brutto/i.exec(t) || /Grundpreis[^\n]{0,40}?([\d,]+)\s*EUR\/Jahr/i.exec(t);
        if (!abs || !gp) continue;
        // fixer Aufschlag steht netto im Blatt (1,42 ct netto); brutto inkl. USt (Wien zusätzlich Gebrauchsabgabe, hier nicht eingerechnet)
        const netto = /netto|\+\s*20\s*%\s*USt/i.test(t.slice(abs.index, abs.index + 160));
        out.push({ id: `optima-voll-aktiv-${suffix}`, name: 'OPTIMA Voll Aktiv', kind: 'dynamic', ct: netto ? r4(num(abs[1]) * 1.2) : num(abs[1]), pct: pct ? num(pct[1]) : 0, gp: r4(num(gp[1]) / 12), interval: 60, eco: true, areas, note: wienNote || undefined, src: p.url });
      }
    }
    return out;
  },
};
