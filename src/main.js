// Netzblick – App-Steuerung: Start, Anmeldung, Menü, Verbrauchsansicht
import './alt.js';
import { PortalApi, ApiError } from './api.js';
import { KundenportalApi, extractTokens } from './kundenportal.js';
import {
  DataStore, meterPointsFrom, meterLabel, compactId, firstDataDate, loadView, mergeSum, applyFilters, filtersActive, hourFilterActive,
  DEFAULT_FILTERS, bucketAxis, seriesOnAxis, computeStats, likeForLikeCut, sharedDays, forecast, dailyProfile, carpet, weekdayAverages,
  monthsByYear, dailyTotals, STATUS_LABEL, splitByDayPart, splitByWeekpart, splitByMeter, normalizeSelection,
} from './model.js';
import { makePeriod, shiftPeriod, periodTitle, periodShortName, daysBetween, addDays, startOfDay } from './time.js';
import { num, kwh, kw, watt, euro, pct, dateLong, dateTime, dateShort, dateNum, time, isoDate, WEEKDAYS_SHORT, MONTHS_LONG, MONTHS_SHORT } from './format.js';
import * as charts from './charts.js';
import { icons } from './icons.js';
import { http, secure, loadSettings, saveSettings, shareCsv, onBack, onResume, setSystemBars, openExternal, isDesktop, isNative, isIOS, deviceInfo, shareFile, scoutAvailable, scoutRun, scoutStop, portalFiles, portalClose, sendReport, updater, updateWidget, configureWidget, scheduleReminder, askNotifications } from './platform.js';
import { latestRelease, isNewer, dueForCheck, RELEASES_PAGE } from './update.js';
import { demoHttp } from './demo.js';
import { cacheClear } from './cache.js';
import { applyTextSize } from './schrift.js';
import { $, h, icon, fillIcons, reduceMotion, setCounter, countUp, openSheet, focusBack, closeSheet, toast, brandMark, spinBrand } from './ui.js';
import { peakStats, validWindow, NIGHT } from './analysis.js';
import { useDemoCatalog, loadCatalog, zoneSourceOf } from './catalog.js';
import * as savings from './savings.js';
import * as ratgeber from './ratgeber.js';
import * as helfer from './helfer.js';
import * as chat from './chat.js';
import { geist } from './geist.js';
import * as ki from './ki.js';
import * as pages from './pages.js';
import { renderSpotPage } from './spotpage.js';
import { parseBillingPeriod } from './kundenportal.js';
import { meterCost, sumCosts, supplierFor, pricePeriods, supplierTimeline, tariffClassOf, projectCost, anyDynamic, setZoneSource, needsZoneCatalog } from './costs.js';
import { SpotStore, spotSource } from './spot.js';
import { STAND, TARIFF_CALCULATOR, POWER_TARIFF, POWER_YEAR, GRID, DYNAMIC_PROVIDERS, DONATE, setGridArea } from './netzdaten.js';
import { OPERATORS, SMALL_OPERATORS, FUTURE_SOURCES, SHARED_PORTALS, currentOperator, operatorChosen, operatorById, chosenOperator, operatorForMeter, exportHow, quarterHint, portalAddress } from './netzbetreiber.js';
import { readFile, formatReport } from './dateiimport.js';
import { ImportStore, importHttp, deviceBackend } from './importquelle.js';
import { SalzburgApi, syncSalzburg, syncDue, cleanCustomer, cleanKey, cleanMeter, SB_PORTAL } from './salzburg.js';
import { SCOUT_SCRIPT, buildScoutReport, portalName } from './erkundung.js';
import { reportEndpoint, uploadReport } from './berichte.js';
import { WRONG_VALUES, NOTHING_CAME_WHY, NO_WINDOW, planAsk, pendingAsk, closeAsk, answerText, fileKind, portalHost } from './rueckmeldung.js';
import { feedinRevenue, feedinNeedsSpot, feedinNeedsMarket, feedinPeriods } from './feedin.js';
import { loadFeedinMarket } from './feedin-page.js';
import { costParts, costTotal, costTable, costNotes } from './costview.js';

// Web-Vorschau (ohne native Schicht): nur Demo-Daten möglich, da der Browser die Portal-API blockiert
const PREVIEW = (document.querySelector('meta[name="netzblick-mode"]') || {}).content === 'demo-preview';
/* global __APP_VERSION__ */
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
/* global __STORE__ */
// Adress-Parameter (?demo, ?period …) sind für Web-Vorschau und Tests. Pakete für die Stores von Apple werten sie nicht aus.
const PARAMS = new URLSearchParams(typeof __STORE__ !== 'undefined' && __STORE__ ? '' : location.search);

/* ================================================================ Zustand */
let tourPage = null; // Rundgang mit dem Geist: Seite, deren Erklärung gerade zum ersten Mal zu sehen ist
const state = {
  api: null,
  store: null,
  demo: false,
  imported: false, // Werte liegen auf dem Gerät: aus Dateien oder über eine offizielle Schnittstelle geholt
  auto: null, // 'salzburg', wenn Netzblick die Werte über die offizielle Schnittstelle des Netzbetreibers holt
  autoCreds: null, // Kundennummer und API-Schlüssel (nur im Speicher, wenn nicht „Verbunden bleiben“)
  autoError: null,
  accounts: [],
  mps: [],
  selected: [],
  flow: 'consumption',
  period: makePeriod('month', new Date()),
  filters: JSON.parse(JSON.stringify(DEFAULT_FILTERS)),
  settings: loadSettings(),
  view: null,
  loading: false,
  loadSeq: 0,
  error: null,
  readings: new Map(),
  page: 'usage',
  kp: null,
  kpCreds: null, // eigene Kundenportal-Zugangsdaten (nur im Speicher, wenn nicht „angemeldet bleiben“)
  kpData: null,
  kpError: null,
  kpPromise: null,
};
// Zeitraum, mit dem die App von selbst beginnt (siehe refresh); wer selbst einen wählt, bekommt genau den
state.startPeriod = state.period;
if (!state.settings.chartTypes) state.settings.chartTypes = {};

/* ================================================================ Thema */
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const isDark = () => state.settings.theme === 'dark' || (state.settings.theme !== 'light' && darkQuery.matches);
function applyTheme() {
  const t = state.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  setSystemBars(isDark());
  syncThemeSeg();
  if (state.view) renderAll();
  if (state.page !== 'usage') renderPage();
}
darkQuery.addEventListener?.('change', applyTheme);
const THEMES = [['system', 'themeAuto', 'Wie System'], ['light', 'sun', 'Hell'], ['dark', 'moon', 'Dunkel']];
/** Hell, Dunkel oder wie das System: drei Symbole im Menü */
function themeSeg() {
  return h('div', { class: 'seg seg--small seg--icons theme-seg', role: 'group', 'aria-label': 'Darstellung' }, ...THEMES.map(([id, ic, label]) => h('button', {
    type: 'button', 'data-theme-btn': id, 'aria-label': label, title: label,
    onclick: () => { state.settings.theme = id; saveSettings(state.settings); applyTheme(); },
  }, icon(ic))));
}
function syncThemeSeg() {
  const cur = state.settings.theme === 'light' || state.settings.theme === 'dark' ? state.settings.theme : 'system';
  document.querySelectorAll('[data-theme-btn]').forEach((b) => { const on = b.dataset.themeBtn === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
}

/* ================================================================ Marken-Intro */
const intro = { started: 0, minMs: 0 };
function startIntro() {
  const mark = brandMark('xl');
  $('bootMark').append(mark);
  spinBrand(mark, ['0', '0', '0'], false);
  const skip = PARAMS.has('demo') || reduceMotion();
  intro.started = performance.now();
  intro.minMs = skip ? 0 : 1250;
  if (skip) { spinBrand(mark, ['1', '8', '0'], false); $('boot').classList.add('play', 'instant'); return; }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    $('boot').classList.add('play');
    spinBrand(mark, ['1', '8', '0']);
  }));
}
function hideBoot() {
  const boot = $('boot');
  if (boot.hidden || boot.dataset.leaving) return;
  boot.dataset.leaving = '1';
  const wait = Math.max(0, intro.minMs - (performance.now() - intro.started));
  setTimeout(() => {
    boot.classList.add('out');
    setTimeout(() => { boot.hidden = true; }, reduceMotion() ? 0 : 320);
  }, wait);
}

/* ================================================================ Anmeldung */
function showLogin(message) {
  hideBoot();
  closeNav();
  $('dash').hidden = true;
  $('login').hidden = false;
  if (!$('loginMark').firstChild) {
    const m = brandMark('lg');
    $('loginMark').append(m);
    spinBrand(m, ['1', '8', '0'], false);
  }
  if (PREVIEW) {
    // Vorschau: keine Eingabefelder für Zugangsdaten, nur der Demo-Einstieg
    $('loginForm').querySelectorAll('.field, .switch, #loginBtn, .kp-extra').forEach((el) => { el.hidden = true; });
    message = 'Web-Vorschau mit Beispieldaten. Die Anmeldung mit deinem Netz-Burgenland-Zugang gibt es in der Android-App.';
    $('loginError').classList.add('is-info');
  }
  const err = $('loginError');
  if (message) { err.textContent = message; err.hidden = false; } else err.hidden = true;
  // Wer noch keinen Netzbetreiber gewählt hat, sieht zuerst die Auswahl
  const chosen = operatorById(state.settings.operator);
  if (!message && !operatorChosen(state.settings)) showOperatorPicker();
  else if (chosen && chosen.api && !PREVIEW) showApiForm(chosen, message);
  else if (chosen && !chosen.ready && !PREVIEW) showImportBox(chosen, message);
  else showLoginForm();
}

/* ---- Netzbetreiber: angebundene farbig, die anderen grau mit „kommt später“ */
function showOperatorPicker() {
  const msg = $('opMsg');
  msg.hidden = true;
  // ready: direkte Anmeldung. api: offizielle Schnittstelle mit eigenem Schlüssel. Alle anderen Netzbetreiber: vorerst über
  // eine Datei aus ihrem Portal. why: gar nicht möglich.
  const item = (o, why) => {
    const ready = !!o.ready;
    const api = !!o.api && !PREVIEW;
    const file = !ready && !api && !why && !PREVIEW;
    const open = ready || api || file;
    const btn = h('button', {
      type: 'button',
      class: `op ${ready || api ? 'op--ready' : file ? 'op--file' : 'op--soon'}${(ready || api) && state.settings.operator === o.id ? ' is-on' : ''}`,
      'aria-disabled': open ? null : 'true',
      'aria-describedby': open ? null : 'opMsg',
    }, h('span', { class: 'op-name', text: o.name }), h('span', { class: 'op-area', text: o.area }), h('span', { class: 'op-state', text: ready ? 'Anmelden' : api ? 'Mit Schlüssel (Beta)' : file ? (hasWindow() ? 'Aus dem Portal' : 'Mit Datei') : 'kommt später' }));
    btn.addEventListener('click', () => {
      if (!open) {
        msg.textContent = why || `${o.name} ist noch nicht angebunden. Netzblick funktioniert derzeit mit Netz Burgenland.`;
        msg.hidden = false;
        btn.closest('li').append(msg); // direkt unter dem angetippten Eintrag
        return;
      }
      state.settings.operator = o.id;
      saveSettings(state.settings);
      if (api) { showApiForm(o); return; }
      if (file) { showImportBox(o); return; }
      showLoginForm();
      $('user').focus();
    });
    return h('li', {}, btn);
  };
  $('opList').replaceChildren(...OPERATORS.map((o) => item(o)));
  // rund 110 kleine Netzbetreiber: aufklappbar, mit Suche nach Name oder Bundesland
  const small = SMALL_OPERATORS.map((o) => ({ o, key: `${o.name} ${o.area}`.toLowerCase(), li: item(o) }));
  const filter = () => {
    const q = $('opSearch').value.trim().toLowerCase();
    $('opSmall').replaceChildren(...small.filter((x) => !q || x.key.includes(q)).map((x) => x.li));
  };
  $('opSearch').oninput = filter;
  filter();
  $('opMore').querySelector('summary').textContent = `Stadtwerke und kleine Netzbetreiber (${SMALL_OPERATORS.length})`;
  $('opFuture').replaceChildren(...FUTURE_SOURCES.map((x) => item(x, `${x.name}: ${x.why}. Netzblick bekommt dafür später eine eigene Anbindung.`)));
  $('opPick').hidden = false;
  $('loginForm').hidden = true;
  $('impBox').hidden = true;
  $('apiForm').hidden = true;
  $('loginFine').hidden = false;
  $('loginLead').textContent = 'Deine Smart-Meter-Daten, übersichtlich auf Handy, Tablet und Computer.';
}

function showLoginForm() {
  const o = currentOperator(state.settings);
  $('opName').textContent = o.name;
  $('loginLead').textContent = `Deine Smart-Meter-Daten von ${o.name}, übersichtlich auf Handy, Tablet und Computer.`;
  $('loginFine').textContent = `Inoffizielle App von geister-it, nicht von ${o.name} und keine App einer Behörde. Deine Zugangsdaten gehen ausschließlich an die Portale von ${o.name}.`;
  $('opPick').hidden = true;
  $('impBox').hidden = true;
  $('apiForm').hidden = true;
  $('loginFine').hidden = false;
  $('loginForm').hidden = false;
}

/* ---- Datei-Import: für Netzbetreiber, bei denen sich Netzblick noch nicht selbst anmelden kann */
const PROJECT_MAIL = 'info@netzblick.at';
let importStore = null;
let importLeftover = null;
async function getImportStore() {
  if (!importStore) importStore = await new ImportStore(deviceBackend()).open();
  return importStore;
}

const IMPORT_WHY = {
  pdf: 'Das ist ein PDF. Netzblick braucht die Verbrauchswerte als CSV- oder Excel-Datei. Im Portal heißt das meist „Export“ oder „Download“.',
  locked: 'Diese Datei ist mit einem Kennwort geschützt. Öffne sie, speichere sie ohne Kennwort und wähle sie noch einmal.',
  unreadable: 'Netzblick kann diese Datei nicht öffnen. Lade sie im Portal noch einmal herunter, am besten als CSV oder Excel.',
  'too-coarse': 'Die Datei enthält Monats- oder Jahreswerte. Wähle beim Herunterladen Viertelstundenwerte oder Tageswerte.',
  'no-times': 'In der Datei stehen viele Werte je Tag, aber keine Uhrzeiten. Wähle im Portal ein anderes Format oder hilf mit und schick uns den Aufbau.',
  empty: 'Die Datei ist leer. Vielleicht gibt es für den gewählten Zeitraum noch keine Werte: Wähle im Portal einen anderen.',
};

/** Dateien lesen und auswerten → [{name, ok, reason, text, result}], ein ZIP ergibt einen Eintrag je Datei darin */
async function readImportFiles(files) {
  const out = [];
  for (const f of files) {
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      await new Promise((r) => setTimeout(r, 30)); // erst „Datei wird gelesen …“ zeigen, große Dateien brauchen ein paar Sekunden
      out.push(...readFile(f.name, buf));
    } catch (e) {
      console.error(e);
      out.push({ name: f.name, ok: false, reason: 'unreadable' });
    }
  }
  return out;
}

const gridName = (sec) => (sec === 900 ? 'Viertelstundenwerte' : sec === 1800 ? 'Halbstundenwerte' : sec === 3600 ? 'Stundenwerte' : 'Tageswerte');

/** Kurz, was in einer Datei gefunden wurde */
function importSummary(result) {
  const i = result.info;
  const feed = result.meters.some((m) => m.flows.feedin);
  const use = result.meters.some((m) => m.flows.consumption);
  const what = use && feed ? 'Verbrauch und Einspeisung' : feed ? 'Einspeisung' : 'Verbrauch';
  const [from, to] = [i.from, i.to - 1].map((t) => dateNum(new Date(t)));
  return `${num(i.count, 0)} ${gridName(i.interval)} (${what}) ${from === to ? `vom ${from}` : `von ${from} bis ${to}`}`;
}

/** Meldung nach dem Import: Was wurde gelesen, was war neu, was ging nicht? */
function importToast({ files, failed, added, changed, switched }) {
  const grid = switched ? ` Laut Zählpunktnummer ist ${switched.name} der Netzbetreiber, gerechnet wird mit den Netzpreisen von dort.` : '';
  const bad = failed.length ? ` ${failed.length === 1 ? 'Eine Datei konnte' : `${failed.length} Dateien konnten`} nicht gelesen werden, siehe Einstellungen.` : '';
  if (!added) return toast(`${changed ? `${num(changed, 0)} vorhandene Werte wurden ersetzt.` : 'Diese Werte waren schon importiert.'}${bad}`);
  toast(`${files.length === 1 ? `Gelesen: ${importSummary(files[0].result)}.` : `${files.length} Dateien gelesen, ${num(added, 0)} neue Werte.`}${grid}${bad}`);
}

/** Knopf „Direkt senden“ für einen Bericht; null, solange keine Gegenstelle eingerichtet ist */
function directSendButton({ kind, operator, portal = '', text, cls = 'btn btn--primary scout-send', onDone = null }) {
  if (!reportEndpoint()) return null;
  const label = 'An Netzblick senden';
  const b = h('button', { class: cls, type: 'button' }, label);
  b.addEventListener('click', async () => {
    if (b.dataset.sent) return;
    b.disabled = true;
    b.textContent = 'Wird gesendet …';
    const res = await uploadReport({ kind, operator: operator ? operator.name : '', portal, version: APP_VERSION, text });
    b.disabled = false;
    if (res.ok) {
      b.dataset.sent = '1';
      b.textContent = 'Gesendet. Danke!';
      toast('Der Bericht ist angekommen. Danke fürs Mithelfen!');
      if (onDone) onDone();
    } else {
      b.textContent = label;
      toast(res.error === 'network' ? 'Keine Verbindung. Versuch es später noch einmal oder nimm E-Mail.' : 'Senden ging nicht. Nimm bitte E-Mail oder „Teilen“.');
    }
  });
  return b;
}

/** Bericht über den Aufbau einer nicht gelesenen Datei: erst ansehen, dann selbst senden */
function importReportBox(file, operator) {
  const report = formatReport(file.text || '', file.result || { ok: false, reason: file.reason }, { name: file.name, lines: 10 });
  return structureBox({
    intro: 'Hilf mit, dass Netzblick diese Datei lesen lernt: Schick uns ihren Aufbau. Das ist alles, was gesendet wird. Buchstaben und Ziffern sind ersetzt, es sind keine Messwerte, keine Zählpunktnummer und kein Name dabei.',
    text: `Netzbetreiber: ${operator ? operator.name : 'unbekannt'}\nNetzblick ${APP_VERSION}\n${report}`,
    subject: `Netzblick: Aufbau einer Exportdatei (${operator ? operator.name : 'Netzbetreiber unbekannt'})`,
    filename: 'netzblick-datei-aufbau.txt', title: 'Aufbau der Datei', kind: 'datei', operator,
  });
}

/** Kasten mit einem Bericht über den Aufbau (ohne Inhalte) und den Wegen, ihn zu schicken */
function structureBox({ intro, text, subject, filename, title, kind, operator, portal = '' }) {
  const box = h('div', { class: 'imp-help' },
    h('p', { text: intro }),
    h('pre', { class: 'imp-report', tabindex: '0', text }),
    h('div', { class: 'btn-row' },
      directSendButton({ kind, operator, portal, text, cls: 'btn btn--small btn--primary' }),
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => openExternal(`mailto:${PROJECT_MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.slice(0, 1800))}`) }, icon('mail'), 'Per E-Mail senden'),
      isNative ? h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => shareFile(filename, text, 'text/plain;charset=utf-8', title).catch(() => toast('Teilen ging nicht. Nimm „Kopieren“.')) }, 'Teilen') : null,
      h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Kopiert'); } catch { toast('Kopieren ging nicht. Markiere den Text und kopiere ihn von Hand.'); } } }, 'Kopieren')));
  fillIcons(box);
  return box;
}

/**
 * Gewählte Dateien übernehmen. meterId: Zähler für Dateien ohne Zählpunktnummer (null = neuer Zähler)
 * → {added, changed, files: [gelesene], failed: [nicht gelesene], switched: Netzbetreiber, wenn er sich dadurch geändert hat}
 */
async function takeImportFiles(files, operator, { meterId } = {}) {
  const store = await getImportStore();
  const read = await readImportFiles(files);
  let added = 0, changed = 0;
  let target = meterId !== undefined ? meterId : (store.meta.meters[0] || {}).id || null;
  for (const f of read.filter((x) => x.ok)) {
    const r = await store.add(f.result, { meterId: target, operator: operator ? operator.id : null });
    added += r.added;
    changed += r.changed;
    if (!target) target = r.meters[0]; // mehrere Dateien ohne Zählpunktnummer gehören zum selben Zähler
  }
  // Die Netzpreise hängen am Netzbetreiber, und den verrät die Zählpunktnummer: Gehören alle Zähler zu einem anderen, gilt der
  const owners = new Set(store.meta.meters.map((m) => (operatorForMeter(m.id) || {}).id));
  const moved = owners.size === 1 && operatorById([...owners][0]);
  const switched = moved && moved.id !== chosenOperator(state.settings).id ? moved : null;
  if (switched) { state.settings.operator = switched.id; saveSettings(state.settings); }
  return { added, changed, switched, files: read.filter((x) => x.ok), failed: read.filter((x) => !x.ok) };
}

/* ---- Datei direkt im Portal holen (Beta): Man meldet sich in einem eigenen Fenster im Portal an und lädt dort herunter,
   die Datei kommt gleich in Netzblick an. Für Tests im Browser lässt sich das Fenster durch window.__nbTestPortal ersetzen. */
const hasWindow = () => scoutAvailable || typeof window.__nbTestPortal === 'function';
/** Adresse des Portals. Von kleinen Netzbetreibern kennt Netzblick sie nicht, dort trägt man sie selbst ein. */
const portalOf = (o) => o.portal || (state.settings.portals || {})[o.id] || null;
const canFetch = (o) => hasWindow() && !!portalOf(o);
function savePortal(o, url) {
  const all = { ...(state.settings.portals || {}) };
  if (url) all[o.id] = url; else delete all[o.id];
  state.settings.portals = all;
  saveSettings(state.settings);
}
const ADDRESS_WHY = 'Trag die Adresse ein, unter der du dich dort sonst im Browser anmeldest, zum Beispiel kundenportal.beispiel.at';

/** Fenster öffnen, warten, bis es zu ist → übernommene Dateien, brauchbar wie jene aus einem Dateidialog */
async function fetchFromPortal(o) {
  const list = h('p', { class: 'scout-note', role: 'status', text: 'Noch keine Datei angekommen.' });
  const how = exportHow(o);
  if (isDesktop) {
    // am Desktop liegt das Portal in einem zweiten Fenster, hier steht, wie es weitergeht
    openSheet('Datei im Portal holen', h('div', { class: 'whatsnew scout' },
      h('p', { text: `Das Portal von ${o.name} ist in einem eigenen Fenster offen. Melde dich dort an und lade deine Werte herunter. Netzblick übernimmt die Datei von selbst, sie landet nicht im Ordner für Downloads.` }),
      how ? h('p', { text: how }) : null,
      list,
      h('p', { class: 'hint', text: 'Bleibt das Fenster leer, ist das Portal gerade nicht erreichbar. Versuch es dann später noch einmal.' }),
      h('div', { class: 'sheet-actions' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: () => portalClose() }, 'Fertig'))));
  }
  try {
    const files = await (window.__nbTestPortal || portalFiles)({
      url: portalOf(o),
      // am Handy steht der Weg zur Datei in der Leiste über dem Portal, dort sieht man die Anleitung sonst nicht mehr
      title: isDesktop ? `${o.name}: anmelden und Datei herunterladen` : how ? `Anmelden, dann: ${how}` : 'Anmelden und Datei herunterladen',
      done: 'Fertig',
      texts: {
        got: 'Dateien übernommen: {n}. Lade noch eine herunter oder tippe auf „Fertig“.',
        busy: 'Datei wird übernommen …',
        fail: 'Diese Datei ließ sich nicht übernehmen.',
      },
      onFile: ({ name, ok, count }) => { list.textContent = ok ? `Übernommen: ${name}. ${count > 1 ? `${count} Dateien. ` : ''}Lade noch eine herunter oder klick auf „Fertig“.` : `„${name}“ ließ sich nicht übernehmen.`; },
    });
    return files.map((f) => ({ name: f.name, arrayBuffer: async () => f.data }));
  } finally {
    if (isDesktop) closeSheet();
  }
}
const NOTHING_CAME = 'Es ist keine Datei angekommen. Klappt die Anmeldung oder das Herunterladen in diesem Fenster nicht, öffne das Portal im Browser und wähle die Datei hier aus.';
const NO_WINDOW_TEXT = 'Das Fenster für das Portal ließ sich nicht öffnen.';

/** Knöpfe, wenn im Fenster des Portals nichts angekommen ist: anders versuchen oder sagen, woran es lag */
const portalTrouble = (o, reason = null) => h('div', { class: 'btn-row' },
  h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => openExternal(portalOf(o)) }, 'Portal im Browser öffnen'),
  reportEndpoint() ? h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => openAnswer({ operator: o, way: 'portal', portal: portalHost(portalOf(o)) }, { options: reason ? [reason, ...NOTHING_CAME_WHY] : NOTHING_CAME_WHY, reason }) }, 'Problem melden') : null);

/* ---- Rückfrage nach dem Einlesen: Stimmen die Werte? Einmal je Netzbetreiber, gesendet wird nur auf Tippen (rueckmeldung.js) */
function askAfterImport(way, res = null, o = null) {
  const first = res && res.files[0];
  const planned = planAsk(state.settings, {
    operator: chosenOperator(state.settings), way, version: APP_VERSION,
    file: first ? fileKind(first.name, gridName(first.result.info.interval)) : '',
    portal: way === 'portal' ? portalHost(portalOf(o)) : '',
  });
  if (planned) saveSettings(state.settings);
}

const sendAnswer = (about, reason = null) => uploadReport({
  kind: about.way === 'datei' ? 'datei' : 'portal', operator: about.operator.name, portal: `Rückmeldung ${about.operator.name}`, version: APP_VERSION,
  text: answerText({ ...about, reason, version: APP_VERSION, device: deviceInfo() }),
});
const answerFailed = (res) => toast(res.error === 'network' ? 'Keine Verbindung. Versuch es später noch einmal.' : 'Senden ging gerade nicht. Versuch es später noch einmal.');

/** Auf der Übersicht, bei den Werten: Passt es? */
function askNotice() {
  const o = chosenOperator(state.settings);
  const a = state.imported && reportEndpoint() ? pendingAsk(state.settings, o) : null;
  if (!a) return null;
  const about = { operator: o, way: a.way, portal: a.portal, file: a.file };
  const done = (answer) => { closeAsk(state.settings, answer, APP_VERSION); saveSettings(state.settings); renderHeroNotices(); };
  const where = a.way === 'api' ? 'Serviceportal' : 'Portal';
  const yes = h('button', { class: 'btn btn--small btn--primary', type: 'button' }, 'Ja, passt');
  yes.addEventListener('click', async () => {
    yes.disabled = true;
    yes.textContent = 'Wird gesendet …';
    const res = await sendAnswer(about);
    if (res.ok) { done('ja'); toast(`Danke! Das hilft allen bei ${o.name}.`); return; }
    yes.disabled = false;
    yes.textContent = 'Ja, passt';
    answerFailed(res);
  });
  return h('div', { class: 'notice' }, icon('check'),
    h('div', { class: 'notice-text' }, h('b', { text: 'Stimmen die Werte?' }),
      h('span', { text: `Wir haben bei ${o.name} selbst keinen Zugang. Vergleich einen Tag mit dem ${where} und sag uns, ob alles passt.` }),
      h('span', { class: 'hint', text: `Gesendet werden nur Netzbetreiber, ${a.way === 'portal' ? 'Adresse des Portals, ' : ''}${a.way === 'api' ? '' : 'Art der Datei, '}Version und Art des Geräts. Keine Messwerte.` })),
    h('div', { class: 'notice-actions' }, yes,
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => openAnswer(about, { options: WRONG_VALUES, onSent: () => done('nein') }) }, 'Nein'),
      h('button', { class: 'btn btn--small btn--quiet', type: 'button', onclick: () => done('zu') }, 'Nicht fragen')));
}

/** Was passt nicht? Feste Auswahl, darunter steht der ganze Text, der gesendet wird. onSent: erledigt, auch wenn man lieber eine E-Mail schreibt */
function openAnswer(about, { options, reason = null, onSent = null }) {
  const pre = h('pre', { class: 'imp-report' });
  const send = h('button', { class: 'btn btn--primary', type: 'button' }, 'Senden');
  const picks = h('div', { class: 'scout-picks', role: 'group', 'aria-label': 'Was passt nicht?' });
  const show = () => {
    for (const b of picks.children) { const on = b.textContent === reason; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    pre.textContent = answerText({ ...about, reason: reason || '…', version: APP_VERSION, device: deviceInfo() });
    send.disabled = !reason;
  };
  for (const text of options) picks.append(h('button', { class: 'scout-pick', type: 'button', onclick: () => { reason = text; show(); } }, text));
  send.addEventListener('click', async () => {
    send.disabled = true;
    send.textContent = 'Wird gesendet …';
    const res = await sendAnswer(about, reason);
    if (!res.ok) { send.disabled = false; send.textContent = 'Senden'; answerFailed(res); return; }
    closeSheet();
    if (onSent) onSent();
    toast('Danke! Wir schauen uns das an.');
  });
  show();
  openSheet('Was passt nicht?', h('div', { class: 'whatsnew feedback' },
    h('p', { text: 'Such aus, was am besten passt.' }),
    picks,
    h('p', { class: 'hint', text: 'Das ist alles, was gesendet wird:' }),
    pre,
    h('p', { class: 'hint', text: 'Willst du es genauer beschreiben oder eine Antwort bekommen? Dann schreib uns lieber eine E-Mail.' }),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { if (onSent) onSent(); openFeedback(); } }, icon('mail'), 'Per E-Mail'),
      send)));
}

/* ---- Am Computer lassen sich Dateien auch ins Fenster ziehen */
let boxDrop = null, panelDrop = null; // nimmt Dateien an: Importseite vor dem Start, Einstellungen danach
function dropTarget() {
  if (!$('sheet').hidden) return null;
  if ($('dash').hidden) return $('login').hidden || $('impBox').hidden ? null : boxDrop;
  if (!state.imported || state.auto) return null;
  return (files) => { openSettings('settings-import'); if (panelDrop) panelDrop(files); };
}
function listenForDrops() {
  const files = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const show = (on) => document.body.classList.toggle('is-dropping', on);
  addEventListener('dragover', (e) => {
    if (!files(e)) return;
    e.preventDefault();
    const to = dropTarget();
    e.dataTransfer.dropEffect = to ? 'copy' : 'none';
    show(!!to);
  });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) show(false); });
  addEventListener('drop', (e) => {
    if (!files(e)) return;
    e.preventDefault(); // sonst würde das Fenster die Datei öffnen
    show(false);
    const to = dropTarget(), list = [...e.dataTransfer.files];
    if (to && list.length) to(list);
  });
}

