// Energie Ried (österreichweit): INN4TLER Power+ (Fixpreis, Gratisstromtage als Rabatt) und INN4TLER POWER SPOT
// (Viertelstundenpreis + Aufschlag). Gelistet werden die Preise ohne die Rabatte für E-Mail-Rechnung und SEPA.
//
// Weg zu den Preisblättern: Übersicht → Produktseite → Preisblatt. Die Produktseiten und Blätter heißen mit jedem
// Jahrgang anders (power-26, inn4tler-power-privat …), die Übersicht bleibt. Deshalb beginnt der Leser dort.
import { num } from '../lib/text.mjs';
import { basePrice, energyPrice, validFrom } from '../lib/sheet.mjs';

const BASE = 'https://www.energie-ried.at/index.php/start/strom-privat/';

const round2 = (v) => Math.round(v * 100) / 100;

/** Aufschlag brutto: „+ 1,49 Cent/kWh + 1,79 Cent/kWh“ (netto, brutto), vor oder nach dem Wort „Aufschlag“ */
function spotFee(t) {
  for (const m of t.matchAll(/\+\s*([\d,]+)\s*(?:Cent\/kWh)?\s*\+\s*([\d,]+)\s*(?:Cent\/kWh)?/gi)) {
    const net = num(m[1]), gross = num(m[2]);
    if (net > 0 && Math.abs(gross - net * 1.2) <= 0.011) return gross;
  }
  return null;
}

export default {
  id: 'energie-ried',
  name: 'Energie Ried',
  web: `${BASE}strompreise-privat`,
  areas: null,
  sources: [
    { url: `${BASE}strompreise-privat`, render: true, links: /strom-privat\/[^?#]*power/i, linksOnly: true, max: 4,
      then: { links: /preisblatt|tarifblatt|power[^/]*\.pdf/i, linksOnly: true, max: 2 } },
  ],
  parse(pages, { date } = {}) {
    const out = [];
    const seen = new Set();
    const GP = /Grundpreis(?: pro Zählpunkt)?(?! Zusatz)/i;
    const today = date || new Date().toISOString().slice(0, 10);
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      // Die Seite zeigt immer nur einen Jahrgang. Steht das Blatt für das nächste Jahr schon dort („gültig für
      // Vertragsabschlüsse ab 01.01.2027“), ist das alte Angebot weg: dann gilt das neue ab dem Tag, an dem es dasteht.
      const stated = validFrom(t);
      const from = stated && stated <= today ? stated : null;
      if (/POWER SPOT/i.test(t)) {
        const fee = spotFee(t);
        const gp = basePrice(t, GP);
        if (fee == null || gp == null || seen.has('spot')) continue;
        seen.add('spot');
        // Rabatt je Bedingung, brutto: „Bei E-Mail Rechnung -1,00 €/Monat -1,20 €/Monat“
        const off = /E-?Mail[- ]Rechnung\s*-\s*[\d,]+\s*€\/Monat\s*-\s*([\d,]+)\s*€\/Monat/i.exec(t);
        out.push({
          id: 'inn4tler-power-spot', name: 'INN4TLER POWER SPOT', kind: 'dynamic', ct: fee, pct: 0, gp,
          interval: /viertelstündlich/i.test(t) ? 15 : 60, bindung: 0, eco: true,
          ...(from ? { validFrom: from } : {}),
          ...(off ? { note: `${off[1]} € im Monat weniger je für E-Mail-Rechnung und SEPA` } : {}),
          src: p.url,
        });
        continue;
      }
      if (!/Power\s*\+/i.test(t) || seen.has('power')) continue;
      // Zeile „Arbeitspreis 14,80 Cent/kWh 17,76 Cent/kWh“; die Zeile „Rabattierter Arbeitspreis“ gilt nur mit beiden Rabatten
      const ap = energyPrice(t, /(?<!Rabattierter\s)Arbeitspreis(?=\s+[\d,]+\s*Cent)/i);
      const gp = basePrice(t, GP);
      if (ap == null || gp == null) continue;
      seen.add('power');
      const reduced = energyPrice(t, /Rabattierter\s+Arbeitspreis/i);
      const days = [...t.matchAll(/(\d+)\s*Gratisstromtage bei/gi)].reduce((a, m) => a + Number(m[1]), 0);
      const bound = /Bindungsfrist:\s*bis\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const guarantee = /Preisgarantie:\s*bis\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      const until = bound && guarantee && bound[1] === guarantee[1] ? `Preisgarantie und Bindung bis ${bound[1]}`
        : [guarantee ? `Preisgarantie bis ${guarantee[1]}` : null, bound ? `Bindung bis ${bound[1]}` : null].filter(Boolean).join(', ');
      out.push({
        id: 'power-plus', name: 'INN4TLER Power+', kind: 'fixed', ap: round2(ap), gp, bindung: bound ? 12 : 0, eco: true,
        ...(from ? { validFrom: from } : {}),
        note: [until || null, reduced != null && reduced < ap ? `mit E-Mail-Rechnung und SEPA ${String(round2(reduced)).replace('.', ',')} ct${days ? ` (${days} Gratisstromtage)` : ''}` : null].filter(Boolean).join('; '),
        src: p.url,
      });
    }
    return out;
  },
};
