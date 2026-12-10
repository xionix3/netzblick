// Leser gegen kurze, nachgebaute Textstücke (Aufbau wie auf den Seiten und Preisblättern, Zahlen erfunden).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numberAfter, columnPairs, energyPrice, validFrom } from '../lib/sheet.mjs';
import kelag from '../anbieter/kelag.mjs';
import evn from '../anbieter/evn.mjs';
import gutmann from '../anbieter/gutmann.mjs';
import hofer from '../anbieter/hofer.mjs';
import naturkraft, { parseSheet } from '../anbieter/naturkraft.mjs';
import voltino from '../anbieter/voltino.mjs';
import wienenergie from '../anbieter/wienenergie.mjs';
import gogreen from '../anbieter/gogreenenergy.mjs';
import m4energy from '../anbieter/m4energy.mjs';
import kitz from '../anbieter/stw-kitzbuehel.mjs';
import feldkirch from '../anbieter/stw-feldkirch.mjs';

test('Hilfen: Zahl nach Beschriftung, Spaltenblatt, NT nur als Wort, zweistellige Jahre', () => {
  assert.equal(numberAfter('Grundpreis\n86,4000\nEUR/Jahr', /Grundpreis/), 86.4);
  assert.equal(numberAfter('gültig 2026\nGrundpreis 2026 12,50', /Grundpreis/), 12.5);
  assert.deepEqual(columnPairs('Euro netto Euro brutto Cent netto Cent brutto\n30,00 36,00 10,0000 12,0000'), { gpYear: 36, ap: 12 });
  assert.equal(energyPrice('Arbeitspreis Cent/kWh 10,0000 12,0000\nGrundpreis Euro/Monat 1,00 1,20'), 12);
  assert.equal(energyPrice('Arbeitspreis NT Cent/kWh 5,00 6,00'), null);
  assert.equal(validFrom('Gültig ab 1.7.26 — bis auf Widerruf'), '2026-07-01');
  assert.equal(validFrom('Gültig österreichweit ab 02.12.2026 für Privatkunden'), '2026-12-02');
});

test('Kelag: Tarifkarten, Börsentarif, Zusatztarife weggelassen', () => {
  const text = '\nKelag\nStrom Klassik\nGrundpauschale\nEuro pro Jahr |\n50,00 |\n60,00 |\nVerbrauchspreis\nCent pro kWh |\n10,00 |\n12,00 |\nGültig ab 1.10.2025 — bis auf Widerruf\n'
    + '\nKELAG\nSTROM PRO\nGrundpauschale\nEuro pro Jahr |\n50,00 |\n60,00 |\nVerbrauchspreis\nCent pro kWh |\nEPEX SPOT AT |\nAbwicklungsgebühr\nCent pro kWh |\n1,50 |\n1,80 |\n'
    + '\nKelag\nStrom Nacht\nVerbrauchspreis\nCent pro kWh |\n8,00 |\n9,60 |\n';
  const r = kelag.parse([{ url: 'u', text }]);
  assert.deepEqual(r.map((t) => [t.name, t.kind, t.ap ?? t.ct, t.gp]), [['Strom Klassik', 'fixed', 12, 5], ['Strom Pro', 'dynamic', 1.8, 5]]);
});

test('EVN: Bruttopreise der Seite, Börsentarif aus dem Preisblatt (netto → brutto)', () => {
  const page = (k, body) => ({ url: `https://www.evn.at/home/strom/${k}`, text: `\n${body}\nPreise inkl. 20% USt.` });
  const r = evn.parse([
    page('optimagarantstrom', 'Verbrauchspreis\n20,0000\nct/kWh\nGrundpreis\n60,0000\nEUR/Jahr'),
    page('optima-voll-aktiv-strom', 'Verbrauchspreis (heute)\n10,0 – 30,0\nct/kWh\nGrundpreis\n90,0000\nEUR/Jahr'),
    { url: 'https://www.evn.at/api/v1/tariff-products/pricesheet?productId=X', pdf: true, text: '+ prozentueller Aufschlag iHv 7 % : + prozentueller Aufschlag iHv 7 % :\nVerbrauchspreis* in ct/kWh + absoluter Aufschlag + absoluter Aufschlag\n1,5000 ct/kWh 1,5000 ct/kWh\n+ 20 % USt' },
  ]);
  assert.deepEqual(r.map((t) => [t.id, t.ap ?? t.ct, t.pct ?? null, t.gp]), [['optima-garant', 20, null, 5], ['optima-voll-aktiv', 1.8, 7, 7.5]]);
});

