// Darstellung einer Kostenrechnung (aus costs.js): Anteile, Aufstellung, Hinweise.
// Gemeinsam für die Übersicht (Verbrauch) und die Seite „Kosten“.
import { h } from './ui.js';
import { euro, num, kw } from './format.js';
import { STAND, POWER_TARIFF, POWER_YEAR, GRID_NAME, LEVIES, VAT } from './netzdaten.js';
import { SPOT_SOURCE } from './spot.js';

/** Summe brutto: Energie (falls Lieferantenpreis) + Netz + Steuern und Abgaben */
export const costTotal = (c) => (c.supplier ? c.supplier.total : 0) + c.gridGross + c.leviesGross;

/** Drei Blöcke für Balken, Legende und Diagramme (brutto) */
export function costParts(c, T) {
  return [
    c.supplier ? { id: 'energy', name: 'Energie (Lieferant)', value: c.supplier.total, color: T.s[0] } : null,
    { id: 'grid', name: GRID_NAME, value: c.gridGross, color: T.s[1] },
    { id: 'levies', name: 'Steuern und Abgaben', value: c.leviesGross, color: T.s[2] },
  ].filter(Boolean);
}

/**
 * Aufstellung als Tabelle.
 * apSub: Untertitel zum Arbeitspreis (z. B. „3.500 kWh × 14,90 ct“), sonst die Menge
 * meters: Anzahl Zählpunkte (für „höchster Monat“ beim Leistungspreis)
 */
export function costTable(c, T, { apSub = null, meters = 1 } = {}) {
  const vat = 1 + VAT;
  const row = (label, value, sub, cls) => h('tr', { class: cls || '' }, h('td', {}, label, sub ? h('small', { text: sub }) : null), h('td', { class: 'num', text: value == null ? '–' : euro(value) }));
  const head = (label, value, color) => h('tr', { class: 'cost-group' }, h('th', { scope: 'row' }, h('span', { class: 'lg-key', style: `background:${color}` }), ' ', label), h('td', { class: 'num', text: value == null ? '–' : euro(value) }));
  const rows = [];
  if (c.supplier) {
    rows.push(head('Energie (Lieferant)', c.supplier.total, T.s[0]));
    if (c.supplier.dynamic) {
      const sp = c.supplier;
      const avgSpot = sp.spotKwh > 0 ? sp.spotSum / sp.spotKwh : null;
      const avgPrice = sp.spotKwh > 0 ? (sp.energy / sp.spotKwh) * 100 : null;
      rows.push(row('Börsenpreis und Aufschlag', sp.energy,
        avgSpot == null ? `${num(c.kwh, 0)} kWh` : `${num(sp.spotKwh, 0)} kWh · Ø Börse ${num(avgSpot, 2)} ct netto, Ø Energiepreis ${num(avgPrice, 2)} ct`));
    } else {
      rows.push(row('Arbeitspreis', c.supplier.energy, apSub || `${num(c.kwh, 0)} kWh`));
    }
    if (c.supplier.base) rows.push(row(c.supplier.dynamic ? 'Grundgebühr' : 'Grundpreis', c.supplier.base, null));
  }
  rows.push(head(GRID_NAME, c.gridGross, T.s[1]));
  const lowParts = [];
  if (c.snapKwh > 0) lowParts.push(`${num(c.snapKwh, 0)} kWh im Sommer-Niedertarif`);
  if (c.winapKwh > 0) lowParts.push(`${num(c.winapKwh, 0)} kWh im Winter-Niedertarif`);
  rows.push(row('Netznutzung (Arbeit)', c.grid.usage * vat, lowParts.length ? `davon ${lowParts.join(' und ')}, ${euro(c.snapSaving + c.winapSaving)} günstiger` : null));
  if (c.grid.power) rows.push(row('Netznutzung (Leistung)', c.grid.power * vat, c.peakKw != null ? `höchste Viertelstunde ${kw(c.peakKw)}${c.powerMonths.length > meters ? ' (höchster Monat)' : ''}` : null));
  if (c.grid.base) rows.push(row('Netznutzung (Pauschale)', c.grid.base * vat, null));
  if (c.grid.metering) rows.push(row('Messentgelt', c.grid.metering * vat, null));
  if (c.grid.loss) rows.push(row('Netzverlust', c.grid.loss * vat, null));
  rows.push(head('Steuern und Abgaben', c.leviesGross, T.s[2]));
  rows.push(row('Elektrizitätsabgabe', c.levies.eAbgabe * vat, null));
  // 2027 ausgesetzt: ganz ohne Betrag eine gemeinsame Zeile, bei gemischten Zeiträumen steht die Erklärung in den Hinweisen
  if (!c.levies.pauschale && !c.levies.beitrag && [...c.years].some(leviesSuspended)) rows.push(row('Förderpauschale und Förderbeitrag', 0, `${[...c.years].filter(leviesSuspended).join(', ')} ausgesetzt`));
  else {
    if (c.levies.pauschale) rows.push(row('Erneuerbaren-Förderpauschale', c.levies.pauschale * vat, null));
    rows.push(row('Erneuerbaren-Förderbeitrag', c.levies.beitrag * vat, null));
  }
  rows.push(h('tr', { class: 'cost-total' }, h('th', { scope: 'row', text: c.supplier ? 'Summe' : 'Summe ohne Energie' }), h('td', { class: 'num', text: euro(costTotal(c)) })));
  return h('table', { class: 'tbl tbl--costs' }, h('tbody', {}, ...rows));
}

