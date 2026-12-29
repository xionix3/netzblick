// End-to-End-Test der Oberfläche im Handyformat (Demo-Daten, echter Chrome).
//   npm run test:e2e          → prüft alle Ansichten
//   npm run screenshots       → zusätzlich Bilder nach docs/screenshots/
//   HEUTE=2027-02-03 npm run test:e2e  → mit einem anderen Datum (findet, was nur im laufenden Jahr stimmt)
// Voraussetzung: vorher `npm run build`. Chrome wird automatisch gesucht (oder CHROME_PATH setzen).
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { GRID_BY_AREA, LEVIES, VAT } from '../../src/netzdaten.js';
import { num } from '../../src/format.js';
import { PAGES, loaded, lookAtPage } from '../alte-geraete/seiten.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const www = resolve(root, 'www');
const shotDir = resolve(root, 'docs/screenshots');
const takeShots = process.argv.includes('--screenshots');
const inCI = !!process.env.CI;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chrome) {
  const msg = 'Kein Chrome gefunden (CHROME_PATH setzen).';
  if (inCI) { console.error(msg); process.exit(1); }
  console.log(msg + ' E2E-Test übersprungen.');
  process.exit(0);
}
if (!existsSync(resolve(www, 'index.html'))) {
  console.error('www/ fehlt – zuerst `npm run build` ausführen.');
  process.exit(1);
}

/* ---------- kleiner statischer Webserver für www/ ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = resolve(www, '.' + (path === '/' ? '/index.html' : path));
  if (!file.startsWith(www)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

/* ---------- Test-Helfer ---------- */
// ohne Zwischenspeicher für „Zurück“, wie in der Web-Ansicht von Android
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-gpu', '--disable-features=BackForwardCache'] });
// Uhr verstellen, hier und in jeder Seite
const shiftClock = (day) => {
  const Real = Date;
  const off = new Real(`${day}T12:00:00`).getTime() - Real.now();
  globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } };
};
if (process.env.HEUTE) shiftClock(process.env.HEUTE);
// Zwischen Zahl und Einheit steht ein Leerzeichen, das nicht umbricht (glue in src/ui.js). Beim Lesen zählt es wie jedes andere.
const plainSpaces = () => {
  for (const [proto, key] of [[HTMLElement.prototype, 'innerText'], [Node.prototype, 'textContent']]) {
    const d = Object.getOwnPropertyDescriptor(proto, key);
    Object.defineProperty(proto, key, { ...d, get() { const v = d.get.call(this); return typeof v === 'string' ? v.replace(/\u00a0/g, ' ').replace(/\u2060/g, '') : v; } });
  }
};
const openPage = browser.newPage.bind(browser);
browser.newPage = async () => {
  const page = await openPage();
  await page.evaluateOnNewDocument(plainSpaces);
  if (process.env.HEUTE) await page.evaluateOnNewDocument(shiftClock, process.env.HEUTE);
  return page;
};
// Preise des laufenden Jahres, so wie die App sie anzeigt (brutto)
const THIS_YEAR = Math.min(new Date().getFullYear(), Math.max(...Object.keys(LEVIES).map(Number)));
const ctGross = (net) => `${num(net * (1 + VAT), 2)} ct`;
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function scenario(name, { query = '', theme = 'light', viewport, sat, actions, checks, shot }) {
  const page = await browser.newPage();
  // kein Test darf die echte Gegenstelle für Berichte erreichen: '' = keine Gegenstelle, bis ein Test eine setzt
  await page.evaluateOnNewDocument(() => { if (typeof window.__nbReportEndpoint !== 'string') window.__nbReportEndpoint = ''; });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulateTimezone('Europe/Vienna');
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...viewport });
  const started = Date.now();
  try {
    await page.goto(base + '?demo=1' + query, { waitUntil: 'networkidle0' });
    if (sat) await page.evaluate((v) => document.documentElement.style.setProperty('--safe-area-inset-top', v + 'px'), sat);
    await page.waitForFunction(() => document.querySelector('#heroValue')?.textContent.trim().length > 0 && !document.body.classList.contains('is-loading'), { timeout: 20000 });
    if (actions) await actions(page);
    await sleep(600);
    const state = await page.evaluate(() => ({
      hero: document.querySelector('#heroValue')?.textContent.trim(),
      title: document.querySelector('#periodTitle')?.textContent.trim(),
      canvases: document.querySelectorAll('canvas').length,
      kpis: document.querySelectorAll('.kpi').length,
      tableRows: document.querySelectorAll('#tableWrap tbody tr').length,
      banner: document.querySelector('#banner')?.hidden === false ? document.querySelector('#banner').textContent : null,
      sheetOpen: document.querySelector('#sheet')?.hidden === false,
      text: document.body.innerText,
    }));
    const problems = [];
    if (errors.length) problems.push('Konsolenfehler: ' + errors.join(' | '));
    if (!state.hero || state.hero === '–') problems.push('keine Summe angezeigt');
    if (state.banner) problems.push('Fehlermeldung: ' + state.banner);
    if (/\bnull\b|undefined|NaN/.test(state.text)) { const m = /\bnull\b|undefined|NaN/.exec(state.text); problems.push(`„null/undefined/NaN“ im sichtbaren Text: …${state.text.slice(Math.max(0, m.index - 80), m.index + 40).replace(/\n+/g, ' / ')}…`); }
    if (checks) problems.push(...(await checks(state, page)).filter(Boolean));
    if (takeShots && shot) {
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: resolve(shotDir, shot + '.png'), fullPage: false });
    }
    results.push({ name, ok: problems.length === 0, problems, ms: Date.now() - started });
  } catch (e) {
    results.push({ name, ok: false, problems: [e.message], ms: Date.now() - started });
  } finally {
    await page.close();
  }
}

const MP1 = 'AT0090000000000000000000000012345';
const expect = (cond, msg) => (cond ? null : msg);

/* ---------- Szenarien ---------- */
// Nur einzelne Szenarien: ONLY="Tooltip|Hinweise" node test/e2e/smoke.mjs
const ONLY = process.env.ONLY ? process.env.ONLY.split('|') : null;
const runScenario = scenario;
scenario = (name, opts) => (ONLY && !ONLY.some((x) => name.includes(x)) ? null : runScenario(name, opts));

