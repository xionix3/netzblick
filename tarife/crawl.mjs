// Tarif-Crawler: liest die Tarife aller Lieferanten (tarife/anbieter/*.mjs) und trägt sie mit Verlauf ein.
// Aufruf: node tarife/crawl.mjs <daten-ordner> [--only=id,id] [--date=JJJJ-MM-TT] [--pause=Sekunden bis zum zweiten Versuch]
// Schreibt <daten-ordner>/store.json (alles, auch für den nächsten Lauf), tarife.json (für die App) und status.json.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { politeFetch, renderFetch, closeBrowser } from './lib/fetch.mjs';
import { htmlToText, pdfToText } from './lib/text.mjs';
import { emptyStore, addObservations, publicView, iso } from './lib/store.mjs';
import { validate } from './lib/validate.mjs';
import { heimTarife, keineVerbindung, ladeHeim } from './lib/heim.mjs';
import { crawlFeedin, feedinPublic } from './einspeisung.mjs';

const dir = process.argv[2] || 'tarife-daten';
const opt = Object.fromEntries(process.argv.slice(3).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const today = opt.date || iso(Date.now());
const only = opt.only ? new Set(opt.only.split(',')) : null;

/** Alle Leser laden */
export async function loadAdapters() {
  const base = new URL('./anbieter/', import.meta.url);
  const files = (await readdir(base)).filter((f) => f.endsWith('.mjs') && !f.startsWith('_')).sort();
  const list = [];
  for (const f of files) list.push((await import(new URL(f, base))).default);
  return list;
}

/** Links einer Seite → [{href (absolut), label}] */
export function linksOf(html, base) {
  const out = [];
  const seen = new Set();
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try { u = new URL(m[1].replace(/&amp;/g, '&'), base).href; } catch { continue; }
    if (seen.has(u)) continue;
    seen.add(u);
    out.push({ href: u, label: htmlToText(m[2]).replace(/\s+/g, ' ').trim() });
  }
  return out;
}

async function toPage(r, url, extra = {}) {
  return r.pdf
    ? { url, finalUrl: r.url, pdf: true, html: null, text: await pdfToText(r.body), ...extra }
    : { url, finalUrl: r.url, pdf: false, html: r.text, text: htmlToText(r.text), ...extra };
}

/**
 * Quellen eines Lesers laden → [{url, text, html|null, pdf, label?, from?}]
 * Eine Quelle kann Links entdecken: {url, links: RegExp (auf Adresse oder Linktext), max} – dann kommen die
 * gefundenen Seiten (meist Preisblätter) dazu, mit label und from (Adresse der Übersicht).
 * Mit then: {links, max, …} geht es eine Stufe weiter: Übersicht → Produktseiten → Preisblätter (via = Produktseite).
 */
export async function loadPages(adapter, fetcher = null) {
  // Manche Lieferanten sperren in robots.txt alle Crawler, veröffentlichen ihre Preise aber für alle.
  // Für diese liest Netzblick trotzdem, selten (einmal am Tag), wenige Seiten, mit offenem User-Agent.
  const custom = !!fetcher;
  fetcher = fetcher || ((u) => politeFetch(u, { robots: !adapter.ignoreRobots, minGap: adapter.ignoreRobots ? 3000 : 1000 }));
  const pages = [];
  for (const src of adapter.sources) {
    const s = typeof src === 'string' ? { url: src } : src;
    const r = s.render && !custom ? await renderFetch(s.url) : await fetcher(s.url);
    if (!r.ok) {
      if (s.optional) continue;
      throw new Error(`${s.url}: ${r.status}`);
    }
    if (!s.linksOnly) pages.push(await toPage(r, s.url));
    if (s.links && !r.pdf) {
      const re = s.links instanceof RegExp ? s.links : new RegExp(s.links, 'i');
      const found = linksOf(r.text, r.url).filter((l) => re.test(l.href) || re.test(l.label)).slice(0, s.max || 12);
      for (const l of found) {
        // Zwei Stufen: die gefundene Seite ist selbst eine Übersicht (Produktseite), ihre Links sind die Preisblätter
        if (s.then) {
          const sub = { ...s.then, url: l.href, render: s.then.render ?? s.render, optional: true };
          pages.push(...(await loadPages({ ...adapter, sources: [sub] }, custom ? fetcher : null)).map((x) => ({ ...x, via: l.href })));
          continue;
        }
        const x = await fetcher(l.href).catch((e) => ({ ok: false, status: e.message }));
        if (x.ok) pages.push(await toPage(x, l.href, { label: l.label, from: s.url }));
        else console.log(`  · nicht geladen (${x.status}): ${l.href}`);
      }
    }
  }
  return pages;
}

/**
 * Einen Lieferanten lesen → {raw, pages, date}. Kommt bei „heim: true“ gar keine Verbindung zustande, gelten die Preise,
 * die der Webserver von netzblick.at gelesen hat, mit deren Datum (via: 'heim').
 */
export async function readSupplier(a, date, { load = loadPages, heim = ladeHeim } = {}) {
  try {
    const pages = await load(a);
    return { raw: await a.parse(pages, { date }), pages, date };
  } catch (e) {
    if (!a.heim || !keineVerbindung(e)) throw e;
    const h = heimTarife(await heim(), a, date);
    if (!h) throw new Error(`${e.message}; auf netzblick.at liegen auch keine Preise der letzten zwei Tage`, { cause: e });
    return { raw: h.tariffs, pages: [], date: h.date, via: 'heim' };
  }
}

