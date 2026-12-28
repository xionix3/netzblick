// Nachgebautes Kundenportal zum Testen des Portal-Fensters: Anmeldung mit Cookie, Export auf viele Arten, wie echte
// Portale es machen. Klickt sich selbst durch. Alle Werte sind erfunden.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

export const PORT = 8765, OTHER = 8766;
const p2 = (n) => String(n).padStart(2, '0');
export const csv = (kind) => `Beginn;Verbrauch (kWh)\n${Array.from({ length: 96 }, (_, i) => `02.11.2026 ${p2(Math.floor(i / 4))}:${p2((i % 4) * 15)};0,${p2(kind)}0`).join('\n')}\n`;
const xls = readFileSync(new URL('../fixtures/netzooe.xls', import.meta.url));

/** Was ankommen muss: Name → Inhalt. Ein Stern steht für eine Datei ohne Namen, sie zählt nach dem Inhalt. */
export const EXPECTED = new Map([
  ['Verbrauch gebaut.csv', csv(1)],
  ['lose.csv', csv(2)],
  ['filesaver.csv', csv(3)],
  ['Export 4.csv', csv(4)],
  ['Lastprofil März.xls', xls],
  ['Export 6.csv', csv(6)],
  ['Daten.csv', csv(7)],
  ['rahmen.csv', csv(8)],
  ['Export 9.csv', csv(9)],
  ['Export 10.csv', csv(10)],
  ['Export 11.csv', csv(11)],
  ['verbrauch12.csv', csv(12)],
  ['verbrauch13.xlsx', xls],
  ['Export 14.csv', csv(14)],
  ['Export 15.csv', csv(15)],
  ['verbrauch16.txt', csv(16)],
  ['*17', csv(17)],
  ['*18', csv(18)],
  ['einmal.csv', csv(19)],
].map(([n, c]) => [n, Buffer.from(c)]));

const page = (body, script = '') => `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Testportal</title></head><body style="font:18px sans-serif">${body}<script>${script}</script></body></html>`;

const LOGIN = page('<form method="post" action="/login"><input name="user" value="max"><input type="password" name="pass" value="kennwort"><button id="los">Anmelden</button></form>', 'setTimeout(() => los.click(), 800)');

