// go green energy und ihre Partnermarken (Drei Energie, Lidl Energie): gleiche Preisblätter, je Marke unter
// /downloads.html verlinkt („Preisblatt Strom (Fix-Tarif)“, „… (Flex-Tarif)“). Die Adressen enthalten eine
// wechselnde Kennung und das Datum, daher werden die Links von der Downloadseite genommen.
// Gelistet wird die Grundpauschale ohne Online-Bonus (der Bonus steht im Hinweis); der Arbeitspreis mit
// Preisgarantie ist der aktuelle Angebotspreis.
import { num } from './text.mjs';
import { validFrom } from './sheet.mjs';

const pairs = (line) => [...line.matchAll(/(\d+,\d+)\s+(\d+,\d+)/g)].map((m) => ({ net: num(m[1]), gross: num(m[2]) })).filter((p) => Math.abs(p.gross - p.net * 1.2) <= 0.011);

/** Preisblatt mit Spalten (strom, strom plus, strom future, strom plus future) oder einer einzelnen Spalte */
export function parseGge(p, brand) {
  const t = p.text;
  const flex = /flex/i.test(p.url);
  const out = [];
  // Datum im Dateinamen („20261201__Preisblatt_GGE_Strom_flex.pdf“)
  const d = /\/(\d{4})(\d{2})(\d{2})_+Preisblatt/i.exec(p.url);
  const from = d ? `${d[1]}-${d[2]}-${d[3]}` : validFrom(t) || undefined;
  const garantie = /Preisgarantie\D{0,4}(?:bis\s*)?(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
  const bonus = /Online-Bonus[^\n]{0,40}?\(?\s*(\d+,\d+)\s*EUR\/Monat brutto/i.exec(t) || /-\s*0,83\s*-\s*(1,00)/.exec(t);
  const notes = (extra) => [garantie && !flex ? `Preisgarantie bis ${garantie[1]}` : null, flex ? 'Arbeitspreis wird monatlich nach der Börse angepasst, ohne Bindung' : null, bonus ? `${bonus[1].replace(',00', '')} € im Monat weniger mit Online-Bonus (SEPA und E-Rechnung)` : null, extra].filter(Boolean).join('; ');
  const kind = flex ? 'variable' : 'fixed';
  // Mehrspaltig: Zeile mit vier Paaren nach „Arbeitspreis in Cent/kWh“
  const apLine = /Arbeitspreis in Cent\/kWh\s*\n([^\n]+)/i.exec(t);
  const gpLine = /([^\n]+)\n(?:\s*\d\s*\n)?\s*Zählpunkt ohne Online-Bonus/i.exec(t);
  const aps = apLine ? pairs(apLine[1]) : [];
  const gps = gpLine ? pairs(gpLine[1]) : [];
  if (aps.length >= 3 && gps.length >= 3) {
    const word = flex ? 'Flex' : 'Fix';
    out.push({ id: `strom-${word.toLowerCase()}`, name: `${brand} Strom ${word}`, kind, ap: aps[0].gross, gp: gps[0].gross, bindung: 0, eco: true, validFrom: from, note: notes(), src: p.url });
    out.push({ id: `strom-future-${word.toLowerCase()}`, name: `${brand} Strom Future ${word}`, kind, ap: aps[2].gross, gp: gps[2].gross, bindung: 0, eco: true, validFrom: from, note: notes('Umweltzeichen UZ 46'), src: p.url });
    return out;
  }
  // Einspaltig (Drei, Lidl): Arbeitspreis-Paar, Grundpauschale ohne Bonus = das höhere Paar
  const ap = /Arbeitspreis in Cent\/kWh[\s\S]{0,200}?(\d+,\d+)\s+(\d+,\d+)/i.exec(t);
  const gpAll = [...t.slice(t.search(/Grundpauschale/i), t.search(/Grundpauschale/i) + 400).matchAll(/(\d+,\d+)\s+(\d+,\d+)/g)].map((m) => ({ net: num(m[1]), gross: num(m[2]) })).filter((x) => Math.abs(x.gross - x.net * 1.2) <= 0.011);
  if (!ap || !gpAll.length) return out;
  const gp = Math.max(...gpAll.map((x) => x.gross));
  const word = flex ? 'Flex' : 'Fix';
  out.push({ id: `strom-${word.toLowerCase()}`, name: `${brand} Strom ${word}`, kind, ap: num(ap[2]), gp, bindung: 0, eco: true, validFrom: from, note: notes(), src: p.url });
  return out;
}

export function ggeAdapter({ id, name, host, brand }) {
  return {
    id,
    name,
    web: `https://www.${host}/strom.html`,
    areas: null,
    sources: [{ url: `https://www.${host}/downloads.html`, links: /Preisblatt[^/]*_Strom_(fix|flex)\.pdf/i, linksOnly: true, max: 4 }],
    parse(pages) {
      const out = [];
      const seen = new Set();
      for (const p of pages) {
        if (!p.pdf) continue;
        for (const t of parseGge(p, brand)) if (!seen.has(t.id)) { seen.add(t.id); out.push(t); }
      }
      return out;
    },
  };
}
