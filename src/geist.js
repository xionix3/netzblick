// Der Geist: Netzblicks Helfer, freigestellt aus dem Logo von geister-it.
// geist-kopf.webp: rundes Bild mit Kappe und Gesicht für kleine Größen,
// geist.webp: ganzer Geist mit Schraubenschlüssel und Stecker für große Auftritte.

const FULL_RATIO = 318 / 420;

/** Geist als DOM-Element; full: ganzer Geist statt Kopf, size: Breite in Pixeln */
export function geist({ size = 40, full = false } = {}) {
  const span = document.createElement('span');
  span.className = full ? 'geist-wrap geist-wrap--full' : 'geist-wrap';
  const img = document.createElement('img');
  img.src = full ? 'brand/geist.webp' : 'brand/geist-kopf.webp';
  img.alt = '';
  img.width = size;
  img.height = full ? Math.round(size * FULL_RATIO) : size;
  img.decoding = 'async';
  img.className = 'geist';
  span.append(img);
  return span;
}
