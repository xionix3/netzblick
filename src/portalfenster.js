// Portal-Fenster: Man meldet sich in Netzblick im Portal seines Netzbetreibers an und lädt dort die Datei mit den
// Messwerten herunter. Netzblick übernimmt sie gleich, ohne Umweg über den Ordner für Downloads. Die Anmeldung geht
// direkt an den Netzbetreiber. Netzblick liest dort weder Eingaben noch Inhalte, es nimmt nur die Datei entgegen, die man
// selbst herunterlädt. Danach ist die Anmeldung in diesem Fenster wieder gelöscht.
//
// iPhone und Desktop fangen Downloads selbst ab (WKDownload, WebView2, WebKitGTK). Die Web-Ansicht von Android kann das nur
// für einfache Adressen. Dateien, die das Portal erst in der Seite zusammenbaut (blob:) oder nach einem Formular schickt,
// reicht dort das folgende Skript weiter.

/**
 * Läuft IM Fenster des Portals, in jedem Rahmen und vor den Skripten der Seite (als Text eingeschleust).
 * Muss ohne alles von außen auskommen: keine Importe, keine Bezüge auf andere Stellen dieser Datei.
 * Brücke NetzblickPortal: begin(name) → Nummer oder -1, expect(nr, size) → darf kommen, part(nr, base64), end(nr, name),
 * failed(nr), fallback(nr, url): Netzblick holt die Adresse selbst, mit der Anmeldung dieses Fensters
 */
