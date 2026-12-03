import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOespi, parseRmw, parseOemag, calcPrice, crawlFeedin, feedinPublic, OFFERS, SEED } from '../einspeisung.mjs';

// Ausschnitte aus den echten Quellen (Stand Dezember 2026)
const OESPI = `Strompreisindizes - Monatswerte
ÖSPI (Indizes 2.0) - ab Jänner 2020
Werte in EUR/MWh
2026-Dez 258,43 246,57 290,41 220,71
2026-Nov 228,98 218,54 258,82 196,86
2026-Okt 191,08 183,92 211,32 168,88 174,31 165,57 198,66 147,08 119,74 118,02 124,54 114,40
2026-Apr 91,09 95,29 79,63 104,36 73,21 78,82 57,49 90,67 96,39 95,33 99,36 93,09
2025-Sep 87,54 86,63 90,03 84,66`;

test('ÖSPI: Monat Base und Quartal Peak aus dem Monatswerte-PDF', () => {
  const r = parseOespi(OESPI);
  assert.equal(r.oespi['2026-12'], 246.57);
  assert.equal(r.oespi['2026-11'], 218.54);
  assert.equal(r.oespi['2025-09'], 86.63); // Beispiel im Preisblatt von Wien Energie
  assert.equal(r.oespiQPeak['2026-Q4'], 198.66);
  assert.equal(r.oespiQPeak['2026-Q2'], 57.49); // laut Preisblatt LINZ AG
});

test('Referenzmarktwert und OeMAG-Marktpreis aus dem Seitentext', () => {
  const ec = 'Dementsprechend lag der aktuelle Referenzmarktwert im Oktober 2026 :\n für Wasserkraftanlagen bei 22,78 Cent/kWh\n für Windkraftanlagen bei 22,06 Cent/kWh\n für Photovoltaikanlagen bei 17,71 Cent/kWh';
  assert.deepEqual(parseRmw(ec), { '2026-10': 17.71 });
  const oe = 'Der Marktpreis für November 2026 für Photovoltaik und andere Energieträger\n(außer Windkraft) beträgt 14,874 ct/kWh .\nDer Marktpreis für November 2026 für Windkraft beträgt 14,828 ct/kWh .';
  assert.deepEqual(parseOemag(oe), { '2026-11': 14.874 });
});

test('Formeln ergeben die veröffentlichten Preise', () => {
  const calc = (id) => OFFERS.find((o) => o.id === id).calc;
  const r = (x) => Math.round(x * 10000) / 10000;
  assert.equal(r(calcPrice(calc('wienenergie/sonnenstrom-monatsfloater'), 218.54)), 13.1124); // Preisblatt November 2026
  assert.equal(r(calcPrice(calc('burgenlandenergie/set1-2-0'), 246.57)), 6.1643); // Seite: 6,16 Cent im Dezember 2026
  assert.equal(r(calcPrice(calc('energieag/team-sonne-float'), 10.53)), 9.03); // September 2026
  assert.equal(r(calcPrice(calc('energieag/team-sonne-float'), 1.2)), 0); // nie unter 0
  assert.equal(r(calcPrice(calc('energieag/team-sonne-loyal-float'), 1.7)), 2); // mindestens 2 Cent
  assert.equal(r(calcPrice(calc('energiesteiermark/sonnenstrom-flex'), 10.53)), 8.9505); // 8,95 laut Vergleich
  assert.equal(r(calcPrice(calc('energiesteiermark/sonnenstrom-flex'), 5)), 3.6); // mindestens 1,4 Cent Abzug
  assert.equal(r(calcPrice(calc('vkw/pv-einspeisetarif-flex'), 17.71)), 17.11); // vkw Oktober 2026
  assert.equal(r(calcPrice(calc('awattar/sunny-spot'), 5)), 4.05); // Beispiel im Tarifblatt
  assert.equal(r(calcPrice(calc('awattar/sunny-spot'), -5)), -5.95);
  // weitere Abnehmer, nachgerechnet mit den Werten im Vergleich (Referenzmarktwert 08/2026 9,42, 09/2026 10,53)
  assert.equal(r(calcPrice(calc('web/floater-m'), 10.53)), 6.318);
  assert.equal(r(calcPrice(calc('efriends/der-bessere-tarif'), 10.53)), 9.28);
  assert.equal(r(calcPrice(calc('efriends/der-bessere-tarif'), 13.95)), 10); // höchstens 10 Cent
  assert.equal(r(calcPrice(calc('hofer/gruenstrom-sonne'), 9.42)), 7.92);
  assert.equal(r(calcPrice(calc('burgenlandenergie/set1-2-0-gewerbe'), 183.92)), 3.6784); // 3,68 im Oktober 2026
  assert.equal(r(calcPrice(calc('evn/sonnenstrom-monat-mega'), 183.92)), 9.196); // 9,20 im Oktober 2026
});

test('Lauf: Startwerte, gelesene Werte, Prüfung gegen die Formel', async () => {
  const pages = {
    'https://www.oem-ag.at/marktpreis': 'Der Marktpreis für Dezember 2026 für Photovoltaik und andere Energieträger beträgt 15,000 ct/kWh .',
    'https://www.e-control.at/referenzmarktwert': 'Referenzmarktwert im November 2026 : für Photovoltaikanlagen bei 12,34 Cent/kWh',
    oespi: OESPI,
    'https://dokumente.wienenergie.at/link/sonnenstrom-monatsfloater/': 'Informations- und Preisblatt für November 2026 Lieferpreis in ct/kWh* 13,1124',
    'https://www.burgenlandenergie.at/de/service/sonnen-einspeisetarif/': 'Abnahmepreis für Dezember 2026: 7,00 Cent/kWh', // falsch: Formel ergibt 6,16
  };
  const loadPages = async (a) => a.sources.filter((s) => typeof s === 'string' || !s.optional).map((s) => {
    const url = typeof s === 'string' ? s : s.url;
    const text = /energyagency/.test(url) ? pages.oespi : /awattar.*4216cee4/.test(url) ? 'Einspeisevergütung 23,781 Cent/kWh 23,781 Cent/kWh\n12/2026' : pages[url];
    if (text == null) throw new Error(`${url}: 404`);
    return { url, text };
  });
  const store = {};
  const status = await crawlFeedin(store, '2026-12-03', loadPages);
  assert.equal(status.indices.oemag.ok, true);
  assert.equal(store.feedin.indices.oemag.values['2026-12'], 15);
  assert.equal(store.feedin.indices.oemag.values['2026-01'], SEED.oemag['2026-01']);
  assert.equal(store.feedin.indices.rmw.values['2026-11'], 12.34);
  assert.equal(status.offers['wienenergie/sonnenstrom-monatsfloater'].ok, true);
  assert.equal(status.offers['burgenlandenergie/set1-2-0'].ok, false);
  assert.match(status.offers['burgenlandenergie/set1-2-0'].error, /laut Formel/);
  const pub = feedinPublic(store.feedin);
  const sunny = pub.offers.find((o) => o.id === 'awattar/sunny');
  assert.equal(sunny.published['2026-12'], 23.781);
  assert.equal(pub.indices.oespi.values['2026-12'], 246.57);
  assert.equal(pub.indices.oemag.name, 'OeMAG-Marktpreis');
});