test('Gutmann: Ost/West-Blatt auch mit „20% USt.“ und Link statt Dateiname', () => {
  const text = 'Gültig ab 06.10.2026.\nTARIF Ökostrom WEST\nNetto (exkl. 20% USt.) 10,00 Cent\nBrutto (inkl. 20% USt.) 12,00 Cent\nJährliche Grundgebühr Brutto 48,00 Euro';
  const [t] = gutmann.parse([{ url: 'http://wechseln.gutmann.cc/downloads/preisblatt-oekostrom-west', label: 'Preisblatt Ökostrom West', pdf: true, text }]);
  assert.equal(t.id, 'oekostrom-west');
  assert.equal(t.ap, 12);
  assert.equal(t.gp, 4);
  assert.ok(t.areas.includes('tirol') && !t.areas.includes('burgenland'));
});

test('HOFER: neuestes Blatt je Tarif, Nettopreise → brutto', () => {
  const fix = { url: 'https://x/preisinformation-fix2612.pdf', pdf: true, text: 'Preise gültig ab 01.12.2026\n18,1667 Cent/kWh netto\n4,1250 €/Monat netto' };
  const older = { url: 'https://x/preisinformation-fix2611.pdf', pdf: true, text: '17,0000 Cent/kWh netto\n4,1250 €/Monat netto' };
  const spot = { url: 'https://x/preisinformation-spot3.pdf', pdf: true, text: 'Viertelstündlicher Spot Preis* + 1,5833 Cent/kWh netto\n4,1250 €/Monat netto' };
  const r = hofer.parse([fix, older, spot]);
  assert.deepEqual(r.map((t) => [t.id, t.ap ?? t.ct, t.gp]), [['fix', 21.8, 4.95], ['spot', 1.9, 4.95]]);
});

test('Naturkraft: Preisblatt mit Version im Namen → Kennung ohne Version', () => {
  const t = parseSheet('Informations- und Preisblatt\nÖkoStrom Garant 8.0\nGültig österreichweit ab 02.12.2026 für Privat\nexkl. 20 % USt. 50,00 10,000\ninkl. 20 % USt. 60,00 12,000', 'u');
  assert.equal(t.id, 'ÖkoStrom Garant');
  assert.equal(t.ap, 12);
  assert.equal(t.gp, 5);
  assert.equal(t.validFrom, '2026-12-02');
  assert.equal(naturkraft.ignoreRobots, true);
});

test('VOLTINO: Produktblatt, Bestandskundentarif markiert', () => {
  const sheet = (name, url) => ({ url, pdf: true, text: `Produkt: ${name} & ${name} Wärme\nArbeitspreis 10,00 Cent/kWh 12,00 Cent/kWh\n4,00 €/Monat 4,80 €/Monat\nGrundpreis` });
  const r = voltino.parse([sheet('VOLTINO Fix 26/02', 'https://v/Preisblatt_VOLTINO_Fix_26_02.pdf'), sheet('VOLTINO Flexi 26', 'https://v/VOLTINO_Flexi_26_4.Quartal.pdf')]);
  assert.deepEqual(r.map((t) => [t.name, t.kind, t.ap, t.gp, t.newCustomers ?? true]), [['VOLTINO Fix 26/02', 'fixed', 12, 4.8, true], ['VOLTINO Flexi 26', 'variable', 12, 4.8, false]]);
});

test('Wien Energie: Preis ohne Bindung, Gebiet aus dem Blatt-Link', () => {
  const text = 'Strom OPTIMA Entspannt plus\nreduzierter Verbrauchspreis\n1 1x pro Jahr 1\n72,0000 EUR/Jahr brutto 10,0000 Cent/kWh brutto\nOption “Keine Vertragsbindung“\nGrundpreis Verbrauchspreis\n1 1\n72,0000 EUR/Jahr brutto 1x pro Jahr 12,0000 Cent/kWh brutto';
  const [noe] = wienenergie.parse([{ url: 'https://dokumente.wienenergie.at/link/soptb_0002-noe/', pdf: true, text }]);
  const [w] = wienenergie.parse([{ url: 'https://dokumente.wienenergie.at/link/soptb_0002-w/', pdf: true, text }]);
  assert.equal(noe.ap, 12);
  assert.equal(noe.gp, 6);
  assert.deepEqual(noe.areas, ['land:noe', 'land:burgenland', 'noe', 'burgenland']);
  assert.deepEqual(w.areas, ['land:wien', 'wien']);
  assert.match(noe.note, /Bindung 10,0000 ct/);
});

