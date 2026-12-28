// Kelag (Kärnten, liefert österreichweit): Tarifkarten auf der Stromseite, netto und brutto nebeneinander.
// robots.txt sperrt alle Crawler; die Preise sind öffentlich, daher einmal am Tag mit offenem Absender.
import { splitBy, energyPrice, basePrice, validFrom, pricePair } from '../lib/sheet.mjs';

const nice = (s) => s.trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

export default {
  id: 'kelag',
  name: 'Kelag',
  web: 'https://www.kelag.at',
  areas: null,
  ignoreRobots: true,
  heim: true, // seit 23.12.2026 keine Verbindung von GitHub-Rechnern
  sources: ['https://www.kelag.at/privatkunden/strom.htm'],
  parse(pages) {
    const out = [];
    const seen = new Set();
    for (const p of pages) {
      for (const b of splitBy(p.text, /\n(?:Kelag|KELAG)\n((?:Strom|STROM) [^\n]{2,40})\n/)) {
        const name = nice(b.name);
        // Zusatztarif (Nachtstrom, nur mit Haupttarif) und Tarif für Unternehmen weglassen
        if (/nacht|eco/i.test(name) || seen.has(name)) continue;
        const gp = basePrice(b.text);
        const vf = validFrom(b.text) || undefined;
        if (/EPEX/i.test(b.text)) {
          const fee = pricePair(b.text, /Abwicklungsgebühr/i);
          if (!fee) continue;
          out.push({ id: name, name, kind: 'dynamic', ct: fee.gross, pct: 0, gp: gp ?? 0, interval: 15, eco: true, validFrom: vf, src: p.url });
        } else {
          const ap = energyPrice(b.text);
          if (ap == null) continue;
          const t = { id: name, name, kind: 'fixed', ap, gp: gp ?? 0, eco: true, bindung: 12, validFrom: vf, src: p.url };
          const tier = pricePair(b.text, /Verbrauchspreis ab ([\d.]+) kWh/i);
          if (tier) t.note = `nur mit Wärmepumpe oder E-Auto; ab ${/Verbrauchspreis ab ([\d.]+)/i.exec(b.text)[1]} kWh ${tier.gross.toFixed(2).replace('.', ',')} ct`;
          out.push(t);
        }
        seen.add(name);
      }
    }
    return out;
  },
};
