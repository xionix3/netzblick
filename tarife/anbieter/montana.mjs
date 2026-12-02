// MONTANA (österreichweit): Preise im Tarifrechner (einfache Abfrage mit Postleitzahl und Verbrauch).
// Abgefragt mit einer Beispiel-Postleitzahl (Eisenstadt, 3.500 kWh); gelesen wird „AP (Energie)“ und „GP (Energie)“
// je Tarif; der Neukundenrabatt kommt als rabatt1/rabattKwh mit (im ersten Jahr eingerechnet). Der dynamische Tarif hat seinen Aufschlag nur im Tarifblatt.
import { num } from '../lib/text.mjs';

const CALC = 'https://bestellung.montana-energie.at/privatkunden/tarifergebnis/?formBlockID=639&PLZ=7000&Ort=Eisenstadt&Verbrauch=3500&Art=1&Hardcode=0';

export default {
  id: 'montana',
  name: 'MONTANA',
  web: 'https://www.montana-energie.at/privatkunden/ihre-strom-und-gastarife-bei-montana',
  areas: null,
  sources: [CALC],
  parse(pages) {
    const out = [];
    const t = pages[0].text;
    const i = t.indexOf('Ihr Strom-Tarifvergleich');
    if (i < 0) return out;
    const strom = t.slice(i);
    const seen = new Set();
    for (const m of strom.matchAll(/\nMONTANA\s*\n\s*(ÖkoStrom [^\n]{2,30})\n/g)) {
      const name = m[1].trim();
      if (seen.has(name)) continue;
      const next = strom.indexOf('\nMONTANA\n', m.index + m[0].length + 40);
      const block = strom.slice(m.index, next > 0 ? next : m.index + 6000);
      const p = /AP \(Energie\):\s*([\d,]+)\s*Cent\/kWh\s*\n?\s*GP \(Energie\):\s*([\d,]+)\s*€\/Monat/.exec(block);
      if (!p) continue;
      seen.add(name);
      const rabatt = /Neukundenrabatt auf Arbeitspreis:\s*([\d,]+)\s*%/.exec(block);
      const garantie = /Preisgarantie:\s*(\d+) Monate/.exec(block);
      const note = [garantie ? `${garantie[1]} Monate Preisgarantie` : null, rabatt ? `Neukunden 12 Monate ${rabatt[1].replace(/,00$/, '')} % Rabatt auf den Arbeitspreis (bis 3.749 kWh)` : null].filter(Boolean).join('; ');
      out.push({ id: name, name, kind: 'fixed', ap: num(p[1]), gp: num(p[2]), bindung: 12, eco: true, ...(rabatt ? { rabatt1: num(rabatt[1]), rabattKwh: 3749 } : {}), note: note || undefined, src: 'https://www.montana-energie.at/privatkunden/ihre-strom-und-gastarife-bei-montana' });
    }
    return out;
  },
};