/** Werden Förderpauschale und Förderbeitrag in diesem Jahr nicht eingehoben? */
const leviesSuspended = (y) => !!(LEVIES[y] && LEVIES[y].suspended);

/** Hinweise zur Rechnung */
export function costNotes(c, { filtered = false, community = false, spotError = null, spotLabel = SPOT_SOURCE.label } = {}) {
  const years = [...c.years].sort();
  // Preise des neuen Systems ab POWER_YEAR sind noch nicht verordnet; dazu gibt es unten einen eigenen Hinweis
  const fixed = years.filter((y) => y < POWER_YEAR);
  const notes = [`Alle Beträge inklusive 20 % USt (${euro(c.vat)} auf Netz und Abgaben).${fixed.length ? ` Netzpreise ${fixed.join(', ')} laut Verordnung der E-Control, Stand ${STAND}.` : ''}`];
  const off = years.filter(leviesSuspended);
  if (off.length) notes.push(`Im Jahr ${off.join(', ')} entfallen Erneuerbaren-Förderpauschale und -Förderbeitrag, dafür gilt wieder die volle Elektrizitätsabgabe von 1,5 Cent je kWh (netto).`);
  const sp = c.supplier;
  if (sp && sp.dynamic) {
    notes.push(`Dynamischer Tarif: Börsenpreis EPEX Spot AT plus dein Aufschlag. Börsenpreise: ${spotLabel}.`);
    if (sp.spotApprox) notes.push('Wo Viertelstundenwerte fehlen, rechnet Netzblick mit dem Tagesmittel des Börsenpreises.');
    if (sp.spotFlat) notes.push('Hochrechnung mit dem mittleren Börsenpreis der letzten 12 Monate.');
    if (sp.missingKwh > 0.05) notes.push(`Für ${num(sp.missingKwh, 0)} kWh fehlen Börsenpreise${spotError ? ` (${spotError.message})` : ''}; diese Energie ist nicht enthalten.`);
  }
  if (sp && sp.zonesApprox) notes.push('Preiszonen: Wo Viertelstundenwerte fehlen, rechnet Netzblick mit dem Mittel der Zonen über den Tag.');
  if (sp && !sp.dynamic && sp.missingKwh > 0.05) notes.push(`Für ${num(sp.missingKwh, 0)} kWh fehlen die Preise deines Tarifs; diese Energie ist nicht enthalten.`);
  if (filtered) notes.push('Mit Filter nur die mengenabhängigen Kosten, ohne Pauschalen.');
  if (c.snapUnknown) notes.push('Den Sommer-Niedertarif (April bis September, 10–16 Uhr) kann Netzblick nur mit Viertelstundenwerten rechnen; wo sie fehlen, gilt der normale Arbeitspreis.');
  if (c.winapUnknown) notes.push('Den Winter-Niedertarif (ab Oktober 2027, 23–5 Uhr) rechnet Netzblick nur mit Viertelstundenwerten.');
  if (c.draft) notes.push(POWER_TARIFF.early
    ? `Die Netzpreise für ${POWER_YEAR} sind noch nicht verordnet, Netzblick rechnet bis dahin mit den Preisen von ${POWER_YEAR - 1}.`
    : `Ab ${POWER_TARIFF.fromText} mit Leistungspreis: Diese Preise sind noch nicht verordnet, Netzblick rechnet bis dahin mit dem Entwurf vom Oktober 2026.`);
  if (c.peakUnknown) notes.push('Für einen Monat fehlt die höchste Viertelstunde, dieser Leistungspreis ist nicht enthalten.');
  if (c.approx) notes.push('Für Zeiträume ohne eigenes Preisblatt verwendet Netzblick die nächstgelegenen bekannten Preise.');
  if (community) notes.push('Strom aus deiner Energiegemeinschaft rechnet die Gemeinschaft ab. Die Portale liefern den Anteil nicht, darum zählt hier aller Strom als Netzbezug.');
  return notes;
}
