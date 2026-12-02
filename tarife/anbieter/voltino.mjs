// VOLTINO (Marke der Wels Strom, österreichweit): Produktblätter auf der Download-Seite. Fix 26/02 und Flexi 26/02
// sind die Neukundentarife (die Wärme-Varianten haben denselben Preis); ältere Flexi-Blätter gelten für
// Bestandskunden und kommen mit newCustomers: false in die Liste, damit man sie als eigenen Tarif wählen kann.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

const pair = (a, b) => Math.abs(num(b) - num(a) * 1.2) <= 0.02;

export default {
  id: 'voltino',
  name: 'VOLTINO',
  web: 'https://www.voltino-gastino.at',
  areas: null,
  sources: [
    { url: 'https://www.voltino-gastino.at/preise', links: /voltino-flexi-tarif|Tarifdetails/i, max: 1, linksOnly: true, optional: true },
    { url: 'https://www.voltino-gastino.at/downloads', links: /produkte\/strom\/privat\/.*\.pdf/i, max: 6, linksOnly: true },
  ],
  parse(pages) {
    const out = [];
    // Neukundentarif laut Preisseite („Tarifdetails - Voltino Flexi 26/02“) → Kennung der aktuellen Generation
    const offer = pages.find((p) => !p.pdf && /voltino-flexi-tarif/i.test(p.url));
    const gen = offer && /Flexi\s+(\d{2}\/\d{2})/i.exec(offer.label || offer.text || '');
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const prod = /Produkt:\s*(VOLTINO\s+(?:Fix|Flexi)[^&\n]*?)\s*(?:&|\n)/i.exec(t);
      if (!prod) continue;
      const name = prod[1].replace(/\s+/g, ' ').trim();
      const ap = [...t.matchAll(/([\d,]+)\s*Cent\/kWh\s+([\d,]+)\s*Cent\/kWh/g)].find((m) => pair(m[1], m[2]));
      const gp = [...t.matchAll(/([\d,]+)\s*€\/Monat\s+([\d,]+)\s*€\/Monat/g)].find((m) => pair(m[1], m[2]));
      if (!ap) continue;
      const flexi = /Flexi/i.test(name);
      const current = /26\/02/.test(name) || (gen && name.includes(gen[1]));
      const free = /(\d+)\s*Gratis-Energietage/i.exec(t);
      const tariff = { id: name, name, kind: flexi ? 'variable' : 'fixed', ap: num(ap[2]), gp: gp ? num(gp[2]) : 0, validFrom: validFrom(t) || undefined, src: p.url };
      if (flexi) tariff.note = 'Preis je Quartal nach EEX';
      else tariff.note = ['12 Monate Preisgarantie', free ? `${free[1]} Gratis-Energietage für Neukunden` : null].filter(Boolean).join('; ');
      if (free && !flexi) tariff.gratisTage = Number(free[1]);
      if (!current || /Privat_Profi/i.test(p.url)) tariff.newCustomers = false;
      out.push(tariff);
    }
    return out;
  },
};
