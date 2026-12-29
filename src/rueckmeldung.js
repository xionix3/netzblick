// Rückfrage nach dem ersten Einlesen: Stimmen die Werte? „Im Portal holen“, der Datei-Import und die Schnittstelle von
// Salzburg Netz sind gebaut, ohne dass das Projekt bei diesen Netzbetreibern einen Zugang hat. Die Antworten zeigen, wo es klappt.
// Gesendet wird nur auf Tippen und nur, was answerText() zusammensetzt: feste Angaben, kein freier Text, keine Messwerte,
// keine Zählpunktnummer und kein Dateiname. Den Versand macht berichte.js.

export const WAYS = { portal: 'Im Portal geholt', datei: 'Datei ausgewählt', api: 'Schnittstelle' };

/** Auswahl, wenn etwas nicht passt. Fester Wortlaut, damit nichts Persönliches in die Antwort gerät. */
export const WRONG_VALUES = ['Es fehlen Werte', 'Die Werte sind zu hoch oder zu niedrig', 'Datum oder Uhrzeit stimmt nicht', 'Verbrauch und Einspeisung sind vertauscht', 'Etwas anderes'];
export const NOTHING_CAME_WHY = ['Die Anmeldung geht nicht', 'Das Herunterladen geht nicht', 'Ich finde die Datei im Portal nicht', 'Das Portal bleibt leer', 'Etwas anderes'];
export const NO_WINDOW = 'Das Fenster geht nicht auf';

const ASK_DAYS = 21; // so lange steht die Frage auf der Übersicht, wenn niemand antwortet

/** Art einer Datei: nur Endung und Raster, nie der Name */
export function fileKind(name = '', grid = '') {
  const ext = (/\.(csv|txt|xlsx|xls|xml|json)$/i.exec(String(name)) || [])[1];
  return [ext ? ext.toUpperCase() : 'andere Endung', grid].filter(Boolean).join(', ');
}

/** Rechnername eines Portals, ohne Pfad und ohne alles, was dahinter steht */
export function portalHost(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

/**
 * Nach dem Einlesen vormerken → true, wenn gefragt werden soll. Einmal je Netzbetreiber; nach einem „Nein“ fragt eine
 * neuere Version noch einmal, dann kann es behoben sein. Beim angebundenen Netz Burgenland ist alles geprüft.
 */
export function planAsk(settings, { operator, way, file = '', portal = '', version, now = Date.now() }) {
  const before = (settings.asked || {})[operator.id];
  if (operator.ready || (before && (before.answer !== 'nein' || before.version === version))) return false;
  settings.ask = { id: operator.id, way, file, portal, at: now };
  return true;
}

/** Die offene Frage zum gewählten Netzbetreiber oder null */
export function pendingAsk(settings, operator, now = Date.now()) {
  const a = settings.ask;
  if (!a || a.id !== operator.id || !WAYS[a.way] || !(now - a.at < ASK_DAYS * 864e5)) return null;
  return a;
}

/** Frage erledigt: answer 'ja', 'nein' oder 'zu' (nicht fragen) */
export function closeAsk(settings, answer, version) {
  if (!settings.ask) return;
  settings.asked = { ...(settings.asked || {}), [settings.ask.id]: { answer, version } };
  delete settings.ask;
}

/** Der ganze Text, der gesendet wird. In der vierten Zeile steht die Kennung, an der die Gegenstelle Berichte erkennt. */
export function answerText({ reason = null, operator, way, portal = '', file = '', version, device }) {
  return [
    `Rückmeldung: ${reason || 'Die Werte stimmen'}`,
    `Netzbetreiber: ${operator.name}`,
    `Weg: ${WAYS[way]}${portal ? ` (${portal})` : ''}`,
    `Netzblick: Aufbau der Datei: ${way === 'api' ? 'keine, Schnittstelle' : file || 'keine angekommen'}`,
    `Version: ${version}, ${device}`,
  ].join('\n');
}
