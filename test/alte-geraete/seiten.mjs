// Was auf alten Geräten geprüft wird: alle Seiten, und je eine CSV- und eine Excel-Datei zum Importieren
import { xlsx } from '../excel.mjs';

export const PAGES = ['usage', 'power', 'costs', 'savings', 'geist', 'tariff', 'feedin', 'spot', 'billing', 'plants', 'community', 'outage', 'contact', 'account', 'settings', 'info'];
const p2 = (n) => String(n).padStart(2, '0');
const slot = (i) => `${p2(Math.floor((i % 96) / 4))}:${p2((i % 4) * 15)}`;
export const CSV = `Datum;Zeit von;Zeit bis;Verbrauch [kWh]\n${Array.from({ length: 96 * 3 }, (_, i) => `${p2(2 + Math.floor(i / 96))}.11.2026;${slot(i)};${slot(i + 1)};0,${p2(10 + (i % 40))}`).join('\n')}\n`;
const day0 = (Date.UTC(2026, 10, 5) - Date.UTC(1899, 11, 30)) / 86400000;
export const XLSX = Buffer.from(xlsx({
  Werte: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
    + Array.from({ length: 96 * 2 }, (_, i) => `<row r="${i + 2}"><c r="A${i + 2}" s="1"><v>${day0 + i / 96}</v></c><c r="B${i + 2}" s="3"><v>0.${p2(10 + (i % 40))}</v></c></row>`).join(''),
}, { strings: ['<t>Beginn</t>', '<t>Verbrauch (kWh)</t>'] }));

/** Läuft in der App: fertig geladen? */
export function loaded() {
  var text = document.body ? document.body.innerText : '';
  return text.length >= 150 && !/(Lade|Rechne|Hole) .{0,60}…/.test(text);
}

/** Läuft in der App: was auf der Seite nicht stimmt. Als Text eingeschleust, darum ohne Bezug nach außen und in alter Schreibweise. */
export function lookAtPage() {
  var body = document.body, text = body.innerText, bad = [];
  if (text.length < 150) bad.push('fast leer: ' + text.slice(0, 80));
  var over = document.documentElement.scrollWidth - window.innerWidth;
  if (over > 1) bad.push(over + ' px breiter als der Bildschirm');
  // steht etwas über den Rand, das sich nicht zur Seite schieben lässt?
  var W = document.documentElement.clientWidth, cut = [];
  Array.prototype.forEach.call(document.querySelectorAll('button, a, h1, h2, h3, p, b, small, span, td, th, label, li, input, select, dt, dd'), function (e) {
    var k = e.getBoundingClientRect();
    if (k.right <= W + 1 || k.width < 2 || k.height < 2 || cut.length > 3 || e.closest('[hidden], [inert], .nav, .sheet, .toast, .strip, .sr-only') || getComputedStyle(e).visibility === 'hidden') return;
    for (var p = e.parentElement; p && p !== body; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.id !== 'login') return;
    cut.push(e.tagName.toLowerCase() + ' „' + (e.innerText || '').replace(/\s+/g, ' ').slice(0, 40) + '“ um ' + Math.round(k.right - W) + ' px');
  });
  if (cut.length) bad.push('über den Rand: ' + cut.join(', '));
  // Diagramme: jede Zeichenfläche, die zu sehen ist, muss auch etwas zeigen
  Array.prototype.forEach.call(document.querySelectorAll('canvas'), function (c) {
    if (!c.width || !c.height || !c.offsetParent) return;
    var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, any = false;
    for (var i = 3; i < d.length && !any; i += 16) any = d[i] > 0;
    if (!any) bad.push('leeres Diagramm (' + ((c.closest('.panel, .chart') || c).id || c.parentNode.parentNode.className) + ')');
  });
  if (/undefined|NaN|\[object/.test(text)) bad.push('kaputter Text: ' + (/.{0,40}(undefined|NaN|\[object).{0,40}/.exec(text) || [])[0]);
  return bad;
}
