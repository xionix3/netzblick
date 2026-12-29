import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alleLesen, nochmal } from '../crawl.mjs';

test('Zweiter Versuch am Ende des Laufs: nur nach einer Störung, nicht nach einer Absage', async () => {
  for (const f of ['fetch failed (UND_ERR_CONNECT_TIMEOUT)', 'https://www.tiwag.at/privat/strom/stromprodukte/: 406', 'https://x.at/: 503', 'keine Tarife erkannt']) assert.equal(nochmal(f), true, f);
  for (const f of [null, '', 'https://x.at/: 403', 'https://x.at/: 401', 'https://x.at/preise: robots']) assert.equal(nochmal(f), false, String(f));

  const a = { id: 'a', name: 'A' }, b = { id: 'b', name: 'B' }, c = { id: 'c', name: 'C' };
  const folge = [];
  let runde = 1;
  const lies = async (x) => { folge.push(x.id + runde); return x === b ? 'https://b.at/: 403' : x === c && runde === 1 ? 'fetch failed (UND_ERR_CONNECT_TIMEOUT)' : null; };
  await alleLesen([a, b, c], lies, { pause: 300, sleep: async (s) => { folge.push(`Pause ${s}`); runde = 2; } });
  assert.deepEqual(folge, ['a1', 'b1', 'c1', 'Pause 300', 'c2']);

  // ohne Pause (Reparatur-Lauf) bleibt es bei einem Versuch, ohne Störung ebenso
  for (const [liste, opt] of [[[a, c], { pause: 0 }], [[a, b], { pause: 300 }]]) {
    folge.length = 0; runde = 1;
    await alleLesen(liste, lies, { ...opt, sleep: async () => folge.push('Pause') });
    assert.deepEqual(folge, liste.map((x) => `${x.id}1`));
  }
});
