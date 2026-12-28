// Prüft das Portal-Fenster am echten Programm (Windows, macOS, Linux) und an der echten App (Android, iPhone).
//   node test/portalfenster/pruefen.mjs --www <Ordner>        Test-Oberfläche bauen, sie ersetzt im Test www/
//   node test/portalfenster/pruefen.mjs [--tempo ms] -- <Befehl …>   Testportal starten, Befehl ausführen, Ergebnis prüfen
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { startPortal, EXPECTED } from './portal.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const option = (n, d) => { const i = args.indexOf(n); return i >= 0 && (args.indexOf('--') < 0 || i < args.indexOf('--')) ? args[i + 1] : d; };

const www = option('--www');
if (www) {
  rmSync(www, { recursive: true, force: true });
  mkdirSync(www, { recursive: true });
  // dieselben Einstellungen wie scripts/build.mjs, damit die Skripte für das Fenster gleich verkleinert werden
  await build({ entryPoints: [resolve(here, 'app.js')], bundle: true, minify: true, format: 'iife', target: ['chrome80'], outfile: resolve(www, 'app.js'), define: { __APP_VERSION__: '"test"', __STORE__: '""' }, logLevel: 'info' });
  writeFileSync(resolve(www, 'index.html'), '<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Netzblick-Test</title></head><body><script src="app.js"></script></body></html>');
  process.exit(0);
}

const started = Date.now();
const marker = '/tmp/netzblick-portal-offen'; // ab jetzt lohnt sich ein Bild (android.sh, ios.sh)
if (process.platform !== 'win32') rmSync(marker, { force: true });
let finish;
const ended = new Promise((r) => { finish = r; });
const portal = await startPortal({
  tempo: Number(option('--tempo', 1500)),
  onReport: (what, value) => { console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${what}: ${value}`); if (what === 'fremd' && process.platform !== 'win32') writeFileSync(marker, ''); if (what === 'ende' || what === 'fehler') finish(); },
});
const command = args.slice(args.indexOf('--') + 1);
// eigene Prozessgruppe, damit am Ende auch alles zugeht, was der Befehl gestartet hat
const child = args.includes('--') && command.length ? spawn(command[0], command.slice(1), { stdio: 'inherit', env: process.env, detached: process.platform !== 'win32' }) : null;
if (child) child.on('error', (e) => { console.log(`Programm startet nicht: ${e.message}`); finish(); });
if (child) child.on('exit', (code) => { if (code) { console.log(`Der Befehl ist mit ${code} beendet`); finish(); } });
await Promise.race([ended, new Promise((r) => { setTimeout(r, Number(option('--limit', 180)) * 1000); })]);
if (child && child.pid) {
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f']); else process.kill(-child.pid, 'SIGKILL'); } catch { /* schon zu */ }
}
portal.close();

const { files, reports, opened } = portal.state;
const problems = [];
for (const [name, data] of EXPECTED) {
  const got = files.filter((f) => f.name.normalize('NFC') === name);
  if (got.length !== 1) problems.push(got.length ? `„${name}“ kam ${got.length}-mal an` : `„${name}“ fehlt`);
  else if (!got[0].data.equals(data)) problems.push(`„${name}“ hat ${got[0].data.length} statt ${data.length} Bytes oder anderen Inhalt`);
}
for (const f of files) if (!EXPECTED.has(f.name.normalize('NFC'))) problems.push(`„${f.name}“ war nicht erwartet`);
const find = (w) => reports.filter((r) => r[0] === w).map((r) => r[1]);
if (!find('ende').length) problems.push(`Test nicht zu Ende: ${find('fehler').join('; ') || 'keine Meldung'}`);
if (opened.length < 2) problems.push('Das Fenster ging kein zweites Mal auf');
if (opened.slice(1).some(Boolean)) problems.push('Beim zweiten Öffnen war die Anmeldung noch da');
const foreign = JSON.parse(find('fremd')[0] || 'null');
if (!foreign) problems.push('Keine Auskunft, ob die fremde Seite an die Befehle des Programms kommt');
else if (!(foreign.tauri === 'nicht da' || /not allowed/i.test(foreign.tauri)) || foreign.android !== 'undefined' || foreign.ios !== 'false') problems.push(`Die fremde Seite erreicht das Programm: ${JSON.stringify(foreign)}`);
console.log(problems.length ? `\nFEHLER\n${problems.map((p) => `- ${p}`).join('\n')}` : `\nAlles da: ${EXPECTED.size} Dateien, Anmeldung danach gelöscht, fremde Seite ohne Zugriff.`);
process.exit(problems.length ? 1 : 0);
