// Probe für den KI-Chat (CI): schreibt Beispielanfragen als JSON-Zeilen für netzblick-ki.
// Aufruf: node scripts/ki-probe.mjs | netzblick-ki --model modell.gguf
import { buildMessages } from '../src/ki-prompt.js';

const ctx = {
  today: '3.12.2026',
  meters: 2,
  hasPv: false,
  months: [['Dez', 412], ['Jän', 455], ['Feb', 398], ['Mär', 360], ['Apr', 301], ['Mai', 268], ['Jun', 250], ['Jul', 262], ['Aug', 255], ['Sep', 280], ['Okt', 789], ['Nov', 1389]]
    .map(([label, kwh]) => ({ label, kwh })),
  year12: 5419,
  thisYear: { kwh: 5007, cost: '1.376 €', withSupplier: false },
  tariff: 'noch nicht eingetragen',
  best: null,
  baseW: 210,
  peak: '14,4 kW am 27.11.2026 um 18:00',
  profile: 'am meisten 18–19 Uhr (3,4 kWh pro Stunde), am wenigsten 13–14 Uhr',
  tips: ['210 W laufen rund um die Uhr: etwa 1.840 kWh und 200 € im Jahr', 'Ab 1.1.2028 kostet Leistung über 10 kW extra'],
};

const cases = [
  { q: 'Warum war mein Verbrauch im November so hoch?', calc: 'Im November hast du 1.388,6 kWh verbraucht, im Schnitt 46,3 kWh pro Tag. Im Zeitraum davor waren es 788,9 kWh (+76 %).' },
  { q: 'Was kann ich gegen die hohe Grundlast tun?', calc: null },
  { q: 'Lohnt sich für mich ein E-Auto in der Nacht zu laden?', calc: null },
  { q: 'Wie viel habe ich dieses Jahr bezahlt?', calc: '2026 hat dein Strom etwa 1.376,11 € gekostet (nur Netz und Abgaben, ohne Lieferant), bei 12.531,8 kWh, also 11,0 Cent pro kWh im Schnitt.' },
  { q: 'Erzähl mir einen Witz über Strom', calc: null },
];

for (const c of cases) {
  process.stdout.write(JSON.stringify({ messages: buildMessages({ question: c.q, ctx, calc: c.calc }), max_tokens: 220, temperature: 0.4 }) + '\n');
}
