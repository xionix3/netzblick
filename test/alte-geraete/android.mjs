// Läuft Netzblick mit einer alten Web-Ansicht? Öffnet in der App im Emulator (Android 11 mit WebView 83, nie aktualisiert)
// alle Seiten (Demo) und meldet jeden Fehler. Spricht über die Entwicklerschnittstelle der Web-Ansicht mit der App; im Test
// ist sie eingeschaltet, in der veröffentlichten App nicht.
//   node test/alte-geraete/android.mjs <app-debug.apk>
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { PAGES, loaded, lookAtPage } from './seiten.mjs';

const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8 });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
adb('wait-for-device');
adb('install', '-r', '-t', process.argv[2]);
adb('shell', 'am', 'start', '-W', '-n', 'at.xionix.netzblick/.MainActivity');
let socket = null;
for (let i = 0; i < 60 && !socket; i++) {
  await wait(1000);
  socket = (/@(webview_devtools_remote_\d+)/.exec(adb('shell', 'cat', '/proc/net/unix')) || [])[1];
}
if (!socket) { console.log('Die Web-Ansicht meldet sich nicht'); process.exit(1); }
adb('forward', 'tcp:9222', `localabstract:${socket}`);
const get = async (path) => (await fetch(`http://127.0.0.1:9222${path}`)).json();
console.log((await get('/json/version')).Browser);
let target = null;
for (let i = 0; i < 30 && !target; i++) { target = (await get('/json')).find((t) => t.type === 'page' && /localhost/.test(t.url)); if (!target) await wait(1000); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, x) => { ws.onopen = r; ws.onerror = () => x(new Error('keine Verbindung')); });
let n = 0, found = [];
const open = new Map();
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const p = open.get(m.id); open.delete(m.id); if (m.error) p.x(new Error(m.error.message)); else p.r(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; found.push(`Fehler: ${(d.exception && d.exception.description) || d.text}`.split('\n').slice(0, 3).join(' | ')); }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') found.push(`Konsole: ${m.params.args.map((a) => a.value || a.description || '').join(' ').slice(0, 300)}`);
};
const send = (method, params = {}) => new Promise((r, x) => { open.set(++n, { r, x }); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async (code) => { const { result, exceptionDetails: e } = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true }); if (e) throw new Error(e.text); return result.value; };
await send('Runtime.enable');
await send('Page.enable');

const problems = [];
const home = new URL(target.url).origin;
for (const id of ['', ...PAGES]) {
  found = [];
  const name = id || 'Start';
  try {
    await send('Page.navigate', { url: id ? `${home}/?demo=1&sel=all&page=${id}` : `${home}/` });
    await wait(2500);
    for (let i = 0; i < 60 && !await run(`(${loaded.toString()})()`); i++) await wait(400);
    found.push(...await run(`(${lookAtPage.toString()})()`));
    if (process.env.BILDER && ['', 'usage', 'savings', 'spot', 'tariff', 'settings'].includes(id)) {
      // Bild vom Gerät, nicht von der Entwicklerschnittstelle: ihr fehlen im Emulator die Zeichenflächen der Diagramme
      writeFileSync(`${process.env.BILDER}/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
    }
  } catch (e) { found.push(`Abbruch: ${e.message}`); }
  console.log(`${found.length ? '✖' : '✔'} ${name}`);
  for (const f of new Set(found)) { console.log(`    → ${f}`); problems.push(`${name}: ${f}`); }
}
ws.close();
console.log(problems.length ? `\nFEHLER\n${problems.map((p) => `- ${p}`).join('\n')}` : `\nAlles in Ordnung: ${PAGES.length + 1} Ansichten ohne Fehler.`);
process.exit(problems.length ? 1 : 0);
