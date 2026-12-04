// Verlauf aus dem Webarchiv (Internet Archive, Wayback Machine): alte Stände der Tarifseiten und Preisblätter
// mit denselben Lesern auswerten. Langsam und höflich (eine Abfrage je 1,5 s), daher nur auf Anforderung.
// Aufruf: node tarife/archive.mjs <daten-ordner> [--only=id,id] [--since=2019] [--max=40] [--wayback=0]
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { politeFetch } from './lib/fetch.mjs';
import { htmlToText, pdfToText } from './lib/text.mjs';
import { emptyStore, addObservations, publicView, endStale } from './lib/store.mjs';
import { validate } from './lib/validate.mjs';
import { loadAdapters } from './crawl.mjs';
import { feedinPublic } from './einspeisung.mjs';

const dir = process.argv[2] || 'tarife-daten';
const opt = Object.fromEntries(process.argv.slice(3).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const only = opt.only ? new Set(opt.only.split(',')) : null;
const since = opt.since || '2019';
const maxSnaps = Number(opt.max || 40);

/** Schnappschüsse mit geändertem Inhalt (collapse=digest) → [{ts, url}] */
async function snapshots(url) {
  const q = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(url)}&output=json&fl=timestamp,original,statuscode,digest&filter=statuscode:200&collapse=digest&from=${since}`;
  const r = await politeFetch(q, { minGap: 1500, timeout: 60000 });
  if (!r.ok) return [];
  let rows;
  try { rows = JSON.parse(r.text); } catch { return []; }
  return rows.slice(1).map(([ts, original]) => ({ ts, url: original }));
}

/** gleichmäßig ausdünnen: höchstens n, erster und letzter bleiben */
function thin(list, n) {
  if (list.length <= n) return list;
  const out = [];
  for (let i = 0; i < n; i++) out.push(list[Math.round((i * (list.length - 1)) / (n - 1))]);
  return [...new Map(out.map((x) => [x.ts, x])).values()];
}

const tsDate = (ts) => `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;

async function main() {
  let store;
  try { store = JSON.parse(await readFile(join(dir, 'store.json'), 'utf8')); } catch { store = emptyStore(); }
  const adapters = (await loadAdapters()).filter((a) => (!only || only.has(a.id)) && (a.archive !== false || a.history));
  for (const a of adapters) {
    // Webarchiv-Adressen: eigene Liste (ältere Seiten) oder die heutigen Quellen; alle Quellen eines Lesers
    // werden je Schnappschuss-Datum zusammen ausgewertet, fehlende mit dem nächstälteren Stand ergänzt
    const urls = opt.wayback === '0' || a.archive === false ? [] : (a.archiveSources || a.sources).map((s) => (typeof s === 'string' ? s : s.url));
    let added = 0;
    for (const url of urls) {
      const snaps = thin(await snapshots(url), maxSnaps);
      for (const s of snaps) {
        try {
          const r = await politeFetch(`https://web.archive.org/web/${s.ts}id_/${s.url}`, { minGap: 1500, timeout: 60000 });
          if (!r.ok) continue;
          const page = r.pdf ? { url, pdf: true, html: null, text: await pdfToText(r.body) } : { url, pdf: false, html: r.text, text: htmlToText(r.text) };
          const date = tsDate(s.ts);
          const raw = await a.parse([page], { date, archive: true, partial: urls.length > 1 });
          const { tariffs } = validate(raw, a);
          if (!tariffs.length) continue;
          const src = `https://web.archive.org/web/${s.ts}/${s.url}`;
          // Beobachtungen mit eigenem Stichtag (z. B. Monatspreise aus einem Diagramm) an ihrem Tag eintragen
          const dated = tariffs.filter((t) => t.asOf && t.asOf < date).sort((x, y) => (x.asOf < y.asOf ? -1 : 1));
          for (const t of dated) addObservations(store, a, [{ ...t, src }], t.asOf, { source: 'archive' });
          addObservations(store, a, tariffs.filter((t) => !(t.asOf && t.asOf < date)).map((t) => ({ ...t, src })), date, { source: 'archive' });
          added += tariffs.length;
        } catch { /* alter Stand nicht lesbar */ }
      }
    }
    // eigene Verlaufsquelle des Lieferanten (Preisblätter mit Stichtag)
    if (a.history) {
      try {
        const obs = await a.history((u) => politeFetch(u, { robots: !a.ignoreRobots, minGap: 3000, timeout: 60000 }), { since: `${since}-01-01`, pdfToText, htmlToText });
        const { tariffs } = validate(obs, a);
        for (const t of tariffs.sort((x, y) => (x.asOf < y.asOf ? -1 : 1))) addObservations(store, a, [t], t.asOf, { source: 'archive' });
        added += tariffs.length;
      } catch (e) { console.log(`${a.name}: Verlauf nicht lesbar (${e.message})`); }
    }
    endStale(store, a.id);
    console.log(`${a.name}: ${added} Beobachtungen aus dem Webarchiv und eigenen Preisblättern`);
    await writeFile(join(dir, 'store.json'), JSON.stringify(store, null, 1));
  }
  store.updated = new Date().toISOString();
  await writeFile(join(dir, 'store.json'), JSON.stringify(store, null, 1));
  const pub = publicView(store);
  if (store.feedin) pub.feedin = feedinPublic(store.feedin);
  await writeFile(join(dir, 'tarife.json'), JSON.stringify(pub));
}

main().catch((e) => { console.error(e); process.exit(1); });