function importFailText(f) {
  return IMPORT_WHY[f.reason] || 'In dieser Datei hat Netzblick keine Verbrauchswerte erkannt.';
}

function showImportBox(o, message) {
  $('impName').textContent = o.name;
  $('loginLead').textContent = 'Deine Smart-Meter-Daten, übersichtlich auf Handy, Tablet und Computer.';
  $('impLead').textContent = `Netzblick liest die Datei mit deinen Verbrauchswerten, die es im Portal von ${o.name} zum Herunterladen gibt. Neuere Werte holst du mit einer weiteren Datei.`;
  const how = exportHow(o) || 'Dort die Verbrauchswerte als CSV oder Excel herunterladen. Das heißt meist „Export“ oder „Download“. Am besten Viertelstundenwerte.';
  const inside = hasWindow();
  $('impTitle').textContent = inside ? 'Werte aus dem Portal holen' : 'Mit einer Datei aus dem Portal starten';
  $('impAddress').value = (state.settings.portals || {})[o.id] || '';
  $('impAddressBox').hidden = !inside || !!o.portal;
  $('impSteps').replaceChildren(...(inside ? [
    h('li', { text: `${o.portal ? 'Auf „Im Portal holen“ tippen' : 'Unten die Adresse des Portals eintragen, auf „Im Portal holen“ tippen'} und dich bei ${o.name} anmelden. Die Anmeldung geht direkt dorthin, Netzblick liest dein Passwort nicht.` }),
    h('li', { text: how }),
    h('li', { text: `${isDesktop ? 'Das Fenster wieder schließen.' : 'Auf „Fertig“ tippen.'} Netzblick übernimmt, was du heruntergeladen hast. Je länger der Zeitraum, desto mehr lässt sich auswerten.` }),
  ] : [
    h('li', {}, o.portal ? h('button', { class: 'link-btn', type: 'button', onclick: () => openExternal(o.portal) }, `Im Portal von ${o.name} anmelden`) : `Im Portal von ${o.name} anmelden.`),
    h('li', { text: how }),
    h('li', { text: 'Die Datei hier auswählen. Mehrere gehen auch auf einmal. Je länger der Zeitraum, desto mehr kann Netzblick auswerten.' }),
  ]));
  $('impPortal').hidden = !inside;
  $('impPick').className = `btn ${inside ? 'btn--ghost' : 'btn--primary'}`;
  $('impPick').textContent = inside ? 'Datei auswählen, die schon da ist' : 'Datei auswählen';
  const msg = $('impMsg');
  msg.replaceChildren();
  msg.hidden = true;
  if (message) { msg.append(h('p', { class: 'form-error', text: message })); msg.hidden = false; }
  if (o.api) {
    $('impJoin').textContent = 'Lieber mit API-Schlüssel verbinden (Beta)';
    $('impJoin').onclick = () => showApiForm(o);
  } else {
    $('impJoin').textContent = canScout() ? `Hilf mit, dass sich Netzblick direkt bei ${o.name} anmelden kann: Portal erkunden` : `Du hast einen Zugang bei ${o.name} und willst beim Testen der direkten Anmeldung helfen? Schreib uns.`;
    $('impJoin').onclick = () => canScout() ? openScout(o) : openExternal(`mailto:${PROJECT_MAIL}?subject=${encodeURIComponent(`Netzblick: Ich helfe beim Testen (${o.name})`)}&body=${encodeURIComponent(`Ich habe einen Zugang bei ${o.name} und helfe beim Testen der direkten Anmeldung in Netzblick.`)}`);
  }
  const say = (text) => { msg.append(h('p', { class: 'form-error', text })); msg.hidden = false; };
  const use = async (files, btn) => {
    const label = [...btn.childNodes];
    btn.disabled = true;
    btn.textContent = 'Datei wird gelesen …';
    msg.replaceChildren();
    msg.hidden = true;
    try {
      const res = await takeImportFiles(files, o);
      if (res.files.length) {
        if (res.failed.length) importLeftover = res.failed;
        askAfterImport(btn === $('impPortal') ? 'portal' : 'datei', res, o);
        await startImport();
        importToast(res);
        return;
      }
      for (const f of res.failed) {
        msg.append(h('p', { class: 'form-error', text: `${res.failed.length > 1 ? `${f.name}: ` : ''}${importFailText(f)}` }));
        if (f.text) msg.append(importReportBox(f, o));
      }
      msg.hidden = false;
    } catch (e) {
      console.error(e);
      say('Die Datei konnte nicht gelesen werden. Versuch es noch einmal.');
    } finally {
      btn.disabled = false;
      btn.replaceChildren(...label);
    }
  };
  boxDrop = (files) => { if (!$('impPick').disabled) use(files, $('impPick')); };
  $('impFine').textContent = isDesktop ? 'Du kannst die Datei auch in dieses Fenster ziehen. Sie bleibt auf deinem Gerät. Netzblick lädt sie nirgends hoch.' : 'Die Datei bleibt auf deinem Gerät. Netzblick lädt sie nirgends hoch.';
  $('impPick').onclick = () => $('impFile').click();
  $('impFile').onchange = () => {
    const files = [...$('impFile').files];
    $('impFile').value = '';
    if (files.length) use(files, $('impPick'));
  };
  $('impPortal').onclick = async () => {
    msg.replaceChildren();
    msg.hidden = true;
    if (!o.portal) {
      const url = portalAddress($('impAddress').value);
      if (!url) { say(ADDRESS_WHY); $('impAddress').focus(); return; }
      savePortal(o, url);
      $('impAddress').value = url;
    }
    $('impPortal').disabled = true;
    try {
      const files = await fetchFromPortal(o);
      if (files.length) await use(files, $('impPortal'));
      else {
        say(NOTHING_CAME);
        msg.append(portalTrouble(o));
      }
    } catch (e) {
      console.error(e);
      say(NO_WINDOW_TEXT);
      msg.append(portalTrouble(o, NO_WINDOW));
    } finally {
      $('impPortal').disabled = false;
    }
  };
  $('opPick').hidden = true;
  $('loginForm').hidden = true;
  $('apiForm').hidden = true;
  $('loginFine').hidden = true;
  $('impBox').hidden = false;
}

/* ---- Offizielle Schnittstelle des Netzbetreibers (Salzburg Netz, Beta): Kundennummer und API-Schlüssel statt Passwort.
   Die geholten Werte liegen wie importierte Dateien auf dem Gerät; neue kommen beim Öffnen von selbst dazu. */
const apiOperator = () => OPERATORS.find((o) => o.api === 'salzburg');

function apiReportBox(api) {
  const o = apiOperator();
  return structureBox({
    intro: 'Hilf mit, dass Netzblick diese Antwort lesen lernt: Schick uns ihren Aufbau. Das ist alles, was gesendet wird. Kundennummer, Schlüssel, Zählpunktnummer und Messwerte sind nicht dabei.',
    text: `Netzbetreiber: ${o.name}\n${api.report(APP_VERSION)}`,
    subject: `Netzblick: Aufbau der Schnittstelle (${o.name})`,
    filename: 'netzblick-schnittstelle-aufbau.txt', title: 'Aufbau der Schnittstelle', kind: 'portal', operator: o, portal: 'api.salzburgnetz.at',
  });
}

function showApiForm(o, message) {
  $('apiName').textContent = o.name;
  $('loginLead').textContent = 'Deine Smart-Meter-Daten, übersichtlich auf Handy, Tablet und Computer.';
  $('apiLead').textContent = `${o.name} gibt deine Werte über eine offizielle Schnittstelle heraus. Den Schlüssel dafür erstellst du selbst im Serviceportal. Dein Passwort braucht Netzblick nicht.`;
  $('apiSteps').replaceChildren(
    h('li', {}, h('button', { class: 'link-btn', type: 'button', onclick: () => openExternal(SB_PORTAL) }, `Im Serviceportal von ${o.name} anmelden`)),
    h('li', { text: 'Unten links dein Kundenkonto öffnen und „Mein Benutzerkonto“ wählen.' }),
    h('li', { text: 'Bei „API Schlüssel“ einen Namen und die Gültigkeit angeben (höchstens zwei Jahre) und auf „Schlüssel erstellen“ tippen.' }),
    h('li', { text: 'Den Schlüssel mit dem Symbol daneben kopieren und hier einfügen.' }));
  $('loginFine').textContent = `Inoffizielle App von geister-it, nicht von ${o.name} und keine App einer Behörde. Kundennummer und Schlüssel gehen ausschließlich an ${o.name}, die Messwerte bleiben auf diesem Gerät.`;
  $('apiMsg').hidden = true;
  $('apiMsg').replaceChildren();
  $('apiError').textContent = message || '';
  $('apiError').hidden = !message;
  $('apiMeterField').hidden = true;
  $('opPick').hidden = true;
  $('loginForm').hidden = true;
  $('impBox').hidden = true;
  $('loginFine').hidden = false;
  $('apiForm').hidden = false;
}

/** Formular „Mit API-Schlüssel verbinden“ absenden: Zählpunkte und das letzte Jahr holen, den Rest danach im Hintergrund */
async function connectApi() {
  const o = apiOperator();
  const err = $('apiError'), msg = $('apiMsg'), btn = $('apiBtn');
  const stop = (text, field, box = null) => {
    err.textContent = text;
    err.hidden = false;
    if (box) { msg.replaceChildren(box); msg.hidden = false; }
    if (field) $(field).focus();
  };
  err.hidden = true;
  msg.hidden = true;
  msg.replaceChildren();
  const creds = { customer: cleanCustomer($('apiCustomer').value), key: cleanKey($('apiKey').value) };
  if (!/^\d{8}$/.test(creds.customer)) { stop(`Die Kundennummer von ${o.name} hat 8 Stellen. Du findest sie im Serviceportal.`, 'apiCustomer'); return; }
  if (!creds.key) { stop('Füge den API-Schlüssel ein, den du im Serviceportal erstellt hast.', 'apiKey'); return; }
  const typed = $('apiMeterField').hidden ? null : cleanMeter($('apiMeter').value);
  if (!$('apiMeterField').hidden && !typed) { stop('Die Zählpunktnummer hat 33 Stellen und beginnt mit AT.', 'apiMeter'); return; }
  btn.disabled = true;
  btn.textContent = 'Verbinden …';
  const api = new SalzburgApi(http, creds);
  try {
    const meters = typed ? [typed] : await api.meters();
    if (!meters.length) {
      $('apiMeterField').hidden = false;
      stop(`${o.name} hat zu dieser Kundennummer keinen Zählpunkt genannt. Prüfe die Kundennummer oder trag deine Zählpunktnummer ein.`, 'apiMeter');
      return;
    }
    // erst in einen leeren Speicher holen und dann übernehmen: geht etwas schief, bleibt alles beim Alten
    const fresh = new ImportStore();
    const got = await syncSalzburg(fresh, api, { meters, back: 4, onStep: ({ from }) => { btn.textContent = `Werte geholt bis ${MONTHS_LONG[from.getMonth()]} ${from.getFullYear()} …`; } });
    if (got.empty) {
      stop(`Die Verbindung klappt, aber für das letzte halbe Jahr gibt es keine Werte. Schalte im Serviceportal von ${o.name} die Viertelstundenwerte ein. Die ersten Werte kommen meist am nächsten Tag.`);
      return;
    }
    if ($('apiForm').hidden) return; // in der Zwischenzeit etwas anderes gewählt
    const store = await getImportStore();
    await store.adopt(fresh);
    await keepApiCreds(creds, $('apiRemember').checked);
    state.settings.operator = o.id;
    saveSettings(state.settings);
    $('apiKey').value = '';
    askAfterImport('api');
    await startImport();
    if (!got.done) syncAuto({ rest: true });
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    stop(e instanceof ApiError ? e.message : 'Das hat nicht geklappt. Versuch es noch einmal.', e.code === 'KEY_INVALID' ? 'apiKey' : e.code === 'FORBIDDEN' ? 'apiCustomer' : null, e.code === 'FORMAT' ? apiReportBox(api) : null);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Verbinden';
  }
}

/** Zugangsdaten merken: verschlüsselt auf dem Gerät, ohne „Verbunden bleiben“ nur bis zum Beenden */
async function keepApiCreds(creds, stay) {
  state.autoCreds = creds;
  if (stay) delete state.settings.apiOnce; else state.settings.apiOnce = true;
  saveSettings(state.settings);
  for (const [k, v] of [['sbCustomer', creds.customer], ['sbKey', creds.key]]) await (stay ? secure.set(k, v) : secure.remove(k)).catch(() => {});
}

async function apiCreds() {
  if (state.autoCreds) return state.autoCreds;
  const customer = await secure.get('sbCustomer').catch(() => null);
  const key = await secure.get('sbKey').catch(() => null);
  if (customer && key) state.autoCreds = { customer, key };
  return state.autoCreds;
}

let autoRun = null;
/**
 * Neue Werte über die Schnittstelle holen, wenn welche fehlen. Es läuft immer nur ein Abruf.
 * manual: selbst angetippt, mit Rückmeldung. rest: gleich nach dem Verbinden die älteren Werte.
 */
function syncAuto({ manual = false, rest = false } = {}) {
  if (!state.auto) return Promise.resolve();
  if (autoRun) return autoRun;
  const o = apiOperator();
  let api = null;
  autoRun = (async () => {
    const store = await getImportStore();
    const last = store.meta.api || {};
    const complete = Object.values(last.meters || {}).every((m) => m.done);
    if (!manual && !rest && !syncDue(store)) return;
    if (manual && complete && !state.autoError && Date.now() - (last.at || 0) < 10 * 60000) {
      toast(`Gerade erst abgerufen. ${o.name} hat neue Werte einmal am Tag, meist zwischen 10 und 12 Uhr.`);
      return;
    }
    const creds = await apiCreds();
    if (!creds) throw new ApiError('KEY_MISSING', 'Für neue Werte braucht Netzblick deinen API-Schlüssel. Trag ihn in den Einstellungen ein.');
    api = new SalzburgApi(http, creds);
    const got = await syncSalzburg(store, api);
    state.autoError = null;
    if (got.added || got.changed) await reloadImported();
    if (manual) toast(got.added ? `${num(got.added, 0)} neue Werte geholt` : `Keine neuen Werte. ${o.name} hat sie meist zwischen 10 und 12 Uhr.`);
  })().catch((e) => {
    if (e.code === 'ABORTED' || !state.auto) return; // in der Zwischenzeit abgemeldet
    if (!(e instanceof ApiError)) console.error(e);
    state.autoError = e instanceof ApiError ? e : new ApiError('SERVER', `Die Werte von ${o.name} konnten nicht geladen werden.`);
    state.autoError.api = api;
    if (manual && state.page !== 'usage' && state.page !== 'settings') toast(state.autoError.message); // auf den beiden Seiten steht es ohnehin
  }).finally(() => {
    autoRun = null;
    autoNotice();
    if (state.auto && state.page === 'settings' && !document.activeElement?.closest?.('#settings-auto')) renderPage();
  });
  return autoRun;
}

/** Nach neuen Werten: Zählpunkte und Zeiträume neu lesen, die Ansicht bleibt */
async function reloadImported() {
  const store = await getImportStore();
  state.accounts = await state.api.login('import', 'import');
  state.mps = meterPointsFrom(state.accounts);
  document.body.classList.toggle('has-feedin', state.mps.some((m) => m.flows.feedin));
  state.selected = normalizeSelection(loadSelection(), state.mps);
  if (!availableFlows().includes(state.flow)) state.flow = availableFlows()[0] || 'consumption';
  // wer noch keinen Zeitraum gewählt hat, sieht den Monat mit den neuesten Werten
  if (state.period === state.startPeriod && store.lastData) state.startPeriod = state.period = makePeriod('month', new Date(store.lastData - 1));
  state.facts = null;
  renderHeader();
  renderControls();
  await refresh();
  // eine Seite, in der gerade jemand tippt, nicht unter den Fingern neu aufbauen
  if (state.page !== 'usage' && !document.activeElement?.matches?.('input, textarea, select')) renderPage();
}

/** Hinweis auf der Übersicht, wenn der letzte Abruf nicht geklappt hat */
function autoNotice() {
  const e = state.auto && state.autoError;
  const o = chosenOperator(state.settings);
  const stale = state.imported && importStore && importStore.staleFor(o.id);
  const b = $('banner');
  if ((!e && !stale) || $('dash').hidden) {
    if (b.dataset.auto) { b.hidden = true; delete b.dataset.auto; } // erledigt
    return;
  }
  if (stale) {
    b.dataset.auto = '1';
    b.replaceChildren(icon('warn'), h('span', { text: `Netzblick hat manche Dateien von ${o.name} bisher falsch gelesen. Das ist behoben: Beende den Import und lies deine Dateien danach noch einmal ein.` }),
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => askLogout() }, 'Import beenden'));
    b.hidden = false;
    return;
  }
  const own = ['KEY_INVALID', 'KEY_MISSING', 'FORBIDDEN', 'FORMAT'].includes(e.code);
  b.dataset.auto = '1';
  b.textContent = '';
  b.append(icon('warn'), h('span', { text: `${e.message} Angezeigt werden die bisher geholten Werte.` }),
    own ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => openSettings('settings-auto') }, 'Zu den Einstellungen')
      : h('button', { class: 'btn btn--small', type: 'button', onclick: () => { b.hidden = true; syncAuto({ manual: true }); } }, 'Noch einmal versuchen'));
  b.hidden = false;
}

/* ---- Portal erkunden: Testerinnen melden sich im Portal ihres Netzbetreibers an, Netzblick notiert den Aufbau */
// Für Tests im Browser lässt sich das Fenster durch window.__nbTestScout ersetzen.
const canScout = () => scoutAvailable || typeof window.__nbTestScout === 'function';

// prev: bisheriger Durchgang {portals, records, nav}, wenn ein weiteres Portal in denselben Bericht soll
function openScout(operator, prev = null) {
  const o = operator || chosenOperator(state.settings);
  const known = [portalOf(o), o.portal2].filter(Boolean);
  const next = prev ? known.find((p) => !prev.portals.includes(p)) : known[0];
  const url = h('input', { class: 'input', type: 'url', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', value: next || 'https://', 'aria-label': 'Adresse des Portals' });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: '' });
  // Vorschläge: Portale des Netzbetreibers, das EDA-Portal, oder eine eigene Adresse (jedes Portal geht)
  const options = [
    portalOf(o) ? { label: o.portal2 ? 'Smart-Meter-Portal' : `Portal von ${o.name}`, url: portalOf(o) } : null,
    o.portal2 ? { label: 'Kundenportal', url: o.portal2 } : null,
    ...SHARED_PORTALS.map((p) => ({ label: p.name, url: p.url })),
    { label: 'Andere Adresse', url: '' },
  ].filter(Boolean).filter((p) => !prev || !p.url || !prev.portals.includes(p.url));
  const picks = h('div', { class: 'scout-picks', role: 'group', 'aria-label': 'Welches Portal?' });
  const mark = () => { for (const b of picks.children) b.classList.toggle('on', b.dataset.url ? b.dataset.url === url.value.trim() : !options.some((p) => p.url && p.url === url.value.trim())); };
  for (const p of options) {
    const b = h('button', { class: 'scout-pick', type: 'button', 'data-url': p.url, text: p.label });
    b.addEventListener('click', () => { url.value = p.url || 'https://'; err.hidden = true; mark(); if (!p.url) { url.focus(); url.setSelectionRange(url.value.length, url.value.length); } });
    picks.append(b);
  }
  url.addEventListener('input', mark);
  mark();
  const start = async () => {
    const target = url.value.trim();
    if (!/^https:\/\/[^\s/]+\.[^\s/]+/.test(target)) { err.textContent = 'Gib die Adresse des Portals ein. Sie beginnt mit https://'; err.hidden = false; url.focus(); return; }
    // Desktop: das Portal läuft in einem zweiten Fenster, hier bleibt der Knopf zum Fertigmachen
    openSheet('Portal erkunden', h('div', { class: 'whatsnew scout' },
      h('p', { text: isDesktop ? `Das Portal von ${o.name} ist in einem eigenen Fenster offen. Melde dich dort an und sieh dir deinen Verbrauch an. Zum Schluss dort unten rechts auf „Netzblick: Fertig“ klicken, oder hier:` : `Das Portal von ${o.name} wird geöffnet …` }),
      isDesktop ? h('div', { class: 'sheet-actions' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: () => scoutStop() }, 'Fertig, Bericht erstellen')) : null));
    let res;
    try {
      res = await (window.__nbTestScout || scoutRun)({ url: target, script: SCOUT_SCRIPT, title: `${o.name}: anmelden und Verbrauch ansehen`, done: 'Fertig' });
    } catch (e) {
      console.error(e);
      closeSheet();
      toast('Das Fenster für das Portal ließ sich nicht öffnen.');
      return;
    }
    showScoutReport(o, {
      portals: [...(prev ? prev.portals : []), target],
      records: [...(prev ? prev.records : []), ...(res.records || [])],
      nav: [...(prev ? prev.nav : []), ...(res.nav || [])],
    });
  };
  if (prev) {
    openSheet('Weiteres Portal erkunden', h('div', { class: 'whatsnew scout' },
      h('p', { text: `Manche Netzbetreiber haben zwei Portale, etwa eines für die Messwerte und eines für Verträge, Rechnungen oder Freigaben. Gib die Adresse des zweiten Portals von ${o.name} ein. Du meldest dich dort genauso an, und alles kommt in denselben Bericht.` }),
      h('label', { class: 'settings-label', text: 'Adresse des weiteren Portals' }),
      picks,
      url,
      err,
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => showScoutReport(o, prev) }, 'Zurück zum Bericht'),
        h('button', { class: 'btn btn--primary', type: 'button', onclick: start }, 'Portal öffnen'))));
    return;
  }
  openSheet('Portal erkunden', h('div', { class: 'whatsnew scout' },
    h('p', { text: o.ready || o.api
      ? `${o.name} ist schon angebunden. Hast du deine Stromdaten noch in einem anderen Portal, etwa im EDA-Portal? Damit Netzblick es anbinden kann, müssen wir wissen, wie es seine Daten liefert. Mit deinem Zugang findest du das für uns heraus:`
      : `Netzblick kann sich bei ${o.name} noch nicht selbst anmelden. Dafür müssen wir wissen, wie das Portal seine Daten liefert. Mit deinem Zugang findest du das für uns heraus:` }),
    h('ol', { class: 'imp-steps' },
      h('li', { text: o.ready || o.api
        ? 'Du meldest dich im nächsten Fenster auf der Seite des Portals an. Die Anmeldung geht direkt dorthin. Netzblick liest weder deine Eingaben noch dein Passwort.'
        : `Du meldest dich im nächsten Fenster auf der Seite von ${o.name} an. Die Anmeldung geht direkt an ${o.name}. Netzblick liest weder deine Eingaben noch dein Passwort.` }),
      h('li', { text: 'Sieh dir dort deinen Verbrauch an: einen Tag mit Viertelstundenwerten, einen Monat, ein Jahr. Gibt es einen Export, lade eine Datei herunter.' }),
      h('li', { text: 'Tippe auf „Fertig“. Du siehst den Bericht und entscheidest, ob du ihn sendest. Hat dein Netzbetreiber ein zweites Portal, kannst du vorher auch das erkunden.' })),
    h('p', { class: 'scout-note', text: 'Im Bericht steht, welche Adressen das Portal abruft und wie die Antworten aufgebaut sind: Feldnamen und Art der Werte. Messwerte, Zählpunktnummern, Namen, Adressen, Passwörter und Anmelde-Tokens werden schon im Fenster des Portals ersetzt und sind nicht dabei. Danach ist die Anmeldung in diesem Fenster wieder gelöscht.' }),
    h('label', { class: 'settings-label', text: 'Welches Portal?' }),
    picks,
    url,
    h('p', { class: 'scout-note', text: 'Jedes Portal geht, in dem du deine Stromdaten siehst: das deines Netzbetreibers, das EDA-Portal oder ein anderes. Trag bei „Andere Adresse“ die Adresse ein, die du sonst im Browser öffnest.' }),
    err,
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => closeSheet() }, 'Abbrechen'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: start }, 'Portal öffnen'))));
}

// run: alle Durchgänge dieses Berichts {portals, records, nav}
function showScoutReport(o, run) {
  const rep = buildScoutReport({ records: run.records, nav: run.nav, operator: o.name, portal: run.portals, version: APP_VERSION, device: deviceInfo() });
  const c = rep.counts;
  // benannt nach dem erkundeten Portal, nicht nach dem Netzbetreiber des Nutzers (das EDA-Portal gehört zu keinem)
  const portalLabel = `${portalName(run.portals[0])}${run.portals.length > 1 ? ` +${run.portals.length - 1}` : ''}`;
  const subject = `Netzblick: Aufbau des Portals ${portalLabel}`;
  const filename = `netzblick-portal-${portalLabel.replace(/ \+/, '-und-')}.txt`;
  const send = async () => {
    try {
      const how = await sendReport({ to: PROJECT_MAIL, subject, body: 'Der Bericht hängt an. Er enthält den Aufbau des Portals, keine Messwerte und keine Zugangsdaten.', filename, text: rep.text });
      if (how === 'saved') {
        // Desktop: Datei ist gespeichert, der Text liegt zusätzlich in der Zwischenablage, die E-Mail ist vorbereitet
        let copied = false;
        try { await navigator.clipboard.writeText(rep.text); copied = true; } catch { /* dann eben anhängen */ }
        toast(copied ? 'Gespeichert und kopiert. In der E-Mail einfügen (Strg+V) und senden.' : `Gespeichert. Bitte die Datei per E-Mail an ${PROJECT_MAIL} schicken.`);
        if (isDesktop) openExternal(`mailto:${PROJECT_MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(copied ? 'Bericht bitte hier einfügen (Strg+V). Er liegt in der Zwischenablage.' : `Bitte die gespeicherte Datei ${filename} anhängen.`)}`);
      }
    } catch (e) {
      console.error(e);
      toast('Senden ging nicht. Nimm „Kopieren“ und füge den Text in eine E-Mail ein.');
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(rep.text); toast('Kopiert. Du kannst den Bericht jetzt irgendwo einfügen.'); } catch { toast('Kopieren ging nicht.'); }
  };
  // Teilen: über jede App, die Dateien annimmt (WhatsApp, ein anderes E-Mail-Programm, Notizen). Am Desktop: speichern.
  const share = async () => {
    try { await shareFile(filename, rep.text, 'text/plain;charset=utf-8', subject); if (!isNative) toast('Gespeichert'); } catch (e) { console.error(e); toast('Teilen ging nicht. Nimm „Kopieren“.'); }
  };
  const body = h('div', { class: 'whatsnew scout' },
    c.requests
      ? h('p', { text: `Mitgeschrieben: ${c.requests} verschiedene Abrufe auf ${c.pages} Seiten${c.files ? `, ${c.files} ${c.files === 1 ? 'Datei' : 'Dateien'}` : ''}. Das ist alles, was gesendet wird. Sieh es dir an:` })
      : h('p', { class: 'form-error', text: c.pages ? 'Es wurde kein Abruf von Daten mitgeschrieben, nur die Folge der Seiten. Auch das hilft. Noch besser: noch einmal öffnen und nach der Anmeldung den Verbrauch ansehen.' : 'Es wurde nichts mitgeschrieben.' }),
    h('pre', { class: 'imp-report scout-report', tabindex: '0', text: rep.text }),
    rep.long ? h('p', { class: 'scout-note', text: `Der Bericht ist lang (${num(rep.text.length, 0)} Zeichen). Manche Chats kürzen eingefügte Texte. Schick ihn deshalb lieber als Datei: per E-Mail oder über „${isNative ? 'Teilen' : 'Speichern'}“.` }) : null,
    reportEndpoint() ? h('p', { class: 'scout-note', text: '„An Netzblick senden“ schickt genau diesen Bericht direkt an das Projekt, ohne E-Mail und ohne deinen Namen. Sonst wird nichts übertragen.' }) : null,
    h('p', { class: 'scout-note', text: isDesktop
      ? `„Per E-Mail senden“ speichert den Bericht, kopiert ihn und öffnet eine E-Mail an ${PROJECT_MAIL}: einfügen und senden.`
      : isNative ? 'Ein Tipp auf „Per E-Mail senden“ öffnet dein E-Mail-Programm: Empfänger und Bericht sind schon drin, du tippst nur noch auf Senden. Mit „Teilen“ geht er über jede andere App, zum Beispiel WhatsApp.'
        : 'Der Bericht wird als Datei gespeichert.' }),
    run.portals.length > 1 ? h('p', { class: 'scout-note', text: `Im Bericht: ${run.portals.length} Portale.` }) : null,
    c.requests || c.pages ? directSendButton({ kind: 'portal', operator: o, portal: portalLabel, text: rep.text }) : null,
    c.requests || c.pages ? h('button', { class: `btn ${reportEndpoint() ? 'btn--ghost' : 'btn--primary'} scout-send`, type: 'button', onclick: send }, icon('mail'), 'Per E-Mail senden') : null,
    run.portals.length < 4 ? h('button', { class: 'btn btn--ghost scout-send', type: 'button', onclick: () => openScout(o, run) }, 'Weiteres Portal erkunden') : null,
    h('div', { class: 'scout-more' },
      c.requests || c.pages ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: share }, isNative ? 'Teilen' : 'Speichern') : null,
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: copy }, 'Kopieren'),
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => closeSheet() }, 'Verwerfen')));
  fillIcons(body);
  openSheet('Bericht zum Portal', body);
}

/** Sitzung mit den importierten Werten beginnen */
async function startImport() {
  const store = await getImportStore();
  state.facts = state.tips = null; // Hinweise des Ratgebers gehören zu den alten Werten
  await doLogin('import', 'import', { imp: store });
}

