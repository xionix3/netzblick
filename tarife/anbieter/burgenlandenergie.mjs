// Burgenland Energie (BE Vertrieb): Preisblätter auf der Download-Seite, auch archivierte („KEINE Neuvergabe“).
import { sheetTariff } from '../lib/adapter.mjs';
import { validFrom } from '../lib/sheet.mjs';
import { num } from '../lib/text.mjs';

/** Tabellen mit Spalten untereinander: Verbrauchs- und Grundpreis exkl., dann beide inkl. USt (4 Zahlen) */
function columnsGross(text) {
  const nums = [...text.slice(text.search(/Preisübersicht|Energiepreis/i)).matchAll(/\d+,\d+/g)].map((m) => num(m[0]));
  for (let i = 0; i + 3 < nums.length; i++) {
    const [a, b, c, d] = nums.slice(i, i + 4);
    const ok = (n, g) => Math.abs(g - n * 1.2) <= Math.max(0.011, g * 0.003);
    if (a > 3 && ok(a, c) && ok(b, d)) return { ap: c, gp: d };
  }
  return null;
}

export default {
  id: 'burgenlandenergie',
  name: 'Burgenland Energie',
  web: 'https://www.burgenlandenergie.at',
  areas: null,
  sources: [{ url: 'https://www.burgenlandenergie.at/de/allgemein/downloads/', links: /Preisblatt_(Strom|strom)_(Privat_)?Optima|preisblatt_strom_optima/i, max: 40, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      if (!p.pdf || /gas|w(ä|ae)rme_aus|nahw/i.test(p.url)) continue;
      const label = p.label || '';
      const name = (label.split(/\s+-\s+/)[0] || '').replace(/\s+Strom$/i, '').trim() || (/(Optima[^\n·]{0,40})/.exec(p.text) || [])[1];
      if (!name) continue;
      const archived = /KEINE Neuvergabe/i.test(label);
      const floater = /aktiv/i.test(name);
      let t = sheetTariff(p, { name, kind: floater ? 'variable' : 'fixed' });
      if (!t) {
        const c = columnsGross(p.text);
        if (c && c.ap > 3) t = { name, kind: 'fixed', ap: c.ap, gp: c.gp, src: p.url, ...(validFrom(p.text) ? { validFrom: validFrom(p.text) } : {}) };
      }
      if (!t) continue;
      if (/wärme|waerme|zusatztarif/i.test(name + label)) t.note = 'Zusatztarif für einen eigenen Zähler (Heizung, Wärmepumpe)';
      if (archived) {
        // archiviert: Beobachtung zum Gültigkeitsbeginn; „Archiv - 2026-07“ = seit dann nicht mehr angeboten
        const end = /Archiv\s*-\s*(\d{4})-(\d{2})/.exec(label);
        t.asOf = t.validFrom || (end ? `${end[1]}-${end[2]}-01` : null);
        if (!t.asOf) continue;
        t.newCustomers = false;
        if (end) t.ended = `${end[1]}-${end[2]}-01`;
      }
      out.push(t);
    }
    return out;
  },
};
