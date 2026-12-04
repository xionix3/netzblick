// Preise mit Zeitraum: frühere Strom- und Einspeisetarife („gilt ab“). Ein Eintrag gilt bis zum Beginn des nächsten.
import { h, openSheet, closeSheet } from './ui.js';
import { dateNum } from './format.js';
import { vatSwitch, shownOf, grossOf } from './vat.js';

const parseNum = (v) => {
  const x = parseFloat(String(v).replace(',', '.'));
  return isFinite(x) ? x : null;
};
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Vorschlag für einen neuen früheren Eintrag: 1. Jänner des Jahres vor dem frühesten bekannten */
export function suggestFrom(dates) {
  const known = dates.filter(Boolean).map((d) => (typeof d === 'string' ? new Date(`${d}T00:00:00`) : d));
  const y = known.length ? Math.min(...known.map((d) => d.getFullYear())) - 1 : new Date().getFullYear() - 1;
  return `${y}-01-01`;
}

/**
 * Bearbeitungsblatt für einen Zeitraum-Eintrag.
 * kinds: [{ id, label, fields: [{ key, label, ph, required, min, type: 'seg', options: [[wert, text]] }], hint }]
 * before: ISO-Datum, vor dem der Eintrag beginnen muss (Beginn des aktuellen Tarifs)
 */
