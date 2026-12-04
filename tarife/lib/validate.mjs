// Plausibilitätsprüfung: verworfen wird, was nicht nach einem Haushaltstarif aussieht
// (falsche Einheit erwischt, Netto statt Brutto, Gewerbetarif …). Lieber ein Tarif weniger als ein falscher.

const between = (x, a, b) => x == null || (x >= a && x <= b);

export function validate(list, adapter) {
  const tariffs = [];
  const problems = [];
  const names = new Set();
  for (const t of list || []) {
    const why = [];
    if (!t || !t.name) { problems.push('Tarif ohne Namen'); continue; }
    if (!['fixed', 'dynamic', 'variable', 'zones'].includes(t.kind)) why.push(`Art „${t.kind}“`);
    if (t.kind === 'zones') {
      const n = Array.isArray(t.zones) ? t.zones.length : 0;
      if (n < 2 || n > 4) why.push('Preiszonen fehlen');
      else {
        if (t.zones.some((z) => !z || !z.name || !(z.ct >= 3 && z.ct <= 90))) why.push(`Zonenpreise ${t.zones.map((z) => z && z.ct).join('/')} ct`);
        for (const key of ['map', 'mapWe']) {
          if (key === 'mapWe' && t[key] == null) continue;
          const m = String(t[key] || '');
          if (m.length !== 24 || [...m].some((c) => !(c >= '0' && Number(c) < n))) why.push(`Stunden der Zonen (${key})`);
          else if (key === 'map' && !t.mapWe && t.zones.some((_, i) => !m.includes(String(i)))) why.push('Zone ohne Stunde');
        }
      }
    }
    if (t.kind === 'fixed' || t.kind === 'variable') {
      if (t.ap == null) why.push('kein Arbeitspreis');
      if (!between(t.ap, 3, 90)) why.push(`Arbeitspreis ${t.ap} ct`);
    }
    if (t.kind === 'dynamic') {
      if (t.ct == null && t.pct == null) why.push('kein Aufschlag');
      if (!between(t.ct, -1, 15)) why.push(`Aufschlag ${t.ct} ct`);
      if (!between(t.pct, 0, 50)) why.push(`Aufschlag ${t.pct} %`);
      if (t.interval != null && ![15, 60].includes(t.interval)) why.push(`Intervall ${t.interval}`);
    }
    if (!between(t.gp, 0, 40)) why.push(`Grundgebühr ${t.gp} €/Monat`);
    if (!between(t.bonus, 0, 1000)) why.push(`Bonus ${t.bonus}`);
    if (t.ap1 != null && !(t.ap1 > 0 && (t.ap == null || t.ap1 < t.ap))) why.push(`Preis 1. Jahr ${t.ap1}`);
    if (!between(t.rabatt1, 0, 100)) why.push(`Rabatt 1. Jahr ${t.rabatt1}`);
    if (!between(t.rabattKwh, 0, 1e6)) why.push(`Rabatt bis ${t.rabattKwh} kWh`);
    if (!between(t.gratisTage, 0, 366)) why.push(`Gratistage ${t.gratisTage}`);
    const key = `${t.id || t.name}|${t.asOf || ''}`;
    if (names.has(key)) why.push('doppelt');
    if (why.length) { problems.push(`${t.name}: ${why.join(', ')}`); continue; }
    names.add(key);
    tariffs.push(t);
  }
  return { tariffs, problems, adapter: adapter && adapter.id };
}
