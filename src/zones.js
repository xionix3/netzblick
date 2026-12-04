// Tarife mit Preiszonen nach Uhrzeit, z. B. smartTIMES (Off-Peak, Shoulder, Peak) oder Tag-/Nachttarife.
//   zones: [{ name, ct }]   Zonen mit Preis in Cent pro kWh (brutto)
//   map:   24 Zeichen       je Stunde des Tages (0–23 Uhr) die Zone als Ziffer, z. B. '1100…'
//   mapWe: 24 Zeichen       optional: andere Zeiten am Samstag und Sonntag
// Mit Viertelstundenwerten rechnet Netzblick jede Viertelstunde mit dem Preis ihrer Zone,
// mit Tageswerten mit dem Mittel über die Stunden des Tages.

export const ZONE_NAMES = { 2: ['Niedertarif', 'Hochtarif'], 3: ['Off-Peak', 'Shoulder', 'Peak'] };
// Vorbelegung: Nacht 22–6 Uhr günstig; drei Zonen wie smartTIMES 2026
export const DEFAULT_MAPS = { 2: '000000111111111111111100', 3: '110011222100000012222211' };

const num = (x) => (x != null && x !== '' && isFinite(x) ? Number(x) : null);

export const validMap = (map, n) => typeof map === 'string' && map.length === 24 && [...map].every((c) => c >= '0' && Number(c) < n);

/** Gespeicherter Tarif → { zones: [{name, ct}], map, mapWe } oder null, wenn etwas fehlt */
export function normalizeZones(t) {
  if (!t || !Array.isArray(t.zones) || t.zones.length < 2 || t.zones.length > 4) return null;
  const zones = t.zones.map((z, i) => ({ name: String((z && z.name) || `Zone ${i + 1}`), ct: num(z && z.ct) }));
  if (zones.some((z) => z.ct == null) || !validMap(t.map, zones.length)) return null;
  const out = { zones, map: t.map };
  if (validMap(t.mapWe, zones.length) && t.mapWe !== t.map) out.mapWe = t.mapWe;
  return out;
}

const mapFor = (z, t) => (z.mapWe && (t.getDay() === 0 || t.getDay() === 6) ? z.mapWe : z.map);
/** Zone (Index) zu einem Zeitpunkt */
export const zoneIndexAt = (z, t) => Number(mapFor(z, t)[t.getHours()]);
/** Preis (Cent pro kWh brutto) zu einem Zeitpunkt */
export const zoneCtAt = (z, t) => z.zones[zoneIndexAt(z, t)].ct;

const meanOf = (z, map) => [...map].reduce((a, c) => a + z.zones[Number(c)].ct, 0) / 24;
/** Mittlerer Preis über die Stunden (ohne Viertelstundenwerte): Wochentage und Wochenende gewichtet */
export function zoneMeanCt(z) {
  const wd = meanOf(z, z.map);
  return z.mapWe ? (wd * 5 + meanOf(z, z.mapWe) * 2) / 7 : wd;
}

/** Zeiträume einer Zone im Tag: [[von, bis), …] in vollen Stunden */
export function zoneRanges(map, i) {
  const out = [];
  for (let hr = 0; hr < 24; hr++) {
    if (Number(map[hr]) !== i) continue;
    const last = out[out.length - 1];
    if (last && last[1] === hr) last[1] = hr + 1; else out.push([hr, hr + 1]);
  }
  return out;
}

const hh = (x) => String(x).padStart(2, '0');
/** „02–04 und 10–16 Uhr“ */
export function rangesText(map, i) {
  const r = zoneRanges(map, i).map(([a, b]) => `${hh(a)}–${hh(b)}`);
  if (!r.length) return 'keine Stunde';
  return `${r.length > 1 ? `${r.slice(0, -1).join(', ')} und ${r[r.length - 1]}` : r[0]} Uhr`;
}

/** Stunden je Zone am Tag */
export const zoneHourCount = (map, i) => [...map].filter((c) => Number(c) === i).length;

/** Ende der laufenden Zone: nächste volle Stunde mit anderer Zone (höchstens 24 Stunden voraus) */
export function zoneEnd(z, t) {
  const cur = zoneIndexAt(z, t);
  const d = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours());
  for (let k = 1; k <= 24; k++) {
    const x = new Date(d.getTime() + k * 3600000);
    if (zoneIndexAt(z, x) !== cur) return x;
  }
  return null;
}

/** Kurzbeschreibung: „Off-Peak 30,01 / Shoulder 34,51 / Peak 42,01 ct“ */
export const zonesPriceText = (zones, fmt) => `${zones.map((z) => `${z.name} ${fmt(z.ct, 2)}`).join(' / ')} ct`;