async function doLogin(username, password, { remember, demo = false, silent = false, kp = null, imp = null } = {}) {
  state.demo = demo;
  state.imported = !!imp;
  state.auto = imp && imp.meta.api ? imp.meta.api.id : null;
  state.autoError = null;
  // Netzentgelte: bei importierten Dateien die des gewählten Netzbereichs, sonst Netz Burgenland
  const gridOp = imp ? chosenOperator(state.settings) : null;
  state.gridKnown = gridOp ? setGridArea(gridOp.bereich, gridOp.name) : setGridArea('burgenland');
  useDemoCatalog(demo);
  // imp: Speicher mit importierten Dateien. Er beantwortet dieselben Anfragen wie das Portal.
  state.api = new PortalApi(demo ? demoHttp : imp ? importHttp(imp, { displayName: state.auto ? `${chosenOperator(state.settings).name} (Beta)` : `Datei-Import (${chosenOperator(state.settings).name})` }) : http);
  const accounts = await state.api.login(username, password);
  state.accounts = accounts;
  state.store = new DataStore(state.api, { cache: !imp });
  state.spot = new SpotStore(demo ? demoHttp : http);
  state.zoneStores = {};
  if (imp) {
    state.settings.source = 'import';
    saveSettings(state.settings);
    // Exportdateien enden oft vor Wochen: beim letzten Monat mit Werten beginnen
    if (imp.lastData) state.period = makePeriod('month', new Date(imp.lastData - 1));
    if (state.auto) state.startPeriod = state.period;
  } else if (!demo) {
    if (state.settings.source) { delete state.settings.source; saveSettings(state.settings); }
    // nach einem Datei-Import für ein anderes Netz: die Anmeldung gehört zu einem angebundenen Netzbetreiber
    if (state.settings.operator !== currentOperator(state.settings).id) { state.settings.operator = currentOperator(state.settings).id; saveSettings(state.settings); }
    if (remember) {
      await secure.set('username', username).catch(() => {});
      await secure.set('password', password).catch(() => {});
    } else if (!silent) {
      await secure.remove('username').catch(() => {});
      await secure.remove('password').catch(() => {});
    }
    if (kp && kp.email && kp.password) {
      state.settings.kundenportal = 'own';
      saveSettings(state.settings);
      state.kpCreds = kp;
      if (remember) {
        await secure.set('kpUser', kp.email).catch(() => {});
        await secure.set('kpPass', kp.password).catch(() => {});
      }
    }
    // Zählpunkt-Liste (ohne Token) für den Offline-Start merken
    try {
      const meta = accounts.map((a) => ({ ...a, token: null }));
      localStorage.setItem('nb.accounts', JSON.stringify(meta));
    } catch { /* */ }
  }
  enterDashboard();
}

function bindLogin() {
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const u = $('user').value.trim();
    const p = $('pass').value;
    const err = $('loginError');
    if (!u || !p) {
      err.textContent = 'Bitte Benutzername und Passwort eingeben.';
      err.hidden = false;
      return;
    }
    if (PREVIEW) {
      err.textContent = 'In dieser Web-Vorschau gibt es nur Beispieldaten. Die echte Anmeldung funktioniert in der Android-App.';
      err.hidden = false;
      return;
    }
    const kpEmail = $('kpUser').value.trim();
    const kpPass = $('kpPass').value;
    const btn = $('loginBtn');
    btn.disabled = true;
    btn.textContent = 'Anmelden …';
    err.hidden = true;
    try {
      await doLogin(u, p, { remember: $('remember').checked, kp: kpEmail && kpPass ? { email: kpEmail, password: kpPass } : null });
    } catch (ex) {
      err.textContent = ex instanceof ApiError ? ex.message : 'Anmeldung fehlgeschlagen. Versuch es noch einmal.';
      if (ex.code === 'MUST_CHANGE_PASSWORD') err.textContent += ' Ändere es im Portal von Netz Burgenland und melde dich dann hier an.';
      err.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Anmelden';
    }
  });
  $('demoBtn').addEventListener('click', () => doLogin('demo', 'demo', { demo: true }).catch((e) => showLogin(e.message)));
  $('opDemo').addEventListener('click', () => doLogin('demo', 'demo', { demo: true }).catch((e) => showLogin(e.message)));
  $('impDemo').addEventListener('click', () => doLogin('demo', 'demo', { demo: true }).catch((e) => showLogin(e.message)));
  $('opChange').addEventListener('click', () => showOperatorPicker());
  $('impChange').addEventListener('click', () => showOperatorPicker());
  $('apiForm').addEventListener('submit', (e) => { e.preventDefault(); connectApi(); });
  $('apiChange').addEventListener('click', () => showOperatorPicker());
  $('apiFile').addEventListener('click', () => showImportBox(apiOperator()));
  $('apiDemo').addEventListener('click', () => doLogin('demo', 'demo', { demo: true }).catch((e) => showLogin(e.message)));
}

async function logout() {
  closeSheet();
  closeNav();
  if (state.imported) {
    // Import beenden: die importierten Werte gehen mit, danach steht wieder die Auswahl des Netzbetreibers da
    await (await getImportStore()).clear().catch(() => {});
    delete state.settings.source;
    delete state.settings.operator;
    delete state.settings.apiOnce;
    delete state.settings.ask;
    saveSettings(state.settings);
    Object.assign(state, { imported: false, auto: null, autoCreds: null, autoError: null });
    state.startPeriod = state.period = makePeriod('month', new Date());
  }
  for (const k of ['username', 'password', 'kpUser', 'kpPass', 'sbCustomer', 'sbKey']) await secure.remove(k).catch(() => {});
  try { localStorage.removeItem('nb.accounts'); } catch { /* */ }
  cacheClear();
  // Gespräche mit dem Geist enthalten Daten zum Verbrauch: beim Abmelden mitlöschen
  clearChats();
  closeGeistPanel();
  document.getElementById('geistFab')?.remove();
  Object.assign(state, { api: null, view: null, kp: null, kpData: null, kpError: null, kpCreds: null, page: 'usage' });
  state.readings.clear();
  updateWidget(null);
  $('pass').value = '';
  $('kpPass').value = '';
  showLogin();
}

/* ================================================================ Kundenportal */
function cognitoIdToken(api) {
  const c = api && api.cognito;
  if (!c) return null;
  if (typeof c === 'string') return c;
  const t = extractTokens({ cognitoToken: c });
  return t ? t.idToken : null;
}

async function setupKp() {
  const mode = state.settings.kundenportal;
  if (mode === 'off' || !state.api || state.imported) { state.kp = null; return null; }
  const kp = new KundenportalApi(state.demo ? demoHttp : http);
  if (mode === 'own') {
    let creds = state.kpCreds;
    if (!creds && !state.demo) {
      const email = await secure.get('kpUser').catch(() => null);
      const password = await secure.get('kpPass').catch(() => null);
      if (email && password) creds = { email, password };
    }
    if (!creds) {
      state.kp = kp;
      throw new ApiError('KP_NO_CREDENTIALS', 'Für das Kundenportal sind eigene Zugangsdaten eingestellt, aber keine gespeichert. Trag sie unter „Konto“ ein.');
    }
    state.kp = kp;
    await kp.login(creds.email, creds.password);
  } else {
    const t = cognitoIdToken(state.api);
    if (t) kp.setToken(t, 'smartmeter');
    kp.tokenProvider = async () => { await state.api.relogin(); return cognitoIdToken(state.api); };
    state.kp = kp;
    if (!t) throw new ApiError('KP_NO_TOKEN', 'Die Smart-Meter-Anmeldung hat keinen Zugang zum Kundenportal geliefert. Trag unter „Konto“ eigene Zugangsdaten ein.');
  }
  return kp;
}

/** Daten aus dem Kundenportal laden (einmal pro Sitzung, außer force) */
function ensureKp({ force = false } = {}) {
  if (state.settings.kundenportal === 'off' || !state.api || state.imported) return Promise.resolve(null);
  if (state.kpData && !force) return Promise.resolve(state.kpData);
  if (state.kpPromise) return state.kpPromise;
  state.kpPromise = (async () => {
    if (!state.kp || !state.kp.connected || force) await setupKp();
    const data = await state.kp.loadAll();
    state.kpData = data;
    state.kpError = null;
    return data;
  })().catch((e) => {
    state.kpError = e;
    throw e;
  }).finally(() => {
    state.kpPromise = null;
    if (state.mps.length) { renderHeader(); }
    if (state.page !== 'usage') renderPage();
    // Tarifklasse (Haushalt/unterbrechbar) bestimmt Kosten und Leistungspreis: Übersicht neu rechnen
    else if (state.kpData && state.view) renderAll();
  });
  return state.kpPromise;
}

/** Zusatzinfos eines Zählpunkts aus dem Kundenportal */
function podFor(id) {
  return state.kpData ? state.kpData.pods.find((p) => p.id === id) || null : null;
}

/* ================================================================ Menü */
const NAV = [
  { id: 'usage', label: 'Verbrauch', icon: 'chart' },
  { id: 'power', label: 'Leistung', icon: 'gauge', x: true },
  { id: 'costs', label: 'Kosten', icon: 'wallet' },
  { id: 'savings', label: 'Sparen', icon: 'piggy' },
  { id: 'geist', label: 'Frag den Geist', geist: true },
  { id: 'tariff', label: 'Strompreis', icon: 'euro' },
  { id: 'feedin', label: 'Einspeisung', icon: 'sun', pv: true },
  { id: 'spot', label: 'Börsenpreis', icon: 'spot', x: true },
  { id: 'billing', label: 'Abrechnung', icon: 'receipt' },
  { sep: true, x: true },
  { id: 'plants', label: 'Anlagen', icon: 'plant', x: true },
  { id: 'community', label: 'Energiegemeinschaft', icon: 'community', x: true },
  { sep: true },
  { id: 'outage', label: 'Störung', icon: 'bolt' },
  { id: 'contact', label: 'Kontakt', icon: 'phone' },
  { sep: true },
  { id: 'account', label: 'Konto', icon: 'user' },
  { id: 'settings', label: 'Einstellungen', icon: 'settings' },
  { id: 'info', label: 'Info', icon: 'info' },
];
let navMark = null;

// Datei-Import: Abrechnung, Anlagen, Gemeinschaft, Störung, Kontakt und Konto kommen aus den Portalen von Netz Burgenland
const NAV_PORTAL_ONLY = new Set(['billing', 'plants', 'community', 'outage', 'contact', 'account']);
function navItems() {
  if (!state.imported) return NAV;
  const list = NAV.filter((it) => !NAV_PORTAL_ONLY.has(it.id));
  // keine Trennlinie am Anfang, am Ende oder doppelt
  return list.filter((it, i) => !it.sep || (i > 0 && i < list.length - 1 && !list[i - 1].sep));
}

/** Abmelden; beim Datei-Import vorher fragen, weil die importierten Werte mitgehen */
function askLogout() {
  if (!state.imported) { logout(); return; }
  closeNav();
  if (state.auto) {
    openSheet('Abmelden', h('div', { class: 'whatsnew' },
      h('p', { text: `Kundennummer, API-Schlüssel und die geholten Werte werden von diesem Gerät gelöscht. Im Serviceportal von ${chosenOperator(state.settings).name} gilt der Schlüssel weiter, bis er abläuft oder du ihn dort löschst.` }),
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => closeSheet() }, 'Abbrechen'),
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => logout() }, 'Löschen und abmelden'))));
    return;
  }
  openSheet('Import beenden', h('div', { class: 'whatsnew' },
    h('p', { text: 'Die importierten Werte werden von diesem Gerät gelöscht. Deine Dateien bleiben, wo sie sind, du kannst sie jederzeit wieder importieren.' }),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => closeSheet() }, 'Abbrechen'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => logout() }, 'Löschen und beenden'))));
}

/* ---- Feedback: in eigenen Worten schreiben, was nicht passt. Geht als E-Mail an das Projekt, ohne Server. */
function feedbackContext() {
  const source = state.demo ? 'Demo' : state.auto ? 'Schnittstelle (Beta)' : state.imported ? 'Datei-Import' : state.api ? 'Anmeldung' : 'nicht angemeldet';
  const lines = [
    `Netzblick ${APP_VERSION}, ${deviceInfo()}`,
    `Netzbetreiber: ${operatorChosen(state.settings) ? chosenOperator(state.settings).name : 'noch nicht gewählt'}, Datenquelle: ${source}`,
    `Seite: ${state.api ? (state.page === 'usage' ? 'Verbrauch' : PAGE_TITLES[state.page] || state.page) : 'Anmeldung'}, Ansicht: ${isSimple() ? 'einfach' : 'ausführlich'}`,
  ];
  return lines.join('\n');
}

function openFeedback() {
  const text = h('textarea', { class: 'input feedback-text', rows: '6', maxlength: '1500', placeholder: 'Was passt nicht, was fehlt, was läuft falsch?', 'aria-label': 'Dein Feedback' });
  const ctxText = feedbackContext();
  const withCtx = h('input', { type: 'checkbox', checked: '' });
  const pre = h('pre', { class: 'imp-report', text: ctxText });
  withCtx.addEventListener('change', () => { pre.hidden = !withCtx.checked; });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: '' });
  const message = () => `${text.value.trim()}${withCtx.checked ? `\n\n--\n${ctxText}` : ''}`;
  const send = () => {
    if (!text.value.trim()) { err.textContent = 'Schreib zuerst ein paar Worte.'; err.hidden = false; text.focus(); return; }
    openExternal(`mailto:${PROJECT_MAIL}?subject=${encodeURIComponent('Netzblick: Feedback')}&body=${encodeURIComponent(message())}`);
    closeSheet();
    toast('Dein E-Mail-Programm öffnet sich. Dort noch auf Senden tippen.');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(message()); toast('Kopiert'); } catch { toast('Kopieren ging nicht.'); }
  };
  const body = h('div', { class: 'whatsnew feedback' },
    h('p', { text: 'Schreib in deinen Worten, was dir aufgefallen ist. Die Nachricht geht als E-Mail an geister-it. Du siehst sie in deinem E-Mail-Programm, bevor sie abgeht.' }),
    text,
    h('label', { class: 'check-row' }, withCtx, h('span', { text: 'Version und Art des Geräts mitsenden. Das hilft beim Nachstellen. Messwerte, Zählpunkt und Zugangsdaten sind nie dabei.' })),
    pre,
    err,
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: copy }, 'Kopieren'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: send }, icon('mail'), 'Per E-Mail senden')));
  openSheet('Feedback geben', body);
  setTimeout(() => text.focus(), 350);
}

/* ---- Ansicht: einfach (das Wichtigste) oder ausführlich (alle Auswertungen). Bestandsnutzer bleiben ausführlich. */
const isSimple = () => state.settings.mode === 'simple';

function applyMode() {
  document.body.classList.toggle('mode-simple', isSimple());
  document.body.classList.toggle('no-hints', state.settings.hints === false);
}

/** Hinweise und Erklärtexte ein- oder ausblenden (alle Schalter gleich halten) */
function setHints(on) {
  state.settings.hints = on;
  saveSettings(state.settings);
  applyMode();
  document.querySelectorAll('.hints-toggle').forEach((i) => { i.checked = on; });
}

/** Schalter „Hinweise anzeigen“ */
function hintsSwitch(sub = null) {
  const input = h('input', { type: 'checkbox', class: 'hints-toggle', onchange: (e) => setHints(e.target.checked) });
  input.checked = state.settings.hints !== false;
  return h('label', { class: 'switch' }, input, h('span', { class: 'switch-track', 'aria-hidden': 'true' }),
    h('span', { class: 'switch-text' }, 'Hinweise anzeigen', sub ? h('small', { text: sub }) : null));
}

