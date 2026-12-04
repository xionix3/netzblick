// Eingabe und Anzeige für Tarife mit Preiszonen nach Uhrzeit (Rechenlogik: zones.js).
import { h } from './ui.js';
import { shownOf, grossOf } from './vat.js';
import { ZONE_NAMES, DEFAULT_MAPS, validMap, rangesText, zoneHourCount, zoneIndexAt, zoneEnd } from './zones.js';

const parse = (inp) => { const v = parseFloat(String(inp.value).replace(',', '.')); return Number.isFinite(v) ? v : null; };
const hh = (x) => String(x).padStart(2, '0');

/**
 * Eingabe für Preiszonen. item: gespeicherter Tarif { zones, map, mapWe, zgp, catalog, follow }.
 * → { el, moneyInputs(), read(vatMode) → Werte zum Speichern | { error }, fill(values, vatMode, { catalog, label }) }
 */
export function zonesEditor(item = {}) {
  const st = {
    n: Array.isArray(item.zones) && item.zones.length === 2 ? 2 : 3,
    map: null, mapWe: null, weekend: false, catalog: item.catalog || null, label: item.name || '',
  };
  st.map = [...(validMap(item.map, st.n) ? item.map : DEFAULT_MAPS[st.n])].map(Number);
  st.weekend = validMap(item.mapWe, st.n) && item.mapWe !== item.map;
  st.mapWe = [...(st.weekend ? item.mapWe : st.map.join(''))].map(Number);

  const nameIns = [0, 1, 2].map((i) => h('input', { class: 'input', type: 'text', maxlength: '20', 'aria-label': `Name der Zone ${i + 1}`,
    value: (item.zones && item.zones[i] && item.zones[i].name) || ZONE_NAMES[st.n][i] || `Zone ${i + 1}` }));
  const priceIns = [0, 1, 2].map((i) => {
    const v = item.zones && item.zones[i] ? shownOf(item.zones[i].ct) : null;
    return h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.01', placeholder: 'Cent pro kWh', 'aria-label': `Preis der Zone ${i + 1} in Cent pro kWh`, value: v != null ? String(v) : '' });
  });
  const gpIn = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.01', placeholder: 'z. B. 2,99', value: item.zgp != null ? String(shownOf(item.zgp)) : '' });
  const followIn = h('input', { type: 'checkbox', checked: item.follow !== false ? true : null });
  const followText = h('span');
  const followRow = h('label', { class: 'check-row', hidden: !st.catalog }, followIn, followText);
  const followHint = h('p', { class: 'hint', hidden: !st.catalog, text: 'Netzblick nimmt dann für jeden Monat die Preise und Zeiten aus der Tarifliste. Die Werte hier gelten nur, wo die Liste nichts kennt. Änderst du unten etwas, gelten deine Werte.' });
  // Eigene Änderungen gehen vor: wer Preise oder Zeiten selbst ändert, will nicht mehr der Liste folgen
  const manual = () => { if (st.catalog) followIn.checked = false; };
  const showFollow = () => {
    followRow.hidden = followHint.hidden = !st.catalog;
    followText.textContent = `Preise jeden Monat aus der Tarifliste übernehmen${st.label ? ` (${st.label})` : ''}`;
  };
  showFollow();

  const rows = h('div', { class: 'zone-rows' });
  const gridWd = h('div', { class: 'zone-grid', role: 'group', 'aria-label': 'Zone je Stunde' });
  const gridWe = h('div', { class: 'zone-grid', role: 'group', 'aria-label': 'Zone je Stunde am Samstag und Sonntag' });
  const sumWd = h('ul', { class: 'zone-sum' });
  const sumWe = h('ul', { class: 'zone-sum' });
  const weIn = h('input', { type: 'checkbox', checked: st.weekend ? true : null });
  const weBox = h('div', { class: 'field', hidden: !st.weekend }, h('span', { text: 'Samstag und Sonntag' }), gridWe, sumWe);
  const nameOf = (i) => nameIns[i].value.trim() || `Zone ${i + 1}`;

  const paintGrid = (grid, sum, map) => {
    grid.textContent = '';
    for (let hr = 0; hr < 24; hr++) {
      const z = map[hr];
      grid.append(h('button', {
        type: 'button', class: `zone-hour z${z}`, 'aria-label': `${hr} bis ${hr + 1} Uhr: Zone ${z + 1}, ${nameOf(z)}. Tippen wechselt die Zone.`,
        onclick: () => { map[hr] = (map[hr] + 1) % st.n; manual(); paint(); },
      }, h('span', { class: 'zh-h', text: hh(hr) }), h('span', { class: 'zh-z', text: String(z + 1) })));
    }
    sum.textContent = '';
    for (let i = 0; i < st.n; i++) {
      const m = map.join('');
      sum.append(zoneLine(i, nameOf(i), `${rangesText(m, i)} (${zoneHourCount(m, i)} Std.)`));
    }
  };
  const paintRows = () => {
    rows.textContent = '';
    for (let i = 0; i < st.n; i++) rows.append(h('div', { class: 'zone-row' }, h('span', { class: `zone-key z${i}`, text: String(i + 1) }), nameIns[i], priceIns[i]));
  };
  const paint = () => { paintGrid(gridWd, sumWd, st.map); if (st.weekend) paintGrid(gridWe, sumWe, st.mapWe); };
  nameIns.forEach((inp) => inp.addEventListener('change', paint));
  [...priceIns, gpIn].forEach((inp) => inp.addEventListener('input', manual));

  const nBtns = [2, 3].map((n) => h('button', { type: 'button', onclick: () => { if (n !== st.n) manual(); setN(n); } }, `${n} Zonen`));
  const setN = (n, { keep = false } = {}) => {
    const changed = n !== st.n;
    st.n = n;
    nBtns.forEach((b, i) => { const on = [2, 3][i] === n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (changed && !keep) {
      // Vorbelegte Namen mitziehen, eigene behalten
      const other = ZONE_NAMES[n === 2 ? 3 : 2];
      nameIns.forEach((inp, i) => { if (!inp.value.trim() || other.includes(inp.value.trim())) inp.value = ZONE_NAMES[n][i] || ''; });
      st.map = [...DEFAULT_MAPS[n]].map(Number);
      st.mapWe = [...st.map];
    }
    paintRows();
    paint();
  };
  weIn.addEventListener('change', () => {
    st.weekend = weIn.checked;
    manual();
    if (st.weekend) st.mapWe = [...st.map];
    weBox.hidden = !st.weekend;
    paint();
  });
  setN(st.n, { keep: true });

  const el = h('div', { class: 'form-sub zone-editor' },
    followRow, followHint,
    h('div', { class: 'field' }, h('span', { text: 'Wie viele Preiszonen hat dein Tarif?' }), h('div', { class: 'seg seg--small' }, ...nBtns)),
    h('div', { class: 'field' }, h('span', { text: 'Name und Preis je Zone (Cent pro kWh)' }), rows),
    h('label', { class: 'field' }, h('span', { text: 'Grundgebühr (Euro pro Monat)' }), gpIn),
    h('div', { class: 'field' }, h('span', { text: 'Welche Zone gilt wann?' }),
      h('p', { class: 'hint', text: 'Jedes Feld ist eine Stunde (00 = Mitternacht bis 1 Uhr). Tippe darauf, um die Zone zu wechseln.' }),
      gridWd, sumWd),
    h('label', { class: 'check-row' }, weIn, h('span', { text: 'Am Samstag und Sonntag gelten andere Zeiten' })),
    weBox);

  return {
    el,
    moneyInputs: () => [...priceIns, gpIn],
    read(mode) {
      const zones = [];
      for (let i = 0; i < st.n; i++) {
        const v = parse(priceIns[i]);
        if (v == null) return { error: `Bitte den Preis für „${nameOf(i)}“ eintragen.` };
        if (v < 0) return { error: `Der Preis für „${nameOf(i)}“ darf nicht negativ sein.` };
        zones.push({ name: nameOf(i), ct: grossOf(v, mode) });
      }
      const map = st.map.join('');
      const mapWe = st.weekend ? st.mapWe.join('') : null;
      for (let i = 0; i < st.n; i++) {
        if (!zoneHourCount(map, i) && !(mapWe && zoneHourCount(mapWe, i))) return { error: `„${nameOf(i)}“ hat noch keine Stunde. Tippe im Raster auf die Stunden dieser Zone.` };
      }
      const gp = parse(gpIn);
      if (gp != null && gp < 0) return { error: 'Die Grundgebühr darf nicht negativ sein.' };
      return {
        zones, map, ...(mapWe && mapWe !== map ? { mapWe } : {}), zgp: gp != null ? grossOf(gp, mode) : null,
        ...(st.catalog ? { catalog: st.catalog, follow: !!followIn.checked } : {}),
      };
    },
    /** Werte übernehmen (z. B. aus der Tarifliste; Preise brutto) */
    fill(v, mode, { catalog = null, label = '' } = {}) {
      const n = v.zones.length === 2 ? 2 : 3;
      st.map = [...v.map].map(Number);
      st.weekend = !!v.mapWe && v.mapWe !== v.map;
      st.mapWe = [...(st.weekend ? v.mapWe : v.map)].map(Number);
      weIn.checked = st.weekend;
      weBox.hidden = !st.weekend;
      v.zones.forEach((z, i) => { nameIns[i].value = z.name; const x = shownOf(z.ct, mode); priceIns[i].value = x != null ? String(x) : ''; });
      const g = shownOf(v.zgp, mode);
      gpIn.value = g != null ? String(g) : '';
      st.catalog = catalog;
      st.label = label;
      followIn.checked = true;
      showFollow();
      setN(n, { keep: true });
    },
  };
}

/** Zeile einer Zone: Nummer in der Zonenfarbe, Name, Text */
export const zoneLine = (i, name, text) => h('li', {}, h('span', { class: `zone-key z${i}`, text: String(i + 1) }), h('span', {}, h('b', { text: name }), ` ${text}`));

/** Tagesstreifen mit den Zonen, Preisen und der laufenden Stunde. z: { zones, map, mapWe }, fmt: Zahl formatieren */
export function zoneDay(z, { now = new Date(), fmt }) {
  const weekend = z.mapWe && (now.getDay() === 0 || now.getDay() === 6);
  const map = weekend ? z.mapWe : z.map;
  const cur = zoneIndexAt(z, now);
  const end = zoneEnd(z, now);
  const next = end ? z.zones[zoneIndexAt(z, end)] : null;
  const strip = h('div', { class: 'zone-strip', role: 'img', 'aria-label': z.zones.map((x, i) => `${x.name}: ${rangesText(map, i)}`).join('; ') },
    ...[...map].map((c, hr) => h('span', { class: `zs z${c}${hr === now.getHours() ? ' is-now' : ''}`, title: `${hh(hr)}–${hh(hr + 1)} Uhr: ${z.zones[Number(c)].name}` }, hr % 3 === 0 ? h('span', { class: 'zs-h', text: hh(hr) }) : null)));
  return h('div', { class: 'zone-day' },
    h('p', { class: 'zone-now' }, 'Jetzt: ', h('b', { text: `${z.zones[cur].name}, ${fmt(z.zones[cur].ct, 2)} ct` }),
      end && next ? ` bis ${hh(end.getHours())} Uhr, danach ${next.name} (${fmt(next.ct, 2)} ct).` : '.'),
    strip,
    h('ul', { class: 'zone-sum' }, ...z.zones.map((x, i) => zoneLine(i, x.name, `${fmt(x.ct, 2)} ct · ${rangesText(map, i)}`))),
    z.mapWe ? h('p', { class: 'hint', text: weekend ? 'Heute gelten die Zeiten für Samstag und Sonntag.' : 'Am Samstag und Sonntag gelten andere Zeiten.' }) : null);
}
