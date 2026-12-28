// Schriftgröße des Geräts (Einstellungen → Bedienungshilfen oder Anzeige). Android vergrößert in der Web-Ansicht alle
// Texte von selbst, nur nicht, was gezeichnet ist: Beschriftungen in Diagrammen. Auf dem iPhone bleibt in Apps wie dieser
// alles gleich groß, dort übernimmt Netzblick die eingestellte Größe selbst. Am Computer gibt es Strg + Plus.
let scale = 1;

/** So viel größer als üblich sind Texte auf diesem Gerät, 1 = normal, höchstens 2 */
export const textScale = () => scale;

/** Größe feststellen und anwenden → true, wenn sie sich geändert hat */
export function applyTextSize({ ios = false } = {}) {
  const root = document.documentElement, test = Number(window.__nbTextScale) || 0; // für Tests im Browser
  const size = (css) => {
    const el = document.createElement('span');
    el.style.cssText = `position:absolute;visibility:hidden;${css}`;
    document.body.append(el);
    const px = parseFloat(getComputedStyle(el).fontSize);
    el.remove();
    return px;
  };
  root.style.webkitTextSizeAdjust = '';
  // iPhone: 17 Punkt ist die übliche Größe. Android: 100 px werden zum Beispiel zu 130.
  const found = test || (ios ? size('font:-apple-system-body') / 17 : size('font-size:100px') / 100);
  const next = Math.min(2, Math.max(0.8, Math.round((found || 1) * 100) / 100));
  if (ios || test) root.style.webkitTextSizeAdjust = `${Math.round(next * 100)}%`;
  root.style.setProperty('--text-scale', String(next));
  root.toggleAttribute('data-big', next >= 1.2); // eigene Regeln am Ende von app.css
  const changed = next !== scale;
  scale = next;
  return changed;
}
