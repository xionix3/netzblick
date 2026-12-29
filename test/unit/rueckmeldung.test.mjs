import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAsk, pendingAsk, closeAsk, answerText, fileKind, portalHost, WRONG_VALUES, NOTHING_CAME_WHY, NO_WINDOW } from '../../src/rueckmeldung.js';
import { operatorById } from '../../src/netzbetreiber.js';

const wien = operatorById('wien'), burgenland = operatorById('burgenland'), salzburg = operatorById('salzburg');
const T = Date.parse('2026-12-29T10:00:00Z');

test('Rückfrage: einmal je Netzbetreiber, nach „Nein“ mit neuerer Version noch einmal', () => {
  const s = {};
  assert.equal(planAsk(s, { operator: wien, way: 'portal', file: 'CSV, Viertelstundenwerte', portal: 'smartmeter-web.wienernetze.at', version: '1.22.1', now: T }), true);
  assert.deepEqual(s.ask, { id: 'wien', way: 'portal', file: 'CSV, Viertelstundenwerte', portal: 'smartmeter-web.wienernetze.at', at: T });
  assert.equal(pendingAsk(s, wien, T + 1000).way, 'portal');
  assert.equal(pendingAsk(s, salzburg, T), null); // inzwischen ein anderes Netz gewählt
  closeAsk(s, 'ja', '1.22.1');
  assert.equal(s.ask, undefined);
  assert.equal(pendingAsk(s, wien, T), null);
  assert.equal(planAsk(s, { operator: wien, way: 'datei', version: '1.30.0', now: T }), false);
  // jeder Netzbetreiber für sich
  assert.equal(planAsk(s, { operator: salzburg, way: 'api', version: '1.22.1', now: T }), true);
  closeAsk(s, 'nein', '1.22.1');
  assert.equal(planAsk(s, { operator: salzburg, way: 'api', version: '1.22.1', now: T }), false);
  assert.equal(planAsk(s, { operator: salzburg, way: 'api', version: '1.22.2', now: T }), true);
  closeAsk(s, 'zu', '1.22.2');
  assert.equal(planAsk(s, { operator: salzburg, way: 'api', version: '1.23.0', now: T }), false);
  assert.deepEqual(s.asked, { wien: { answer: 'ja', version: '1.22.1' }, salzburg: { answer: 'zu', version: '1.22.2' } });
});

test('Rückfrage: nicht bei Netz Burgenland, und nach drei Wochen ohne Antwort ist Schluss', () => {
  const s = {};
  assert.equal(planAsk(s, { operator: burgenland, way: 'datei', version: '1.22.1', now: T }), false);
  assert.deepEqual(s, {});
  planAsk(s, { operator: wien, way: 'datei', version: '1.22.1', now: T });
  assert.ok(pendingAsk(s, wien, T + 20 * 864e5));
  assert.equal(pendingAsk(s, wien, T + 22 * 864e5), null);
  assert.equal(pendingAsk({ ask: { id: 'wien', way: 'quatsch', at: T } }, wien, T), null);
  assert.equal(pendingAsk({ ask: { id: 'wien', way: 'datei' } }, wien, T), null);
  assert.equal(pendingAsk({}, wien, T), null);
  const leer = {};
  closeAsk(leer, 'ja', '1'); // ohne offene Frage passiert nichts
  assert.deepEqual(leer, {});
});

test('Antwort: feste Angaben, von der Gegenstelle erkannt, ohne Dateiname und Pfad', () => {
  const about = { operator: wien, way: 'portal', portal: portalHost('https://user:geheim@smartmeter-web.wienernetze.at/konto/AT0010000000000000001000000000001?zp=1#x'), file: fileKind('AT0010000000000000001000000000001 Mustermann.csv', 'Viertelstundenwerte'), version: '1.22.1', device: 'Android, Android 16, Chrome 142' };
  assert.equal(answerText(about), `Rückmeldung: Die Werte stimmen
Netzbetreiber: Wiener Netze
Weg: Im Portal geholt (smartmeter-web.wienernetze.at)
Netzblick: Aufbau der Datei: CSV, Viertelstundenwerte
Version: 1.22.1, Android, Android 16, Chrome 142`);
  const all = [...WRONG_VALUES, ...NOTHING_CAME_WHY, NO_WINDOW].map((reason) => answerText({ ...about, reason }))
    .concat(answerText({ operator: salzburg, way: 'api', version: '1.22.1', device: 'Desktop' }), answerText({ operator: wien, way: 'portal', reason: NOTHING_CAME_WHY[0], version: '1.22.1', device: 'Desktop' }));
  for (const t of all) {
    assert.ok(t.length >= 40 && t.includes('Netzblick: Aufbau'), t); // so prüft es berichte-worker/worker.js
    assert.ok(!/AT00100|Mustermann|geheim|zp=|konto/.test(t), t);
    assert.equal(t.split('\n').length, 5);
  }
  assert.match(all.at(-2), /Weg: Schnittstelle\nNetzblick: Aufbau der Datei: keine, Schnittstelle/);
  assert.match(all.at(-1), /Aufbau der Datei: keine angekommen/);
});

test('Art der Datei und Adresse des Portals', () => {
  assert.equal(fileKind('Werte.XLSX', 'Tageswerte'), 'XLSX, Tageswerte');
  assert.equal(fileKind('Export.zip: Lastprofil.csv', 'Viertelstundenwerte'), 'CSV, Viertelstundenwerte');
  assert.equal(fileKind('Mein Verbrauch', ''), 'andere Endung');
  assert.equal(fileKind(undefined, undefined), 'andere Endung');
  assert.equal(portalHost('https://portal.beispiel.at:8443/login?x=1'), 'portal.beispiel.at');
  assert.equal(portalHost('kein Portal'), '');
  assert.equal(portalHost(null), '');
});
