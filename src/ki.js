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
const available = !!KiPlugin || isDesktop;

async function tauri(cmd, args) {
  try { return await invoke(cmd, args); } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

/** {supported, installed, downloading, loaded, ramGb, reason} */
export async function kiStatus() {
  if (!available) return { supported: false, reason: 'Auf diesem Gerät gibt es nur den Daten-Chat.' };
  try {
    const s = KiPlugin ? await KiPlugin.status({ size: MODEL.size }) : await tauri('ki_status', { size: MODEL.size });
    return { supported: !!s.supported, installed: !!s.installed, downloading: !!s.downloading, loaded: !!s.loaded,
      ramGb: s.ramGb ?? null, freeGb: s.freeGb ?? null, partBytes: s.partBytes ?? 0, reason: s.reason || '' };
  } catch (e) {
    return { supported: false, reason: e.message || 'KI nicht verfügbar' };
  }
}

/** Modell laden (≈ 1,1 GB), mit Fortsetzen nach Abbruch. onProgress(loaded, total) */
export async function kiDownload(onProgress) {
  if (KiPlugin) {
    const h = await KiPlugin.addListener('kiDownload', (e) => onProgress && onProgress(e.loaded, e.total));
    try { await KiPlugin.download({ url: MODEL.url, sha256: MODEL.sha256, size: MODEL.size }); } finally { h.remove(); }
    return;
  }
  const un = await listen('ki-download', (e) => onProgress && onProgress(e.payload.loaded, e.payload.total));
  try { await tauri('ki_download', { url: MODEL.url, sha256: MODEL.sha256, size: MODEL.size }); } finally { un(); }
}

export async function kiCancelDownload() {
  if (KiPlugin) return KiPlugin.cancelDownload();
  if (isDesktop) return tauri('ki_cancel_download');
}

export async function kiRemove() {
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
export async function kiGenerate(messages, onToken, { maxTokens = 320, temperature = 0.4 } = {}) {
  const id = ++seq;
  if (KiPlugin) {
    const h = await KiPlugin.addListener('kiToken', (e) => { if (e.id === id && onToken) onToken(e.t); });
    try {
      const r = await KiPlugin.generate({ id, messages, maxTokens, temperature });
      return r.text || '';
    } finally { h.remove(); }
  }
  if (isDesktop) {
    const un = await listen('ki-token', (e) => { if (e.payload.id === id && onToken) onToken(e.payload.t); });
    try { return await tauri('ki_chat', { id, messages, maxTokens, temperature }); } finally { un(); }
  }
  throw new Error('KI nicht verfügbar');
}

export { buildMessages, contextLines, cleanAnswer } from './ki-prompt.js';
