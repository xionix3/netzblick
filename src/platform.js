// Plattform-Schicht: nativer HTTP-Zugriff (kein CORS), sicherer Speicher, Teilen, Zurück-Taste
// Android, iPhone: Capacitor. Windows, macOS, Linux: Tauri (src-tauri/src/main.rs). Sonst: Browser (nur Demo).
import { Capacitor, CapacitorHttp, SystemBars, SystemBarsStyle, registerPlugin } from '@capacitor/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { App } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PORTAL_SCRIPT, LINKS_SCRIPT, fromBase64 } from './portalfenster.js';

/** App (Android oder iPhone) */
export const isNative = Capacitor.isNativePlatform();
/** iPhone/iPad-App */
export const isIOS = Capacitor.getPlatform() === 'ios';
/** Desktop-Programm (Windows, macOS, Linux) */
export const isDesktop = typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;
/** App oder Desktop-Programm: echte Anmeldung möglich */
export const isApp = isNative || isDesktop;

/**
 * Grobe Angabe zum Gerät für Rückmeldungen: Plattform, Version des Betriebssystems und der Web-Ansicht.
 * Bewusst nicht die ganze Kennung des Browsers, nur was zum Nachstellen eines Fehlers nötig ist.
 */
export function deviceInfo(ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '') {
  const where = isDesktop ? 'Desktop' : isIOS ? 'iPhone' : isNative ? 'Android' : 'Web';
  const os = (/Android [\d.]+/.exec(ua) || /Windows NT [\d.]+/.exec(ua) || /Mac OS X [\d_.]+/.exec(ua) || /iPhone OS [\d_]+/.exec(ua) || /Linux/.exec(ua) || [''])[0].replace(/_/g, '.');
  const engine = (/(?:Chrome|Edg|Firefox)\/\d+/.exec(ua) || /Version\/\d+/.exec(ua) || [''])[0].replace('Version/', 'Safari/').replace('/', ' ');
  return [where, os, engine].filter(Boolean).join(', ');
}

/** Tauri-Befehl aufrufen; Fehler kommen als Text und werden zu Error */
async function call(cmd, args) {
  try { return await invoke(cmd, args); } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

/** HTTP über die native Schicht (umgeht CORS); im Browser über fetch */
export async function http({ method = 'GET', url, headers = {}, data }) {
  if (isNative) {
    const r = await CapacitorHttp.request({
      method,
      url,
      headers,
      data,
      responseType: 'text',
      connectTimeout: 20000,
      readTimeout: 60000,
    });
    let d = r.data;
    if (typeof d === 'string') {
      try { d = JSON.parse(d); } catch { /* Text belassen */ }
    }
    const hs = {};
    for (const [k, v] of Object.entries(r.headers || {})) hs[k.toLowerCase()] = v;
    return { status: r.status, data: d, headers: hs };
  }
  if (isDesktop) {
    const body = data === undefined ? undefined : typeof data === 'string' ? data : JSON.stringify(data);
    const r = await call('http_request', { req: { method, url, headers, body } });
    let d = r.body;
    try { d = JSON.parse(d); } catch { /* Text belassen */ }
    return { status: r.status, data: d, headers: r.headers || {} };
  }
  const r = await fetch(url, { method, headers, body: data !== undefined ? JSON.stringify(data) : undefined });
  const t = await r.text();
  let d = t;
  try { d = JSON.parse(t); } catch { /* Text */ }
  const hs = {};
  r.headers.forEach((v, k) => { hs[k.toLowerCase()] = v; });
  return { status: r.status, data: d, headers: hs };
}

/* ------------------------------------------------------------ Sicherer Speicher */
// Android: eigenes natives Plugin (SecureStorePlugin.java), AES-GCM mit Schlüssel im Android Keystore.
// iPhone: gleiches Plugin in Swift (native/secure-store), Schlüsselbund, nur dieses Gerät.
// Desktop: Schlüsselbund des Systems (Windows-Anmeldeinformationen, macOS-Schlüsselbund, Linux Secret Service).
const SecureStore = registerPlugin('SecureStore');

export const secure = {
  async get(key) {
    if (isDesktop) return call('secret_get', { key });
    if (!isNative) return sessionStorage.getItem('nb.secure.' + key);
    const r = await SecureStore.get({ key });
    return r && r.value != null ? r.value : null;
  },
  async set(key, value) {
    if (isDesktop) return call('secret_set', { key, value });
    if (!isNative) return sessionStorage.setItem('nb.secure.' + key, value);
    await SecureStore.set({ key, value });
  },
  async remove(key) {
    if (isDesktop) return call('secret_remove', { key });
    if (!isNative) return sessionStorage.removeItem('nb.secure.' + key);
    await SecureStore.remove({ key });
  },
};

/* ------------------------------------------------------------ Einstellungen */
const SETTINGS_KEY = 'nb.settings';
export const DEFAULT_SETTINGS = {
  pricePerKwh: null, // € je kWh (brutto, Energie + Netz)
  feePerMonth: null, // € je Monat (Grundpauschalen)
  meterNames: {},
  theme: 'system',
  compareMode: 'prev',
  chartTypes: null, // Diagrammart je Auflösung: {quarter|day|month|year: 'bar'|'line'|'area'|'pie'}
  splitBy: 'meter', // Kreisdiagramm: 'meter' | 'daypart' | 'weekpart'
  kundenportal: 'auto', // 'auto' (Anmeldung des Smart-Meter-Portals) | 'own' (eigene Zugangsdaten) | 'off'
  intro: true, // Marken-Animation beim Start
};
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* */ }
}

