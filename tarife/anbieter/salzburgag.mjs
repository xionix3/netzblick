// Salzburg AG: Produktblätter als PDF (Spalten Euro netto | Euro brutto | Cent netto | Cent brutto).
// Strom Index Privat ändert sich monatlich nach ÖSPI; das Blatt enthält eine Monatstabelle des Vorjahrs (netto),
// die als Verlauf übernommen wird.
import { columnPairs, numberAfter, validFrom } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

const BASE = 'https://www.salzburg-ag.at/content/dam/web18/dokumente/strom/Produktblaetter/';
const MONTHS = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const r4 = (x) => Math.round(x * 10000) / 10000;

export default {
  id: 'salzburgag',
  name: 'Salzburg AG',
  web: 'https://www.salzburg-ag.at/strom/privat/stromprodukte.html',
  // Landesversorger, beliefert Haushalte nur im eigenen Netzgebiet
  areas: ['land:salzburg', 'salzburg'],
  sources: ['Produktblatt_StromPrivat24.pdf', 'Produktblatt_Strom_Preisfix_Privat.pdf', 'Produktblatt_Strom_Index_Privat.pdf', 'Produktblatt_Strom_FlexSpot.pdf'].map((f) => BASE + f)
    .concat([{ url: 'https://www.salzburg-ag.at/strom/privat/stromprodukte/strom-index-privat.html', optional: true }, { url: `${BASE}Preisblatt_Strom_Index_Privat.pdf`, optional: true }]),
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const t = p.text;
      const vf = validFrom(t) || undefined;
      if (/StromPrivat24/i.test(p.url)) {
        const c = columnPairs(t);
        if (c) out.push({ id: 'strom-privat-24', name: 'Strom Privat 24', kind: 'fixed', ap: c.ap, gp: r4(c.gpYear / 12), eco: true, validFrom: vf, src: p.url });
      } else if (/Preisfix/i.test(p.url)) {
        const c = columnPairs(t);
        const until = /Preisgarantie auf den\s+Arbeitspreis und das Grundentgelt bis zum\s+(\d{1,2}\.\s*[a-zäöü]+\s+\d{4})/i.exec(t) || /bis zum\s+(\d{1,2}\.\s*[a-zäöü]+\s+\d{4})\s+eine Preisgarantie/i.exec(t);
        if (c) out.push({ id: 'strom-preisfix-privat', name: 'Strom Preisfix Privat', kind: 'fixed', ap: c.ap, gp: r4(c.gpYear / 12), eco: true, validFrom: vf, note: until ? `Preisgarantie bis ${until[1].replace(/\s+/g, ' ')}` : undefined, src: p.url });
      } else if (/Preisblatt_Strom_Index/i.test(p.url)) {
        // Monatsblatt „Der aktuelle Energiepreis im Dezember 2026“ (im Webarchiv je Monat → Verlauf)
        const c = columnPairs(t);
        const m = /Energiepreis im ([A-Za-zäÄ]+) (\d{4})/.exec(t);
        const mi = m ? MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase().replace('januar', 'jänner')) : -1;
        if (c) out.push({ id: 'strom-index-privat', name: 'Strom Index Privat', kind: 'variable', ap: c.ap, gp: r4(c.gpYear / 12), eco: true, note: 'Monatspreis nach ÖSPI', validFrom: mi >= 0 ? `${m[2]}-${String(mi + 1).padStart(2, '0')}-01` : undefined, src: p.url });
      } else if (/strom-index-privat\.html/.test(p.url)) {
        if (pages.some((x) => x.pdf && /Preisblatt_Strom_Index/i.test(x.url))) continue; // Monatsblatt ist genauer
        // Tarifseite: „Arbeitspreis Dezember 2026 brutto 15,97 Cent/kWh … Grundentgelt brutto 36,00 €/Jahr“
        const ap = /Arbeitspreis\s*\n\s*[A-Za-zäöüÄÖÜ]+ \d{4} brutto\s*\n\s*([\d,]+)\s*\n\s*Cent\/kWh/.exec(t);
        const gpY = numberAfter(t, /Grundentgelt\s*\n\s*brutto\s*\n/, { within: 20, max: 300 });
        if (ap && gpY != null) out.push({ id: 'strom-index-privat', name: 'Strom Index Privat', kind: 'variable', ap: num(ap[1]), gp: r4(gpY / 12), eco: true, note: 'Monatspreis nach ÖSPI', src: p.url });
      } else if (/Index/i.test(p.url)) {
        const gpY = numberAfter(t, /jährliche Grundentgelt beträgt/i, { within: 20, max: 300 });
        // Monatstabelle „Jänner 273,10 10,9566 29,92 …“ (Verbrauch, Indextarif ct netto, …) für das Jahr im Kopf
        const year = /Abrechnungs-?\s*verbrauch[^\n]*\n?[^\n]*?zeitraum\s+(\d{4})/i.exec(t) || /zeitraum\s+(\d{4})/i.exec(t);
        const rows = MONTHS.map((m, i) => { const x = new RegExp(`\\n\\s*${m}\\s+[\\d.,]+\\s+([\\d,]+)\\s`).exec(t); return x ? { i, ap: r4(num(x[1]) * 1.2) } : null; }).filter(Boolean);
        if (gpY == null) continue;
        const gp = r4((gpY * 1.2) / 12);
        if (year) for (const r of rows) out.push({ id: 'strom-index-privat', name: 'Strom Index Privat', kind: 'variable', ap: r.ap, gp, eco: true, note: 'Monatspreis nach ÖSPI', asOf: `${year[1]}-${String(r.i + 1).padStart(2, '0')}-01`, src: p.url });
      } else if (/FlexSpot/i.test(p.url)) {
        const m = /Aufschlag von\s*([\d,]+)\s*%[\s\S]{0,160}?fixen Aufschlag von\s*\n?\s*([\d,]+)\s*Cent\/kWh netto\s*\(([\d,]+)\s*Cent\/kWh brutto\)/i.exec(t);
        const gpY = numberAfter(t, /jährliche Grundentgelt beträgt/i, { within: 20, max: 300 });
        if (m && gpY != null) out.push({ id: 'strom-flexspot', name: 'Strom FlexSpot', kind: 'dynamic', ct: num(m[3]), pct: num(m[2] && m[1]), gp: r4((gpY * 1.2) / 12), interval: 60, eco: true, note: 'Börse EXAA, Stundenpreis', src: p.url });
      }
    }
    return out;
  },
};
