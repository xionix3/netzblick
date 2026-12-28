// Ratgeber: Hinweise aus deinen eigenen Daten, wo sich etwas lohnt – Tarifwechsel, auslaufender Neukundenpreis,
// Grundlast, Leistungsspitzen, dynamischer Tarif, PV. Gerechnet wird auf dem Gerät, ohne Dienst im Netz.
// Dosierbar: Stufe (aus, nur Wichtiges, normal, alles) und Benachrichtigungen mit Mindestabstand.
import { num, euro, dateNum } from './format.js';

export const LEVELS = [['aus', 'Aus'], ['wichtig', 'Nur Wichtiges'], ['normal', 'Normal'], ['alles', 'Alles']];
const MIN_PRIO = { aus: 99, wichtig: 3, normal: 2, alles: 1 };
/** Mindestabstand zwischen zwei Benachrichtigungen in Tagen */
export const NOTIFY_GAP = { wichtig: 30, normal: 7, alles: 3 };
const DAY = 864e5;

export function prefsOf(settings) {
  return { level: 'normal', notify: true, dismissed: {}, notified: {}, lastNotify: 0, ...((settings && settings.ratgeber) || {}) };
}

const round10 = (x) => Math.round(x / 10) * 10;

/** Weniger Tage auf ein Jahr hochzurechnen, wäre geraten (kurze Exportdatei, neuer Zähler) */
export const YEAR_FROM = 28;
export const BASE_FROM = 7;
export const enoughForYear = (f) => f.days == null || f.days >= YEAR_FROM;
export const enoughForBase = (f) => f.baseDays == null || f.baseDays >= BASE_FROM;

/**
 * Fakten → Hinweise [{id, key, prio 1–3, title, text, page, euro}]. key ändert sich, wenn sich der Inhalt wesentlich
 * ändert (dann zählt ein ausgeblendeter Hinweis wieder als neu).
 */
export function buildTips(f, now = new Date()) {
  const tips = [];
  const mine = enoughForYear(f) ? f.yearCost : null;
  // Neukundenpreis läuft aus
  if (f.firstYearEnd) {
    const days = Math.round((f.firstYearEnd - now) / DAY);
    if (days >= 0 && days <= 60) {
      tips.push({ id: 'rabatt', key: `rabatt:${dateNum(f.firstYearEnd)}`, prio: 3, page: 'savings',
        title: `Dein Neukundenpreis endet am ${dateNum(f.firstYearEnd)}`,
        text: `Danach zahlst du ${num(f.regularAp, 2)} statt ${num(f.firstYearAp, 2)} Cent pro kWh. Jetzt ist ein guter Zeitpunkt, die Tarife zu vergleichen.` });
    }
  }
  // Tarifwechsel
  if (mine != null && f.best) {
    const save = mine - f.best.total;
    if (save >= 40) {
      tips.push({ id: 'tarif', key: `tarif:${f.best.id}:${round10(save)}`, prio: save >= 150 ? 3 : save >= 70 ? 2 : 1, page: 'savings', euro: save,
        title: `Tarifwechsel spart rund ${euro(round10(save))} im Jahr`,
        text: `${f.best.name} kostet dich mit deinem Verbrauch ${f.best.later ? 'im ersten Jahr ' : ''}etwa ${euro(f.best.total)}, dein Tarif ${euro(mine)}.${f.best.later ? ` Ab dem zweiten Jahr ${euro(f.best.later)}.` : ''}` });
    }
  }
  // Dynamischer Tarif (nur, wenn der günstigste Tarif nicht schon dynamisch ist)
  if (mine != null && f.bestDynamic && !f.isDynamic && !(f.best && f.best.id === f.bestDynamic.id)) {
    const save = mine - f.bestDynamic.total;
    if (save >= 60) {
      tips.push({ id: 'dynamisch', key: `dynamisch:${round10(save)}`, prio: save >= 150 ? 2 : 1, page: 'savings', euro: save,
        title: 'Ein dynamischer Tarif könnte sich lohnen',
        text: `Mit Börsenpreisen hättest du in den letzten 12 Monaten rund ${euro(round10(save))} weniger gezahlt (${f.bestDynamic.name}). Je mehr du in günstige Stunden verlegst, desto mehr.` });
    }
  }
  // Grundlast
  if (f.baseW != null && f.baseW >= 150 && f.priceCt && enoughForBase(f)) {
    const kwhYear = (f.baseW / 1000) * 8760;
    const cost = ((f.baseGridKwh != null ? f.baseGridKwh : kwhYear) * f.priceCt) / 100; // mit PV kostet nur, was aus dem Netz kommt
    tips.push({ id: 'grundlast', key: `grundlast:${Math.round(f.baseW / 25) * 25}`, prio: f.baseW >= 300 ? 2 : 1, page: 'savings', euro: cost,
      title: `${num(f.baseW, 0)} W laufen rund um die Uhr`,
      text: `Das sind etwa ${num(kwhYear, 0)} kWh${f.baseGridKwh != null ? `, davon ${num(f.baseGridKwh, 0)} kWh aus dem Netz,` : ''} und ${euro(cost)} im Jahr. Üblich sind 50 bis 150 W. Alte Kühl- und Gefriergeräte, Pumpen, Server und Geräte im Bereitschaftsbetrieb sind häufige Ursachen.` });
  }
  // Leistungsspitzen vor dem Leistungspreis
  if (f.peak && f.peak.powerSince && f.peak.maxKw > f.peak.limitKw) {
    const months = (f.peak.powerSince - now) / (30 * DAY);
    if (months > -12 && months <= 24) {
      tips.push({ id: 'spitzen', key: `spitzen:${Math.round(f.peak.maxKw)}`, prio: 2, page: 'power',
        title: months > 0 ? `Ab ${dateNum(f.peak.powerSince)} kostet Leistung extra` : 'Deine Spitzen kosten Leistungspreis',
        text: `Deine höchste Viertelstunde lag bei ${num(f.peak.maxKw, 1)} kW, ${num(f.peak.over, 0)}-mal über ${num(f.peak.limitKw, 0)} kW. Große Verbraucher wie E-Auto, Herd und Wärmepumpe nicht gleichzeitig laufen lassen.` });
    }
  }
  // PV
  if (f.hasPv === false) {
    tips.push({ id: 'pv', key: 'pv', prio: 1, page: 'pv', title: 'Lohnt sich eine PV-Anlage?',
      text: 'Der PV-Rechner rechnet mit deinem echten Verbrauch und der Sonne an deinem Ort, auch mit Speicher.' });
  }
  return tips;
}

