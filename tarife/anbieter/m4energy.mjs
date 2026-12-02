// M4Energy (österreichweit): Tarifblätter Strom Fix, Strom Fair (Jahrespreis nach EEX-Formel) und Spot
// (Stundenpreis + Abwicklungspreis). Grundpreise stehen teils je Tag; umgerechnet auf den Monat (365/12 Tage).
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

const perDay = (ct) => Math.round(((ct * 365) / 12 / 100) * 10000) / 10000;

export default {
  id: 'm4energy',
  name: 'M4Energy',
  web: 'https://m4energy.at/',
  areas: null,
  sources: [
    { url: 'https://m4energy.at/', links: /Tarifblatt-Strom-(fix|fair)|Tarifblatt-Spot/i, linksOnly: true, max: 4 },
    { url: 'https://m4energy.at/spot-tarif/', links: /Tarifblatt-Spot/i, linksOnly: true, max: 2 },
  ],
  parse(pages) {
    const out = [];
    const seen = new Set();
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const head = /TARIFBLATT STROM (FIX|FAIR)\s*\n\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
      if (head && !seen.has(head[1].toLowerCase())) {
        const kind = head[1].toLowerCase();
        const ap = /Energiepreis\s+([\d,]+)\s*ct\s*\/\s*kWh inkl\.?\s*USt/i.exec(t);
        const gpYear = /Grundpreis Energie\s+([\d,]+)\s*€\/Zählpunkt\s*\/Jahr inkl\. USt/i.exec(t);
        const gpDay = /Grundpreis Energie\s+([\d,]+)\s*ct\/Zählpunkt\/Tag brutto/i.exec(t);
        const gp = gpYear ? Math.round((num(gpYear[1]) / 12) * 10000) / 10000 : gpDay ? perDay(num(gpDay[1])) : null;
        if (!ap || gp == null) continue;
        seen.add(kind);
        const garantie = /Preisgarantie\s+bis\s+([^\n]+?)(?:\s+auf|\n|$)/i.exec(t);
        const bindung = /Mindestvertragslaufzeit\s+(\d+)\s+Monate/i.exec(t);
        out.push({ id: `strom-${kind}`, name: kind === 'fix' ? 'Strom Fix' : 'Strom Fair', kind: kind === 'fix' ? 'fixed' : 'variable', ap: num(ap[1]), gp, bindung: bindung ? Number(bindung[1]) : 0, validFrom: parseDate(head[2]), note: kind === 'fix' ? (garantie ? `Preisgarantie bis ${garantie[1].trim()}` : undefined) : 'Preis fix bis Jahresende, dann nach EEX-Jahrespreis', src: p.url });
        continue;
      }
      const fee = /Abwicklungspreis beträgt\s*[\d,]+\s*ct\/kWh netto\s*\/\s*([\d,]+)\s*ct\/kWh brutto/i.exec(t);
      const gp = /GRUNDPREIS beträgt\s*[\d,]+\s*ct netto\s*\(([\d,]+)\s*ct brutto\)/i.exec(t);
      if (fee && gp && !seen.has('spot')) {
        seen.add('spot');
        const sepa = /SEPA Lastschrift beträgt somit\s*[\d,]+\s*ct netto\s*\(([\d,]+)\s*ct brutto\)/i.exec(t);
        out.push({ id: 'spot', name: 'Communitytarif Spot', kind: 'dynamic', ct: num(fee[1]), pct: 0, gp: perDay(num(gp[1])), interval: 60, bindung: 0, note: sepa ? `Grundpreis mit SEPA-Lastschrift ${String(perDay(num(sepa[1])).toFixed(2)).replace('.', ',')} € im Monat` : undefined, src: p.url });
      }
    }
    return out;
  },
};