// Vormonat: am Monatsanfang hat der laufende Monat zu wenige Tage für Teppich und Analyse
const PREV_MONTH = (() => { const d = new Date(); const m = new Date(d.getFullYear(), d.getMonth() - 1, 15); return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-15`; })();

await scenario('Ratgeber: Hinweise auf der Startseite, ausblenden', {
  query: `&period=month&date=${PREV_MONTH}&sel=all`,
  actions: async (page) => {
    await page.waitForSelector('#ratgeber .tip', { timeout: 40000 });
    const titles = await page.$$eval('#ratgeber .tip-title', (x) => x.map((e) => e.textContent));
    if (!titles.some((t) => /W laufen rund um die Uhr|Tarifwechsel spart|kostet Leistung|PV-Anlage|dynamischer Tarif/.test(t))) throw new Error(`unerwartete Hinweise: ${titles.join(' | ')}`);
    const first = titles[0];
    await page.evaluate(() => document.querySelector('#ratgeber .tip .btn--ghost').click());
    await page.waitForFunction((t) => ![...document.querySelectorAll('#ratgeber .tip-title')].some((e) => e.textContent === t), {}, first);
  },
  checks: () => [],
});

await scenario('Geist: Sparcheck durchklicken, Chat mit Daten', {
  query: `&period=month&date=${PREV_MONTH}&sel=all`,
  actions: async (page) => {
    await page.waitForSelector('#ratgeber .helper-actions', { timeout: 40000 });
    // ersten Start: Angebot schließen, falls offen
    const later = await page.$$eval('.sheet button', (b) => b.findIndex((x) => x.textContent === 'Später'));
    if (later >= 0) await page.evaluate((i) => document.querySelectorAll('.sheet button')[i].click(), later);
    await page.evaluate(() => [...document.querySelectorAll('#ratgeber button')].find((b) => b.textContent === 'Sparcheck starten').click());
    await page.waitForFunction(() => /Schritt 1 von 7/.test(document.body.innerText), { timeout: 20000 });
    for (let i = 0; i < 6; i++) await page.evaluate(() => [...document.querySelectorAll('.sheet button')].find((b) => b.textContent === 'Weiter').click());
    await page.waitForFunction(() => /Deine Vorschläge/.test(document.body.innerText));
    await page.evaluate(() => [...document.querySelectorAll('.sheet button')].find((b) => b.textContent === 'Fertig').click());
    await page.evaluate(() => [...document.querySelectorAll('#ratgeber button')].find((b) => b.textContent === 'Frag den Geist').click());
    await page.waitForSelector('.chat-chips .chip');
    await page.evaluate(() => [...document.querySelectorAll('.chat-chips .chip')].find((b) => /letzten Monat verbraucht/.test(b.textContent)).click());
    await page.waitForFunction(() => /kWh verbraucht/.test(document.querySelector('.chat-log').innerText), { timeout: 20000 });
    await page.type('.chat-input .input', 'Wann war meine höchste Spitze letzte Woche?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /höchste Viertelstunde|keine Viertelstundenwerte/.test(document.querySelector('.chat-log').innerText), { timeout: 20000 });
  },
  checks: () => [],
});

await scenario('Monat, alle Zählpunkte (gestapelt)', {
  query: `&period=month&date=${PREV_MONTH}&price=14.9&sel=all`,
  shot: 'monat',
  checks: (s) => [
    expect(s.canvases >= 4, `zu wenige Diagramme (${s.canvases})`),
    expect(s.kpis >= 4, 'Kennzahlen fehlen'),
    expect(s.tableRows > 0, 'Wertetabelle leer'),
    expect(/Lastgang|Wann Strom gebraucht wird/.test(s.text), 'Lastgang-Teppich fehlt'),
  ],
});
await scenario('Tag, ein Zählpunkt, mit Zählerstand', {
  query: `&period=day&date=2026-10-07&sel=${MP1}`,
  shot: 'tag',
  checks: async (s, page) => [
    expect(s.title.includes('Okt 2026'), `falscher Titel: ${s.title}`),
    expect(s.tableRows === 24, `Tag sollte 24 Stundenzeilen haben, hat ${s.tableRows}`),
    expect(await page.$eval('#readingBox', (el) => !el.hidden), 'Zählerstand fehlt'),
  ],
});
await scenario('Woche', { query: '&period=week&date=2026-10-05', checks: (s) => [expect(s.title.startsWith('KW 41'), `falscher Titel: ${s.title}`)] });
await scenario('Jahr im Dunkelmodus mit Kalender', {
  query: '&period=year&date=2025-06-01&theme=dark&price=14.9',
  theme: 'dark',
  shot: 'jahr-dunkel',
  checks: (s) => [expect(/Tage im Jahr/.test(s.text), 'Jahreskalender fehlt'), expect(s.tableRows === 12, `12 Monatszeilen erwartet, ${s.tableRows}`)],
});
await scenario('Gesamt mit Jahresvergleich', {
  query: '&period=total',
  checks: (s) => [expect(/Jahre im Vergleich/.test(s.text), 'Jahresvergleich fehlt'), expect(/2019/.test(s.title), `Titel sollte bei 2019 beginnen: ${s.title}`)],
});
await scenario('Filter: nur Wochenende, nachts', {
  query: `&period=month&date=2026-10-01&sel=${MP1}`,
  shot: 'filter',
  actions: async (page) => {
    await page.click('#chips .chip:nth-child(2)'); // „Filtern“
    await sleep(300);
    await page.evaluate(() => {
      const chips = [...document.querySelectorAll('#sheetBody .chip')];
      chips.find((c) => c.textContent.includes('Wochenende')).click();
      chips.find((c) => c.textContent.includes('Nachts')).click();
    });
    await sleep(200);
    await page.click('#sheetBody .btn--primary');
    await sleep(500);
  },
  checks: (s) => [
    expect(/Wochenende/.test(s.text) && /22–6 Uhr/.test(s.text), 'Filter-Chips fehlen'),
    expect(/gefiltert/.test(s.text), 'Hinweis „gefiltert“ fehlt'),
  ],
});
await scenario('Zeitraum wechseln (Pfeil zurück)', {
  query: '&period=month&date=2026-10-01',
  actions: async (page) => { await page.click('#prevBtn'); await page.waitForFunction(() => !document.body.classList.contains('is-loading')); },
  checks: (s) => [expect(s.title === 'September 2026', `nach „zurück“ falscher Titel: ${s.title}`)],
});
const openMenuItem = async (page, id) => {
  if (await page.$eval('.menu-btn', (b) => getComputedStyle(b).display !== 'none')) {
    await page.click('#pageUsage:not([hidden]) .menu-btn, #pageOther:not([hidden]) .menu-btn');
    await sleep(350);
  }
  await page.click(`.nav-item[data-nav="${id}"]`);
  await sleep(400);
};
const waitText = (page, re, timeout = 8000) => page.waitForFunction((src) => new RegExp(src).test(document.body.innerText), { timeout }, re.source);

await scenario('Hohe Statusleiste: Kopfzeile mit Menü bleibt sichtbar', {
  query: '&period=month&sel=all',
  theme: 'dark',
  sat: 48,
  checks: async (s, page) => {
    const g = await page.evaluate(async () => {
      const at = (el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); };
      const name = document.querySelector('#meterName');
      const menu = document.querySelector('#pageUsage .menu-btn');
      const free = { name: document.querySelector('#meterBtn').contains(at(name)), menu: menu.contains(at(menu)) };
      window.scrollTo(0, 600);
      await new Promise((r) => setTimeout(r, 200));
      const c = document.querySelector('#controls').getBoundingClientRect();
      return { ...free, stuckTop: Math.round(c.top) };
    });
    return [
      expect(g.name, 'Zählpunkt-Name ist verdeckt'),
      expect(g.menu, 'Menü-Knopf ist verdeckt'),
      expect(g.stuckTop === 48, `Steuerung klebt nicht unter der Statusleiste (${g.stuckTop})`),
    ];
  },
});
await scenario('Frag den Geist: Menüpunkt, Gespräch gespeichert, Knopf unten rechts', {
  query: '&period=month&sel=all',
  actions: async (page) => {
    await page.waitForSelector('#geistFab', { timeout: 20000 });
    await openMenuItem(page, 'geist');
    await page.waitForSelector('#pageBody .chat-input .input');
    await page.type('#pageBody .chat-input .input', 'Wie viel habe ich im Oktober verbraucht?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /kWh verbraucht/.test(document.querySelector('#pageBody .chat-log').innerText), { timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll('#pageBody .geist-item').length > 0 && /Fragen?/.test(document.querySelector('#pageBody .geist-list').innerText), { timeout: 5000 });
  },
  checks: () => [],
});

await scenario('Geist hält sich zurück: keine Erklärung von selbst, auf Tippen unten, auf Wunsch oben, Rundgang einmal', {
  query: '&page=savings&price=19.9',
  checks: async (s, page) => {
    const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('nb.settings') || '{}'));
    const boxText = () => page.evaluate(() => document.querySelector('#pageBody .helper-box')?.innerText || null);
    const ready = () => page.waitForFunction(() => /Grundlast/.test(document.getElementById('pageBody').innerText), { timeout: 30000 });
    // Einstellungen vor dem Start der App ändern (die laufende App würde sie sonst mit ihrem Stand überschreiben)
    const reloadWith = async (obj = {}) => {
      const { identifier } = await page.evaluateOnNewDocument((o) => {
        const st = JSON.parse(localStorage.getItem('nb.settings') || '{}');
        for (const [k, v] of Object.entries(o)) { if (v === null) delete st[k]; else st[k] = v; }
        localStorage.setItem('nb.settings', JSON.stringify(st));
      }, obj);
      await page.goto(`${base}?demo=1&page=savings&price=19.9`, { waitUntil: 'networkidle0' });
      await page.removeScriptToEvaluateOnNewDocument(identifier);
      await ready();
    };
    const clickIn = (sel, text) => page.evaluate((q, t) => { const b = [...document.querySelectorAll(q)].find((x) => x.textContent === t); if (b) b.click(); return !!b; }, sel, text);
    // sauberer Anfang, falls ein früheres Szenario etwas hinterlassen hat
    await reloadWith({ helferPages: null, helferIntro: null, helferClosed: null, geistFab: null });
    const quiet = await boxText();

    // unten auf den Geist tippen: er erklärt die Seite, mit dem nächsten Schritt
    await page.waitForSelector('#geistFab', { timeout: 20000 });
    await page.evaluate(() => document.getElementById('geistFab').click());
    await page.waitForSelector('.sheet .chat-log .chat-msg--geist', { timeout: 8000 });
    const said = await page.evaluate(() => document.querySelector('.sheet .chat-log').innerText);
    if (process.env.SHOTS) { await sleep(500); await page.screenshot({ path: `${process.env.SHOTS}/geist-tipp.png` }); }
    const last = await page.evaluate(() => [...document.querySelectorAll('.sheet .chat-log .chat-msg')].pop().innerText);
    const hasNext = await clickIn('.sheet .chat-log button', 'Lohnt sich PV?');
    if (hasNext) await page.waitForFunction(() => document.querySelector('#pageTitle').textContent === 'PV-Rechner', { timeout: 8000 });
    const pvQuiet = await boxText();
    await page.waitForFunction(() => document.getElementById('scrim').hidden && !document.querySelector('.sheet:not([hidden]) .chat-log'), { timeout: 8000 });
    await sleep(400);

    // auf Wunsch: in den Einstellungen einschalten, dann steht die Erklärung oben, bis „Verstanden“
    await openMenuItem(page, 'settings');
    await page.waitForSelector('#pageBody .settings .check-row', { timeout: 8000 });
    const toggled = await page.evaluate(() => {
      const row = [...document.querySelectorAll('#pageBody .settings .check-row')].find((r) => /Erklärung vom Geist oben auf jeder Seite/.test(r.textContent));
      if (!row) return null;
      const before = row.querySelector('input').checked;
      row.querySelector('input').click();
      return { before, after: row.querySelector('input').checked };
    });
    await openMenuItem(page, 'savings');
    await ready();
    const wish = await boxText();
    const okThere = await clickIn('#pageBody .helper-box button', 'Verstanden');
    const afterOk = await boxText();
    await openMenuItem(page, 'costs');
    await page.waitForFunction(() => document.querySelector('#pageTitle').textContent === 'Kosten', { timeout: 8000 });
    const wishCosts = await boxText();
    await openMenuItem(page, 'savings');
    await ready();
    const afterOkBack = await boxText();

    // Rundgang nach neuer Installation: einmal je Seite, abwählbar
    await reloadWith({ helferPages: null, helferIntro: true, helferClosed: null });
    const tour = await boxText();
    await reloadWith();
    const tourAgain = await boxText();
    await reloadWith({ helferClosed: null });
    const offThere = await clickIn('#pageBody .helper-box button', 'Keine Erklärungen mehr');
    const st = await settings();
    await reloadWith({ helferClosed: null });
    const off = await boxText();
    await reloadWith({ helferIntro: null, helferClosed: null, helferPages: null });
    return [
      expect(quiet === null, `Erklärung erscheint von selbst: ${quiet}`),
      expect(/Grundlast, Spitzen und der Vergleich mit allen Tarifen/.test(last), `Geist erklärt die Seite nicht, letzte Nachricht: ${last.slice(0, 200)}`),
      expect(hasNext, `nächster Schritt fehlt: ${said.slice(0, 300)}`),
      expect(pvQuiet === null, 'Erklärung auf der nächsten Seite von selbst'),
      expect(toggled && toggled.before === false && toggled.after === true, `Einstellung fehlt oder ist nicht aus: ${JSON.stringify(toggled)}`),
      expect(wish && /Grundlast, Spitzen/.test(wish) && okThere && !/Keine Erklärungen mehr/.test(wish), `auf Wunsch: Erklärung fehlt: ${wish}`),
      expect(wishCosts && /Was dein Strom gekostet hat/.test(wishCosts), `auf Wunsch: Erklärung auf „Kosten“ fehlt: ${wishCosts}`),
      expect(afterOk === null && afterOkBack === null, '„Verstanden“ blendet nicht dauerhaft aus'),
      expect(tour && /Keine Erklärungen mehr/.test(tour), `Rundgang: Erklärung fehlt: ${tour}`),
      expect(tourAgain === null, 'Rundgang zeigt die Erklärung ein zweites Mal'),
      expect(offThere && st.helferIntro === false && off === null, `„Keine Erklärungen mehr“ wirkt nicht (${offThere}, ${st.helferIntro}, ${off})`),
    ];
  },
});

await scenario('Ersteinrichtung: Ansicht wählen, Rundgang mit dem Geist abwählbar', {
  query: '&erststart=1&period=month',
  checks: async (s, page) => {
    const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('nb.settings') || '{}'));
    const boxText = () => page.evaluate(() => document.querySelector('#pageBody .helper-box')?.innerText || null);
    const sheet = async () => { await page.waitForFunction(() => /Wie viel möchtest du sehen\?/.test(document.body.innerText) && document.querySelector('.mode-intro input'), { timeout: 20000 }); await sleep(300); };
    await sheet();
    const text = await page.evaluate(() => document.querySelector('.mode-choice').innerText);
    const checked = await page.evaluate(() => document.querySelector('.mode-intro input').checked);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ersteinrichtung.png` });
    await page.evaluate(() => [...document.querySelectorAll('.mode-card')].find((b) => /Ausführlich/.test(b.textContent)).click());
    await sleep(500);
    await openMenuItem(page, 'costs');
    await page.waitForFunction(() => document.querySelector('#pageTitle').textContent === 'Kosten', { timeout: 8000 });
    const tour = await boxText();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rundgang.png` });
    // zweiter Durchgang: Häkchen weg, dann erklärt der Geist nichts von selbst
    await page.goto(`${base}?demo=1&erststart=1&period=month`, { waitUntil: 'networkidle0' });
    await sheet();
    await page.evaluate(() => document.querySelector('.mode-intro input').click());
    const st = await settings();
    await page.evaluate(() => [...document.querySelectorAll('.mode-card')].find((b) => /Ausführlich/.test(b.textContent)).click());
    await sleep(500);
    await openMenuItem(page, 'costs');
    await page.waitForFunction(() => document.querySelector('#pageTitle').textContent === 'Kosten', { timeout: 8000 });
    const none = await boxText();
    // aufräumen für die nächsten Szenarien
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.helferIntro; delete x.helferClosed; localStorage.setItem('nb.settings', JSON.stringify(x)); });
    return [
      expect(/Der Geist erklärt jede Seite kurz, wenn du sie zum ersten Mal öffnest/.test(text) && checked === true, `Rundgang wird nicht angeboten: ${text.slice(-200)}`),
      expect(tour && /Was dein Strom gekostet hat/.test(tour) && /Keine Erklärungen mehr/.test(tour), `Rundgang: Erklärung fehlt: ${tour}`),
      expect(st.helferIntro === false && none === null, `abgewählter Rundgang zeigt trotzdem Erklärungen (${st.helferIntro}): ${none}`),
    ];
  },
});

await scenario('Menü: Einstellungen und Zählpunktwahl öffnen', {
  query: '&period=month',
  actions: async (page) => {
    await openMenuItem(page, 'settings');
    await page.waitForFunction(() => document.querySelector('#pageTitle').textContent === 'Einstellungen' && document.querySelector('#pageBody .settings'), { timeout: 8000 });
    await openMenuItem(page, 'usage');
    await page.click('#meterBtn');
    await sleep(300);
  },
  checks: (s) => [expect(s.sheetOpen, 'Zählpunkt-Auswahl nicht geöffnet'), expect(/Alle auswählen/.test(s.text) && /nur dieser/.test(s.text), 'Mehrfachauswahl fehlt')],
});
await scenario('Mehrfachauswahl: Zählpunkt in der Legende abwählen', {
  query: '&period=month&date=2026-10-01&sel=all',
  shot: 'auswahl',
  actions: async (page) => {
    const before = await page.$eval('#heroValue', (el) => el.textContent);
    await page.evaluate(() => document.querySelectorAll('#mainLegend .lg--btn')[1].click());
    await page.waitForFunction((b) => !document.body.classList.contains('is-loading') && document.querySelector('#heroValue').textContent !== b, { timeout: 10000 }, before);
  },
  checks: async (s, page) => [
    expect(/1 von 2 Zählpunkten/.test(s.text), 'Hinweis-Chip zur Auswahl fehlt'),
    expect(await page.$eval('#meterName', (el) => el.textContent.startsWith('AT0090…')), 'Zählpunkt heißt nicht nach seiner Nummer'),
    expect(await page.$$eval('#mainLegend .lg--btn.is-off', (l) => l.length === 1), 'abgewählter Zählpunkt nicht markiert'),
  ],
});
await scenario('Diagrammart: Linien und Kreis', {
  query: '&period=month&date=2026-10-01&sel=all',
  shot: 'kreis',
  actions: async (page) => {
    await page.click('#typeSeg button[aria-label="Linien"]');
    await sleep(300);
    await page.click('#typeSeg button[aria-label="Kreis (Aufteilung)"]');
    await sleep(500);
  },
  checks: async (s, page) => [
    expect(await page.$$eval('#splitBox tbody tr', (r) => r.length === 2), 'Aufteilung nach Zählpunkten fehlt'),
    expect(/Tageszeit/.test(s.text), 'Umschalter Tageszeit fehlt'),
    expect(await page.$eval('#typeSeg button[aria-label="Kreis (Aufteilung)"]', (b) => b.classList.contains('on')), 'Kreis nicht aktiv'),
  ],
});
await scenario('Kosten: Lieferant, Netz Burgenland, Abgaben und Erinnerung', {
  query: '&period=month&sel=all&price=14.9&remind=' + new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  shot: 'kosten',
  checks: async (s, page) => [
    expect(/Netz Burgenland/.test(s.text) && /Elektrizitätsabgabe/.test(s.text) && /Förderbeitrag/.test(s.text), 'Kostenaufstellung fehlt'),
    expect(/Kosten ca\./.test(s.text), 'Kosten im Kopf fehlen'),
    expect(/Neukundenrabatt bei Musterstrom GmbH endet in 10 Tagen/.test(s.text), 'Erinnerungshinweis fehlt'),
    expect(await page.$eval('#costPanel', (el) => el.querySelectorAll('.stackbar span').length === 3), 'Anteilsbalken fehlt'),
  ],
});
await scenario('Seite Strompreis mit Netzpreisen und Jahreskosten', {
  query: '&page=tariff&price=14.9',
  actions: async (page) => { await waitText(page, /€ im Jahr/, 15000); },
  checks: (s) => [
    expect(/Sommer-Niedertarif/.test(s.text), 'Niedertarif fehlt'),
    expect(s.text.includes(ctGross(GRID_BY_AREA.burgenland[THIS_YEAR].nm.ap)), `Netznutzung brutto ${ctGross(GRID_BY_AREA.burgenland[THIS_YEAR].nm.ap)} fehlt`),
    expect(/Erinnerung setzen/.test(s.text), 'Erinnerung fehlt'),
    expect(s.text.includes(`Steuern und Abgaben ${THIS_YEAR}`), 'Abgaben fehlen'),
    expect(!LEVIES[THIS_YEAR].suspended || s.text.includes(`${THIS_YEAR} ausgesetzt`), 'Hinweis auf ausgesetzte Förderbeiträge fehlt'),
  ],
});
await scenario('Leistung: eigenes Diagramm unter dem Verbrauch, Monat in Viertelstunden', {
  query: '&period=month&date=2026-10-05&sel=all',
  shot: 'leistung-monat',
  actions: async (page) => {
    await waitText(page, /Höchste Viertelstunde/);
    // Tarifklasse aus dem Kundenportal kommt nach: Übersicht wird neu gerechnet
    await waitText(page, /Unterbrechbar: laut Verordnung ohne Leistungspreis/, 15000);
    await page.evaluate(() => document.querySelector('#powerPanel').scrollIntoView());
  },
  checks: async (s, page) => {
    const before = await page.evaluate(() => ({
      panel: !document.querySelector('#powerPanel').hidden,
      main: !!document.querySelector('#mainChart canvas'),
      power: !!document.querySelector('#powerChart canvas'),
      types: !document.querySelector('#typeSeg').hidden,
      toggle: !!document.querySelector('#unitSeg'),
      chip: document.querySelector('#powerTools .chip')?.getAttribute('aria-pressed'),
      legend: document.querySelectorAll('#powerLegend .lg').length,
      order: (() => { const k = [...document.querySelector('#content').children].map((e) => e.id); return k.indexOf('mainPanel') < k.indexOf('powerPanel') && k.indexOf('powerPanel') < k.indexOf('kpis'); })(),
    }));
    await page.evaluate(() => document.querySelector('#powerTools .chip').click());
    await sleep(300);
    const chipOff = await page.$eval('#powerTools .chip', (b) => b.getAttribute('aria-pressed'));
    return [
      expect(before.panel && before.main && before.power, 'Verbrauch und Leistung nicht beide sichtbar'),
      expect(before.types && !before.toggle, 'Umschalter kWh/kW sollte weg sein'),
      expect(before.order, 'Leistung steht nicht unter dem Verbrauch'),
      expect(before.legend === 2, 'Legende je Zählpunkt fehlt'),
      expect(before.chip === 'true' && chipOff === 'false', '10-kW-Linie lässt sich nicht ausblenden'),
      expect(/über 10 kW|Immer unter 10 kW/.test(s.text), 'Überschreitung fehlt'),
      expect(/je kW und Monat/.test(s.text), 'Hinweis zum Leistungspreis fehlt'),
    ];
  },
});
await scenario('Leistung im Jahr: Monatsspitzen werden nachgeladen', {
  query: '&period=year&date=2026-03-01',
  actions: async (page) => { await waitText(page, /von 12 Monaten über 10 kW|Immer unter 10 kW/, 20000); },
  checks: async (s, page) => [
    expect(/Höchste Viertelstunde je Monat/.test(s.text), 'Untertitel Monatsspitzen fehlt'),
    expect(await page.$$eval('#powerChart canvas', (l) => l.length === 1), 'Diagramm fehlt'),
  ],
});
await scenario('Seite Leistung: Monatsspitzen und Vergleich mit der Pauschale', {
  query: '&page=power',
  shot: 'leistung',
  actions: async (page) => { await waitText(page, /im Jahr fürs Netz/, 20000); },
  checks: async (s, page) => [
    expect(/Deine Monatsspitzen/.test(s.text) && /Dieser Monat bisher/.test(s.text), 'Monatsspitzen fehlen'),
    expect(/4,08 €/.test(s.text) && /6,12 €/.test(s.text), 'Leistungspreis brutto fehlt'),
    expect(/unterbrechbar/.test(s.text), 'unterbrechbarer Zählpunkt nicht erkannt'),
    expect(await page.$$eval('.peak-card', (l) => l.length === 2), 'Karten je Zählpunkt fehlen'),
    expect(await page.$$eval('.chart--peaks canvas', (l) => l.length === 1), 'Diagramm fehlt'),
    expect(/Flexible Entnahme/.test(s.text) && /1,02 € statt 4,08 €/.test(s.text), 'Flexible Entnahme fehlt'),
    expect(await page.$$eval('.flex-card', (l) => l.length === 1), 'Schätzung zur flexiblen Entnahme fehlt'),
    expect(/Ersparnis/.test(s.text) && /wenn du nie überschreitest/.test(s.text), 'Ersparnis fehlt'),
  ],
});
await scenario('Seite Kosten: Monate, Zählpunkte, Aufstellung, Jahr wählen', {
  query: '&page=costs&price=14.9',
  shot: 'kosten-seite',
  actions: async (page) => { await waitText(page, /Alle Monate/, 30000); },
  checks: async (s, page) => {
    const first = await page.evaluate(() => ({
      chips: [...document.querySelectorAll('.chip-row .chip')].map((b) => b.textContent),
      active: document.querySelector('.chip-row .chip--active')?.textContent,
      chart: document.querySelectorAll('.chart--costs canvas').length,
      meters: document.querySelectorAll('.meter-cost').length,
      months: document.querySelectorAll('.tbl--months tbody tr').length,
    }));
    const now = new Date().getFullYear();
    await page.evaluate((y) => [...document.querySelectorAll('.chip-row .chip')].find((b) => b.textContent === y).click(), String(now - 1));
    await waitText(page, new RegExp(`Kosten ${now - 1}`), 30000);
    await waitText(page, /Alle Monate/, 30000);
    const year = await page.evaluate(() => document.querySelectorAll('.tbl--months tbody tr').length);
    return [
      expect(first.active === 'Letzte 12 Monate' && first.chips.includes(String(now)) && first.chips.includes(String(now - 1)), `Zeitraum-Auswahl falsch: ${first.chips.join(',')}`),
      expect(first.chart === 1, 'Monatsdiagramm fehlt'),
      expect(first.meters === 2, 'Kosten je Zählpunkt fehlen'),
      expect(first.months === 13, `12 Monate plus Summe erwartet, sind ${first.months}`),
      expect(/Gerechnet aus Viertelstundenwerten/.test(s.text) && /Sommer-Niedertarif/.test(s.text), 'Niedertarif nicht genau gerechnet'),
      expect(/Energie \(Lieferant\)/.test(s.text) && /Förderbeitrag/.test(s.text), 'Aufstellung unvollständig'),
      expect(/unterbrechbar/.test(s.text), 'Tarifklasse je Zählpunkt fehlt'),
      expect(year === 13, `Jahr ${now - 1}: ${year} Zeilen statt 12 Monate und Summe`),
    ];
  },
});
await scenario('Übersicht: „Alle Kosten“ öffnet die Seite Kosten', {
  query: '&period=month&date=2026-10-01&price=14.9',
  actions: async (page) => {
    await page.evaluate(() => [...document.querySelectorAll('#costPanel button')].find((b) => /Alle Kosten/.test(b.textContent)).click());
    await waitText(page, /Monat für Monat/, 30000);
  },
  checks: async (s, page) => [
    expect(await page.$eval('#pageTitle', (e) => e.textContent === 'Kosten'), 'Seite Kosten nicht geöffnet'),
  ],
});
await scenario('Strompreis: Lieferant aus dem Kundenportal vorbelegt', {
  query: '&page=tariff',
  actions: async (page) => { await waitText(page, /Aus dem Kundenportal von Netz Burgenland/); },
  checks: async (s, page) => {
    const v = await page.evaluate(() => [...document.querySelectorAll('.field')].find((f) => /Lieferant \(optional\)/.test(f.textContent))?.querySelector('input')?.value);
    return [
      expect(v === 'Musterstrom GmbH', `Lieferant nicht vorbelegt: ${v}`),
      expect(/Stromanschluss/.test(s.text) && /Fast jedes Haus hat Drehstrom/.test(s.text), 'Erklärung Drehstrom/Wechselstrom fehlt'),
      expect(!/Dein Strompreis heute und morgen/.test(s.text), 'Börsenpreise ohne dynamischen Tarif'),
    ];
  },
});
await scenario('Strompreis: dynamischer Tarif mit Börsenpreis heute und morgen', {
  query: '&page=tariff&dyn=awattar',
  shot: 'strompreis-dynamisch',
  actions: async (page) => { await waitText(page, /Günstigste 2 Stunden/, 20000); },
  checks: async (s, page) => {
    const st = await page.evaluate(() => ({
      on: [...document.querySelectorAll('#pageBody .seg button.on')].map((b) => b.textContent).find((t) => /Fixpreis|Dynamisch/.test(t)),
      prov: document.querySelector('select.select')?.value,
      chart: document.querySelectorAll('.chart--spot canvas').length,
    }));
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Fixpreis').click());
    await sleep(200);
    const fixedVisible = await page.evaluate(() => !!document.querySelector('input[placeholder="z. B. 14,9"]')?.offsetParent);
    return [
      expect(st.on === 'Dynamisch (Börse)' && st.prov === 'awattar', `Tarifwahl falsch: ${st.on}/${st.prov}`),
      expect(st.chart === 1, 'Preisdiagramm fehlt'),
      expect(/Energy-Charts/.test(s.text) && /SMARD/.test(s.text), 'Quelle der Börsenpreise fehlt'),
      expect(/Was dich ein Jahr kostet/.test(s.text), 'Jahreskosten fehlen'),
      expect(fixedVisible, 'Umschalten auf Fixpreis klappt nicht'),
    ];
  },
});
await scenario('Kosten mit dynamischem Tarif', {
  query: '&period=month&date=2026-10-01&dyn=smartenergy',
  checks: (s) => [
    expect(/Börsenpreis und Aufschlag/.test(s.text) && /Ø Börse/.test(s.text), 'dynamische Energiekosten fehlen'),
    expect(!/fehlen Börsenpreise/.test(s.text), 'Börsenpreise fehlen'),
  ],
});
await scenario('Seite Börsenpreis: Tag, Zeitfenster, Nachbarländer, Muster', {
  query: '&page=spot',
  shot: 'boersenpreis-seite',
  actions: async (page) => {
    await waitText(page, /Typischer Tagesverlauf/, 30000);
    await page.waitForFunction(() => document.querySelector('.chart--zones')?.style.height === '254px' || document.querySelector('.zone-retry'), { timeout: 40000 });
  },
  checks: async (s, page) => {
    const st = await page.evaluate(() => ({
      nav: [...document.querySelectorAll('.nav-item')].some((b) => b.textContent.trim() === 'Börsenpreis'),
      title: document.querySelector('#pageTitle').textContent,
      day: document.querySelectorAll('.chart--spotday canvas').length,
      carpet: document.querySelectorAll('.chart--spotcarpet canvas').length,
      prof: document.querySelectorAll('.chart--spotprofile canvas').length,
      zonesH: document.querySelector('.chart--zones')?.style.height,
      winRows: document.querySelectorAll('.tbl--win tbody tr').length,
      nextOff: document.querySelector('.spot-controls .icon-btn[aria-label="Nächster Tag"]').disabled,
    }));
    await page.click('.seg--res button[data-res="60"]');
    await sleep(300);
    const hourly = await page.evaluate(() => ({
      h2: document.querySelector('#pageBody section.panel h2').textContent,
      wins: [...document.querySelectorAll('.tbl--win td b')].map((b) => b.textContent),
      saved: JSON.parse(localStorage.getItem('nb.settings') || '{}').spotRes,
    }));
    await page.click('.seg--res button[data-res="15"]');
    await sleep(200);
    await page.click('.spot-controls .icon-btn[aria-label="Nächster Tag"]');
    await waitText(page, /Am ganzen Tag/, 15000);
    const tomorrow = await page.evaluate(() => ({ t: document.querySelector('.spot-controls .period-title').textContent, off: document.querySelector('.spot-controls .icon-btn[aria-label="Nächster Tag"]').disabled }));
    return [
      expect(st.nav && st.title === 'Börsenpreis', 'Seite Börsenpreis fehlt im Menü'),
      expect(st.day >= 1 && st.carpet >= 1 && st.prof >= 1, `Diagramme fehlen: ${JSON.stringify(st)}`),
      expect(st.zonesH === '254px', `nicht alle 7 Länder: ${st.zonesH}`),
      expect(st.winRows === 4, `Zeitfenster fehlen (${st.winRows})`),
      expect(hourly.h2 === 'Preise je Stunde' && hourly.wins.length && hourly.wins.every((w) => /^\d\d:00–\d\d:00 Uhr$/.test(w)), `Stundenwerte falsch: ${JSON.stringify(hourly)}`),
      expect(/Am günstigsten/.test(s.text) && /Am teuersten/.test(s.text) && /Meist am günstigsten/.test(s.text), 'Kennzahlen fehlen'),
      expect(await page.$$eval('.zone-table tbody tr', (r) => r.length) === 7, 'Nachbarländer fehlen in der Tabelle'),
      expect(/Energy-Charts/.test(s.text) && /SMARD/.test(s.text), 'Quelle fehlt'),
      expect(/Strompreis einstellen/.test(s.text), 'Hinweis auf dynamischen Tarif fehlt'),
      expect(!st.nextOff, 'morgen nicht erreichbar'),
      expect(/^Morgen, /.test(tomorrow.t) && tomorrow.off, `morgen falsch: ${JSON.stringify(tomorrow)}`),
    ];
  },
});
await scenario('Börsenpreis mit dynamischem Tarif, dunkel, 12 Monate', {
  query: '&page=spot&dyn=verbund&theme=dark',
  theme: 'dark',
  actions: async (page) => {
    await waitText(page, /Typischer Tagesverlauf/, 30000);
  },
  checks: async (s, page) => {
    const mine = await page.evaluate(() => [...document.querySelectorAll('.spot-controls .seg button')].find((b) => b.classList.contains('on'))?.textContent);
    await page.evaluate(() => [...document.querySelectorAll('.spot-controls .seg button')].find((b) => b.textContent === 'Börse netto').click());
    await sleep(300);
    const spotText = await page.evaluate(() => document.querySelector('#pageBody').innerText);
    await page.evaluate(() => [...document.querySelectorAll('.chip-row--inline .chip')].find((b) => b.textContent === '12 Monate').click());
    await waitText(page, /Meist am günstigsten/, 30000);
    await sleep(500);
    const year = await page.evaluate(() => ({ on: document.querySelector('.chip-row--inline .chip--active')?.textContent, carpet: document.querySelectorAll('.chart--spotcarpet canvas').length }));
    return [
      expect(mine === 'Dein Preis', `Ansicht „Dein Preis“ nicht aktiv: ${mine}`),
      expect(/Dein Energiepreis brutto/.test(s.text) && /VERBUND V-Strom Spot/.test(s.text), 'dein Preis fehlt'),
      expect(/Börsenpreis netto ohne USt/.test(spotText), 'Umschalten auf Börse netto klappt nicht'),
      expect(year.on === '12 Monate' && year.carpet >= 1, `12 Monate fehlen: ${JSON.stringify(year)}`),
    ];
  },
});
await scenario('Seite Energiegemeinschaft mit Teilnahmefaktoren', {
  query: '&page=community',
  shot: 'energiegemeinschaft',
  actions: async (page) => { await waitText(page, /Teilnahmefaktor im Verlauf/); },
  checks: (s) => [
    expect(/Bürgerenergiegemeinschaft/.test(s.text) && /Erneuerbare-Energie-Gemeinschaft \(regional\)/.test(s.text), 'Gemeinschaften fehlen'),
    expect(/60 %/.test(s.text) && /40 %/.test(s.text), 'Teilnahmefaktoren fehlen'),
    expect(/dynamisch/.test(s.text), 'Aufteilung fehlt'),
  ],
});
await scenario('Seiten Störung und Kontakt', {
  query: '&page=outage',
  shot: 'stoerung',
  actions: async (page) => { await openMenuItem(page, 'contact'); },
  checks: async (s, page) => [
    expect(/0800 888 9001/.test(s.text) && /Servicezentren/.test(s.text), 'Kontakt fehlt'),
    expect(/Güssing/.test(s.text), 'Servicezentrum fehlt'),
    expect(await page.$$eval('.callcard', (l) => l.length >= 1), 'Anruf-Karte fehlt'),
  ],
});
await scenario('Seite Anlagen mit Daten aus dem Kundenportal', {
  query: '&page=plants',
  shot: 'anlagen',
  actions: async (page) => { await waitText(page, /Zählernummer/); },
  checks: (s) => [expect(/1KFM0200012345/.test(s.text), 'Zählernummer fehlt'), expect(/Energiegemeinschaft/.test(s.text), 'Energiegemeinschaft fehlt'), expect(/Musterstrom/.test(s.text), 'Lieferant fehlt')],
});
await scenario('Seite Abrechnung: laufendes Jahr und Hochrechnung', {
  query: '&page=billing&price=14.9',
  shot: 'abrechnung',
  actions: async (page) => { await waitText(page, /Hochrechnung/, 15000); },
  checks: (s) => [
    expect(/Abrechnungsjahr seit/.test(s.text), 'laufendes Abrechnungsjahr fehlt'),
    expect(/Abgerechnete Jahresverbräuche/.test(s.text), 'Jahresverbräuche fehlen'),
    expect(/Teilbeträge|Nächster Teilbetrag/.test(s.text), 'Teilbeträge fehlen'),
    expect(/externen|stellt .* aus/.test(s.text), 'Hinweis auf externen Rechnungssteller fehlt'),
  ],
});
await scenario('Seite Konto und Info', {
  query: '&page=account',
  actions: async (page) => { await waitText(page, /Verbunden über die Smart-Meter-Anmeldung/); await openMenuItem(page, 'info'); },
  checks: (s) => [expect(/geister-it/.test(s.text), 'Info ohne Marke'), expect(/Version/.test(s.text), 'Version fehlt'), expect(/vertritt keine Behörde/.test(s.text) && /Systemnutzungsentgelte-Verordnung/.test(s.text) && /Bundesministerium für Finanzen/.test(s.text), 'Quellen oder Hinweis auf Behörden fehlen')],
});
await scenario('Tablet quer: Menü fest, Summe neben dem Diagramm', {
  query: '&period=month&sel=all',
  viewport: { width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: true },
  shot: 'tablet',
  checks: async (s, page) => {
    const g = await page.evaluate(() => {
      const r = (q) => { const x = document.querySelector(q).getBoundingClientRect(); return { left: x.left, right: x.right, top: x.top, width: x.width }; };
      return { nav: r('#nav').width, navX: r('#nav').left, hero: r('#hero'), main: r('#mainPanel'), menu: getComputedStyle(document.querySelector('.menu-btn')).display };
    });
    return [
      expect(g.nav > 200 && g.navX >= 0, 'Menü ist nicht fest sichtbar'),
      expect(g.menu === 'none', 'Menü-Knopf sollte ausgeblendet sein'),
      expect(g.hero.right <= g.main.left + 1 && Math.abs(g.hero.top - g.main.top) < 60, 'Summe und Diagramm stehen nicht nebeneinander'),
    ];
  },
});
await scenario('Computer: Kennzahlen als Leiste, Leistung zoombar', {
  query: '&period=month&sel=all',
  viewport: { width: 1600, height: 1000, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  checks: async (s, page) => {
    const g = await page.evaluate(() => {
      const r = (el) => { const x = el.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right }; };
      const kpis = [...document.querySelectorAll('.content > .kpis .kpi')].map((k) => r(k).top);
      return { kpis, hero: r(document.querySelector('#hero')), main: r(document.querySelector('#mainPanel')), slider: !!document.querySelector('.panel--power .chart canvas') };
    });
    const sameRow = g.kpis.length >= 4 && Math.max(...g.kpis) - Math.min(...g.kpis) < 2;
    return [
      expect(sameRow, 'Kennzahlen stehen nicht in einer Reihe: ' + JSON.stringify(g.kpis)),
      expect(g.main.bottom >= g.hero.bottom - 2, `Unter dem Diagramm bleibt eine Lücke: Diagramm endet bei ${Math.round(g.main.bottom)}, Summe bei ${Math.round(g.hero.bottom)}`),
    ];
  },
  actions: async (page) => {
    // Strg + Mausrad über dem Leistungsdiagramm zoomt, ohne die Seite zu scrollen
    await page.$eval('.panel--power .chart', (el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 200));
    await sleep(300);
    const before = await page.evaluate(() => scrollY);
    const bb = await (await page.$('.panel--power .chart')).boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 3);
    await page.keyboard.down('Control');
    await page.mouse.wheel({ deltaY: -300 });
    await page.keyboard.up('Control');
    await sleep(300);
    const after = await page.evaluate(() => scrollY);
    if (after !== before) throw new Error(`Strg + Mausrad hat gescrollt (${before} → ${after})`);
    await page.mouse.wheel({ deltaY: 200 });
    await sleep(400);
    const scrolled = await page.evaluate(() => scrollY);
    if (scrolled <= after) throw new Error('Mausrad über dem Diagramm scrollt die Seite nicht');
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(200);
  },
});
await scenario('Handy quer: Diagramm neben der Summe', {
  query: '&period=day&date=2026-10-07&sel=all',
  viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
  shot: 'quer',
  checks: async (s, page) => {
    const g = await page.evaluate(() => {
      const r = (q) => { const x = document.querySelector(q).getBoundingClientRect(); return { left: x.left, right: x.right }; };
      return { hero: r('#hero'), main: r('#mainPanel'), ctl: getComputedStyle(document.querySelector('#controls')).position };
    });
    return [expect(g.hero.right <= g.main.left + 1, 'im Querformat nicht nebeneinander'), expect(g.ctl === 'static', 'Steuerung sollte im Querformat nicht kleben')];
  },
});
await scenario('Frühere Tarife: Wechsel unter dem Jahr', {
  query: '&page=tariff&price=19.9',
  actions: async (page) => {
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Früheren Tarif eintragen')).click());
    await sleep(400);
    await page.evaluate(() => {
      const b = document.getElementById('sheetBody');
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); };
      set(b.querySelector('input[type=date]'), '2025-01-01');
      set(b.querySelector('input[type=text]'), 'Alter Lieferant');
      set(b.querySelector('input[type=number]'), '24.5');
      [...b.querySelectorAll('button')].find((x) => x.textContent === 'Speichern').click();
    });
    await sleep(1200);
    await page.evaluate(() => { document.querySelector('#heroValue').textContent = 'x'; });
  },
  checks: async (s, page) => {
    const t = await page.evaluate(() => ([...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Frühere Tarife')) || {}).innerText || '');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nb.settings') || '{}').supplier?.history?.length || 0);
    return [expect(/Alter Lieferant/.test(t) && /24,50 ct/.test(t), `Früherer Tarif fehlt: ${t.slice(0, 200)}`), expect(saved === 1 || /Alter Lieferant/.test(t), 'nicht gespeichert')];
  },
});

await scenario('Einspeisung mit PV-Anlage: Tarif und Erlös', {
  query: '&pv=1&page=feedin&price=19.9',
  actions: async (page) => {
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Einspeisetarif eintragen')).click());
    await sleep(400);
    await page.evaluate(() => {
      const b = document.getElementById('sheetBody');
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); };
      set(b.querySelector('input[type=date]'), '2025-01-01');
      set(b.querySelector('input[type=text]'), 'OeMAG');
      set(b.querySelector('input[type=number]'), '7.5');
      [...b.querySelectorAll('button')].find((x) => x.textContent === 'Speichern').click();
    });
    await sleep(2500);
    await page.evaluate(() => { document.querySelector('#heroValue').textContent = 'x'; });
  },
  checks: async (s, page) => {
    const t = await page.evaluate(() => ([...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Einspeisetarif')) || {}).innerText || '');
    return [expect(/7,50 ct je kWh/.test(t), `Einspeisetarif fehlt: ${t.slice(0, 200)}`), expect(/Erlös ca\.\s*[\d.,]+\s*€/.test(t), `Erlös fehlt: ${t.slice(-200)}`)];
  },
});

await scenario('Einspeisetarife im Vergleich: Liste, Details, als eigenen Tarif eintragen', {
  query: '&pv=1&page=feedin',
  actions: async (page) => {
    await page.waitForFunction(() => document.querySelectorAll('.tbl--tariffs tbody tr').length > 0, { timeout: 20000 });
    await page.evaluate(() => [...document.querySelectorAll('.tbl--tariffs .cell-link')].find((b) => b.textContent.includes('Sonne Float')).click());
    await sleep(400);
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody button')].find((b) => b.textContent.includes('Als meinen Einspeisetarif eintragen')).click());
    await page.waitForFunction(() => /Dein Tarif/.test(document.querySelector('#pageBody').innerText), { timeout: 20000 });
    await page.evaluate(() => { document.querySelector('#heroValue').textContent = 'x'; });
  },
  checks: async (s, page) => {
    const r = await page.evaluate(() => {
      const sec = [...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Einspeisetarife im Vergleich'));
      const own = [...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Einspeisetarif\n')) || {};
      return { rows: sec ? sec.querySelectorAll('tbody tr').length : 0, text: sec ? sec.innerText : '', own: own.innerText || '', overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    return [
      expect(r.rows >= 3, `zu wenige Tarife im Vergleich: ${r.rows}`),
      expect(/Musterstrom/.test(r.text) && /zu deinem/.test(r.text), `Vergleich unvollständig: ${r.text.slice(0, 300)}`),
      expect(!/Alpenfluss/.test(r.text), 'Tarif aus anderem Netzgebiet sichtbar'),
      expect(/Noch nicht vergleichbar/.test(r.text), 'Hinweis auf Tarife ohne Preisverlauf fehlt'),
      expect(/Musterstrom Sonne Float/.test(r.own) && /Referenzmarktwert/.test(r.own), `eigener Tarif nicht eingetragen: ${r.own.slice(0, 200)}`),
      expect(!r.overflow, 'Seite breiter als der Bildschirm'),
    ];
  },
});

await scenario('Einfache Ansicht ohne PV: Menüpunkt Einspeisung, deutlicher Hinweis, kurze Liste', {
  query: '&mode=simple&page=feedin',
  actions: async (page) => {
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('nb.settings') || '{}'); s.mode = 'simple'; localStorage.setItem('nb.settings', JSON.stringify(s)); });
    await page.waitForFunction(() => document.querySelector('.offer-list'), { timeout: 20000 });
  },
  checks: async (s, page) => {
    const r = await page.evaluate(() => ({
      simple: document.body.classList.contains('mode-simple'),
      nav: [...document.querySelectorAll('.nav-list li')].some((li) => li.textContent.includes('Einspeisung') && getComputedStyle(li).display !== 'none'),
      callout: (document.querySelector('.callout') || {}).innerText || '',
      calloutFirst: document.querySelector('#pageBody > *') === document.querySelector('.callout'),
      items: document.querySelectorAll('.offer-list li').length,
      more: [...document.querySelectorAll('#pageBody button')].some((b) => /Alle Tarife anzeigen/.test(b.textContent)),
    }));
    return [
      expect(r.nav, 'Menüpunkt Einspeisung fehlt in der einfachen Ansicht'),
      expect(/Keine PV-Anlage/.test(r.callout) && /keinen Einspeisetarif einstellen/.test(r.callout), `Hinweis fehlt: ${r.callout}`),
      expect(r.calloutFirst, 'Hinweis steht nicht ganz oben'),
      expect(r.items > 0 && r.items <= 5, `Liste nicht kurz: ${r.items}`),
    ];
  },
});

await scenario('Geist und Ratgeber rechnen neu, sobald sich der Tarif ändert', {
  query: `&period=month&date=${PREV_MONTH}&sel=all`,
  checks: async (s, page) => {
    const problems = [];
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    const ask = async () => {
      await openMenuItem(page, 'geist');
      await page.waitForSelector('.chat-chips .chip', { timeout: 8000 });
      const n = await page.$$eval('.chat-log .chat-msg', (x) => x.length);
      await page.type('.chat-input .input', 'Lohnt sich ein Tarifwechsel?');
      await page.keyboard.press('Enter');
      await page.waitForFunction((k) => { const all = [...document.querySelectorAll('.chat-log .chat-msg')]; return all.length > k + 1 && !document.querySelector('.chat-msg--denkt') && !/Ich schau nach/.test(all[all.length - 1].innerText); }, { timeout: 40000 }, n);
      await sleep(300);
      return page.$$eval('.chat-log .chat-msg', (x) => x[x.length - 1].innerText);
    };
    const tariff = async (ct) => {
      await openMenuItem(page, 'tariff');
      await page.waitForFunction(() => [...document.querySelectorAll('section.panel')].some((x) => x.innerText.startsWith('Dein Stromlieferant')), { timeout: 20000 });
      await page.evaluate((v) => {
        const sec = [...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Dein Stromlieferant'));
        const i = [...sec.querySelectorAll('label.field')].find((l) => l.querySelector('span').textContent.startsWith('Arbeitspreis')).querySelector('input');
        i.value = v; i.dispatchEvent(new Event('input', { bubbles: true }));
        [...sec.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Speichern').click();
      }, ct);
      await sleep(600);
    };
    await tariff('60');
    const high = await ask();
    if (!/^(.*\n)?Ja: /.test(high)) problems.push(`bei 60 Cent sollte sich ein Wechsel lohnen: ${high}`);
    await openMenuItem(page, 'usage');
    await page.waitForFunction(() => /Tarifwechsel spart/.test(document.querySelector('#ratgeber').innerText), { timeout: 40000 }).catch(() => problems.push('Ratgeber nennt den Tarifwechsel nicht'));
    await tariff('1');
    const low = await ask();
    if (!/Kaum:/.test(low)) problems.push(`nach dem Ändern auf 1 Cent antwortet der Geist mit alten Zahlen: ${low}`);
    await openMenuItem(page, 'usage');
    if (/Tarifwechsel spart/.test(await page.$eval('#ratgeber', (el) => el.innerText))) problems.push('Ratgeber zeigt den Hinweis zum alten Tarif weiter');
    await page.evaluate((v) => { if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); }, saved);
    return problems;
  },
});

await scenario('Stromlieferant: Preise exkl. USt und Neukundenrabatt werden brutto gespeichert', {
  query: '&page=tariff',
  actions: async (page) => {
    await page.waitForFunction(() => document.querySelector('.vat-switch'), { timeout: 20000 });
    await page.evaluate(() => {
      const sec = [...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Dein Stromlieferant'));
      [...sec.querySelectorAll('.vat-switch button')].find((b) => b.textContent.includes('exkl')).click();
      const field = (label) => [...sec.querySelectorAll('label.field')].find((l) => l.querySelector('span').textContent.startsWith(label)).querySelector('input');
      const set = (label, v) => { const i = field(label); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
      set('Arbeitspreis (Cent', '15');
      set('Grundpreis', '4.2');
      set('Neukundenrabatt', '5');
      sec.querySelector('input[type=date]').value = '2026-10-16';
      [...sec.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Speichern').click();
    });
    await sleep(600);
  },
  checks: async (s, page) => {
    const r = await page.evaluate(() => { const st = JSON.parse(localStorage.getItem('nb.settings') || '{}'); return st.supplier && st.supplier.all; });
    // Wahl „exkl. USt“ gilt fürs Gerät: für die anderen Szenarien wieder zurücksetzen
    await page.evaluate(() => localStorage.removeItem('nb.priceVat'));
    return [expect(r && r.ap === 18 && r.gp === 5.04 && r.ap1 === 12 && r.from === '2026-10-16', `gespeichert: ${JSON.stringify(r)}`)];
  },
});

await scenario('Preiszonen: Tarif aus der Liste wählen, Zonen heute, Verbrauch je Zone', {
  query: '&page=tariff',
  actions: async (page) => {
    const click = (re, root = '#pageBody') => page.evaluate((src, r) => [...document.querySelectorAll(`${r} button`)].find((b) => new RegExp(src).test(b.textContent.trim())).click(), re, root);
    await click('Tarif aus der Liste wählen');
    await page.waitForFunction(() => document.querySelectorAll('#sheetBody .cat-item').length > 0, { timeout: 10000 });
    await click('^Zeiten', '#sheetBody');
    await sleep(400);
    await click('^Speichern$');
    try {
      await page.waitForFunction(() => /Der größte Teil deines Verbrauchs/.test(document.querySelector('#pageBody').innerText), { timeout: 30000 });
    } catch {
      // zeigen, woran es hängt (Abschnitt, Hinweis, gespeicherter Tarif)
      const info = await page.evaluate(() => {
        const sec = [...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Deine Preiszonen heute'));
        return { abschnitt: sec ? sec.innerText.slice(0, 500) : null, hinweis: [...document.querySelectorAll('.toast, [role=status]')].map((x) => x.textContent).join(' | '), tarif: JSON.parse(localStorage.getItem('nb.settings') || '{}').supplier };
      });
      throw new Error(`Verbrauch je Zone erscheint nicht: ${JSON.stringify(info).slice(0, 1500)}`);
    }
  },
  checks: async (s, page) => {
    const r = await page.evaluate(() => {
      const all = JSON.parse(localStorage.getItem('nb.settings') || '{}').supplier.all;
      const sec = [...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Deine Preiszonen heute'));
      return { all, text: sec ? sec.innerText : '', strip: sec ? sec.querySelectorAll('.zone-strip .zs').length : 0, now: sec ? sec.querySelectorAll('.zone-strip .is-now').length : 0,
        follow: !document.querySelector('.zone-editor .check-row').hidden, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    return [
      expect(r.all.kind === 'zones' && r.all.catalog === 'sonnenwerk/zeiten' && r.all.follow === true && r.all.zones.length === 3 && r.all.map.length === 24, `gespeichert: ${JSON.stringify(r.all)}`),
      expect(/Jetzt: (Off-Peak|Shoulder|Peak), [\d,]+ ct/.test(r.text), `laufende Zone fehlt: ${r.text.slice(0, 200)}`),
      expect(r.strip === 24 && r.now === 1, `Tagesstreifen: ${r.strip} Stunden, ${r.now} markiert`),
      expect(/Off-Peak [\d.,]+ kWh · \d+ %/.test(r.text), `Verbrauch je Zone fehlt: ${r.text.slice(-300)}`),
      expect(r.follow, 'Haken „aus der Tarifliste übernehmen“ fehlt'),
      expect(!r.overflow, 'Seite breiter als der Bildschirm'),
    ];
  },
});

await scenario('Preiszonen von Hand: zwei Zonen, Stunde umschalten, früherer Tarif mit Zonen', {
  query: '&page=tariff',
  actions: async (page) => {
    await page.evaluate(() => {
      const sec = [...document.querySelectorAll('section.panel')].find((x) => x.innerText.startsWith('Dein Stromlieferant'));
      const btn = (re, root = sec) => [...root.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));
      btn(/^Preiszonen$/).click();
      const ed = sec.querySelector('.zone-editor');
      btn(/^2 Zonen$/, ed).click();
      const set = (i, v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
      const prices = ed.querySelectorAll('.zone-row input[type=number]');
      set(prices[0], '10'); set(prices[1], '20');
      set(ed.querySelector('label.field input[type=number]'), '3');
      ed.querySelectorAll('.zone-grid .zone-hour')[6].click(); // 6 Uhr: Hochtarif → Niedertarif
      sec.querySelector('input[type=date]').value = '2026-06-01';
      btn(/^Speichern$/).click();
    });
    await page.waitForFunction(() => [...document.querySelectorAll('section.panel h2')].some((x) => x.textContent === 'Deine Preiszonen heute'), { timeout: 20000 });
    // früherer Tarif mit drei Zonen
    await page.evaluate(() => [...document.querySelectorAll('#pageBody button')].find((b) => /Früheren Tarif eintragen/.test(b.textContent)).click());
    await sleep(400);
    await page.evaluate(() => {
      const sh = document.querySelector('#sheetBody');
      [...sh.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Preiszonen').click();
      sh.querySelector('input[type=date]').value = '2025-01-01';
      const prices = sh.querySelectorAll('.zone-row input[type=number]');
      ['11', '13', '16'].forEach((v, i) => { prices[i].value = v; });
      [...sh.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Speichern').click();
    });
    await page.waitForFunction(() => /Preiszonen: Off-Peak 11/.test(document.querySelector('#pageBody').innerText), { timeout: 20000 });
  },
  checks: async (s, page) => {
    const r = await page.evaluate(() => { const sup = JSON.parse(localStorage.getItem('nb.settings') || '{}').supplier; return { all: sup.all, hist: sup.history, text: document.querySelector('#pageBody').innerText }; });
    return [
      expect(r.all.kind === 'zones' && r.all.zones.length === 2 && r.all.zones[0].ct === 10 && r.all.zones[1].ct === 20 && r.all.zgp === 3, `gespeichert: ${JSON.stringify(r.all)}`),
      expect(r.all.map === '000000011111111111111100', `Stunden: ${r.all.map}`),
      expect(r.all.follow !== true, 'eigene Werte, aber die Tarifliste hätte Vorrang'),
      expect(r.hist && r.hist.length === 1 && r.hist[0].kind === 'zones' && r.hist[0].zones[2].ct === 16 && r.hist[0].from === '2025-01-01', `früherer Tarif: ${JSON.stringify(r.hist)}`),
      expect(/Niedertarif/.test(r.text) && /Hochtarif/.test(r.text), 'Zonennamen fehlen'),
    ];
  },
});

await scenario('Darstellung: Hell, Dunkel, wie System über die Symbole im Menü', {
  query: '&period=month',
  actions: async (page) => {
    if (await page.$eval('.menu-btn', (b) => getComputedStyle(b).display !== 'none')) { await page.click('#pageUsage .menu-btn'); await sleep(350); }
    await page.click('[data-theme-btn=dark]');
    await sleep(200);
  },
  checks: async (s, page) => {
    const r = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, pressed: document.querySelector('[data-theme-btn=dark]').getAttribute('aria-pressed'), saved: JSON.parse(localStorage.getItem('nb.settings') || '{}').theme, labels: [...document.querySelectorAll('.theme-seg button')].map((b) => b.getAttribute('aria-label')) }));
    await page.click('[data-theme-btn=system]');
    const back = await page.evaluate(() => document.documentElement.dataset.theme || 'system');
    return [expect(r.theme === 'dark', `Thema nicht dunkel: ${r.theme}`), expect(r.pressed === 'true', 'Knopf nicht als gewählt markiert'), expect(r.labels.join() === 'Wie System,Hell,Dunkel', `Beschriftung: ${r.labels}`), expect(back === 'system', `zurück auf System: ${back}`)];
  },
});

await scenario('Anmeldung: Netzbetreiber wählen (auch kleine), Netz Burgenland direkt, Salzburg Netz mit Schlüssel, die anderen mit Datei', {
  query: '&period=month',
  actions: async (page) => {
    if (await page.$eval('.menu-btn', (b) => getComputedStyle(b).display !== 'none')) { await page.click('#pageUsage .menu-btn'); await sleep(350); }
    await page.evaluate(() => [...document.querySelectorAll('.nav-item')].find((b) => b.textContent.includes('Demo beenden')).click());
    await sleep(500);
    await page.evaluate(() => { localStorage.removeItem('nb.settings'); document.querySelector('#heroValue').textContent = 'x'; });
  },
  checks: async (s, page) => {
    const pick = await page.evaluate(() => ({
      shown: !document.getElementById('opPick').hidden,
      total: document.querySelectorAll('#opList .op').length,
      ready: [...document.querySelectorAll('#opList .op--ready')].map((b) => b.querySelector('.op-name').textContent),
    }));
    if (!pick.shown) {
      // Bereits gewählt: über „Ändern“ zur Auswahl
      await page.click('#opChange');
      await sleep(300);
    }
    const again = await page.evaluate(() => ({ total: document.querySelectorAll('#opList .op').length, ready: [...document.querySelectorAll('#opList .op--ready')].map((b) => b.querySelector('.op-name').textContent) }));
    // kleine Netzbetreiber: aufklappen und suchen
    const small = await page.evaluate(async () => {
      document.getElementById('opMore').open = true;
      const all = document.querySelectorAll('#opSmall .op').length;
      const inp = document.getElementById('opSearch');
      inp.value = 'wels';
      inp.dispatchEvent(new Event('input'));
      await new Promise((r) => setTimeout(r, 50));
      const hits = [...document.querySelectorAll('#opSmall .op-name')].map((x) => x.textContent);
      inp.value = '';
      inp.dispatchEvent(new Event('input'));
      return { all, hits };
    });
    // ein kleiner Netzbetreiber führt zum Datei-Import, „Ändern“ zurück zur Auswahl
    const file = await page.evaluate(async () => {
      const count = document.querySelectorAll('#opList .op--file').length;
      [...document.querySelectorAll('#opSmall .op--file')].find((b) => /Wels/.test(b.textContent)).click();
      await new Promise((r) => setTimeout(r, 200));
      const res = { count, shown: !document.getElementById('impBox').hidden, name: document.getElementById('impName').textContent, form: !document.getElementById('loginForm').hidden };
      document.getElementById('impChange').click();
      await new Promise((r) => setTimeout(r, 200));
      return { ...res, back: !document.getElementById('opPick').hidden && document.getElementById('impBox').hidden };
    });
    // was gar nicht geht (EDA), bleibt grau und sagt warum
    await page.evaluate(() => document.querySelector('#opPick .op--soon').click());
    await sleep(200);
    const msg = await page.evaluate(() => (document.getElementById('opMsg').hidden ? '' : document.getElementById('opMsg').textContent));
    await page.evaluate(() => document.querySelector('#opList .op--ready').click());
    await sleep(200);
    const form = await page.evaluate(() => ({ shown: !document.getElementById('loginForm').hidden, op: document.getElementById('opName').textContent }));
    return [
      expect(again.total >= 13, `zu wenige Netzbetreiber: ${again.total}`),
      expect(small.all > 100 && small.hits.length === 1 && /Wels/.test(small.hits[0]), `kleine Netzbetreiber: ${small.all}, Suche: ${small.hits.join(', ')}`),
      expect(again.ready.join(', ') === 'Netz Burgenland, Salzburg Netz', `verfügbar: ${again.ready.join(', ')}`),
      expect(file.count >= 11 && file.shown && /Wels/.test(file.name) && !file.form && file.back, `Datei-Import beim kleinen Netzbetreiber: ${JSON.stringify(file)}`),
      expect(msg.length > 20, `kein Hinweis beim grauen Eintrag: ${msg}`),
      expect(form.shown && form.op === 'Netz Burgenland', 'Anmeldeformular nach der Wahl fehlt'),
    ];
  },
});

await scenario('Einfache Ansicht: nur Verbrauch und Kosten, umschaltbar', {
  query: '&mode=simple&price=19.9&period=month',
  checks: async (s, page) => {
    const vis = (sel) => page.evaluate((q) => { const el = document.querySelector(q); return !!el && getComputedStyle(el).display !== 'none' && !el.hidden; }, sel);
    const simple = {
      kpis: await vis('#kpis'), power: await vis('#powerPanel'), table: await vis('#tablePanel'), total: await vis('#periodTabs [data-kind=total]'),
      navPower: await page.evaluate(() => getComputedStyle(document.querySelector('.nav-item[data-nav=power]').closest('li')).display !== 'none'),
      cost: /Kosten ca\./.test(await page.$eval('#heroExtra', (e) => e.innerText)),
    };
    await page.evaluate(() => document.querySelector('.nav-mode [data-mode=expert]').click());
    await sleep(1500);
    const expert = { kpis: await vis('#kpis'), table: await vis('#tablePanel'), total: await vis('#periodTabs [data-kind=total]') };
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nb.settings') || '{}').mode);
    return [
      expect(!simple.kpis && simple.power && !simple.table && !simple.total && !simple.navPower, `einfach zeigt zu viel: ${JSON.stringify(simple)}`),
      expect(simple.cost, 'Kosten fehlen in der einfachen Ansicht'),
      expect(expert.kpis && expert.table && expert.total, `ausführlich fehlt etwas: ${JSON.stringify(expert)}`),
      expect(saved === 'expert' || saved === undefined, `Ansicht nicht gespeichert: ${saved}`),
    ];
  },
});

await scenario('Einfache Ansicht: Leistungsdiagramm mit 10-kW-Grenze, Einspeisung im Menü', {
  query: '&mode=simple&price=19.9&period=year',
  checks: async (s, page) => {
    await sleep(2500); // Monatsspitzen
    const g = await page.evaluate(() => {
      const el = document.getElementById('powerGauges');
      const vis = (x) => !!x && getComputedStyle(x).display !== 'none' && !x.closest('[hidden]');
      return {
        shown: vis(el), text: el ? el.innerText : '', bars: el ? el.querySelectorAll('.gauge-track').length : 0,
        chart: vis(document.getElementById('powerChart')) && !!document.querySelector('#powerChart canvas'),
        tools: vis(document.getElementById('powerTools')), box: vis(document.getElementById('powerBox')),
      };
    });
    const navFeedin = await page.evaluate(() => getComputedStyle(document.querySelector('.nav-item[data-nav=feedin]').closest('li')).display !== 'none');
    await page.evaluate(() => document.querySelector('.nav-mode [data-mode=expert]').click());
    await sleep(800);
    const expert = await page.evaluate(() => ({
      gauge: getComputedStyle(document.getElementById('powerGauges')).display !== 'none',
      box: getComputedStyle(document.getElementById('powerBox')).display !== 'none',
      nav: getComputedStyle(document.querySelector('.nav-item[data-nav=feedin]').closest('li')).display !== 'none',
    }));
    return [
      expect(g.shown && g.bars >= 1 && g.chart && !g.tools && !g.box, `einfach: ${JSON.stringify({ ...g, text: undefined })}`),
      expect(/Höchste Viertelstunde\s*[\d,]+\s*kW/.test(g.text) && /10 kW/.test(g.text), `Text der 10-kW-Anzeige: ${g.text.slice(0, 200)}`),
      expect(navFeedin, 'Einspeisung fehlt im Menü der einfachen Ansicht (gibt es jetzt auch ohne PV-Anlage)'),
      expect(!expert.gauge && expert.box && expert.nav, `ausführlich: ${JSON.stringify(expert)}`),
    ];
  },
});

await scenario('Einspeisung: Seite mit EEG-Abgabe (kommt mit EDA)', {
  query: '&pv=1&mode=simple&page=feedin',
  checks: async (s, page) => {
    await sleep(1500);
    const r = await page.evaluate(() => ({
      nav: getComputedStyle(document.querySelector('.nav-item[data-nav=feedin]').closest('li')).display !== 'none',
      text: document.getElementById('pageBody').innerText,
    }));
    return [
      expect(r.nav, 'Einspeisung fehlt im Menü trotz PV-Anlage'),
      expect(/Einspeisetarif/.test(r.text) && /Abgabe an die Energiegemeinschaft/.test(r.text) && /Erneuerbare-Energie-Gemeinschaft/.test(r.text), `Seite unvollständig: ${r.text.slice(0, 300)}`),
      expect(/EDA-Portal/.test(r.text), 'EDA-Hinweis fehlt'),
    ];
  },
});

await scenario('Hinweise ausschalten: Erklärtexte weg, Werte bleiben', {
  query: '&price=19.9&period=month',
  checks: async (s, page) => {
    const count = () => page.evaluate(() => [...document.querySelectorAll('.panel-sub, .page-lead, .note, [data-info]')].filter((e) => e.offsetParent !== null && e.textContent.trim() && !e.hasAttribute('data-keep')).length); // data-keep bleibt immer (Ersatzwerte)
    const before = await count();
    if (await page.$eval('.menu-btn', (b) => getComputedStyle(b).display !== 'none')) { await page.click('#pageUsage .menu-btn'); await sleep(350); }
    await page.evaluate(() => document.querySelector('.nav-switch .hints-toggle').click());
    await sleep(400);
    const after = await count();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nb.settings') || '{}').hints);
    const hero = await page.$eval('#heroValue', (e) => e.textContent.trim());
    return [
      expect(before > 0 && after === 0, `Hinweise vorher ${before}, nachher ${after}`),
      expect(saved === false, 'Schalter nicht gespeichert'),
      expect(hero && hero !== '–', 'Summe verschwunden'),
    ];
  },
});

await scenario('Tooltip verschwindet beim Antippen daneben und beim Seitenwechsel', {
  query: '&price=19.9&period=month',
  viewport: { width: 1280, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  actions: async (page) => {
    // frühere Szenarien speichern Diagrammart und Ansicht: hier mit frischen Einstellungen (Säulen)
    await page.evaluate(() => localStorage.removeItem('nb.settings'));
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.querySelector('#heroValue')?.textContent.trim().length > 0 && !document.body.classList.contains('is-loading'), { timeout: 20000 });
  },
  checks: async (s, page) => {
    const tipVisible = () => page.evaluate(() => [...document.querySelectorAll('#mainChart > div')].some((d) => d !== d.parentElement.firstElementChild && getComputedStyle(d).display !== 'none' && getComputedStyle(d).visibility !== 'hidden' && Number(getComputedStyle(d).opacity) > 0.05 && d.textContent.trim()));
    const box = await page.$eval('#mainChart', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(box.x, box.y);
    await page.mouse.move(box.x + 4, box.y + 2);
    await sleep(500);
    const shown = await tipVisible();
    await page.mouse.click(box.x, 20);
    await sleep(700);
    const afterTap = await tipVisible();
    await page.mouse.move(box.x, box.y);
    await page.mouse.move(box.x + 4, box.y + 2);
    await sleep(500);
    await page.evaluate(() => { document.querySelector('[data-nav=tariff]').click(); });
    await sleep(300);
    await page.evaluate(() => { document.querySelector('[data-nav=usage]').click(); });
    await sleep(700);
    const afterNav = await tipVisible();
    return [expect(shown, 'Tooltip ging gar nicht auf (Test prüft nichts)'), expect(!afterTap, 'Tooltip bleibt nach Antippen daneben'), expect(!afterNav, 'Tooltip bleibt nach Seitenwechsel')];
  },
});

await scenario('Sparen: Grundlast, Spitzen, Tarifvergleich, Nachzahlung', {
  query: '&page=savings&price=19.9',
  checks: async (s, page) => {
    await page.waitForFunction(() => /Tarifvergleich/.test(document.getElementById('pageBody').innerText), { timeout: 30000 });
    await sleep(800);
    const r = await page.evaluate(() => ({
      text: document.getElementById('pageBody').innerText,
      charts: document.querySelectorAll('#pageBody canvas').length,
      cells: document.querySelectorAll('#pageBody .hm-cell').length,
      rows: document.querySelectorAll('#pageBody .tbl--tariffs tbody tr').length,
      banner: !!document.querySelector('#pageBody .forecast--banner'),
    }));
    // eigenes Angebot eintragen
    await page.evaluate(() => [...document.querySelectorAll('#pageBody button')].find((b) => /Angebot eintragen/.test(b.textContent)).click());
    await sleep(500);
    await page.evaluate(() => {
      const inputs = [...document.querySelectorAll('#sheetBody input')];
      inputs[0].value = 'Testtarif Fix';
      inputs[1].value = '12.5';
      inputs[2].value = '3';
      [...document.querySelectorAll('#sheetBody button')].find((b) => b.textContent === 'Speichern').click();
    });
    await page.waitForFunction(() => /Testtarif Fix/.test(document.getElementById('pageBody').innerText), { timeout: 30000 });
    const after = await page.evaluate(() => document.querySelectorAll('#pageBody .tbl--tariffs tbody tr').length);
    return [
      expect(/Grundlast/.test(r.text) && /\d+ W/.test(r.text) && /Jedes Watt weniger spart/.test(r.text), `Grundlast fehlt: ${r.text.slice(0, 300)}`),
      expect(/Gemessen wird die ruhigste Stunde jedes Tages\. Zeit ändern/.test(r.text.replace(/\s+/g, ' ')), 'Grundlast ohne PV: Hinweis auf die Stunden fehlt'),
      expect(/Spitzen über 10 kW/.test(r.text) && r.cells === 168, `Spitzen/Heatmap fehlen (${r.cells} Zellen)`),
      expect(r.rows >= 5 && /Dein Tarif/.test(r.text) && /aWATTar/.test(r.text), `Tarifvergleich unvollständig (${r.rows} Zeilen)`),
      expect(r.banner && /Nachzahlung ca\.|Guthaben ca\./.test(r.text), 'Jahresabrechnung voraussichtlich fehlt'),
      expect(/Lohnt sich eine PV-Anlage/.test(r.text), 'Verweis auf PV-Rechner fehlt'),
      expect(/Energiegemeinschaft in der Nähe/.test(r.text) && /Gemeinschaften (bei \d{4} )?suchen/.test(r.text), 'Hinweis auf Energiegemeinschaften fehlt'),
      expect(r.charts >= 1, 'Diagramm Grundlast fehlt'),
      expect(after === r.rows + 1, `Eigenes Angebot nicht in der Liste (${after})`),
    ];
  },
});

await scenario('Grundlast: mit PV nachts gemessen, Stunden selbst wählen, ganzer Tag', {
  query: '&pv=1&page=savings&price=19.9',
  checks: async (s, page) => {
    const body = () => page.evaluate(() => document.getElementById('pageBody').innerText);
    const click = (re) => page.evaluate((src) => {
      const b = [...document.querySelectorAll('#pageBody .base-hours button')].find((x) => new RegExp(src).test(x.textContent));
      if (b) b.click();
      return !!b;
    }, re.source);
    const wait = async (re) => {
      try { await page.waitForFunction((src) => new RegExp(src).test(document.getElementById('pageBody').innerText), { timeout: 15000 }, re.source); }
      catch { const t = await body(); throw new Error(`„${re.source}“ kommt nicht: ${t.slice(Math.max(0, t.indexOf('Grundlast')), t.indexOf('Grundlast') + 700).replace(/\n+/g, ' / ')}`); }
    };
    await wait(/Tagsüber deckt deine PV-Anlage/); // erst mit den frischen Zählpunkten, nicht mit denen aus dem Zwischenspeicher
    const auto = await body();
    await click(/Zeit ändern/);
    await wait(/Eigene Zeit/);
    await click(/Eigene Zeit/);
    await wait(/wie von dir eingestellt/);
    // von 2 bis 3 Uhr
    const pick = (i, v) => page.evaluate((idx, val) => {
      const sel = document.querySelectorAll('#pageBody .base-hours-pick select')[idx];
      sel.value = String(val);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }, i, v);
    await pick(0, 2);
    await wait(/ruhigste Stunde zwischen 2 und 5 Uhr/);
    await pick(1, 3);
    await wait(/Gemessen wird zwischen 2 und 3 Uhr/);
    const own = await body();
    const stored = await page.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { const v = localStorage.getItem(localStorage.key(i)); if (v && v.includes('"baseHours"')) return JSON.parse(v).baseHours; } return null; });
    await click(/Ganzer Tag/);
    await wait(/ruhigste Stunde jedes Tages, wie von dir eingestellt/);
    const all = await body();
    await click(/Automatisch/);
    await wait(/ruhigste Stunde nachts zwischen 0 und 5 Uhr/);
    const back = await page.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { const v = localStorage.getItem(localStorage.key(i)); if (v && v.includes('"baseHours"')) return true; } return false; });
    await click(/Fertig/);
    const w = (t) => { const m = /(\d+)\sW\n/.exec(t.slice(t.indexOf('Grundlast'))); return m ? Number(m[1]) : null; };
    return [
      expect(/Gemessen wird die ruhigste Stunde nachts zwischen 0 und 5 Uhr\. Tagsüber deckt deine PV-Anlage/.test(auto), `Automatik mit PV fehlt: ${JSON.stringify(auto.slice(auto.indexOf('dauernd'), auto.indexOf('dauernd') + 330))}`),
      expect(/Gemessen wird zwischen 2 und 3 Uhr, wie von dir eingestellt/.test(own), `Eigene Zeit fehlt: ${own.slice(0, 400)}`),
      expect(stored && stored.from === 2 && stored.to === 3, `Einstellung nicht gespeichert: ${JSON.stringify(stored)}`),
      expect(/ruhigste Stunde jedes Tages, wie von dir eingestellt/.test(all), `Ganzer Tag fehlt: ${all.slice(0, 300)}`),
      expect(w(auto) > 0 && w(own) > 0 && w(all) > 0, `Grundlast fehlt (${w(auto)}, ${w(own)}, ${w(all)})`),
      expect(back === false, 'Automatisch räumt die Einstellung nicht weg'),
    ];
  },
});

await scenario('PV-Rechner: Ertrag, Eigenverbrauch, Speicher', {
  query: '&page=pv&price=19.9',
  checks: async (s, page) => {
    await page.evaluate(() => document.querySelector('.pv-form .btn--primary').click());
    await page.waitForFunction(() => /Macht sich bezahlt/.test(document.getElementById('pageBody').innerText), { timeout: 30000 });
    await sleep(600);
    const r = await page.evaluate(() => ({ text: document.getElementById('pageBody').innerText, rows: document.querySelectorAll('#pageBody tbody tr').length, charts: document.querySelectorAll('#pageBody canvas').length }));
    const yieldKwh = Number(((r.text.match(/PV-Ertrag\s*([\d.]+) kWh/) || [])[1] || '0').replace(/\./g, ''));
    return [
      expect(yieldKwh > 5000 && yieldKwh < 8500, `Ertrag 6 kWp unplausibel: ${yieldKwh}`),
      expect(/Selbst genutzt/.test(r.text) && /Unabhängigkeit/.test(r.text), 'Kennzahlen fehlen'),
      expect(r.rows >= 4, `Speichervergleich fehlt (${r.rows})`),
      expect(r.charts >= 1, 'Monatsdiagramm fehlt'),
      expect(/PVGIS/.test(r.text), 'Quelle PVGIS fehlt'),
    ];
  },
});

await scenario('Speicher-Rechner mit vorhandener PV-Anlage', {
  query: '&pv=1&page=pv&price=19.9',
  checks: async (s, page) => {
    await page.evaluate(() => document.querySelector('.pv-form .btn--primary').click());
    await page.waitForFunction(() => /Macht sich bezahlt/.test(document.getElementById('pageBody').innerText), { timeout: 30000 });
    const t = await page.evaluate(() => document.getElementById('pageBody').innerText);
    const less = Number(((t.match(/Weniger Strombezug\s*([\d.]+) kWh/) || [])[1] || '0').replace(/\./g, ''));
    return [expect(less > 200, `Speicher bringt nichts? ${less}`), expect(/Speichergrößen/.test(t), 'Vergleich fehlt')];
  },
});

await scenario('Tarifliste: Tarif wählen, früheren Tarif wählen, Neukundentarife im Vergleich', {
  query: '&page=tariff',
  checks: async (s, page) => {
    const click = (re) => page.evaluate((src) => [...document.querySelectorAll('#pageBody button, #sheetBody button')].find((b) => new RegExp(src).test(b.textContent)).click(), re);
    await click('Tarif aus der Liste wählen');
    await page.waitForFunction(() => document.querySelectorAll('#sheetBody .cat-item').length > 0, { timeout: 10000 });
    const items = await page.evaluate(() => [...document.querySelectorAll('#sheetBody .cat-item')].map((b) => b.textContent));
    await click('^Fix 12');
    await sleep(500);
    const ap = await page.evaluate(() => [...document.querySelectorAll('#pageBody input[type=number]')][0].value);
    const name = await page.evaluate(() => document.querySelector('#pageBody input[type=text]').value);
    // früherer Tarif: ältester Preis von „Fix 12“
    await click('Aus der Tarifliste');
    await page.waitForFunction(() => document.querySelectorAll('#sheetBody .cat-item').length > 0, { timeout: 10000 });
    await page.evaluate(() => { const d = document.querySelector('#sheetBody input[type=date]'); d.value = `${new Date().getFullYear() - 2}-06-01`; d.dispatchEvent(new Event('change')); });
    await sleep(300);
    const old = await page.evaluate(() => [...document.querySelectorAll('#sheetBody .cat-item')].map((b) => b.textContent).join(' | '));
    await click('^Fix 12');
    await sleep(800);
    const hist = await page.evaluate(() => document.getElementById('pageBody').innerText);
    return [
      expect(items.some((x) => /Heimatstrom/.test(x)) && !items.some((x) => /Wasserkraft/.test(x)), `Netzgebiet nicht gefiltert: ${items.join(' | ')}`),
      expect(ap === '15.9' && /Musterstrom Fix 12/.test(name), `Formular nicht ausgefüllt (${ap}, ${name})`),
      expect(/24,90 ct/.test(old), `Früherer Preis fehlt: ${old.slice(0, 200)}`),
      expect(/Musterstrom Fix 12/.test(hist) && /24,9/.test(hist), 'Früherer Tarif nicht eingetragen'),
    ];
  },
});

await scenario('Anmeldeseite nach „Demo beenden“', {
  query: '&period=month',
  shot: 'anmeldung',
  actions: async (page) => {
    if (await page.$eval('.menu-btn', (b) => getComputedStyle(b).display !== 'none')) { await page.click('#pageUsage .menu-btn'); await sleep(350); }
    await page.evaluate(() => [...document.querySelectorAll('.nav-item')].find((b) => b.textContent.includes('Demo beenden')).click());
    await sleep(500);
    await page.evaluate(() => { document.querySelector('#heroValue').textContent = 'x'; }); // Summen-Prüfung gilt hier nicht
  },
  checks: async (s, page) => [expect(await page.$eval('#login', (el) => !el.hidden), 'Anmeldeseite nicht sichtbar'), expect(/von geister-it/.test(s.text), 'Marke auf der Anmeldeseite fehlt')],
});

await scenario('Datei-Import: anderer Netzbetreiber, Datei lesen, weiterarbeiten, beenden', {
  query: '&period=month',
  checks: async (s, page) => {
    const { mkdtemp, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const dir = await mkdtemp(resolve(tmpdir(), 'netzblick-import-'));
    const p2 = (n) => String(n).padStart(2, '0');
    // 30 Tage Viertelstundenwerte im November 2026, wie ein Export „Datum; Zeit von; Zeit bis; Verbrauch“
    let csv = 'Datum;Zeit von;Zeit bis;Verbrauch [kWh]\n';
    for (let d = 1; d <= 30; d++) for (let q = 0; q < 96; q++) {
      const h = Math.floor(q / 4), m = (q % 4) * 15, e = (q + 1) % 96;
      const v = 0.05 + (h >= 18 && h < 21 ? 0.4 : h >= 7 && h < 9 ? 0.2 : 0) + (d % 7) * 0.003;
      csv += `${p2(d)}.11.2026;${p2(h)}:${p2(m)}:00;${p2(Math.floor(e / 4))}:${p2((e % 4) * 15)}:00;${v.toFixed(3).replace('.', ',')}\n`;
    }
    const good = resolve(dir, 'Verbrauch_2026-11.csv');
    const bad = resolve(dir, 'Rechnung_4711.csv');
    const more = resolve(dir, 'Verbrauch_2026-12.csv');
    await writeFile(good, csv);
    await writeFile(bad, 'Kunde;Max Mustermann\nRechnung;4711\nBetrag;123,45\nOrt;Wien\n');
    await writeFile(more, 'Messzeitpunkt;Verbrauch (kWh)\n' + Array.from({ length: 96 * 2 }, (_, i) => { const t = new Date(2026, 11, 1, 0, (i + 1) * 15); return `${p2(t.getDate())}.${p2(t.getMonth() + 1)}.${t.getFullYear()} ${p2(t.getHours())}:${p2(t.getMinutes())};0,100`; }).join('\n'));
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    const text = () => page.evaluate(() => document.body.innerText);
    const visible = (sel) => page.evaluate((x) => { const el = document.querySelector(x); return !!el && !el.hidden && el.offsetParent !== null; }, sel);
    const waitDash = () => page.waitForFunction(() => !document.querySelector('#dash').hidden && document.querySelector('#heroValue')?.textContent.trim().length > 1 && !document.body.classList.contains('is-loading'), { timeout: 20000 });
    const problems = [];
    const check = (cond, msg) => { if (!cond) problems.push(msg); };
    // Fehler im Programm zählen auch während dieser Schritte
    page.on('pageerror', (e) => problems.push(`Fehler im Programm: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) problems.push(`Konsolenfehler: ${m.text()}`); });
    // Datei wählen wie ein Mensch: auf den Knopf tippen, im Dateidialog die Datei nehmen
    const upload = async (label, file) => {
      const [chooser] = await Promise.all([
        page.waitForFileChooser({ timeout: 8000 }),
        page.evaluate((t) => [...document.querySelectorAll('button')].find((b) => b.offsetParent !== null && b.textContent.trim() === t).click(), label),
      ]);
      await chooser.accept([file]);
    };

    // ohne gewählten Netzbetreiber starten: Auswahl, Wiener Netze führt zum Datei-Import
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.operator; delete x.source; delete x.mode; localStorage.setItem('nb.settings', JSON.stringify(x)); localStorage.removeItem('nb.seenVersion'); });
    await page.goto(base, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => !document.querySelector('#opPick').hidden, { timeout: 10000 });
    const pick = await text();
    check(/Netz Burgenland\s+Burgenland\s+Anmelden/.test(pick) && /Wiener Netze\s+Wien\s+Mit Datei/.test(pick), `Auswahl zeigt nicht „Anmelden“ und „Mit Datei“: ${pick.slice(0, 300)}`);
    await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /Wiener Netze/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#impBox').hidden, { timeout: 5000 });
    const box = await page.$eval('#impBox', (el) => el.innerText);
    check(/Mit einer Datei aus dem Portal starten/.test(box) && /die es im Portal von Wiener Netze zum Herunterladen gibt/.test(box) && /Im Portal von Wiener Netze anmelden/.test(box) && /bleibt auf deinem Gerät/.test(box), `Import-Seite unvollständig: ${box.slice(0, 300)}`);
    check(!(await visible('#loginForm')) && !(await visible('#user')), 'Anmeldefelder sind beim Datei-Import sichtbar');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import-start.png`, fullPage: true });

    // eine Datei ohne Messwerte: Erklärung und der Aufbau ohne Inhalte, nichts wird gesendet
    await upload('Datei auswählen', bad);
    await page.waitForFunction(() => !document.querySelector('#impMsg').hidden, { timeout: 8000 });
    const fail = await page.$eval('#impMsg', (el) => el.innerText);
    check(/keine Verbrauchswerte erkannt/.test(fail) && /Per E-Mail senden/.test(fail), `Hinweis bei unlesbarer Datei fehlt: ${fail.slice(0, 200)}`);
    check(!/Mustermann|4711|123,45/.test(fail) && /aaaaa;aaa aaaaaaaaaa/.test(fail), `Bericht zeigt Inhalte der Datei: ${fail.slice(0, 400)}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import-fehler.png`, fullPage: true });

    // die richtige Datei: die App öffnet sich im letzten Monat mit Werten
    await upload('Datei auswählen', good);
    await waitDash();
    // wie bei jeder Ersteinrichtung fragt Netzblick nach der Ansicht
    await page.waitForFunction(() => document.querySelector('.mode-card') && !document.querySelector('#sheet').hidden, { timeout: 8000 });
    await sleep(400);
    await page.evaluate(() => [...document.querySelectorAll('.mode-card')].find((b) => /Ausführlich/.test(b.textContent)).click());
    await sleep(700);
    const dash = await page.evaluate(() => ({ title: document.querySelector('#periodTitle').textContent, hero: document.querySelector('#heroValue').textContent, text: document.body.innerText, nav: [...document.querySelectorAll('.nav-item[data-nav]')].map((b) => b.dataset.nav) }));
    check(/November 2026/.test(dash.title), `nicht im Monat der Datei: ${dash.title}`);
    check(/\d/.test(dash.hero) && !/^0\b/.test(dash.hero.trim()), `keine Summe aus der Datei: ${dash.hero}`);
    check(!dash.nav.includes('billing') && !dash.nav.includes('account') && dash.nav.includes('costs') && dash.nav.includes('settings'), `Menü passt nicht zum Import: ${dash.nav.join(',')}`);
    check(/Werte aus deinen importierten Dateien/.test(dash.text) && /nicht von Wiener Netze/.test(dash.text), 'Fußzeile nennt den Import nicht');
    check(!/\bnull\b|undefined|NaN/.test(dash.text), 'null/undefined/NaN auf der Startseite nach dem Import');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import-verbrauch.png` });

    // Kosten: gerechnet wird mit den Netzentgelten des Netzbereichs Wien
    await openMenuItem(page, 'costs');
    await page.waitForFunction(() => document.querySelector('#pageTitle').textContent === 'Kosten', { timeout: 8000 });
    await sleep(500);
    const costs = await page.$eval('#pageBody', (el) => el.innerText);
    check(/Netzentgelte: Netzbereich Wien/.test(costs) && /2026 und 2027 laut Verordnung/.test(costs), `Hinweis zum Netzbereich fehlt: ${costs.slice(0, 300)}`);
    check(!/\bnull\b|undefined|NaN/.test(costs), 'null/undefined/NaN auf der Kostenseite');
    // die übrigen Auswertungen laufen mit den importierten Werten, ohne Kundenportal
    for (const [id, title] of [['savings', 'Sparen'], ['power', 'Leistung'], ['tariff', 'Strompreis'], ['spot', 'Börsenpreis'], ['geist', 'Frag den Geist'], ['info', 'Info']]) {
      await openMenuItem(page, id);
      await page.waitForFunction((t) => document.querySelector('#pageTitle').textContent === t, { timeout: 8000 }, title);
      await sleep(1500);
      const body = await page.$eval('#pageBody', (el) => el.innerText);
      check(body.trim().length > 80, `Seite ${title} ist leer`);
      const m = /\bnull\b|undefined|NaN/.exec(body);
      check(!m, `null/undefined/NaN auf der Seite ${title}: …${body.slice(Math.max(0, (m || {}).index - 60), ((m || {}).index || 0) + 40)}…`);
      // Strompreis: Arbeitspreis Netz für Wien (2026: 6,98 ct netto = 8,38 ct brutto), nicht der von Netz Burgenland
      if (id === 'tariff') check(body.includes(ctGross(GRID_BY_AREA.wien[THIS_YEAR].nm.ap)) && !body.includes(ctGross(GRID_BY_AREA.burgenland[THIS_YEAR].nm.ap)), `Strompreis zeigt nicht die Netzpreise von Wien: ${body.slice(0, 700)}`);
      if (['costs', 'tariff', 'power'].includes(id)) check(/Wiener Netze|Netzbereich Wien/.test(body) && !/von Netz Burgenland(?! oder einem anderen)/.test(body), `${title} nennt noch Netz Burgenland: ${(/.{60}von Netz Burgenland.{40}/.exec(body) || [''])[0]}`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import-${id}.png`, fullPage: true });
    }

    // Einstellungen: weitere Datei (Zeitpunkt am Ende des Intervalls) ergänzt die Werte
    await openMenuItem(page, 'settings');
    await page.waitForFunction(() => /Importierte Dateien/.test(document.querySelector('#pageBody').innerText), { timeout: 8000 });
    const before = await page.$eval('#pageBody', (el) => el.innerText);
    check(/2\.880 Werte, die neuesten vom 30\.11\.2026/.test(before), `Stand des Imports fehlt: ${before.slice(0, 300)}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import-einstellungen.png` });
    await upload('Weitere Datei importieren', more);
    await page.waitForFunction(() => /3\.072 Werte, die neuesten vom 02\.12\.2026/.test(document.querySelector('#pageBody')?.innerText || ''), { timeout: 15000 });
    const told = () => page.$eval('#toast', (el) => (el.hidden ? '' : el.textContent));
    check(/^Gelesen: 192 Viertelstundenwerte \(Verbrauch\) von 01\.12\.2026 bis 02\.12\.2026\.$/.test(await told()), `Meldung nach dem Import: ${await told()}`);
    // eine alte Excel-Datei wird direkt gelesen
    await upload('Weitere Datei importieren', resolve('test/fixtures/netzooe.xls'));
    await page.waitForFunction(() => /ersetzt/.test(document.querySelector('#toast').textContent), { timeout: 15000 }).catch(() => {});
    check(/^\d\d vorhandene Werte wurden ersetzt\.$/.test(await told()), `Excel-Datei: ${await told()}`); // dieselben Zeitpunkte, andere Beträge
    // Übersicht je Zähler; die Richtung lässt sich umstellen und zurückstellen
    const meter = () => page.$eval('.imp-meter', (el) => el.innerText.replace(/\n+/g, ' | '));
    check(/^Zähler 1 \| Verbrauch: Viertelstundenwerte, 01\.11\.2026 bis 02\.12\.2026 \| Auf Einspeisung ändern$/.test(await meter()), `Übersicht je Zähler: ${await meter()}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import-zaehler.png` });
    for (const [label, want] of [['Auf Einspeisung ändern', /Einspeisung: Viertelstundenwerte.*Auf Verbrauch ändern/], ['Auf Verbrauch ändern', /Verbrauch: Viertelstundenwerte.*Auf Einspeisung ändern/]]) {
      await page.evaluate((t) => [...document.querySelectorAll('.imp-meter button')].find((b) => b.textContent === t).click(), label);
      await page.waitForFunction((src) => new RegExp(src).test((document.querySelector('.imp-meter')?.innerText || '').replace(/\n+/g, ' | ')), { timeout: 15000 }, want.source).catch(() => {});
      check(want.test(await meter()), `Richtung umstellen (${label}): ${await meter()}`);
    }

    // Feedback: eigener Text, darunter Version und Art des Geräts, sonst nichts
    await page.evaluate(() => [...document.querySelectorAll('.nav-item')].find((b) => /Feedback geben/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#sheet').hidden && document.querySelector('.feedback-text'), { timeout: 5000 });
    await sleep(400);
    const fb = await page.$eval('#sheetBody', (el) => el.innerText);
    check(/Netzblick \S+, Web/.test(fb) && /Netzbetreiber: Wiener Netze, Datenquelle: Datei-Import/.test(fb) && /Seite: Einstellungen/.test(fb), `Angaben zum Feedback fehlen: ${fb.slice(0, 400)}`);
    check(!/Mozilla|AppleWebKit|AT00\d/.test(fb), `Feedback enthält die Kennung des Browsers oder einen Zählpunkt: ${fb.slice(0, 400)}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/feedback.png` });
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Per E-Mail senden/.test(b.textContent)).click());
    await sleep(200);
    check(/Schreib zuerst ein paar Worte/.test(await page.$eval('#sheetBody', (el) => el.innerText)), 'leeres Feedback wird nicht abgefangen');
    await page.keyboard.press('Escape');
    await sleep(400);

    // neu laden: die importierten Werte sind noch da
    await page.goto(base, { waitUntil: 'networkidle0' });
    await waitDash();
    check(/Dezember 2026/.test(await page.$eval('#periodTitle', (el) => el.textContent)), 'nach dem Neustart nicht beim neuesten Monat');

    check(!(await visible('#banner')), 'Hinweis auf alte Werte ohne Grund');

    // Werte aus Version 1.21 und älter: bei Netzbetreibern mit damals falsch gelesenen Dateien kommt ein Hinweis
    await page.evaluate(() => new Promise((res, rej) => {
      const x = JSON.parse(localStorage.getItem('nb.settings')); x.operator = 'tirol'; localStorage.setItem('nb.settings', JSON.stringify(x));
      const r = indexedDB.open('netzblick-import', 1);
      r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), kv = t.objectStore('kv'), q = kv.get('meta'); q.onsuccess = () => { delete q.result.reader; kv.put(q.result, 'meta'); }; t.oncomplete = () => { r.result.close(); res(); }; };
      r.onerror = () => rej(r.error);
    }));
    await page.goto(base, { waitUntil: 'networkidle0' });
    await waitDash();
    await page.waitForFunction(() => !document.querySelector('#banner').hidden, { timeout: 5000 }).catch(() => {});
    const old = await page.$eval('#banner', (el) => (el.hidden ? '' : el.innerText));
    check(/manche Dateien von TINETZ bisher falsch gelesen/.test(old) && /Import beenden/.test(old), `Hinweis auf falsch gelesene Dateien: ${old}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import-alt.png` });

    // Import beenden: nachfragen, löschen, zurück zur Auswahl
    if (await page.$eval('.menu-btn', (b) => getComputedStyle(b).display !== 'none')) { await page.click('#pageUsage .menu-btn'); await sleep(350); }
    await page.evaluate(() => [...document.querySelectorAll('.nav-item')].find((b) => /Import beenden/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#sheet').hidden && /Löschen und beenden/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    await sleep(350);
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Löschen und beenden/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#login').hidden && !document.querySelector('#opPick').hidden, { timeout: 8000 });
    await page.goto(base, { waitUntil: 'networkidle0' });
    check(await visible('#opPick'), 'nach dem Beenden startet die App nicht mit der Auswahl');
    const left = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('netzblick-import', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').count(); q.onsuccess = () => res(q.result); }; r.onerror = () => res(-1); }));
    check(left === 0, `importierte Werte nicht gelöscht: ${left} Einträge`);

    // aufräumen für die nächsten Szenarien
    await page.evaluate((v) => { if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); }, saved);
    return problems;
  },
});

await scenario('Datei-Import: Zähler aus einem anderen Netz, Einspeisung, Vergleich mit Lücken', {
  query: '&period=month',
  checks: async (s, page) => {
    const { mkdtemp, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const dir = await mkdtemp(resolve(tmpdir(), 'netzblick-import-'));
    const p2 = (n) => String(n).padStart(2, '0');
    const problems = [];
    const check = (cond, msg) => { if (!cond) problems.push(msg); };
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    page.on('pageerror', (e) => problems.push(`Fehler im Programm: ${e.message}`));
    // die Zeit im Browser kann verstellt sein (HEUTE); die Datei reicht bis gestern und beginnt im Dezember des Vorjahres
    const today = await page.evaluate(() => { const d = new Date(); return [d.getFullYear(), d.getMonth(), d.getDate()]; });
    const lines = ['Zählpunkt;AT0020000000000000000000012345678;', 'Messzeitpunkt;Verbrauch (kWh);Einspeisung (kWh)'];
    const end = Date.UTC(...today);
    for (let t = Date.UTC(today[0] - 1, 11, 1); t < end; t += 900000) {
      const e = new Date(t + 900000), h = new Date(t).getUTCHours();
      lines.push(`${p2(e.getUTCDate())}.${p2(e.getUTCMonth() + 1)}.${e.getUTCFullYear()} ${p2(e.getUTCHours())}:${p2(e.getUTCMinutes())};${h >= 18 && h < 21 ? '0,350' : '0,050'};${h >= 9 && h < 16 ? '0,400' : '0,000'}`);
    }
    const file = resolve(dir, 'Export.csv');
    await writeFile(file, lines.join('\n'));
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.operator; delete x.source; delete x.mode; localStorage.setItem('nb.settings', JSON.stringify(x)); localStorage.removeItem('nb.seenVersion'); });
    await page.goto(base, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => !document.querySelector('#opPick').hidden, { timeout: 10000 });
    await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /Wiener Netze/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#impBox').hidden, { timeout: 5000 });
    check(/den „Datenexport“ öffnen/.test(await page.$eval('#impSteps', (el) => el.innerText)), 'der Weg zur Datei im Portal der Wiener Netze fehlt');
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), page.click('#impPick')]);
    await chooser.accept([file]);
    await page.waitForFunction(() => document.querySelector('.mode-card') && !document.querySelector('#sheet').hidden, { timeout: 30000 });
    // die Zählpunktnummer verrät den Netzbetreiber
    const told = await page.$eval('#toast', (el) => el.textContent);
    check(/Viertelstundenwerte \(Verbrauch und Einspeisung\)/.test(told) && /Laut Zählpunktnummer ist Netz Niederösterreich der Netzbetreiber/.test(told), `Meldung nach dem Import: ${told}`);
    await page.evaluate(() => [...document.querySelectorAll('.mode-card')].find((b) => /Ausführlich/.test(b.textContent)).click());
    await sleep(700);
    const tap = (t) => page.evaluate((x) => [...document.querySelectorAll('#pageUsage button')].find((b) => b.textContent.trim() === x && b.offsetParent).click(), t);
    const usage = () => page.$eval('#pageUsage', (el) => el.innerText.replace(/\s+/g, ' '));
    check(/Netzentgelten für Niederösterreich/.test(await usage()), 'gerechnet wird nicht mit den Netzpreisen von Niederösterreich');
    // Jahr: vom Vorjahr gibt es nur den Dezember. Verglichen werden nur Tage, für die es beide Werte gibt
    await tap('Jahr');
    await sleep(1500);
    const year = await usage();
    const december = today[1] === 11;
    check(december ? /gleich viel wie \d{4} an (den \d+ Tagen|dem einen Tag), für (die|den) es beide Werte gibt/.test(year) : !/mehr als \d{4}/.test(year), `Vergleich mit einem Rumpfjahr: ${year.slice(0, 400)}`);
    // Einspeisung hat eigene Kennzahlen und Worte
    await tap('Bezug');
    await sleep(700);
    await tap('Monat');
    await sleep(1500);
    const feed = await usage();
    check(/^Einspeisung/.test(feed) && /Bester Tag/.test(feed) && /Mittags 10–15 Uhr/.test(feed), `Kennzahlen der Einspeisung: ${feed.slice(0, 700)}`);
    check(!/Grundlast|Nachts 22|Anteil am Verbrauch|Strom gebraucht|Mittlerer Verbrauch|Netzentgelten/.test(feed), `Einspeisung spricht vom Verbrauch: ${(/.{40}(?:Grundlast|Nachts 22|Anteil am Verbrauch|Strom gebraucht|Mittlerer Verbrauch|Netzentgelten).{30}/.exec(feed) || [''])[0]}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/einspeisung.png`, fullPage: true });
    // aufräumen
    await page.evaluate((v) => new Promise((res) => { if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); const r = indexedDB.open('netzblick-import', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = () => { r.result.close(); res(); }; }; }), saved);
    return problems;
  },
});
await scenario('Im Portal holen: Dateien aus dem Fenster des Portals, nichts angekommen, Fenster geht nicht auf', {
  query: '&period=month',
  checks: async (s, page) => {
    const p2 = (n) => String(n).padStart(2, '0');
    const problems = [];
    const check = (cond, msg) => { if (!cond) problems.push(msg); };
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    page.on('pageerror', (e) => problems.push(`Fehler im Programm: ${e.message}`));
    // das Fenster des Portals ist hier ersetzt: window.__come = was es liefert
    await page.evaluateOnNewDocument(() => {
      window.__asked = [];
      window.__nbTestPortal = async (o) => {
        window.__asked.push({ url: o.url, title: o.title, texts: Object.keys(o.texts).sort().join() });
        const come = JSON.parse(sessionStorage.getItem('__come') || '[]');
        if (come === 'kaputt') throw new Error('geht nicht auf');
        return come.map(([name, text]) => ({ name, data: new TextEncoder().encode(text) }));
      };
      const real = window.console.error; window.console.error = (...a) => { if (!/geht nicht auf/.test(String(a[0]))) real(...a); };
    });
    const come = (v) => page.evaluate((x) => sessionStorage.setItem('__come', JSON.stringify(x)), v);
    const day = (d, m, kwh) => `Datum;Zeit von;Zeit bis;Verbrauch [kWh]\n${Array.from({ length: 96 }, (_, q) => `${p2(d)}.${p2(m)}.2026;${p2(Math.floor(q / 4))}:${p2((q % 4) * 15)}:00;${p2(Math.floor(((q + 1) % 96) / 4))}:${p2(((q + 1) % 4) * 15)}:00;${kwh}`).join('\n')}\n`;
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.operator; delete x.source; delete x.mode; localStorage.setItem('nb.settings', JSON.stringify(x)); localStorage.removeItem('nb.seenVersion'); });
    await page.goto(base, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => !document.querySelector('#opPick').hidden, { timeout: 10000 });
    check(/Wiener Netze\s+Wien\s+Aus dem Portal/.test(await page.$eval('#opList', (el) => el.innerText)), 'Auswahl nennt das Portal nicht');
    // LINZ NETZ: Netzblick kennt die Adresse des Portals nicht, man trägt sie ein
    await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /LINZ NETZ/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#impBox').hidden && !document.querySelector('#impAddressBox').hidden, { timeout: 5000 });
    check(/Unten die Adresse des Portals eintragen/.test(await page.$eval('#impSteps', (el) => el.innerText)), 'Anleitung nennt die Adresse nicht');
    await page.type('#impAddress', 'kein Portal');
    await page.click('#impPortal');
    await sleep(200);
    check(/Trag die Adresse ein/.test(await page.$eval('#impMsg', (el) => el.innerText)) && !(await page.evaluate(() => window.__asked.length)), 'unbrauchbare Adresse wird nicht abgefangen');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/portal-adresse.png`, fullPage: true });
    await page.$eval('#impAddress', (el) => { el.value = ''; });
    await page.type('#impAddress', 'portal.beispiel.at/login');
    await come([]);
    await page.click('#impPortal');
    await page.waitForFunction(() => window.__asked.length === 1, { timeout: 5000 });
    check((await page.evaluate(() => window.__asked[0].url)) === 'https://portal.beispiel.at/login' && (await page.evaluate(() => JSON.parse(localStorage.getItem('nb.settings')).portals.linz)) === 'https://portal.beispiel.at/login', 'eingetragene Adresse nicht benutzt oder nicht gespeichert');
    await page.evaluate(() => { window.__asked = []; document.querySelector('#impChange').click(); });
    await sleep(300);
    await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /Wiener Netze/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#impBox').hidden && !document.querySelector('#impPortal').hidden, { timeout: 5000 });
    await sleep(300);
    check(await page.$eval('#impAddressBox', (el) => el.hidden), 'Adresse wird abgefragt, obwohl Netzblick sie kennt');
    const box = await page.$eval('#impBox', (el) => el.innerText);
    check(/Auf „Im Portal holen“ tippen und dich bei Wiener Netze anmelden/.test(box) && /Netzblick liest dein Passwort nicht/.test(box) && /Datei auswählen, die schon da ist/.test(box), `Anleitung zum Portal-Fenster: ${box.slice(0, 500)}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/portal-holen.png`, fullPage: true });

    // nichts heruntergeladen: sagen, wie es sonst geht
    await come([]);
    await page.click('#impPortal');
    await page.waitForFunction(() => !document.querySelector('#impMsg').hidden, { timeout: 5000 });
    const none = await page.$eval('#impMsg', (el) => el.innerText);
    check(/Es ist keine Datei angekommen/.test(none) && /Portal im Browser öffnen/.test(none), `Hinweis ohne Datei: ${none}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/portal-nichts.png`, fullPage: true });
    // das Fenster geht nicht auf
    await come('kaputt');
    await page.click('#impPortal');
    await page.waitForFunction(() => /ließ sich nicht öffnen/.test(document.querySelector('#impMsg').innerText), { timeout: 5000 }).catch(() => problems.push('keine Meldung, wenn das Fenster nicht aufgeht'));

    // zwei Dateien auf einmal, eine davon ohne Messwerte
    await come([['Verbrauch.csv', day(2, 11, '0,100') + day(3, 11, '0,200').split('\n').slice(1).join('\n')], ['Rechnung.csv', 'Kunde;Max\nBetrag;12,30\n']]);
    await page.click('#impPortal');
    await page.waitForFunction(() => document.querySelector('.mode-card') && !document.querySelector('#sheet').hidden, { timeout: 15000 });
    const asked = await page.evaluate(() => window.__asked);
    check(asked.length === 3 && asked.every((a) => a.url === 'https://smartmeter-web.wienernetze.at/' && a.texts === 'busy,fail,got'), `Aufruf des Fensters: ${JSON.stringify(asked)}`);
    const told = await page.$eval('#toast', (el) => el.textContent);
    check(/192 Viertelstundenwerte/.test(told), `Meldung nach dem Holen: ${told}`);
    await page.evaluate(() => [...document.querySelectorAll('.mode-card')].find((b) => /Ausführlich/.test(b.textContent)).click());
    await sleep(700);

    // später: neue Werte wieder aus dem Portal
    await openMenuItem(page, 'settings');
    await page.waitForFunction(() => /Neue Werte im Portal holen/.test(document.querySelector('#pageBody').innerText), { timeout: 8000 });
    check(/Rechnung\.csv/.test(await page.$eval('#pageBody', (el) => el.innerText)), 'die Datei ohne Messwerte wird in den Einstellungen nicht erklärt');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/portal-einstellungen.png`, fullPage: true });
    const fetchNew = () => page.evaluate(() => [...document.querySelectorAll('#pageBody .btn')].find((b) => b.textContent === 'Neue Werte im Portal holen').click());
    await come([]);
    await fetchNew();
    await page.waitForFunction(() => /Es ist keine Datei angekommen/.test(document.querySelector('#pageBody').innerText), { timeout: 5000 }).catch(() => problems.push('kein Hinweis in den Einstellungen, wenn nichts ankommt'));
    await come([['Neu.csv', day(4, 11, '0,300')]]);
    await fetchNew();
    await page.waitForFunction(() => /288 Werte, die neuesten vom 04\.11\.2026/.test(document.querySelector('#pageBody').innerText), { timeout: 10000 }).catch(async () => problems.push(`neue Werte nicht übernommen: ${(await page.$eval('#pageBody', (el) => el.innerText)).slice(0, 400)}`));

    // am Computer: Datei ins Fenster ziehen
    const drop = (type) => page.evaluate((t, text) => { const d = new DataTransfer(); d.items.add(new File([text], 'Gezogen.csv')); document.body.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: d })); return document.body.classList.contains('is-dropping'); }, type, day(4, 11, '0,350'));
    check((await drop('dragover')) === true, 'kein Hinweis, während eine Datei über dem Fenster ist');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/portal-ziehen.png` });
    check((await drop('drop')) === false, 'Hinweis bleibt nach dem Loslassen stehen');
    await page.waitForFunction(() => /96 vorhandene Werte wurden ersetzt/.test(document.querySelector('#toast').textContent), { timeout: 10000 }).catch(async () => problems.push(`gezogene Datei nicht gelesen: ${await page.$eval('#toast', (el) => el.textContent)}`));

    // alte Werte: Hinweis auf der Startseite, ein Tipp holt neue, danach ist man wieder dort
    await openMenuItem(page, 'usage');
    await page.waitForFunction(() => /Deine neuesten Werte sind vom 04\.11\.2026/.test(document.querySelector('#ratgeber').innerText), { timeout: 20000 }).catch(() => problems.push('Hinweis auf alte Werte fehlt auf der Startseite'));
    check(/Werte aus deinen importierten Dateien\. Neue Werte im Portal holen/.test((await page.$eval('#foot', (el) => el.innerText)).replace(/\s+/g, ' ')), `Fußzeile: ${await page.$eval('#foot', (el) => el.innerText)}`);
    if (process.env.SHOTS) { await page.evaluate(() => document.querySelector('#ratgeber').scrollIntoView({ block: 'center' })); await sleep(400); await page.screenshot({ path: `${process.env.SHOTS}/portal-hinweis.png` }); }
    await come([['Neuer.csv', day(5, 11, '0,400')]]);
    await page.evaluate(() => [...document.querySelectorAll('#ratgeber .btn')].find((b) => b.textContent === 'Im Portal holen').click());
    await page.waitForFunction(() => /Gelesen: 96 Viertelstundenwerte/.test(document.querySelector('#toast').textContent) && !document.querySelector('#toast').hidden, { timeout: 10000 }).catch(() => problems.push('neue Werte von der Startseite aus nicht übernommen'));
    await sleep(500);
    check(await page.evaluate(() => !document.querySelector('#pageUsage').hidden && /November 2026/.test(document.querySelector('#periodTitle').textContent)), 'nach dem Holen von der Startseite aus nicht wieder dort');
    // gestern und heute gibt es keine Werte: sagen, bis wann importiert ist
    await page.evaluate(() => [...document.querySelectorAll('#pageUsage button')].find((b) => b.textContent.trim() === 'Tag' && b.offsetParent).click());
    await sleep(1200);
    for (let i = 0; i < 3 && !/Importiert ist bis/.test(await page.$eval('#pageUsage', (el) => el.innerText)); i++) { await page.evaluate(() => document.querySelector('#nextBtn, [aria-label="Nächster Zeitraum"], .period-next')?.click()); await sleep(1200); }
    check(/Importiert ist bis 05\.11\.2026\. Neue Werte im Portal holen/.test((await page.$eval('#pageUsage', (el) => el.innerText)).replace(/\s+/g, ' ')), `leerer Tag: ${(await page.$eval('#pageUsage', (el) => el.innerText)).slice(0, 500)}`);
    await page.evaluate((v) => new Promise((res) => { sessionStorage.removeItem('__come'); if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); const r = indexedDB.open('netzblick-import', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = () => { r.result.close(); res(); }; }; }), saved);
    return problems;
  },
});

