// MyElectric (österreichweit): Produktblatt „Strom Privat Relax“ (Fixpreis, Preisgarantie). Die Gratistage im 1. Jahr
// kommen als gratisTage mit; die App rechnet sie fürs erste Jahr ein.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

export default {
  id: 'myelectric',
  name: 'MyElectric',
  web: 'https://myelectric.at/de-at',
  areas: null,
  sources: [{ url: 'https://myelectric.at/de-at', links: /produktblatt[^"]*strom|Produktblatt Strom/i, max: 4, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const t = p.text;
      const name = /\n(Strom [A-Za-zäöü ]+?)\s*\nEnergiepreis/.exec(t);
      const ap = /Arbeitspreis in Cent\/kWh\s*\n\s*([\d,]+)\s+([\d,]+)\s*\n\s*ohne Neukundenrabatt/i.exec(t);
      const gp = /Grundpreis in Euro pro Jahr\s+([\d,]+)\s+([\d,]+)/i.exec(t);
      if (!name || !ap || !gp) continue;
      const days = /(\d+)\s*Gratis-Tage/i.exec(t);
      const until = /bleibt bis\s+([\d.]+)\s+unverändert/i.exec(t);
      out.push({ id: name[1], name: name[1], kind: 'fixed', ap: num(ap[2]), gp: Math.round((num(gp[2]) / 12) * 10000) / 10000, bindung: 12, eco: true, ...(days ? { gratisTage: Number(days[1]) } : {}), validFrom: validFrom(t) || undefined, note: [until ? `Preisgarantie bis ${until[1]}` : null, days ? `${days[1]} Gratistage für Neukunden` : null].filter(Boolean).join('; ') || undefined, src: p.url });
    }
    return out;
  },
};
