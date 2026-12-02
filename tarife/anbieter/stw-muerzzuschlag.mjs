// Stadtwerke Mürzzuschlag (laut E-Control österreichweit): Neukundenprodukt „MÜRZenergie <Jahr> mit Bindung“.
// Regulärer Arbeitspreis als ap, der Neukundenpreis mit Wechselrabatt als ap1 (erstes Jahr).
import { num } from '../lib/text.mjs';

export default {
  id: 'stw-muerzzuschlag',
  name: 'Stadtwerke Mürzzuschlag',
  web: 'https://stadtwerke-mz.at/mein-kundencenter/mein-strom/',
  areas: null,
  sources: [{ url: 'https://stadtwerke-mz.at/mein-kundencenter/mein-strom/', links: /Preisblatt_MZ\w*_\d{4}_Neukunden/i, linksOnly: true, max: 2 }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      const ap = /Arbeitspreis in Cent\/kWh\s+[\d,]+\s*netto\s*\/\s*([\d,]+)\s*brutto\*?\s+[\d,]+\s*netto\s*\/\s*([\d,]+)\s*brutto/i.exec(t);
      const gp = /Grundpreis in EUR\/Monat\s+[\d,]+\s*netto\s*\/\s*([\d,]+)\s*brutto/i.exec(t);
      const name = /Produkt (MÜRZenergie \d{4}(?: (?:mit|ohne) Bindung)?)/i.exec(t);
      if (!ap || !gp) continue;
      const until = /bis (\d{1,2}\.\d{1,2}\.\d{4})/.exec(t);
      const rabatt = /Wechselrabatt von ([\d,]+)\s*%/i.exec(t);
      const bindung = /Mindestvertragslaufzeit von (\d+) Monaten/i.exec(t);
      const n = name ? name[1].replace(/\s+/g, ' ') : 'MÜRZenergie';
      out.push({ id: n.replace(/ ohne Bindung$/i, '').toLowerCase().replace(/ü/g, 'ue').replace(/[^a-z0-9]+/g, '-'), name: n, kind: 'fixed', ap: num(ap[1]), ap1: num(ap[2]), gp: num(gp[1]), bindung: bindung ? Number(bindung[1]) : 0, note: `Neukunden${until ? ` bis ${until[1]}` : ''} ${ap[2]} ct${rabatt ? ` (Wechselrabatt ${rabatt[1]} %)` : ''}`, src: p.url });
    }
    return out;
  },
};
