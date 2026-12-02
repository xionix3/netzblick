// Bausteine für Leser: ein Preisblatt (PDF oder Seite) → Tarif.
import { energyPrice, basePrice, validFrom } from './sheet.mjs';

/**
 * Fixpreis-Tarif aus einem Preisblatt: Verbrauchspreis und Grundpreis als netto/brutto-Paar.
 * opts: {name, id, ap/gp-Beschriftungen, eco, note, areas, kind}
 */
export function sheetTariff(page, opts = {}) {
  const ap = energyPrice(page.text, opts.apLabel);
  if (ap == null) return null;
  const gp = basePrice(page.text, opts.gpLabel);
  const t = { name: opts.name, kind: opts.kind || 'fixed', ap, gp: gp ?? 0, src: page.url };
  const vf = validFrom(page.text);
  if (vf) t.validFrom = vf;
  for (const k of ['id', 'eco', 'note', 'areas', 'bindung', 'newCustomers']) if (opts[k] !== undefined) t[k] = opts[k];
  return t;
}

/** erste Seite, deren Adresse oder Linktext passt */
export const pageBy = (pages, re) => pages.find((p) => re.test(p.url) || re.test(p.label || ''));
/** alle passenden Seiten */
export const pagesBy = (pages, re) => pages.filter((p) => re.test(p.url) || re.test(p.label || ''));