export function editPeriod({ title, item = {}, kinds, nameLabel, namePlaceholder, fromLabel = 'Gilt ab', defaultFrom, before = null, onSave, onDelete = null, intro = null }) {
  let kind = kinds.some((k) => k.id === item.kind) ? item.kind : kinds[0].id;
  const fromIn = h('input', { class: 'input', type: 'date', value: item.from || defaultFrom || '', max: before ? iso(new Date(new Date(`${before}T00:00:00`).getTime() - 86400000)) : null });
  const nameIn = h('input', { class: 'input', type: 'text', maxlength: '60', placeholder: namePlaceholder || '', value: item.name || '' });
  const inputs = {};
  const segVals = {};
  const boxes = {};
  const customs = {}; // eigene Eingaben (z. B. Preiszonen): { el, moneyInputs(), read(vatMode) }
  for (const k of kinds) {
    const els = k.fields.map((f) => {
      if (f.type === 'custom') {
        customs[`${k.id}.${f.key}`] = f.make(item.kind === k.id ? item : {});
        return customs[`${k.id}.${f.key}`].el;
      }
      if (f.type === 'seg') {
        segVals[f.key] = item.kind === k.id && item[f.key] != null ? item[f.key] : f.options[0][0];
        const btns = f.options.map(([v, label]) => h('button', {
          type: 'button', class: segVals[f.key] === v ? 'on' : '', 'aria-pressed': segVals[f.key] === v ? 'true' : 'false',
          onclick: (e) => {
            segVals[f.key] = v;
            btns.forEach((b) => { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          },
        }, label));
        return h('div', { class: 'field' }, h('span', { text: f.label }), h('div', { class: 'seg seg--small' }, ...btns));
      }
      const raw = item.kind === k.id && item[f.key] != null ? item[f.key] : null;
      const shown = f.money ? shownOf(raw) : raw;
      const inp = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.01', placeholder: f.ph || '', value: shown != null ? String(shown) : '' });
      inputs[`${k.id}.${f.key}`] = inp;
      return h('label', { class: 'field' }, h('span', { text: f.label }), inp);
    });
    boxes[k.id] = h('div', { class: 'form-sub' }, ...els, k.hint ? h('p', { class: 'hint', text: k.hint }) : null);
  }
  const kindBtns = kinds.map((k) => h('button', {
    type: 'button', class: kind === k.id ? 'on' : '', 'aria-pressed': kind === k.id ? 'true' : 'false',
    onclick: () => setKind(k.id),
  }, k.label));
  const setKind = (id) => {
    kind = id;
    kinds.forEach((k, i) => {
      const on = k.id === id;
      kindBtns[i].classList.toggle('on', on);
      kindBtns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      boxes[k.id].hidden = !on;
    });
  };
  setKind(kind);
  // Geldbeträge inkl. oder exkl. USt eingeben (gespeichert wird brutto)
  const moneyKeys = kinds.flatMap((k) => k.fields.filter((f) => f.money).map((f) => `${k.id}.${f.key}`));
  const customList = Object.values(customs);
  const vat = moneyKeys.length || customList.length ? vatSwitch(() => [...moneyKeys.map((key) => inputs[key]), ...customList.flatMap((c) => c.moneyInputs())]) : null;
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const fail = (m) => { err.textContent = m; err.hidden = false; };
  const save = () => {
    const from = fromLabel ? fromIn.value : null;
    if (fromLabel && !from) return fail('Bitte das Datum eintragen, ab dem dieser Preis galt.');
    if (from && before && from >= before) return fail(`Ein früherer Preis muss vor dem ${dateNum(new Date(`${before}T00:00:00`))} beginnen, da gilt schon dein aktueller.`);
    const k = kinds.find((x) => x.id === kind);
    const out = { ...(from ? { from } : {}), name: nameIn.value.trim(), kind };
    for (const f of k.fields) {
      if (f.type === 'custom') {
        const x = customs[`${k.id}.${f.key}`].read(vat ? vat.mode() : 'gross');
        if (x.error) return fail(x.error);
        Object.assign(out, x);
        continue;
      }
      const v = f.type === 'seg' ? segVals[f.key] : parseNum(inputs[`${k.id}.${f.key}`].value);
      out[f.key] = f.money && vat ? grossOf(v, vat.mode()) : v;
    }
    const missing = k.fields.find((f) => f.type !== 'custom' && f.required && out[f.key] == null);
    if (missing) return fail(`Bitte „${missing.label}“ eintragen.`);
    const neg = k.fields.find((f) => f.type !== 'custom' && f.min != null && out[f.key] != null && out[f.key] < f.min);
    if (neg) return fail(`„${neg.label}“ darf nicht negativ sein.`);
    if (k.check) { const m = k.check(out); if (m) return fail(m); }
    closeSheet();
    onSave(out);
    return null;
  };
  openSheet(title, h('div', { class: 'form form--inline' },
    intro ? h('p', { class: 'hint', text: intro }) : null,
    h('div', { class: 'field-row' },
      fromLabel ? h('label', { class: 'field' }, h('span', { text: fromLabel }), fromIn) : null,
      h('label', { class: 'field' }, h('span', { text: nameLabel }), nameIn)),
    kinds.length > 1 ? h('div', { class: 'field' }, h('span', { text: 'Art' }), h('div', { class: 'seg seg--small' }, ...kindBtns)) : null,
    vat ? vat.el : null,
    ...kinds.map((k) => boxes[k.id]),
    err,
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn--primary', type: 'button', onclick: save }, 'Speichern'),
      onDelete ? h('button', { class: 'btn btn--quiet', type: 'button', onclick: () => { closeSheet(); onDelete(); } }, 'Löschen') : null)));
}

/** Liste der Zeiträume, neuester oben. rows: [{ start, title, text, current, onEdit }] */
export function periodList(rows) {
  return h('ul', { class: 'period-list' }, ...rows.map((r) => h('li', { class: `period${r.current ? ' period--current' : ''}` },
    h('span', { class: 'period-when', text: r.start ? `ab ${dateNum(r.start)}` : 'bisher' }),
    h('span', { class: 'period-what' }, h('b', { text: r.title }), h('span', { text: r.text })),
    r.current ? h('span', { class: 'period-tag', text: 'aktuell' }) : h('button', { class: 'btn btn--small btn--quiet', type: 'button', onclick: r.onEdit, 'aria-label': `${r.title} ab ${r.start ? dateNum(r.start) : ''} bearbeiten` }, 'Ändern'))));
}
