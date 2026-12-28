// Kleine Ergänzungen für ältere Geräte: Android ohne aktuelle Web-Ansicht, iPhone mit iOS 15, älteres macOS.
// Neuere Schreibweisen übersetzt schon esbuild (scripts/build.mjs), hier stehen nur fehlende Funktionen.
const E = typeof Element === 'undefined' ? null : Element.prototype;
if (E && !E.replaceChildren) {
  E.replaceChildren = function (...nodes) {
    while (this.firstChild) this.removeChild(this.firstChild);
    this.append(...nodes);
  };
}
if (typeof Blob !== 'undefined' && !Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function () { return new Response(this).arrayBuffer(); };
}
