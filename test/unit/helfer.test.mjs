import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, sparcheckSteps, PAGE_HELP } from '../../src/helfer.js';
import { buildTips } from '../../src/ratgeber.js';

const f = { yearCost: 1200, best: { id: 'a/b', name: 'VERBUND Strom', total: 1000, later: 1150 }, bestDynamic: { id: 'c/d', name: 'aWATTar', total: 1250 }, isDynamic: false,
  baseW: 220, priceCt: 30, peak: { maxKw: 12.5, over: 4, limitKw: 10, powerSince: new Date(2028, 0, 1) }, hasPv: false };

test('Helfer: Antworten aus den Fakten', () => {
  assert.match(answer('tarif', f).text, /^Ja: VERBUND Strom .* rund 200,00 €/);
  assert.match(answer('tarif', f, [], { hasTariff: false }).text, /Trag deinen Tarif ein/);
  assert.match(answer('dynamisch', f).text, /^Eher nicht/);
  assert.match(answer('grundlast', f).text, /220 W/);
  assert.equal(answer('pv', f).page, 'pv');
  assert.match(answer('sparen', null).text, /Viertelstundenwerte/);
});

test('Helfer: wenige Tage werden nicht hochgerechnet', () => {
  const few = { ...f, days: 3, baseDays: 1 };
  assert.match(answer('tarif', few).text, /^Ich kenne erst 3 Tage von dir/);
  assert.match(answer('dynamisch', few).text, /Ab etwa vier Wochen/);
  assert.match(answer('grundlast', few).text, /^Ich kenne erst einen Tag von dir/);
  assert.match(answer('leistung', few).text, /12,5 kW/); // eine Spitze ist auch nach einem Tag eine
  assert.match(answer('tarif', { ...f, days: 60 }).text, /^Ja: /);
});

test('Helfer: Sparcheck mit sieben Schritten, am Ende die Vorschläge', () => {
  const steps = sparcheckSteps(f, buildTips(f, new Date(2026, 11, 3)));
  assert.equal(steps.length, 7);
  assert.equal(steps[6].title, 'Deine Vorschläge');
  assert.match(steps[6].text, /^1\. /);
  assert.ok(Object.keys(PAGE_HELP).includes('savings'));
});