test('go green: vier Spalten, Grundpauschale ohne Online-Bonus, Datum aus dem Dateinamen', () => {
  const text = 'strom strom plus strom future strom plus future\nArbeitspreis in Cent/kWh\n10,00 12,00 10,00 12,00 10,50 12,60 10,50 12,60\n'
    + 'Grundpauschale in EUR/Monat pro\n2,50 3,00 4,00 4,80 2,50 3,00 4,00 4,80\nZählpunkt abzüglich Online-Bonus\n'
    + 'Grundpauschale in EUR/Monat pro\n3,00 3,60 5,00 6,00 3,00 3,60 5,00 6,00\n3\nZählpunkt ohne Online-Bonus\nPreisgarantie³ 31.12.2028\n';
  const r = gogreen.parse([{ url: 'https://x/dam/jcr:1/20261125_Preisblatt_GGE_Strom_fix.pdf', pdf: true, text }]);
  assert.deepEqual(r.map((t) => [t.name, t.ap, t.gp, t.validFrom]), [['go green Strom Fix', 12, 3.6, '2026-11-25'], ['go green Strom Future Fix', 12.6, 3.6, '2026-11-25']]);
});

test('M4Energy: Grundpreis je Tag und je Jahr auf den Monat, Spot ohne SEPA-Abschlag', () => {
  const fix = 'TARIFBLATT STROM FIX\n01.11.2025\nEnergiepreis 12,00 ct/kWh inkl. USt. (10,00 ct/kWh exkl. USt.)\nGrundpreis Energie 24,00 €/Zählpunkt /Jahr inkl. USt. (20,00 €/Jahr exkl. USt.)\nMindestvertragslaufzeit 12 Monate\n';
  const spot = 'Der Abwicklungspreis beträgt 2,5 ct/kWh netto / 3,00 ct/kWh brutto.\nDer GRUNDPREIS beträgt 20 ct netto (24 ct brutto) / Bezugszählpunkt / Tag\n';
  const r = m4energy.parse([{ url: 'a.pdf', pdf: true, text: fix }, { url: 'spot.pdf', pdf: true, text: spot }]);
  assert.deepEqual(r.map((t) => [t.id, t.ap ?? t.ct, t.gp, t.bindung]), [['strom-fix', 12, 2, 12], ['spot', 3, 7.3, 0]]);
});

test('Kitzbühel: Gebrauchsabgabe nicht im Preis; Feldkirch: Bestandskundenblatt', () => {
  const ka = 'KitzAktuell 07.23, Tarif gültig ab 01.01.2026 bis zu einem Jahresverbrauch 100.000 kWh\nGrundpreis 5,00 €/Monat 0,30 €/Monat 1,06 €/Monat 6,36 €/Monat\nArbeitspreis 20,00 Cent/kWh 1,20 Cent/kWh 4,24 Cent/kWh 25,44 Cent/kWh\n';
  const [t] = kitz.parse([{ url: 'k.pdf', pdf: true, text: ka }]);
  assert.deepEqual([t.ap, t.gp, t.kind], [24, 6, 'variable']);
  const fk = 'AB 01.04.2026 (GÜLTIG BIS 31.03.2027)\nFÜR ALLE KUNDENVERTRÄGE, DIE BIS ZUM 31.3.2026 ABGESCHLOSSEN WURDEN\nVerbrauchspreis Energie je kWh (netto) 10,00 ct 11,00 ct\nGrundpreis Energie pro Jahr (inkl. USt.) 24,00 € 24,00 €\n';
  const [f] = feldkirch.parse([{ url: 'f.pdf', pdf: true, text: fk }]);
  assert.deepEqual([f.ap, f.gp, f.newCustomers, f.validFrom], [12, 2, false, '2026-04-01']);
});

