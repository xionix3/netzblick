// Gemeinsame Oberflächen-Bausteine: DOM-Helfer, Icons, Bottom-Sheet, Hinweise, Rollenzählwerk
import { icons } from './icons.js';
import { num } from './format.js';

export const $ = (id) => document.getElementById(id);

/** Was zusammengehört, bricht nicht um: „60 %“, „07:00 Uhr“, „10 kW“, „E-Control“ und verkürzte Nummern wie „AT0090…00012345“ */
export const glue = (s) => String(s).replace(/(\d) (?=(?:[kM]?Wh|kWp?|W|ct|€|%|Uhr)(?![\wäöüß]))/g, '$1\u00a0').replace(/…(?=\d)|\bE-(?=[A-Z])/g, '$&\u2060');

/** Element bauen. Texte immer über text/Kinder (kein innerHTML für fremde Inhalte). */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = glue(v);
    else if (k === 'html') el.innerHTML = v; // nur für eigene, statische Icons
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.setAttribute('style', v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(glue(c)));
  return el;
}

export const icon = (name) => h('span', { class: 'ic', html: icons[name] || '' });

export function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (!el.dataset.iconDone) {
      el.insertAdjacentHTML('afterbegin', icons[el.dataset.icon] || '');
      el.dataset.iconDone = '1';
    }
  });
}

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------ Rollenzählwerk */
export function setCounter(el, value, { digits = 6, decimals = 1, animate = true, chars: fixed = null } = {}) {
  let chars;
  if (fixed) chars = fixed;
  else {
    const v = Math.max(0, value || 0);
    const intStr = Math.floor(v).toString().padStart(digits, '0');
    chars = decimals ? [...intStr, String(Math.floor((v * 10) % 10))] : [...intStr];
    el.setAttribute('aria-label', `Zählerstand ${num(v, 1)} Kilowattstunden`);
  }
  if (el.children.length !== chars.length) {
    el.textContent = '';
    chars.forEach((_, i) => {
      const last = decimals && i === chars.length - 1;
      el.append(h('span', { class: 'roll' + (last ? ' roll--dec' : '') },
        h('span', { class: 'strip' }, ...Array.from({ length: 10 }, (__, n) => h('span', { text: String(n) })))));
    });
  }
  chars.forEach((c, i) => {
    const strip = el.children[i].firstChild;
    strip.style.transition = animate && !reduceMotion() ? `transform ${900 + i * 140}ms cubic-bezier(.2,.8,.2,1)` : 'none';
    strip.style.transform = `translateY(-${Number(c) * 10}%)`;
  });
}

/** Zahl sanft hochzählen lassen (Summe oben) */
const counters = new WeakMap();
export function countUp(el, to, format, ms = 650) {
  const from = counters.get(el);
  counters.set(el, to);
  if (to == null || !isFinite(to)) { el.textContent = '–'; return; }
  if (from == null || !isFinite(from) || reduceMotion() || from === to) { el.textContent = format(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = format(from + (to - from) * e);
    if (k < 1 && counters.get(el) === to) requestAnimationFrame(step);
    else if (counters.get(el) === to) el.textContent = format(to);
  };
  requestAnimationFrame(step);
}

/* ------------------------------------------------------------ Fokus für Tastatur und Vorlesen */
const canFocus = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
/** Nach dem Schließen dort weiter, wo man war; gibt es das Element nicht mehr, beim Menüknopf */
export function focusBack(el) {
  const target = [el, el && el.id ? $(el.id) : null, ...document.querySelectorAll('[data-menu]')].find(canFocus);
  if (target) target.focus({ preventScroll: true });
}

/* ------------------------------------------------------------ Bottom-Sheet */
let sheetOnClose = null;
let sheetHideTimer = null;
let sheetOpener = null;
/** Alles hinter dem offenen Blatt: weder mit der Tabulatortaste noch beim Vorlesen erreichbar */
const setBackground = (off) => {
  for (const el of [...$('sheet').parentElement.children, ...document.querySelectorAll('.geist-fab')]) if (!['sheet', 'scrim', 'toast'].includes(el.id)) el.inert = off;
};
export function openSheet(title, body, onClose) {
  if (!$('sheet').classList.contains('open')) sheetOpener = document.activeElement;
  // ein gerade geschlossenes Blatt darf das neue nicht verstecken
  clearTimeout(sheetHideTimer);
  $('sheetTitle').textContent = title;
  const b = $('sheetBody');
  b.textContent = '';
  b.append(body);
  fillIcons(b);
  $('scrim').hidden = false;
  $('sheet').hidden = false;
  requestAnimationFrame(() => { $('sheet').classList.add('open'); $('scrim').classList.add('open'); });
  sheetOnClose = onClose || null;
  $('sheetTitle').focus({ preventScroll: true });
  setBackground(true);
}
export function closeSheet() {
  if ($('sheet').hidden) return false;
  $('sheet').classList.remove('open');
  $('scrim').classList.remove('open');
  sheetHideTimer = setTimeout(() => { $('sheet').hidden = true; $('scrim').hidden = true; }, 220);
  setBackground(false);
  focusBack(sheetOpener);
  sheetOpener = null;
  const cb = sheetOnClose;
  sheetOnClose = null;
  if (cb) cb();
  return true;
}

let toastTimer = null;
export function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  t.classList.add('show');
  clearTimeout(toastTimer);
  // längere Meldungen bleiben länger stehen, damit man sie lesen kann
  toastTimer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => (t.hidden = true), 250); }, Math.min(9000, Math.max(2600, msg.length * 65)));
}

/** Beschriftete Zeile in einer Detail-Liste */
export const row = (label, value) => (value == null || value === '' ? null : h('div', { class: 'dl-row' }, h('dt', { text: label }), h('dd', {}, value)));

/** Kleine Markenzeichen-Grafik (drei Rollen „1 8 0“) */
export function brandMark(size = 'sm') {
  const el = h('span', { class: `brandmark brandmark--${size}`, 'aria-hidden': 'true' });
  ['1', '8', '0'].forEach((c, i) => el.append(h('span', { class: 'bm-roll' + (i === 2 ? ' bm-roll--red' : '') },
    h('span', { class: 'strip' }, ...Array.from({ length: 10 }, (__, n) => h('span', { text: String(n) }))))));
  return el;
}
export function spinBrand(el, digits = ['1', '8', '0'], animate = true) {
  [...el.children].forEach((roll, i) => {
    const strip = roll.firstChild;
    strip.style.transition = animate && !reduceMotion() ? `transform ${800 + i * 220}ms cubic-bezier(.2,.8,.2,1) ${i * 60}ms` : 'none';
    strip.style.transform = `translateY(-${Number(digits[i]) * 10}%)`;
  });
}
