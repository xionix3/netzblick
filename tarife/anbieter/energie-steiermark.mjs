// Energie Steiermark (liefert österreichweit): SteirerStrom Fix, Flex (Monatspreis nach EEX) und Spot (stündlich).
// Die Tarifkarten zeigen Bruttopreise; robots.txt sperrt alle Crawler, die Preise sind aber öffentlich.
import { splitBy, numberAfter, validFrom } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

export default {
  id: 'energie-steiermark',
  name: 'Energie Steiermark',
  web: 'https://www.e-steiermark.com',
  areas: null,
  ignoreRobots: true,
  sources: ['https://www.e-steiermark.com/privat/produkte/strom', 'https://www.e-steiermark.com/privat/produkte/strom/spottarif'],
  parse(pages) {
    const out = [];
    const done = new Set();
    for (const p of pages) {
      for (const b of splitBy(p.text, /\n(SteirerStrom (?:Fix|Flex|Spot))\n/)) {
        if (done.has(b.name)) continue;
        const gp = numberAfter(b.text, /Grundpauschale pro Monat/i, { within: 40, max: 50 });
        if (gp == null) continue;
        const base = { id: b.name, name: b.name, gp, eco: true, src: p.url };
        if (/Spot/.test(b.name)) {
          const fee = /zzgl\.\s*([\d,]+)\s*ct\/kWh\s*Abwicklungsgebühr/i.exec(b.text) || /Abwicklungsgebühr beträgt\s*([\d,]+)\s*ct/i.exec(p.text);
          if (!fee) continue;
          out.push({ ...base, kind: 'dynamic', ct: num(fee[1]), pct: 0, interval: 60 });
        } else {
          const ap = numberAfter(b.text, /Energiepreis pro kWh/i, { within: 40, min: 1, max: 90 });
          if (ap == null) continue;
          const fix = /Fix/.test(b.name);
          const until = /Preisgarantie bis\s+(\d{1,2}\.\s*[a-zäöü]+\s+\d{4})/i.exec(b.text);
          out.push({ ...base, kind: fix ? 'fixed' : 'variable', ap, validFrom: validFrom(b.text) || undefined, note: fix ? (until ? `Preisgarantie bis ${until[1]}` : undefined) : 'Monatspreis nach EEX-Terminmarkt' });
        }
        done.add(b.name);
      }
    }
    return out;
  },
};
