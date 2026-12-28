// Einmalig: liest alle Preisblätter aus store.json mit dem alten und dem neuen PDF-Leser und vergleicht den Text
import { readFileSync } from 'node:fs';
import { politeFetch, closeBrowser } from './lib/fetch.mjs';
import { pdfToText as neu } from './lib/text.mjs';
const { pdfToText: alt } = await import(process.argv[2]);
const urls = [...new Set(readFileSync(process.argv[3], 'utf8').match(/https?:\/\/[^"\\ ]+?\.pdf[^"\\ ]*/g))].sort();
let same = 0, other = 0, gone = 0;
for (const u of urls) {
  let buf;
  try { const r = await politeFetch(u, { retries: 1 }); if (!r.pdf) throw new Error(`Status ${r.status}`); buf = r.body; } catch (e) { gone++; console.log(`nicht da: ${u} (${e.message})`); continue; }
  try {
    const [a, b] = [await alt(buf), await neu(buf)];
    if (a === b) { same++; continue; }
    other++;
    const x = a.split('\n'), y = b.split('\n'), i = x.findIndex((l, k) => l !== y[k]);
    console.log(`ANDERS: ${u}\n   alt ${a.length} Zeichen, neu ${b.length}, ab Zeile ${i}:\n   - ${x[i]}\n   + ${y[i]}`);
  } catch (e) { other++; console.log(`FEHLER: ${u}: ${e.message}`); }
}
await closeBrowser();
console.log(`gleich ${same}, anders ${other}, nicht erreichbar ${gone}, zusammen ${urls.length}`);
