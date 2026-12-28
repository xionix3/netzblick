// Oberfläche für den Test des Portal-Fensters: benutzt denselben Weg wie Netzblick (src/platform.js), öffnet das
// Testportal, schließt das Fenster, wenn es durch ist, und meldet dem Testserver, was angekommen ist.
import { portalFiles, portalClose } from '../../src/platform.js';

const SERVER = 'http://127.0.0.1:8765';
const android = /Android/.test(navigator.userAgent);
const tell = (what, body, more = '') => fetch(`${SERVER}/melden?was=${what}${more}`, { method: 'POST', body });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const through = async () => (await (await fetch(`${SERVER}/stand`)).json()).through;

async function round(n, afterwards) {
  let closed = false;
  const closing = (async () => {
    const before = await through();
    for (let i = 0; i < 400 && !closed; i++) { await wait(500); if (await through() > before || (n === 2 && i > 5)) break; }
    await wait(1500);
    if (n === 2 && android) {
      // wie ein Mensch: mit der Zurück-Geste hinaus (android.sh), nicht über Netzblick
      await tell('zurueck', 'jetzt');
      for (let i = 0; i < 60 && !closed; i++) await wait(500);
      if (closed) return;
      await tell('haengt', 'nach 30 s noch offen');
    }
    portalClose();
  })();
  const files = await portalFiles({
    url: `${SERVER}/`, title: 'Anmelden, dann: Unter „Verbrauchsdaten“ den „Datenexport“ öffnen, Zeitraum und „Viertelstundenwerte“ wählen und auf „Exportieren“ tippen.', done: 'Fertig',
    texts: { got: 'Dateien übernommen: {n}.', busy: 'Datei wird übernommen …', fail: 'Diese Datei ließ sich nicht übernehmen.' },
    onFile: ({ name, ok, count }) => tell('live', `${name} ${ok} ${count}`),
  });
  closed = true;
  await afterwards(files);
  await closing;
}

(async () => {
  document.body.textContent = 'Test läuft';
  await tell('app', navigator.userAgent);
  await round(1, async (files) => { for (const f of files) await tell('datei', new Blob([f.data]), `&name=${encodeURIComponent(f.name)}`); });
  // zweites Mal öffnen: Die Anmeldung vom ersten Mal muss weg sein. Sieht der Server am Cookie.
  await wait(1000);
  await round(2, async () => {});
  await tell('ende', 'ok');
})().catch((e) => tell('fehler', String((e && e.message) || e)));
