// PV-Erträge von PVGIS (Gemeinsame Forschungsstelle der EU-Kommission), Stundenwerte eines Jahres für 1 kWp.
// https://re.jrc.ec.europa.eu/api/ – kostenlos, ohne Schlüssel, kein CORS (in der App über nativen HTTP-Zugriff).
// Netzblick schickt nur die Mitte des Bundeslands (aus der Postleitzahl), Dachneigung und Ausrichtung.
import { cacheGet, cachePut } from './cache.js';

export const PVGIS_HOST = 're.jrc.ec.europa.eu';
export const PVGIS_SOURCE = { name: 'PVGIS, Europäische Kommission (JRC)', url: 'https://re.jrc.ec.europa.eu/pvg_tools/de/' };
// Mittel aus vier Jahren mit Satellitendaten (PVGIS 5.3, SARAH-3); ein einzelnes Jahr hat Lücken und Ausreißer
const FIRST_YEAR = 2020;
const LAST_YEAR = 2023;

/** Ungefähre Mitte der Region nach der ersten Ziffer der Postleitzahl (bewusst grob, kein genauer Standort) */
const REGIONS = [
  { re: /^1/, name: 'Wien', lat: 48.21, lon: 16.37 },
  { re: /^7|^242[1-5]$/, name: 'Burgenland', lat: 47.5, lon: 16.5 },
  { re: /^2|^3/, name: 'Niederösterreich', lat: 48.2, lon: 15.6 },
  { re: /^4/, name: 'Oberösterreich', lat: 48.15, lon: 14.0 },
  { re: /^5/, name: 'Salzburg', lat: 47.6, lon: 13.1 },
  { re: /^6[89]/, name: 'Vorarlberg', lat: 47.35, lon: 9.8 },
  { re: /^6/, name: 'Tirol', lat: 47.25, lon: 11.4 },
  { re: /^8/, name: 'Steiermark', lat: 47.1, lon: 15.3 },
  { re: /^9/, name: 'Kärnten', lat: 46.7, lon: 14.0 },
];

export function regionFor(plz) {
  const s = String(plz || '').trim();
  return REGIONS.find((r) => r.re.test(s)) || REGIONS[1];
}
export const REGION_NAMES = REGIONS.map((r) => r.name);
export const regionByName = (name) => REGIONS.find((r) => r.name === name) || REGIONS[1];

/** Ausrichtungen: aspect in PVGIS = Abweichung von Süd (Ost −90, West +90); Ost-West als zwei halbe Felder */
export const ORIENTATIONS = [
  { id: 'S', name: 'Süd', parts: [{ aspect: 0, share: 1 }] },
  { id: 'SO', name: 'Südost', parts: [{ aspect: -45, share: 1 }] },
  { id: 'SW', name: 'Südwest', parts: [{ aspect: 45, share: 1 }] },
  { id: 'OW', name: 'Ost-West', parts: [{ aspect: -90, share: 0.5 }, { aspect: 90, share: 0.5 }] },
  { id: 'O', name: 'Ost', parts: [{ aspect: -90, share: 1 }] },
  { id: 'W', name: 'West', parts: [{ aspect: 90, share: 1 }] },
];

/** Stunde im Jahr (UTC, ohne 29. Februar): 0 … 8759 */
export function hourOfYear(t) {
  let m = t.getUTCMonth(), d = t.getUTCDate();
  if (m === 1 && d === 29) d = 28;
  const doy = Math.round((Date.UTC(2023, m, d) - Date.UTC(2023, 0, 1)) / 86400000);
  return doy * 24 + t.getUTCHours();
}

/**
 * Antwort von PVGIS seriescalc → Array[8760] kWh je kWp und Stunde (UTC), Mittel über alle Jahre der Antwort.
 * Zeit "20230101:0010" = Stunde ab 00:00 UTC; P in W. Einzelne fehlende Stunden (P = 0 zwischen zwei sonnigen)
 * füllt das Mittel der Nachbarn; der 29. Februar bleibt weg.
 */