const START = (tempo) => page(`<h1>Verbrauch</h1>
<p><button id="a">In der Seite gebaut</button> <button id="b">Verweis hängt nicht in der Seite</button> <button id="c">Wie FileSaver</button></p>
<p><a id="d" href="/export.csv?art=4">Als Adresse</a> <a id="f" target="_blank" href="/export.csv?art=6">Im neuen Fenster</a></p>
<form method="post" action="/export"><input type="hidden" name="token" value="geheim-7"><input type="hidden" name="art" value="5"><button id="e" name="knopf" value="excel">Über ein Formular</button></form>
<p><a id="g" download="Daten.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(csv(7))}">In der Adresse</a></p>
<p><button id="j">Fenster nach dem Laden</button> <button id="k">Erst leeres Fenster, dann Adresse</button></p>
<p><button id="r">Gebaute Datei im neuen Fenster</button> <button id="s">Gebaute Datei als Adresse</button> <a id="t" download="einmal.csv" href="/einmal/19">Gilt nur einmal</a></p>
<p><a id="l" href="/umleitung?art=11">Mit Weiterleitung</a> <a id="m" href="/werte/verbrauch12.csv">Ohne Hinweis auf Download</a> <a id="n" href="/werte/verbrauch13.xlsx">Excel ohne Hinweis</a> <a id="q" href="/werte/verbrauch16.txt">Als Text</a></p>
<p><a id="o" href="http://127.0.0.1:${OTHER}/export.csv?art=15">Von einem anderen Server</a></p>
<iframe id="h" src="/rahmen" style="width:100%;height:80px"></iframe>`, `
  const get = async (n) => new Blob([await (await fetch('/api/werte?art=' + n)).text()], { type: 'text/csv' });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  a.onclick = async () => { const x = document.createElement('a'); x.href = URL.createObjectURL(await get(1)); x.download = 'Verbrauch gebaut.csv'; document.body.append(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(x.href), 0); };
  b.onclick = async () => { const x = document.createElement('a'); x.href = URL.createObjectURL(await get(2)); x.download = 'lose.csv'; x.click(); };
  c.onclick = async () => { const x = document.createElement('a'); x.href = URL.createObjectURL(await get(3)); x.download = 'filesaver.csv'; x.dispatchEvent(new MouseEvent('click')); };
  j.onclick = async () => { await wait(300); window.open('/export.csv?art=9'); };
  k.onclick = async () => { const w = window.open('', '_blank'); w.document.write('Bitte warten'); await wait(300); w.location.href = '/export.csv?art=10'; };
  r.onclick = async () => { window.open(URL.createObjectURL(await get(17))); };
  s.onclick = async () => { location.href = URL.createObjectURL(new Blob([await get(18)], { type: 'application/octet-stream' })); };
  // Kommt die fremde Seite an die Befehle des Programms oder an die Brücke der App?
  (async () => {
    const found = { tauri: 'nicht da', android: typeof window.androidBridge, ios: String(!!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge)) };
    if (window.__TAURI_INTERNALS__) found.tauri = await window.__TAURI_INTERNALS__.invoke('secret_get', { key: 'x' }).then((v) => 'ERLAUBT ' + JSON.stringify(v), (e) => String(e));
    fetch('/melden?was=fremd', { method: 'POST', body: JSON.stringify(found) });
  })();
  (async () => {
    await wait(${tempo});
    // der Reihe nach; nach dem Zurück von einer angezeigten Datei geht es weiter, wo es aufgehört hat
    const steps = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'j', 'k', 'l', 's', 't', 'm', 'n', 'o', 'q', 'r', 'h'];
    for (let i = Number(sessionStorage.getItem('schritt') || 0); i < steps.length; i = Number(sessionStorage.getItem('schritt'))) {
      sessionStorage.setItem('schritt', i + 1);
      // null: Beim Wechsel zum Download bricht die Web-Ansicht laufende Abfragen der Seite manchmal ab
      const sent = () => fetch('/stand', { cache: 'no-store' }).then((r) => r.json()).then((x) => x.sent).catch(() => null), before = await sent();
      if (steps[i] === 'h') document.getElementById('h').contentDocument.getElementById('i').click();
      else document.getElementById(steps[i]).click();
      // erst weiter, wenn der Server die Datei geschickt hat: auf langsamen Rechnern bräche der nächste Klick sie sonst ab
      if ('defjkltmnoq'.includes(steps[i])) { for (let n = 0, now = before; n < 60 && (now === before || now === null); n++) { await wait(300); now = await sent(); } }
      await wait(['m', 'q', 'r'].includes(steps[i]) ? ${tempo} + 1500 : ${tempo});
    }
    location.href = '/streng';
  })();`);
const FRAME = page('<button id="i">CSV im Rahmen</button>', `i.onclick = async () => { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob([await (await fetch('/api/werte?art=8')).text()])); x.download = 'rahmen.csv'; document.body.append(x); x.click(); };`);
// Eine Seite, die ihren Skripten jede Abfrage verbietet
const STRICT = (tempo) => page('<a id="p" href="/export.csv?art=14">Strenge Seite</a>', `setTimeout(() => { p.click(); setTimeout(() => { location.href = '/durch'; }, ${tempo * 2}); }, 500);`);

/**
 * Vergleicht, was ankam, mit EXPECTED → Mängel als Text. nameless: Ältere Web-Ansichten von Android kennen den Namen einer
 * Datei aus einem Rahmen nicht, sie heißt dann „Datei“.
 */
export function compare(files, { nameless = false } = {}) {
  const problems = [], used = new Set();
  const plain = (f) => f.name.normalize('NFC');
  for (const [name, data] of EXPECTED) {
    const got = files.filter((f) => (name.startsWith('*') || (nameless && f.name === 'Datei') ? f.data.equals(data) : plain(f) === name));
    for (const f of got) used.add(f);
    if (got.length !== 1) problems.push(got.length ? `„${name}“ kam ${got.length}-mal an` : `„${name}“ fehlt`);
    else if (!got[0].data.equals(data)) problems.push(`„${name}“ hat ${got[0].data.length} statt ${data.length} Bytes oder anderen Inhalt`);
  }
  for (const f of files) if (!used.has(f)) problems.push(`„${f.name}“ war nicht erwartet`);
  return problems;
}

