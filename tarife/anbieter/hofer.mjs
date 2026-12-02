// HOFER GRÜNSTROM (Lieferant EP Energie Plus, österreichweit): FIX (12 Monate Festpreis), FAIR (ohne Bindung),
// SPOT (Viertelstunde + fixer Aufschlag). Die Tarifseite liefert ihre Links nur per Skript; die Preisblätter
// haben sprechende Namen: FIX je Monat („fix2612“ = Dezember 2026), FAIR und SPOT mit Versionsnummer.
// Gesucht wird daher nach den zuletzt möglichen Namen; gelesen wird jeweils das neueste vorhandene Blatt.
import { num } from '../lib/text.mjs';
import { validFrom } from '../lib/sheet.mjs';

const BASE = 'https://www.xn--hofer-grnstrom-nsb.at/';
const r2 = (x) => Math.round(x * 100) / 100;

function fixNames(now = new Date()) {
  const out = [];
  for (let k = 0; k < 4; k++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, 1));
    out.push(`preisinformation-fix${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}.pdf`);
  }
  return out;
}

export default {
  id: 'hofer',
  name: 'HOFER GRÜNSTROM',
  web: 'https://www.hofer-grünstrom.at/tarife-zum-geld-sparen',
  areas: null,
  ignoreRobots: true,
  get sources() {
    const names = [...fixNames(), ...[5, 4, 3, 2, 1].map((n) => `preisinformation-fair${n}.pdf`), 'preisinformation-fair.pdf', ...[6, 5, 4, 3, 2, 1].map((n) => `preisinformation-spot${n}.pdf`), 'preisinformation-spot.pdf'];
    return names.map((n) => ({ url: BASE + n, optional: true }));
  },
  parse(pages) {
    const out = [];
    const seen = new Set();
    for (const p of pages) {
      if (!p.pdf) continue;
      const kind = /-fix/i.test(p.url) ? 'fix' : /-fair/i.test(p.url) ? 'fair' : /-spot/i.test(p.url) ? 'spot' : null;
      if (!kind || seen.has(kind)) continue; // Quellen sind nach Aktualität sortiert
      const t = p.text;
      const gp = /([\d,]+)\s*€\/Monat netto/i.exec(t);
      if (!gp) continue;
      const base = { id: kind, name: `HOFER GRÜNSTROM ${kind.toUpperCase()}`, gp: r2(num(gp[1]) * 1.2), eco: true, validFrom: validFrom(t) || undefined, src: p.url };
      if (kind === 'spot') {
        const auf = /\+\s*([\d,]+)\s*Cent\/kWh netto/i.exec(t);
        if (!auf) continue;
        out.push({ ...base, kind: 'dynamic', ct: r2(num(auf[1]) * 1.2), pct: 0, interval: 15 });
      } else {
        const ap = /([\d,]+)\s*Cent\/kWh netto/i.exec(t);
        if (!ap) continue;
        out.push({ ...base, kind: 'fixed', ap: r2(num(ap[1]) * 1.2), bindung: kind === 'fix' ? 12 : 0, note: kind === 'fix' ? '12 Monate Festpreis, danach FAIR' : 'jährlich 20 € HOFER-Gutschein' });
      }
      seen.add(kind);
    }
    return out;
  },
  /** Verlauf FIX: ältere Monatsblätter („fix2511“ …) liegen meist noch auf dem Server */
  async history(fetch, { since = '2024-01-01', pdfToText }) {
    const out = [];
    const start = new Date(`${since}T00:00:00Z`);
    for (let d = new Date(); d >= start; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1))) {
      const name = `preisinformation-fix${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}.pdf`;
      const r = await fetch(BASE + name);
      if (!r.ok || !r.pdf) continue;
      const [t] = this.parse([{ url: BASE + name, pdf: true, text: await pdfToText(r.body) }]);
      if (t) out.push({ ...t, asOf: t.validFrom || `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01` });
    }
    return out;
  },
};
