// Läuft Netzblick mit einer alten Web-Ansicht? Öffnet in der App im Emulator (Android 11 mit WebView 83, nie aktualisiert)
// alle Seiten (Demo) und meldet jeden Fehler. Danach dasselbe mit großer Schrift in den Einstellungen des Geräts.
// Spricht über die Entwicklerschnittstelle der Web-Ansicht mit der App; im Test ist sie eingeschaltet, in der
// veröffentlichten App nicht.
//   node test/alte-geraete/android.mjs <app-debug.apk>
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { PAGES, loaded, lookAtPage } from './seiten.mjs';

const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8 });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const get = async (path) => (await fetch(`http://127.0.0.1:9222${path}`)).json();
const problems = [];

/** App frisch starten und mit ihrer Web-Ansicht verbinden */
async function connect() {
  adb('shell', 'am', 'force-stop', 'at.xionix.netzblick');
  adb('shell', 'am', 'start', '-W', '-n', 'at.xionix.netzblick/.MainActivity');
  let socket = null;
  for (let i = 0; i < 60 && !socket; i++) {
    await wait(1000);
    const pid = adb('shell', 'pidof at.xionix.netzblick || true').trim();
    if (pid && adb('shell', 'cat', '/proc/net/unix').includes(`@webview_devtools_remote_${pid}`)) socket = `webview_devtools_remote_${pid}`;
  }
  if (!socket) throw new Error('Die Web-Ansicht meldet sich nicht');
  adb('forward', 'tcp:9222', `localabstract:${socket}`);
  let target = null;
  for (let i = 0; i < 30 && !target; i++) { target = (await get('/json')).find((t) => t.type === 'page' && /localhost/.test(t.url)); if (!target) await wait(1000); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, x) => { ws.onopen = r; ws.onerror = () => x(new Error('keine Verbindung')); });
  let n = 0;
  const open = new Map(), app = { home: new URL(target.url).origin, found: [], close: () => ws.close() };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const p = open.get(m.id); open.delete(m.id); if (m.error) p.x(new Error(m.error.message)); else p.r(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; app.found.push(`Fehler: ${(d.exception && d.exception.description) || d.text}`.split('\n').slice(0, 3).join(' | ')); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') app.found.push(`Konsole: ${m.params.args.map((a) => a.value || a.description || '').join(' ').slice(0, 300)}`);
  };
  app.send = (method, params = {}) => new Promise((r, x) => { open.set(++n, { r, x }); ws.send(JSON.stringify({ id: n, method, params })); });
  app.run = async (code) => { const { result, exceptionDetails: e } = await app.send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true }); if (e) throw new Error(e.text); return result.value; };
  await app.send('Runtime.enable');
  await app.send('Page.enable');
  return app;
}

/** Alle Seiten öffnen und ansehen */
async function walk(title, pages, shots = []) {
  const app = await connect();
  console.log(`\n${title}: ${await app.run('JSON.stringify([innerWidth, getComputedStyle(document.body).fontSize, document.documentElement.style.getPropertyValue("--text-scale")])')}`);
  for (const id of pages) {
    app.found = [];
    const name = `${title}, ${id || 'Start'}`;
    try {
      await app.send('Page.navigate', { url: id ? `${app.home}/?demo=1&sel=all&page=${id}` : `${app.home}/` });
      await wait(2500);
      for (let i = 0; i < 60 && !await app.run(`(${loaded.toString()})()`); i++) await wait(400);
      app.found.push(...await app.run(`(${lookAtPage.toString()})()`));
      // Bild vom Gerät, nicht von der Entwicklerschnittstelle: ihr fehlen im Emulator die Zeichenflächen der Diagramme
      if (process.env.BILDER && shots.includes(id)) writeFileSync(`${process.env.BILDER}/${title}-${id || 'start'}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
    } catch (e) { app.found.push(`Abbruch: ${e.message}`); }
    console.log(`${app.found.length ? '✖' : '✔'} ${name}`);
    for (const f of new Set(app.found)) { console.log(`    → ${f}`); problems.push(`${name}: ${f}`); }
  }
  app.close();
}

adb('wait-for-device');
adb('install', '-r', '-t', process.argv[2]);
adb('shell', 'dumpsys package com.google.android.webview | grep -m1 versionName || true');
await walk('Schrift 100', ['', ...PAGES], ['usage', 'savings', 'spot']);
for (const size of [1.3, 2]) {
  adb('shell', 'settings', 'put', 'system', 'font_scale', String(size));
  await walk(`Schrift ${size * 100}`, ['', 'usage', 'power', 'savings', 'tariff', 'spot', 'settings', 'info'], ['', 'usage', 'settings']);
}
console.log(problems.length ? `\nFEHLER\n${problems.map((p) => `- ${p}`).join('\n')}` : '\nAlles in Ordnung.');
process.exit(problems.length ? 1 : 0);