await scenario('Rückfrage nach dem Einlesen: Stimmen die Werte? Ja, Nein, nicht fragen, Problem melden', {
  query: '&period=month',
  checks: async (s, page) => {
    const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
    const p2 = (n) => String(n).padStart(2, '0');
    const problems = [];
    const check = (cond, msg) => { if (!cond) problems.push(msg); };
    const shoot = async (name) => { if (process.env.SHOTS) { await sleep(350); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    page.on('pageerror', (e) => problems.push(`Fehler im Programm: ${e.message}`));
    await page.evaluateOnNewDocument(() => {
      window.__nbTestPortal = async () => {
        const come = JSON.parse(sessionStorage.getItem('__come') || '[]');
        if (come === 'kaputt') throw new Error('geht nicht auf');
        return come.map(([name, text]) => ({ name, data: new TextEncoder().encode(text) }));
      };
      const real = window.console.error; window.console.error = (...a) => { if (!/geht nicht auf/.test(String(a[0]))) real(...a); };
      // Gegenstelle für Berichte: merkt sich, was käme; sessionStorage.__net = 'weg' | 502 | leer
      window.__nbReportEndpoint = 'https://berichte.test/bericht';
      const realFetch = window.fetch.bind(window);
      window.fetch = async (url, init) => {
        if (String(url) !== window.__nbReportEndpoint) return realFetch(url, init);
        const net = sessionStorage.getItem('__net');
        if (net === 'weg') throw new TypeError('Failed to fetch');
        if (net) return new Response('{"ok":false,"error":"store-failed"}', { status: Number(net) });
        const all = JSON.parse(sessionStorage.getItem('__posted') || '[]'); all.push(JSON.parse(init.body)); sessionStorage.setItem('__posted', JSON.stringify(all));
        return new Response('{"ok":true,"id":"abcd1234"}', { status: 200 });
      };
    });
    const come = (v) => page.evaluate((x) => sessionStorage.setItem('__come', JSON.stringify(x)), v);
    const net = (v) => page.evaluate((x) => sessionStorage.setItem('__net', x), v);
    const posted = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('__posted') || '[]'));
    const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('nb.settings')));
    const press = (sel, label) => page.evaluate((q, t) => { const b = [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === t && x.offsetParent); if (!b) return false; b.click(); return true; }, sel, label);
    const until = (fn, msg, ...args) => page.waitForFunction(fn, { timeout: 8000 }, ...args).catch(() => problems.push(msg));
    const notice = () => page.$eval('#heroNotice', (el) => (el.hidden ? '' : el.innerText));
    const day = (d, m, kwh) => `Datum;Zeit von;Zeit bis;Verbrauch [kWh]\n${Array.from({ length: 96 }, (_, q) => `${p2(d)}.${p2(m)}.2026;${p2(Math.floor(q / 4))}:${p2((q % 4) * 15)}:00;${p2(Math.floor(((q + 1) % 96) / 4))}:${p2(((q + 1) % 4) * 15)}:00;${kwh}`).join('\n')}\n`;
    const start = async (operator) => {
      await page.evaluate((v) => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.operator; delete x.source; x.mode = 'full'; localStorage.setItem('nb.settings', JSON.stringify(x)); localStorage.setItem('nb.seenVersion', v); }, version.split('.').slice(0, 2).join('.'));
      await page.goto(base, { waitUntil: 'networkidle0' });
      await page.waitForFunction(() => !document.querySelector('#opPick').hidden, { timeout: 10000 });
      await page.evaluate((o) => [...document.querySelectorAll('#opList .op')].find((b) => b.textContent.includes(o)).click(), operator);
      await page.waitForFunction(() => !document.querySelector('#impBox').hidden, { timeout: 5000 });
      await sleep(300);
    };
    const endImport = async () => {
      await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('netzblick-import', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = () => { r.result.close(); res(); }; }; }));
    };

    // nichts angekommen: „Problem melden“ mit fester Auswahl, gesendet wird genau der gezeigte Text
    await start('Wiener Netze');
    await come([]);
    await page.click('#impPortal');
    await until(() => /Es ist keine Datei angekommen/.test(document.querySelector('#impMsg').innerText), 'kein Hinweis, wenn nichts ankommt');
    await shoot('rueckfrage-nichts');
    check(await press('#impMsg', 'Problem melden'), 'Knopf „Problem melden“ fehlt, wenn nichts ankommt');
    await sleep(500);
    check(/Was passt nicht\?/.test(await page.$eval('#sheet', (el) => el.innerText)) && await page.evaluate(() => [...document.querySelectorAll('#sheet button')].find((b) => b.textContent === 'Senden').disabled), 'ohne Auswahl lässt sich schon senden');
    check(await press('#sheet', 'Das Herunterladen geht nicht'), 'Auswahl „Das Herunterladen geht nicht“ fehlt');
    const shown = await page.$eval('#sheet .imp-report', (el) => el.textContent);
    await shoot('rueckfrage-problem');
    await press('#sheet', 'Senden');
    await until(() => /Wir schauen uns das an/.test(document.querySelector('#toast').textContent) && document.querySelector('#sheet').hidden, 'nach dem Senden kein Dank oder Fenster bleibt offen');
    const first = (await posted())[0] || {};
    check(first.text === shown && /^Rückmeldung: Das Herunterladen geht nicht\nNetzbetreiber: Wiener Netze\nWeg: Im Portal geholt \(smartmeter-web\.wienernetze\.at\)\nNetzblick: Aufbau der Datei: keine angekommen\nVersion: /.test(shown), `gesendet: ${JSON.stringify(first)}, gezeigt: ${shown}`);
    check(first.operator === 'Wiener Netze' && first.portal === 'Rückmeldung Wiener Netze' && first.kind === 'portal', `Kopf der Meldung: ${JSON.stringify(first)}`);
    // Fenster geht nicht auf: das ist schon ausgewählt
    await come('kaputt');
    await page.click('#impPortal');
    await until(() => /ließ sich nicht öffnen/.test(document.querySelector('#impMsg').innerText), 'keine Meldung, wenn das Fenster nicht aufgeht');
    await press('#impMsg', 'Problem melden');
    await sleep(500);
    check((await page.$eval('#sheet .scout-pick.on', (el) => el.textContent).catch(() => '')) === 'Das Fenster geht nicht auf', 'der Grund ist nicht vorausgewählt');
    await page.keyboard.press('Escape');
    await sleep(400);

    // Datei kommt an: auf der Übersicht steht die Frage
    await come([['Mustermann Verbrauch.csv', day(2, 11, '0,100') + day(3, 11, '0,200').split('\n').slice(1).join('\n')]]);
    await page.click('#impPortal');
    await until(() => !document.querySelector('#heroNotice').hidden, 'nach dem Einlesen kommt keine Frage');
    await sleep(400);
    const q = await notice();
    check(/Stimmen die Werte\?/.test(q) && /bei Wiener Netze selbst keinen Zugang/.test(q) && /Adresse des Portals/.test(q) && /Keine Messwerte/.test(q), `Frage: ${q}`);
    check((await posted()).length === 1, 'ohne Antwort wurde etwas gesendet');
    await shoot('rueckfrage-hell');
    // ohne Verbindung und bei einem Fehler der Gegenstelle bleibt die Frage stehen
    await net('weg');
    await press('#heroNotice', 'Ja, passt');
    await until(() => /Keine Verbindung/.test(document.querySelector('#toast').textContent), 'keine Meldung ohne Verbindung');
    await net('502');
    await press('#heroNotice', 'Ja, passt');
    await until(() => /Senden ging gerade nicht/.test(document.querySelector('#toast').textContent), 'keine Meldung bei einem Fehler der Gegenstelle');
    check(/Stimmen die Werte\?/.test(await notice()) && (await posted()).length === 1, 'Frage verschwindet, obwohl nichts gesendet wurde');
    await net('');
    await press('#heroNotice', 'Ja, passt');
    await until(() => document.querySelector('#heroNotice').hidden && /Danke! Das hilft allen bei Wiener Netze/.test(document.querySelector('#toast').textContent), 'nach „Ja, passt“ bleibt die Frage stehen');
    const yes = (await posted())[1] || {};
    check(/^Rückmeldung: Die Werte stimmen\n/.test(yes.text) && /Aufbau der Datei: CSV, Viertelstundenwerte\n/.test(yes.text) && !/Mustermann|0,1|0,2|2026|AT00/.test(yes.text), `Antwort „Ja“: ${yes.text}`);
    let st = await settings();
    check(!st.ask && st.asked?.wien?.answer === 'ja', `nach „Ja“ gemerkt: ${JSON.stringify([st.ask, st.asked])}`);
    // nie wieder, auch nicht nach neuen Werten
    await page.goto(base, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => !document.querySelector('#dash').hidden && document.querySelector('#heroValue').textContent.trim(), { timeout: 15000 });
    check((await notice()) === '', 'nach dem Neustart wird wieder gefragt');
    await openMenuItem(page, 'settings');
    await come([['Neu.csv', day(4, 11, '0,300')]]);
    await page.waitForFunction(() => /Neue Werte im Portal holen/.test(document.querySelector('#pageBody').innerText), { timeout: 8000 });
    await press('#pageBody', 'Neue Werte im Portal holen');
    await until(() => /288 Werte/.test(document.querySelector('#pageBody').innerText), 'neue Werte nicht übernommen');
    check(!(await settings()).ask, 'nach „Ja“ wird bei neuen Werten wieder gefragt');

    // anderer Netzbetreiber, eigene Datei: „Nein“ mit Grund
    await endImport();
    await start('TINETZ');
    const upload = async () => { const input = await page.$('#impFile'); const { writeFile } = await import('node:fs/promises'); await writeFile('/tmp/nb-rueckfrage.csv', day(2, 11, '0,100')); await input.uploadFile('/tmp/nb-rueckfrage.csv'); };
    await upload();
    await until(() => /bei TINETZ selbst keinen Zugang/.test(document.querySelector('#heroNotice').innerText), 'nach einer eigenen Datei kommt keine Frage');
    await press('#heroNotice', 'Nein');
    await sleep(500);
    await shoot('rueckfrage-nein');
    await press('#sheet', 'Verbrauch und Einspeisung sind vertauscht');
    await press('#sheet', 'Senden');
    await until(() => document.querySelector('#heroNotice').hidden && document.querySelector('#sheet').hidden, 'nach „Nein“ bleibt die Frage stehen');
    const no = (await posted())[2] || {};
    check(no.kind === 'datei' && /^Rückmeldung: Verbrauch und Einspeisung sind vertauscht\nNetzbetreiber: TINETZ\nWeg: Datei ausgewählt\n/.test(no.text), `Antwort „Nein“: ${JSON.stringify(no)}`);
    st = await settings();
    check(st.asked?.tirol?.answer === 'nein' && st.asked?.wien?.answer === 'ja', `nach „Nein“ gemerkt: ${JSON.stringify(st.asked)}`);

    // lieber eine E-Mail: das Fenster für Feedback geht auf, die Frage ist erledigt, gesendet wird nichts
    await endImport();
    await start('Stromnetz Graz');
    await upload();
    await until(() => /Stromnetz Graz/.test(document.querySelector('#heroNotice').innerText), 'keine Frage bei Stromnetz Graz');
    await press('#heroNotice', 'Nein');
    await sleep(400);
    await press('#sheet', 'Per E-Mail');
    await sleep(500);
    check(/Feedback geben/.test(await page.$eval('#sheet', (el) => el.innerText)) && (await notice()) === '' && (await posted()).length === 3 && (await settings()).asked?.graz?.answer === 'nein', 'der Weg über die E-Mail stimmt nicht');

    // über eine Schnittstelle (Salzburg Netz) gibt es weder Portal-Adresse noch Datei
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings')); x.ask = { id: x.operator, way: 'api', file: '', portal: '', at: Date.now() }; localStorage.setItem('nb.settings', JSON.stringify(x)); });
    await page.goto(base, { waitUntil: 'networkidle0' });
    await until(() => /Serviceportal/.test(document.querySelector('#heroNotice').innerText), 'Frage nach der Schnittstelle fehlt');
    check(/Gesendet werden nur Netzbetreiber, Version und Art des Geräts\. Keine Messwerte/.test(await notice()), `Frage nach der Schnittstelle: ${await notice()}`);

    // „Nicht fragen“: nichts wird gesendet
    await endImport();
    await start('Kärnten Netz');
    await upload();
    await until(() => /Kärnten Netz/.test(document.querySelector('#heroNotice').innerText), 'keine Frage bei Kärnten Netz');
    await press('#heroNotice', 'Nicht fragen');
    await sleep(300);
    check((await notice()) === '' && (await posted()).length === 3 && (await settings()).asked?.kaernten?.answer === 'zu', '„Nicht fragen“ sendet etwas oder wirkt nicht');
    await page.evaluate((v) => new Promise((res) => { for (const k of ['__come', '__net', '__posted']) sessionStorage.removeItem(k); if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); localStorage.removeItem('nb.seenVersion'); const r = indexedDB.open('netzblick-import', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = () => { r.result.close(); res(); }; }; }), saved);
    return problems;
  },
});