/** Ansicht wechseln; Auswertungen, die es einfach nicht gibt, zurücksetzen */
function setMode(mode) {
  if (state.settings.mode === mode) return;
  state.settings.mode = mode;
  saveSettings(state.settings);
  applyMode();
  document.querySelectorAll('.mode-seg button').forEach((b) => { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  if (mode === 'simple') {
    state.filters = { ...DEFAULT_FILTERS, weekdays: [...DEFAULT_FILTERS.weekdays] };
    if (state.period.kind === 'total' || state.period.kind === 'custom') state.period = makePeriod('month', new Date());
    if (NAV.some((it) => it.x && it.id === state.page)) goto('usage');
  }
  renderChips();
  refresh();
  if (state.page !== 'usage') renderPage();
  toast(mode === 'simple' ? 'Einfache Ansicht: das Wichtigste auf einen Blick' : 'Ausführliche Ansicht: alle Auswertungen');
}

/** Umschalter Einfach | Ausführlich */
function modeSeg(after = null) {
  const cur = isSimple() ? 'simple' : 'expert';
  return h('div', { class: 'seg seg--small mode-seg', role: 'group', 'aria-label': 'Ansicht' },
    ...[['simple', 'Einfach'], ['expert', 'Ausführlich']].map(([id, label]) => h('button', {
      type: 'button', 'data-mode': id, class: cur === id ? 'on' : '', 'aria-pressed': cur === id ? 'true' : 'false',
      onclick: () => { setMode(id); if (after) after(); },
    }, label)));
}

/** Auswahl der Ansicht (erster Start, Neuigkeiten) */
function openModeChoice(title = 'Wie viel möchtest du sehen?', { intro = false } = {}) {
  const card = (id, head, text) => h('button', {
    type: 'button', class: `mode-card${(isSimple() ? 'simple' : 'expert') === id ? ' is-on' : ''}`,
    onclick: () => { closeSheet(); setMode(id); },
  }, h('b', { text: head }), h('span', { text }));
  openSheet(title, h('div', { class: 'mode-choice' },
    card('simple', 'Einfach', 'Verbrauch, Kosten und die 10-kW-Grenze für Tag, Woche, Monat und Jahr. Dazu Strompreis, Abrechnung, Störung und Kontakt, mit PV-Anlage auch die Einspeisung.'),
    card('expert', 'Ausführlich', 'Alles: Vergleiche und Filter, Leistungsverlauf und Leistungspreis, Börsenpreis, Kennzahlen, Tabellen, Anlagen und Energiegemeinschaft.'),
    h('p', { class: 'hint', text: 'Umstellen kannst du jederzeit im Menü unten oder in den Einstellungen.' }),
    // nur bei der Ersteinrichtung: Rundgang mit dem Geist, abwählbar
    intro ? h('label', { class: 'check-row mode-intro' },
      h('input', { type: 'checkbox', checked: state.settings.helferIntro === true ? true : null, onchange: (e) => { state.settings.helferIntro = e.target.checked; saveSettings(state.settings); } }),
      h('span', { class: 'with-geist' }, geist({ size: 26 }), h('span', { text: 'Der Geist erklärt jede Seite kurz, wenn du sie zum ersten Mal öffnest' }))) : null));
}

function buildNav() {
  const nav = $('nav');
  nav.textContent = '';
  navMark = brandMark('sm');
  spinBrand(navMark, ['1', '8', '0'], false);
  nav.append(
    h('div', { class: 'nav-brand' }, navMark,
      h('div', { class: 'nav-brand-text' }, h('span', { class: 'nav-name', text: 'Netzblick' }), h('span', { class: 'nav-by', text: 'von geister-it' }))),
    h('ul', { class: 'nav-list', role: 'list' }, ...navItems().map((it) => it.sep ? h('li', { class: 'nav-sep', 'aria-hidden': 'true', 'data-x': it.x ? '' : null }) : h('li', { 'data-x': it.x ? '' : null, 'data-pv': it.pv ? '' : null },
      h('button', {
        type: 'button', class: 'nav-item', 'data-nav': it.id,
        onclick: () => { if (it.sheet) { closeNav(); openSettings(); } else goto(it.id); },
      }, it.geist ? geist({ size: 24 }) : icon(it.icon), h('span', { text: it.label }))))),
    h('div', { class: 'nav-foot' },
      h('p', { class: 'nav-user', id: 'navUser' }),
      h('div', { class: 'nav-mode' }, h('span', { text: 'Ansicht' }), modeSeg(() => closeNav()), themeSeg()),
      h('div', { class: 'nav-switch' }, hintsSwitch()),
      isDesktop && DONATE.length ? h('button', { type: 'button', class: 'nav-item nav-item--quiet', onclick: () => goto('info') }, icon('coffee'), h('span', { text: 'Kaffee spendieren' })) : null,
      h('button', { type: 'button', id: 'navScout', class: 'nav-item nav-item--quiet', hidden: canScout() ? null : '', onclick: () => { closeNav(); openScout(); } }, icon('link'), h('span', { text: 'Portal erkunden' })),
      h('button', { type: 'button', class: 'nav-item nav-item--quiet', onclick: () => { closeNav(); openFeedback(); } }, icon('mail'), h('span', { text: 'Feedback geben' })),
      h('button', { type: 'button', class: 'nav-item nav-item--quiet', onclick: askLogout }, icon('logout'), h('span', { id: 'navLogout', text: 'Abmelden' })),
      h('p', { class: 'nav-version', text: `Version ${APP_VERSION}` })),
  );
  syncNav();
  syncThemeSeg();
}

function syncNav() {
  document.querySelectorAll('.nav-item[data-nav]').forEach((b) => {
    const on = b.dataset.nav === state.page;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const acc = state.accounts[0];
  const u = $('navUser');
  if (u) u.textContent = state.demo ? 'Demo mit Beispieldaten' : state.imported ? (acc ? acc.displayName : 'Datei-Import') : acc ? `Angemeldet als ${acc.displayName || acc.email || ''}` : '';
  const sc = $('navScout');
  if (sc) sc.hidden = !canScout();
  const lo = $('navLogout');
  if (lo) lo.textContent = state.demo ? 'Demo beenden' : state.imported && !state.auto ? 'Import beenden' : 'Abmelden';
}

const navPermanent = () => window.matchMedia('(min-width: 1024px) and (min-height: 560px)').matches;
let navOpener = null;
/** Hinter dem offenen Menü ist nichts mit der Tabulatortaste oder beim Vorlesen erreichbar */
const setMainInert = (off) => { for (const el of document.querySelectorAll('.main, .geist-fab')) el.inert = off; };
function openNav() {
  charts.hideTips();
  if (navPermanent()) return;
  const nav = $('nav');
  $('navScrim').hidden = false;
  navOpener = document.activeElement;
  requestAnimationFrame(() => {
    nav.classList.add('open');
    $('navScrim').classList.add('open');
    (nav.querySelector('.nav-item.on') || nav.querySelector('button')).focus({ preventScroll: true });
    setMainInert(true);
  });
  if (navMark) { spinBrand(navMark, ['0', '0', '0'], false); requestAnimationFrame(() => requestAnimationFrame(() => spinBrand(navMark, ['1', '8', '0']))); }
}
/** back: false, wenn danach eine andere Seite aufgeht; der Fokus geht dann auf ihre Überschrift */
function closeNav({ back = true } = {}) {
  const nav = $('nav');
  if (!nav || !nav.classList.contains('open')) return false;
  setMainInert(false);
  if (back) focusBack(navOpener);
  nav.classList.remove('open');
  $('navScrim').classList.remove('open');
  setTimeout(() => { $('navScrim').hidden = true; }, 220);
  return true;
}

const PAGE_TITLES = { settings: 'Einstellungen', geist: 'Frag den Geist', power: 'Leistung', costs: 'Kosten', spot: 'Börsenpreis', plants: 'Anlagen', billing: 'Abrechnung', account: 'Konto', info: 'Info', tariff: 'Strompreis', feedin: 'Einspeisung', savings: 'Sparen', pv: 'PV-Rechner', community: 'Energiegemeinschaft', outage: 'Störung', contact: 'Kontakt' };
function goto(page) {
  const fromMenu = closeNav({ back: false });
  if (fromMenu) setTimeout(() => $(state.page === 'usage' ? 'usageTitle' : 'pageTitle').focus({ preventScroll: true }), 0);
  charts.hideTips();
  if (state.page === page && page !== 'usage') { renderPage(); return; }
  state.page = page;
  tourPage = null; // Rundgang: die Erklärung der vorigen Seite war zu sehen
  syncNav();
  const usage = page === 'usage';
  $('pageUsage').hidden = !usage;
  $('pageOther').hidden = usage;
  window.scrollTo(0, 0);
  renderGeistFab();
  if (usage) {
    if (state.view) renderAll();
    // Tarif geändert oder neue Werte: die alten Hinweise stimmen nicht mehr
    if (state.tipsKey && state.tipsKey !== factsKey()) { state.tips = null; renderRatgeber(); runRatgeber().catch(() => {}); }
    return;
  }
  $('pageTitle').textContent = PAGE_TITLES[page] || '';
  $('pageRefresh').hidden = ['info', 'outage', 'contact', 'geist', 'settings'].includes(page);
  renderPage();
  if (['plants', 'billing', 'account', 'community', 'tariff', 'feedin', 'power', 'costs', 'savings', 'pv'].includes(page)) ensureKp().catch(() => {});
}

function pageCtx() {
  return {
    state, APP_VERSION, PREVIEW,
    names: state.settings.meterNames,
    meterColor, podFor, ensureKp, setupKp, logout, goto, openSettings, toast, renderPage, checkForUpdate, autoUpdate, setAutoUpdate,
    showUsage: (ids, period, opts = {}) => {
      if (ids) { state.selected = normalizeSelection(ids, state.mps); saveSelection(); }
      if (opts.power) state.scrollTo = 'powerPanel';
      if (period) state.period = period;
      if (!availableFlows().includes(state.flow)) state.flow = availableFlows()[0] || 'consumption';
      goto('usage');
      renderHeader();
      renderControls();
      refresh();
    },
    showFeedin: () => {
      const ids = state.mps.filter((m) => m.flows.feedin).map((m) => m.id);
      if (!ids.some((id) => state.selected.includes(id))) { state.selected = normalizeSelection(ids, state.mps); saveSelection(); }
      state.flow = 'feedin';
      goto('usage');
      renderHeader();
      renderControls();
      refresh();
    },
    saveSettings: () => saveSettings(state.settings),
    billingBanner: (el, mps) => pages.billingBanner(el, pageCtx(), mps),
    costOptions,
    quarterHint: () => quarterHint(chosenOperator(state.settings)),
    ensureSpot,
    ensureZoneCatalog,
    refreshUsage: async () => {
      if (!state.view) return;
      await ensureZoneCatalog(); // ein eben gewählter Zonentarif folgt sofort den Monatspreisen der Liste
      await ensureSpot(state.view.period.start, state.view.period.end, state.view.perMp.map((x) => x.mp.id));
      // Ein Fehler beim Zeichnen der Übersicht darf die Seite, die gerade gespeichert hat, nicht aufhalten
      try { renderAll(); } catch (e) { console.error(e); }
    },
  };
}

/** Läuft die Sitzung in einem Netz, dessen Netzentgelte Netzblick noch nicht kennt? */
const foreignGrid = () => !!state.imported && chosenOperator(state.settings).bereich !== 'burgenland';
/** Name des Netzbereichs, in dem gerechnet wird (z. B. „Wien“, „Kleinwalsertal“) */
function gridAreaName() {
  const o = chosenOperator(state.settings);
  const lead = OPERATORS.find((x) => x.id === o.bereich);
  return lead ? lead.area : o.bereich === 'kleinwalsertal' ? 'Kleinwalsertal' : o.area || o.name;
}
const FOREIGN_GRID_TITLE = () => (state.gridKnown ? `Netzentgelte: Netzbereich ${gridAreaName()}` : `Netzkosten noch nicht für ${chosenOperator(state.settings).name}`);
function FOREIGN_GRID_TEXT() {
  const o = chosenOperator(state.settings);
  if (!state.gridKnown) return `Netzentgelte und Leistungspreis sind noch mit den Werten von Netz Burgenland gerechnet. Bei ${o.name} weichen sie ab. Verbrauch, Lastspitzen, Abgaben und der Vergleich der Energiepreise stimmen.`;
  return `Gerechnet wird mit den Netzentgelten für ${gridAreaName()}: 2026 und 2027 laut Verordnung, ${POWER_TARIFF.early ? `der Leistungspreis ab ${POWER_TARIFF.fromText} ebenfalls` : `der Leistungspreis ab ${POWER_TARIFF.fromText} als Annahme aus dem Entwurf der E-Control`}. Ältere Jahre sind mit den Preisen von 2026 gerechnet.`;
}

function renderPage() {
  if (state.page === 'usage') return;
  const body = $('pageBody');
  body.querySelectorAll('.chart').forEach((c) => charts.dispose(c));
  body.textContent = '';
  const ctx = pageCtx();
  const helper = pageHelper(state.page);
  if (helper) body.append(helper);
  if (foreignGrid() && ['costs', 'savings', 'power', 'tariff'].includes(state.page)) {
    body.append(h('div', { class: 'notice notice--quiet notice--page' }, icon('info'),
      h('div', { class: 'notice-text' }, h('b', { text: FOREIGN_GRID_TITLE() }), h('span', { text: FOREIGN_GRID_TEXT() }))));
  }
  const fn = { settings: renderSettingsPage, geist: renderGeistPage, power: pages.renderPower, costs: pages.renderCostsPage, spot: renderSpotPage, plants: pages.renderPlants, billing: pages.renderBilling, account: pages.renderAccount, info: pages.renderInfo, tariff: pages.renderTariff, feedin: pages.renderFeedin, savings: savings.renderSavings, pv: savings.renderPv, community: pages.renderCommunity, outage: pages.renderOutage, contact: pages.renderContact }[state.page];
  if (fn) fn(body, ctx);
  fillIcons(body);
  syncThemeSeg();
}

/* ================================================================ Auswahl der Zählpunkte */
function saveSelection() {
  try { localStorage.setItem('nb.selection', JSON.stringify(state.selected)); } catch { /* */ }
}
function loadSelection() {
  try {
    const raw = localStorage.getItem('nb.selection');
    if (raw) return JSON.parse(raw);
    const old = localStorage.getItem('nb.selected'); // Version 1.0
    if (old) return old;
  } catch { /* */ }
  return 'all';
}
function selectedMps() {
  return state.mps.filter((m) => state.selected.includes(m.id));
}
function viewMps() {
  return selectedMps().filter((m) => m.flows[state.flow]);
}
function availableFlows() {
  const set = new Set();
  for (const mp of selectedMps()) Object.keys(mp.flows).forEach((f) => set.add(f));
  return ['consumption', 'feedin'].filter((f) => set.has(f));
}
/** Farbe folgt dem Zählpunkt, nicht seiner Position in der Auswahl */
function meterColor(mp) {
  const T = charts.tokens();
  const i = state.mps.findIndex((m) => m.id === mp.id);
  return i >= 0 && i < T.s.length ? T.s[i] : T.older;
}
function setSelection(ids) {
  state.selected = normalizeSelection(ids, state.mps);
  saveSelection();
  if (!availableFlows().includes(state.flow)) state.flow = availableFlows()[0] || 'consumption';
  renderHeader();
  renderChips();
  refresh();
}
function toggleMeter(id) {
  const on = state.selected.includes(id);
  if (on && state.selected.length === 1) { toast('Mindestens ein Zählpunkt bleibt ausgewählt.'); return; }
  setSelection(on ? state.selected.filter((x) => x !== id) : [...state.selected, id]);
}

/* ================================================================ Übersicht */
function enterDashboard() {
  state.mps = meterPointsFrom(state.accounts);
  document.body.classList.toggle('has-feedin', state.mps.some((m) => m.flows.feedin));
  state.selected = normalizeSelection(loadSelection(), state.mps);
  if (!availableFlows().includes(state.flow)) state.flow = availableFlows()[0] || 'consumption';
  hideBoot();
  $('login').hidden = true;
  $('dash').hidden = false;
  buildNav();
  goto('usage');
  renderHeader();
  renderControls();
  refresh();
  loadReadings();
  ensureKp().catch(() => {}); // Zusatzinfos im Hintergrund
  showWhatsNew();
  setTimeout(() => runRatgeber().catch(() => {}), 8000);
  // laufenden oder pausierten KI-Download anzeigen
  setTimeout(() => initKi().catch(() => {}), 1500);
  renderGeistFab();
}

/**
 * Stunden, in denen die Kennzahl „Grundlast“ gemessen wird: die eigene Einstellung von der Seite „Sparen“,
 * mit PV-Anlage (Einspeisezähler oder am Muster der Werte erkannt) die Nacht, sonst der ganze Zeitraum.
 */
function baseHoursNow() {
  if (state.flow !== 'consumption') return null;
  const own = validWindow(state.settings.baseHours);
  if (own) return own;
  if (state.settings.baseHours === 'all') return null;
  return state.mps.some((m) => m.flows.feedin) || state.settings.baseSolar ? NIGHT : null;
}

/* ================================================================ Ratgeber */
const RATGEBER_NOTIFY_ID = 4730;
const RATGEBER_RABATT_ID = 4731;

/** Wovon Hinweise und Antworten abhängen. Ändert sich etwas davon (Tarif, Zähler, neue Werte), wird neu gerechnet. */
function factsKey() {
  const s = state.settings;
  const text = JSON.stringify([s.operator, s.supplier, s.baseHours, s.savingsMeter, state.demo, state.imported && importStore ? [importStore.count, importStore.lastData] : 0]);
  let n = 5381;
  for (let i = 0; i < text.length; i++) n = ((n * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${n.toString(36)}`;
}

/** Hinweise aus den eigenen Daten (höchstens einmal am Tag neu gerechnet), Karte auf der Startseite, Benachrichtigung */
async function runRatgeber({ force = false } = {}) {
  const prefs = ratgeber.prefsOf(state.settings);
  if (prefs.level === 'aus') { state.tips = []; renderRatgeber(); return; }
  const old = importTip();
  const key = state.tipsKey = factsKey();
  const cache = state.settings.ratgeberCache;
  let tips = !force && cache && cache.key === key && Date.now() - cache.at < 20 * 3600e3 ? cache.tips : null;
  if (!tips) {
    const mp = savings.chosenMeter(pageCtx());
    const facts = mp && await savings.adviceFacts(pageCtx(), mp).catch(() => null);
    if (state.tipsKey !== key || (!facts && !old)) return; // inzwischen läuft schon eine neue Rechnung
    if (facts) {
      tips = ratgeber.buildTips(facts);
      setFacts(facts, key);
      state.settings.ratgeberCache = { at: Date.now(), key, tips };
      if (facts.firstYearEnd) planRabattReminder(facts, prefs);
      saveSettings(state.settings);
    }
  }
  tips = [old, ...(tips || [])].filter(Boolean);
  state.tips = tips;
  renderRatgeber();
  if (PARAMS.has('demo')) return;
  const pick = ratgeber.notifyPick(tips, prefs);
  if (!pick) return;
  // Benachrichtigung am nächsten Abend, falls du den Hinweis bis dahin nicht ohnehin gesehen hast
  const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(18, 0, 0, 0);
  const r = await scheduleReminder({ id: RATGEBER_NOTIFY_ID, at, title: 'Netzblick-Ratgeber', body: pick.title }).catch(() => 'unsupported');
  if (r !== 'ok') return;
  const p = state.settings.ratgeber = { ...ratgeber.prefsOf(state.settings), lastNotify: Date.now() };
  p.notified = { ...p.notified, [pick.id]: pick.key };
  saveSettings(state.settings);
}

/** Hinweis auf alte Werte, nur bei importierten Dateien. Eine Schnittstelle holt neue Werte von selbst. */
function importTip() {
  if (!state.imported || state.auto || !importStore || !importStore.lastData) return null;
  const o = chosenOperator(state.settings);
  return ratgeber.importTip({ last: new Date(importStore.lastData - 1), operator: o.name, inside: canFetch(o) });
}

/** Erinnerung 30 Tage bevor der Neukundenpreis endet (einmal je Enddatum) */
async function planRabattReminder(f, prefs) {
  if (!prefs.notify || PARAMS.has('demo')) return;
  const at = new Date(f.firstYearEnd); at.setDate(at.getDate() - 30); at.setHours(9, 0, 0, 0);
  const key = f.firstYearEnd.toISOString().slice(0, 10);
  if (at <= new Date() || (state.settings.ratgeber && state.settings.ratgeber.rabattPlanned === key)) return;
  const r = await scheduleReminder({ id: RATGEBER_RABATT_ID, at, title: 'Neukundenpreis endet bald', body: `Ab ${dateNum(f.firstYearEnd)} gilt dein regulärer Preis. Netzblick zeigt dir, welcher Tarif dann günstiger ist.` }).catch(() => 'unsupported');
  if (r === 'ok') { state.settings.ratgeber = { ...ratgeber.prefsOf(state.settings), rabattPlanned: key }; saveSettings(state.settings); }
}

/** Karte „Ratgeber“ auf der Startseite: die wichtigsten Hinweise, je mit Ansehen und Ausblenden */
function renderRatgeber() {
  const el = $('ratgeber');
  if (!el) return;
  el.textContent = '';
  const prefs = ratgeber.prefsOf(state.settings);
  const list = ratgeber.visibleTips(state.tips || [], prefs);
  if (prefs.level === 'aus' || !state.tips || state.flow !== 'consumption') return;
  const dismiss = (t) => {
    const p = state.settings.ratgeber = ratgeber.prefsOf(state.settings);
    p.dismissed = { ...p.dismissed, [t.id]: t.key };
    saveSettings(state.settings);
    renderRatgeber();
  };
  el.append(h('section', { class: 'panel ratgeber', 'aria-label': 'Ratgeber' },
    h('div', { class: 'panel-head' }, h('h2', { class: 'with-geist' }, geist({ size: 30 }), 'Ratgeber'),
      h('button', { class: 'link-btn', type: 'button', onclick: () => openSettings('settings-geist') }, 'Anpassen')),
    h('div', { class: 'tip-actions helper-actions' },
      h('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: () => openSparcheck() }, 'Sparcheck starten'),
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => openFragen() }, 'Frag den Geist'),
      kiInfo && kiInfo.supported && !kiInfo.installed && !kiInfo.otherInstalled && !kiDl.running
        ? h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => openSheet('KI-Chat', h('div', { class: 'helper' }, kiSettingsBox({ heading: false }))) }, kiDl.paused && kiDl.loaded > 0 ? 'KI-Download fortsetzen' : 'KI-Chat einrichten')
        : null),
    list.length ? null : h('p', { class: 'hint', text: 'Gerade nichts Dringendes. Der Ratgeber meldet sich, sobald sich etwas lohnt.' }),
    list.length ? h('div', { class: 'tip-list' }, ...list.slice(0, isSimple() ? 1 : 3).map((t) => h('div', { class: `tip tip--p${t.prio}` },
      h('p', { class: 'tip-title', text: t.title }),
      h('p', { class: 'tip-text', text: t.text }),
      h('div', { class: 'tip-actions' },
        t.id === 'werte' ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => moreImport() }, t.label)
          : t.page ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => goto(t.page) }, 'Ansehen') : null,
        h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => dismiss(t) }, 'Ausblenden'))))) : null,
    list.length > (isSimple() ? 1 : 3) ? h('p', { class: 'hint', text: `Dazu ${list.length - (isSimple() ? 1 : 3)} weitere Hinweise; blende erledigte aus, dann rücken sie nach.` }) : null));
}

function setFacts(facts, key) {
  state.facts = facts;
  state.factsKey = key;
}

/** Fakten für Helfer und Sparcheck: aus dem letzten Ratgeber-Lauf oder neu gerechnet */
async function ensureFacts() {
  const key = factsKey();
  if (state.facts && state.factsKey === key) return state.facts;
  const mp = savings.chosenMeter(pageCtx());
  if (!mp) return null;
  setFacts(await savings.adviceFacts(pageCtx(), mp).catch(() => null), key);
  if (state.facts) state.tips = [importTip(), ...ratgeber.buildTips(state.facts)].filter(Boolean);
  return state.facts;
}

const hasTariff = () => state.mps.some((m) => supplierFor(state.settings, m.id));

/** Sparcheck: Schritt für Schritt durch Tarif, Grundlast, Spitzen, Vergleich, PV und die Vorschläge */
async function openSparcheck() {
  const box = h('div', { class: 'sparcheck' }, savings.spinnerLine('Netzblick rechnet mit deinen Viertelstundenwerten …'));
  openSheet('Sparcheck', box);
  const f = await ensureFacts();
  const all = helfer.sparcheckSteps(f, state.tips || [], { hasTariff: hasTariff() });
  const steps = isSimple() ? all.filter((x) => ['Dein Tarif', 'Deine Grundlast', 'Tarifvergleich', 'Deine Vorschläge'].includes(x.title)) : all;
  let i = 0;
  const show = () => {
    const st = steps[i];
    box.textContent = '';
    box.append(
      h('p', { class: 'sparcheck-step', text: `Schritt ${i + 1} von ${steps.length}` }),
      h('h3', { text: st.title }),
      h('p', { class: 'sparcheck-text', text: st.text }),
      h('div', { class: 'sheet-actions' },
        i > 0 ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { i--; show(); } }, 'Zurück') : null,
        st.page ? h('button', { class: 'btn', type: 'button', onclick: () => { closeSheet(); goto(st.page); } }, st.label || 'Ansehen') : null,
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { if (i < steps.length - 1) { i++; show(); } else closeSheet(); } }, i < steps.length - 1 ? 'Weiter' : 'Fertig')));
  };
  show();
}

/** Rechenwege für den Daten-Chat: Summen, Kosten, Spitzen, Tagesprofil, Einspeisung – alles aus dem lokalen Speicher */
function chatApi() {
  const cons = state.mps.filter((m) => m.flows.consumption);
  const sum = async (mps, flow, from, to) => {
    let total = 0, any = false;
    for (const mp of mps) {
      const r = await state.store.load(mp, flow, from, to, 'daily').catch(() => null);
      for (const p of (r && r.points) || []) if (p.v != null) { total += p.v; any = true; }
    }
    return any ? total : null;
  };
  return {
    hasTariff: hasTariff(),
    facts: () => ensureFacts(),
    tips: async () => { await ensureFacts(); return state.tips || []; },
    sumKwh: (from, to) => sum(cons, 'consumption', from, to),
    /** An wie vielen Tagen gibt es Werte? Der Zähler oder die Datei beginnt vielleicht erst mittendrin */
    days: async (from, to) => {
      const have = new Set();
      for (const mp of cons) {
        const r = await state.store.load(mp, 'consumption', from, to, 'daily').catch(() => null);
        for (const p of (r && r.points) || []) if (p.v != null) have.add(isoDate(p.t));
      }
      return have.size;
    },
    feedin: async (from, to) => { const fm = state.mps.filter((m) => m.flows.feedin); return fm.length ? (await sum(fm, 'feedin', from, to)) ?? 0 : null; },
    cost: async (from, to) => {
      let total = 0, any = false, withSupplier = true;
      for (const mp of cons) {
        const r = await state.store.load(mp, 'consumption', from, to, 'daily').catch(() => null);
        if (!r || !r.points || !r.points.length) continue;
        const c = meterCost(r.points, { fine: r.fine, from, to, ...costOptions(mp) });
        const t = c.total != null ? c.total : c.withoutSupplier;
        if (c.total == null) withSupplier = false;
        if (t != null) { total += t; any = true; }
      }
      return any ? { total, withSupplier } : null;
    },
    peak: async (from, to) => {
      let best = null;
      for (const mp of cons) { const pk = await state.store.maxPower(mp, 'consumption', from, to).catch(() => null); if (pk && (!best || pk.kw > best.kw)) best = pk; }
      return best;
    },
    profile: async (days) => {
      const to = new Date(); const from = new Date(to - days * 864e5);
      const hours = new Array(24).fill(0); let we = 0, wd = 0, any = false;
      for (const mp of cons) {
        const r = await state.store.loadFine(mp, 'consumption', from, to).catch(() => null);
        for (const p of (r && r.points) || []) {
          if (p.v == null) continue;
          any = true; hours[p.t.getHours()] += p.v;
          if (p.t.getDay() === 0 || p.t.getDay() === 6) we += p.v; else wd += p.v;
        }
      }
      if (!any) return null;
      const per = hours.map((v) => v / days);
      const topHour = per.indexOf(Math.max(...per)); const lowHour = per.indexOf(Math.min(...per));
      const weDays = Math.max(1, Math.round(days * 2 / 7)), wdDays = Math.max(1, days - weDays);
      return { topHour, topKwh: per[topHour], lowHour, weekendFactor: wd > 0 ? (we / weDays) / (wd / wdDays) : 1 };
    },
  };
}

/* ---------------------------------------------------------------- lokale KI */

let kiInfo = null;
async function kiState(force = false) {
  if (!kiInfo || force) kiInfo = await ki.kiStatus();
  return kiInfo;
}
/** KI an, Modell da (aktuelles oder bisheriges bis zum Wechsel), Gerät geeignet? */
async function kiActive() {
  if (!state.settings.kiChat) return false;
  const s = await kiState();
  return s.supported && (s.installed || s.otherInstalled);
}

/* Download des Modells: läuft im Hintergrund (Android ab 14 auch bei geschlossener App, mit Benachrichtigung),
   lässt sich pausieren und fortsetzen. Fortschritt unten als kleine Leiste und im KI-Bereich. */
const kiDl = { running: false, paused: false, loaded: 0, total: ki.MODEL.size, error: null, listeners: new Set() };
const gb = (b) => `${num(b / 1e9, 1)} GB`;
const kiPct = () => (kiDl.total ? Math.min(100, Math.round((kiDl.loaded / kiDl.total) * 100)) : 0);

function kiDlTick() {
  renderKiBar();
  for (const f of [...kiDl.listeners]) f();
}

let kiInited = false;
/** beim Start: laufenden oder pausierten Download erkennen, Ereignisse abonnieren */
async function initKi() {
  if (kiInited) return;
  kiInited = true;
  await ki.kiWatch({
    progress: (loaded, total) => { Object.assign(kiDl, { running: true, paused: false, loaded, total: total || ki.MODEL.size }); kiDlTick(); },
    done: ({ error, paused }) => {
      kiInfo = null;
      Object.assign(kiDl, { running: false, paused: !!paused || !!error, error: error || null });
      if (!error && !paused) {
        kiDl.loaded = kiDl.total;
        state.settings.kiChat = true;
        saveSettings(state.settings);
        toast('Der Geist ist bereit: Der KI-Chat ist eingeschaltet.');
      }
      kiDlTick();
      renderRatgeber();
    },
  }).catch(() => {});
  const s = await kiState(true);
  if (!s.supported) return;
  if (s.downloading) Object.assign(kiDl, { running: true, loaded: s.dlLoaded || s.partBytes, total: s.dlTotal || ki.MODEL.size });
  else if (s.partBytes > 0 && !s.installed) Object.assign(kiDl, { paused: true, loaded: s.partBytes, total: ki.MODEL.size, error: s.error });
  kiDlTick();
  renderRatgeber();
  // Am Computer: KI-Chat ist Standard, das Modell lädt gleich im Hintergrund (außer pausiert oder entfernt)
  if (isDesktop && state.settings.kiAuto !== false && !s.installed && !s.downloading) {
    if (state.settings.kiChat == null) { state.settings.kiChat = true; saveSettings(state.settings); }
    if (state.settings.kiChat) startKiDownload();
    return;
  }
  // Am Handy: einmal anbieten, später über den Ratgeber
  if (!isDesktop && !s.installed && !s.otherInstalled && !s.downloading && !(s.partBytes > 0)) offerKi().catch(() => {});
}

async function startKiDownload() {
  if (kiDl.running) return;
  if (state.settings.kiAuto === false) { state.settings.kiAuto = true; saveSettings(state.settings); }
  await askNotifications().catch(() => {});
  Object.assign(kiDl, { running: true, paused: false, error: null, loaded: kiDl.loaded || (kiInfo && kiInfo.partBytes) || 0 });
  kiDlTick();
  renderRatgeber();
  try {
    const r = await ki.kiDownload();
    kiInfo = null;
    toast(r.removedOld
      ? 'Für das neue Sprachmodell war zu wenig Platz: Das bisherige ist entfernt. Bis das neue geladen ist, antwortet der Daten-Chat.'
      : 'Das Sprachmodell lädt im Hintergrund. Du kannst Netzblick normal weiter verwenden.');
  } catch (e) {
    Object.assign(kiDl, { running: false, paused: true, error: e.message || 'Download lässt sich nicht starten' });
    kiDlTick();
  }
}

async function pauseKiDownload() {
  state.settings.kiAuto = false;
  saveSettings(state.settings);
  await ki.kiPause().catch(() => {});
  Object.assign(kiDl, { running: false, paused: true });
  kiDlTick();
  renderRatgeber();
}

/** kleine Leiste unten: Fortschritt, Pausieren/Fortsetzen; tippen öffnet den KI-Bereich */
function renderKiBar() {
  let bar = document.getElementById('kiBar');
  const show = kiDl.running || (kiDl.paused && kiDl.loaded > 0 && kiDl.loaded < kiDl.total) || (kiDl.error && !kiDl.running);
  if (!show) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = h('div', { id: 'kiBar', class: 'ki-bar', role: 'status' });
    document.body.append(bar);
  }
  const label = kiDl.running ? `Sprachmodell lädt · ${kiPct()} %` : kiDl.error ? 'Sprachmodell nicht fertig' : `Sprachmodell pausiert · ${kiPct()} %`;
  bar.replaceChildren(
    geist({ size: 26 }),
    h('button', { class: 'ki-bar-text', type: 'button', onclick: () => openSheet('KI-Chat', h('div', { class: 'helper' }, kiSettingsBox({ heading: false }))) },
      h('span', { text: label }), h('span', { class: 'ki-bar-track' }, h('span', { class: 'ki-bar-fill', style: `width:${kiPct()}%` }))),
    kiDl.running
      ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => pauseKiDownload() }, 'Pausieren')
      : h('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: () => startKiDownload() }, 'Fortsetzen'));
}

/** Hinweis auf die Gemma-Nutzungsbedingungen (beim Laden des Modells) */
function kiTermsHint() {
  return h('p', { class: 'hint' }, 'Gemma wird unter den ',
    h('button', { class: 'link-btn link-btn--inline', type: 'button', onclick: () => openExternal(ki.MODEL.terms) }, 'Gemma-Nutzungsbedingungen'),
    ' bereitgestellt; mit dem Laden stimmst du ihnen und der ',
    h('button', { class: 'link-btn link-btn--inline', type: 'button', onclick: () => openExternal(ki.MODEL.prohibited) }, 'Richtlinie zur unzulässigen Nutzung'),
    ' zu.');
}

/** Am Handy beim ersten Start (einmal): KI-Chat anbieten; später jederzeit über den Ratgeber */
async function offerKi() {
  if (state.settings.kiOffered) return;
  // andere Fenster (z. B. das Sparcheck-Angebot) zuerst fertig werden lassen
  for (let i = 0; i < 90 && !$('scrim').hidden; i++) await new Promise((r) => setTimeout(r, 2000));
  if (!$('scrim').hidden || state.settings.kiOffered) return;
  state.settings.kiOffered = true;
  saveSettings(state.settings);
  const c = navigator.connection;
  const cellular = !!(c && (c.type === 'cellular' || c.saveData));
  openSheet('Der Geist kann mehr', h('div', { class: 'helper' },
    h('div', { class: 'with-geist with-geist--big' }, geist({ size: 120, full: true }),
      h('p', { text: `Dein Handy schafft den KI-Chat: Ich plaudere frei mit dir, erkläre deine Zahlen und gebe Tipps. Dafür lade ich einmalig ein Sprachmodell (${gb(ki.MODEL.size)}). Es läuft nur auf deinem Handy, deine Daten verlassen es nicht.` })),
    h('p', { class: 'hint', text: cellular
      ? 'Du bist gerade im Mobilfunknetz. Besser später im WLAN laden: im Ratgeber unter „KI-Chat einrichten“.'
      : 'Der Download läuft im Hintergrund, auch wenn du Netzblick schließt, und lässt sich jederzeit pausieren. Du bekommst Bescheid, wenn der Geist bereit ist.' }),
    kiTermsHint(),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { closeSheet(); toast('Jederzeit im Ratgeber unter „KI-Chat einrichten“.'); } }, 'Später'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => {
        closeSheet();
        state.settings.kiChat = true;
        saveSettings(state.settings);
        startKiDownload();
      } }, 'Jetzt laden'))));
}

/** KI-Bereich in den Einstellungen des Geists: Hinweis, Schalter, Modell laden, pausieren, aktualisieren, entfernen */
function kiSettingsBox({ heading = true } = {}) {
  const head = () => (heading ? h('h3', { text: 'KI-Chat' }) : null);
  const box = h('div', { class: 'ki-box' }, head(), savings.spinnerLine('Prüfe, ob dieses Gerät die KI schafft …'));
  let sure = false;
  let drawn = false;
  const render = async (force = false) => {
    if (drawn && !box.isConnected) { kiDl.listeners.delete(onTick); return; }
    drawn = true;
    const s = await kiState(force);
    box.replaceChildren(...[head()].filter(Boolean));
    if (!s.supported) {
      box.append(h('p', { class: 'hint', text: `${s.reason || 'Auf diesem Gerät antwortet der Daten-Chat.'} Der Daten-Chat rechnet trotzdem alle Fragen zu Verbrauch, Kosten und Spitzen aus deinen Daten.` }));
      return;
    }
    box.append(h('p', { class: 'hint', text: `Mit einem eigenen Sprachmodell plaudert der Geist frei, erklärt deine Zahlen und gibt Tipps. Es läuft nur auf diesem ${isDesktop ? 'Computer' : 'Gerät'}, nichts geht ins Internet. Einmalig wird das Modell geladen: ${ki.MODEL.name}, etwa ${gb(ki.MODEL.size)} von Hugging Face, im Hintergrund und jederzeit pausierbar. Die Zahlen rechnet weiter Netzblick; die KI kann sich trotzdem irren.` }),
      kiTermsHint());
    const usable = s.installed || s.otherInstalled;
    box.append(h('label', { class: 'check-row' },
      h('input', { type: 'checkbox', checked: state.settings.kiChat ? true : null, onchange: (e) => { state.settings.kiChat = e.target.checked; saveSettings(state.settings); if (!e.target.checked) ki.kiUnload(); } }),
      h('span', { text: usable ? 'KI-Chat verwenden' : 'KI-Chat verwenden, sobald das Modell geladen ist' })));
    const loading = kiDl.running || s.downloading;
    if (loading || (kiDl.paused && kiDl.loaded > 0 && !s.installed)) {
      box.append(h('div', { class: 'ki-progress' },
        h('progress', { max: '100', value: String(kiPct()) }),
        h('span', { class: 'hint', text: `${gb(kiDl.loaded)} von ${gb(kiDl.total)}${loading ? ' · lädt im Hintergrund, du bekommst Bescheid, wenn der Geist bereit ist' : ' · pausiert'}` })));
      if (kiDl.error) box.append(h('p', { class: 'hint hint--warn', text: kiDl.error }));
      box.append(loading
        ? h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => pauseKiDownload() }, 'Pausieren')
        : h('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: () => startKiDownload() }, 'Fortsetzen'));
    } else if (s.installed) {
      box.append(h('p', { class: 'hint', text: `Sprachmodell ist auf dem Gerät (${gb(ki.MODEL.size)}).` }));
    } else if (s.otherInstalled) {
      box.append(h('p', { class: 'hint', text: `Es gibt ein neues Sprachmodell (${ki.MODEL.name}, ${gb(ki.MODEL.size)}). Bis es geladen ist, antwortet das bisherige; danach wird das alte entfernt. Reicht der Platz nicht für beide, wird das alte vorher entfernt.` }),
        h('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: () => startKiDownload() }, 'Neues Modell laden'));
    } else {
      if (kiDl.error) box.append(h('p', { class: 'hint hint--warn', text: kiDl.error }));
      box.append(h('p', { class: 'hint', text: isDesktop ? 'Das Laden läuft im Hintergrund, du kannst Netzblick normal weiter verwenden.' : `Am besten im WLAN laden${s.freeGb != null ? `; frei sind ${num(s.freeGb, 1)} GB` : ''}.` }),
        h('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: () => startKiDownload() }, `Sprachmodell laden (${gb(ki.MODEL.size)})`));
    }
    if (usable || kiDl.loaded > 0) {
      box.append(h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: async (e) => {
        if (!sure) { sure = true; e.currentTarget.textContent = 'Wirklich entfernen?'; return; }
        await ki.kiRemove().catch(() => {});
        Object.assign(kiDl, { running: false, paused: false, loaded: 0, error: null });
        state.settings.kiChat = false;
        state.settings.kiAuto = false;
        saveSettings(state.settings);
        sure = false;
        kiDlTick();
        render(true);
      } }, usable ? 'Sprachmodell entfernen' : 'Download verwerfen'));
    }
  };
  let last = 0;
  const onTick = () => {
    // Fortschritt höchstens zweimal pro Sekunde neu zeichnen, Statuswechsel sofort
    const now = Date.now();
    if (kiDl.running && now - last < 500) return;
    last = now;
    render(!kiDl.running);
  };
  kiDl.listeners.add(onTick);
  render(false);
  return box;
}

/** DATEN für die KI: Monate, Jahr, Tarif, Grundlast, Spitzen, Tagesverlauf, Hinweise (10 Minuten gemerkt) */
async function kiContext(api) {
  if (state.kiCtx && Date.now() - state.kiCtx.at < 10 * 60e3) return state.kiCtx.v;
  const now = new Date();
  const cons = state.mps.filter((m) => m.flows.consumption);
  const from = new Date(now.getFullYear(), now.getMonth() - 12, 1);
  const byMonth = new Map();
  for (const mp of cons) {
    const r = await state.store.load(mp, 'consumption', from, now, 'daily').catch(() => null);
    for (const p of (r && r.points) || []) {
      if (p.v == null) continue;
      const k = `${p.t.getFullYear()}-${p.t.getMonth()}`;
      byMonth.set(k, (byMonth.get(k) || 0) + p.v);
    }
  }
  const months = [];
  for (let i = 12; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const v = byMonth.get(`${d.getFullYear()}-${d.getMonth()}`);
    if (v == null) continue;
    const label = `${MONTHS_SHORT[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${String(d.getFullYear()).slice(2)}` : ''}${i === 0 ? ' (bisher)' : ''}`;
    months.push({ label, kwh: Math.round(v) });
  }
  const full = months.filter((m) => !m.label.endsWith('(bisher)'));
  const yStart = new Date(now.getFullYear(), 0, 1);
  let yearKwh = 0;
  for (const [k, v] of byMonth) if (Number(k.split('-')[0]) === now.getFullYear()) yearKwh += v;
  const cost = await api.cost(yStart, now).catch(() => null);
  const f = await ensureFacts();
  const pk = await api.peak(new Date(now - 30 * 864e5), now).catch(() => null);
  const pr = await api.profile(30).catch(() => null);
  const all = (state.settings.supplier && state.settings.supplier.all) || null;
  const hh = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const v = {
    today: dateNum(now),
    meters: cons.length,
    hasPv: state.mps.some((m) => m.flows.feedin),
    months,
    year12: full.length >= 12 ? full.slice(-12).reduce((a, m) => a + m.kwh, 0) : null,
    thisYear: yearKwh ? { kwh: Math.round(yearKwh), cost: cost ? euro(cost.total) : null, withSupplier: cost ? cost.withSupplier : false } : null,
    tariff: hasTariff() && all ? `${all.name ? `${all.name}, ` : ''}${pages.tariffText(all)}` : 'noch nicht eingetragen',
    best: f && f.best ? `${f.best.name}, etwa ${euro(f.best.total)} im Jahr${f.yearCost ? ` (dein Tarif etwa ${euro(f.yearCost)})` : ''}` : null,
    baseW: f && f.baseW != null ? Math.round(f.baseW) : null,
    peak: pk ? `${num(pk.kw, 1)} kW am ${dateNum(pk.t)} um ${hh(pk.t)}` : null,
    profile: pr ? `am meisten ${pr.topHour}–${pr.topHour + 1} Uhr (${num(pr.topKwh, 1)} kWh pro Stunde), am wenigsten ${pr.lowHour}–${pr.lowHour + 1} Uhr` : null,
    tips: (state.tips || []).slice(0, 3).map((t) => t.title),
  };
  state.kiCtx = { at: Date.now(), v };
  return v;
}

/* ---------------------------------------------------------------- Gespräche mit dem Geist (nur auf dem Gerät) */
const CHAT_KEY = 'nb.geist.chats';
const CHAT_MAX = 40;
function loadChats() {
  try { const l = JSON.parse(localStorage.getItem(CHAT_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; }
}
function saveChats(list) {
  try { localStorage.setItem(CHAT_KEY, JSON.stringify(list.slice(0, CHAT_MAX))); } catch { /* voll: alte Gespräche fallen weg */ }
}
const newConv = () => ({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, created: Date.now(), updated: Date.now(), title: '', msgs: [] });
/** aktuelles Gespräch: dasselbe im kleinen Fenster und auf der Seite */
let geistConv = null;
function currentConv() {
  if (!geistConv) geistConv = loadChats()[0] && Date.now() - loadChats()[0].updated < 6 * 3600e3 ? loadChats()[0] : newConv();
  return geistConv;
}
function storeConv(conv) {
  if (!conv.msgs.length) return;
  conv.updated = Date.now();
  if (!conv.title) conv.title = (conv.msgs.find((m) => m.who === 'du') || {}).text?.slice(0, 60) || 'Gespräch';
  saveChats([conv, ...loadChats().filter((c) => c.id !== conv.id)]);
}
function clearChats() {
  try { localStorage.removeItem(CHAT_KEY); } catch { /* */ }
  geistConv = null;
}

const GEIST_HELLO = 'Hallo, ich bin der Geist. Frag mich zu deinem Verbrauch, deinen Kosten oder wo du sparen kannst. Ich rechne direkt auf deinem Gerät.';

/**
 * Chat-Ansicht mit dem Geist für das kleine Fenster, das Blatt am Handy und die Seite „Frag den Geist“.
 * Antworten kommen aus dem Daten-Chat; mit KI formuliert das Sprachmodell, die Zahlen rechnet weiter der Daten-Chat.
 */
function chatView({ conv, compact = false, onNav = null, onChange = null, here = null } = {}) {
  const log = h('div', { class: 'chat-log', 'aria-live': 'polite' });
  const input = h('input', { class: 'input', type: 'text', placeholder: 'Frag mich etwas, z. B. „Wie viel im Oktober?“', enterkeyhint: 'send', maxlength: '300', 'aria-label': 'Frage an den Geist' });
  const sendBtn = h('button', { class: 'btn btn--primary', type: 'button' }, 'Senden');
  const mode = h('p', { class: 'hint chat-mode' });
  let busy = false;
  const nav = (page) => { if (onNav) onNav(); goto(page); };
  const pageBtn = (a) => (a && a.page ? h('button', { class: 'btn btn--small', type: 'button', onclick: () => nav(a.page) }, a.label || 'Ansehen') : null);
  const bubble = (who, text, extra = null) => h('div', { class: `chat-msg chat-msg--${who}` },
    who === 'geist' ? geist({ size: compact ? 28 : 34 }) : null, h('div', { class: 'chat-bubble' }, h('p', { text }), extra));
  const scroll = () => { log.scrollTop = log.scrollHeight; };
  const reportBtn = (q, text, p, btn) => {
    const b = h('button', { class: 'link-btn chat-report', type: 'button', onclick: () => {
      const body = `Frage: ${q}\n\nAntwort der KI:\n${text}\n\nWas stimmt nicht?\n`;
      p.textContent = 'Antwort ausgeblendet. Danke für die Meldung!';
      b.remove();
      if (btn) btn.remove();
      const m = conv.msgs.find((x) => x.text === text && x.ki);
      if (m) { m.text = 'Antwort ausgeblendet.'; m.ki = false; storeConv(conv); }
      Promise.resolve(openExternal(`mailto:${PROJECT_MAIL}?subject=${encodeURIComponent('Netzblick: KI-Antwort melden')}&body=${encodeURIComponent(body)}`)).catch(() => {});
    } }, 'Antwort melden');
    return b;
  };
  const draw = () => {
    // Ohne Erklärung zur Seite (oder mit einem laufenden Gespräch) stellt sich der Geist kurz vor
    log.replaceChildren(...(here && !conv.msgs.length ? [] : [bubble('geist', GEIST_HELLO)]));
    let lastQ = '';
    for (const m of conv.msgs) {
      if (m.who === 'du') { lastQ = m.text; log.append(bubble('du', m.text)); continue; }
      const btn = pageBtn(m);
      const el = bubble('geist', m.text, btn);
      if (m.ki) el.querySelector('.chat-bubble').append(reportBtn(lastQ, m.text, el.querySelector('p'), btn));
      log.append(el);
    }
    // Auf den Geist getippt: zuerst sagt er, was auf dieser Seite zu sehen ist (steht nicht im Gesprächsverlauf)
    if (here) log.append(bubble('geist', here.text, pageBtn({ page: here.next[1], label: here.next[0] })));
    requestAnimationFrame(scroll);
  };

  const showMode = async () => {
    const s = await kiState();
    mode.replaceChildren();
    const setup = h('button', { class: 'link-btn', type: 'button', onclick: () => { if (onNav) onNav(); setTimeout(() => openSheet('KI-Chat', h('div', { class: 'helper' }, kiSettingsBox({ heading: false }))), 250); } }, 'KI einrichten');
    if (!s.supported) { mode.textContent = 'Daten-Chat: ich rechne mit deinen Zahlen. Für den KI-Chat braucht es ein neueres Gerät.'; return; }
    if (kiDl.running) { mode.textContent = `Das Sprachmodell lädt (${kiPct()} %); bis dahin antwortet der Daten-Chat.`; return; }
    if (s.installed || s.otherInstalled) {
      mode.append(h('label', { class: 'check-row check-row--inline' },
        h('input', { type: 'checkbox', checked: state.settings.kiChat ? true : null, onchange: (e) => { state.settings.kiChat = e.target.checked; saveSettings(state.settings); if (!e.target.checked) ki.kiUnload(); } }),
        h('span', { text: 'KI-Chat (lokal)' })));
      return;
    }
    mode.append(h('span', { text: 'Mit dem KI-Chat plaudere ich auch frei, alles bleibt auf dem Gerät. ' }), setup);
  };

  const finish = () => { busy = false; sendBtn.textContent = 'Senden'; };
  const send = async (q) => {
    if (busy) { ki.kiStop(); return; }
    q = (q || input.value).trim();
    if (!q) return;
    input.value = '';
    log.append(bubble('du', q));
    conv.msgs.push({ who: 'du', text: q });
    storeConv(conv);
    if (onChange) onChange();
    busy = true;
    const api = chatApi();
    if (!(await kiActive())) {
      const wait = bubble('geist', 'Ich schau nach …');
      log.append(wait); scroll();
      let a = await chat.reply(q, api).catch(() => ({ text: 'Da ist etwas schiefgegangen. Versuch es nochmal oder frag anders.' }));
      // ohne KI kein freies Plaudern: ehrlich sagen statt irgendeine Zahl zu nennen
      if (a.matched === false && a.intent === 'verbrauch') a = { text: 'Darüber kann ich ohne KI-Chat nicht plaudern. Frag mich zu Verbrauch, Kosten, Spitzen, Grundlast oder wo du sparen kannst.' };
      wait.replaceWith(bubble('geist', a.text, pageBtn(a)));
      conv.msgs.push({ who: 'geist', text: a.text, page: a.page || null, label: a.label || null });
      storeConv(conv);
      scroll();
      finish();
      return;
    }
    sendBtn.textContent = 'Stopp';
    const wait = bubble('geist', kiInfo && kiInfo.loaded ? 'Ich denke nach …' : 'Ich wache auf und denke nach …');
    wait.classList.add('chat-msg--denkt');
    log.append(wait); scroll();
    const history = conv.msgs.slice(0, -1).slice(-4).map((m) => ({ role: m.who === 'du' ? 'user' : 'assistant', content: m.text }));
    const [calc, ctx] = await Promise.all([chat.reply(q, api).catch(() => null), kiContext(api).catch(() => null)]);
    const p = wait.querySelector('.chat-bubble p');
    let streamed = '';
    let text;
    try {
      const msgs = ki.buildMessages({ question: q, ctx, calc: calc && calc.matched ? calc.text : null, history });
      const out = await ki.kiGenerate(msgs, (t) => {
        streamed += t;
        wait.classList.remove('chat-msg--denkt');
        p.textContent = ki.cleanAnswer(streamed);
        scroll();
      });
      kiInfo = { ...(kiInfo || {}), loaded: true };
      text = ki.cleanAnswer(out || streamed) || (calc ? calc.text : 'Dazu fällt mir gerade nichts ein.');
    } catch (e) {
      text = calc && calc.matched ? calc.text : 'Die KI ist gerade nicht bereit. Versuch es nochmal.';
      toast(e.message || 'KI-Fehler');
    }
    wait.classList.remove('chat-msg--denkt');
    p.textContent = text;
    const target = calc && calc.matched && calc.page ? calc : null;
    const btn = pageBtn(target);
    if (btn) p.after(btn);
    p.parentElement.append(reportBtn(q, text, p, btn));
    conv.msgs.push({ who: 'geist', text, ki: true, page: target ? target.page : null, label: target ? target.label : null });
    storeConv(conv);
    scroll();
    finish();
  };
  sendBtn.addEventListener('click', () => send());
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  const sugg = (isSimple() || compact ? chat.CHAT_SUGGESTIONS.slice(0, 3) : chat.CHAT_SUGGESTIONS);
  const el = h('div', { class: `chat${compact ? ' chat--compact' : ''}` }, log,
    h('div', { class: 'chips chat-chips' }, ...sugg.map((q) => h('button', { type: 'button', class: 'chip', onclick: () => send(q) }, q))),
    h('div', { class: 'chat-input' }, input, sendBtn), mode);
  draw();
  showMode();
  return { el, send, stop: () => { if (busy) ki.kiStop(); }, focus: () => input.focus() };
}

/** kleines Chat-Fenster unten rechts (Computer, Tablet) bzw. Blatt (Handy) */
const wideScreen = () => window.matchMedia('(min-width: 700px)').matches;
function closeGeistPanel() {
  const p = document.getElementById('geistPanel');
  if (!p) return;
  if (p._chat) p._chat.stop();
  p.remove();
  renderGeistFab();
}
/** Erklärung des Geists zur Seite, die gerade offen ist */
const helpHere = () => helfer.PAGE_HELP[state.page] || null;

function openGeistChat(first = null) {
  const conv = currentConv();
  const here = first ? null : helpHere();
  if (!wideScreen()) {
    const v = chatView({ conv, here, onNav: () => closeSheet() });
    openSheet('Frag den Geist', h('div', { class: 'chat-sheet' }, v.el,
      h('button', { class: 'link-btn chat-all', type: 'button', onclick: () => { closeSheet(); goto('geist'); } }, 'Alle Gespräche')), () => v.stop());
    if (first) v.send(first);
    return;
  }
  closeGeistPanel();
  const v = chatView({ conv, compact: true, here, onNav: () => closeGeistPanel() });
  const panel = h('section', { id: 'geistPanel', class: 'geist-panel', role: 'dialog', 'aria-label': 'Frag den Geist' },
    h('header', { class: 'geist-panel-head' }, geist({ size: 30 }), h('b', { text: 'Frag den Geist' }),
      h('button', { class: 'link-btn', type: 'button', title: 'Neues Gespräch', onclick: () => { geistConv = newConv(); openGeistChat(); } }, 'Neu'),
      h('button', { class: 'link-btn', type: 'button', title: 'Alle Gespräche', onclick: () => { closeGeistPanel(); goto('geist'); } }, 'Alle'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Schließen', onclick: () => closeGeistPanel() }, icon('close'))),
    v.el);
  panel._chat = v;
  document.body.append(panel);
  fillIcons(panel);
  renderGeistFab();
  v.focus();
  if (first) v.send(first);
}
const openFragen = () => openGeistChat();

/** schwebender Geist-Knopf unten rechts wie auf einer Website; abschaltbar */
function renderGeistFab() {
  let fab = document.getElementById('geistFab');
  const show = state.settings.geistFab !== false && !!state.mps.length && state.page !== 'geist' && !document.getElementById('geistPanel') && !(document.getElementById('login') && !document.getElementById('login').hidden);
  // Platz unten, damit der Knopf nichts verdeckt
  document.body.classList.toggle('has-fab', show);
  if (!show) { if (fab) fab.remove(); return; }
  if (fab) return;
  fab = h('button', { id: 'geistFab', class: 'geist-fab', type: 'button', 'aria-label': 'Frag den Geist', title: 'Frag den Geist', onclick: () => openGeistChat() }, geist({ size: 52 }));
  document.body.append(fab);
}

/** Seite „Frag den Geist“: großes Gespräch und frühere Gespräche */
function renderGeistPage(body) {
  closeGeistPanel();
  const list = h('div', { class: 'geist-list' });
  const chatBox = h('div', { class: 'geist-main' });
  const open = (conv) => {
    geistConv = conv;
    const v = chatView({ conv, onChange: () => drawList() });
    chatBox.replaceChildren(v.el);
    drawList();
    v.focus();
  };
  const drawList = () => {
    const chats = loadChats();
    const cur = currentConv();
    list.replaceChildren(...[
      h('div', { class: 'geist-list-head' }, h('h2', { text: 'Gespräche' }),
        h('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: () => open(newConv()) }, 'Neues Gespräch')),
      chats.length ? null : h('p', { class: 'hint', text: 'Noch keine früheren Gespräche. Sie bleiben nur auf diesem Gerät.' }),
      ...chats.map((c) => h('div', { class: `geist-item${c.id === cur.id ? ' on' : ''}` },
        h('button', { class: 'geist-item-open', type: 'button', onclick: () => open(c) },
          h('span', { class: 'geist-item-title', text: c.title || 'Gespräch' }),
          h('span', { class: 'geist-item-date', text: `${dateNum(new Date(c.updated))} · ${c.msgs.filter((m) => m.who === 'du').length} Fragen` })),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Gespräch löschen', onclick: () => {
          saveChats(loadChats().filter((x) => x.id !== c.id));
          if (cur.id === c.id) open(newConv()); else drawList();
        } }, icon('trash')))),
      chats.length ? h('button', { class: 'link-btn', type: 'button', onclick: (e) => {
        if (e.currentTarget.dataset.sure) { clearChats(); open(newConv()); return; }
        e.currentTarget.dataset.sure = '1';
        e.currentTarget.textContent = 'Wirklich alle löschen?';
      } }, 'Alle Gespräche löschen') : null,
      h('label', { class: 'check-row' },
        h('input', { type: 'checkbox', checked: state.settings.geistFab !== false ? true : null, onchange: (e) => { state.settings.geistFab = e.target.checked; saveSettings(state.settings); renderGeistFab(); } }),
        h('span', { text: 'Geist-Knopf unten rechts anzeigen' }))].filter(Boolean));
    fillIcons(list);
  };
  body.append(h('div', { class: 'geist-page' }, chatBox, list));
  open(currentConv());
}

/**
 * Kleine Erklärung des Geists oben auf einer Seite. Von selbst kommt sie nur noch
 *  – auf Wunsch (Einstellungen: „Erklärung vom Geist oben auf jeder Seite“), dann bis „Verstanden“, oder
 *  – nach einer neuen Installation beim ersten Besuch jeder Seite, genau einmal.
 * Sonst sagt der Geist dasselbe, wenn man unten auf ihn tippt.
 */
function pageHelper(page) {
  const help = helfer.PAGE_HELP[page];
  const st = state.settings;
  const always = st.helferPages === true;
  const tour = !always && st.helferIntro === true;
  const closed = !!(st.helferClosed || {})[page];
  // Im Rundgang bleibt die Erklärung stehen, solange die Seite offen ist (sie wird beim Laden mehrmals gezeichnet)
  if (tourPage !== page && !(tour && !closed)) tourPage = null;
  if (!help || !(always || tour) || (closed && tourPage !== page)) return null;
  const close = () => { st.helferClosed = { ...(st.helferClosed || {}), [page]: true }; saveSettings(st); };
  if (tour && !closed) { tourPage = page; close(); } // beim nächsten Besuch ist die Seite frei
  const box = h('aside', { class: 'helper-box', 'aria-label': 'Geist' },
    h('div', { class: 'with-geist' }, geist({ size: 32 }), h('p', { text: help.text })),
    h('div', { class: 'tip-actions' },
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => goto(help.next[1]) }, help.next[0]),
      h('button', { class: 'link-btn', type: 'button', onclick: () => { tourPage = null; close(); box.remove(); } }, 'Verstanden'),
      always ? null : h('button', { class: 'link-btn', type: 'button', onclick: () => {
        tourPage = null;
        st.helferIntro = false;
        saveSettings(st);
        box.remove();
        toast(st.geistFab !== false ? 'In Ordnung. Tipp unten auf den Geist, wenn du eine Erklärung möchtest.' : 'In Ordnung. Erklärungen findest du im Menü unter „Frag den Geist“.');
      } }, 'Keine Erklärungen mehr')));
  return box;
}

/** Einstellungen: wie viel der Ratgeber sagt und ob er Benachrichtigungen schickt */
function ratgeberSettings() {
  const prefs = ratgeber.prefsOf(state.settings);
  const save = (patch) => {
    state.settings.ratgeber = { ...ratgeber.prefsOf(state.settings), ...patch };
    saveSettings(state.settings);
    runRatgeber().catch(() => {});
  };
  const btns = ratgeber.LEVELS.map(([id, label]) => h('button', {
    type: 'button', class: prefs.level === id ? 'on' : '', 'aria-pressed': prefs.level === id ? 'true' : 'false',
    onclick: (e) => {
      btns.forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); });
      save({ level: id });
    },
  }, label));
  return [
    h('div', { class: 'seg seg--small' }, ...btns),
    isNative ? h('label', { class: 'check-row' },
      h('input', { type: 'checkbox', checked: prefs.notify ? true : null, onchange: (e) => save({ notify: e.target.checked }) }),
      h('span', { text: `Benachrichtigungen, höchstens ${prefs.level === 'wichtig' ? 'einmal im Monat' : prefs.level === 'alles' ? 'alle drei Tage' : 'einmal pro Woche'}` })) : null,
    h('label', { class: 'check-row' },
      h('input', { type: 'checkbox', checked: state.settings.helferPages === true ? true : null, onchange: (e) => {
        state.settings.helferPages = e.target.checked;
        if (e.target.checked) state.settings.helferClosed = {}; else state.settings.helferIntro = false;
        saveSettings(state.settings);
      } }),
      h('span', { text: 'Erklärung vom Geist oben auf jeder Seite (sonst nur, wenn du unten auf den Geist tippst)' })),
    h('label', { class: 'check-row' },
      h('input', { type: 'checkbox', checked: state.settings.geistFab !== false ? true : null, onchange: (e) => { state.settings.geistFab = e.target.checked; saveSettings(state.settings); renderGeistFab(); } }),
      h('span', { text: 'Geist-Knopf unten rechts (sonst nur über das Menü „Frag den Geist“)' })),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openSparcheck() }, 'Sparcheck starten')),
  ].filter(Boolean);
}

/** Updates beim Start ohne Rückfrage installieren (Standard); abschaltbar unter Info */
function autoUpdate() {
  try { return localStorage.getItem('nb.autoUpdate') !== '0'; } catch { return true; }
}

function setAutoUpdate(on) {
  try { localStorage.setItem('nb.autoUpdate', on ? '1' : '0'); } catch { /* */ }
}

/** Warten, bis kein anderes Fenster (z. B. „Neu in Netzblick“) offen ist, höchstens eine Minute */
async function sheetClosed() {
  for (let i = 0; i < 60 && !$('scrim').hidden; i++) await new Promise((r) => setTimeout(r, 1000));
}

/**
 * Desktop: bei jedem Start nach einer neuen Version sehen (manual: über Info, mit Rückmeldung).
 * Kann sich das Programm selbst aktualisieren, lädt und installiert es auf Knopfdruck; sonst Link zur Download-Seite
 * (dann höchstens einmal am Tag, wegen der Abruf-Grenze der GitHub-Schnittstelle).
 */
async function checkForUpdate({ manual = false } = {}) {
  if (APP_VERSION === 'dev' || !isDesktop) return;
  // Pakete für die Stores von Apple: dort aktualisiert der Store, Netzblick sucht nicht (der Code dafür fällt beim Bauen weg)
  if (typeof __STORE__ !== 'undefined' && __STORE__) { if (manual) toast('Neue Versionen kommen über den App Store.'); return; }
  try {
    if (manual) toast('Suche nach neuer Version …');
    const native = await updater.check().catch(() => ({ supported: false }));
    // Aus dem Microsoft Store oder Mac App Store installiert: der Store aktualisiert, Netzblick sucht nicht selbst
    if (native.store) { if (manual) toast(/Mac/i.test(navigator.userAgent) ? 'Neue Versionen kommen über den App Store.' : 'Neue Versionen kommen über den Microsoft Store.'); return; }
    let version, url = null, notes = '';
    if (native.supported) {
      if (!native.update) { if (manual) toast(`Du hast die neueste Version (${APP_VERSION}).`); return; }
      version = native.update.version;
      notes = (native.update.notes || '').trim();
      if (notes === `Netzblick ${version}`) notes = '';
    } else {
      if (!manual) {
        if (!dueForCheck(localStorage.getItem('nb.updateCheck'))) return;
        localStorage.setItem('nb.updateCheck', String(Date.now()));
      }
      const rel = await latestRelease(http);
      if (!rel || !isNewer(rel.version, APP_VERSION)) { if (manual) toast(`Du hast die neueste Version (${APP_VERSION}).`); return; }
      version = rel.version; url = rel.url;
    }
    // Beim Start ohne Rückfrage: im Hintergrund laden, Signatur prüfen, installieren und neu starten.
    // Klappt das nicht, kommt das Fenster mit „Jetzt aktualisieren“ wie bisher.
    let autoError = null;
    if (!manual && !url && autoUpdate()) {
      await sheetClosed();
      toast(`Netzblick ${version} wird installiert, das Programm startet gleich neu.`);
      try { await updater.install(); return; } catch (e) { autoError = e; }
    }
    if (!manual && !autoError && localStorage.getItem('nb.updateSkip') === version) return;
    const status = h('p', { class: 'hint', hidden: !autoError, text: autoError ? `Die automatische Aktualisierung hat nicht geklappt (${autoError.message}).` : '' });
    const go = h('button', { class: 'btn btn--primary', type: 'button' }, url ? 'Herunterladen' : 'Jetzt aktualisieren');
    go.addEventListener('click', async () => {
      if (url) { closeSheet(); openExternal(url); return; }
      go.disabled = true; go.textContent = 'Wird geladen …';
      status.hidden = false; status.textContent = 'Netzblick lädt die neue Version, prüft sie und startet danach neu.';
      try {
        await updater.install();
      } catch (e) {
        go.disabled = false; go.textContent = 'Nochmal versuchen';
        status.textContent = `Das hat nicht geklappt (${e.message}). Du kannst die neue Version auch selbst herunterladen.`;
        status.append(' ', h('button', { class: 'link-btn', type: 'button', onclick: () => openExternal(RELEASES_PAGE) }, 'Download-Seite öffnen'));
      }
    });
    const body = h('div', { class: 'whatsnew' },
      h('p', { text: url
        ? `Netzblick ${version} ist da (du hast ${APP_VERSION}). Lade die neue Version herunter und installiere sie über die bisherige, deine Einstellungen bleiben erhalten.`
        : `Netzblick ${version} ist da (du hast ${APP_VERSION}). Das Programm lädt sie, prüft die Signatur, installiert sie und startet neu. Einstellungen und Anmeldung bleiben erhalten.` }),
      notes ? h('div', { class: 'update-notes', text: notes }) : null,
      status,
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { try { localStorage.setItem('nb.updateSkip', version); } catch { /* */ } closeSheet(); } }, manual ? 'Später' : 'Diese Version auslassen'),
        go));
    if (!manual) await sheetClosed();
    openSheet('Neue Version', body);
  } catch {
    if (manual) toast('Keine Verbindung zu GitHub, versuch es später noch einmal.');
  }
}