/* ------------------------------------------------------------ Teilen / Export */
export async function shareCsv(filename, csv) {
  return shareFile(filename, '\ufeff' + csv, 'text/csv;charset=utf-8', 'Werte teilen');
}

/** Textdatei teilen (App), speichern (Desktop) bzw. herunterladen (Browser) */
export async function shareFile(filename, text, mime, dialogTitle = 'Teilen') {
  if (isDesktop) {
    await call('save_text_file', { name: filename, text });
    return;
  }
  if (isNative) {
    const res = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: filename, url: res.uri, dialogTitle });
    return;
  }
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ------------------------------------------------------------ Portal erkunden (Android, iPhone und Desktop) */
// Eigenes Fenster mit der Seite eines Netzbetreibers; ein eingeschleustes Skript notiert den Aufbau der Abrufe.
// Android: PortalScoutPlugin.java. iPhone: native/portal-scout. Desktop: scout_open und scout_finish in src-tauri/src/main.rs.
const PortalScout = registerPlugin('PortalScout');
export const scoutAvailable = isNative || isDesktop;
let scoutEnd = null;

/** Fenster öffnen und warten, bis die Testerin fertig ist → {records, nav} (records schon ohne Inhalte) */
export async function scoutRun({ url, script, title, done }) {
  if (isNative) {
    const r = await PortalScout.open({ url, script, title, done });
    return { records: r.records || [], nav: r.nav || [] };
  }
  await call('scout_open', { url, script });
  return new Promise((resolve) => {
    let over = false, unlisten = null;
    const end = async () => {
      if (over) return;
      over = true;
      scoutEnd = null;
      if (unlisten) unlisten();
      let r = { nav: [], data: null };
      try { r = await call('scout_finish'); } catch { /* Fenster schon zu */ }
      let records = [];
      try {
        if (r.data) records = JSON.parse(decodeURIComponent(escape(atob(r.data.replace(/-/g, '+').replace(/_/g, '/')))));
      } catch { records = []; }
      resolve({ records, nav: r.nav || [] });
    };
    scoutEnd = end;
    // „Fertig“ im Fenster des Portals
    listen('scout-done', end).then((u) => { unlisten = u; if (over) u(); });
  });
}

/** Desktop: von Netzblick aus fertig machen (auch wenn das Fenster des Portals schon geschlossen wurde) */
export function scoutStop() {
  if (scoutEnd) scoutEnd();
}

/* ------------------------------------------------------------ Portal-Fenster: Datei im Portal holen */
/**
 * Portal des Netzbetreibers in einem eigenen Fenster öffnen und übernehmen, was man dort herunterlädt.
 * texts: {got, busy, fail} für die Leiste im Fenster der App, {n} = Zahl der Dateien;
 * onFile({name, ok, count}): am Desktop gleich nach jeder Datei
 * → [{name, data: Uint8Array}], sobald das Fenster zu ist
 */
export async function portalFiles({ url, title, done, texts = {}, onFile = () => {} }) {
  if (isNative) {
    const r = await PortalScout.open({ url, script: isIOS ? LINKS_SCRIPT : `${PORTAL_SCRIPT}\n${LINKS_SCRIPT}`, title, done, files: true, ...texts });
    return (r.files || []).map((f) => ({ name: f.name, data: fromBase64(f.data) }));
  }
  const files = [], waiting = [], stop = [];
  const closed = new Promise((resolve) => {
    listen('portal-closed', () => resolve()).then((u) => stop.push(u));
  });
  stop.push(await listen('portal-file', ({ payload: f }) => {
    waiting.push((async () => {
      if (f.ok) files.push({ name: f.name, data: new Uint8Array(await call('portal_file', { id: f.id })) });
      onFile({ name: f.name, ok: f.ok, count: files.length });
    })().catch((e) => console.error(e)));
  }));
  try {
    await call('portal_open', { url, title, script: LINKS_SCRIPT });
    await closed;
    await Promise.all(waiting);
  } finally {
    for (const u of stop) u();
  }
  return files;
}