export function parsePvgis(data) {
  const rows = data && data.outputs && data.outputs.hourly;
  if (!Array.isArray(rows) || rows.length < 8000) throw new Error('PVGIS hat keine Stundenwerte geliefert.');
  const P = rows.map((r) => (r.P == null ? 0 : Math.max(0, +r.P)));
  for (let i = 1; i + 1 < P.length; i++) if (P[i] === 0 && P[i - 1] > 50 && P[i + 1] > 50) P[i] = (P[i - 1] + P[i + 1]) / 2;
  const sum = new Array(8760).fill(0);
  const cnt = new Array(8760).fill(0);
  rows.forEach((r, k) => {
    const m = /^(\d{4})(\d{2})(\d{2}):(\d{2})/.exec(r.time || '');
    if (!m || (m[2] === '02' && m[3] === '29')) return;
    const i = hourOfYear(new Date(Date.UTC(2023, +m[2] - 1, +m[3], +m[4])));
    sum[i] += P[k];
    cnt[i]++;
  });
  return sum.map((v, i) => (cnt[i] ? Math.round(v / cnt[i]) / 1000 : 0)); // W auf ganze Zahlen genügt
}

/** Erzeugung je kWp in der Viertelstunde ab t (Stundenwert gleichmäßig auf vier Viertelstunden) */
export const pvAtFrom = (arr) => (t) => arr[hourOfYear(t)] / 4;

export function pvgisUrl({ lat, lon, angle, aspect, loss = 14 }) {
  const q = { lat, lon, peakpower: 1, loss, angle, aspect, startyear: FIRST_YEAR, endyear: LAST_YEAR, pvcalculation: 1, outputformat: 'json' };
  return `https://${PVGIS_HOST}/api/v5_3/seriescalc?${Object.entries(q).map(([k, v]) => `${k}=${v}`).join('&')}`;
}

/** PVGIS fällt manchmal tagelang aus (zum Beispiel über Weihnachten 2026) und schickt dann eine Hinweisseite statt Daten */
const PVGIS_DOWN = 'Die Sonnendaten kommen von PVGIS, einem Dienst der EU-Kommission. Er ist gerade nicht erreichbar, das kann auch ein paar Tage dauern. Versuch es später noch einmal.';

/**
 * Stundenerträge für Region, Neigung und Ausrichtung laden (ein Jahr bleibt 180 Tage im Gerät).
 * Antwortet PVGIS nicht, gelten ältere Werte vom Gerät weiter. http: platform.http; → Array[8760] kWh je kWp
 */
export async function loadPvYield(http, { region, angle, orientation }) {
  const o = ORIENTATIONS.find((x) => x.id === orientation) || ORIENTATIONS[0];
  const total = new Array(8760).fill(0);
  for (const part of o.parts) {
    const key = `pvgis|${region.lat}|${region.lon}|${angle}|${part.aspect}`;
    const hit = cacheGet(key, 180 * 86400000);
    const known = hit && Array.isArray(hit.value) && hit.value.length === 8760 ? hit.value : null;
    let arr = known && hit.fresh ? known : null;
    if (!arr) {
      try {
        const res = await http({ method: 'GET', url: pvgisUrl({ lat: region.lat, lon: region.lon, angle, aspect: part.aspect }), headers: { Accept: 'application/json' } });
        if (res.status < 400) arr = parsePvgis(typeof res.data === 'string' ? JSON.parse(res.data) : res.data);
      } catch { /* nicht erreichbar oder eine Hinweisseite statt Daten */ }
      if (arr) cachePut(key, arr);
      else if (known) arr = known;
      else throw new Error(PVGIS_DOWN);
    }
    arr.forEach((v, i) => { total[i] += v * part.share; });
  }
  return total;
}

/** Jahresertrag je kWp aus den Stundenwerten */
export const yieldPerKwp = (arr) => arr.reduce((a, b) => a + b, 0);