/** Einmal pro Version zeigen, was neu ist (nicht in Demo-Links und Web-Vorschau). Neue Installation: Ansicht wählen */
function showWhatsNew() {
  const fresh = PARAMS.has('demo') && PARAMS.get('erststart') === '1'; // Demo-Link: die Ersteinrichtung ansehen
  if (!fresh && (PREVIEW || PARAMS.has('demo') || APP_VERSION === 'dev')) return false;
  const major = APP_VERSION.split('.').slice(0, 2).join('.');
  let prev = null;
  if (!fresh) try { prev = localStorage.getItem('nb.seenVersion'); if (prev === major) return false; localStorage.setItem('nb.seenVersion', major); } catch { return false; }
  if (fresh || (!prev && !state.settings.mode)) {
    // Ersteinrichtung: der Geist führt einmal durch die Seiten, wenn man das Häkchen lässt
    if (fresh) state.settings.helferClosed = {};
    if (fresh || state.settings.helferIntro == null) { state.settings.helferIntro = true; saveSettings(state.settings); }
    setTimeout(() => openModeChoice(undefined, { intro: true }), 700);
    return true;
  }
  const items = [
    ['external', 'Im Portal holen (Beta): Netzblick öffnet das Portal deines Netzbetreibers in einem eigenen Fenster. Anmelden, Datei herunterladen, fertig. Für alle, bei denen sich Netzblick nicht selbst anmelden kann.'],
    ['list', 'Der Datei-Import liest jetzt auch Excel und mehr Formate. Er zeigt, was er erkannt hat, und erinnert dich, wenn deine Werte alt sind.'],
    ['link', 'Salzburg Netz: direkt verbinden mit einem API-Schlüssel, den du im Serviceportal erstellst (Beta). Neue Werte kommen dann von selbst.'],
    ['sun', 'Einspeisung mit eigenen Kennzahlen: dein bester Tag und wie viel zu Mittag kommt.'],
    ['chart', 'Vergleiche zählen nur Tage, für die es beide Werte gibt. Die Hochrechnung fürs Jahr folgt dem Verlauf des Vorjahrs.'],
    ['spot', 'Börsenpreis und dynamische Tarife: Fällt die eine Quelle aus, holt Netzblick die Preise bei einer zweiten.'],
    ['mail', 'Etwas passt nicht oder fehlt? Schreib es uns: „Feedback geben“ ganz unten im Menü.'],
  ];
  const body = h('div', { class: 'whatsnew' },
    h('ul', { class: 'whatsnew-list', role: 'list' }, ...items.map(([ic, text]) => h('li', {}, icon(ic), h('span', { text })))),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => closeSheet() }, 'Schließen'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { closeSheet(); setTimeout(() => goto('savings'), 250); } }, 'Zu „Sparen“')));
  setTimeout(() => openSheet(`Neu in Netzblick ${major}`, body), 700);
  return true;
}

/**
 * Widget am Startbildschirm (Android): Verbrauch gestern, im laufenden Monat und höchste Viertelstunde des Monats,
 * über alle Verbrauchs-Zählpunkte. Aus dem Zwischenspeicher, sonst eine Abfrage je Zählpunkt. Nicht in der Demo.
 */
async function updateWidgetData() {
  if (state.demo || state.imported || !isNative || isIOS) return;
  const mps = state.mps.filter((m) => m.flows.consumption);
  if (!mps.length) return;
  // für den Abruf im Hintergrund (Widget holt selbst, wenn „Angemeldet bleiben“ aktiv ist)
  configureWidget({
    limitKw: POWER_TARIFF.limitKw,
    meters: mps.map((m) => {
      const f = m.flows.consumption;
      const daily = f.daily.length ? f.daily : f.q15 ? [f.q15] : [];
      return { account: m.accountId, id: m.id, daily: daily.map((r) => r.id), type: (daily[0] || f.q15 || {}).type || 'MeterReadingSequence', ...(f.q15 ? { q15: f.q15.id } : {}) };
    }),
  });
  const today = startOfDay(new Date());
  const yesterday = addDays(today, -1);
  const mStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const from = yesterday < mStart ? new Date(yesterday.getFullYear(), yesterday.getMonth(), 1) : mStart;
  try {
    const res = await Promise.all(mps.map(async (mp) => {
      const r = await state.store.load(mp, 'consumption', from, addDays(today, 1), 'daily');
      const peak = await state.store.maxPower(mp, 'consumption', mStart, new Date()).catch(() => null);
      return { pts: r.points, peak };
    }));
    let yday = null, month = null, last = null, peak = null;
    for (const { pts, peak: pk } of res) {
      for (const p of pts) {
        if (p.v == null) continue;
        if (p.t >= yesterday && p.t < today) yday = (yday || 0) + p.v;
        if (p.t >= mStart && p.t < addDays(today, 1)) month = (month || 0) + p.v;
        if (!last || p.t > last) last = p.t;
      }
      if (pk && pk.kw != null && (!peak || pk.kw > peak)) peak = pk.kw;
    }
    const now = new Date();
    await updateWidget({
      yesterday: yday != null ? `${num(yday, 1)} kWh` : '–',
      yesterdayLabel: yday != null ? 'Gestern' : 'Gestern (noch keine Werte)',
      month: month != null ? `${num(month, 0)} kWh` : '–',
      monthLabel: MONTHS_LONG[today.getMonth()],
      peak: peak != null ? `${num(peak, 1)} kW` : '–',
      peakOver: peak != null && peak > POWER_TARIFF.limitKw,
      stand: `Stand ${dateNum(now).slice(0, 6)} ${time(now)} Uhr${last ? `, Werte bis ${dateNum(last).slice(0, 6)}` : ''}`,
    });
  } catch { /* Widget ist optional */ }
}

async function loadReadings() {
  updateWidgetData();
  for (const mp of state.mps) {
    state.store.latestReading(mp, 'consumption').then((r) => {
      if (r) { state.readings.set(mp.id, r); renderReading(true); }
    });
  }
}

function renderHeader() {
  const mps = selectedMps();
  const names = state.settings.meterNames;
  const demo = state.demo ? ', Demo' : state.auto ? ', Beta' : state.imported ? ', Datei-Import' : '';
  if (mps.length > 1) {
    const all = mps.length === state.mps.length;
    $('meterName').textContent = all ? 'Alle Zählpunkte' : `${mps.length} von ${state.mps.length} Zählpunkten`;
    $('meterSub').textContent = all ? `${state.mps.length} Zählpunkte, zusammengezählt${demo}` : mps.map((m) => meterLabel(m, names, { compact: true })).join(', ');
  } else {
    const mp = mps[0];
    if (!mp) { $('meterName').textContent = 'Kein Zählpunkt'; $('meterSub').textContent = ''; }
    else {
      const pod = podFor(mp.id);
      const custom = !!names[mp.id];
      $('meterName').textContent = meterLabel(mp, names, { compact: !custom });
      const a = mp.address;
      const where = pod && pod.address ? pod.address : a && a.street ? `${a.street} ${a.houseNumber || ''}, ${a.city || ''}`.trim() : '';
      const parts = [custom ? compactId(mp.id) : null, where, pod && pod.meterNr ? `Zähler ${pod.meterNr}` : null].filter(Boolean);
      $('meterSub').textContent = (parts.join(', ') || mp.id) + demo;
    }
  }
  renderReading(false);
  syncNav();
}

function renderReading(animate) {
  const box = $('readingBox');
  const mps = selectedMps();
  if (mps.length !== 1) { box.hidden = true; return; }
  const r = state.readings.get(mps[0].id);
  if (!r) { box.hidden = true; return; }
  box.hidden = false;
  setCounter($('counter'), r.reading, { animate });
  $('readingTime').textContent = `Stand ${dateShort(r.t)}, ${time(r.t)} Uhr`;
}

function renderControls() {
  document.querySelectorAll('#periodTabs button').forEach((b) => {
    const on = b.dataset.kind === state.period.kind;
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.classList.toggle('on', on);
  });
  $('usageTitle').textContent = state.flow === 'feedin' ? 'Einspeisung' : 'Verbrauch';
  $('periodTitle').textContent = periodTitle(state.period);
  $('periodTitle').setAttribute('aria-label', `${periodTitle(state.period)}, Zeitraum wählen`);
  const p = state.period;
  const canShift = p.kind !== 'total';
  $('prevBtn').disabled = !canShift;
  $('nextBtn').disabled = !canShift || shiftPeriod(p, 1).start > new Date();
  renderChips();
}

