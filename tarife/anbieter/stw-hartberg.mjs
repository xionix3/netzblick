// Stadtwerke Hartberg (Steiermark): Tarifseite Privatkunden mit „HOME <JJJJ_MM>“ (Grundgebühr und Energiepreis brutto).
// Die Seite baut die Preise per Skript auf, daher mit Chrome ohne Fenster gelesen.
import { num } from '../lib/text.mjs';
import { parseDate } from '../lib/sheet.mjs';

export default {
  id: 'stw-hartberg',
  name: 'Stadtwerke Hartberg',
  web: 'https://www.stadtwerke-hartberg.at/energie/unsere-tarife/privatkunden-3/',
  areas: ['stw-hartberg'],
  sources: [{ url: 'https://www.stadtwerke-hartberg.at/energie/unsere-tarife/privatkunden-3/', render: true }],
  parse(pages) {
    const t = pages[0]?.text || '';
    const m = /\nHOME\s*\n\s*(\d{4})_(\d{2})\s*\n[^\n]*\n\s*GRUNDGEBÜHR\s*\n\s*PRO MONAT\s*\n\s*€\s*\n\s*([\d,]+)\s*\n\s*Energiepreis bis\s*\n[^\n]*\n\s*Ct\s*\n\s*([\d,]+)/i.exec(t);
    if (!m || !/brutto inkl\. 20\s*% USt/i.test(t)) return [];
    const vf = /Gültig ab (\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
    return [{ id: 'home', name: 'HOME', kind: 'variable', ap: num(m[4]), gp: num(m[3]), bindung: 0, validFrom: vf ? parseDate(vf[1]) : `${m[1]}-${m[2]}-01`, note: 'für Haushalte bis 50.000 kWh im Jahr', src: pages[0].url }];
  },
};