export function portalGrabber(global) {
  var bridge = global.NetzblickPortal;
  if (!bridge || global.__nbGrab) return;
  var doc = global.document, fetch0 = global.fetch, PART = 400000;
  var blobs = {}, order = []; // zuletzt gebaute Dateien, Adresse → Inhalt
  var link = null; // zuletzt angetippter Verweis: sein Dateiname
  var form = null; // zuletzt abgeschicktes Formular, falls die Antwort ein Download ist

  function send(id, blob, name) {
    if (!bridge.expect(id, blob.size)) return; // zu groß
    var r = new global.FileReader();
    r.onload = function () {
      var s = String(r.result), at = s.indexOf(','), data = at < 0 ? '' : s.slice(at + 1);
      for (var i = 0; i < data.length; i += PART) bridge.part(id, data.slice(i, i + PART));
      bridge.end(id, String(name || ''));
    };
    r.onerror = function () { bridge.failed(id); };
    r.readAsDataURL(blob);
  }
  function headerName(h) {
    var m = /filename\*\s*=\s*[^']*''([^;]+)/i.exec(h || '');
    if (m) { try { return decodeURIComponent(m[1].trim()); } catch (e) { /* unten weiter */ } }
    m = /filename\s*=\s*"?([^";]+)/i.exec(h || '');
    return m ? m[1].trim() : '';
  }
  function dataBlob(url) {
    var m = /^data:([^,]*),([\s\S]*)$/i.exec(url);
    if (!m) return null;
    if (!/;base64/i.test(m[1])) return new global.Blob([decodeURIComponent(m[2])], { type: m[1].split(';')[0] });
    var s = global.atob(decodeURIComponent(m[2]).replace(/\s/g, '')), b = new global.Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new global.Blob([b], { type: m[1].split(';')[0] });
  }
  var plain = function (u) { return String(u).split('#')[0]; };
  function posted(url) { return form && Date.now() - form.at < 120000 && plain(form.url) === plain(url) ? form : null; }

  /** Datei holen und weiterreichen → true, wenn das Skript sich darum kümmert */
  function grab(url, hint) {
    url = String(url);
    var name = (link && link.url === url && Date.now() - link.at < 60000 && link.name) || '';
    var made = blobs[url] || null;
    if (/^data:/i.test(url)) {
      try { made = dataBlob(url); } catch (e) { made = null; }
      if (!made) return false;
    }
    if (!made && (!fetch0 || !/^(blob:|https?:)/i.test(url))) return false;
    var id = bridge.begin(String(name || hint || ''));
    if (id < 0) return true; // zu viele auf einmal
    if (made) { send(id, made, name || hint); return true; }
    var p = posted(url);
    fetch0.call(global, url, p ? { method: 'POST', body: p.body, credentials: 'include' } : { credentials: 'include' })
      .then(function (r) {
        if (!r.ok) throw new Error(String(r.status));
        var h = r.headers.get('content-disposition');
        return r.blob().then(function (b) { send(id, b, name || headerName(h) || hint); });
      })
      // fremde Adresse oder strenge Regeln der Seite: Netzblick holt die Datei mit der Sitzung des Fensters selbst
      .catch(function () { if (p || /^blob:/i.test(url)) bridge.failed(id); else bridge.fallback(id, url); });
    return true;
  }

  /** Netzblick ruft das auf, wenn die Web-Ansicht einen Download meldet. Der Auslöser kann in einem Rahmen der Seite liegen. */
  global.__nbHas = function (url) { return !!blobs[url] || !!posted(url); };
  global.__nbGrab = function (url, hint) {
    if (!global.__nbHas(url)) {
      for (var i = 0; i < global.frames.length; i++) {
        try { if (global.frames[i].__nbHas && global.frames[i].__nbHas(url)) return global.frames[i].__nbGrab(url, hint); } catch (e) { /* fremder Rahmen */ }
      }
    }
    return grab(url, hint);
  };

  // Dateien, die die Seite selbst baut
  var make = global.URL && global.URL.createObjectURL;
  if (make) {
    global.URL.createObjectURL = function (b) {
      var u = make.apply(global.URL, arguments);
      if (b instanceof global.Blob) { blobs[u] = b; order.push(u); if (order.length > 12) delete blobs[order.shift()]; }
      return u;
    };
  }
  /** → true: übernommen, die Web-Ansicht soll nichts mehr tun. So wird auch keine Adresse zweimal abgerufen, die nur einmal gilt. */
  function clicked(a) {
    link = { url: a.href, name: a.getAttribute('download') || '', at: Date.now() };
    var own = /^(blob|data):/i.test(a.href) || (a.origin && a.origin === global.location.origin);
    return a.hasAttribute('download') && own ? grab(a.href) : false;
  }
  global.addEventListener('click', function (e) {
    if (e.defaultPrevented) return;
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) if (path[i] && path[i].tagName === 'A' && path[i].href) { if (clicked(path[i])) e.preventDefault(); return; }
  });
  // Verweise, die nie in der Seite hängen, lösen dort auch kein Ereignis aus
  var A = global.HTMLAnchorElement && global.HTMLAnchorElement.prototype;
  if (A) {
    var click = A.click, dispatch = global.EventTarget.prototype.dispatchEvent;
    A.click = function () { return !this.isConnected && this.href && clicked(this) ? undefined : click.apply(this, arguments); };
    A.dispatchEvent = function (e) { return e && e.type === 'click' && !this.isConnected && this.href && clicked(this) ? false : dispatch.apply(this, arguments); };
  }

  // Formulare, deren Antwort eine Datei ist. Formulare mit einem Kennwort bleiben außen vor.
  function noted(f, by) {
    form = null;
    try {
      var at = function (n) { return (by && by.getAttribute('form' + n)) || f.getAttribute(n) || ''; };
      if (!/^post$/i.test(at('method')) || f.querySelector('input[type=password]')) return;
      var data = new global.FormData(f), body = data;
      if (by && by.name) data.append(by.name, by.value || '');
      if (!/multipart/i.test(at('enctype'))) {
        body = new global.URLSearchParams();
        data.forEach(function (v, k) { body.append(k, typeof v === 'string' ? v : ''); });
      }
      form = { url: new global.URL(at('action') || doc.location.href, doc.baseURI).href, body: body, at: Date.now() };
    } catch (e) { form = null; }
  }
  global.addEventListener('submit', function (e) { if (!e.defaultPrevented && e.target && e.target.tagName === 'FORM') noted(e.target, e.submitter); });
  var F = global.HTMLFormElement && global.HTMLFormElement.prototype;
  if (F) {
    var submit = F.submit;
    F.submit = function () { noted(this, null); return submit.apply(this, arguments); };
  }
}

/**
 * Verweise und Formulare, die ein neues Fenster wollen, bleiben in diesem. Hier ist man angemeldet, und nur hier kommen
 * Dateien an. Läuft wie oben im Fenster des Portals.
 */