function renderChips() {
  const c = $('chips');
  c.textContent = '';
  const cmpLabel = { prev: 'Vorperiode', yoy: 'Vorjahr', none: 'aus' }[state.settings.compareMode];
  if (state.period.kind !== 'total') {
    c.append(h('button', { class: 'chip', type: 'button', 'data-x': '', onclick: openCompareSheet }, icon('compare'), `Vergleich: ${cmpLabel}`));
  }
  const flows = availableFlows();
  if (flows.length > 1) {
    c.append(h('button', {
      class: 'chip', type: 'button',
      onclick: () => { state.flow = state.flow === 'consumption' ? 'feedin' : 'consumption'; renderChips(); refresh(); },
    }, state.flow === 'consumption' ? 'Bezug' : 'Einspeisung'));
  }
  const f = state.filters;
  const active = filtersActive(f);
  c.append(h('button', { class: 'chip' + (active ? ' chip--on' : ''), type: 'button', 'data-x': '', onclick: openFilterSheet }, icon('filter'), active ? 'Filter' : 'Filtern'));
  if (state.mps.length > 1 && state.selected.length < state.mps.length) {
    c.append(h('button', {
      class: 'chip chip--active', type: 'button', 'aria-label': 'Alle Zählpunkte anzeigen',
      onclick: () => setSelection(state.mps.map((m) => m.id)),
    }, `${state.selected.length} von ${state.mps.length} Zählpunkten`, icon('close')));
  }
  if (f.weekdays.some((x) => !x)) {
    c.append(h('button', {
      class: 'chip chip--active', type: 'button', 'aria-label': 'Wochentag-Filter entfernen',
      onclick: () => { state.filters.weekdays = [true, true, true, true, true, true, true]; renderChips(); renderAll(); },
    }, weekdayLabel(f.weekdays), icon('close')));
  }
  if (hourFilterActive(f)) {
    c.append(h('button', {
      class: 'chip chip--active', type: 'button', 'aria-label': 'Tageszeit-Filter entfernen',
      onclick: () => { state.filters.hours = [0, 24]; renderChips(); renderAll(); },
    }, `${f.hours[0]}–${f.hours[1]} Uhr`, icon('close')));
  }
}

function weekdayLabel(w) {
  const on = w.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  if (on.length === 5 && on.join() === '0,1,2,3,4') return 'Werktage';
  if (on.length === 2 && on.join() === '5,6') return 'Wochenende';
  const parts = [];
  let start = null;
  for (let i = 0; i <= 7; i++) {
    if (w[i] && start == null) start = i;
    if ((!w[i] || i === 7) && start != null) {
      const end = i - 1;
      parts.push(end - start >= 2 ? `${WEEKDAYS_SHORT[start]}–${WEEKDAYS_SHORT[end]}` : WEEKDAYS_SHORT.slice(start, end + 1).join(', '));
      start = null;
    }
  }
  return parts.join(', ');
}

/* ================================================================ Laden */
async function refresh({ force = false } = {}) {
  const seq = ++state.loadSeq;
  state.loading = true;
  document.body.classList.add('is-loading');
  $('banner').hidden = true;
  try {
    const first = firstDataDate(state.mps, state.flow);
    if (state.period.kind === 'total') {
      state.period = makePeriod('total', new Date(), { firstDate: first || undefined });
      renderControls();
    }
    const view = await loadView(state.store, {
      mps: viewMps(),
      flow: state.flow,
      period: state.period,
      compareMode: state.settings.compareMode,
      // Monatsspitzen für den Leistungspreis ab 2028 (das Leistungsdiagramm lädt den Rest selbst nach)
      peaksFrom: state.flow === 'consumption' ? POWER_TARIFF.since : null,
    }, { force });
    if (seq !== state.loadSeq) return;
    // Am Monatsersten gibt es vom laufenden Monat noch keine Werte: beim Start dann den Vormonat zeigen, keine leere Seite
    if (state.period === state.startPeriod && !view.perMp.some((x) => x.cur.points.some((p) => p.v != null))) {
      const prev = shiftPeriod(state.period, -1);
      state.startPeriod = null;
      if (first && first < prev.end) { state.period = prev; renderControls(); return refresh({ force }); }
    }
    if (state.flow === 'consumption') {
      await ensureZoneCatalog();
      await ensureSpot(state.period.start, state.period.end, viewMps().map((m) => m.id));
    } else {
      if (feedinNeedsMarket(state.settings)) await loadFeedinMarket().catch(() => null);
      if (feedinNeedsSpot(state.settings)) await ensureSpot(state.period.start, state.period.end, [], { force: true });
    }
    if (seq !== state.loadSeq) return;
    state.view = view;
    state.error = null;
    renderAll();
    autoNotice();
    if (view.stale) showBanner('Keine Verbindung zum Portal. Angezeigt werden gespeicherte Werte.', false);
  } catch (e) {
    if (seq !== state.loadSeq) return;
    state.error = e;
    if (e.code === 'AUTH_EXPIRED') {
      showLogin('Sitzung abgelaufen. Bitte neu anmelden.');
      return;
    }
    showBanner(e instanceof ApiError ? e.message : 'Die Daten konnten nicht geladen werden.', true);
  } finally {
    if (seq === state.loadSeq) {
      state.loading = false;
      document.body.classList.remove('is-loading');
    }
  }
}

function showBanner(msg, retry) {
  const b = $('banner');
  delete b.dataset.auto;
  b.textContent = '';
  b.append(icon('warn'), h('span', { text: msg }));
  if (retry) b.append(h('button', { class: 'btn btn--small', type: 'button', onclick: () => refresh({ force: true }) }, 'Erneut laden'));
  b.hidden = false;
}

/* ================================================================ Darstellung */
function derive() {
  const v = state.view;
  const f = state.filters;
  const names = state.settings.meterNames;
  const per = v.perMp.map((x) => ({
    mp: x.mp,
    name: meterLabel(x.mp, names, { compact: true }),
    color: meterColor(x.mp),
    cur: applyFilters(x.cur.points, f, x.cur.fine),
    cmp: x.cmp ? applyFilters(x.cmp.points, f, x.cmp.fine) : null,
    peak: x.peak,
    monthPeaks: x.monthPeaks,
  }));
  const combined = per.length === 1 ? per[0].cur : mergeSum(per.map((x) => x.cur));
  const combinedCmpRaw = v.comparePeriod && per.length && per.every((x) => x.cmp) ? (per.length === 1 ? per[0].cmp : mergeSum(per.map((x) => x.cmp))) : null;
  const res = v.fine ? 'original' : v.res === 'original' ? 'daily' : v.res;
  const baseWindow = baseHoursNow();
  const stats = computeStats(combined, res, { baseWindow });
  const cut = combinedCmpRaw ? likeForLikeCut(v.period, v.comparePeriod, combined, v.fine) : null;
  // Tage zählen vor dem Filtern: „nur Wochenenden“ ist keine Lücke
  const raw = (k) => mergeSum(v.perMp.map((x) => x[k].points));
  const shared = combinedCmpRaw && (v.fine || v.res === 'daily') ? sharedDays(v.period, raw('cur'), v.comparePeriod, raw('cmp'), cut) : null;
  const cmpForDelta = combinedCmpRaw ? combinedCmpRaw.filter((p) => (!cut || p.t < cut) && (!shared || shared.cmp(p.t))) : null;
  const cmpStats = cmpForDelta ? computeStats(cmpForDelta, res, { baseWindow }) : null;
  if (cmpStats && shared) Object.assign(cmpStats, { sharedDays: shared.days, against: computeStats(combined.filter((p) => shared.cur(p.t)), res, { baseWindow }).total });
  const d = { v, per, combined, combinedCmpRaw, res, stats, cut, cmpStats };
  if (v.period.kind === 'year' && cut && cmpStats && !shared) d.lastYear = { total: computeStats(combinedCmpRaw, res).total, same: cmpStats.total };
  d.costs = periodCosts(d);
  return d;
}

function renderAll() {
  if (!state.view) return;
  const d = derive();
  renderHero(d);
  renderMain(d);
  renderPower(d);
  renderBillForecast();
  renderKpis(d);
  renderCosts(d);
  renderAnalysis(d);
  renderTable(d);
  renderFoot(d);
  if (state.scrollTo) {
    const target = $(state.scrollTo);
    state.scrollTo = null;
    if (target && !target.hidden) requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }
}

/** Jahresabrechnung voraussichtlich (Nachzahlung/Guthaben), wenn Tarif und Teilbeträge bekannt sind */
function renderBillForecast() {
  const el = $('billForecast');
  if (state.flow !== 'consumption') { el.textContent = ''; return; }
  pages.billingBanner(el, pageCtx(), viewMps());
  renderRatgeber();
}

/* ---------- Kosten: Lieferant (eingegeben) + Netz + Steuern und Abgaben */
const hasSupplierPrice = () => state.mps.some((m) => supplierFor(state.settings, m.id));
/** Version 1.0/1.1: ein Gesamtpreis inkl. Netz; gilt, bis ein Lieferantenpreis eingetragen ist */
const legacyActive = () => state.settings.pricePerKwh != null && !hasSupplierPrice();
function legacyCost(kwhValue, days) {
  const s = state.settings;
  if (s.pricePerKwh == null || kwhValue == null) return null;
  return kwhValue * s.pricePerKwh + (s.feePerMonth || 0) * (days / 30.437);
}

function costOptions(mp) {
  const pod = podFor(mp.id);
  return {
    tariffClass: tariffClassOf(pod),
    household: !pod || !pod.loadProfileCode || pod.loadProfileCode === 'H0',
    supplier: supplierForMeter(mp),
    supplierAt: supplierAtForMeter(mp),
    meterType: state.settings.meterType || 'three',
    // dynamischer Tarif: Börsenpreise (vorher mit ensureSpot laden)
    spotAt: state.spot ? (t, iv) => state.spot.at(t, iv) : null,
  };
}

/** Preiszonen-Tarife, die den Monatspreisen der Tarifliste folgen: Liste laden (12 Stunden im Gerät) */
async function ensureZoneCatalog() {
  if (!needsZoneCatalog(state.settings)) return;
  try { setZoneSource(zoneSourceOf(await loadCatalog(http))); } catch { /* ohne Liste gelten die gespeicherten Preise */ }
}

/** Lieferantenpreis je Zählpunkt; Grundgebühr auf Wunsch nur einmal je Adresse (beim ersten Zählpunkt) */
function supplierForMeter(mp) {
  const sup = supplierFor(state.settings, mp.id);
  const s = state.settings.supplier || {};
  const own = (s.meters && s.meters[mp.id]) || {};
  const first = state.mps.find((m) => m.flows.consumption);
  if (sup && s.all && s.all.gpOnce && first && mp.id !== first.id && own.gp == null) return { ...sup, gp: 0 };
  return sup;
}

/** Mit früheren Tarifen: je Zeitpunkt der damals gültige Preis; ohne Historie null (dann gilt supplier) */
function supplierAtForMeter(mp) {
  if (pricePeriods(state.settings).length < 2) return null;
  const first = state.mps.find((m) => m.flows.consumption);
  const notFirst = !!first && mp.id !== first.id;
  return supplierTimeline(state.settings, mp.id, { skipGp: (t) => notFirst && t.kind === 'dynamic' && !!t.gpOnce });
}

/** Börsenpreise für einen Zeitraum laden, falls ein Zählpunkt einen dynamischen Tarif hat */
async function ensureSpot(from, to, ids = state.mps.map((m) => m.id), { force = false } = {}) {
  if (!state.spot || (!force && !anyDynamic(state.settings, ids))) return true;
  try {
    await state.spot.ensure(from, to);
    state.spotError = null;
    return true;
  } catch (e) {
    state.spotError = e;
    return false;
  }
}

function periodCosts(d) {
  if (d.stats.total == null) return null;
  const filtered = filtersActive(state.filters);
  if (state.flow === 'feedin') {
    // Einspeisung: Erlös mit dem jeweils gültigen Einspeisetarif
    const r = feedinRevenue(d.per.flatMap((x) => x.cur), state.settings, { spotAt: state.spot ? (t, iv) => state.spot.at(t, iv) : null, fine: d.v.fine });
    return { feedin: true, ...r, tariff: feedinPeriods(state.settings).length > 0, filtered };
  }
  if (state.flow !== 'consumption') return null;
  if (legacyActive()) {
    const days = filtered ? 0 : d.stats.days || 0;
    return { legacy: true, total: legacyCost(d.stats.total, days), coveredDays: days };
  }
  let from = null, to = null;
  if (!filtered && d.stats.last) {
    from = d.v.period.start;
    const lastDay = addDays(startOfDay(d.stats.last), 1);
    to = lastDay < d.v.period.end ? lastDay : d.v.period.end;
  }
  const peaksOf = (x) => (x.monthPeaks ? new Map(x.monthPeaks.filter((m) => m.kw != null).map((m) => [m.key, m.kw])) : null);
  const c = sumCosts(d.per.map((x) => meterCost(x.cur, { fine: d.v.fine, from, to, peaks: peaksOf(x), ...costOptions(x.mp) })));
  c.coveredDays = from && to ? daysBetween(from, to) : 0;
  c.filtered = filtered;
  return c;
}

function renderHero(d) {
  const { v, stats, cmpStats, cut } = d;
  const flowWord = state.flow === 'feedin' ? 'Einspeisung' : 'Verbrauch';
  const filtered = filtersActive(state.filters);
  $('heroLabel').textContent = `${flowWord}${filtered ? ' (gefiltert)' : ''}, ${periodTitle(v.period)}`;
  countUp($('heroValue'), stats.total, (x) => num(x, stats.total >= 100 ? 0 : 1));

  const delta = $('heroDelta');
  delta.textContent = '';
  const base = cmpStats && cmpStats.sharedDays != null ? cmpStats.against : stats.total;
  if (cmpStats && cmpStats.total && base != null) {
    const ch = (base - cmpStats.total) / cmpStats.total;
    const more = ch > 0.005, less = ch < -0.005;
    const good = state.flow === 'feedin' ? more : less;
    const word = more ? 'mehr als' : less ? 'weniger als' : 'gleich viel wie';
    delta.append(
      h('span', { class: 'delta-ic ' + (more || less ? (good ? 'is-good' : 'is-bad') : ''), html: more ? icons.up : less ? icons.downArrow : '' }),
      h('span', { class: 'delta-text' }, more || less ? h('b', { text: pct(Math.abs(ch)) }) : null, `${more || less ? ' ' : ''}${word} ${periodShortName(v.comparePeriod)}`),
    );
    if (cmpStats.sharedDays != null) delta.append(h('span', { class: 'delta-sub', text: `${cmpStats.sharedDays === 1 ? 'an dem einen Tag, für den' : `an den ${num(cmpStats.sharedDays, 0)} Tagen, für die`} es beide Werte gibt: ${num(base)} statt ${num(cmpStats.total)} kWh` }));
    else if (cut) delta.append(h('span', { class: 'delta-sub', text: `bis zum gleichen Zeitpunkt (${num(cmpStats.total)} kWh)` }));
    else delta.append(h('span', { class: 'delta-sub', text: `${num(cmpStats.total)} kWh` }));
  } else if (v.comparePeriod && stats.total != null) {
    delta.append(h('span', { class: 'delta-sub', text: `Keine Vergleichswerte für ${periodShortName(v.comparePeriod)}` }));
  } else if (stats.total == null) {
    // auch in der einfachen Ansicht gleich sagen, warum hier nichts steht
    delta.append(h('span', { class: 'delta-text', text: filtered ? 'Mit diesem Filter bleiben keine Werte übrig.'
      : state.imported && !state.auto ? 'In deinen Dateien gibt es für diesen Zeitraum keine Werte.'
        : v.period.end > startOfDay(new Date()) ? 'Noch keine Werte. Das Portal liefert sie meist einen Tag später.' : 'Für diesen Zeitraum gibt es keine Werte.' }));
  }

  const extra = $('heroExtra');
  extra.textContent = '';
  const fc = filtered ? null : forecast(v.period, stats, { lastYear: d.lastYear, feedin: state.flow === 'feedin' });
  if (fc) extra.append(h('div', { class: 'pill' }, h('span', { text: 'Hochrechnung' }), h('b', { text: kwh(fc) })));
  const c = d.costs;
  const periodDays = daysBetween(v.period.start, v.period.end);
  const toTariff = () => goto('tariff');
  if (c && c.feedin) {
    if (c.pricedKwh > 0) {
      extra.append(h('div', { class: 'pill' }, h('span', { text: filtered ? 'Erlös der Auswahl' : 'Erlös ca.' }), h('b', { text: euro(c.revenue) })));
      if (fc && c.kwh) extra.append(h('div', { class: 'pill' }, h('span', { text: 'Erlös hochgerechnet' }), h('b', { text: euro((c.revenue / c.pricedKwh) * fc) })));
    }
    if (!c.tariff) extra.append(h('button', { class: 'pill pill--link', type: 'button', onclick: toTariff }, 'Einspeisetarif eintragen, dann zeigt Netzblick deinen Erlös'));
    else if (c.missingKwh > 0 && c.spot) extra.append(h('div', { class: 'pill' }, h('span', { text: 'Ohne Börsenpreis' }), h('b', { text: kwh(c.missingKwh) })));
  } else if (c && c.legacy) {
    if (c.total != null) extra.append(h('div', { class: 'pill' }, h('span', { text: filtered ? 'Energiekosten' : 'Kosten ca.' }), h('b', { text: euro(c.total) })));
    if (fc && c.total != null) extra.append(h('div', { class: 'pill' }, h('span', { text: 'Kosten hochgerechnet' }), h('b', { text: euro(legacyCost(fc, periodDays)) })));
    extra.append(h('button', { class: 'pill pill--link', type: 'button', onclick: toTariff }, 'Neu: Netzkosten rechnet Netzblick selbst. Preis deines Lieferanten eintragen'));
  } else if (c) {
    const value = c.total != null ? c.total : c.withoutSupplier;
    extra.append(h('div', { class: 'pill' }, h('span', { text: c.total != null ? (filtered ? 'Kosten der Auswahl' : 'Kosten ca.') : 'Netz und Abgaben' }), h('b', { text: euro(value) })));
    if (fc && c.coveredDays) {
      const p = projectCost(c, { kwh: fc, days: periodDays, coveredDays: c.coveredDays });
      if (p != null) extra.append(h('div', { class: 'pill' }, h('span', { text: c.total != null ? 'Kosten hochgerechnet' : 'Netz und Abgaben hochgerechnet' }), h('b', { text: euro(p) })));
    }
    if (c.total == null) extra.append(h('button', { class: 'pill pill--link', type: 'button', onclick: toTariff }, 'Preis deines Lieferanten eintragen, um alle Kosten zu sehen'));
  }
  renderHeroNotices();
}

/** Hinweis, wenn Rabatt oder Bindung beim Lieferanten bald endet */
function contractDue(now = new Date()) {
  const ct = state.settings.contract;
  if (!ct || !ct.end) return null;
  const end = new Date(ct.end + 'T00:00:00');
  if (isNaN(end)) return null;
  const from = addDays(end, -(ct.days || 30));
  const today = startOfDay(now);
  if (today < from || today > addDays(end, 30)) return null;
  return { end, kind: ct.kind || 'rabatt', supplier: ct.supplier || '', daysLeft: Math.round((end - today) / 86400000) };
}

/** Unter der großen Zahl: Rückfrage nach dem Einlesen und Erinnerung an den Vertrag */
function renderHeroNotices() {
  const box = $('heroNotice');
  const all = [askNotice(), reminderNotice()].filter(Boolean);
  box.replaceChildren(...all);
  box.hidden = !all.length;
  fillIcons(box);
}

function reminderNotice() {
  const due = contractDue();
  if (!due) return null;
  const what = due.kind === 'bindung' ? 'Deine Vertragsbindung' : 'Dein Neukundenrabatt';
  const who = due.supplier ? ` bei ${due.supplier}` : '';
  const when = due.daysLeft > 1 ? `endet in ${due.daysLeft} Tagen (${dateNum(due.end)})` : due.daysLeft === 1 ? 'endet morgen' : due.daysLeft === 0 ? 'endet heute' : `ist am ${dateNum(due.end)} ausgelaufen`;
  return h('div', { class: 'notice' }, icon('bell'),
    h('div', { class: 'notice-text' }, h('b', { text: `${what}${who} ${when}.` }), h('span', { text: 'Jetzt ist ein guter Zeitpunkt, Tarife zu vergleichen.' })),
    h('div', { class: 'notice-actions' },
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => openExternal(TARIFF_CALCULATOR) }, 'Tarife vergleichen'),
      h('button', { class: 'btn btn--small btn--quiet', type: 'button', onclick: () => goto('tariff') }, 'Ändern')));
}

/** Preiszonen: Verbrauch je Zone, z. B. „Off-Peak 120 kWh · Shoulder 80 kWh · Peak 60 kWh“ */
function zoneSub(c) {
  const sp = c.supplier;
  if (!sp || !sp.zoneNames || !sp.zoneKwh.some((v) => v > 0)) return null;
  return sp.zoneNames.map((n, i) => `${n} ${num(sp.zoneKwh[i] || 0, 0)} kWh`).join(' · ');
}

/* ---------- Kostenaufstellung */
function renderCosts(d) {
  const panel = $('costPanel');
  const c = d.costs;
  panel.textContent = '';
  if (!c || c.legacy || c.feedin || !c.kwh) { panel.hidden = true; return; }
  panel.hidden = false;
  const T = charts.tokens();
  const parts = costParts(c, T);
  const total = costTotal(c);
  const sup = c.supplier ? supplierFor(state.settings, (d.per[0] || {}).mp?.id) : null;
  const community = !!(state.kpData && state.kpData.pods.some((p) => p.communities && p.communities.some((x) => x.status === 'aktiv')));
  const notes = costNotes(c, { filtered: !!c.filtered, community, spotError: state.spotError, spotLabel: spotSource(state.spot).label });

  panel.append(...[
    h('div', { class: 'panel-head' }, h('h2', { text: 'Kosten' }),
      h('div', { class: 'panel-actions' },
        h('button', { class: 'btn btn--small', type: 'button', onclick: () => goto('tariff') }, icon('euro'), 'Strompreis'),
        h('button', { class: 'btn btn--small', type: 'button', onclick: () => goto('costs') }, icon('wallet'), 'Alle Kosten'))),
    h('p', { class: 'panel-sub', text: `Schätzung für ${periodTitle(d.v.period)}${filtersActive(state.filters) ? ', gefiltert' : ''}` }),
    h('div', { class: 'stackbar', role: 'img', 'aria-label': parts.map((p) => `${p.name} ${pct(p.value / total)}`).join(', ') },
      ...parts.map((p) => h('span', { style: `flex:${Math.max(p.value, 0.0001)};background:${p.color}` }))),
    h('div', { class: 'stackbar-legend' }, ...parts.map((p) => h('span', { class: 'lg' }, h('span', { class: 'lg-key', style: `background:${p.color}` }), `${p.name} ${pct(p.value / total)}`))),
    costTable(c, T, { apSub: d.per.length === 1 && sup && sup.kind === 'fixed' ? `${num(c.kwh, 0)} kWh × ${num(sup.ap, 2)} ct` : zoneSub(c), meters: d.per.length }),
    !c.supplier ? h('button', { class: 'pill pill--link', type: 'button', onclick: () => goto('tariff') }, 'Preis deines Lieferanten eintragen, dann rechnet Netzblick auch die Energie mit') : null,
    h('p', { class: 'note', text: notes.join(' ') }),
  ].filter(Boolean));
  fillIcons(panel);
}

/* ---------- Diagrammart */
const TYPES = [
  { id: 'bar', label: 'Balken', icon: 'bars' },
  { id: 'line', label: 'Linien', icon: 'line' },
  { id: 'area', label: 'Fläche', icon: 'area' },
  { id: 'pie', label: 'Kreis (Aufteilung)', icon: 'pie' },
];

function splitOptions(d) {
  const { v, per, stats } = d;
  const opts = [];
  if (per.length > 1) opts.push({ id: 'meter', label: 'Zählpunkte' });
  if (v.fine) opts.push({ id: 'daypart', label: 'Tageszeit' });
  if ((v.fine || v.res === 'daily') && (stats.days || 0) >= 2) opts.push({ id: 'weekpart', label: 'Wochentage' });
  return opts;
}

function chartTypeFor(d) {
  const bucket = d.v.bucket;
  if (isSimple()) return charts.autoChartType(bucket);
  let t = state.settings.chartTypes[bucket] || charts.autoChartType(bucket);
  if (t === 'pie' && !splitOptions(d).length) t = charts.autoChartType(bucket);
  return t;
}

function renderTypeSeg(d, current) {
  const seg = $('typeSeg');
  seg.textContent = '';
  const canPie = splitOptions(d).length > 0;
  for (const t of TYPES) {
    if (t.id === 'pie' && !canPie) continue;
    seg.append(h('button', {
      type: 'button', class: current === t.id ? 'on' : '', 'aria-pressed': current === t.id ? 'true' : 'false', 'aria-label': t.label, title: t.label,
      onclick: () => {
        state.settings.chartTypes[d.v.bucket] = t.id;
        saveSettings(state.settings);
        renderMain(derive());
      },
    }, icon(t.icon)));
  }
}

function renderMainLegend(d, type, compareName) {
  const el = $('mainLegend');
  el.textContent = '';
  const T = charts.tokens();
  const names = state.settings.meterNames;
  const kind = type === 'bar' ? 'bar' : type === 'pie' ? 'bar' : 'line';
  const candidates = state.mps.filter((m) => m.flows[state.flow]);
  if (candidates.length > 1) {
    for (const mp of candidates) {
      const on = state.selected.includes(mp.id);
      el.append(h('button', {
        type: 'button', class: 'lg lg--btn' + (on ? '' : ' is-off'), 'aria-pressed': on ? 'true' : 'false',
        title: on ? 'Zählpunkt ausblenden' : 'Zählpunkt einblenden', onclick: () => toggleMeter(mp.id),
      }, h('span', { class: 'lg-key lg-key--' + kind, style: `background:${meterColor(mp)}` }), meterLabel(mp, names, { compact: true })));
    }
  } else if (compareName && d.per[0]) {
    el.append(h('span', { class: 'lg' }, h('span', { class: 'lg-key lg-key--' + kind, style: `background:${d.per[0].color}` }), d.per[0].name));
  }
  if (compareName) el.append(h('span', { class: 'lg' }, h('span', { class: 'lg-key lg-key--line lg-key--cmp', style: `background:${T.compare}` }), compareName));
  el.hidden = !el.children.length;
}

/* ---------- Leistung: eigenes Diagramm unter dem Verbrauch (Viertelstunden in kW, Monatsspitzen, 10-kW-Grenze) */

/** Höchste Viertelstunde und Überschreitungen je Zählpunkt */
function powerStats(d) {
  const limit = POWER_TARIFF.limitKw;
  return d.per.map((x) => {
    let best = null, over = 0, units = 0;
    if (d.v.fine) {
      for (const p of x.cur) {
        if (p.v == null) continue;
        const kwv = p.v * 4;
        units++;
        if (!best || kwv > best.kw) best = { kw: kwv, t: p.t };
        if (kwv > limit) over++;
      }
    } else {
      for (const m of x.monthPeaks || []) {
        if (m.kw == null) continue;
        units++;
        if (!best || m.kw > best.kw) best = { kw: m.kw, t: m.t };
        if (m.kw > limit) over++;
      }
    }
    const cls = tariffClassOf(podFor(x.mp.id));
    return { x, best, over, units, interruptible: cls === 'u' };
  });
}

/** Ohne Viertelstundenwerte (Jahr, Gesamt): Monatsspitzen des ganzen Zeitraums nachladen */
async function loadPowerPeaks(view) {
  if (view.peaksLoading) return;
  view.peaksLoading = true;
  try {
    const now = new Date();
    const to = view.period.end < now ? view.period.end : now;
    const all = await Promise.all(view.perMp.map((x) => state.store.monthlyPeaks(x.mp, 'consumption', view.period.start, to).catch(() => null)));
    if (state.view !== view) return;
    view.perMp.forEach((x, i) => { if (all[i]) x.monthPeaks = all[i]; });
    view.peaksFull = true;
    renderPower(derive());
  } finally {
    view.peaksLoading = false;
  }
}