// Das Skript, das unter Android im Fenster des Portals läuft, im echten Chrome am nachgebauten Portal. Was dort die App
// macht (Downloads melden, Dateien annehmen, notfalls selbst holen), macht hier der Test. Die echten Programme prüft
// .github/workflows/portalfenster.yml.
await scenario('Im Portal holen: Skript im Fenster wie unter Android, alle Arten von Downloads', {
  checks: async () => {
    const { startPortal, compare, PORT } = await import('../portalfenster/portal.mjs');
    const { build } = await import('esbuild');
    // so verkleinert wie in der App
    const out = await build({ entryPoints: [resolve(root, 'src/portalfenster.js')], bundle: true, minify: true, format: 'iife', globalName: 'P', target: ['chrome80'], write: false });
    const scripts = new Function(`${out.outputFiles[0].text}; return P.PORTAL_SCRIPT + '\\n' + P.LINKS_SCRIPT;`)();
    const portal = await startPortal({ tempo: 700 });
    const context = await browser.createBrowserContext();
    const problems = [];
    try {
      const page = await context.newPage();
      const open = new Map(), files = [], native = [];
      const failed = [];
      const take = async (what, id, a, b) => {
        if (what === 'begin') open.set(id, { name: a, size: null, parts: [] });
        const e = open.get(id);
        if (!e) return;
        if (what === 'expect') e.size = a;
        if (what === 'part') e.parts.push(Buffer.from(a, 'base64'));
        if (what === 'failed') { failed.push(e.name); open.delete(id); }
        if (what === 'end') { files.push({ name: a || e.name, data: Buffer.concat(e.parts), size: e.size }); open.delete(id); }
        if (what === 'fallback') {
          native.push(a);
          const cookies = await page.cookies(a);
          const r = await fetch(a, { headers: { cookie: cookies.map((c) => `${c.name}=${c.value}`).join('; ') } });
          const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '');
          files.push({ name: name ? name[1] : b, data: Buffer.from(await r.arrayBuffer()), size: null });
          open.delete(id);
        }
      };
      await page.exposeFunction('nbTake', (j) => take(...JSON.parse(j)));
      await page.evaluateOnNewDocument(() => {
        const send = (...a) => { window.nbTake(JSON.stringify(a)); };
        window.NetzblickPortal = {
          begin: (name) => { const id = Math.floor(Math.random() * 2e9); send('begin', id, name); return id; },
          expect: (id, size) => { send('expect', id, size); return size < 2e7; },
          part: (id, b64) => send('part', id, b64), end: (id, name) => send('end', id, name), failed: (id) => send('failed', id), fallback: (id, url) => send('fallback', id, url),
        };
      });
      await page.evaluateOnNewDocument(scripts);
      const cdp = await browser.target().createCDPSession();
      await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId: context.id, eventsEnabled: true });
      cdp.on('Browser.downloadWillBegin', (e) => { page.evaluate((u, n) => !!window.__nbGrab(u, n), e.url, e.suggestedFilename).then((ok) => { if (!ok) problems.push(`Skript nimmt ${e.url.slice(0, 80)} nicht`); }, (err) => problems.push(`beim Übergeben: ${err.message}`)); });
      page.on('pageerror', (e) => problems.push(`Fehler im Portal: ${e.message}`));
      const targets = [];
      context.on('targetcreated', (t) => { if (t.type() === 'page') targets.push(t.url()); });
      await page.goto(`http://127.0.0.1:${PORT}/`);
      for (let i = 0; i < 150 && !portal.state.through; i++) await sleep(200);
      await sleep(800);
      if (!portal.state.through) problems.push(`das Portal kam nicht bis zum Ende: ${page.url()}`);
      problems.push(...compare(files));
      for (const f of files) if (f.size !== null && f.size !== f.data.length) problems.push(`„${f.name}“ hat ${f.data.length} statt ${f.size} Bytes`);
      if (failed.length || open.size) problems.push(`gescheitert: ${failed.join(', ')}, offen: ${open.size}`);
      if (targets.length) problems.push(`neue Fenster: ${targets.join(', ')}`);
      // nur, was die Seite selbst nicht lesen darf, holt die App mit den Cookies des Fensters
      if (native.length !== 2) problems.push(`selbst geholt: ${native.join(', ')}`);
    } finally {
      await context.close();
      portal.close();
    }
    return problems;
  },
});