/** Lohnt sich im selben Lauf ein zweiter Versuch? Bei jeder Störung ja, bei einer Absage (401, 403, 451, robots.txt) nein. */
export const nochmal = (fehler) => !!fehler && !/: (401|403|451|robots)$/.test(fehler);

/** Alle Lieferanten lesen, die mit einer Störung nach einer Pause noch einmal. lies(a) → Fehlertext oder null */
export async function alleLesen(adapters, lies, { pause = 300, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)) } = {}) {
  const offen = [];
  for (const a of adapters) if (nochmal(await lies(a))) offen.push(a);
  if (!offen.length || !(pause > 0)) return;
  console.log(`Zweiter Versuch in ${pause} Sekunden: ${offen.map((a) => a.name).join(', ')}`);
  await sleep(pause);
  for (const a of offen) await lies(a);
}

async function main() {
  await mkdir(dir, { recursive: true });
  let store;
  try { store = JSON.parse(await readFile(join(dir, 'store.json'), 'utf8')); } catch { store = emptyStore(); }
  const adapters = (await loadAdapters()).filter((a) => !only || only.has(a.id));
  const status = { date: today, ok: 0, failed: 0, suppliers: {} };
  // Bei Teil-Läufen (--only) bleibt der Stand der übrigen Lieferanten erhalten
  if (only) {
    try { status.suppliers = JSON.parse(await readFile(join(dir, 'status.json'), 'utf8')).suppliers || {}; } catch { /* erster Lauf */ }
    for (const id of only) delete status.suppliers[id];
  }
  const lies = async (a) => {
    store.suppliers[a.id] = { id: a.id, name: a.name, web: a.web, areas: a.areas ?? null, ...(store.suppliers[a.id] ? { lastOk: store.suppliers[a.id].lastOk } : {}) };
    try {
      const { raw, pages, date, via } = await readSupplier(a, today);
      for (const p of pages) console.log(`  · ${p.pdf ? 'PDF ' : ''}${p.url.slice(0, 150)} (${p.text.length} Zeichen)`);
      const { tariffs, problems } = validate(raw, a);
      if (!tariffs.length) throw new Error(`keine Tarife erkannt${problems.length ? `: ${problems.join('; ')}` : ''}`);
      // Beobachtungen mit eigenem Datum (archivierte Preisblätter auf der Seite des Lieferanten) zuerst
      const dated = tariffs.filter((t) => t.asOf && t.asOf < today);
      for (const t of dated.sort((x, y) => (x.asOf < y.asOf ? -1 : 1))) addObservations(store, a, [{ ...t, src: t.src || pages[0].url }], t.asOf, { source: 'archive' });
      const now = tariffs.filter((t) => !(t.asOf && t.asOf < today));
      addObservations(store, a, now.map((t) => ({ ...t, src: t.src || pages[0].url })), date, { complete: true, keep: new Set(dated.map((t) => t.name)) });
      for (const t of dated) if (t.ended) { const x = Object.values(store.tariffs).find((y) => y.supplier === a.id && y.name === t.name); if (x && !now.some((n) => n.name === t.name)) x.ended = t.ended; }
      store.suppliers[a.id].lastOk = date;
      status.suppliers[a.id] = { ok: true, tariffs: tariffs.length, problems, ...(via ? { via } : {}) };
      console.log(`✔ ${a.name}: ${tariffs.length} Tarife${problems.length ? ` (${problems.length} verworfen)` : ''}${via ? ` (keine Verbindung, Preise von netzblick.at, gelesen am ${date})` : ''}`);
      return null;
    } catch (e) {
      status.suppliers[a.id] = { ok: false, error: String(e && e.message ? e.message : e).slice(0, 300) };
      console.log(`✖ ${a.name}: ${status.suppliers[a.id].error}`);
      return status.suppliers[a.id].error;
    }
  };
  // Ein Reparatur-Lauf (--only) meldet gleich, was er sieht
  await alleLesen(adapters, lies, { pause: opt.pause != null ? Number(opt.pause) : only ? 0 : 300 });
  status.ok = adapters.filter((a) => status.suppliers[a.id].ok).length;
  status.failed = adapters.length - status.ok;
  // Einspeisetarife: Marktwerte (OeMAG, Referenzmarktwert, ÖSPI) und Angebote der Abnehmer
  if (!only || only.has('einspeisung')) {
    try { status.feedin = await crawlFeedin(store, today, (a) => loadPages(a)); } catch (e) { status.feedin = { error: String(e.message || e).slice(0, 300) }; console.log(`✖ Einspeisung: ${status.feedin.error}`); }
  } else {
    try { const old = JSON.parse(await readFile(join(dir, 'status.json'), 'utf8')); if (old.feedin) status.feedin = old.feedin; } catch { /* erster Lauf */ }
  }
  store.updated = new Date().toISOString();
  await writeFile(join(dir, 'store.json'), JSON.stringify(store, null, 1));
  const pub = publicView(store);
  if (store.feedin) pub.feedin = feedinPublic(store.feedin);
  await writeFile(join(dir, 'tarife.json'), JSON.stringify(pub));
  const run = { ok: status.ok, failed: status.failed };
  if (only) { status.ok = Object.values(status.suppliers).filter((x) => x.ok).length; status.failed = Object.values(status.suppliers).filter((x) => !x.ok).length; }
  await writeFile(join(dir, 'status.json'), JSON.stringify(status, null, 1));
  await closeBrowser();
  console.log(`${run.ok} Lieferanten gelesen, ${run.failed} fehlgeschlagen`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
