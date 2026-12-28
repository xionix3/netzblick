// Einmalig, zum Prüfen: alle Preisblätter aus store.json laden, mit je einem PDF-Leser lesen, Texte vergleichen
//   laden <store.json> <Ordner> | lesen <text.mjs> <Ordner> <ziel.json> | vergleichen <alt.json> <neu.json>
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
const [, , was, a, b, c] = process.argv;
if (was === 'laden') {
  const { politeFetch } = await import('./lib/fetch.mjs');
  mkdirSync(b, { recursive: true });
  const urls = [...new Set(readFileSync(a, 'utf8').match(/https?:\/\/[^"\\ ]+?\.pdf[^"\\ ]*/g))].sort();
  const list = {};
  for (const [i, u] of urls.entries()) {
    try { const r = await politeFetch(u, { retries: 1 }); if (!r.pdf) throw new Error(`Status ${r.status}`); writeFileSync(`${b}/${i}.pdf`, Buffer.from(r.body)); list[i] = u; } catch (e) { console.log(`nicht da: ${u} (${e.message})`); }
  }
  writeFileSync(`${b}/liste.json`, JSON.stringify(list));
} else if (was === 'lesen') {
  const { pdfToText } = await import(a);
  const out = {};
  for (const f of readdirSync(b).filter((x) => x.endsWith('.pdf'))) out[f] = await pdfToText(readFileSync(`${b}/${f}`)).catch((e) => `FEHLER ${e.message}`);
  writeFileSync(c, JSON.stringify(out));
} else {
  const [x, y] = [a, b].map((f) => JSON.parse(readFileSync(f, 'utf8'))), list = JSON.parse(readFileSync(c, 'utf8'));
  let same = 0, other = 0;
  for (const k of Object.keys(x)) {
    if (x[k] === y[k]) { same++; continue; }
    other++;
    const p = x[k].split('\n'), q = y[k].split('\n'), i = p.findIndex((l, n) => l !== q[n]), diff = p.filter((l, n) => l !== q[n]).length;
    console.log(`ANDERS: ${list[parseInt(k, 10)]}\n   alt ${x[k].length} Zeichen, neu ${y[k].length}, ${diff} von ${p.length} Zeilen, die erste (${i}):\n   - ${p[i]}\n   + ${q[i]}`);
  }
  console.log(`gleich ${same}, anders ${other}`);
}