export function sameWindow(global) {
  if (global.__nbLinks) return;
  global.__nbLinks = true;
  var away = function (t) {
    if (!t || /^_(self|top|parent)$/i.test(t)) return false;
    try { return !global.frames[t]; } catch (e) { return false; } // ein Rahmen dieser Seite ist kein neues Fenster
  };
  global.addEventListener('click', function (e) {
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) if (path[i] && path[i].tagName === 'A' && path[i].href) { if (away(path[i].target)) path[i].target = '_self'; return; }
  }, true);
  global.addEventListener('submit', function (e) { if (e.target && away(e.target.target)) e.target.target = '_self'; }, true);
  var none = function () {};
  var go = function (url) { if (url && !/^about:/i.test(String(url))) global.location.href = String(url); };
  // Manche Seiten öffnen erst ein leeres Fenster und setzen dann dessen Adresse. Sie bekommen einen Platzhalter.
  function stand() {
    var place = { assign: go, replace: go, reload: none, toString: function () { return 'about:blank'; } };
    Object.defineProperty(place, 'href', { get: function () { return 'about:blank'; }, set: go });
    var win = {
      closed: false, opener: global, name: '', focus: none, blur: none, print: none, postMessage: none, addEventListener: none, removeEventListener: none,
      document: global.document.implementation.createHTMLDocument(''), close: function () { win.closed = true; },
    };
    Object.defineProperty(win, 'location', { get: function () { return place; }, set: go });
    return win;
  }
  var frame = function (name) { try { return (name && !away(name) && global.frames[name]) || null; } catch (e) { return null; } };
  global.open = function (url, name) {
    if (/^_(self|top|parent)$/i.test(name || '')) { go(url); return global; }
    var f = frame(name);
    if (f) { if (url) f.location.href = String(url); return f; }
    go(url);
    return stand();
  };
  // Speichern über einen Dialog des Browsers ginge an Netzblick vorbei. Ohne ihn nehmen Seiten den üblichen Weg.
  try { delete global.showSaveFilePicker; } catch (e) { /* gibt es hier nicht */ }
}

/**
 * Manche Portale schicken ihre CSV-Datei ohne Hinweis auf einen Download, dann zeigt sie das Fenster als Text an.
 * Hier wird daraus doch ein Download, danach geht es zurück auf die Seite davor. Läuft im Fenster des Portals.
 */
export function shownTable(global) {
  var doc = global.document, type = String(doc.contentType || '').toLowerCase();
  if (global.__nbTable || !/^(text\/(plain|(x-)?csv|comma-separated-values|tab-separated-values)|application\/(x-)?csv)$/.test(type)) return;
  global.__nbTable = true;
  var bare = function (s) { return String(s).replace(/^\uFEFF/, '').replace(/\r/g, '').trim(); };
  function look() {
    var text = doc.body ? doc.body.textContent : '';
    var rows = text.split('\n').slice(0, 60).filter(function (l) { return /[;,\t].*\d/.test(l); }).length;
    if (rows < 5) return; // eine Meldung, keine Tabelle
    var name = global.location.pathname.split('/').pop() || 'Datei';
    try { name = decodeURIComponent(name); } catch (e) { /* so lassen */ }
    if (!/\.\w{2,5}$/.test(name)) name += '.csv';
    var give = function (blob) {
      var a = doc.createElement('a');
      a.href = global.URL.createObjectURL(blob);
      a.download = name;
      doc.body.appendChild(a);
      a.click();
      a.remove();
      if (global.top === global && global.history.length > 1) global.setTimeout(function () { global.history.back(); }, 900);
    };
    // Am besten die Bytes, wie sie das Portal schickt. Kommt beim zweiten Abruf etwas anderes, dann der Text von hier.
    global.fetch(global.location.href, { credentials: 'include', cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.blob() : null; })
      .then(function (b) {
        return b && b.arrayBuffer().then(function (d) { return bare(new global.TextDecoder(doc.characterSet).decode(d)) === bare(text) ? b : null; });
      })
      .catch(function () { return null; })
      .then(function (b) { give(b || new global.Blob([text], { type: 'text/csv' })); });
  }
  // ältere Web-Ansichten von Android bekommen das Skript erst, wenn die Seite schon steht
  if (doc.readyState === 'loading') global.addEventListener('DOMContentLoaded', look);
  else look();
}

/** Die Skripte als Text für das Fenster. PORTAL_SCRIPT braucht nur Android, LINKS_SCRIPT alle. */
export const PORTAL_SCRIPT = `(${portalGrabber.toString()})(window);`;
export const LINKS_SCRIPT = `(${sameWindow.toString()})(window);\n(${shownTable.toString()})(window);`;

/** Base64 → Bytes */
export function fromBase64(s) {
  const bin = atob(String(s).replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