test('Energie Ried: Power+ ohne Rabatte, Spot mit Aufschlag vor dem Wort, gültig ab für Vertragsabschlüsse', async () => {
  const { default: ried } = await import('../anbieter/energie-ried.mjs');
  const power = 'INN4TLER Power+\nINN4TLER Power+ Zusatz\nGültig für Vertragsabschlüsse ab 01.01.2027\nProdukt: INN4TLER Power+ & INN4TLER Power+ Zusatz\n'
    + 'Ihr Strompreis Energiepreis netto Energiepreis brutto\nArbeitspreis 10,00 Cent/kWh 12,00 Cent/kWh\n10 Gratisstromtage bei E-Mail Rechnung\nRabatte\n10 Gratisstromtage bei SEPA-Lastschrift\n'
    + 'Rabattierter Arbeitspreis 9,45 Cent/kWh 11,34 Cent/kWh\nGrundpreis pro Zählpunkt 3,00 €/Monat 3,60 €/Monat\n3\nGrundpreis pro Zählpunkt Zusatztarif 1,50 €/Monat 1,80 €/Monat\n'
    + 'Preisgarantie\nDauer der Preisgarantie: bis 31.12.2027\nVertragsdauer: unbefristet; Bindungsfrist: bis 31.12.2027\nMahngebühren\nErste Mahnung 4,50';
  const spot = 'SPOTPREISMODELL\nINN4TLER POWER SPOT\nGültig für Vertragsabschlüsse ab 01.12.2026\nder sich aufgrund der Spotmarktpreise viertelstündlich ändert.\n2\nnetto brutto\n'
    + '+ 1,50 Cent/kWh + 1,80 Cent/kWh\nAufschlag\nGrundpreis pro Zählpunkt 5,00 €/Monat 6,00 €/Monat\nBei E-Mail Rechnung -1,00 €/Monat -1,20 €/Monat\nRabatte\nBei SEPA-Lastschrift -1,00 €/Monat -1,20 €/Monat\nBindungsfrist: keine';
  const r = ried.parse([
    { url: 'p.pdf', pdf: true, text: power },
    { url: 'tipps.pdf', pdf: true, text: 'Energiespartipps\nStandby vermeiden' },
    { url: 's.pdf', pdf: true, text: spot },
    { url: 'seite', pdf: false, text: power },
  ], { date: '2027-01-05' });
  assert.deepEqual(r.map((t) => [t.id, t.kind, t.ap ?? t.ct, t.gp, t.validFrom, t.bindung]), [
    ['power-plus', 'fixed', 12, 3.6, '2027-01-01', 12],
    ['inn4tler-power-spot', 'dynamic', 1.8, 6, '2026-12-01', 0],
  ]);
  assert.equal(r[0].ap1, undefined); // der Rabatt hängt an E-Mail-Rechnung und SEPA, nicht am ersten Jahr
  assert.match(r[0].note, /Preisgarantie und Bindung bis 31\.12\.2027; mit E-Mail-Rechnung und SEPA 11,34 ct \(20 Gratisstromtage\)/);
  assert.equal(r[1].interval, 15);
  assert.match(r[1].note, /1,20 € im Monat weniger/);
  // Blatt fürs nächste Jahr steht schon im Dezember dort: kein Datum in der Zukunft, es gilt ab dem ersten Sehen
  const early = ried.parse([{ url: 'p.pdf', pdf: true, text: power }, { url: 's.pdf', pdf: true, text: spot }], { date: '2026-12-10' });
  assert.deepEqual(early.map((t) => t.validFrom), [undefined, '2026-12-01']);
  // altes Blatt: Aufschlag nach dem Wort, Grundpreis in eigenen Zeilen
  const old = ried.parse([{ url: 'alt.pdf', pdf: true, text: 'INN4TLER POWER SPOT\nAufschlag\n+ 1,50 + 1,80\nGrundpreis\n5,00\n6,00\nstündlich' }]);
  assert.deepEqual([old[0].ct, old[0].gp, old[0].interval], [1.8, 6, 60]);
});

test('Quellen in zwei Stufen: Übersicht → Produktseiten → Preisblätter', async () => {
  const { loadPages } = await import('../crawl.mjs');
  const site = {
    'https://x.test/preise': '<a href="/produkt/power-27">A</a><a href="/produkt/sonne-27">B</a><a href="/produkt/power-spot"></a>',
    'https://x.test/produkt/power-27': '<a href="/media/power.pdf">Preisblatt</a><a href="/media/tipps.pdf">Tipps</a>',
    'https://x.test/produkt/power-spot': '<a href="/media/weg.pdf">Preisblatt Spot</a>',
    'https://x.test/media/power.pdf': 'PDF',
  };
  const asked = [];
  const fetcher = async (u) => { asked.push(u); return site[u] != null ? { ok: true, status: 200, url: u, pdf: false, text: site[u] } : { ok: false, status: 404, url: u }; };
  const pages = await loadPages({ id: 't', sources: [{ url: 'https://x.test/preise', links: /power/i, linksOnly: true, then: { links: /preisblatt/i, linksOnly: true } }] }, fetcher);
  assert.deepEqual(pages.map((p) => [p.url, p.via, p.label]), [['https://x.test/media/power.pdf', 'https://x.test/produkt/power-27', 'Preisblatt']]);
  assert.ok(!asked.includes('https://x.test/produkt/sonne-27') && !asked.includes('https://x.test/media/tipps.pdf'));
});

test('gültig ab: „für Vertragsabschlüsse ab“', () => {
  assert.equal(validFrom('Kleinunternehmen bis maximal 100.000 kWh;\nGültig für Vertragsabschlüsse ab 01.01.2027\nKontaktdaten'), '2027-01-01');
  assert.equal(validFrom('gültig für Verträge mit Vertragsabschluss ab 1.7.2026'), '2026-07-01');
});
