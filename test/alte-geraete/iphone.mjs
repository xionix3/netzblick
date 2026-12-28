// Läuft Netzblick am iPhone fehlerfrei, und übernimmt es die Schriftgröße des Geräts? Öffnet in der App im Simulator alle
// Seiten (Demo), zuerst mit normaler Schrift, dann mit großer (Einstellungen → Bedienungshilfen). Ein Prüfskript in der
// Oberfläche sieht jede Seite an und schreibt das Ergebnis in die Konsole.
//   node test/alte-geraete/iphone.mjs vorbereiten <www>
//   node test/alte-geraete/iphone.mjs <Gerät> <App.app>
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { PAGES, loaded, lookAtPage } from './seiten.mjs';

const [first, second] = process.argv.slice(2);
if (first === 'vorbereiten') {
  const inPage = function (pages, ready, look) {
    var found = [], from = Date.now(), i = Number(sessionStorage.getItem('pruefung') || 0);
    window.addEventListener('error', function (e) { found.push('Fehler: ' + e.message); });
    window.addEventListener('unhandledrejection', function (e) { found.push('Fehler: ' + ((e.reason && e.reason.message) || e.reason)); });
    (function wait() {
      var gone = Date.now() - from;
      if (gone < 3500 || (gone < 25000 && !ready())) { setTimeout(wait, 400); return; }
      var root = document.documentElement;
      console.log('NB-PRUEFUNG ' + JSON.stringify({ seite: pages[i] || 'Start', schrift: parseFloat(getComputedStyle(document.body).fontSize), gross: root.hasAttribute('data-big'), faktor: Number(root.style.getPropertyValue('--text-scale')), gefunden: found.concat(look()) }));
      sessionStorage.setItem('pruefung', ++i);
      if (i < pages.length) location.href = location.pathname + '?demo=1&sel=all&page=' + pages[i];
      else { sessionStorage.removeItem('pruefung'); console.log('NB-PRUEFUNG ende'); }
    })();
  };
  writeFileSync(`${second}/pruefung.js`, `(${inPage})(${JSON.stringify(['', ...PAGES])}, ${loaded}, ${lookAtPage});`);
  const html = readFileSync(`${second}/index.html`, 'utf8');
  if (!html.includes('<script src="app.js"')) throw new Error('index.html ist anders aufgebaut als erwartet');
  writeFileSync(`${second}/index.html`, html.replace('<script src="app.js"', '<script src="pruefung.js"></script>\n    <script src="app.js"'));
  process.exit(0);
}

const sim = (...a) => execFileSync('xcrun', ['simctl', ...a], { encoding: 'utf8' });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const problems = [];
sim('install', first, second);
for (const [size, factor] of [['large', 1], ['accessibility-medium', 1.65]]) {
  sim('ui', first, 'content_size', size);
  await wait(1500);
  const seen = [];
  await new Promise((done) => {
    const app = spawn('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', first, 'at.xionix.netzblick']);
    const stop = setTimeout(() => { problems.push(`${size}: nicht fertig geworden, gesehen: ${seen.map((x) => x.seite).join(', ') || 'nichts'}`); app.kill('SIGKILL'); done(); }, 300000);
    let rest = '';
    const read = (d) => {
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        const at = line.indexOf('NB-PRUEFUNG ');
        if (at < 0) continue;
        const text = line.slice(at + 12).trim();
        if (text.startsWith('ende')) { clearTimeout(stop); app.kill('SIGKILL'); done(); return; }
        const x = JSON.parse(text);
        seen.push(x);
        console.log(`${x.gefunden.length ? '✖' : '✔'} ${size}, ${x.seite} (Faktor ${x.faktor}, Text ${x.schrift} px)`);
        for (const f of new Set(x.gefunden)) { console.log(`    → ${f}`); problems.push(`${size}, ${x.seite}: ${f}`); }
        // nach der Startseite kommt der Verbrauch: davon ein Bild
        if (process.env.BILDER && seen.length === 1) setTimeout(() => { try { sim('io', first, 'screenshot', `${process.env.BILDER}/${size}.png`); } catch { /* nur ein Bild */ } }, 3200);
      }
    };
    app.stdout.on('data', read);
    app.stderr.on('data', read);
  });
  for (const x of seen) if (Math.abs(x.faktor - factor) > 0.02 || Math.abs(x.schrift - 16 * factor) > 0.4 || x.gross !== factor >= 1.2) problems.push(`${size}, ${x.seite}: Schrift ${x.schrift} px, Faktor ${x.faktor} statt ${factor}`);
}
console.log(problems.length ? `\nFEHLER\n${problems.map((p) => `- ${p}`).join('\n')}` : '\nAlles in Ordnung.');
process.exit(problems.length ? 1 : 0);
