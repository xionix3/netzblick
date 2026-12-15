// Berichte direkt an das Projekt senden: Aufbau eines Portals („Portal erkunden“) oder einer nicht gelesenen Datei.
// Die Berichte enthalten keine Messwerte, Zählpunktnummern, Namen oder Zugangsdaten. Gesendet wird nur, wenn man
// im Bericht selbst auf „Senden“ tippt. Die Gegenstelle legt den Bericht in einem privaten Ablageort des Projekts ab.

/** Adresse der Gegenstelle. Leer: der Knopf zum direkten Senden erscheint nicht (dann E-Mail, Teilen, Kopieren). */
export const REPORT_ENDPOINT = 'https://netzblick-berichte.patrick-schloegl.workers.dev/bericht';

export function reportEndpoint() {
  // für die Tests im Browser lässt sich die Adresse setzen ('' = keine Gegenstelle); sie geht dann vor,
  // damit kein Test die echte Gegenstelle erreicht
  if (typeof window !== 'undefined' && typeof window.__nbReportEndpoint === 'string') return window.__nbReportEndpoint;
  return REPORT_ENDPOINT;
}

/** → {ok: true, id} oder {ok: false, error} ; kind: 'portal' | 'datei' */
export async function uploadReport({ kind, operator, portal = '', version, text }, fetchFn = fetch) {
  const url = reportEndpoint();
  if (!url) return { ok: false, error: 'no-endpoint' };
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, operator, portal, version, text }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.ok ? { ok: true, id: data.id || '' } : { ok: false, error: data.error || `http-${res.status}` };
  } catch {
    return { ok: false, error: 'network' };
  }
}
