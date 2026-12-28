// Lokale KI für „Frag den Geist“: Sprachmodell auf dem Gerät (llama.cpp), nichts verlässt das Gerät.
// Android: Plugin „Ki“ (android/…/KiPlugin.java), Desktop: Befehle ki_* (src-tauri/src/ki.rs).
// Die Zahlen rechnet weiter der Daten-Chat (chat.js); die KI formuliert, erklärt und plaudert.
import { registerPlugin } from '@capacitor/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isNative, isIOS, isDesktop } from './platform.js';
import { MODEL } from './ki-modell.js';

export { MODEL };

const KiPlugin = isNative && !isIOS ? registerPlugin('Ki') : null;
// Vorführung im Browser (?ki=demo): tut so, als gäbe es die KI, für Oberflächentests ohne Modell
/* global __STORE__ */
const DEMO = !(typeof __STORE__ !== 'undefined' && __STORE__) && !KiPlugin && !isDesktop && typeof location !== 'undefined' && new URLSearchParams(location.search).get('ki') === 'demo';
const available = !!KiPlugin || isDesktop || DEMO;
/** Vorführung im Browser (?ki=demo) */
export const kiIsDemo = DEMO;
const demo = { installed: false, running: false, loaded: 0, timer: null, progress: null, done: null };
function demoTick() {
  demo.loaded = Math.min(MODEL.size, demo.loaded + MODEL.size / 20);
  if (demo.progress) demo.progress(demo.loaded, MODEL.size);
  if (demo.loaded >= MODEL.size) {
    clearInterval(demo.timer);
    Object.assign(demo, { running: false, installed: true });
    if (demo.done) demo.done({ error: null, paused: false });
  }
}

async function tauri(cmd, args) {
  try { return await invoke(cmd, args); } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

/** {supported, installed, otherInstalled, downloading, partBytes, dlLoaded, dlTotal, error, loaded, ramGb, freeGb, reason} */
export async function kiStatus() {
  if (!available) return { supported: false, reason: 'Auf diesem Gerät gibt es nur den Daten-Chat.' };
  try {
    const args = { size: MODEL.size, id: MODEL.id };
    if (DEMO) return { supported: true, installed: demo.installed, otherInstalled: false, downloading: demo.running, loaded: false, partBytes: demo.installed ? 0 : demo.loaded, dlLoaded: demo.loaded, dlTotal: MODEL.size, error: null, ramGb: 8, freeGb: 50, reason: '' };
    const s = KiPlugin ? await KiPlugin.status(args) : await tauri('ki_status', args);
    return {
      supported: !!s.supported, installed: !!s.installed, otherInstalled: !!s.otherInstalled,
      downloading: !!s.downloading, loaded: !!s.loaded, partBytes: s.partBytes ?? 0,
      dlLoaded: s.dlLoaded ?? 0, dlTotal: s.dlTotal || MODEL.size, error: s.error || null,
      ramGb: s.ramGb ?? null, freeGb: s.freeGb ?? null, reason: s.reason || '',
    };
  } catch (e) {
    return { supported: false, reason: e.message || 'KI nicht verfügbar' };
  }
}

let watching = false;
/** Fortschritt und Ende des Downloads beobachten (einmal einrichten). progress(loaded, total), done({error, paused}) */
export async function kiWatch({ progress, done }) {
  if (watching || !available) return;
  watching = true;
  if (DEMO) { Object.assign(demo, { progress, done }); return; }
  if (KiPlugin) {
    await KiPlugin.addListener('kiDownload', (e) => progress && progress(e.loaded, e.total));
    await KiPlugin.addListener('kiDownloadDone', (e) => done && done({ error: e.error || null, paused: !!e.paused }));
    return;
  }
  await listen('ki-download', (e) => progress && progress(e.payload.loaded, e.payload.total));
  await listen('ki-download-done', (e) => done && done({ error: e.payload.error || null, paused: !!e.payload.paused }));
}

/** Modell im Hintergrund laden oder fortsetzen (≈ 2,4 GB); kehrt sofort zurück.
 *  → {removedOld}: bei zu wenig Platz wurde das bisherige Modell vorher entfernt */
export async function kiDownload() {
  const args = { url: MODEL.url, sha256: MODEL.sha256, size: MODEL.size, id: MODEL.id };
  if (DEMO) { if (!demo.running) { demo.running = true; demo.timer = setInterval(demoTick, 300); } return { removedOld: false }; }
  if (KiPlugin) { const r = await KiPlugin.download(args); return { removedOld: !!(r && r.removedOld) }; }
  return { removedOld: !!(await tauri('ki_download', args)) };
}

/** Pausieren: Geladenes bleibt, Fortsetzen lädt nur den Rest */
export async function kiPause() {
  if (DEMO) { clearInterval(demo.timer); demo.running = false; if (demo.done) demo.done({ error: null, paused: true }); return; }
  if (KiPlugin) return KiPlugin.pause();
  if (isDesktop) return tauri('ki_cancel_download');
}

export async function kiRemove() {
  if (DEMO) { clearInterval(demo.timer); Object.assign(demo, { installed: false, running: false, loaded: 0 }); return; }
  if (KiPlugin) return KiPlugin.remove();
  if (isDesktop) return tauri('ki_remove');
}

/** Modell aus dem Speicher nehmen (z. B. wenn der KI-Chat ausgeschaltet wird) */
export async function kiUnload() {
  if (KiPlugin) return KiPlugin.unload().catch(() => {});
  if (isDesktop) return tauri('ki_unload').catch(() => {});
}

export function kiStop() {
  if (KiPlugin) KiPlugin.stop().catch(() => {});
  else if (isDesktop) tauri('ki_stop').catch(() => {});
}

let seq = 0;
/** Antwort erzeugen; onToken(stück) für die Anzeige während des Schreibens. → ganzer Text */
export async function kiGenerate(messages, onToken, { maxTokens = 260, temperature = 0.3 } = {}) {
  const id = ++seq;
  if (DEMO) {
    const sys = messages[0].content;
    const calc = (/Auswertung der App zur aktuellen Frage: ([^\n]+)/.exec(sys) || [])[1];
    const text = calc ? `Gern! ${calc} Schau dir dazu die passende Seite an.` : 'Das ist eine Vorführung ohne Sprachmodell. Frag mich zu Verbrauch, Kosten oder Spitzen.';
    let out = '';
    for (const w of text.match(/\S+\s*/g)) { out += w; if (onToken) onToken(w); await new Promise((r) => setTimeout(r, 25)); }
    return out;
  }
  if (KiPlugin) {
    const h = await KiPlugin.addListener('kiToken', (e) => { if (e.id === id && onToken) onToken(e.t); });
    try {
      const r = await KiPlugin.generate({ id, messages, maxTokens, temperature, modelId: MODEL.id, size: MODEL.size });
      return r.text || '';
    } finally { h.remove(); }
  }
  if (isDesktop) {
    const un = await listen('ki-token', (e) => { if (e.payload.id === id && onToken) onToken(e.payload.t); });
    try { return await tauri('ki_chat', { id, messages, maxTokens, temperature, modelId: MODEL.id, size: MODEL.size }); } finally { un(); }
  }
  throw new Error('KI nicht verfügbar');
}

export { buildMessages, contextLines, cleanAnswer } from './ki-prompt.js';
