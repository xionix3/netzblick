// Erkundung (nur für die Entwicklung): Lieferanten-Seiten nach Tarifseiten und Preisblättern absuchen
// und roh speichern, damit sich die Leser offline schreiben lassen. Beachtet robots.txt, eine Abfrage je Sekunde je Host.
// Aufruf: node tarife/probe.mjs <ausgabe-ordner> [url …]
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { politeFetch, renderFetch, closeBrowser } from './lib/fetch.mjs';
import { htmlToText, pdfToText } from './lib/text.mjs';

const out = process.argv[2] || 'probe-out';
const args = process.argv.slice(3);
const start = args.length ? args : JSON.parse(await readFile(new URL('./start.json', import.meta.url), 'utf8')).sites;
const KEYWORDS = /tarif|preis|strom(?!netz)|produkt|privat|haushalt|floater|spot|dynamisch|fix|ökostrom|oekostrom|energie|angebot|pdf|download/i;
const SKIP = /\.(jpe?g|png|gif|svg|webp|mp4|zip|ics|css|js|woff2?)(\?|$)|mailto:|tel:|javascript:|\/(karriere|jobs|presse|news|blog|impressum|datenschutz|login|kontakt)\b/i;
const MAX_PAGES = Number(process.env.MAX_PAGES || 45);
const FULL = process.env.FULL === '1'; // ganzen Text ins Protokoll (für einzelne Adressen)
const FULL_PDF = process.env.FULL_PDF === '1'; // ganzen Text nur von PDFs (Preisblätter)
const LINKS = process.env.LINKS === '1'; // Links zu Preisblättern und Tarifseiten auflisten
const DEPTH = Number(process.env.DEPTH || 2);
const FOLLOW = process.env.FOLLOW ? new RegExp(process.env.FOLLOW, 'i') : null; // nur diesen Links folgen
const PRICE = /(ct|cent|eur|€)\s*(\/|je|pro)\s*(kwh|monat|jahr)|energiepreis|arbeitspreis|verbrauchspreis|grundpreis|grundpauschale|grundgebühr|aufschlag|preisblatt|gültig/i;

await mkdir(out, { recursive: true });
const index = [];
const logs = new Map();

/** Kurzfassung je Seite fürs Protokoll: Titel und Zeilen mit Preisen */
async function digest(r) {
  let text = '';
  try { text = r.pdf ? await pdfToText(r.body) : htmlToText(r.text); } catch (e) { return [`  (nicht lesbar: ${e.message})`]; }
  const title = r.pdf ? '' : ((/<title>([\s\S]*?)<\/title>/i.exec(r.text) || [])[1] || '').trim().slice(0, 120);
  const lines = text.split('\n');
  const hits = FULL || (FULL_PDF && r.pdf) ? lines : lines.filter((l) => PRICE.test(l)).slice(0, 60);
  const out = [`## ${r.url} [${r.pdf ? 'pdf' : 'html'}] ${title}`, ...hits.map((l) => `  ${l.slice(0, 300)}`)];
  // Rohes HTML durchsuchen (z. B. Diagrammdaten in Skripten): RAWGREP=Muster, je Treffer ±300 Zeichen
  if (process.env.RAWGREP && !r.pdf) {
    const re = new RegExp(process.env.RAWGREP, 'gi');
    let k = 0;
    for (const m of r.text.matchAll(re)) {
      if (k++ >= 12) break;
      out.push(`  RAW: ${r.text.slice(Math.max(0, m.index - 300), m.index + 300).replace(/\s+/g, ' ')}`);
    }
  }
  if (LINKS && !r.pdf) {
    const seen = new Set();
    for (const m of r.text.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const href = m[1].replace(/&amp;/g, '&');
      const label = htmlToText(m[2]).replace(/\s+/g, ' ').slice(0, 80);
      if (!/preisblatt|tarifblatt|preise|tarif|\.pdf|floater|spot|strom/i.test(href + ' ' + label) || seen.has(href)) continue;
      seen.add(href);
      out.push(`  -> ${href} „${label}“`);
    }
  }
  return out;
}

async function probeSite(site) {
  const log = [];
  const host = new URL(site).host;
  const dir = join(out, host.replace(/[^a-z0-9.-]/gi, '_'));
  await mkdir(dir, { recursive: true });
  const seen = new Set();
  const queue = [{ url: site, depth: 0 }];
  let n = 0;
  while (queue.length && n < MAX_PAGES) {
    const { url, depth } = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const render = process.env.RENDER === '1' && !/\.pdf(\?|$)/i.test(url);
    const r = await (render ? renderFetch(url) : politeFetch(url, { robots: process.env.ROBOTS !== '0' })).catch((e) => ({ error: e.message }));
    n++;
    if (r.error || !r.ok) { index.push({ site, url, status: r.status || null, error: r.error || null }); log.push(`!! ${url}: ${r.status || r.error}`); continue; }
    log.push(...(await digest(r)));
    const file = `${String(n).padStart(3, '0')}${r.pdf ? '.pdf' : '.html'}`;
    await writeFile(join(dir, file), r.pdf ? Buffer.from(r.body) : r.text);
    index.push({ site, url, file: join(dir, file), status: r.status, type: r.type, bytes: r.pdf ? r.body.byteLength : r.text.length });
    if (r.pdf || depth >= DEPTH) continue;
    // Links sammeln: gleiche Domain (auch Unterdomains), Stichwörter in Adresse oder Linktext
    const base = new URL(r.url);
    const root = base.host.split('.').slice(-2).join('.');
    for (const m of r.text.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      let u;
      try { u = new URL(m[1].replace(/&amp;/g, '&'), base); } catch { continue; }
      if (!/^https?:$/.test(u.protocol) || !u.host.endsWith(root) || SKIP.test(u.href)) continue;
      const label = m[2].replace(/<[^>]+>/g, ' ');
      if (!KEYWORDS.test(u.pathname) && !KEYWORDS.test(label)) continue;
      if (FOLLOW && !FOLLOW.test(u.href) && !FOLLOW.test(label)) continue;
      u.hash = '';
      if (!seen.has(u.href)) queue.push({ url: u.href, depth: depth + 1 });
    }
    // PDFs zuerst (Preisblätter)
    queue.sort((a, b) => (/\.pdf/i.test(b.url) ? 1 : 0) - (/\.pdf/i.test(a.url) ? 1 : 0));
  }
  logs.set(site, [`# ${host}: ${n} Seiten`, ...log]);
}

// mehrere Lieferanten gleichzeitig (je Host bleibt es bei einer Abfrage pro Sekunde)
const queue = [...start];
await Promise.all(Array.from({ length: Number(process.env.PARALLEL || 8) }, async () => {
  while (queue.length) await probeSite(queue.shift());
}));
await closeBrowser();
for (const site of start) console.log((logs.get(site) || [`# ${site}: –`]).join('\n'));
await writeFile(join(out, 'index.json'), JSON.stringify(index, null, 1));
