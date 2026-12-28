import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTips, importTip, visibleTips, notifyPick, prefsOf } from '../../src/ratgeber.js';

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

test('Ratgeber: aus wenigen Tagen wird nichts auf ein Jahr hochgerechnet', () => {
  const ids = (more) => buildTips({ ...facts, ...more }, now).map((t) => t.id);
  assert.deepEqual(ids({ days: 3, baseDays: 3 }), ['rabatt', 'spitzen', 'pv']);
  assert.deepEqual(ids({ days: 20, baseDays: 20 }), ['rabatt', 'grundlast', 'spitzen', 'pv']);
  assert.deepEqual(ids({ days: 28, baseDays: 28 }), ['rabatt', 'tarif', 'dynamisch', 'grundlast', 'spitzen', 'pv']);
});

test('Ratgeber: Hinweis auf alte Werte bei importierten Dateien', () => {
  const tip = (last, inside = true) => importTip({ last, operator: 'Wiener Netze', inside }, now);
  assert.equal(tip(new Date(2026, 10, 25, 23, 45)), null); // eine gute Woche ist nicht alt
  assert.equal(tip(null), null);
  const old = tip(new Date(2026, 9, 31, 23, 45));
  assert.equal(old.title, 'Deine neuesten Werte sind vom 31.10.2026');
  assert.match(old.text, /im Portal von Wiener Netze an.*Netzblick übernimmt sie/);
  assert.match(tip(new Date(2026, 9, 31), false).text, /mit einer neuen Datei aus dem Portal von Wiener Netze/);
  // ausgeblendet bleibt er, bis nach einem weiteren Import auch diese Werte alt sind
  const hidden = prefsOf({ ratgeber: { dismissed: { werte: old.key } } });
  assert.equal(visibleTips([old], hidden).length, 0);
  assert.equal(visibleTips([tip(new Date(2026, 10, 10))], hidden).length, 1);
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