/** → {close(), state}: state.reports = Meldungen, state.files = angekommene Dateien, state.logins = Cookies beim Öffnen */
export async function startPortal({ tempo = 1500, onReport = () => {} } = {}) {
  const state = { reports: [], files: [], opened: [], through: 0, once: 0, sent: 0 };
  const report = (what, value) => { state.reports.push([what, value]); onReport(what, value); };
  const handle = (q, r) => {
    const u = new URL(q.url, `http://127.0.0.1:${PORT}`), signedIn = /sitzung=1/.test(q.headers.cookie || '');
    const parts = [];
    q.on('data', (d) => parts.push(d));
    q.on('end', () => {
      const body = Buffer.concat(parts);
      const send = (status, type, data, more = {}) => { r.writeHead(status, { 'content-type': type, ...more }); r.end(data); };
      const html = (s, more) => send(200, 'text/html; charset=utf-8', s, more);
      const attach = (data, name, type = 'text/csv; charset=utf-8') => send(200, type, data, { 'content-disposition': `attachment; ${name}` });
      if (u.pathname === '/melden' || u.pathname === '/stand') {
        // von der Oberfläche der App aus, also von einer anderen Adresse
        r.setHeader('access-control-allow-origin', '*');
        r.setHeader('access-control-allow-headers', '*');
        r.setHeader('access-control-allow-private-network', 'true');
        if (q.method === 'OPTIONS') return send(204, 'text/plain');
        if (u.pathname === '/stand') return send(200, 'application/json', JSON.stringify({ through: state.through, opened: state.opened.length, sent: state.sent }));
        const what = u.searchParams.get('was');
        if (what === 'datei') { state.files.push({ name: u.searchParams.get('name'), data: body }); report('datei', `${u.searchParams.get('name')} (${body.length} Bytes)`); } else report(what, body.toString());
        return send(204, 'text/plain');
      }
      if (u.pathname === '/') { state.opened.push(signedIn); return html(LOGIN); }
      if (u.pathname === '/login') return send(302, 'text/plain', '', { location: '/start', 'set-cookie': 'sitzung=1; Path=/; HttpOnly' });
      if (!signedIn) return send(403, 'text/plain', 'nicht angemeldet');
      if (/^\/(export|einmal|werte\/)/.test(u.pathname)) r.on('finish', () => { state.sent++; });
      const kind = Number(u.searchParams.get('art'));
      if (u.pathname === '/start') return html(START(tempo));
      if (u.pathname === '/rahmen') return html(FRAME);
      if (u.pathname === '/streng') return html(STRICT(tempo), { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'" });
      if (u.pathname === '/durch') { state.through++; report('portal', 'durch'); return html(page('<p>Fertig.</p>')); }
      if (u.pathname === '/api/werte') return send(200, 'text/plain', csv(kind));
      if (u.pathname === '/export.csv') return attach(csv(kind), `filename="Export ${kind}.csv"`);
      if (u.pathname === '/einmal/19') { state.once++; report('server', `${q.method} /einmal/19, Abruf ${state.once}, ${q.headers.range || 'ganz'}`); return state.once === 1 ? attach(csv(19), 'filename="einmal.csv"') : send(410, 'text/plain', 'schon abgeholt'); }
      if (u.pathname === '/umleitung') return send(302, 'text/plain', '', { location: `/export.csv?art=${kind}` });
      if (u.pathname === '/werte/verbrauch12.csv') return send(200, 'text/csv', csv(12));
      if (u.pathname === '/werte/verbrauch16.txt') return send(200, 'text/plain', csv(16));
      if (u.pathname === '/werte/verbrauch13.xlsx') return send(200, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls);
      if (u.pathname === '/export') {
        if (q.method !== 'POST' || !/token=geheim-7/.test(body) || !/knopf=excel/.test(body)) return send(400, 'text/plain', `Formular unvollständig: ${body}`);
        return attach(xls, "filename*=UTF-8''Lastprofil%20M%C3%A4rz.xls", 'application/vnd.ms-excel');
      }
      return send(404, 'text/plain', 'gibt es nicht');
    });
  };
  const servers = await Promise.all([PORT, OTHER].map((p) => new Promise((ok, no) => { const s = createServer(handle); s.on('error', no); s.listen(p, '127.0.0.1', () => ok(s)); })));
  return { state, close: () => servers.forEach((s) => { s.closeAllConnections(); s.close(); }) };
}
