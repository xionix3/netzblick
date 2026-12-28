// Läuft Netzblick auf alten iPhones, Macs und Android-Geräten? Öffnet alle Seiten (Demo) in einem alten WebKit oder
// Chromium, importiert eine CSV- und eine Excel-Datei und meldet jeden Fehler. Die alten Browser stecken in den Abbildern
// von Playwright (alte-geraete.yml).
//   PLAYWRIGHT=<Ordner mit node_modules/playwright> node test/alte-geraete/pruefen.mjs webkit|chromium [www]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { PAGES, CSV, XLSX, loaded, lookAtPage } from './seiten.mjs';

const require = createRequire(`${process.env.PLAYWRIGHT || process.cwd()}/`);
const [kind = 'webkit', root = 'www'] = process.argv.slice(2);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = createServer((q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0]), file = join(root, path === '/' ? 'index.html' : path);
  if (!existsSync(file)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
  r.end(readFileSync(file));
});
await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
const base = `http://127.0.0.1:${server.address().port}/`;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

const browser = await require('playwright')[kind].launch();
console.log(`${kind} ${browser.version()}`);
const problems = [], shots = [];
async function open(name, url, steps = async () => {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-AT', timezoneId: 'Europe/Vienna' });
  const page = await context.newPage();
  const found = [];
  page.on('pageerror', (e) => found.push(`Fehler: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) found.push(`Konsole: ${m.text().slice(0, 300)}`); });
  await page.addInitScript(() => { window.__nbReportEndpoint = ''; });
  try {
    await page.goto(base + url);
    await wait(1500);
    await steps(page);
    for (let i = 0; i < 40 && !await page.evaluate(`(${loaded.toString()})()`); i++) await wait(300);
    found.push(...await page.evaluate(`(${lookAtPage.toString()})()`));
  } catch (e) { found.push(`Abbruch: ${String(e.message).split('\n')[0]}`); }
  shots.push((await page.screenshot({ type: 'jpeg', quality: 60 })).toString('base64'));
  console.log(`${found.length ? '✖' : '✔'} ${name}`);
  for (const f of [...new Set(found)]) { console.log(`    → ${f}`); problems.push(`${name}: ${f}`); }
  await context.close();
}

const tap = (page, css, text) => page.evaluate(([c, t]) => { [...document.querySelectorAll(c)].find((x) => x.textContent.includes(t)).click(); }, [css, text]);
await open('Start', '');
for (const id of PAGES) await open(id, `?demo=1&sel=all&page=${id}`);
await open('Import', '', async (page) => {
  await page.waitForSelector('#opPick:not([hidden]) .op', { timeout: 8000 });
  await tap(page, '#opList .op', 'Wiener Netze');
  await page.waitForSelector('#impBox:not([hidden])', { timeout: 5000 });
  await page.setInputFiles('#impFile', [{ name: 'Verbrauch.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) }, { name: 'Verbrauch.xlsx', mimeType: 'application/octet-stream', buffer: XLSX }]);
  await page.waitForSelector('.mode-card', { timeout: 15000 });
  await tap(page, '.mode-card', 'Ausführlich');
  await wait(1200);
  const text = await page.evaluate(() => document.body.innerText);
  if (!/kWh/.test(text)) throw new Error('nach dem Import sind keine Werte zu sehen');
});

// alle Bilder auf einem Blatt, klein genug fürs Protokoll
const sheet = await (await browser.newContext({ viewport: { width: 9 * 200, height: Math.ceil(shots.length / 9) * 433 } })).newPage();
await sheet.setContent(`<body style="margin:0;display:flex;flex-wrap:wrap;background:#888">${shots.map((x) => `<img width="196" height="425" style="margin:2px" src="data:image/jpeg;base64,${x}">`).join('')}</body>`);
await wait(500);
const image = (await sheet.screenshot({ type: 'jpeg', quality: 62 })).toString('base64');
if (process.env.BILD) console.log(`BILD-ANFANG\n${image.replace(/(.{160})/g, '$1\n')}\nBILD-ENDE`);
await browser.close();
server.close();
console.log(problems.length ? `\nFEHLER\n${problems.map((p) => `- ${p}`).join('\n')}` : `\nAlles in Ordnung: ${PAGES.length + 2} Ansichten ohne Fehler.`);
process.exit(problems.length ? 1 : 0);
