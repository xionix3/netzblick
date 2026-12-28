// Liest die Lieferanten mit „heim: true“ (nehmen von GitHub-Rechnern keine Verbindung an) auf einem Rechner in Österreich
// und schreibt nur die Preise in eine Datei. Läuft einmal am Tag auf dem Webserver von netzblick.at, der die Datei unter
// /tarife-heim.json zeigt; tarife/crawl.mjs holt sie dort ab (siehe lib/heim.mjs). Einrichten: heim-einrichten.sh.
// Aufruf: node tarife/heim.mjs <ziel.json>. Braucht nur Node ab Version 20, keine Pakete.
import { readFile, writeFile, rename, chmod } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadAdapters, loadPages } from './crawl.mjs';
import { validate } from './lib/validate.mjs';
import { iso } from './lib/store.mjs';

/** Alle lesen; klappt es bei einem nicht, bleiben seine letzten Preise mit ihrem Datum stehen */
export async function liesAlle(adapters, vorher, date, load = loadPages) {
  const suppliers = {};
  for (const a of adapters.filter((x) => x.heim)) {
    try {
      const { tariffs, problems } = validate(await a.parse(await load(a), { date }), a);
      if (!tariffs.length) throw new Error(`keine Tarife erkannt${problems.length ? `: ${problems.join('; ')}` : ''}`);
      suppliers[a.id] = { date, tariffs: tariffs.map(({ src, ...t }) => t) };
    } catch (e) {
      const alt = vorher && vorher.suppliers && vorher.suppliers[a.id];
      suppliers[a.id] = { ...(alt && alt.tariffs ? { date: alt.date, tariffs: alt.tariffs } : {}), failed: date, error: String((e && e.message) || e).slice(0, 200) };
    }
  }
  return { version: 1, updated: new Date().toISOString(), source: 'Netzblick-Tarifcrawler, Preise von den Seiten der Lieferanten', suppliers };
}

async function main() {
  const ziel = process.argv[2];
  if (!ziel) throw new Error('Aufruf: node tarife/heim.mjs <ziel.json>');
  const vorher = await readFile(ziel, 'utf8').then(JSON.parse).catch(() => null);
  const out = await liesAlle(await loadAdapters(), vorher, iso(Date.now()));
  // erst fertig schreiben, dann tauschen: der Webserver zeigt nie eine halbe Datei
  await writeFile(`${ziel}.neu`, JSON.stringify(out, null, 1));
  await chmod(`${ziel}.neu`, 0o644);
  await rename(`${ziel}.neu`, ziel);
  for (const [id, s] of Object.entries(out.suppliers)) {
    console.log(s.error ? `✖ ${id}: ${s.error}${s.date ? ` (Preise vom ${s.date} bleiben stehen)` : ''}` : `✔ ${id}: ${s.tariffs.length} Tarife`);
    if (s.error) process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message || e); process.exit(1); });
