import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages, contextLines, cleanAnswer } from '../../src/ki-prompt.js';
import { MODEL } from '../../src/ki-modell.js';
import { parse } from '../../src/chat.js';

test('KI: Anfrage enthält Regeln, Daten, Rechnung und kurzen Verlauf', () => {
  const ctx = { today: '3.12.2026', meters: 1, hasPv: false, months: [{ label: 'Nov', kwh: 300 }], baseW: 120, tips: ['Tipp A'] };
  const history = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
  const m = buildMessages({ question: 'Warum so viel?', ctx, calc: 'Im November 300 kWh.', history });
  assert.equal(m[0].role, 'system');
  assert.match(m[0].content, /Erfinde keine Zahlen|erfinde keine Zahlen/);
  assert.match(m[0].content, /Monatsverbrauch in kWh: Nov 300/);
  assert.match(m[0].content, /Grundlast: 120 W/);
  assert.match(m[0].content, /Auswertung der App zur aktuellen Frage: Im November 300 kWh\./);
  assert.equal(m.length, 1 + 4 + 1, 'nur die letzten vier Verlaufsnachrichten');
  assert.deepEqual(m.at(-1), { role: 'user', content: 'Warum so viel?' });
});

test('KI: ohne Daten ein klarer Hinweis, ohne Auswertung kein AUSWERTUNG-Block', () => {
  const m = buildMessages({ question: 'Hallo', ctx: null });
  assert.match(m[0].content, /noch keine Daten geladen/);
  assert.doesNotMatch(m[0].content, /Auswertung der App/);
  assert.deepEqual(contextLines(null), []);
});

test('KI: Antwort wird von Denk- und Steuerresten befreit', () => {
  assert.equal(cleanAnswer('<think>\nhm\n</think>\n\nHallo!<|im_end|>'), 'Hallo!');
  assert.equal(cleanAnswer('Geist: Gern.'), 'Gern.');
  assert.equal(cleanAnswer('<think>noch am Denken'), '');
});

test('KI-Modell: gepinnt, mit Größe und Prüfsumme', () => {
  assert.match(MODEL.url, /^https:\/\/huggingface\.co\/.+\/resolve\/[0-9a-f]{40}\/.+\.gguf$/);
  assert.match(MODEL.sha256, /^[0-9a-f]{64}$/);
  assert.ok(MODEL.size > 1e8);
});

test('Daten-Chat: erkennt, ob eine Frage sicher zu einer Rechnung passt', () => {
  const now = new Date(2026, 11, 3);
  assert.equal(parse('Wie viel habe ich im Oktober verbraucht?', now).matched, true);
  assert.equal(parse('Wann war meine höchste Spitze?', now).matched, true);
  assert.equal(parse('Erzähl mir einen Witz', now).matched, false);
  assert.equal(parse('Lohnt sich ein E-Auto?', now).matched, false);
});
