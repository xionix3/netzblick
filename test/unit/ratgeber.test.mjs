import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTips, visibleTips, notifyPick, prefsOf } from '../../src/ratgeber.js';

const now = new Date(2026, 11, 3);
const facts = {
  yearCost: 1200, best: { id: 'verbund/x', name: 'VERBUND Strom', total: 1000, later: 1150 },
  bestDynamic: { id: 'awattar/hourly', name: 'aWATTar', total: 1050 }, isDynamic: false,
  firstYearEnd: new Date(2026, 11, 30), firstYearAp: 12, regularAp: 18,
  baseW: 320, priceCt: 30, peak: { maxKw: 14.2, over: 12, limitKw: 10, powerSince: new Date(2028, 0, 1) }, hasPv: false,
};

test('Ratgeber: Hinweise aus den Fakten', () => {
  const ids = buildTips(facts, now).map((t) => `${t.id}:${t.prio}`);
  assert.deepEqual(ids, ['rabatt:3', 'tarif:3', 'dynamisch:2', 'grundlast:2', 'spitzen:2', 'pv:1']);
});

test('Ratgeber: Stufen und Ausblenden', () => {
  const tips = buildTips(facts, now);
  assert.deepEqual(visibleTips(tips, prefsOf({ ratgeber: { level: 'wichtig' } })).map((t) => t.id), ['tarif', 'rabatt']);
  assert.equal(visibleTips(tips, prefsOf({ ratgeber: { level: 'alles' } })).length, 6);
  assert.equal(visibleTips(tips, prefsOf({ ratgeber: { level: 'aus' } })).length, 0);
  const p = prefsOf({ ratgeber: { level: 'normal', dismissed: { tarif: tips.find((t) => t.id === 'tarif').key } } });
  assert.ok(!visibleTips(tips, p).some((t) => t.id === 'tarif'));
});

test('Ratgeber: Benachrichtigung mit Mindestabstand und nur einmal je Inhalt', () => {
  const tips = buildTips(facts, now);
  const p = prefsOf({ ratgeber: { level: 'normal' } });
  assert.equal(notifyPick(tips, p, now.getTime()).id, 'tarif');
  assert.equal(notifyPick(tips, { ...p, lastNotify: now.getTime() - 2 * 864e5 }, now.getTime()), null);
  const done = { ...p, notified: { tarif: tips[1].key, rabatt: tips[0].key } };
  assert.equal(notifyPick(tips, done, now.getTime()).id, 'grundlast');
  assert.equal(notifyPick(tips, { ...p, notify: false }, now.getTime()), null);
});