function renderPower(d) {
  const panel = $('powerPanel');
  const show = state.flow === 'consumption' && d.per.length > 0;
  panel.hidden = !show;
  if (!show) return;
  const { v, per } = d;
  const limit = POWER_TARIFF.limitKw;
  const lineOn = isSimple() || state.settings.powerLimit !== false;
  $('powerSub').textContent = v.fine ? 'Mittlere Leistung je Viertelstunde, je Zählpunkt' : 'Höchste Viertelstunde je Monat, je Zählpunkt';

  const tools = $('powerTools');
  tools.textContent = '';
  tools.append(h('button', {
    type: 'button', class: 'chip chip--line' + (lineOn ? ' on' : ''), 'aria-pressed': lineOn ? 'true' : 'false',
    title: lineOn ? `${limit}-kW-Linie ausblenden` : `${limit}-kW-Linie einblenden`,
    onclick: () => { state.settings.powerLimit = !lineOn; saveSettings(state.settings); renderPower(derive()); },
  }, h('span', { class: 'chip-line' }), `${limit} kW`));

  const legend = $('powerLegend');
  legend.textContent = '';
  if (per.length > 1) legend.append(...per.map((x) => h('span', { class: 'lg' }, h('span', { class: `lg-key ${v.fine ? 'lg-key--line' : 'lg-key--bar'}`, style: `background:${x.color}` }), x.name)));
  legend.hidden = per.length < 2;

  const chartEl = $('powerChart');
  const box = $('powerBox');
  if (!v.fine && !v.peaksFull) {
    loadPowerPeaks(v);
    charts.render(chartEl, { series: [] });
    box.textContent = '';
    box.append(h('p', { class: 'hint' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Lade Monatsspitzen …'));
    $('powerGauges').replaceChildren(h('p', { class: 'hint' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Lade Monatsspitzen …'));
    return;
  }

  const T = charts.tokens();
  let cfg;
  if (v.fine) {
    const axis = bucketAxis(v.period, 'quarter');
    const series = per.map((x) => ({ name: x.name, color: x.color, data: seriesOnAxis(x.cur, axis, 'quarter').map((p) => ({ v: p.v == null ? null : p.v * 4, s: p.s })) }));
    cfg = { bucket: 'quarter', axis, days: daysBetween(v.period.start, v.period.end), series, limit: lineOn ? limit : null };
  } else {
    let axis = bucketAxis(v.period, 'month');
    const maps = per.map((x) => new Map((x.monthPeaks || []).map((m) => [m.start.getTime(), m])));
    const first = axis.findIndex((m) => maps.some((mp) => mp.get(m.getTime()) && mp.get(m.getTime()).kw != null));
    if (first > 0) axis = axis.slice(first);
    const series = per.map((x, i) => ({ name: x.name, color: x.color, data: axis.map((m) => { const e = maps[i].get(m.getTime()); return { v: e ? e.kw : null, t: e ? e.t : null }; }) }));
    cfg = { bucket: 'month', axis, days: daysBetween(v.period.start, v.period.end), series, limit: lineOn ? limit : null };
  }
  charts.render(chartEl, charts.zoomable(charts.powerOption(T, cfg), T, cfg.axis.length));
  renderPowerBox(d);
  renderPowerGauges(d);
}

/** Einfache Ansicht: höchste Viertelstunde je Zählpunkt als Balken mit der 10-kW-Grenze */
function renderPowerGauges(d) {
  const limit = POWER_TARIFF.limitKw;
  const lp = GRID[POWER_YEAR].nm.lpKw;
  const gross = (x) => x * 1.2;
  const stats = powerStats(d);
  const top = Math.max(limit * 1.25, ...stats.map((s) => (s.best ? s.best.kw * 1.1 : 0)));
  const pct = (x) => `${Math.min(100, (x / top) * 100).toFixed(1)}%`;
  const items = stats.map((s) => {
    const name = d.per.length > 1 ? h('span', { class: 'gauge-name', text: s.x.name }) : null;
    if (!s.best) return h('div', { class: 'gauge' }, h('div', { class: 'gauge-head' }, name, h('span', { class: 'gauge-name', text: 'keine Viertelstundenwerte' })));
    const over = s.over > 0 && !s.interruptible;
    let text = s.interruptible
      ? 'Unterbrechbarer Zählpunkt: laut Verordnung ohne Leistungspreis.'
      : over
        ? `Über ${limit} kW: ${d.v.fine ? `${num(s.over, 0)} Viertelstunde${s.over === 1 ? '' : 'n'}` : `${num(s.over, 0)} von ${num(s.units, 0)} Monaten`}.`
        : `Unter ${limit} kW, gut so.`;
    // wann die Spitzen meist auftreten (nur mit Viertelstundenwerten)
    if (over && d.v.fine) {
      const ps = peakStats(s.x.cur || [], limit);
      if (ps.band) text = `${text} Meist zwischen ${ps.band.from} und ${ps.band.to} Uhr.`;
    }
    const more = s.interruptible ? null
      : over ? ` Ab ${POWER_TARIFF.fromText} kostet jedes kW darüber ${euro(gross(lp.high))} statt ${euro(gross(lp.low))} im Monat.`
        : ` Ab ${POWER_TARIFF.fromText} kostet jedes kW über ${limit} kW mehr.`;
    return h('div', { class: `gauge${over ? ' is-over' : ''}` },
      h('div', { class: 'gauge-head' }, name, h('span', {}, 'Höchste Viertelstunde ', h('b', { text: kw(s.best.kw) }))),
      h('div', { class: 'gauge-track', role: 'img', 'aria-label': `${kw(s.best.kw)} von ${limit} kW Grenze` },
        h('span', { class: 'gauge-fill', style: `width:${pct(s.best.kw)}` }),
        h('span', { class: 'gauge-mark', style: `left:${pct(limit)}`, title: `${limit} kW` })),
      h('div', { class: 'gauge-scale', 'aria-hidden': 'true' }, h('span', { style: 'left:0', text: '0' }), h('span', { style: `left:${pct(limit)}`, text: `${limit} kW` })),
      h('p', { class: 'gauge-text' }, icon(over ? 'warn' : 'check'), h('span', {}, text, more ? h('span', { 'data-info': '', text: more }) : null)));
  });
  $('powerGauges').replaceChildren(...items);
  fillIcons($('powerGauges'));
}

function renderPowerBox(d) {
  const box = $('powerBox');
  box.textContent = '';
  const limit = POWER_TARIFF.limitKw;
  const lp = GRID[POWER_YEAR].nm.lpKw;
  const gross = (x) => x * 1.2;
  const list = h('ul', { class: 'power-list' });
  for (const s of powerStats(d)) {
    const name = d.per.length > 1 ? h('b', { text: `${s.x.name}: ` }) : null;
    if (!s.best) { list.append(h('li', {}, h('span', {}, name, 'keine Viertelstundenwerte'))); continue; }
    const when = d.v.fine ? `am ${dateNum(s.best.t)} um ${time(s.best.t)} Uhr` : s.best.t ? `am ${dateNum(s.best.t)}` : '';
    const overText = s.over
      ? `${d.v.fine ? `${num(s.over, 0)} Viertelstunde${s.over === 1 ? '' : 'n'}` : `${num(s.over, 0)} von ${num(s.units, 0)} Monaten`} über ${limit} kW.`
      : `Immer unter ${limit} kW.`;
    list.append(h('li', { class: s.over && !s.interruptible ? 'is-over' : '' },
      s.over && !s.interruptible ? icon('warn') : null,
      h('span', {}, name, 'Höchste Viertelstunde ', h('b', { text: kw(s.best.kw) }), ` ${when}. ${overText}`,
        s.interruptible ? ' Unterbrechbar: laut Verordnung ohne Leistungspreis.' : '')));
  }
  box.append(list,
    h('p', { class: 'note', text: `Ab ${POWER_TARIFF.fromText} zählt fürs Netz auch die höchste Viertelstunde jedes Monats, je Zählpunkt: bis ${limit} kW ${euro(gross(lp.low))}, darüber ${euro(gross(lp.high))} je kW und Monat (brutto, ${POWER_TARIFF.status}).` }),
    h('button', { type: 'button', class: 'link-btn', onclick: () => goto('power') }, icon('gauge'), `Monatsspitzen und Kosten ab ${POWER_TARIFF.fromShort}`));
  fillIcons(box);
}

function renderMain(d) {
  const { v, per, combinedCmpRaw } = d;
  const T = charts.tokens();
  const bucket = v.bucket;
  const type = chartTypeFor(d);
  renderTypeSeg(d, type);
  const split = $('splitBox');
  split.textContent = '';
  const chartEl = $('mainChart');

  if (type === 'pie') {
    renderMainLegend(d, type, null);
    chartEl.classList.remove('chart--tall');
    chartEl.classList.add('chart--donut');
    renderSplit(d, chartEl, split);
  } else {
    chartEl.classList.remove('chart--donut');
    split.hidden = true;
    const days = daysBetween(v.period.start, v.period.end);
    const axis = bucketAxis(v.period, bucket);
    const series = per.map((x) => ({ name: x.name, color: x.color, data: seriesOnAxis(x.cur, axis, bucket) }));
    let compare = null;
    if (combinedCmpRaw && v.comparePeriod) {
      const cAxis = bucketAxis(v.comparePeriod, bucket);
      const cSeries = seriesOnAxis(combinedCmpRaw, cAxis, bucket);
      compare = {
        name: periodShortName(v.comparePeriod),
        axis: axis.map((_, i) => cAxis[i] || null),
        data: axis.map((_, i) => (cSeries[i] ? cSeries[i].v : null)),
      };
    }
    renderMainLegend(d, type, compare ? compare.name : null);
    chartEl.classList.toggle('chart--tall', bucket === 'quarter');
    charts.render(chartEl, charts.zoomable(charts.mainOption(T, { bucket, axis, days, series, compare, type }), T, axis.length));
  }

  // Hinweise: Ersatzwerte, Filter, die nicht greifen
  const notes = [];
  const st = d.stats.status;
  const estCount = Object.entries(st).filter(([k]) => k !== 'W').reduce((a, [, n]) => a + n, 0);
  if (estCount) {
    const unit = d.res === 'original' ? 'Viertelstunden' : d.res === 'monthly' ? 'Monate' : 'Tage';
    const parts = Object.entries(st).map(([k, n]) => `${STATUS_LABEL[k] || k}: ${num(n, 0)} ${unit}`).join(', ');
    notes.push(`${parts}${type === 'bar' && (bucket === 'day' || bucket === 'quarter') ? ' (blasser dargestellt)' : ''}.`);
  }
  if (hourFilterActive(state.filters) && !v.fine) notes.push('Der Tageszeit-Filter braucht Viertelstundenwerte und wirkt in dieser Ansicht nicht.');
  if (filtersActive(state.filters) && v.res === 'monthly') notes.push('In der Gesamtansicht liegen nur Monatswerte vor, Filter wirken hier nicht.');
  const note = $('mainNote');
  note.textContent = notes.join(' ');
  note.hidden = !notes.length;
}

/** Kreisdiagramm: Aufteilung nach Zählpunkt, Tageszeit oder Werktag/Wochenende */
function renderSplit(d, chartEl, box) {
  const T = charts.tokens();
  const opts = splitOptions(d);
  let by = state.settings.splitBy;
  if (!opts.some((o) => o.id === by)) by = opts[0].id;
  let items;
  if (by === 'meter') {
    items = splitByMeter(d.per.map((x) => ({ id: x.mp.id, name: x.name, points: x.cur }))).map((x) => ({ ...x, color: meterColor({ id: x.id }) }));
  } else if (by === 'daypart') {
    items = splitByDayPart(d.combined).map((x, i) => ({ ...x, color: T.s[i] }));
  } else {
    items = splitByWeekpart(d.combined).map((x, i) => ({ ...x, color: T.s[i] }));
  }
  items = items.filter((x) => x.value > 0);
  box.hidden = false;
  if (opts.length > 1) {
    box.append(h('div', { class: 'seg seg--small seg--split', role: 'group', 'aria-label': 'Aufteilen nach' }, ...opts.map((o) => h('button', {
      type: 'button', class: o.id === by ? 'on' : '', 'aria-pressed': o.id === by ? 'true' : 'false',
      onclick: () => { state.settings.splitBy = o.id; saveSettings(state.settings); renderMain(derive()); },
    }, o.label))));
  }
  if (!items.length) {
    charts.dispose(chartEl);
    chartEl.textContent = '';
    box.append(h('p', { class: 'empty', text: 'Für diesen Zeitraum liegen noch keine Werte vor.' }));
    return;
  }
  charts.render(chartEl, charts.donutOption(T, items));
  const total = items.reduce((a, x) => a + x.value, 0);
  const days = d.stats.days || 0;
  box.append(h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl tbl--split' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: { meter: 'Zählpunkt', daypart: 'Tageszeit', weekpart: 'Tage' }[by] }), h('th', { scope: 'col', class: 'num', text: 'kWh' }), h('th', { scope: 'col', class: 'num', text: 'Anteil' }))),
    h('tbody', {}, ...items.map((x) => h('tr', {},
      h('td', {}, h('span', { class: 'lg-key', style: `background:${x.color}` }), ' ', x.name),
      h('td', { class: 'num', text: num(x.value, x.value >= 100 ? 0 : 1) }),
      h('td', { class: 'num', text: pct(x.value / total) })))),
  )));
  if (by === 'weekpart' && days >= 7) {
    const perDay = splitPerDay(d.combined);
    if (perDay) box.append(h('p', { class: 'hint', text: `Pro Tag: Werktag ${kwh(perDay.weekday)}, Wochenendtag ${kwh(perDay.weekend)}. Werktage sind häufiger, darum ist ihr Anteil größer.` }));
  }
}

function splitPerDay(points) {
  const days = { wd: new Set(), we: new Set() };
  let wd = 0, we = 0;
  for (const p of points) {
    if (p.v == null) continue;
    const k = isoDate(p.t);
    const isWe = (p.t.getDay() + 6) % 7 >= 5;
    (isWe ? days.we : days.wd).add(k);
    if (isWe) we += p.v; else wd += p.v;
  }
  if (!days.wd.size || !days.we.size) return null;
  return { weekday: wd / days.wd.size, weekend: we / days.we.size };
}

function coverageText(days) {
  if (!days) return null;
  if (days < 1) return `erst ${num(Math.round(days * 24), 0)} Stunden Daten`;
  const d = Math.round(days * 10) / 10;
  return d === 1 ? 'aus 1 Tag' : `aus ${num(d, d % 1 ? 1 : 0)} Tagen`;
}

function kpi(label, value, sub, opts = {}) {
  return h('div', { class: 'kpi' + (opts.wide ? ' kpi--wide' : '') },
    h('p', { class: 'kpi-label', text: label }),
    h('p', { class: 'kpi-value', text: value }),
    sub ? h('p', { class: 'kpi-sub', text: sub }) : null);
}

function renderKpis(d) {
  const { v, stats, per } = d;
  const el = $('kpis');
  el.textContent = '';
  el.append(kpi('Ø pro Tag', stats.avgPerDay == null || stats.days < 1 ? '–' : kwh(stats.avgPerDay), coverageText(stats.days)));

  let peak = stats.peak;
  let peakSub = null;
  if (peak && per.length > 1 && v.fine) {
    const best = powerStats(d).map((s) => s.best).filter(Boolean).sort((a, b) => b.kw - a.kw)[0];
    if (best) { peak = best; peakSub = 'höchster einzelner Zähler'; }
  }
  if (!peak) {
    const srv = per.map((x) => x.peak).filter(Boolean).sort((a, b) => b.kw - a.kw)[0];
    if (srv) { peak = srv; if (per.length > 1) peakSub = 'höchster einzelner Zähler'; }
  }
  const peakText = peak ? (peakSub ? `${peakSub}, ${dateShort(peak.t)}` : `${dateShort(peak.t)} um ${time(peak.t)} Uhr`) : 'Viertelstundenwert';
  const over = peak && state.flow === 'consumption' && peak.kw > POWER_TARIFF.limitKw;
  el.append(kpi('Spitzenleistung', peak ? kw(peak.kw) : '–', over ? `${peakText}, über ${POWER_TARIFF.limitKw} kW` : peakText));

  if (state.flow === 'feedin') {
    // Grundlast und Nachtanteil sagen über eine PV-Anlage nichts, der beste Tag schon
    const best = stats.days > 1 && (v.fine || v.res === 'daily') ? dailyTotals(d.combined).filter((x) => x.v != null).sort((a, b) => b.v - a.v)[0] : null;
    if (best) el.append(kpi('Bester Tag', kwh(best.v), dateShort(best.t)));
    if (v.fine && stats.total > 0) el.append(kpi('Mittags 10–15 Uhr', pct(d.combined.reduce((a, p) => a + (p.v != null && p.t.getHours() >= 10 && p.t.getHours() < 15 ? p.v : 0), 0) / stats.total), 'Anteil an der Einspeisung'));
  } else if (v.fine) {
    const bw = stats.baseWindowed ? baseHoursNow() : null;
    el.append(kpi('Grundlast', stats.baseLoad == null ? '–' : watt(stats.baseLoad), bw ? `${bw.from} bis ${bw.to === 24 ? 0 : bw.to} Uhr (10-%-Wert)` : 'läuft fast immer (10-%-Wert)'));
    el.append(kpi('Nachts 22–6 Uhr', stats.nightShare == null ? '–' : pct(stats.nightShare), 'Anteil am Verbrauch'));
  }
  const c = d.costs;
  if (c && c.legacy && c.total != null && stats.avgPerDay != null && !filtersActive(state.filters)) {
    el.append(kpi('Kosten pro Tag', euro(legacyCost(stats.avgPerDay, 1)), `bei ${num(state.settings.pricePerKwh * 100, 2)} ct/kWh`));
  } else if (c && !c.legacy && c.total != null && c.coveredDays >= 1) {
    el.append(kpi('Kosten pro Tag', euro(c.total / c.coveredDays), 'Energie, Netz und Abgaben'));
  }
  if (v.fine && stats.avgPower != null) el.append(kpi('Ø Leistung', kw(stats.avgPower), 'über den Zeitraum'));
}

function analysisPanel(title, sub, chartClass, legendItems) {
  const legend = h('div', { class: 'legend' });
  legend.textContent = '';
  for (const it of legendItems || []) {
    legend.append(h('span', { class: 'lg' }, h('span', { class: 'lg-key lg-key--' + (it.kind || 'bar'), style: `background:${it.color}` }), it.name));
  }
  legend.hidden = (legendItems || []).length < 2;
  const chart = h('div', { class: 'chart ' + (chartClass || '') });
  const panel = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', { text: title })),
    sub ? h('p', { class: 'panel-sub', text: sub }) : null,
    legend, chart);
  return { panel, chart, legend };
}

function seqLegend(T, max) {
  return h('div', { class: 'seq-legend' },
    h('span', { text: '0' }),
    h('span', { class: 'seq-bar', style: `background:linear-gradient(90deg, ${T.seq.join(',')})` }),
    h('span', { text: kw(max) }));
}

function renderAnalysis(d) {
  const { v, combined } = d;
  const feed = state.flow === 'feedin';
  const strong = isDark() ? 'heller' : 'dunkler'; // in der dunklen Ansicht läuft die Farbskala umgekehrt
  const root = $('analysis');
  root.querySelectorAll('.chart').forEach((c) => charts.dispose(c));
  root.textContent = '';
  const T = charts.tokens();
  const days = daysBetween(v.period.start, v.period.end);
  const hasData = combined.some((p) => p.v != null);
  if (!hasData) return;
  const covered = d.stats.days || 0;

  if (v.fine && days >= 3 && covered >= 2) {
    const cp = carpet(combined, v.period);
    const a = analysisPanel(feed ? 'Wann eingespeist wird' : 'Wann Strom gebraucht wird', `Jede Zeile ein Tag, jede Spalte eine Stunde. Je ${strong}, desto mehr Leistung.`, days > 10 ? 'chart--carpet' : 'chart--carpet-short');
    root.append(a.panel);
    const opt = charts.carpetOption(T, cp);
    a.chart.style.height = `${Math.max(150, 34 + cp.days.length * (days > 10 ? 11 : 22))}px`;
    charts.render(a.chart, opt);
    a.panel.append(seqLegend(T, opt._max));

    const prof = dailyProfile(combined);
    const items = [];
    if (prof.weekday) items.push({ name: 'Werktage', color: T.s[0], kind: 'line' });
    if (prof.weekend) items.push({ name: 'Wochenende', color: T.s[1], kind: 'line' });
    const b = analysisPanel('Typischer Tagesverlauf', 'Mittlere Leistung je Viertelstunde.', '', items);
    root.append(b.panel);
    charts.render(b.chart, charts.profileOption(T, prof));
  }

  if (((v.fine && days >= 7) || v.res === 'daily') && covered >= 7) {
    const avgs = weekdayAverages(combined);
    if (avgs.some((x) => x != null)) {
      const c = analysisPanel('Nach Wochentag', feed ? 'Mittlere Einspeisung pro Tag.' : 'Mittlerer Verbrauch pro Tag.');
      root.append(c.panel);
      charts.render(c.chart, charts.weekdayOption(T, avgs));
    }
  }

  if (v.period.kind === 'year' && v.res === 'daily') {
    const daysData = dailyTotals(combined);
    const c = analysisPanel('Tage im Jahr', `${feed ? 'Einspeisung' : 'Verbrauch'} je Tag im Kalender. Je ${strong}, desto mehr.`, 'chart--calendar');
    root.append(c.panel);
    const opt = charts.calendarOption(T, v.period.start.getFullYear(), daysData);
    charts.render(c.chart, opt);
    const lg = seqLegend(T, opt._max);
    lg.lastChild.textContent = kwh(opt._max);
    c.panel.append(lg);
  }

  if (v.res === 'monthly') {
    const years = monthsByYear(combined).filter(([, m]) => m.some((x) => x != null));
    if (years.length >= 2) {
      const recent = years.slice(-3).reverse();
      const items = recent.map(([y], i) => ({ name: String(y), color: T.s[i], kind: 'line' }));
      if (years.length > 3) items.push({ name: 'frühere Jahre', color: T.older, kind: 'line' });
      const c = analysisPanel('Jahre im Vergleich', 'Monatsverbrauch je Jahr.', '', items);
      root.append(c.panel);
      charts.render(c.chart, charts.yearsOption(T, years));
    }
  }
}

function tableBucket(v) {
  if (v.bucket === 'quarter') return daysBetween(v.period.start, v.period.end) <= 1 ? 'hour' : 'day';
  return v.bucket;
}

function renderTable(d) {
  const { v, per, combined } = d;
  const wrap = $('tableWrap');
  wrap.textContent = '';
  const tb = tableBucket(v);
  const axis = bucketAxis(v.period, tb);
  const multi = per.length > 1;
  const perRows = per.map((x) => seriesOnAxis(x.cur, axis, tb));
  const total = seriesOnAxis(combined, axis, tb);
  const rows = axis.map((t, i) => ({ t, v: total[i].v, s: total[i].s, parts: perRows.map((r) => r[i].v) })).filter((r) => r.v != null);
  if (!rows.length) {
    wrap.append(state.imported && !state.auto && importStore.lastData
      ? h('p', { class: 'empty' }, `Für diesen Zeitraum liegen keine Werte vor. Importiert ist bis ${dateNum(new Date(importStore.lastData - 1))}. `, moreImportLink())
      : h('p', { class: 'empty', text: 'Für diesen Zeitraum liegen noch keine Werte vor. Das Portal liefert Messwerte meist mit einem Tag Verzögerung.' }));
    return;
  }
  const label = (t) => (tb === 'hour' ? `${time(t)}–${time(new Date(t.getTime() + 3600000))}` : tb === 'day' ? `${WEEKDAYS_SHORT[(t.getDay() + 6) % 7]}, ${t.getDate()}. ${MONTHS_SHORT[t.getMonth()]}` : tb === 'month' ? `${MONTHS_LONG[t.getMonth()]} ${t.getFullYear()}` : String(t.getFullYear()));
  const max = Math.max(...rows.map((r) => r.v));
  // „AT0090…00012345“ darf nach den Punkten umbrechen, sonst drückt die Überschrift das Datum auf drei Zeilen
  const head = (name) => { const [a, ...rest] = name.split('…'); return rest.length ? [`${a}…`, h('wbr'), rest.join('…')] : [name]; };
  const table = h('table', { class: 'tbl tbl--values' },
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col', text: tb === 'hour' ? 'Uhrzeit' : 'Zeitraum' }),
      ...(multi ? per.map((x) => h('th', { scope: 'col', class: 'num' }, h('span', { class: 'lg-key', style: `background:${x.color}` }), ' ', ...head(x.name))) : []),
      h('th', { scope: 'col', class: 'num', text: multi ? 'Summe kWh' : 'kWh' }))),
    h('tbody', {}, ...rows.map((r) => h('tr', { class: r.v === max ? 'is-max' : '' },
      h('td', {}, label(r.t), r.s !== 'W' && (tb === 'hour' || tb === 'day') ? h('span', { class: 'tag', title: STATUS_LABEL[r.s], text: STATUS_LABEL[r.s] }) : null),
      ...(multi ? r.parts.map((p) => h('td', { class: 'num', text: p == null ? '–' : num(p, 2) })) : []),
      h('td', { class: 'num' }, h('span', { class: 'bar-cell', style: `--w:${Math.max(2, (r.v / max) * 100)}%` }), h('span', { text: num(r.v, 2) }))))));
  const n = rows.length;
  const scroller = h('div', { class: 'tbl-scroll' }, table);
  if (n > 12) wrap.append(h('details', { class: 'more' }, h('summary', {}, `Alle ${n} Zeilen anzeigen`), scroller));
  else wrap.append(scroller);
}

function renderFoot(d) {
  const { v, stats } = d;
  const f = $('foot');
  f.textContent = '';
  const parts = [];
  if (stats.last) parts.push(`Letzter Messwert: ${v.fine ? `${dateTime(stats.last)} Uhr` : dateLong(stats.last)}.`); // Tageswerte haben keine Uhrzeit
  if (state.auto) parts.push(`Werte von ${chosenOperator(state.settings).name}, abgerufen am ${dateNum(new Date(importStore.meta.api.at))} um ${time(new Date(importStore.meta.api.at))} Uhr.`);
  else if (state.imported) parts.push('Werte aus deinen importierten Dateien.');
  else parts.push(`Geladen um ${time(v.loadedAt)} Uhr${state.demo ? ' (Demo-Daten)' : ''}.`);
  f.append(h('p', {}, parts.join(' '), state.imported && !state.auto ? ' ' : null, state.imported && !state.auto ? moreImportLink() : null));
  if (foreignGrid() && state.flow === 'consumption') f.append(h('p', { text: FOREIGN_GRID_TEXT() }));
  f.append(h('p', { text: state.imported ? `Netzblick ist eine inoffizielle App von geister-it, nicht von ${chosenOperator(state.settings).name}.` : 'Netzblick ist eine inoffizielle App von geister-it und zeigt die Daten aus den Portalen von Netz Burgenland.' }));
}

/* ================================================================ Sheets */
function meterOption(mp, on, onToggle, extra) {
  const names = state.settings.meterNames;
  const pod = podFor(mp.id);
  const a = mp.address;
  const where = pod && pod.address ? pod.address : a ? `${a.street || ''} ${a.houseNumber || ''}, ${a.postalCode || ''} ${a.city || ''}`.trim() : '';
  const sub = [names[mp.id] ? mp.id : null, where, pod && pod.meterNr ? `Zähler ${pod.meterNr}` : null, Object.keys(mp.flows).includes('feedin') ? 'mit Einspeisung' : null].filter(Boolean).join(', ');
  return h('div', { class: 'option option--check' + (on ? ' on' : '') },
    h('button', { type: 'button', class: 'option-main', role: 'checkbox', 'aria-checked': on ? 'true' : 'false', onclick: onToggle },
      h('span', { class: 'check', style: `--c:${meterColor(mp)}` }, on ? icon('check') : null),
      h('span', { class: 'option-text' }, h('b', { text: meterLabel(mp, names) }), sub ? h('small', { text: sub }) : null)),
    extra || null);
}

function openMeterSheet() {
  let sel = state.selected.slice();
  const initial = sel.join();
  const list = h('div', { class: 'options' });
  const draw = () => {
    list.textContent = '';
    if (state.mps.length > 1) {
      list.append(h('div', { class: 'presets' },
        h('button', { class: 'chip', type: 'button', onclick: () => { sel = state.mps.map((m) => m.id); draw(); } }, 'Alle auswählen'),
        h('span', { class: 'hint', 'data-info': '', text: 'Mehrere Zählpunkte werden zusammengezählt und im Diagramm farbig unterschieden.' })));
    }
    for (const mp of state.mps) {
      const on = sel.includes(mp.id);
      list.append(meterOption(mp, on, () => {
        if (on && sel.length === 1) { toast('Mindestens ein Zählpunkt bleibt ausgewählt.'); return; }
        sel = on ? sel.filter((x) => x !== mp.id) : [...sel, mp.id];
        draw();
      }, state.mps.length > 1 ? h('button', { type: 'button', class: 'option-only', onclick: () => { sel = [mp.id]; closeSheet(); } }, 'nur dieser') : null));
    }
    list.append(h('p', { class: 'hint', 'data-info': '', text: 'Eigene Namen vergibst du in den Einstellungen. Ohne Namen zeigt Netzblick die Zählpunktnummer.' }));
    fillIcons(list);
  };
  draw();
  openSheet(state.mps.length > 1 ? 'Zählpunkte' : 'Zählpunkt', list, () => {
    if (sel.join() !== initial) setSelection(sel);
  });
}

function openCompareSheet() {
  const list = h('div', { class: 'options' });
  const cur = state.settings.compareMode;
  const p = state.period;
  const prevName = p.kind === 'custom' ? 'Gleich langer Zeitraum davor' : `Vorherige${p.kind === 'day' ? 'r Tag' : p.kind === 'week' ? ' Woche' : p.kind === 'month' ? 'r Monat' : 's Jahr'}`;
  for (const [id, title, sub] of [
    ['prev', 'Vorperiode', prevName],
    ['yoy', 'Vorjahr', p.kind === 'week' || p.kind === 'day' ? 'Gleicher Wochentag vor 52 Wochen' : 'Gleicher Zeitraum ein Jahr davor'],
    ['none', 'Kein Vergleich', null],
  ]) {
    list.append(h('button', {
      class: 'option' + (cur === id ? ' on' : ''), type: 'button',
      onclick: () => { state.settings.compareMode = id; saveSettings(state.settings); closeSheet(); renderChips(); refresh(); },
    }, h('span', { class: 'option-text' }, h('b', { text: title }), sub ? h('small', { text: sub }) : null), cur === id ? icon('check') : null));
  }
  openSheet('Vergleichen mit', list);
}

function openFilterSheet() {
  const f = JSON.parse(JSON.stringify(state.filters));
  let sel = state.selected.slice();
  const body = h('div', { class: 'filter' });
  const names = state.settings.meterNames;

  const meterBox = h('div', { class: 'meter-toggles' });
  const drawMeters = () => {
    meterBox.textContent = '';
    for (const mp of state.mps) {
      const on = sel.includes(mp.id);
      meterBox.append(h('button', {
        type: 'button', class: 'mtoggle' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
        onclick: () => {
          if (on && sel.length === 1) { toast('Mindestens ein Zählpunkt bleibt ausgewählt.'); return; }
          sel = on ? sel.filter((x) => x !== mp.id) : [...sel, mp.id];
          drawMeters();
        },
      }, h('span', { class: 'lg-key', style: `background:${meterColor(mp)}` }), meterLabel(mp, names, { compact: true })));
    }
  };
  drawMeters();

  const dayBtns = WEEKDAYS_SHORT.map((wd, i) => h('button', {
    class: 'daybtn' + (f.weekdays[i] ? ' on' : ''), type: 'button', 'aria-pressed': f.weekdays[i] ? 'true' : 'false',
    onclick: () => {
      f.weekdays[i] = !f.weekdays[i];
      if (!f.weekdays.some(Boolean)) f.weekdays[i] = true;
      syncDays();
    },
  }, wd));
  const syncDays = () => dayBtns.forEach((b, i) => { b.classList.toggle('on', f.weekdays[i]); b.setAttribute('aria-pressed', f.weekdays[i] ? 'true' : 'false'); });
  const presetDays = (arr) => () => { f.weekdays = arr; syncDays(); };

  const hourSel = (val, onChange, max) => h('select', { class: 'select', onchange: (e) => onChange(Number(e.target.value)) },
    ...Array.from({ length: 25 }, (_, i) => i).filter((i) => (max ? i >= 1 : i <= 23)).map((i) => h('option', { value: String(i), selected: i === val ? true : null }, `${i} Uhr`)));
  let fromSel, toSel;
  const syncHours = () => { fromSel.value = String(f.hours[0]); toSel.value = String(f.hours[1]); };
  fromSel = hourSel(f.hours[0], (x) => { f.hours[0] = x; });
  toSel = hourSel(f.hours[1], (x) => { f.hours[1] = x; }, true);
  const presetHours = (a, b) => () => { f.hours = [a, b]; syncHours(); };

  const fineHint = state.view && !state.view.fine
    ? h('p', { class: 'hint', 'data-info': '', text: 'Die Tageszeit wirkt nur in Tag, Woche, Monat und kurzen Zeiträumen (Viertelstundenwerte).' })
    : null;

  body.append(...[
    state.mps.length > 1 ? h('h3', { text: 'Zählpunkte' }) : null,
    state.mps.length > 1 ? meterBox : null,
    h('h3', { text: 'Wochentage' }),
    h('div', { class: 'days' }, ...dayBtns),
    h('div', { class: 'presets' },
      h('button', { class: 'chip', type: 'button', onclick: presetDays([true, true, true, true, true, true, true]) }, 'Alle Tage'),
      h('button', { class: 'chip', type: 'button', onclick: presetDays([true, true, true, true, true, false, false]) }, 'Werktage'),
      h('button', { class: 'chip', type: 'button', onclick: presetDays([false, false, false, false, false, true, true]) }, 'Wochenende')),
    h('h3', { text: 'Tageszeit' }),
    h('div', { class: 'hours' }, h('label', {}, 'von', fromSel), h('label', {}, 'bis', toSel)),
    h('div', { class: 'presets' },
      h('button', { class: 'chip', type: 'button', onclick: presetHours(0, 24) }, 'Ganzer Tag'),
      h('button', { class: 'chip', type: 'button', onclick: presetHours(6, 22) }, 'Tagsüber 6–22'),
      h('button', { class: 'chip', type: 'button', onclick: presetHours(22, 6) }, 'Nachts 22–6'),
      h('button', { class: 'chip', type: 'button', onclick: presetHours(0, 5) }, 'Grundlast 0–5')),
    fineHint,
    h('div', { class: 'sheet-actions' },
      h('button', {
        class: 'btn btn--ghost', type: 'button',
        onclick: () => {
          state.filters = JSON.parse(JSON.stringify(DEFAULT_FILTERS));
          closeSheet();
          if (state.selected.length !== state.mps.length) setSelection(state.mps.map((m) => m.id));
          else { renderChips(); renderAll(); }
        },
      }, 'Zurücksetzen'),
      h('button', {
        class: 'btn btn--primary', type: 'button',
        onclick: () => {
          if (f.hours[0] === f.hours[1]) f.hours = [0, 24];
          if (f.hours[0] === 0 && f.hours[1] === 24) f.hours = [0, 24];
          state.filters = f;
          closeSheet();
          if (sel.join() !== state.selected.join()) setSelection(sel);
          else { renderChips(); renderAll(); }
        },
      }, 'Filter anwenden')),
  ].filter(Boolean));
  openSheet('Filtern', body);
}

function lastBillingStart() {
  const pods = selectedMps().map((m) => podFor(m.id)).filter((p) => p && p.lastBillingPeriod);
  const ends = pods.map((p) => parseBillingPeriod(p.lastBillingPeriod)).filter(Boolean).map((x) => x.to.getTime());
  return ends.length ? new Date(Math.min(...ends)) : null;
}

function openCustomRange() {
  const p = state.period;
  const from = h('input', { type: 'date', class: 'input', value: isoDate(p.start), max: isoDate(new Date()) });
  const to = h('input', { type: 'date', class: 'input', value: isoDate(addDays(p.end, -1)), max: isoDate(new Date()) });
  const quick = (label, fn) => h('button', { class: 'chip', type: 'button', onclick: () => { const [a, b] = fn(); from.value = isoDate(a); to.value = isoDate(b); } }, label);
  const today = startOfDay(new Date());
  const billStart = lastBillingStart();
  const body = h('div', { class: 'filter' },
    h('div', { class: 'hours' }, h('label', {}, 'von', from), h('label', {}, 'bis', to)),
    h('div', { class: 'presets' },
      billStart && billStart < today ? quick('Seit der letzten Abrechnung', () => [billStart, addDays(today, -1)]) : null,
      quick('Letzte 7 Tage', () => [addDays(today, -7), addDays(today, -1)]),
      quick('Letzte 30 Tage', () => [addDays(today, -30), addDays(today, -1)]),
      quick('Letzte 90 Tage', () => [addDays(today, -90), addDays(today, -1)]),
      quick('Letzte 12 Monate', () => [new Date(today.getFullYear() - 1, today.getMonth(), today.getDate()), addDays(today, -1)])),
    h('p', { class: 'hint', 'data-info': '', text: 'Bis 93 Tage gibt es Viertelstundenwerte samt Lastgang-Analyse, darüber Tageswerte.' }),
    h('div', { class: 'sheet-actions' },
      h('button', {
        class: 'btn btn--primary', type: 'button',
        onclick: () => {
          const a = new Date(from.value + 'T00:00:00');
          const b = new Date(to.value + 'T00:00:00');
          if (isNaN(a) || isNaN(b)) return;
          state.period = makePeriod('custom', a, { from: a, to: b });
          closeSheet();
          renderControls();
          refresh();
        },
      }, 'Zeitraum anzeigen')));
  openSheet('Eigener Zeitraum', body);
}

function openYearPicker() {
  const first = firstDataDate(state.mps, state.flow) || new Date(2019, 0, 1);
  const list = h('div', { class: 'options options--grid' });
  for (let y = new Date().getFullYear(); y >= first.getFullYear(); y--) {
    list.append(h('button', {
      class: 'option option--center' + (state.period.start.getFullYear() === y ? ' on' : ''), type: 'button',
      onclick: () => { state.period = makePeriod('year', new Date(y, 0, 1)); closeSheet(); renderControls(); refresh(); },
    }, String(y)));
  }
  openSheet('Jahr wählen', list);
}

/** Einstellungen als eigene Seite (wie alle anderen Menüpunkte); section: Abschnitt, zu dem gesprungen wird */
function openSettings(section = null) {
  goto('settings');
  if (section) requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ block: 'start' }));
}

