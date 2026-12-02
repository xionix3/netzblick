// Auri (österreichweit): Auri One, Fixpreis 12 Monate. Der Wechselrabatt (14 % nach 12 Monaten) ist wie überall
// nicht eingerechnet; die Liste nimmt den Preis „ohne Wechselrabatt“.
import { num } from '../lib/text.mjs';

export default {
  id: 'auri',
  name: 'Auri',
  web: 'https://www.auri.at/de/privat/strom/stromtarif.html',
  areas: null,
  sources: ['https://www.auri.at/de/privat/strom/stromtarif.html'],
  parse(pages) {
    const t = pages[0].text;
    const ap = /Verbrauchspreis ohne Wechselrabatt:\s*([\d,]+)\s*ct\/kWh/i.exec(t) || /Verbrauchspreis\s*\n\s*([\d,]+)\s*Cent brutto/i.exec(t);
    const gp = /Grundgebühr ohne Wechselrabatt:\s*([\d,]+)\s*Euro/i.exec(t) || /Grundgebühr\s*\n\s*([\d,]+)\s*Euro brutto/i.exec(t);
    const rebate = /(\d+)\s*%\s*Wechselrabatt/i.exec(t);
    if (!ap || !gp) return [];
    return [{ id: 'auri-one', name: 'Auri One', kind: 'fixed', ap: num(ap[1]), gp: num(gp[1]), bindung: 12, eco: true, note: rebate ? `${rebate[1]} % Wechselrabatt nach 12 Monaten` : '12 Monate Preisgarantie', src: pages[0].url }];
  },
};
