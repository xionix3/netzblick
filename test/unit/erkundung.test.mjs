import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoutRecorder, SCOUT_SCRIPT, maskUrl, shape, maskFile, buildScoutReport, portalName } from '../../src/erkundung.js';

test('Adressen: Rechner und Aufbau bleiben, Nummern, Tokens und Werte nicht', () => {
  assert.equal(maskUrl('https://api.example.at/v1/zaehlpunkte/1234567/AT0010000000000000001000004711111/messwerte?datumVon=2026-12-01&datumBis=2026-12-31&wertetyp=QUARTER_HOUR'),
    'https://api.example.at/v1/zaehlpunkte/9999999/AA9999999999999999999999999999999/messwerte?datumVon=9999-99-99&datumBis=9999-99-99&wertetyp=QUARTER_HOUR');
  const kc = maskUrl('https://log.example/auth/realms/x/protocol/openid-connect/auth?client_id=wn-smartmeter&redirect_uri=https%3A%2F%2Fportal.example%2F&response_mode=fragment&response_type=code&scope=openid&nonce=abcDEF123&state=xyz987&code_challenge=AbC-dEf_123&code_challenge_method=S256');
  assert.match(kc, /client_id=wn-smartmeter/);
  assert.match(kc, /redirect_uri=https:\/\/portal\.example\//);
  assert.match(kc, /code_challenge_method=S256/);
  assert.doesNotMatch(kc, /abcDEF123|xyz987|AbC-dEf_123/);
  const back = maskUrl('https://portal.example/#state=xyz987&session_state=1111-2222&code=geheim.geheim.geheim');
  assert.doesNotMatch(back, /xyz987|1111|geheim/);
  assert.match(back, /#state=…&session_state=…&code=…/);
  assert.equal(maskUrl('https://portal.example/api/user/max.mustermann@example.at/profile'), 'https://portal.example/api/user/a@a/profile');
  assert.equal(maskUrl('https://x.example/api/values/normal?meteringPointIdentifier=AT0090000000000000000000000012345&timeParameter=original&name=Max'),
    'https://x.example/api/values/normal?meteringPointIdentifier=AA9999999999999999999999999999999&timeParameter=original&name=…');
  assert.equal(maskUrl('blob:https://portal.example/1234-abcd'), 'blob:…');
  assert.equal(maskUrl('https://portal.example/#/verbrauch/tag'), 'https://portal.example/#/verbrauch/tag');
});

test('Antworten: Feldnamen und Art der Werte, keine Werte, keine Namen', () => {
  const s = shape({
    zaehlpunkt: 'AT0010000000000000001000004711111',
    kunde: { vorname: 'Max', nachname: 'Mustermann', kundennummer: 1234567, email: 'max@example.at' },
    anlage: { typ: 'BEZUG', bundesland: 'WIEN', bezeichnung: 'Wohnung Oma' },
    zaehlwerke: [{ obisCode: '1-1:1.8.0', einheit: 'WH', messwerte: [
      { messwert: 123, zeitVon: '2026-12-01T00:00:00.000Z', zeitBis: '2026-12-01T00:15:00.000Z', qualitaet: 'VAL' },
      { messwert: 98.5, zeitVon: '2026-12-01T00:15:00.000Z', zeitBis: '2026-12-01T00:30:00.000Z', qualitaet: 'VAL' },
      { messwert: 77, zeitVon: '2026-12-01T00:30:00.000Z', zeitBis: '2026-12-01T00:45:00.000Z', qualitaet: 'EST' },
    ] }],
    token: 'eyJhbGciOi.abc.def',
    '2026-12-01': { status: 'gemessen' },
  });
  const text = JSON.stringify(s);
  assert.doesNotMatch(text, /Max|Mustermann|1234567|4711|example\.at|Oma|eyJ|123|98\.5|2026/);
  assert.equal(s.zaehlpunkt, 'AA9999999999999999999999999999999');
  assert.deepEqual(s.kunde, { vorname: 'text', nachname: 'text', kundennummer: 'number', email: 'text' });
  assert.equal(s.anlage.typ, 'BEZUG');
  assert.equal(s.anlage.bezeichnung, 'text');
  assert.equal(s.zaehlwerke.of.obisCode, '1-1:1.8.0');
  assert.equal(s.zaehlwerke.of.einheit, 'WH');
  assert.equal(s.zaehlwerke.of.messwerte['[]'], 3);
  assert.deepEqual(s.zaehlwerke.of.messwerte.of, { messwert: 'int', zeitVon: '9999-99-99T99:99:99.999Z', zeitBis: '9999-99-99T99:99:99.999Z', qualitaet: 'VAL' });
  assert.equal(s.token, 'text');
  assert.ok('9999-99-99' in s);
  // Aufzählung in Kleinbuchstaben bleibt nur, wenn sie sich wiederholt
  const rows = shape({ rows: [{ status: 'gemessen' }, { status: 'gemessen' }, { status: 'gemessen' }], ort: 'Eisenstadt', einmal: 'Eisenstadt' });
  assert.equal(rows.rows.of.status, 'gemessen');
  assert.equal(rows.ort, 'text');
  assert.equal(rows.einmal, 'Aaaaaaaaaa');
});

test('Exportdatei: nur die Zeile mit den Spaltentiteln bleibt lesbar', () => {
  const head = maskFile('Kunde;Max Mustermann\nZählpunkt;AT0010000000000000001000004711111\nDatum;Zeit von;Verbrauch [kWh]\n01.12.2026;00:00;0,123\n01.12.2026;00:15;0,456\n');
  assert.deepEqual(head, ['Aaaaa;Aaa Aaaaaaaaaa', 'Aaaaaaaaa;AA9999999999999999999999999999999', 'Datum;Zeit von;Verbrauch [kWh]', '99.99.9999;99:99;9,999', '99.99.9999;99:99;9,999']);
});

/** Ein nachgebautes Fenster eines Portals */
function fakeWindow({ bridge = true } = {}) {
  const sent = [];
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
  const listeners = {};
  class XHR {
    constructor() { this.l = {}; this.responseType = ''; }
    open(m, u) { this.m = m; this.u = u; }
    setRequestHeader() {}
    addEventListener(n, f) { this.l[n] = f; }
    getResponseHeader() { return 'application/json'; }
    send() { this.status = 200; this.responseText = JSON.stringify({ accounts: [{ displayName: 'Max Mustermann', meteringPointIdentifier: 'AT0090000000000000000000000012345' }] }); this.l.loadend(); }
  }
  const w = {
    location: { href: 'https://portal.example/app/#/home' },
    sessionStorage: store(), localStorage: store(),
    document: { cookie: 'JSESSIONID=abc; lang=de', querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, body: null },
    addEventListener: (n, f) => { listeners[n] = f; }, setTimeout: () => 0, setInterval: () => 0,
    URL, URLSearchParams, Blob, FormData, btoa,
    XMLHttpRequest: XHR,
    fetch: async (url) => new Response(JSON.stringify({ zaehlwerke: [{ einheit: 'WH', messwerte: [{ messwert: 5, zeitVon: '2026-12-01T00:00:00Z' }] }] }), { status: 200, headers: { 'content-type': 'application/json' } }),
  };
  if (bridge) w.NetzblickScout = { record: (j) => sent.push(JSON.parse(j)) };
  return { w, sent };
}

test('Mitschreiber: fetch und XHR des Portals, ohne Inhalte, ohne das Portal zu stören', async () => {
  const { w, sent } = fakeWindow();
  scoutRecorder(w, true);
  const res = await w.fetch('/api/zaehlpunkte/1234567/messwerte?datumVon=2026-12-01&wertetyp=DAY', { method: 'get', headers: { Authorization: 'Bearer geheim.geheim', 'X-Gateway-APIKey': 'abcdef123456', Accept: 'application/json' } });
  assert.equal((await res.json()).zaehlwerke[0].messwerte[0].messwert, 5); // das Portal bekommt seine Antwort unverändert
  await new Promise((r) => setTimeout(r, 20));
  const x = new w.XMLHttpRequest();
  x.open('POST', 'https://portal.example/api/account/login');
  x.send(JSON.stringify({ username: 'max@example.at', password: 'geheim123' }));
  assert.equal(sent.length, 2);
  const [f, xr] = sent;
  assert.equal(f.method, 'GET');
  assert.equal(f.url, 'https://portal.example/api/zaehlpunkte/9999999/messwerte?datumVon=9999-99-99&wertetyp=DAY');
  assert.deepEqual(f.headers, { authorization: 'Bearer …', 'x-gateway-apikey': '…', accept: 'application/json' });
  assert.deepEqual(f.response.json, { zaehlwerke: { '[]': 1, of: { einheit: 'WH', messwerte: { '[]': 1, of: { messwert: 'int', zeitVon: '9999-99-99T99:99:99Z' } } } } });
  assert.equal(xr.method, 'POST');
  assert.deepEqual(xr.body, { json: { username: 'text', password: 'text' } });
  assert.doesNotMatch(JSON.stringify(sent), /geheim|max@|Mustermann|12345|abcdef/);
  // derselbe Abruf wird höchstens zweimal notiert
  for (let i = 0; i < 5; i++) await w.fetch('/api/zaehlpunkte/1234567/messwerte?datumVon=2026-12-02&wertetyp=DAY');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.filter((r) => r.via === 'fetch').length, 2);
  // am Ende: Namen der Cookies, keine Werte
  w.__nbScoutFlush();
  const page = sent.at(-1);
  assert.equal(page.kind, 'page');
  assert.deepEqual(page.cookies, ['JSESSIONID', 'lang']);
});

test('Mitschreiber am Desktop: Übergabe über eine eigene Adresse', async () => {
  const { w } = fakeWindow({ bridge: false });
  scoutRecorder(w, true);
  await w.fetch('https://portal.example/api/x');
  await new Promise((r) => setTimeout(r, 20));
  w.__nbScoutFlush();
  assert.match(w.location.href, /^netzblick-scout:\/\/done\/[A-Za-z0-9_-]+$/);
  const b64 = w.location.href.split('/done/')[1].replace(/-/g, '+').replace(/_/g, '/');
  const log = JSON.parse(decodeURIComponent(escape(atob(b64))));
  assert.equal(log[0].url, 'https://portal.example/api/x');
  assert.equal(log.at(-1).kind, 'page');
});

test('Eingeschleuster Text ist eigenständig und lässt sich ausführen', () => {
  assert.ok(SCOUT_SCRIPT.length > 3000);
  const { w, sent } = fakeWindow();
  new Function('window', SCOUT_SCRIPT)(w);
  assert.equal(w.__nbScout, true);
  assert.equal(typeof w.__nbScoutFlush, 'function');
  assert.equal(sent.length, 0);
});

test('Bericht: Seitenfolge ohne Tokens, gleiche Abrufe zusammengefasst', () => {
  const rep = buildScoutReport({
    operator: 'Wiener Netze', portal: 'https://portal.example/', version: '1.20.0', device: 'Android, Android 14',
    nav: ['https://portal.example/', 'https://log.example/auth?client_id=abc&state=geheim1', 'https://portal.example/#state=geheim1&code=geheim2', 'https://portal.example/#state=geheim1&code=geheim2'],
    records: [
      JSON.stringify({ kind: 'request', method: 'GET', url: 'https://api.example/v/999/messwerte?wertetyp=DAY', status: 200, response: { type: 'application/json', json: { '[]': 0, of: null } } }),
      { kind: 'request', method: 'GET', url: 'https://api.example/v/999/messwerte?wertetyp=DAY', status: 200, response: { type: 'application/json', json: { a: 'int' } } },
      { kind: 'request', method: 'GET', url: 'https://api.example/v/999/messwerte?wertetyp=QUARTER_HOUR', status: 200, response: { type: 'application/json', json: { b: 'float' } } },
      { kind: 'download', url: 'blob:…', type: 'text/csv', size: 1234 },
      { kind: 'page', url: 'https://log.example/auth', captcha: ['friendlycaptcha'], cookies: [], forms: [{ method: 'post', action: 'https://log.example/login', fields: ['text:username', 'password:password'] }] },
      { kind: 'file', type: 'text/csv', size: 1234, file: ['Datum;kWh', '99.99.9999;9,9'] },
      'kaputt{',
    ],
  });
  const r = JSON.parse(rep.text);
  // gleiche Adresse: zusammengefasst, die ergiebigere Antwort zählt; anderer Zeitraster: eigener Eintrag
  assert.deepEqual(rep.counts, { requests: 2, pages: 3, files: 1 });
  assert.equal(r.abrufe[0].times, 2);
  assert.deepEqual(r.abrufe[0].response.json, { a: 'int' });
  assert.deepEqual(r.abrufe[1].response.json, { b: 'float' });
  assert.equal(r.seitenfolge[1], 'https://log.example/auth?client_id=abc&state=…');
  assert.doesNotMatch(rep.text, /geheim/);
  assert.equal(r.seiten[0].captcha[0], 'friendlycaptcha');
  assert.equal(r.dateien[0].file[0], 'Datum;kWh');
});

test('Öffentliche Konfigurationsdatei: Adressen und Kennungen bleiben lesbar, Personenbezogenes nicht', () => {
  const { isPublic, shape: sh, responseShape } = scoutRecorder(null, false);
  assert.equal(isPublic('GET', 'https://portal.example/app/assets/config.json', {}), true);
  assert.equal(isPublic('GET', 'https://portal.example/app/assets/config.json', { authorization: 'Bearer …' }), false);
  assert.equal(isPublic('GET', 'https://portal.example/api/settings.json', {}), false);
  assert.equal(isPublic('POST', 'https://portal.example/app/assets/config.json', {}), false);
  const cfg = sh({
    apiUrl: 'https://api.example.at/enVIEW.Portal.Api/',
    keycloakAuthentication: { enabled: true, config: { url: 'https://login.example.at/auth', realm: 'netzportal', clientId: 'Portal.Client' }, bearerPrefix: 'Bearer' },
    support: 'hilfe@example.at',
    welcome: 'Willkommen im Kundenportal, hier finden Sie Ihre Verbrauchsdaten der letzten drei Jahre und noch viel mehr.',
    changePassword: 'https://example.at/passwort',
  }, true);
  assert.equal(cfg.apiUrl, 'https://api.example.at/enVIEW.Portal.Api/');
  assert.deepEqual(cfg.keycloakAuthentication.config, { url: 'https://login.example.at/auth', realm: 'netzportal', clientId: 'Portal.Client' });
  assert.equal(cfg.keycloakAuthentication.bearerPrefix, 'Bearer');
  assert.notEqual(cfg.support, 'hilfe@example.at');
  assert.match(cfg.welcome, /^Aaaaaaaaaa/);
  assert.equal(cfg.changePassword, 'text');
  // ohne „öffentlich“ bleibt alles ersetzt
  assert.doesNotMatch(JSON.stringify(sh({ apiUrl: 'https://api.example.at/x/' })), /example/);
  // Sprachdateien werden nur gezählt
  assert.deepEqual(responseShape('application/json', '{"A":"Hallo"}', true, 'https://portal.example/assets/localization/de-AT.json'), { type: 'application/json', size: 13, sprachdatei: true });
});

test('Mitschreiber: fremde Zähldienste nur mit Namen, Ansichten der Seite, Bericht mit Schnittstellen zuerst', async () => {
  const { w, sent } = fakeWindow();
  const listeners = {};
  w.addEventListener = (n, f) => { listeners[n] = f; };
  w.history = { pushState(_s, _t, u) { w.location.href = new URL(u, w.location.href).href; }, replaceState() {} };
  scoutRecorder(w, true);
  await w.fetch('https://region1.google-analytics.com/g/collect?v=2&cid=123.456&dl=https%3A%2F%2Fportal.example%2F');
  await w.fetch('https://www.googletagmanager.com/gtag/js?id=G-ABC');
  await w.fetch('/assets/config.json');
  await w.fetch('/api/werte?zp=1234567', { headers: { Authorization: 'Bearer x' } });
  await new Promise((r) => setTimeout(r, 20));
  w.history.pushState({}, '', '#/verbrauch/tag?datum=2026-12-01');
  w.history.pushState({}, '', '#/verbrauch/tag?datum=2026-12-02');
  w.history.pushState({}, '', '#/verbrauch/monat');
  const trackers = sent.filter((r) => r.kind === 'tracker');
  assert.deepEqual(trackers.map((r) => r.host), ['region1.google-analytics.com', 'www.googletagmanager.com']);
  assert.doesNotMatch(JSON.stringify(sent), /cid=|123\.456|G-ABC/);
  const navs = sent.filter((r) => r.kind === 'nav').map((r) => r.url);
  assert.deepEqual(navs, ['https://portal.example/app/#/verbrauch/tag?datum=9999-99-99', 'https://portal.example/app/#/verbrauch/monat']);
  const rep = buildScoutReport({ records: sent, operator: 'Test' });
  const r = JSON.parse(rep.text);
  assert.deepEqual(r.fremde_dienste, ['region1.google-analytics.com', 'www.googletagmanager.com']);
  assert.equal(r.ansichten.length, 2);
  assert.match(r.abrufe[0].url, /\/api\/werte/); // Schnittstelle vor der öffentlichen Datei
  assert.match(r.abrufe[1].url, /config\.json/);
  assert.equal(r.abrufe[1].response.oeffentlich, true);
  assert.equal(rep.long, false);
});

test('Langer Bericht: öffentliche Dateien werden gekürzt, Schnittstellen bleiben vollständig', () => {
  const big = {};
  for (let i = 0; i < 400; i++) big[`feld${String.fromCharCode(97 + (i % 26))}${Math.floor(i / 26)}x`] = { a: 'text', b: 'int', c: 'Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' };
  const records = [
    { kind: 'request', method: 'GET', url: 'https://portal.example/assets/theme.json', status: 200, headers: {}, pub: true, response: { type: 'application/json', oeffentlich: true, json: big } },
    { kind: 'request', method: 'GET', url: 'https://portal.example/api/values', status: 200, headers: { authorization: 'Bearer …' }, response: { type: 'application/json', json: { data: { '[]': 96, of: { value: 'float', startTimestamp: '9999-99-99T99:99:99Z' } } } } },
  ];
  const rep = buildScoutReport({ records });
  const r = JSON.parse(rep.text);
  assert.equal(r.abrufe[0].url, 'https://portal.example/api/values');
  assert.deepEqual(r.abrufe[0].response.json.data.of, { value: 'float', startTimestamp: '9999-99-99T99:99:99Z' });
  assert.ok(Array.isArray(r.abrufe[1].response.json.felder));
  assert.ok(rep.text.length < 18000, `noch ${rep.text.length} Zeichen`);
});

test('Zeilen aus gemischten Werten und Auswahlfelder bleiben aussagekräftig (aus dem EDA-Bericht gelernt)', () => {
  const s = shape({ data: [['2026-11-01 00:00:00+01', 12.5, 3], ['2026-11-02 00:00:00+01', 9.25, 3]], meta: { scale_x: 'day' } });
  assert.deepEqual(s.data, { '[]': 2, of: { '[]': 3, stellen: ['9999-99-99 99:99:99+99', 'float', 'int'] } });
  assert.equal(s.meta.scale_x, 'day');
  const b = shape({ groupBy: 'day', energyDirection: 'consumption', name: 'Haus', city: 'Wien', status: 'active', sector: 'Strom 01' });
  assert.deepEqual(b, { groupBy: 'day', energyDirection: 'consumption', name: 'text', city: 'text', status: 'active', sector: 'Aaaaa 99' });
  assert.deepEqual(shape({ ids: ['a', 'b', 'c'] }).ids, { '[]': 3, of: 'a' });
});

test('Name eines Portals für Dateiname und Betreff', () => {
  assert.equal(portalName('https://prod.eda-portal.at/login'), 'prod.eda-portal.at');
  assert.equal(portalName('https://www.Example.at:8443/x'), 'example.at');
  assert.equal(portalName(''), 'portal');
});
