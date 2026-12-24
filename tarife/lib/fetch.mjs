// Höfliches Laden: eigener User-Agent, robots.txt, höchstens eine Abfrage je Sekunde und Host, zwei Wiederholungen.
import { statSync } from 'node:fs';

export const USER_AGENT = 'Netzblick-Tarifcrawler/1.0 (+https://github.com/xionix3/netzblick; Strompreise fuer Verbraucher)';
const lastHit = new Map();
const robotsCache = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** robots.txt: Regeln für * und unseren Agenten (Disallow/Allow, längster Treffer gewinnt) */
async function robotsAllows(url) {
  const u = new URL(url);
  if (u.host === 'web.archive.org') return true;
  if (!robotsCache.has(u.origin)) {
    let rules = [];
    try {
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
      if (r.ok) rules = parseRobots(await r.text());
    } catch { /* keine robots.txt → erlaubt */ }
    robotsCache.set(u.origin, rules);
  }
  return robotsMatch(robotsCache.get(u.origin), u.pathname + u.search);
}

/** Regeln anwenden: * = beliebig, $ = Ende; die längste passende Regel gewinnt, bei Gleichstand Allow */
export function robotsMatch(rules, path) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue;
    const re = new RegExp('^' + r.path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (!re.test(path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return !best || best.allow;
}

export function parseRobots(txt) {
  const groups = [];
  let cur = null;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') {
      if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase());
    } else if (cur && (k === 'disallow' || k === 'allow')) {
      cur.rules.push({ allow: k === 'allow', path: v });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a.startsWith('netzblick')));
  const star = groups.filter((g) => g.agents.includes('*'));
  return (mine.length ? mine : star).flatMap((g) => g.rules).filter((r) => r.path || !r.allow);
}

function decode(body, type) {
  try { return new TextDecoder(/charset=([\w-]+)/i.exec(type)?.[1] || 'utf-8').decode(body); } catch { return new TextDecoder('utf-8').decode(body); }
}

/** → {ok, status, url (nach Weiterleitung), type, text | body (PDF), pdf} */
export async function politeFetch(url, { minGap = 1000, retries = 2, timeout = 30000, robots = true } = {}) {
  if (robots && !(await robotsAllows(url))) return { ok: false, status: 'robots', url };
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    const wait = (lastHit.get(host) || 0) + minGap - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(host, Date.now());
    try {
      const r = await fetch(url, { headers: { 'user-agent': USER_AGENT, 'accept-language': 'de-AT,de;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
      const type = r.headers.get('content-type') || '';
      if ((r.status === 429 || r.status >= 500) && attempt < retries) { await sleep(5000 * (attempt + 1)); continue; }
      // PDF am Anfang erkennen: manche Server liefern Preisblätter als „octet-stream“ oder „text/html“, andere
      // schicken unter einer .pdf-Adresse eine Fehler- oder Abwehrseite
      const body = await r.arrayBuffer();
      const magic = new TextDecoder('latin1').decode(new Uint8Array(body).slice(0, 1024)).includes('%PDF-');
      if (magic) return { ok: r.ok, status: r.status, url: r.url, type, pdf: true, body };
      return { ok: r.ok, status: r.status, url: r.url, type, pdf: false, text: decode(body, type) };
    } catch (e) {
      if (attempt >= retries) {
        // „fetch failed“ allein sagt nichts: den Grund dazuschreiben (Zeitüberschreitung, DNS, TLS, Verbindung abgelehnt)
        const why = e.name === 'TimeoutError' ? `keine Antwort nach ${timeout / 1000} s` : (e.cause && (e.cause.code || e.cause.message)) || '';
        throw why ? new Error(`${e.message} (${why})`, { cause: e }) : e;
      }
      await sleep(3000 * (attempt + 1));
    }
  }
}

// Seiten, die ihre Preise erst per Skript laden: mit einem Chrome ohne Fenster öffnen und das fertige HTML lesen.
// Nur für Quellen mit „render: true“; der Chrome des Runners (CHROME_PATH oder üblicher Pfad) wird verwendet.
let browser = null;
let launching = null;
const CHROME = () => process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => { try { return statSync(p).isFile(); } catch { return false; } });

export async function renderFetch(url, { wait = 2500, timeout = 45000 } = {}) {
  const host = new URL(url).host;
  const gap = (lastHit.get(host) || 0) + 3000 - Date.now();
  if (gap > 0) await sleep(gap);
  lastHit.set(host, Date.now());
  if (!browser) {
    launching = launching || (async () => {
      const { default: puppeteer } = await import('puppeteer-core');
      const executablePath = CHROME();
      if (!executablePath) throw new Error('kein Chrome für Seiten mit Skript gefunden (CHROME_PATH setzen)');
      return puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    })();
    browser = await launching;
  }
  const page = await browser.newPage();
  try {
    await page.setExtraHTTPHeaders({ 'accept-language': 'de-AT,de;q=0.9' });
    const res = await page.goto(url, { waitUntil: 'networkidle2', timeout });
    await sleep(wait);
    const html = await page.content();
    return { ok: !!res && res.ok(), status: res ? res.status() : 'render', url: page.url(), type: 'text/html', pdf: false, text: html };
  } finally {
    await page.close().catch(() => {});
  }
}

export async function closeBrowser() { if (browser) { await browser.close().catch(() => {}); browser = null; launching = null; } }
