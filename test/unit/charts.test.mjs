// Beschriftungen in den Diagrammen: am Rand nicht abgeschnitten, die Grenzlinie nicht hinter einer Säule beschriftet
import test from 'node:test';
import assert from 'node:assert/strict';
import { extremeMark, powerOption } from '../../src/charts.js';

const T = { surface: '#fff', ink: '#111', ink2: '#444', muted: '#666', line: '#ddd', axis: '#bbb', s: ['#2a78d6'], font: 'sans-serif' };

test('Marke am Rand: Text steht nach innen, sonst mittig', () => {
  const vals = Array.from({ length: 96 }, () => 10);
  assert.deepEqual(extremeMark('max', vals.with(50, 20)), { type: 'max' });
  assert.equal(extremeMark('max', vals.with(95, 20)).label.align, 'right');
  assert.equal(extremeMark('max', vals.with(0, 20)).label.align, 'left');
  assert.equal(extremeMark('min', vals.with(94, 2), { valueDim: 'y' }).label.align, 'right');
  assert.equal(extremeMark('min', vals.with(94, 2), { valueDim: 'y' }).valueDim, 'y');
  // gleich hohe Werte: die erste Stelle zählt, wie bei ECharts; ohne Werte keine Ausrichtung
  assert.deepEqual(extremeMark('max', vals.with(40, 20).with(95, 20)), { type: 'max' });
  assert.deepEqual(extremeMark('max', [null, null]), { type: 'max' });
});

test('10-kW-Linie: Beschriftung auf der Seite ohne hohe Säule', () => {
  const axis = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1));
  const pos = (kw) => powerOption(T, { bucket: 'month', axis, days: 365, limit: 10, series: [{ name: 'A', color: '#2a78d6', data: kw.map((v) => ({ v })) }] }).series[0].markLine.label.position;
  const flat = Array.from({ length: 12 }, () => 4);
  assert.equal(pos(flat), 'insideEndTop');
  assert.equal(pos(flat.with(11, 15)), 'insideStartTop');
  assert.equal(pos(flat.with(11, 15).with(0, 15)), 'insideEndTop');
});
