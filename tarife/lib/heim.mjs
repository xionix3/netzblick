// Manche Lieferanten nehmen von den Rechnern bei GitHub keine Verbindung an, von österreichischen Anschlüssen schon.
// Ihre Preise liest einmal am Tag der Webserver von netzblick.at (tarife/heim.mjs, gleicher offener Absender) und legt
// nur die gelesenen Preise ab, nicht die Seiten. Der tägliche Lauf auf GitHub versucht es immer zuerst selbst und nimmt
// diese Preise nur, wenn gar keine Verbindung zustande kommt. Eine Absage (403, CAPTCHA) gilt überall.
import { politeFetch } from './fetch.mjs';

export const HEIM_URL = 'https://netzblick.at/tarife-heim.json';
const MAX_TAGE = 2;

/** Kam gar keine Verbindung zustande? (Eine Antwort wie 403 zählt nicht dazu) */
export const keineVerbindung = (e) => /UND_ERR_CONNECT_TIMEOUT|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/.test(String((e && e.message) || e));

let geladen = null;
/** Datei von netzblick.at, einmal je Lauf; null, wenn sie nicht zu bekommen ist (beim nächsten Mal wird wieder gefragt) */
export function ladeHeim() {
  geladen = geladen || politeFetch(HEIM_URL, { robots: false, retries: 1 }).then((r) => (r.ok ? JSON.parse(r.text) : null)).catch(() => null)
    .then((d) => { if (!d) geladen = null; return d; });
  return geladen;
}

// Nur bekannte Felder mit der richtigen Art übernehmen. Adresse und Gebiet kommen vom Leser hier, nicht aus der Datei.
const TEXTE = ['id', 'name', 'kind', 'note'];
const ZAHLEN = ['ap', 'gp', 'ct', 'pct', 'interval', 'bindung'];
const TAG = /^\d{4}-\d{2}-\d{2}$/;
function sauber(t, src) {
  const o = { src };
  for (const k of TEXTE) if (t && typeof t[k] === 'string' && t[k]) o[k] = t[k].slice(0, 160);
  for (const k of ZAHLEN) if (t && Number.isFinite(t[k])) o[k] = t[k];
  if (t && t.eco === true) o.eco = true;
  if (t && typeof t.validFrom === 'string' && TAG.test(t.validFrom)) o.validFrom = t.validFrom;
  return o;
}

/** Preise eines Lieferanten aus der Datei → {date, tariffs} oder null, wenn sie fehlen oder älter als zwei Tage sind */
export function heimTarife(data, adapter, today) {
  const e = data && data.suppliers && data.suppliers[adapter.id];
  if (!e || !Array.isArray(e.tariffs) || !TAG.test(e.date || '')) return null;
  const alter = Math.round((Date.parse(today) - Date.parse(e.date)) / 864e5);
  if (!(alter >= 0 && alter <= MAX_TAGE)) return null;
  const s = adapter.sources[0];
  return { date: e.date, tariffs: e.tariffs.slice(0, 40).map((t) => sauber(t, typeof s === 'string' ? s : s.url)) };
}
