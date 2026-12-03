import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shownOf, grossOf } from '../../src/vat.js';

test('Preise inkl. oder exkl. USt: Anzeige und Speichern (immer brutto)', () => {
  assert.equal(shownOf(18, 'net'), 15);
  assert.equal(shownOf(5.04, 'net'), 4.2);
  assert.equal(shownOf(18, 'gross'), 18);
  assert.equal(grossOf(15, 'net'), 18);
  assert.equal(grossOf(4.2, 'net'), 5.04);
  assert.equal(grossOf(10, 'net'), 12); // Preis im 1. Jahr laut Preisblatt exkl. USt
  assert.equal(grossOf(null, 'net'), null);
  assert.equal(shownOf(null, 'net'), null);
  assert.equal(grossOf(shownOf(14.9, 'net'), 'net'), 14.9);
});