await scenario('Salzburg Netz: mit API-Schlüssel verbinden, nachladen, Schlüssel erneuern, abmelden', {
  query: '&period=month',
  checks: async (s, page) => {
    const problems = [];
    const check = (cond, msg) => { if (!cond) problems.push(msg); };
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    page.on('pageerror', (e) => problems.push(`Fehler im Programm: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) problems.push(`Konsolenfehler: ${m.text().slice(0, 300)}`); });

    /* Nachgebaute Schnittstelle: Aufbau und Fehlermeldung wie beim echten Dienst, Werte erfunden */
    const ZP = 'AT0040000502000000000000001234567';
    const HEAD = 'Datum;Uhrzeit;UTC;Zählpunktbezeichnung;OBIS;OBIS Kurzbeschreibung;Wert;Einheit;Qualität Beschreibung';
    const p2 = (n) => String(n).padStart(2, '0');
    const hours = new Map();
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Vienna', timeZoneName: 'shortOffset' });
    const offset = (t) => { const k = Math.floor(t / 3600000); if (!hours.has(k)) hours.set(k, Number(/GMT([+-]\d+)/.exec(fmt.format(t))[1])); return hours.get(k); };
    const midnight = (y, m, d) => { const t = Date.UTC(y, m, d); return t - offset(t - 3600000) * 3600000; };
    const local = (t) => new Date(t + offset(t) * 3600000);
    const today = (() => { const l = local(Date.now()); return midnight(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()); })();
    const since = (() => { const l = local(today); return midnight(l.getUTCFullYear(), l.getUTCMonth() - 14, l.getUTCDate()); })();
    let key = 'test-schluessel-eins', mode = 'ok';
    const calls = [];
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const u = new URL(req.url());
      if (u.host !== 'api.salzburgnetz.at') return req.continue();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'POST' };
      const send = (status, body, type = 'application/json') => req.respond({ status, contentType: `${type}; charset=utf-8`, headers: cors, body });
      if (req.method() === 'OPTIONS') return send(204, '');
      const body = JSON.parse(req.postData() || '{}');
      const kind = u.pathname.replace('/api/v1/', '');
      calls.push({ kind, ...body });
      if (req.headers().authorization !== `Bearer ${key}`) return send(401, JSON.stringify({ error: 'Unauthorized', status: 401, detail: 'API-Token ist abgelaufen oder ungültig.' }), 'application/problem+json');
      if (kind === 'anlage') return send(200, JSON.stringify(mode === 'keine' ? [] : [{ ANLAGE: '0030001234', ZAEHLPUNKT: ZP, ORT: 'Hallein' }]));
      if (mode === 'fremd') return send(200, 'Messstelle|Zeit|Messung\nHallein 4711|gestern|viel\nHallein 4711|heute|wenig', 'text/csv');
      const day = (x) => { const [y, m, d] = x.split('-').map(Number); return midnight(y, m - 1, d); };
      const from = Math.max(since, day(body.AB)), to = Math.min(today, day(body.BIS) + 86400000);
      const out = [HEAD];
      for (let t = from; t < to; t += 900000) {
        const l = local(t), h = l.getUTCHours();
        const v = 0.05 + (h >= 18 && h < 21 ? 0.4 : h >= 7 && h < 9 ? 0.2 : 0);
        out.push(`${p2(l.getUTCDate())}.${p2(l.getUTCMonth() + 1)}.${l.getUTCFullYear()};${p2(h)}:${p2(l.getUTCMinutes())}:00;+${offset(t)};${ZP};1-1:1.9.0 P.01;Restverbrauch/-einspeisung;${v.toFixed(14).replace('.', ',')} ;kWh;Wert ist gültig(L1)`);
      }
      return send(200, out.join('\r\n'), 'text/csv');
    });
    const text = (sel) => page.$eval(sel, (el) => el.innerText);
    const visible = (sel) => page.evaluate((x) => { const el = document.querySelector(x); return !!el && !el.hidden && el.offsetParent !== null; }, sel);
    const shot = async (name, full = false) => { if (process.env.SHOTS) { await sleep(350); await page.screenshot({ path: `${process.env.SHOTS}/salzburg-${name}.png`, fullPage: full }); } };
    const waitDash = () => page.waitForFunction(() => !document.querySelector('#dash').hidden && document.querySelector('#heroValue')?.textContent.trim().length > 1 && !document.body.classList.contains('is-loading'), { timeout: 30000 });
    const fill = async (sel, v) => { await page.$eval(sel, (el) => { el.value = ''; }); await page.type(sel, v); };
    const submit = () => page.evaluate(() => document.querySelector('#apiBtn').click());
    const failed = () => page.waitForFunction(() => !document.querySelector('#apiError').hidden && !document.querySelector('#apiBtn').disabled, { timeout: 15000 });

    // Auswahl, Formular
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.operator; delete x.source; delete x.mode; localStorage.setItem('nb.settings', JSON.stringify(x)); localStorage.removeItem('nb.seenVersion'); });
    await page.goto(base, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => !document.querySelector('#opPick').hidden, { timeout: 10000 });
    check(/Salzburg Netz\s+Salzburg\s+Mit Schlüssel \(Beta\)/.test(await text('#opList')), 'Auswahl zeigt Salzburg Netz nicht mit Schlüssel');
    await shot('auswahl');
    await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /Salzburg Netz/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#apiForm').hidden, { timeout: 5000 });
    const form = await text('#login');
    check(/Mit API-Schlüssel verbinden\s*Beta/.test(form) && /Im Serviceportal von Salzburg Netz anmelden/.test(form) && /Dein Passwort braucht Netzblick nicht/.test(form) && /gehen ausschließlich an Salzburg Netz/.test(form), `Formular unvollständig: ${form.slice(0, 500)}`);
    check(!(await visible('#user')) && !(await visible('#impPick')), 'andere Formulare sind gleichzeitig sichtbar');
    await shot('formular', true);
    // der Weg mit einer Datei bleibt offen, und von dort geht es zurück zum Schlüssel
    await page.click('#apiFile');
    const viaFile = await text('#impBox');
    check(await visible('#impPick') && !(await visible('#apiKey')) && !/ist in Arbeit/.test(viaFile) && /Lieber mit API-Schlüssel verbinden/.test(viaFile), `Import-Seite für Salzburg: ${viaFile.slice(0, 300)}`);
    await page.click('#impJoin');
    check(await visible('#apiKey') && !(await visible('#impPick')), 'zurück zum Schlüssel geht nicht');

    // Eingaben prüfen, bevor etwas hinausgeht; falscher Schlüssel; kein Zählpunkt; unbekannter Aufbau
    await submit(); await failed();
    check(/8 Stellen/.test(await text('#apiError')) && calls.length === 0, 'leere Kundennummer nicht abgefangen');
    await fill('#apiCustomer', '1234 5678');
    await fill('#apiKey', 'falscher-schluessel');
    await submit(); await failed();
    check(/nimmt den API-Schlüssel nicht an/.test(await text('#apiError')), `Meldung bei falschem Schlüssel: ${await text('#apiError')}`);
    mode = 'keine';
    await fill('#apiKey', `Bearer ${key}`);
    await submit(); await failed();
    check(/keinen Zählpunkt genannt/.test(await text('#apiError')) && await visible('#apiMeter'), 'ohne Zählpunkt fehlt das Feld für die Zählpunktnummer');
    await fill('#apiMeter', 'AT0040');
    await submit(); await failed();
    check(/33 Stellen/.test(await text('#apiError')), 'unvollständige Zählpunktnummer nicht abgefangen');
    mode = 'fremd';
    await fill('#apiMeter', ZP);
    await submit(); await failed();
    const odd = await text('#apiForm');
    check(/kann die Antwort von Salzburg Netz nicht lesen/.test(odd) && /Aufbau der Antworten von Salzburg Netz/.test(odd) && /Messstelle\|Zeit\|Messung/.test(odd), `Bericht bei unbekanntem Aufbau fehlt: ${odd.slice(0, 900)}`);
    check(!/Hallein|4711|1234|AT0040/.test(await text('#apiMsg')), `Bericht zeigt Inhalte: ${await text('#apiMsg')}`);
    await shot('unbekannt', true);

    // verbinden: ein Jahr sofort, der Rest im Hintergrund
    mode = 'ok';
    calls.length = 0;
    await submit();
    await waitDash();
    await page.waitForFunction(() => document.querySelector('.mode-card') && !document.querySelector('#sheet').hidden, { timeout: 8000 });
    await sleep(400);
    await page.evaluate(() => [...document.querySelectorAll('.mode-card')].find((b) => /Ausführlich/.test(b.textContent)).click());
    await sleep(700);
    const last = local(today - 900000);
    const month = `${['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][last.getUTCMonth()]} ${last.getUTCFullYear()}`;
    const dash = await page.evaluate(() => ({ title: document.querySelector('#periodTitle').textContent, hero: document.querySelector('#heroValue').textContent, sub: document.querySelector('#meterSub').textContent, text: document.body.innerText, nav: [...document.querySelectorAll('.nav-item[data-nav]')].map((b) => b.dataset.nav), out: document.querySelector('#navLogout').textContent, flow: document.querySelector('#usageTitle').textContent }));
    check(dash.title.includes(month), `nicht im Monat der neuesten Werte: ${dash.title} statt ${month}`);
    // Verbrauch, nicht Einspeisung: die Beschreibung der Kennzahl heißt für beide „Restverbrauch/-einspeisung“
    check(dash.flow === 'Verbrauch', `falsche Richtung: ${dash.flow}`);
    const perDay = 96 * 0.05 + 12 * 0.4 + 8 * 0.2;
    check(Math.abs(Number(dash.hero.replace(/\./g, '').replace(',', '.')) - perDay * last.getUTCDate()) < perDay * 0.05 + 0.6, `Summe des Monats stimmt nicht: ${dash.hero} statt ${(perDay * last.getUTCDate()).toFixed(1)}`);
    check(/Beta$/.test(dash.sub) && dash.out === 'Abmelden' && !dash.nav.includes('billing') && dash.nav.includes('costs'), `Kopf oder Menü passt nicht: ${dash.sub}, ${dash.out}, ${dash.nav.join(',')}`);
    check(/Werte von Salzburg Netz, abgerufen am/.test(dash.text) && /nicht von Salzburg Netz/.test(dash.text) && !/importiert|Datei/.test(dash.text), 'Fußzeile passt nicht zur Schnittstelle');
    check(!/\bnull\b|undefined|NaN/.test(dash.text), 'null/undefined/NaN auf der Startseite');
    await shot('verbrauch', true);

    // Einstellungen: alles geholt, gleich noch einmal abrufen fragt nicht erneut
    await openMenuItem(page, 'settings');
    const total = Math.round((today - since) / 900000).toLocaleString('de-AT').replace(/\s| /g, '.');
    await page.waitForFunction((t) => (document.querySelector('#settings-auto')?.innerText || '').replace(/\s/g, ' ').includes(`${t} Werte`), { timeout: 30000 }, total).catch(async () => problems.push(`nicht alle Werte geholt, erwartet ${total}: ${(await text('#settings-auto').catch(() => '')).slice(0, 300)}`));
    const panel = await text('#settings-auto');
    check(/Beta: gebaut nach der Beschreibung/.test(panel) && !/Ältere Werte, bis zu/.test(panel), `Einstellungen unvollständig: ${panel.slice(0, 600)}`);
    await shot('einstellungen', true);
    const asked = calls.length;
    await page.evaluate(() => [...document.querySelectorAll('#settings-auto .btn')].find((b) => b.textContent === 'Jetzt abrufen').click());
    await page.waitForFunction(() => /Gerade erst abgerufen/.test(document.body.innerText), { timeout: 5000 });
    check(calls.length === asked, 'gleich noch einmal abgefragt');

    // die übrigen Seiten: Netzbereich Salzburg, kein Wort von Dateien oder einem fremden Netz
    for (const [id, title] of [['costs', 'Kosten'], ['savings', 'Sparen'], ['power', 'Leistung'], ['tariff', 'Strompreis'], ['info', 'Info']]) {
      await openMenuItem(page, id);
      await page.waitForFunction((t) => document.querySelector('#pageTitle').textContent === t, { timeout: 8000 }, title);
      await sleep(1500);
      const body = await text('#pageBody');
      check(body.trim().length > 80, `Seite ${title} ist leer`);
      const m = /\bnull\b|undefined|NaN/.exec(body);
      check(!m, `null/undefined/NaN auf der Seite ${title}`);
      check(!/importierte|deine Dateien/.test(body), `${title} spricht von Dateien: ${(/.{60}(?:importierte|deine Dateien).{40}/.exec(body) || [''])[0]}`);
      if (['costs', 'tariff', 'power'].includes(id)) check(/Netzbereich Salzburg|Salzburg Netz/.test(body) && !/von Netz Burgenland(?! oder einem anderen)/.test(body), `${title} nennt nicht Salzburg: ${body.slice(0, 200)}`);
      if (id === 'info') check(/offizielle Schnittstelle \(api\.salzburgnetz\.at\)/.test(body) && /Sie gehen nur an Salzburg Netz/.test(body), 'Info nennt die Schnittstelle nicht');
      if (id === 'power') await shot('leistung', true);
    }

    // neu starten: sofort da, keine neue Abfrage, weil gestern schon geholt ist
    calls.length = 0;
    await page.goto(base, { waitUntil: 'networkidle0' });
    await waitDash();
    check(calls.length === 0, `unnötig abgefragt: ${JSON.stringify(calls).slice(0, 200)}`);

    // zwei Tage später ist der Schlüssel abgelaufen: Werte bleiben, Hinweis, neuer Schlüssel in den Einstellungen
    const age = (ms) => page.evaluate((x) => new Promise((res) => { const r = indexedDB.open('netzblick-import', 1); r.onsuccess = () => { const st = r.result.transaction('kv', 'readwrite').objectStore('kv'); const g = st.get('meta'); g.onsuccess = () => { const m = g.result; m.api.at -= x; st.put(m, 'meta').onsuccess = () => { r.result.close(); res(); }; }; }; }), ms);
    await age(2 * 86400000);
    key = 'test-schluessel-zwei';
    await page.goto(base, { waitUntil: 'networkidle0' });
    await waitDash();
    await page.waitForFunction(() => !document.querySelector('#banner').hidden, { timeout: 8000 });
    check(/nimmt den API-Schlüssel nicht an/.test(await text('#banner')), `Hinweis zum abgelaufenen Schlüssel: ${await text('#banner')}`);
    await shot('abgelaufen');
    await page.evaluate(() => [...document.querySelectorAll('#banner .btn')].find((b) => /Einstellungen/.test(b.textContent)).click());
    await page.waitForFunction(() => !!document.querySelector('#settings-auto'), { timeout: 5000 });
    await page.type('#settings-auto input[type=password]', key);
    await page.evaluate(() => [...document.querySelectorAll('#settings-auto .btn')].find((b) => b.textContent === 'Schlüssel speichern').click());
    await page.waitForFunction(() => /Neuer Schlüssel gespeichert/.test(document.body.innerText), { timeout: 8000 });
    await page.waitForFunction(() => !document.querySelector('#settings-auto .form-error:not([hidden])'), { timeout: 8000 });
    await openMenuItem(page, 'usage');
    await sleep(500);
    check(!(await visible('#banner')), 'Hinweis bleibt nach dem neuen Schlüssel stehen');
    check((await page.evaluate(() => sessionStorage.getItem('nb.secure.sbKey'))) === key, 'neuer Schlüssel nicht gespeichert');

    // Abmelden: nachfragen, alles löschen, zurück zur Auswahl
    if (await page.$eval('.menu-btn', (b) => getComputedStyle(b).display !== 'none')) { await page.click('#pageUsage .menu-btn'); await sleep(350); }
    await page.evaluate(() => document.querySelector('#navLogout').closest('button').click());
    await page.waitForFunction(() => !document.querySelector('#sheet').hidden && /Löschen und abmelden/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    await shot('abmelden');
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Löschen und abmelden/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#login').hidden && !document.querySelector('#opPick').hidden, { timeout: 8000 });
    const left = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('netzblick-import', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').count(); q.onsuccess = () => res([q.result, Object.keys(sessionStorage).filter((k) => /sbKey|sbCustomer/.test(k)).length]); }; r.onerror = () => res([-1, -1]); }));
    check(left[0] === 0 && left[1] === 0, `nach dem Abmelden noch da: ${left[0]} Einträge, ${left[1]} Zugangsdaten`);

    // ohne „Verbunden bleiben“ wird nichts gespeichert: nach dem Neustart sind die Werte da, für neue fragt Netzblick nach
    await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /Salzburg Netz/.test(b.textContent)).click());
    await page.evaluate(() => { document.querySelector('#apiRemember').checked = false; });
    await fill('#apiCustomer', '12345678');
    await fill('#apiKey', key);
    await submit();
    await waitDash();
    check((await page.evaluate(() => Object.keys(sessionStorage).filter((k) => /sbKey|sbCustomer/.test(k)).length)) === 0, 'Schlüssel trotz „nicht verbunden bleiben“ gespeichert');
    await page.waitForFunction(() => new Promise((res) => { const r = indexedDB.open('netzblick-import', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('meta'); g.onsuccess = () => { r.result.close(); res(!!g.result && Object.values(g.result.api.meters).every((m) => m.done)); }; }; }), { timeout: 20000 });
    await age(2 * 86400000);
    await page.goto(base, { waitUntil: 'networkidle0' });
    await waitDash();
    await page.waitForFunction(() => !document.querySelector('#banner').hidden, { timeout: 8000 });
    check(/braucht Netzblick deinen API-Schlüssel/.test(await text('#banner')), `Nachfrage nach dem Schlüssel fehlt: ${await text('#banner')}`);
    await page.evaluate(() => [...document.querySelectorAll('#banner .btn')][0].click());
    await page.waitForFunction(() => /Kundennummer/.test(document.querySelector('#settings-auto')?.innerText || '') && /Schlüssel übernehmen/.test(document.querySelector('#settings-auto').innerText), { timeout: 5000 }).catch(() => problems.push('Einstellungen fragen nicht nach Kundennummer und Schlüssel'));
    await shot('nachfrage', true);

    await page.evaluate((v) => { if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); }, saved);
    return problems;
  },
});

await scenario('Portal erkunden: Mitschreiber im echten Browser, Bericht ohne Inhalte, erst ansehen, dann senden', {
  query: '&period=month',
  checks: async (s, page) => {
    const problems = [];
    const check = (cond, msg) => { if (!cond) problems.push(msg); };
    const script = await page.evaluate(() => window.__nbScoutScript);
    check(typeof script === 'string' && script.length > 3000, 'der Text für das Portal fehlt');
    // eigener Menüpunkt: im Browser (ohne Fenster für Portale) versteckt, in der App sichtbar
    const navItem = await page.evaluate(() => { const b = document.querySelector('#navScout'); return b ? { hidden: b.hidden, text: b.textContent.trim() } : null; });
    check(navItem && navItem.hidden && navItem.text === 'Portal erkunden', `Menüpunkt „Portal erkunden“: ${JSON.stringify(navItem)}`);
    await page.evaluate(() => { window.__nbTestScout = async () => ({ records: [], nav: [] }); document.querySelector('#navScout').click(); });
    await page.waitForFunction(() => !document.querySelector('#sheet').hidden && /Welches Portal\?/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    check((await page.$$eval('.scout-pick', (els) => els.map((b) => b.textContent))).includes('Kundenportal'), 'Menüpunkt öffnet nicht die Auswahl mit dem Kundenportal von Netz Burgenland');
    await page.keyboard.press('Escape');
    await sleep(400);

    // 1) Ein nachgebautes Portal mit Anmeldung über eine zweite Seite, Abrufen mit Token und einem CSV-Export
    const portal = await browser.newPage();
    const records = [];
    const nav = [];
    await portal.exposeFunction('nbRecord', (j) => { records.push(j); });
    await portal.evaluateOnNewDocument(() => { window.NetzblickScout = { record: (j) => window.nbRecord(j) }; });
    await portal.evaluateOnNewDocument(script);
    portal.on('framenavigated', (f) => { if (f === portal.mainFrame()) nav.push(f.url()); });
    const portalErrors = [];
    portal.on('pageerror', (e) => portalErrors.push(e.message));
    await portal.setRequestInterception(true);
    const SECRET = 'GEHEIM';
    const html = (body) => ({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><meta charset="utf-8"><body>${body}</body>` });
    portal.on('request', (req) => {
      const u = new URL(req.url());
      if (u.host === 'portal.test' && u.pathname === '/') {
        return req.respond(html(`<h1>Portal</h1><input name="suche" placeholder="Suchen"><div id="out"></div><script>
          window.done = (async () => {
            if (!location.hash.includes('code=')) return 'login';
            const cfg = await (await fetch('/assets/config.json')).json();
            await fetch('https://region1.google-analytics.com/g/collect?v=2&cid=${SECRET}cid&tid=G-${SECRET}', { method: 'POST', mode: 'no-cors', keepalive: true });
            history.pushState({}, '', '#/verbrauch/tag?datum=2026-12-01');
            const h = { Authorization: 'Bearer ${SECRET}.token', 'X-Gateway-APIKey': '${SECRET}key' };
            const zp = await (await fetch('/api/zaehlpunkte', { headers: h })).json();
            const id = zp[0].zaehlpunkte[0].zaehlpunktnummer;
            const w = await (await fetch('/api/zaehlpunkte/1234567/' + id + '/messwerte?datumVon=2026-12-01&datumBis=2026-12-02&wertetyp=QUARTER_HOUR', { headers: h })).json();
            document.getElementById('out').textContent = w.zaehlwerke[0].messwerte.length + ' Werte für ' + zp[0].name + ' (' + cfg.realm + ')';
            history.pushState({}, '', '#/verbrauch/monat');
            await new Promise((res) => { const x = new XMLHttpRequest(); x.open('POST', '/api/profil'); x.setRequestHeader('Content-Type', 'application/json'); x.onloadend = res; x.send(JSON.stringify({ email: 'max@example.at', password: '${SECRET}pw' })); });
            URL.createObjectURL(new Blob(['Kunde;Max Mustermann\\nDatum;Zeit von;Verbrauch [kWh]\\n01.12.2026;00:00;0,123\\n'], { type: 'text/csv' }));
            await new Promise((r) => setTimeout(r, 150));
            return 'ok';
          })();
        </script>`));
      }
      if (u.host === 'login.test') return req.respond(html('<form method="post" action="https://login.test/login-actions/authenticate?session_code=' + SECRET + 'sc&execution=' + SECRET + 'ex&client_id=portal"><input name="username"><input type="password" name="password"></form>'));
      if (u.pathname === '/assets/config.json') return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiUrl: 'https://api.portal.test/v1/', realm: 'kundenportal', clientId: 'portal-web', support: 'hilfe@portal.test' }) });
      if (u.host.endsWith('google-analytics.com')) return req.respond({ status: 204, body: '' });
      if (u.pathname === '/api/zaehlpunkte') return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify([{ geschaeftspartner: '1234567', name: 'Max Mustermann', zaehlpunkte: [{ zaehlpunktnummer: 'AT0010000000000000001000004711111', anlage: { typ: 'BEZUG' }, verbrauchsstelle: { strasse: 'Hauptstraße', ort: 'Wien' } }] }]) });
      if (u.pathname.endsWith('/messwerte')) return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ zaehlwerke: [{ obisCode: '1-1:1.8.0', einheit: 'WH', messwerte: [1, 2, 3, 4].map((i) => ({ messwert: 100 + i, zeitVon: `2026-12-01T00:${String(i * 15 % 60).padStart(2, '0')}:00.000Z`, qualitaet: 'VAL' })) }] }) });
      if (u.pathname === '/api/profil') return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ vorname: 'Max', iban: 'AT611904300234573201', access_token: SECRET + 'tok' }) });
      return req.respond({ status: 404, contentType: 'text/plain', body: 'nicht da' });
    });
    await portal.goto('https://portal.test/', { waitUntil: 'load' });
    const installed = await portal.evaluate(() => typeof window.__nbScoutFlush);
    if (installed !== 'function') {
      const why = await portal.evaluate((src) => { try { new Function(src)(); return `läuft erst beim zweiten Versuch (${typeof window.__nbScoutFlush})`; } catch (e) { return `${e.name}: ${e.message}`; } }, script);
      await portal.close();
      return [`der Mitschreiber läuft im Portal nicht: ${why} | Anfang: ${script.slice(0, 120)}`];
    }
    await portal.goto(`https://login.test/auth/realms/x/protocol/openid-connect/auth?client_id=portal&redirect_uri=${encodeURIComponent('https://portal.test/')}&response_type=code&scope=openid&state=${SECRET}st&nonce=${SECRET}no&code_challenge=${SECRET}cc&code_challenge_method=S256`, { waitUntil: 'load' });
    await sleep(1000); // die Seite mit dem Anmeldeformular wird festgehalten
    await portal.goto(`https://portal.test/#state=${SECRET}st&session_state=${SECRET}ss&code=${SECRET}code`, { waitUntil: 'load' });
    const ran = await portal.evaluate(() => window.done);
    const shown = await portal.$eval('#out', (el) => el.textContent);
    check(ran === 'ok' && shown === '4 Werte für Max Mustermann (kundenportal)', `das Portal wurde gestört: ${ran}, ${shown}, ${portalErrors.join(' | ')}`);
    await portal.evaluate(() => window.__nbScoutFlush());
    await sleep(200);
    await portal.close();
    const raw = records.join('\n');
    check(records.length >= 5, `zu wenige Einträge: ${records.length}`);
    check(!new RegExp(`${SECRET}|Mustermann|max@|4711|1234567|Hauptstra|AT6119|\\b10[1-4]\\b|0,123`).test(raw), `Inhalte im Mitschnitt: ${raw.slice(0, 600)}`);
    check(/"obisCode":"1-1:1\.8\.0"/.test(raw) && /"einheit":"WH"/.test(raw) && /"qualitaet":"VAL"/.test(raw) && /"messwert":"int"/.test(raw) && /9999-99-99T99:99:99\.999Z/.test(raw), `Aufbau der Messwerte fehlt: ${raw.slice(0, 900)}`);
    check(/wertetyp=QUARTER_HOUR/.test(raw) && /"authorization":"Bearer …"/.test(raw) && /"x-gateway-apikey":"…"/.test(raw), 'Abruf mit Kopfzeilen und Parametern fehlt');
    check(/"file":\["Aaaaa;Aaa Aaaaaaaaaa","Datum;Zeit von;Verbrauch \[kWh\]","99\.99\.9999;99:99;9,999"\]/.test(raw), `Export-Datei fehlt oder ist nicht bereinigt: ${raw.slice(0, 300)}`);
    check(/"fields":\["input:username","password:password"\]/.test(raw), 'Anmeldeformular (nur Feldnamen) fehlt');
    check(/"apiUrl":"https:\/\/api\.portal\.test\/v1\/"/.test(raw) && /"realm":"kundenportal"/.test(raw) && /"oeffentlich":true/.test(raw) && !/hilfe@portal/.test(raw), `öffentliche Konfiguration nicht lesbar oder mit E-Mail: ${raw.slice(0, 300)}`);
    check(/"kind":"tracker","host":"region1\.google-analytics\.com"/.test(raw), 'fremder Zähldienst fehlt');
    check(/"kind":"nav","url":"https:\/\/portal\.test\/#\/verbrauch\/tag\?datum=9999-99-99"/.test(raw) && /#\/verbrauch\/monat/.test(raw), 'Ansichtswechsel fehlen');
    check(/"action":"\(ohne Formular\)","fields":\["input:suche"\]/.test(raw), 'Eingabefeld ohne Formular fehlt');

    // 2) In der App: erklären, öffnen, Bericht ansehen. Das Fenster des Portals ist hier durch den Mitschnitt von oben ersetzt.
    await page.evaluate((recs, navs) => { window.__nbTestScout = async (opts) => { window.__nbScoutOpts = { url: opts.url, title: opts.title, script: opts.script.length }; return { records: recs, nav: navs }; }; }, records, nav);
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.operator; delete x.source; localStorage.setItem('nb.settings', JSON.stringify(x)); });
    await page.goto(base, { waitUntil: 'networkidle0' });
    await page.evaluate((recs, navs) => { window.__nbTestScout = async (opts) => { window.__nbScoutOpts = { url: opts.url, title: opts.title, script: opts.script.length }; return { records: recs, nav: navs }; }; }, records, nav);
    await page.waitForFunction(() => !document.querySelector('#opPick').hidden, { timeout: 10000 });
    await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /Wiener Netze/.test(b.textContent)).click());
    await page.waitForFunction(() => !document.querySelector('#impBox').hidden, { timeout: 5000 });
    check(/Portal erkunden/.test(await page.$eval('#impJoin', (el) => el.textContent)), 'Einstieg „Portal erkunden“ fehlt auf der Import-Seite');
    await page.click('#impJoin');
    await page.waitForFunction(() => !document.querySelector('#sheet').hidden && /Portal öffnen/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    await sleep(400);
    const intro = await page.$eval('#sheetBody', (el) => el.innerText);
    check(/direkt an Wiener Netze/.test(intro) && /liest weder deine Eingaben noch dein Passwort/.test(intro) && /Messwerte, Zählpunktnummern, Namen/.test(intro), `Erklärung unvollständig: ${intro.slice(0, 300)}`);
    check((await page.$eval('#sheetBody input[type=url]', (el) => el.value)) === 'https://smartmeter-web.wienernetze.at/', 'Adresse des Portals nicht vorausgefüllt');
    // Vorschläge: Portal des Netzbetreibers, EDA-Portal, andere Adresse
    const picks = await page.$$eval('.scout-pick', (els) => els.map((b) => `${b.textContent}${b.classList.contains('on') ? '*' : ''}`));
    check(JSON.stringify(picks) === JSON.stringify(['Portal von Wiener Netze*', 'EDA-Portal', 'Andere Adresse']), `Vorschläge: ${JSON.stringify(picks)}`);
    await page.evaluate(() => [...document.querySelectorAll('.scout-pick')].find((b) => b.textContent === 'EDA-Portal').click());
    check((await page.$eval('#sheetBody input[type=url]', (el) => el.value)) === 'https://prod.eda-portal.at/', 'EDA-Portal wird nicht eingetragen');
    await page.evaluate(() => [...document.querySelectorAll('.scout-pick')].find((b) => /Portal von/.test(b.textContent)).click());
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/erkunden-start.png` });
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Portal öffnen/.test(b.textContent)).click());
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(m.text()); });
    try {
      await page.waitForFunction(() => /Mitgeschrieben/.test(document.querySelector('#sheetBody').innerText), { timeout: 8000 });
    } catch {
      return [...problems, `kein Bericht nach dem Schließen des Portals: ${(await page.$eval('#sheetBody', (el) => el.innerText)).slice(0, 300)} | ${pageErrors.join(' | ').slice(0, 400)}`];
    }
    await sleep(400);
    const rep = await page.$eval('#sheetBody', (el) => el.innerText);
    const opts = await page.evaluate(() => window.__nbScoutOpts);
    check(opts && opts.url === 'https://smartmeter-web.wienernetze.at/' && opts.script > 3000, `Fenster nicht richtig geöffnet: ${JSON.stringify(opts)}`);
    check(/Mitgeschrieben: 4 verschiedene Abrufe auf \d+ Seiten, 1 Datei/.test(rep), `Zusammenfassung stimmt nicht: ${rep.slice(0, 200)}`);
    check(/"fremde_dienste": \[\s*"region1\.google-analytics\.com"\s*\]/.test(rep) && /"ansichten"/.test(rep), 'fremde Dienste oder Ansichten fehlen im Bericht');
    check(!new RegExp(`${SECRET}|Mustermann|max@|4711|1234567`).test(rep), 'Inhalte im Bericht');
    check(/client_id=portal/.test(rep) && /code_challenge_method=S256/.test(rep) && /state=…/.test(rep) && /"netzbetreiber_des_nutzers": "Wiener Netze"/.test(rep), `Seitenfolge der Anmeldung fehlt: ${rep.slice(0, 500)}`);
    check(/Per E-Mail senden/.test(rep) && /Speichern/.test(rep) && /Kopieren/.test(rep) && /Verwerfen/.test(rep), 'Knöpfe zum Senden, Speichern und Kopieren fehlen');
    // Kopieren legt genau den gezeigten Bericht in die Zwischenablage
    await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (x) => { window.__copied = x; }; });
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Kopieren/.test(b.textContent)).click());
    await sleep(200);
    const copied = await page.evaluate(() => window.__copied);
    check(typeof copied === 'string' && /"abrufe"/.test(copied) && copied === (await page.$eval('#sheetBody pre', (el) => el.textContent)), 'Kopieren liefert nicht den gezeigten Bericht');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/erkunden-bericht.png` });
    // ohne eingerichtete Gegenstelle gibt es keinen Knopf zum direkten Senden
    check(!/An Netzblick senden/.test(rep), 'Knopf „An Netzblick senden“ ohne Gegenstelle sichtbar');
    // zweites Portal in denselben Bericht (Netzbetreiber mit getrennten Portalen für Messwerte und Verträge)
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Weiteres Portal erkunden/.test(b.textContent)).click());
    await page.waitForFunction(() => /Adresse des weiteren Portals/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    await sleep(400);
    check((await page.$eval('#sheetBody input[type=url]', (el) => el.value)) === 'https://', 'Feld für das zweite Portal sollte leer sein (Wiener Netze hat keines hinterlegt)');
    await page.$eval('#sheetBody input[type=url]', (el) => { el.value = ''; });
    await page.type('#sheetBody input[type=url]', 'https://kundenportal.test/');
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Portal öffnen/.test(b.textContent)).click());
    await page.waitForFunction(() => /Im Bericht: 2 Portale/.test(document.querySelector('#sheetBody').innerText), { timeout: 8000 });
    await sleep(300);
    // mit Gegenstelle: direkt senden, genau der gezeigte Bericht geht hinaus
    await page.evaluate(() => {
      window.__nbReportEndpoint = 'https://berichte.test/bericht';
      window.__posted = [];
      const real = window.fetch;
      window.fetch = async (url, init) => (String(url) === window.__nbReportEndpoint ? (window.__posted.push(JSON.parse(init.body)), new Response('{"ok":true,"id":"abcd1234"}', { status: 200, headers: { 'content-type': 'application/json' } })) : real(url, init));
    });
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Weiteres Portal erkunden/.test(b.textContent)).click());
    await page.waitForFunction(() => /Adresse des weiteren Portals/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Zurück zum Bericht/.test(b.textContent)).click());
    await page.waitForFunction(() => /An Netzblick senden/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    await sleep(300);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/erkunden-senden.png` });
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /An Netzblick senden/.test(b.textContent)).click());
    await page.waitForFunction(() => /Gesendet\. Danke!/.test(document.querySelector('#sheetBody').innerText), { timeout: 5000 });
    const posted = await page.evaluate(() => window.__posted);
    const shownText = await page.$eval('#sheetBody pre', (el) => el.textContent);
    check(posted.length === 1 && posted[0].kind === 'portal' && posted[0].operator === 'Wiener Netze' && posted[0].text === shownText && Object.keys(posted[0]).sort().join() === 'kind,operator,portal,text,version' && posted[0].portal === 'smartmeter-web.wienernetze.at +1', `direkt gesendet: ${JSON.stringify(posted).slice(0, 200)}`);
    const two = JSON.parse(await page.$eval('#sheetBody pre', (el) => el.textContent));
    check(JSON.stringify(two.portale) === JSON.stringify(['https://smartmeter-web.wienernetze.at/', 'https://kundenportal.test/']), `Portale im Bericht: ${JSON.stringify(two.portale)}`);
    check(two.abrufe.some((q) => q.times >= 2), 'Abrufe beider Durchgänge nicht zusammengeführt');
    await page.evaluate(() => [...document.querySelectorAll('#sheetBody .btn')].find((b) => /Verwerfen/.test(b.textContent)).click());
    await sleep(400);
    await page.evaluate((v) => { if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); }, saved);
    return problems;
  },
});

await scenario('Große Schrift am Gerät: nichts steht über den Rand, Diagramme wachsen mit', {
  query: '&period=month',
  checks: async () => {
    const problems = [];
    for (const [size, width] of [[1.3, 360], [2, 390]]) {
      const page = await browser.newPage();
      page.on('pageerror', (e) => problems.push(`${size}: ${e.message}`));
      await page.evaluateOnNewDocument((z) => { window.__nbTextScale = z; window.__nbReportEndpoint = ''; }, size);
      await page.emulateTimezone('Europe/Vienna');
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setViewport({ width, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      for (const id of ['', ...PAGES]) {
        await page.goto(`${base}${id ? `?demo=1&sel=all&page=${id}` : ''}`, { waitUntil: 'networkidle0' });
        await sleep(500);
        await page.waitForFunction(`(${loaded.toString()})()`, { timeout: 15000 }).catch(() => {});
        const seen = await page.evaluate(() => [getComputedStyle(document.querySelector('.bm-roll')).fontSize, document.documentElement.hasAttribute('data-big'), parseFloat(getComputedStyle(document.body).fontSize)]);
        if (!seen[1] || Math.abs(seen[2] - 16 * size) > 0.2) problems.push(`${size} ${id || 'Start'}: Schrift ${seen[2]} px statt ${16 * size}`);
        for (const x of await page.evaluate(`(${lookAtPage.toString()})()`)) problems.push(`${size * 100} % ${id || 'Start'}: ${x}`);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/gross-${size}-${id || 'start'}.png`, fullPage: true });
      }
      await page.close();
    }
    return problems;
  },
});

