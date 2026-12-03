// Preise inkl. oder exkl. Umsatzsteuer eingeben. Gespeichert wird immer inkl. USt (brutto), so rechnet Netzblick.
// Die Wahl merkt sich das Gerät; beim Umschalten rechnet Netzblick die Felder um.
import { h } from './ui.js';

const KEY = 'nb.priceVat';
export const VAT_RATE = 1.2;
const r4 = (x) => Math.round(x * 10000) / 10000;
const parse = (s) => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : null; };

export const vatMode = () => { try { return localStorage.getItem(KEY) === 'net' ? 'net' : 'gross'; } catch { return 'gross'; } };
const remember = (m) => { try { localStorage.setItem(KEY, m); } catch { /* ohne Speicher: nur für jetzt */ } };

/** gespeicherter Bruttowert → Anzeige im gewählten Modus */
export const shownOf = (gross, mode = vatMode()) => (gross == null || gross === '' ? null : mode === 'net' ? r4(Number(gross) / VAT_RATE) : Number(gross));
/** eingegebener Wert → brutto zum Speichern */
export const grossOf = (shown, mode = vatMode()) => (shown == null ? null : mode === 'net' ? r4(shown * VAT_RATE) : shown);
/** Eingabefeld mit einem Bruttowert vorbelegen */
export const fill = (input, gross, mode = vatMode()) => { const v = shownOf(gross, mode); input.value = v == null ? '' : String(v); };

/**
 * Umschalter „inkl. USt | exkl. USt“. inputs(): die Felder mit Geldbeträgen, die beim Umschalten umgerechnet werden.
 * → { el, mode() }
 */
export function vatSwitch(inputs, { label = 'Preise im Preisblatt', onChange = null } = {}) {
  let mode = vatMode();
  const opts = [['gross', 'inkl. USt'], ['net', 'exkl. USt']];
  const btns = opts.map(([id, text]) => h('button', {
    type: 'button', class: mode === id ? 'on' : '', 'aria-pressed': mode === id ? 'true' : 'false',
    onclick: () => set(id),
  }, text));
  const hint = h('p', { class: 'hint' });
  const showHint = () => { hint.textContent = mode === 'net' ? 'Netzblick rechnet 20 % Umsatzsteuer dazu.' : 'So wie im Preisblatt in der Spalte „inkl. USt“.'; };
  const set = (id) => {
    if (id === mode) return;
    for (const inp of inputs()) {
      const v = parse(inp.value);
      if (v != null) inp.value = String(id === 'net' ? r4(v / VAT_RATE) : r4(v * VAT_RATE));
    }
    mode = id;
    remember(id);
    btns.forEach((b, i) => { const on = opts[i][0] === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    showHint();
    if (onChange) onChange(id);
  };
  showHint();
  const el = h('div', { class: 'field vat-switch' }, h('span', { text: label }), h('div', { class: 'seg seg--small' }, ...btns), hint);
  return { el, mode: () => mode };
}
