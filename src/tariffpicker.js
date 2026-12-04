// Tarif aus der Liste aller Lieferanten wählen (Netzblick-Tarifcrawler), auch für früher abgeschlossene Tarife.
import { h, openSheet, closeSheet } from './ui.js';
import { http } from './platform.js';
import { num, dateNum } from './format.js';
import { loadCatalog, periodAt, inArea, priceText } from './catalog.js';
import { operatorById } from './netzbetreiber.js';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Auswahlblatt. onPick({tariff, period, date, supplierName}) – date als 'JJJJ-MM-TT'.
 * dateLabel: Beschriftung des Datums; maxDate: spätestes Datum (früherer Tarif vor dem aktuellen)
 */
export function openCatalogPicker({ title = 'Tarif wählen', operator = 'burgenland', date = iso(new Date()), dateLabel = 'Abgeschlossen am', maxDate = null, onPick }) {
  const opName = (operatorById(operator) || {}).name || 'deinem Netz';
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Lieferant oder Tarif suchen', 'aria-label': 'Lieferant oder Tarif suchen' });
  const dateIn = h('input', { class: 'input', type: 'date', value: date, max: maxDate || iso(new Date()) });
  const list = h('div', { class: 'cat-list' }, h('p', { class: 'hint' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Lade die Tarifliste …'));
  const foot = h('p', { class: 'hint' });
  openSheet(title, h('div', { class: 'form form--inline cat-picker' },
    h('div', { class: 'field-row' },
      h('label', { class: 'field' }, h('span', { text: dateLabel }), dateIn),
      h('label', { class: 'field' }, h('span', { text: 'Suche' }), search)),
    list, foot));

  let catalog = null;
  const render = () => {
    if (!catalog) return;
    const day = dateIn.value || iso(new Date());
    const q = search.value.trim().toLowerCase();
    const sup = new Map(catalog.suppliers.map((s) => [s.id, s]));
    const groups = new Map();
    for (const t of catalog.tariffs) {
      const s = sup.get(t.supplier);
      if (!s || !inArea(t.areas !== undefined ? t.areas : s.areas, operator)) continue;
      const p = periodAt(t, day);
      if (!p) continue;
      if (q && !`${s.name} ${t.name}`.toLowerCase().includes(q)) continue;
      if (!groups.has(s.id)) groups.set(s.id, { s, items: [] });
      groups.get(s.id).items.push({ t, p });
    }
    list.textContent = '';
    if (!groups.size) {
      list.append(h('p', { class: 'empty', text: q ? 'Nichts gefunden. Anderer Suchbegriff oder anderes Datum?' : 'Für diesen Tag kennt die Liste keine Tarife. Der Verlauf reicht je nach Anbieter unterschiedlich weit zurück.' }));
      return;
    }
    const sorted = [...groups.values()].sort((a, b) => a.s.name.localeCompare(b.s.name, 'de'));
    for (const g of sorted) {
      list.append(h('div', { class: 'cat-group' },
        h('p', { class: 'cat-supplier', text: g.s.name }),
        ...g.items.sort((a, b) => a.t.name.localeCompare(b.t.name, 'de')).map(({ t, p }) => h('button', {
          type: 'button', class: 'cat-item',
          onclick: () => { closeSheet(); onPick({ tariff: t, period: p, date: day, supplierName: g.s.name }); },
        },
        h('span', { class: 'cat-name' }, h('b', { text: t.name }), t.kind === 'dynamic' ? h('span', { class: 'cat-tag', text: 'Börse' }) : t.kind === 'variable' ? h('span', { class: 'cat-tag', text: 'variabel' }) : t.kind === 'zones' ? h('span', { class: 'cat-tag', text: 'Preiszonen' }) : null),
        h('span', { class: 'cat-price', text: `${priceText(t, p, num)}${p.approx ? ' (Zeitraum ungefähr)' : ''}${t.note ? `. ${t.note}` : ''}` })))));
    }
  };
  search.addEventListener('input', render);
  dateIn.addEventListener('change', render);
  loadCatalog(http).then((c) => {
    catalog = c;
    foot.textContent = `Tarife in ${opName}, brutto. Stand ${c.updated ? dateNum(new Date(c.updated)) : '–'}. Gelesen von den Seiten und Preisblättern der Lieferanten, ohne Gewähr; vergleiche mit deinem Vertrag.`;
    render();
  }).catch((e) => {
    list.textContent = '';
    list.append(h('p', { class: 'empty', text: e.message }));
  });
}
