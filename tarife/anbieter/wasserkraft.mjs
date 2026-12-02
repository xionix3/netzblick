// Unsere Wasserkraft (österreichweit): aqua strom / aqua strom plus (Fixpreis mit Preisgarantie) und Flex (Monatspreis
// nach EEX) aus einem gemeinsamen Preisblatt. Spalten: exkl./inkl. USt. je Variante. Genommen wird der Preis
// „ohne Online-Bonus“; der Bonus steht im Hinweis.
import { num } from '../lib/text.mjs';

export default {
  id: 'wasserkraft',
  name: 'Unsere Wasserkraft',
  web: 'https://www.wasserkraft.at',
  areas: null,
  sources: [{ url: 'https://www.wasserkraft.at/', links: /Preisblatt[^/]*\.pdf|Preisblatt/i, max: 2, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf) continue;
      const t = p.text;
      // Fix-Tarife (Strom-Block vor „terra gas“)
      const fix = t.split(/terra gas/)[0];
      const ohne = /([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s*\n\s*aktueller Aktionspreis mit Preisgarantie \/ ohne Online-Bonus/i.exec(fix);
      const gp = /Grundpauschale pro Zählpunkt in Euro\/Monat\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/i.exec(fix);
      const until = /Preisgarantie bis\s+([\d.]+)/i.exec(t);
      const bonus = /Online-Bonus in Cent\/kWh inkl\. USt\.\s+([\d,]+)/i.exec(t);
      if (ohne && gp) {
        const note = [until ? `Preisgarantie bis ${until[1]}` : null, bonus ? `mit Online-Bonus ${bonus[1]} ct weniger` : null].filter(Boolean).join('; ');
        out.push({ id: 'aqua-strom', name: 'aqua strom', kind: 'fixed', ap: num(ohne[2]), gp: num(gp[2]), bindung: 12, eco: true, note, src: p.url });
        out.push({ id: 'aqua-strom-plus', name: 'aqua strom plus', kind: 'fixed', ap: num(ohne[4]), gp: num(gp[4]), bindung: 12, eco: true, note: `Gesamtrechnung mit Netz${note ? `; ${note}` : ''}`, src: p.url });
      }
      // Flex-Tarife: erster Block nach „Flex-Tarife im Überblick“ ist Strom
      const flex = t.split(/Flex-Tarife im Überblick/)[1];
      if (flex) {
        const f = /ohne Online-Bonus in Cent\/kWh\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/i.exec(flex);
        const fg = /Grundpauschale pro Zählpunkt in Euro\/Monat\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/i.exec(flex);
        if (f && fg) {
          out.push({ id: 'aqua-strom-flex', name: 'aqua strom flex', kind: 'variable', ap: num(f[2]), gp: num(fg[2]), eco: true, note: 'Monatspreis nach EEX', src: p.url });
          out.push({ id: 'aqua-strom-plus-flex', name: 'aqua strom plus flex', kind: 'variable', ap: num(f[4]), gp: num(fg[4]), eco: true, note: 'Monatspreis nach EEX; Gesamtrechnung mit Netz', src: p.url });
        }
      }
    }
    return out;
  },
};