await scenario('Börsenpreis: Energy-Charts fällt aus, SMARD springt ein, beide weg', {
  query: '&period=month',
  checks: async (s, page) => {
    const { mkdtemp, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const file = resolve(await mkdtemp(resolve(tmpdir(), 'netzblick-smard-')), 'werte.csv');
    await writeFile(file, 'Messzeitpunkt;Verbrauch (kWh)\n' + Array.from({ length: 96 * 5 }, (_, i) => { const t = new Date(2026, 10, 1, 0, (i + 1) * 15); return `${String(t.getDate()).padStart(2, '0')}.11.2026 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')};0,100`; }).join('\n'));
    const problems = [];
    const check = (cond, msg) => { if (!cond) problems.push(msg); };
    const saved = await page.evaluate(() => localStorage.getItem('nb.settings'));
    // Ohne Demo gehen die Abfragen wirklich hinaus; hier antworten nachgebaute Dienste (die Freigaben im Programm gelten dabei).
    let mode = 'smard';
    const seen = { charts: 0, smard: new Set() };
    const monday = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const now = process.env.HEUTE ? new Date(`${process.env.HEUTE}T12:00`) : new Date();
    const known = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2).getTime();
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const u = new URL(req.url());
      const send = (status, body) => req.respond({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
      if (u.host === 'api.energy-charts.info') { seen.charts++; return mode === 'aus' ? req.abort() : send(503, '503 Service Unavailable'); }
      if (u.host !== 'www.smard.de') return req.continue();
      if (mode === 'aus') return req.abort();
      const [, nr, name] = /\/app\/chart_data\/(\d+)\/AT\/(\w+)\.json$/.exec(u.pathname);
      seen.smard.add(nr);
      const step = /quarterhour/.test(name) ? 900000 : 3600000;
      if (name.startsWith('index_')) {
        const ts = [];
        for (let d = monday(new Date(2025, 8, 1)); d.getTime() < known; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) ts.push(d.getTime());
        return send(200, JSON.stringify({ timestamps: ts }));
      }
      const from = new Date(Number(name.split('_').pop()));
      const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7).getTime();
      const series = [];
      for (let t = from.getTime(); t < to; t += step) series.push([t, t < known ? 100 + 2 * new Date(t).getHours() + Number(nr) % 7 : null]);
      return send(200, JSON.stringify({ meta_data: {}, series }));
    });
    page.on('pageerror', (e) => problems.push(`Fehler im Programm: ${e.message}`));
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(`gesperrt: ${m.text().slice(0, 200)}`); });
    const body = () => page.$eval('#pageBody', (el) => el.innerText);
    const start = async () => {
      await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('nb.settings') || '{}'); delete x.operator; delete x.source; delete x.mode; localStorage.setItem('nb.settings', JSON.stringify(x)); for (const k of Object.keys(localStorage)) if (k.startsWith('nb.spot.') || k === 'nb.seenVersion') localStorage.removeItem(k); });
      await page.goto(base, { waitUntil: 'networkidle0' });
      await page.waitForFunction(() => !document.querySelector('#opPick').hidden, { timeout: 10000 });
      await page.evaluate(() => [...document.querySelectorAll('#opList .op')].find((b) => /Wiener Netze/.test(b.textContent)).click());
      await page.waitForFunction(() => !document.querySelector('#impBox').hidden, { timeout: 5000 });
      const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.offsetParent !== null && b.textContent.trim() === 'Datei auswählen').click())]);
      await chooser.accept([file]);
      await page.waitForFunction(() => document.querySelector('.mode-card') && !document.querySelector('#sheet').hidden, { timeout: 20000 });
      await sleep(400);
      await page.evaluate(() => [...document.querySelectorAll('.mode-card')].find((b) => /Ausführlich/.test(b.textContent)).click());
      await sleep(700);
    };
    await start();
    await openMenuItem(page, 'spot');
    await page.waitForFunction(() => /Typischer Tagesverlauf/.test(document.querySelector('#pageBody').innerText) && document.querySelector('.chart--zones')?.style.height === '254px', { timeout: 30000 });
    const text = await body();
    check(/Quelle: Bundesnetzagentur \| SMARD\.de, CC BY 4\.0\. Energy-Charts antwortet gerade nicht/.test(text), `Quellenhinweis fehlt: ${text.slice(-400)}`);
    check(/Am günstigsten[\s\S]{0,40}00:00 Uhr/.test(text) || /00:00 Uhr/.test(text), `Preise fehlen: ${text.slice(0, 500)}`);
    check([...seen.smard].sort().join() === '255,259,260,261,262,4169,4170', `Preiszonen bei SMARD: ${[...seen.smard].join()}`);
    check(seen.charts === 1, `Energy-Charts ${seen.charts}-mal gefragt statt einmal`);
    check(!/\bnull\b|undefined|NaN/.test(text), 'null/undefined/NaN auf der Seite');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/boersenpreis-smard.png`, fullPage: true });

    // beide Dienste weg: verständliche Meldung; „Erneut versuchen“ lädt, sobald wieder etwas geht
    mode = 'aus';
    await start();
    await openMenuItem(page, 'spot');
    await page.waitForFunction(() => /gerade nicht erreichbar/.test(document.querySelector('#pageBody').innerText) && [...document.querySelectorAll('#pageBody .btn')].some((b) => b.textContent === 'Erneut versuchen'), { timeout: 20000 });
    await sleep(1500);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/boersenpreis-aus.png`, fullPage: true });
    mode = 'smard';
    await page.evaluate(() => [...document.querySelectorAll('#pageBody .btn')].find((b) => b.textContent === 'Erneut versuchen').click());
    await page.waitForFunction(() => document.querySelectorAll('.chart--spotday canvas').length > 0 && /Typischer Tagesverlauf/.test(document.querySelector('#pageBody').innerText), { timeout: 30000 });
    check(!/gerade nicht erreichbar/.test(await body()), 'Meldung bleibt nach dem Laden stehen');
    await page.evaluate((v) => { if (v) localStorage.setItem('nb.settings', v); else localStorage.removeItem('nb.settings'); }, saved);
    return problems;
  },
});

await browser.close();
server.close();

/* ---------- Ergebnis ---------- */
let failed = 0;
for (const r of results) {
  console.log(`${r.ok ? '✔' : '✖'} ${r.name} (${r.ms} ms)`);
  for (const p of r.problems) console.log('    → ' + p);
  if (!r.ok) failed++;
}
console.log(`\n${results.length - failed}/${results.length} Szenarien bestanden${takeShots ? `, Screenshots in docs/screenshots/` : ''}`);
process.exit(failed ? 1 : 0);
