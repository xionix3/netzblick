import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSupplier } from '../crawl.mjs';
import { heimTarife, keineVerbindung } from '../lib/heim.mjs';
import { liesAlle } from '../heim.mjs';
import kelag from '../anbieter/kelag.mjs';
import linzag from '../anbieter/linzag.mjs';

// Seiten, wie sie am 28.12.2026 aussahen (nur der Aufbau der Preisangaben)
const KELAG = `Strom
Kelag
Strom Klassik
DER STANDARDTARIF
Grundpauschale
Euro pro Jahr |
54,00 |
64,80 |
Verbrauchspreis
Cent pro kWh |
12,50 |
15,00 |
Gültig ab 1.10.2025 — bis auf Widerruf
`;
const LINZ = `Tarife
Mein Strom Regional
Energie-Grundpreis inkl. USt
56 28
EUR / Jahr
Energie-Arbeitspreis inkl. USt
21 65
ct / kWh
Stromtarife unserer Bestandskundinnen
`;
const seite = (a) => [{ url: a.sources[0], text: a.id === 'kelag' ? KELAG : LINZ }];
const zeit = new Error('fetch failed (UND_ERR_CONNECT_TIMEOUT)');

test('Zu Hause lesen: nur Preise, keine Seiten; ein Ausfall lässt die letzten Preise stehen', async () => {
  const eins = await liesAlle([kelag, linzag, { id: 'x', heim: false }], null, '2026-12-28', async (a) => seite(a));
  assert.deepEqual(Object.keys(eins.suppliers), ['kelag', 'linzag']);
  assert.equal(eins.suppliers.kelag.date, '2026-12-28');
  assert.deepEqual(eins.suppliers.kelag.tariffs.map((t) => [t.name, t.ap, t.gp, t.validFrom]), [['Strom Klassik', 15, 5.4, '2025-10-01']]);
  assert.deepEqual(eins.suppliers.linzag.tariffs.map((t) => [t.name, t.ap, t.gp]), [['Mein Strom Regional', 21.65, 4.69]]);
  assert.ok(!JSON.stringify(eins).includes('STANDARDTARIF'));
  const zwei = await liesAlle([kelag, linzag], eins, '2026-12-29', async (a) => { if (a.id === 'kelag') throw new Error('https://www.kelag.at: 403'); return seite(a); });
  assert.equal(zwei.suppliers.kelag.date, '2026-12-28');
  assert.equal(zwei.suppliers.kelag.failed, '2026-12-29');
  assert.match(zwei.suppliers.kelag.error, /403/);
  assert.equal(zwei.suppliers.linzag.date, '2026-12-29');
});

test('Täglicher Lauf: nur ohne Verbindung die Preise von netzblick.at, mit deren Datum', async () => {
  const daten = await liesAlle([kelag, linzag], null, '2026-12-27', async (a) => seite(a));
  const heim = async () => daten;
  const r = await readSupplier(kelag, '2026-12-28', { load: async () => { throw zeit; }, heim });
  assert.equal(r.via, 'heim');
  assert.equal(r.date, '2026-12-27');
  assert.equal(r.raw[0].ap, 15);
  assert.equal(r.raw[0].src, 'https://www.kelag.at/privatkunden/strom.htm');
  // selbst gelesen geht vor
  const s = await readSupplier(kelag, '2026-12-28', { load: async (a) => seite(a), heim });
  assert.deepEqual([s.via, s.date], [undefined, '2026-12-28']);
  // eine Absage bleibt eine Absage, ebenso ein Lieferant ohne „heim“
  await assert.rejects(readSupplier(kelag, '2026-12-28', { load: async () => { throw new Error('https://www.kelag.at: 403'); }, heim }), /403/);
  await assert.rejects(readSupplier({ ...kelag, heim: false }, '2026-12-28', { load: async () => { throw zeit; }, heim }), /CONNECT_TIMEOUT/);
  // zu alt oder nicht da
  await assert.rejects(readSupplier(kelag, '2026-12-30', { load: async () => { throw zeit; }, heim }), /keine Preise der letzten zwei Tage/);
  await assert.rejects(readSupplier(kelag, '2026-12-28', { load: async () => { throw zeit; }, heim: async () => null }), /CONNECT_TIMEOUT/);
});

test('Datei von netzblick.at: nur bekannte Felder mit der richtigen Art', () => {
  const data = { suppliers: { kelag: { date: '2026-12-28', tariffs: [{ id: 'a', name: 'A', kind: 'fixed', ap: 12, gp: '5', src: 'https://boese.example', areas: ['x'], validFrom: 'morgen', note: 'n'.repeat(500), eco: 'ja' }, null] } } };
  const [a, leer] = heimTarife(data, kelag, '2026-12-28').tariffs;
  assert.deepEqual(Object.keys(a).sort(), ['ap', 'id', 'kind', 'name', 'note', 'src']);
  assert.equal(a.src, 'https://www.kelag.at/privatkunden/strom.htm');
  assert.equal(a.note.length, 160);
  assert.deepEqual(Object.keys(leer), ['src']);
  assert.equal(heimTarife(data, linzag, '2026-12-28'), null);
  assert.equal(heimTarife({ suppliers: { kelag: { date: 'gestern', tariffs: [] } } }, kelag, '2026-12-28'), null);
  assert.equal(heimTarife(data, kelag, '2026-12-27'), null);
  assert.equal(heimTarife(null, kelag, '2026-12-28'), null);
});

test('Keine Verbindung: Zeitüberschreitung beim Aufbau ja, Antworten und Leseabbrüche nein', () => {
  for (const s of ['fetch failed (UND_ERR_CONNECT_TIMEOUT)', 'fetch failed (EHOSTUNREACH)']) assert.ok(keineVerbindung(new Error(s)), s);
  for (const s of ['https://a.at: 403', 'https://a.at: robots', 'fetch failed (keine Antwort nach 30 s)', 'fetch failed (ECONNREFUSED)', 'keine Tarife erkannt']) assert.ok(!keineVerbindung(new Error(s)), s);
});
