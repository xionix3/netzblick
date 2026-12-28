import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, parsePeriod, reply } from '../../src/chat.js';

const now = new Date(2026, 11, 3, 10);

test('Chat: Zeiträume und Absichten', () => {
  assert.equal(parse('Wie viel habe ich letzten Monat verbraucht?', now).period.label, 'im November');
  assert.equal(parse('Was hat der Strom im Oktober gekostet?', now).intent, 'kosten');
  assert.equal(parsePeriod('im märz', now).from.getFullYear(), 2026);
  assert.equal(parsePeriod('im dezember 2025', now).from.getFullYear(), 2025);
  assert.equal(parse('wann war meine höchste spitze letzte woche', now).intent, 'spitze');
  assert.equal(parse('wann brauche ich am meisten strom', now).intent, 'profil');
  assert.equal(parse('lohnt sich eine pv anlage', now).intent, 'pv');
  assert.equal(parse('letzte 7 tage', now).period.label, 'in den letzten 7 Tagen');
  assert.equal(parse('Verbrauch gestern im Vergleich zum Vorjahr', now).compare, true);
});

test('Chat: Antwort mit Zahlen und Vergleich', async () => {
  const api = { hasTariff: true, sumKwh: async (from) => (from.getMonth() === 10 ? 300 : 250), cost: async () => ({ total: 90, withSupplier: true }), peak: async () => null, profile: async () => null, feedin: async () => null, facts: async () => null, tips: async () => [] };
  const r = await reply('Wie viel habe ich letzten Monat verbraucht?', api, now);
  assert.match(r.text, /^Im November hast du 300,0 kWh verbraucht, im Schnitt 10,0 kWh pro Tag\. Im Zeitraum davor waren es 250,0 kWh \(\+20 %\)\.$/);
  // der Zähler ist jünger: Schnitt nur über die Tage mit Werten, kein schiefer Vergleich
  const young = { ...api, days: async (from) => (from.getMonth() === 10 ? 12 : 31) };
  const y = await reply('Wie viel habe ich letzten Monat verbraucht?', young, now);
  assert.match(y.text, /^Im November hast du 300,0 kWh verbraucht, im Schnitt 25,0 kWh pro Tag\. Werte gibt es nur für 12 von 30 Tagen\. Im Zeitraum davor gibt es an 31 Tagen Werte, im Schnitt 8,1 kWh pro Tag\.$/);
  const c = await reply('Was hat der Strom letzten Monat gekostet?', api, now);
  assert.match(c.text, /90,00 €/);
  assert.match((await reply('Hallo', api, now)).text, /Geist/);
});
