// Energie Graz: Die Seiten und Preisblätter sind für automatische Abrufe gesperrt (Abfrage, ob ein Mensch zugreift).
// Die Werte kommen daher aus tarife/import/energie-graz.json, abgelesen im Browser von der Produktseite.
// melden.mjs meldet, wenn der Import älter als 35 Tage ist; die tägliche Reparatur aktualisiert ihn.
import { readFileSync } from 'node:fs';

const FILE = new URL('../import/energie-graz.json', import.meta.url);
const data = () => JSON.parse(readFileSync(FILE, 'utf8'));

export default {
  id: 'energie-graz',
  name: 'Energie Graz',
  web: 'https://www.energie-graz.at/egg/strom/produkte-preismodelle',
  areas: null,
  sources: [],
  get imported() { return data().checked; },
  parse() {
    const d = data();
    return d.tariffs.map((t) => ({ bindung: 0, ...t, src: d.source }));
  },
};