function renderSettingsPage(page) {
  const s = state.settings;
  // Namen speichern, sobald ein Feld verlassen wird
  const saveName = (mp, el) => {
    const n = el.value.trim();
    if (n === (s.meterNames[mp.id] || '')) return;
    if (n) s.meterNames[mp.id] = n; else delete s.meterNames[mp.id];
    saveSettings(s);
    renderHeader();
    toast('Name gespeichert');
  };
  const nameInputs = state.mps.map((mp) => {
    const el = h('input', { class: 'input', type: 'text', placeholder: 'z. B. Haus, Wärmepumpe', value: s.meterNames[mp.id] || '', maxlength: '40' });
    el.addEventListener('change', () => saveName(mp, el));
    return { mp, el };
  });
  const themeBtns = THEMES.map(([id, ic, label]) => h('button', {
    type: 'button', 'data-theme-btn': id,
    onclick: () => { s.theme = id; saveSettings(s); applyTheme(); },
  }, icon(ic), label));
  // wie auf den anderen Seiten: je Thema eine Karte mit Überschrift und kurzer Erklärung
  const panel = (title, sub, ...kids) => h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', { text: title })),
    sub ? h('p', { class: 'panel-sub', text: sub }) : null,
    h('div', { class: 'settings-body' }, ...kids));
  const body = h('div', { class: 'settings settings-page' },
    panel('Ansicht', 'Einfach zeigt Verbrauch, Kosten und die 10-kW-Grenze, ausführlich alle Auswertungen.',
      modeSeg(),
      hintsSwitch('Erklärungen und Zusatzinfos unter den Überschriften. Ausgeschaltet bleiben nur die Werte.'),
      h('p', { class: 'settings-label', text: 'Darstellung' }),
      h('div', { class: 'seg seg--small seg--theme' }, ...themeBtns)),
    state.auto ? autoPanel(panel) : state.imported ? importPanel(panel) : null,
    panel('Namen der Zählpunkte', state.auto ? 'Ohne eigenen Namen zeigt Netzblick die Zählpunktnummer. Gespeichert wird beim Verlassen des Felds.' : state.imported ? 'Ohne eigenen Namen zeigt Netzblick die Zählpunktnummer aus der Datei. Gespeichert wird beim Verlassen des Felds.' : 'Ohne eigenen Namen zeigt Netzblick die Zählpunktnummer aus dem Smart-Meter-Portal. Gespeichert wird beim Verlassen des Felds.',
      ...nameInputs.map(({ mp, el }) => h('label', { class: 'field' }, h('span', { class: 'mono', text: mp.id }), el))),
    h('div', { id: 'settings-geist' }),
    panel('Geist und Ratgeber', 'Hinweise aus deinen Daten: Tarifwechsel, auslaufender Neukundenpreis, Grundlast, Leistungsspitzen, PV. Nur Wichtiges zeigt Hinweise mit großer Wirkung, Alles auch kleine Tipps. Gerechnet wird auf dem Gerät.',
      ...ratgeberSettings()),
    panel('KI-Chat', null, kiSettingsBox({ heading: false })),
    panel('Kosten', 'Preis deines Lieferanten und die Erinnerung an Rabatt oder Bindung stehen auf der Seite „Strompreis“. Netzkosten, Steuern und Abgaben rechnet Netzblick selbst.',
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => goto('tariff') }, icon('euro'), 'Strompreis öffnen'))),
    panel('Feedback', 'Etwas passt nicht, fehlt oder läuft falsch? Schreib es uns in deinen Worten.',
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openFeedback() }, icon('mail'), 'Feedback geben'),
        canScout() && !state.demo ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openScout() }, 'Portal erkunden') : null),
      canScout() && !state.demo ? h('p', { class: 'settings-fact', text: `Portal erkunden: Du meldest dich ${chosenOperator(state.settings).ready || chosenOperator(state.settings).api ? 'in einem weiteren Portal mit deinen Stromdaten' : `im Portal von ${chosenOperator(state.settings).name}`} an, Netzblick notiert, wie es seine Daten liefert (ohne Inhalte), und du schickst uns den Bericht. So lernt Netzblick neue Netzbetreiber.` }) : null),
    h('p', { class: 'fineprint settings-fine', text: state.auto ? `Netzblick ${APP_VERSION}. Inoffizielle App von geister-it, nicht von ${chosenOperator(state.settings).name}. Der Schlüssel geht nur an ${chosenOperator(state.settings).name}, die Werte bleiben auf diesem Gerät.` : state.imported ? `Netzblick ${APP_VERSION}. Inoffizielle App von geister-it. Importierte Werte bleiben auf diesem Gerät.` : `Netzblick ${APP_VERSION}. Inoffizielle App von geister-it, nicht von Netz Burgenland. Zugangsdaten bleiben verschlüsselt auf diesem Gerät.` }));
  page.append(body);
}

/** Einstellungen bei einer offiziellen Schnittstelle: Stand, jetzt abrufen, neuer Schlüssel */
function autoPanel(panel) {
  const store = importStore;
  const o = chosenOperator(state.settings);
  const a = store.meta.api;
  const e = state.autoError;
  const facts = [
    `${num(store.count, 0)} Werte, die neuesten vom ${dateNum(new Date(store.lastData - 1))}. Zuletzt abgerufen am ${dateNum(new Date(a.at))} um ${time(new Date(a.at))} Uhr.`,
    Object.values(a.meters).every((m) => m.done) ? null : 'Ältere Werte, bis zu drei Jahre zurück, holt Netzblick noch.',
    store.coarsest ? null : 'Es gibt nur Tageswerte. Für Lastspitzen und den Tagesverlauf braucht es Viertelstundenwerte: Schalte sie im Serviceportal ein.',
    'Beta: gebaut nach der Beschreibung des Netzbetreibers und noch mit keinem echten Zugang geprüft. Stimmt etwas nicht, schreib es uns weiter unten bei „Feedback“.',
    'Bei einer Energiegemeinschaft siehst du hier nur den Rest, den du vom Netz beziehst. Den Anteil aus der Gemeinschaft zeigt Netzblick noch nicht.',
  ].filter(Boolean);
  const err = h('p', { class: 'form-error', role: 'alert', text: e ? e.message : '', hidden: e ? null : '' });
  const key = h('input', { class: 'input', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const pull = h('button', { class: 'btn btn--primary', type: 'button' }, autoRun ? 'Wird abgerufen …' : 'Jetzt abrufen');
  pull.disabled = !!autoRun;
  pull.addEventListener('click', async () => {
    pull.disabled = true;
    pull.textContent = 'Wird abgerufen …';
    await syncAuto({ manual: true });
    if (state.auto && state.page === 'settings') renderPage();
  });
  const save = h('button', { class: 'btn btn--ghost', type: 'button' }, state.settings.apiOnce ? 'Schlüssel übernehmen' : 'Schlüssel speichern');
  save.addEventListener('click', async () => {
    const creds = await apiCreds();
    const next = { customer: creds ? creds.customer : cleanCustomer(customer && customer.value), key: cleanKey(key.value) };
    if (!/^\d{8}$/.test(next.customer) || !next.key) { err.textContent = creds ? 'Füge zuerst den neuen Schlüssel ein.' : 'Trag Kundennummer (8 Stellen) und Schlüssel ein.'; err.hidden = false; return; }
    save.disabled = true;
    save.textContent = 'Wird geprüft …';
    try {
      if (autoRun) await autoRun;
      await new SalzburgApi(http, next).meters();
      await keepApiCreds(next, !state.settings.apiOnce);
      state.autoError = null;
      toast(state.settings.apiOnce ? 'Neuer Schlüssel übernommen, bis du Netzblick beendest' : 'Neuer Schlüssel gespeichert');
      document.activeElement?.blur?.();
      await syncAuto({ rest: true });
      if (state.auto && state.page === 'settings') renderPage();
    } catch (x) {
      err.textContent = x instanceof ApiError ? x.message : 'Das hat nicht geklappt. Versuch es noch einmal.';
      err.hidden = false;
      save.disabled = false;
      save.textContent = state.settings.apiOnce ? 'Schlüssel übernehmen' : 'Schlüssel speichern';
    }
  });
  // ohne gespeicherte Zugangsdaten (nicht „Verbunden bleiben“) fehlt nach dem Neustart auch die Kundennummer
  const customer = e && e.code === 'KEY_MISSING' ? h('input', { class: 'input', type: 'text', inputmode: 'numeric', autocomplete: 'off' }) : null;
  const el = panel(`${o.name} (Beta)`, 'Neue Werte gibt es einmal am Tag, meist zwischen 10 und 12 Uhr. Netzblick holt sie beim Öffnen von selbst.',
    ...facts.map((t) => h('p', { class: 'settings-fact', text: t })),
    err,
    e && e.code === 'FORMAT' && e.api ? apiReportBox(e.api) : null,
    h('div', { class: 'btn-row' },
      pull,
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openExternal(o.portal) }, 'Serviceportal öffnen')),
    customer ? h('label', { class: 'field' }, h('span', { text: 'Kundennummer' }), customer) : null,
    h('label', { class: 'field' }, h('span', { text: 'Neuer API-Schlüssel (er gilt höchstens zwei Jahre)' }), key),
    h('div', { class: 'btn-row' }, save));
  el.id = 'settings-auto';
  return el;
}

/** Einstellungen beim Datei-Import: was importiert ist, weitere Dateien, Aufbau einer nicht gelesenen Datei senden */
let importFetch = null; // „Neue Werte im Portal holen“ der gerade gezeigten Einstellungen

/** Neue Werte für importierte Dateien, von überall: Anstoß in den Einstellungen, dort stehen auch die Meldungen */
function moreImport() {
  openSettings('settings-import');
  if (importFetch) importFetch({ home: true });
}
const moreImportLink = () => h('button', { class: 'link-btn', type: 'button', onclick: moreImport }, canFetch(chosenOperator(state.settings)) ? 'Neue Werte im Portal holen' : 'Weitere Datei importieren');

function importPanel(panel) {
  const store = importStore;
  const o = chosenOperator(state.settings);
  const facts = [];
  if (store) {
    facts.push(`${num(store.count, 0)} Werte, die neuesten vom ${dateNum(new Date(store.lastData - 1))}.`);
    if (store.coarsest > 900) facts.push('Die Datei enthält Stundenwerte. Lastspitzen sind deshalb Mittel über eine Stunde und fallen niedriger aus als echte Viertelstundenwerte.');
    else if (!store.coarsest) facts.push(`Die Datei enthält Tageswerte. Für Lastspitzen und den Tagesverlauf braucht es Viertelstundenwerte. ${quarterHint(o)}`);
    if (o.api) facts.push(`${o.name} lässt sich auch direkt verbinden (Beta), dann kommen neue Werte von selbst: „Import beenden“ wählen und in der Auswahl wieder ${o.name} nehmen.`);
  }
  const out = h('div', { class: 'imp-msg', role: 'status', hidden: '' });
  const showFailed = (failed) => {
    for (const f of failed) {
      out.append(h('p', { class: 'form-error', text: `${f.name}: ${importFailText(f)}` }));
      if (f.text) out.append(importReportBox(f, o));
    }
    out.hidden = !out.childNodes.length;
  };
  // Dateien, die beim letzten Import nicht gelesen wurden (die Seite wurde danach neu aufgebaut)
  if (importLeftover) { showFailed(importLeftover); importLeftover = null; }
  const input = h('input', { type: 'file', multiple: '', hidden: '' });
  let target; // undefined: zum ersten Zähler, null: neuer Zähler
  const use = async (files, { home = false, way = 'datei' } = {}) => {
    out.replaceChildren(h('p', { text: 'Datei wird gelesen …' }));
    out.hidden = false;
    try {
      const res = await takeImportFiles(files, o, target === null ? { meterId: null } : {});
      out.replaceChildren();
      showFailed(res.failed);
      if (res.files.length) {
        if (res.failed.length) importLeftover = res.failed;
        askAfterImport(way, res, o);
        await startImport();
        if (!home || res.failed.length) goto('settings');
        importToast(res);
      }
    } catch (e) {
      console.error(e);
      out.replaceChildren(h('p', { class: 'form-error', text: 'Die Datei konnte nicht gelesen werden. Versuch es noch einmal.' }));
    }
  };
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    if (files.length) use(files);
  });
  const pick = (t) => { target = t; input.click(); };
  const fetchBtn = canFetch(o) ? h('button', { class: 'btn btn--primary', type: 'button', onclick: () => fetchNew() }, 'Neue Werte im Portal holen') : null;
  // home: von der Startseite aus angestoßen, dorthin geht es danach auch zurück
  const fetchNew = async ({ home = false } = {}) => {
    const say = (text, reason) => {
      out.replaceChildren(h('p', { class: 'form-error', text }), portalTrouble(o, reason));
      out.hidden = false;
    };
    fetchBtn.disabled = true;
    out.hidden = true;
    target = undefined;
    try {
      const files = await fetchFromPortal(o);
      if (files.length) await use(files, { home, way: 'portal' });
      else say(NOTHING_CAME);
    } catch (err) {
      console.error(err);
      say(NO_WINDOW_TEXT, NO_WINDOW);
    } finally {
      fetchBtn.disabled = false;
    }
  };
  importFetch = fetchBtn && fetchNew;
  panelDrop = (files) => { target = undefined; use(files); };
  const el = panel('Importierte Dateien', `Werte aus dem Portal von ${o.name}. Neuere Werte holst du mit einer weiteren Datei. Gleiche Zeitpunkte werden ersetzt, alles andere ergänzt.`,
    ...facts.map((t) => h('p', { class: 'settings-fact', text: t })),
    ...(store ? store.meta.meters.map((m) => importMeter(store, m)) : []),
    input,
    h('div', { class: 'btn-row' },
      fetchBtn,
      h('button', { class: `btn ${fetchBtn ? 'btn--ghost' : 'btn--primary'}`, type: 'button', onclick: () => pick(undefined) }, 'Weitere Datei importieren'),
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => pick(null) }, 'Datei für einen weiteren Zähler'),
      o.portal && !fetchBtn ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openExternal(o.portal) }, `Portal von ${o.name} öffnen`) : null),
    hasWindow() && !o.portal ? addressField(o, out) : null,
    fetchBtn ? h('p', { class: 'hint', text: `„Im Portal holen“ ist neu (Beta): Netzblick öffnet das Portal von ${o.name} in einem eigenen Fenster, du meldest dich dort an und lädst die Datei herunter. Danach ist die Anmeldung in diesem Fenster wieder gelöscht.` }) : null,
    out);
  el.id = 'settings-import';
  return el;
}

/** Kleine Netzbetreiber: Adresse ihres Portals eintragen oder ändern, danach gibt es auch hier „Im Portal holen“ */
function addressField(o, out) {
  const input = h('input', { class: 'input', type: 'url', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://', value: portalOf(o) || '' });
  input.addEventListener('change', () => {
    const url = portalAddress(input.value);
    if (!url && input.value.trim()) { out.replaceChildren(h('p', { class: 'form-error', text: ADDRESS_WHY })); out.hidden = false; return; }
    savePortal(o, url);
    toast(url ? 'Adresse gespeichert' : 'Adresse entfernt');
    renderPage();
  });
  return h('label', { class: 'field' }, h('span', { text: `Adresse des Portals von ${o.name}` }), input);
}

/** Ein importierter Zähler: was Netzblick erkannt hat, und ein Weg, die Richtung zu berichtigen */
function importMeter(store, m) {
  const span = (k) => `${dateNum(new Date(k.from))} bis ${dateNum(new Date(k.to - 1))}`;
  const line = (flow, f) => {
    const name = flow === 'feedin' ? 'Einspeisung' : 'Verbrauch';
    if (!f.q) return `${name}: Tageswerte, ${span(f.d)}`;
    return `${name}: ${gridName(f.q.source || 900)}, ${span(f.q)}${f.d && f.d.from < f.q.from ? `; Tageswerte ab ${dateNum(new Date(f.d.from))}` : ''}`;
  };
  const flows = Object.keys(m.flows);
  const label = flows.length > 1 ? 'Verbrauch und Einspeisung tauschen' : flows[0] === 'feedin' ? 'Auf Verbrauch ändern' : 'Auf Einspeisung ändern';
  return h('div', { class: 'imp-meter' },
    h('div', {},
      h('b', { text: (state.settings.meterNames || {})[m.id] || m.id }),
      ...Object.entries(m.flows).map(([flow, f]) => h('p', { text: line(flow, f) }))),
    h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: async (e) => {
      e.currentTarget.disabled = true;
      await store.turnFlow(m.id);
      await startImport();
      goto('settings');
      toast('Geändert. Kosten und Auswertungen rechnen jetzt damit.');
    } }, label));
}

/* ================================================================ CSV */
function exportCsv() {
  if (!state.view) return;
  const v = state.view;
  const names = state.settings.meterNames;
  const fmt = (x) => (x == null ? '' : String(Math.round(x * 1000) / 1000).replace('.', ','));
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const lines = ['Zählpunkt;Name;Beginn;Auflösung;kWh;Status'];
  const resName = v.fine ? '15 min' : v.res === 'monthly' ? 'Monat' : 'Tag';
  for (const x of v.perMp) {
    const pts = applyFilters(x.cur.points, state.filters, x.cur.fine);
    for (const p of pts) {
      if (p.v == null) continue;
      lines.push([x.mp.id, `"${meterLabel(x.mp, names).replace(/"/g, '""')}"`, stamp(p.t), resName, fmt(p.v), STATUS_LABEL[p.s] || p.s].join(';'));
    }
  }
  const p = v.period;
  const file = `netzblick_${isoDate(p.start)}_${isoDate(addDays(p.end, -1))}.csv`;
  shareCsv(file, lines.join('\r\n')).catch((e) => toast('Teilen nicht möglich: ' + (e.message || e)));
}

/* ================================================================ Bedienung */
function setPeriodKind(kind) {
  if (kind === 'custom') { openCustomRange(); return; }
  const anchor = state.period.kind === 'total' || state.period.kind === 'custom' ? (kind === 'day' ? addDays(startOfDay(new Date()), -1) : new Date()) : state.period.anchor;
  let a = anchor;
  if (kind === 'day' && state.period.kind !== 'day' && startOfDay(a) >= startOfDay(new Date())) a = addDays(startOfDay(new Date()), -1);
  state.period = makePeriod(kind, a, { firstDate: firstDataDate(state.mps, state.flow) || undefined });
  renderControls();
  refresh();
}

function shift(dir) {
  if (state.period.kind === 'total') return;
  const next = shiftPeriod(state.period, dir);
  if (dir > 0 && next.start > new Date()) return;
  state.period = next;
  renderControls();
  refresh();
}

function openPeriodPicker() {
  const k = state.period.kind;
  const tryPicker = (input) => {
    try { if (input.showPicker) { input.showPicker(); return; } } catch { /* */ }
    input.focus();
    input.click();
  };
  if (k === 'day' || k === 'week') {
    const i = $('dateInput');
    i.value = isoDate(state.period.anchor);
    i.max = isoDate(new Date());
    tryPicker(i);
  } else if (k === 'month') {
    const i = $('monthInput');
    const a = state.period.start;
    i.value = `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, '0')}`;
    tryPicker(i);
  } else if (k === 'year') openYearPicker();
  else if (k === 'custom') openCustomRange();
}

function bindDashboard() {
  fillIcons();
  document.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', openNav));
  $('navScrim').addEventListener('click', () => closeNav());
  $('meterBtn').addEventListener('click', openMeterSheet);
  $('refreshBtn').addEventListener('click', () => { refresh({ force: true }); loadReadings(); syncAuto({ manual: true }); });
  $('pageRefresh').addEventListener('click', () => { ensureKp({ force: true }).catch(() => {}); savings.clearFineCache(); renderPage(); syncAuto({ manual: true }); });
  $('prevBtn').addEventListener('click', () => shift(-1));
  $('nextBtn').addEventListener('click', () => shift(1));
  $('periodTitle').addEventListener('click', openPeriodPicker);
  $('csvBtn').addEventListener('click', exportCsv);
  document.querySelectorAll('#periodTabs button').forEach((b) => b.addEventListener('click', () => setPeriodKind(b.dataset.kind)));
  $('dateInput').addEventListener('change', (e) => {
    if (!e.target.value) return;
    state.period = makePeriod(state.period.kind, new Date(e.target.value + 'T00:00:00'));
    renderControls();
    refresh();
  });
  $('monthInput').addEventListener('change', (e) => {
    if (!e.target.value) return;
    const [y, m] = e.target.value.split('-').map(Number);
    state.period = makePeriod('month', new Date(y, m - 1, 1));
    renderControls();
    refresh();
  });
  $('scrim').addEventListener('click', () => closeSheet());
  $('sheetClose').addEventListener('click', () => closeSheet());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!closeSheet()) closeNav(); } });

  // Wischen über Kopfbereich und Summe wechselt den Zeitraum
  let sx = null, sy = null;
  for (const el of [$('hero'), $('controls')]) {
    el.addEventListener('touchstart', (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (sx == null) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx, dy = t.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 45) shift(dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  // Wischen vom linken Rand öffnet das Menü
  let ex = null, ey = null;
  document.addEventListener('touchstart', (e) => { const t = e.touches[0]; if (t.clientX < 24 && !$('dash').hidden) { ex = t.clientX; ey = t.clientY; } else ex = null; }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (ex == null) return;
    const t = e.changedTouches[0];
    if (t.clientX - ex > 60 && Math.abs(t.clientY - ey) < 50) openNav();
    ex = null;
  }, { passive: true });

  onBack(() => closeSheet() || closeNav() || (state.page !== 'usage' && !$('dash').hidden ? (goto(state.page === 'pv' ? 'savings' : 'usage'), true) : false));
  listenForDrops();
  onResume(() => {
    if (applyTextSize({ ios: isIOS })) applyTheme(); // Schriftgröße in den Einstellungen des Geräts geändert
    if (state.view && Date.now() - state.view.loadedAt.getTime() > 20 * 60000) { refresh(); loadReadings(); syncAuto(); }
  });
  window.matchMedia('(min-width: 1024px) and (min-height: 560px)').addEventListener?.('change', () => closeNav());
}

/* ================================================================ Start */
async function boot() {
  applyTextSize({ ios: isIOS });
  applyTheme();
  applyMode();
  fillIcons();
  startIntro();
  bindLogin();
  bindDashboard();

  // nur für die Tests im Browser: der Text, der in ein Portal eingeschleust wird
  if (PARAMS.has('demo')) window.__nbScoutScript = SCOUT_SCRIPT;

  if (PARAMS.has('demo') || PREVIEW) {
    if (PARAMS.get('period')) state.period = makePeriod(PARAMS.get('period'), PARAMS.get('date') ? new Date(PARAMS.get('date') + 'T00:00:00') : new Date());
    if (PARAMS.get('period') && !PARAMS.get('date')) state.startPeriod = state.period;
    if (PARAMS.get('theme')) state.settings.theme = PARAMS.get('theme');
    if (PARAMS.get('price')) { const pr = Number(PARAMS.get('price')); state.settings.supplier = { all: { ap: pr < 2 ? pr * 100 : pr, gp: Number(PARAMS.get('fee') || 3.9) }, meters: {} }; }
    if (PARAMS.get('remind')) state.settings.contract = { supplier: 'Musterstrom GmbH', kind: 'rabatt', end: PARAMS.get('remind'), days: 30 };
    if (PARAMS.get('chart')) state.settings.chartTypes = { quarter: PARAMS.get('chart'), day: PARAMS.get('chart'), month: PARAMS.get('chart'), year: PARAMS.get('chart') };
    if (PARAMS.get('split')) state.settings.splitBy = PARAMS.get('split');
    if (PARAMS.get('power') === 'noline') state.settings.powerLimit = false;
    if (PARAMS.get('dyn')) {
      const pv = DYNAMIC_PROVIDERS.find((x) => x.id === PARAMS.get('dyn')) || DYNAMIC_PROVIDERS[0];
      state.settings.supplier = { all: { kind: 'dynamic', provider: pv.id, ct: pv.ct ?? 1.8, pct: pv.pct, dgp: pv.gp ?? 4.99, interval: pv.interval, gpOnce: !!pv.gpOnce }, meters: {} };
      state.settings.contract = { supplier: pv.name };
    }
    if (PARAMS.get('mode')) { state.settings.mode = PARAMS.get('mode') === 'simple' ? 'simple' : 'expert'; applyMode(); }
    if (PARAMS.get('power') === 'scroll') state.scrollTo = 'powerPanel';
    if (PARAMS.get('sel')) localStorage.setItem('nb.selection', JSON.stringify(PARAMS.get('sel') === 'all' ? 'all' : PARAMS.get('sel').split(',')));
    applyTheme();
    await doLogin('demo', 'demo', { demo: true });
    if (PARAMS.get('page')) goto(PARAMS.get('page'));
    if (PARAMS.has('menu')) openNav();
    return;
  }

  if (state.settings.source === 'import') {
    // zuletzt mit importierten Dateien gearbeitet: dort weitermachen
    try {
      const store = await getImportStore();
      if (!store.empty) { await startImport(); syncAuto(); return; }
    } catch (e) { console.error(e); }
    showLogin();
    return;
  }

  let username = null, password = null;
  try {
    username = await secure.get('username');
    password = await secure.get('password');
  } catch { /* */ }
  if (username && password) {
    $('user').value = username;
    $('bootText').textContent = 'Anmelden …';
    try {
      await doLogin(username, password, { remember: true, silent: true });
      return;
    } catch (e) {
      if (e.code === 'NETWORK') {
        // Offline-Start mit gespeicherten Zählpunkten und Werten
        const meta = localStorage.getItem('nb.accounts');
        if (meta) {
          state.api = new PortalApi(http);
          state.api.credentials = { username, password };
          state.api.useAccounts(JSON.parse(meta));
          state.accounts = state.api.accounts;
          state.store = new DataStore(state.api, { offline: true });
          state.spot = new SpotStore(http);
          state.zoneStores = {};
          enterDashboard();
          showBanner('Offline: Angezeigt werden die zuletzt geladenen Werte.', true);
          return;
        }
      }
      showLogin(e.message);
      return;
    }
  }
  showLogin();
}

boot().finally(() => {
  // Desktop: bei jedem Start nach Updates sehen, egal ob angemeldet
  if (isDesktop && !PREVIEW && !PARAMS.has('demo')) setTimeout(() => checkForUpdate(), 2000);
});
