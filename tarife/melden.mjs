// Meldung für den Administrator: Welche Lieferanten beim letzten Lauf nicht gelesen wurden oder weniger Tarife
// lieferten als zuvor, jeweils mit den Befehlen zum Nachsehen und Neulesen. Der Workflow macht daraus ein Issue
// (Label „tarife-meldung“), das sich von selbst schließt, sobald alles wieder läuft.
// Aufruf: node tarife/melden.mjs <daten-ordner> <alter-status.json> --out=<ordner> [--only=id,id] [--lauf=url]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { loadAdapters } from './crawl.mjs';

const REPO = process.env.GITHUB_REPOSITORY || 'xionix3/netzblick';
const read = async (f, fallback) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return fallback; } };
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function sourcesOf(a) {
  let list = [];
  try { list = a.sources || []; } catch { list = []; }
  return list.map((s) => (typeof s === 'string' ? s : s.url)).filter(Boolean);
}

/** → [{id, name, kind: 'fehler'|'weniger'|'verworfen'|'veraltet', text, urls, lastOk}] */
export function findProblems(status, old, store, adapters, { only = null, skip = null, maxAge = 3 } = {}) {
  const out = [];
  const byId = new Map(adapters.map((a) => [a.id, a]));
  for (const [id, s] of Object.entries(status.suppliers || {})) {
    if ((only && !only.has(id)) || (skip && skip.has(id))) continue;
    const a = byId.get(id) || { id, name: id };
    const base = { id, name: a.name || id, urls: sourcesOf(a), lastOk: store?.suppliers?.[id]?.lastOk || null };
    const prev = old?.suppliers?.[id];
    if (!s.ok) out.push({ ...base, kind: 'fehler', text: s.error || 'unbekannter Fehler' });
    else if (prev && prev.ok && prev.tariffs > s.tariffs) out.push({ ...base, kind: 'weniger', text: `${s.tariffs} statt ${prev.tariffs} Tarife erkannt` });
    else if (s.problems && s.problems.length) out.push({ ...base, kind: 'verworfen', text: `${s.problems.length} Tarif(e) verworfen: ${s.problems.join('; ').slice(0, 300)}` });
  }
  // Lieferanten mit Werten aus einem Import (Seite sperrt automatische Abrufe): melden, wenn der Import alt ist
  for (const a of adapters) {
    let imported = null;
    try { imported = a.imported; } catch { imported = null; }
    if (!imported || (only && !only.has(a.id)) || daysBetween(imported, status.date) <= 35) continue;
    out.push({ id: a.id, name: a.name, urls: [a.web], lastOk: imported, kind: 'veraltet', text: `Werte aus dem Import vom ${imported}; die Seite sperrt automatische Abrufe, bitte im Browser neu ablesen (tarife/import/${a.id}.json)` });
  }
  // Lieferanten, die im Lauf gar nicht vorkamen, aber schon lange nicht mehr erfolgreich waren
  if (!only && store) {
    for (const [id, sup] of Object.entries(store.suppliers || {})) {
      if (status.suppliers?.[id] || !byId.has(id) || !sup.lastOk) continue;
      if (daysBetween(sup.lastOk, status.date) > maxAge) out.push({ id, name: sup.name, urls: sourcesOf(byId.get(id)), lastOk: sup.lastOk, kind: 'veraltet', text: `seit ${sup.lastOk} nicht mehr gelesen` });
    }
  }
  return out;
}

export function report(problems, { date, lauf = null, partial = false } = {}) {
  const head = partial
    ? `## Reparatur-Lauf ${date}`
    : `## Tarif-Crawler: ${problems.length} Lieferant${problems.length === 1 ? '' : 'en'} ${problems.length === 1 ? 'braucht' : 'brauchen'} Hilfe (Lauf ${date})`;
  const lines = [`<!-- tarife-meldung ids: ${problems.map((p) => p.id).sort().join(',')} -->`, head, ''];
  if (lauf) lines.push(`Protokoll des Laufs: ${lauf}`, '');
  if (!problems.length) lines.push(partial ? 'Alle neu gelesenen Lieferanten laufen.' : 'Alle Lieferanten laufen.');
  const label = { fehler: 'Fehler', weniger: 'Weniger Tarife', verworfen: 'Teilweise verworfen', veraltet: 'Veraltet' };
  for (const p of problems) {
    const urls = p.urls.slice(0, 6).join(' ');
    lines.push(`### ${p.name} (\`${p.id}\`)`, '', `**${label[p.kind]}:** ${p.text}`, '');
    if (p.lastOk) lines.push(`Zuletzt erfolgreich gelesen: ${p.lastOk}. Bis zur Reparatur zeigt die App die zuletzt gelesenen Preise.`, '');
    lines.push('Seiten roh ansehen (Text steht im Protokoll unter „Erkunden“), danach nur diesen Lieferanten neu lesen:', '', '```sh',
      `gh workflow run tarife-probe.yml -R ${REPO} -f urls="${urls}" -f seiten=1 -f optionen="ROBOTS=0 FULL=1 DEPTH=1 LINKS=1"`,
      `gh workflow run tarife.yml -R ${REPO} -f nur=${p.id}`, '```', '',
      'Oder an Claude:', '', '```', `Tarif-Leser ${p.id} reparieren. ${label[p.kind]}: ${p.text.slice(0, 200)}${lauf ? ` Lauf: ${lauf}` : ''}`, '```', '');
  }
  return lines.join('\n');
}

async function main() {
  const [dir, oldFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
  const only = opt.only ? new Set(opt.only.split(',').filter(Boolean)) : null;
  const status = await read(join(dir, 'status.json'), { suppliers: {} });
  const old = await read(oldFile, { suppliers: {} });
  const store = await read(join(dir, 'store.json'), null);
  const skip = opt.skip ? new Set(opt.skip.split(',').filter(Boolean)) : null;
  const problems = findProblems(status, old, store, await loadAdapters(), { only, skip });
  const out = opt.out || 'meldung';
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'body.md'), report(problems, { date: status.date, lauf: opt.lauf || null, partial: !!only }));
  await writeFile(join(out, 'ids.txt'), problems.map((p) => p.id).sort().join(','));
  await writeFile(join(out, 'anzahl.txt'), String(problems.length));
  console.log(`${problems.length} Meldung(en)${problems.length ? `: ${problems.map((p) => p.id).join(', ')}` : ''}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