/** Das Fenster des Portals von Netzblick aus schließen, wie „Fertig“ */
export const portalClose = () => (isDesktop ? call('portal_close') : PortalScout.close()).catch(() => {});

/** Bericht übergeben. Android: E-Mail mit Anhang, Empfänger eingetragen. Sonst: Datei speichern oder teilen. → 'mail' | 'saved' */
export async function sendReport({ to, subject, body, filename, text }) {
  if (isNative && !isIOS) {
    await PortalScout.sendMail({ to, subject, body, filename, text });
    return 'mail';
  }
  await shareFile(filename, text, 'text/plain;charset=utf-8', subject);
  return 'saved';
}

/* ------------------------------------------------------------ Startbildschirm-Widget (nur Android) */
const WidgetBridge = registerPlugin('WidgetBridge');

/** Zählpunkte für den Abruf im Hintergrund (nur IDs; die Zugangsdaten liest das Widget verschlüsselt selbst) */
export async function configureWidget(config) {
  if (!isNative || isIOS) return;
  try { await WidgetBridge.configure({ config: JSON.stringify(config) }); } catch { /* ältere App */ }
}

/** Kennzahlen an das Widget geben (Texte fertig formatiert); null löscht sie (Abmelden) */
export async function updateWidget(data) {
  if (!isNative || isIOS) return;
  try {
    if (data) await WidgetBridge.update({ data: JSON.stringify(data) });
    else await WidgetBridge.clear();
  } catch { /* ältere App ohne Widget */ }
}

/* ------------------------------------------------------------ Erinnerungen (lokale Benachrichtigung) */
export const REMINDER_ID = 4711;

/** Erinnerung planen. Ergebnis: 'ok' | 'denied' | 'unsupported' */
export async function scheduleReminder({ id = REMINDER_ID, at, title, body }) {
  if (!isNative) return 'unsupported';
  let perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') return 'denied';
  await LocalNotifications.cancel({ notifications: [{ id }] }).catch(() => {});
  // ungenaue Weckzeit genügt (keine Sonderberechtigung für exakte Alarme nötig)
  await LocalNotifications.schedule({
    notifications: [{ id, title, body, schedule: { at, allowWhileIdle: true }, isExactNotification: false, smallIcon: 'ic_stat_netzblick', iconColor: '#2A78D6' }],
  });
  return 'ok';
}

/** Erlaubnis für Benachrichtigungen (z. B. Fortschritt des KI-Downloads). true = erlaubt */
export async function askNotifications() {
  if (!isNative) return false;
  let perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
  return perm.display === 'granted';
}

export async function cancelReminder(id = REMINDER_ID) {
  if (!isNative) return;
  await LocalNotifications.cancel({ notifications: [{ id }] }).catch(() => {});
}

/** Ist die Erinnerung noch eingeplant? (null = unbekannt, z. B. im Browser) */
export async function reminderPending(id = REMINDER_ID) {
  if (!isNative) return null;
  try {
    const { notifications } = await LocalNotifications.getPending();
    return notifications.some((n) => n.id === id);
  } catch { return null; }
}

/** Externe Adresse öffnen (Telefon, E-Mail, Karte, Webseite) */
export function openExternal(url) {
  if (isDesktop) {
    call('open_external', { url }).catch(() => {});
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  // In der App öffnet Capacitor fremde Adressen im Browser bzw. in der passenden App (Telefon, Mail, Karten)
  if (!isNative && /^https?:/.test(url)) { a.target = '_blank'; a.rel = 'noopener'; }
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ------------------------------------------------------------ System */
export function onBack(handler) {
  if (!isNative) return;
  App.addListener('backButton', () => {
    if (!handler()) App.minimizeApp();
  });
}

export function onResume(handler) {
  if (!isNative) return;
  App.addListener('resume', handler);
}

export function setSystemBars(dark) {
  if (!isNative) return;
  SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}

/* ------------------------------------------------------------ Desktop: Updates im Programm */
// supported: false → das Programm kann sich nicht selbst aktualisieren (kein Schlüssel, .deb-Paket): Download-Link zeigen
export const updater = {
  async check() {
    if (!isDesktop) return { supported: false };
    try {
      return { supported: true, update: await call('update_check') };
    } catch (e) {
      if (/^store$/.test(e.message)) return { supported: false, store: true };
      if (/unsupported/.test(e.message)) return { supported: false };
      throw e;
    }
  },
  /** Lädt, prüft die Signatur, installiert und startet neu (kehrt bei Erfolg nicht zurück) */
  install: () => call('update_install'),
};

/* ------------------------------------------------------------ Desktop: Links im Browser öffnen */
// Links mit fremder Adresse nicht im Programmfenster laden (das Programm blockiert es ohnehin), sondern im Standardprogramm öffnen
if (isDesktop) {
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (/^(https?:|mailto:|tel:)/i.test(href)) { e.preventDefault(); openExternal(href); }
  }, true);
}
