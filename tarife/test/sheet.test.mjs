import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pricePair, energyPrice, basePrice, validFrom, parseDate, splitBy } from '../lib/sheet.mjs';

test('Preisblatt: netto/brutto-Paare', () => {
  const t = 'Energiepreis* exkl. 20 % USt. inkl. 20 % USt.\nGrundpreis 0,00 0,00 Euro/Monat\nVerbrauchspreis HT 12,63 15,16 6.00 – 22.00 Uhr · Cent/kWh';
  assert.equal(energyPrice(t), 15.16);
  assert.equal(basePrice(t), 0);
  const u = 'Preisübersicht Energiepreis exkl. 20 % USt. Verbrauchspreis in ct/kWh Grundpreis in Euro/Monat Energiepreis inkl. 20 % USt. 12,0937 0,0000 14,5124 0,0000';
  // Spalten untereinander: Paar ist (12,0937 ; 14,5124) nicht benachbart → kein Paar, lieber nichts als falsch
  assert.equal(pricePair(u, /verbrauchspreis/i), null);
  const w = 'Grundpreis 72,1991 EUR/Jahr brutto 60,1659 EUR/Jahr netto';
  assert.equal(pricePair(w, /grundpreis/i), null); // brutto zuerst: kein 1,2-Paar in dieser Reihenfolge
  const y = 'Grundpauschale 30,00 36,00 Euro pro Jahr\nArbeitspreis 0,1500 0,1800 EUR/kWh';
  assert.equal(basePrice(y), 3);
  assert.equal(energyPrice(y), 18);
});

test('Gültigkeit', () => {
  assert.equal(validFrom('Informations- und Preisblatt Privatstrom · Gültig ab 1. April 2026'), '2026-04-01');
  assert.equal(validFrom('Gültig für Kunden mit Vertragsabschluss im Juli 2026'), '2026-07-01');
  assert.equal(validFrom('gültig für Verträge mit Vertragsbeginn im November 2026'), '2026-11-01');
  assert.equal(validFrom('Preise gültig ab 01.10.2025'), '2025-10-01');
  assert.equal(parseDate('Jänner 2027'), '2027-01-01');
  assert.equal(validFrom('kein Datum'), null);
});

test('Blatt in Tarife teilen', () => {
  const parts = splitBy('Intro\nOptima Plus\n1 2\nOptima Komfort\n3 4', /^(Optima [A-Za-z]+)$/m);
  assert.deepEqual(parts.map((p) => p.name), ['Optima Plus', 'Optima Komfort']);
});