/** Ab so vielen Tagen gelten importierte Werte als alt */
export const IMPORT_OLD = 14;

/**
 * Hinweis bei importierten Dateien, wenn die neuesten Werte schon länger her sind. inside: Netzblick kann das Portal selbst
 * öffnen. Der Schlüssel hängt am letzten Wert: Nach dem nächsten Import kommt der Hinweis erst wieder, wenn der alt ist.
 */
export function importTip({ last, operator, inside }, now = new Date()) {
  if (!last || now - last < IMPORT_OLD * DAY) return null;
  return { id: 'werte', key: `werte:${dateNum(last)}`, prio: 2, page: 'settings', section: 'settings-import', label: inside ? 'Im Portal holen' : 'Zum Import',
    title: `Deine neuesten Werte sind vom ${dateNum(last)}`,
    text: inside ? `Hol dir, was seither dazugekommen ist: Melde dich im Portal von ${operator} an und lade die Datei herunter, Netzblick übernimmt sie.`
      : `Was seither dazugekommen ist, holst du mit einer neuen Datei aus dem Portal von ${operator}.` };
}

/** Was gerade zu zeigen ist (Stufe, ausgeblendet), wichtigste zuerst */
export function visibleTips(tips, prefs, now = Date.now()) {
  const min = MIN_PRIO[prefs.level] ?? 2;
  return tips
    .filter((t) => t.prio >= min && prefs.dismissed[t.id] !== t.key)
    .sort((a, b) => b.prio - a.prio || (b.euro || 0) - (a.euro || 0));
}

/** Der Hinweis für eine Benachrichtigung, oder null (aus, zu früh seit der letzten, schon gemeldet) */
export function notifyPick(tips, prefs, now = Date.now()) {
  if (!prefs.notify || prefs.level === 'aus') return null;
  if (now - (prefs.lastNotify || 0) < (NOTIFY_GAP[prefs.level] || 7) * DAY) return null;
  return visibleTips(tips, prefs, now).find((t) => t.prio >= Math.max(2, MIN_PRIO[prefs.level]) && prefs.notified[t.id] !== t.key) || null;
}
