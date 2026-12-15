// Portal erkunden: Eine Testerin meldet sich auf der Seite ihres Netzbetreibers an (in einem eigenen Fenster,
// direkt beim Netzbetreiber). Währenddessen notiert Netzblick, WIE das Portal seine Daten holt: welche Adressen,
// welche Feldnamen, welche Art von Werten. Die Werte selbst, Zählpunktnummern, Namen, Passwörter und Tokens
// werden schon im Fenster des Portals ersetzt und verlassen es nie. Den Bericht sieht man, bevor man ihn sendet.

/**
 * Läuft IM Fenster des Portals (als Text eingeschleust) und in Netzblick selbst (nur die Hilfsfunktionen).
 * Muss ohne alles von außen auskommen: keine Importe, keine Bezüge auf andere Stellen dieser Datei.
 * install: true = Abrufe des Portals mitschreiben, false = nur die Hilfsfunktionen zurückgeben
 */
export function scoutRecorder(global, install) {
  var PERSONAL = /name|vorname|nachname|first|last|stra(ss|ß)e|street|adress|address|^ort|ort$|city|stadt|plz|zip|postal|mail|telefon|phone|mobil|iban|bic|konto|geburt|birth|kunde|customer|partner|user|benutzer|login|firma|company|titel|anrede|salut|token|secret|passw|pwd|kennwort|session|auth|key|signatur|hash|inhaber|besitzer|owner|label|bezeichnung|beschreibung|description|kommentar|comment|notiz|note|assertion|saml/i;
  // Teile einer Adresse oder eines Formulars, die nur für eine Sitzung gelten: nie mitschreiben
  var SECRET = /^(code|state|nonce|session_state|session_code|code_challenge|code_verifier|execution|tab_id|client_data|iss|sid|id_token|access_token|refresh_token|RelayState|SAMLResponse|SAMLRequest|username|password|otp|totp)$/i;
  var OPEN = /^(client_id|response_type|response_mode|scope|redirect_uri|code_challenge_method|grant_type|ui_locales|prompt|kc_locale)$/i;
  var OBIS = /^\d-\d{1,2}:\d{1,2}\.\d{1,2}\.\d{1,3}(\*\w{1,4})?$/;
  var DATE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{2,4}|\d{1,2}\/\d{1,2}\/\d{2,4})/;
  var MAX = 400;

  var ENUM_KEY = /type|kind|mode|group|scale|direction|status|state|sector|interval|granular|resolution|unit|period|format|category|role|aggregat/i;
  function maskText(s) {
    return String(s).replace(/[a-zäöüß]/g, 'a').replace(/[A-ZÄÖÜ]/g, 'A').replace(/\d/g, '9');
  }
  // Text → Beschreibung ohne Inhalt. repeated: derselbe Wert kam im selben Abruf mehrfach vor (Aufzählung, kein Name)
  // pub: Antwort einer öffentlichen Datei (gleich für alle, ohne Anmeldung abgerufen, z. B. assets/config.json)
  function maskString(key, v, repeated, pub) {
    if (PERSONAL.test(key || '')) return 'text';
    if (v === '') return '""';
    if (pub && /^https?:\/\//i.test(v) && v.indexOf('@') < 0) return maskUrl(v).slice(0, 160);
    if (pub && v.length <= 60 && /^[\w.\-:/ ]+$/.test(v)) return v;
    if (OBIS.test(v)) return v;
    if (/^[A-Z][A-Z0-9_]{1,30}$/.test(v) && (v.length <= 5 || v.indexOf('_') > 0)) return v;
    if (repeated && /^[A-Za-z_]{2,24}$/.test(v)) return v;
    // Felder, die eine Auswahl aus festen Werten tragen (groupBy: day, energyDirection: consumption, status: active …)
    if (ENUM_KEY.test(key || '') && /^[A-Za-z_]{1,24}$/.test(v)) return v;
    if (DATE.test(v) && v.length <= 40 && /^[\dTZ:.\-+/ ]+$/.test(v)) return v.replace(/\d/g, '9');
    var m = maskText(v);
    return m.length > 40 ? m.slice(0, 40) + '…(' + v.length + ')' : m;
  }
  function maskKey(k) {
    k = String(k);
    return (k.replace(/\D/g, '').length >= 4 || k.length > 40) ? maskText(k).slice(0, 40) : k;
  }
  function count(v, key, counts, depth) {
    if (depth > 8 || v == null) return;
    if (typeof v === 'string') { var c = key + '\u0000' + v; counts[c] = (counts[c] || 0) + 1; return; }
    if (typeof v !== 'object') return;
    if (Array.isArray(v)) { for (var i = 0; i < v.length && i < 500; i++) count(v[i], key, counts, depth + 1); return; }
    for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) count(v[k], k, counts, depth + 1);
  }
  function shapeOf(v, key, counts, depth, pub) {
    if (v === null) return 'null';
    var t = typeof v;
    if (t === 'boolean') return 'boolean';
    if (t === 'number') return PERSONAL.test(key || '') ? 'number' : (Math.floor(v) === v ? 'int' : 'float');
    if (t === 'string') return maskString(key, v, counts && counts[key + '\u0000' + v] >= 3, pub);
    if (t !== 'object') return t;
    if (depth > 7) return '…';
    if (Array.isArray(v)) {
      // kurze Zeile aus einfachen Werten verschiedener Art (z. B. [Zeitpunkt, Wert, Status]): jede Stelle einzeln zeigen
      if (v.length >= 2 && v.length <= 8 && v.every(function (x) { return x === null || typeof x !== 'object'; })) {
        var parts = v.map(function (x) { return shapeOf(x, key, null, depth + 1, pub); });
        if (parts.some(function (x) { return x !== parts[0]; })) return { '[]': v.length, stellen: parts };
      }
      var merged = null;
      for (var i = 0; i < v.length && i < 3; i++) {
        var s = shapeOf(v[i], key, counts, depth + 1, pub);
        if (merged && typeof merged === 'object' && s && typeof s === 'object' && !Array.isArray(s)) { for (var mk in s) if (!(mk in merged)) merged[mk] = s[mk]; }
        else if (merged == null) merged = s;
      }
      return { '[]': v.length, of: merged };
    }
    var out = {}, n = 0;
    for (var k in v) {
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      if (++n > 80) { out['…'] = 'weitere Felder'; break; }
      out[maskKey(k)] = shapeOf(v[k], k, counts, depth + 1, pub);
    }
    return out;
  }
  /** Aufbau einer Antwort oder Anfrage ohne Inhalte */
  function shape(value, pub) {
    var counts = {};
    count(value, '', counts, 0);
    return shapeOf(value, '', counts, 0, !!pub);
  }
  // Öffentliche Datei: ohne Anmelde-Kopfzeile geholte .json-Datei außerhalb einer Schnittstelle
  var LANG_FILE = /i18n|locali[sz]ation|\/locales?\/|\/lang\/|translations?/i;
  function isPublic(method, url, headers) {
    var path = String(url).split(/[?#]/)[0];
    return method === 'GET' && !(headers && headers.authorization) && /\.json$/i.test(path) && !/\/api\//i.test(path);
  }
  function maskParams(q) {
    return String(q).split('&').filter(Boolean).map(function (p) {
      var i = p.indexOf('=');
      var k = i < 0 ? p : p.slice(0, i), v = i < 0 ? '' : p.slice(i + 1);
      try { k = decodeURIComponent(k); v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { /* roh lassen */ }
      if (OPEN.test(k)) return k + '=' + v;
      if (SECRET.test(k) || PERSONAL.test(k)) return maskKey(k) + '=…';
      if (/^[A-Za-z_]{2,24}$/.test(v) || OBIS.test(v) || v === 'true' || v === 'false') return maskKey(k) + '=' + v;
      return maskKey(k) + '=' + maskString('', v, false);
    }).join('&');
  }
  /** Adresse ohne persönliche Teile: Rechner und Aufbau des Pfads bleiben, Nummern und Werte werden ersetzt */
  function maskUrl(u) {
    var s = String(u);
    if (/^(blob|data|about|javascript):/i.test(s)) return s.split(':')[0] + ':…';
    var m = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(s);
    if (!m) { m = /^()()([^?#]*)(\?[^#]*)?(#.*)?$/.exec(s) || ['', '', '', s, '', '']; }
    var host = m[2].replace(/^[^@]*@/, '');
    var path = (m[3] || '').split('/').map(function (seg) {
      var d;
      try { d = decodeURIComponent(seg); } catch (e) { d = seg; }
      if (d.indexOf('@') >= 0) return 'a@a';
      var digits = d.replace(/\D/g, '').length;
      if (digits >= 3 || (d.length >= 20 && digits > 0)) return d.length >= 20 ? maskText(d).slice(0, 40) : d.replace(/\d/g, '9');
      return d.length > 60 ? maskText(d).slice(0, 40) : seg;
    }).join('/');
    var query = m[4] ? '?' + maskParams(m[4].slice(1)) : '';
    var frag = '';
    if (m[5]) {
      var f = m[5].slice(1), q = f.indexOf('?');
      // „#/verbrauch/tag?datum=…“: Ansicht lesbar, Werte ersetzt. „#state=…&code=…“: nur Parameter
      if (q >= 0) frag = '#' + maskUrl(f.slice(0, q)) + '?' + maskParams(f.slice(q + 1));
      else frag = '#' + (f.indexOf('=') >= 0 ? maskParams(f) : maskUrl(f));
    }
    return m[1] + host + path + query + frag;
  }
  /** Kopf einer Textdatei (CSV-Export): Ziffern und Buchstaben ersetzt, nur die Zeile mit den Spaltentiteln bleibt lesbar */
  function maskFile(text) {
    var lines = String(text).split(/\r\n|\n|\r/).filter(function (l) { return l.trim() !== ''; }).slice(0, 12);
    var first = -1;
    for (var i = 0; i < lines.length; i++) if (/\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}/.test(lines[i])) { first = i; break; }
    return lines.map(function (l, i) {
      return (i === first - 1 && first > 0 ? l.replace(/\d/g, '9') : maskText(l)).slice(0, 200);
    });
  }
  function bodyShape(body, type) {
    if (body == null) return undefined;
    try {
      if (typeof body === 'string') {
        var t = body.trim();
        if (t[0] === '{' || t[0] === '[') return { json: shape(JSON.parse(t)) };
        if (/x-www-form-urlencoded/i.test(type || '') || /^[\w.%+-]+=[^&]*(&[\w.%+-]+=[^&]*)*$/.test(t)) return { form: maskParams(t) };
        return { text: t.length };
      }
      if (global.URLSearchParams && body instanceof global.URLSearchParams) return { form: maskParams(body.toString()) };
      if (global.FormData && body instanceof global.FormData) { var keys = []; body.forEach(function (v, k) { keys.push(maskKey(k)); }); return { formData: keys }; }
      if (global.Blob && body instanceof global.Blob) return { blob: body.type || 'unbekannt', size: body.size };
    } catch (e) { /* unten */ }
    return { other: Object.prototype.toString.call(body) };
  }
  function headerNames(h) {
    var out = {};
    var put = function (k, v) {
      k = String(k).toLowerCase();
      if (k === 'content-type' || k === 'accept') out[k] = String(v).slice(0, 80);
      else if (k === 'authorization') out[k] = String(v).split(' ')[0].replace(/[^A-Za-z]/g, '').slice(0, 12) + ' …';
      else out[k] = '…';
    };
    try {
      if (!h) return out;
      if (typeof h.forEach === 'function' && !Array.isArray(h)) h.forEach(function (v, k) { put(k, v); });
      else if (Array.isArray(h)) h.forEach(function (p) { put(p[0], p[1]); });
      else for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k)) put(k, h[k]);
    } catch (e) { /* leer */ }
    return out;
  }
  function responseShape(type, text, pub, url) {
    type = String(type || '');
    if (text == null) return { type: type };
    var t = String(text);
    // Sprachdateien sind lang und sagen nichts über die Daten
    if (pub && LANG_FILE.test(String(url || ''))) return { type: type, size: t.length, sprachdatei: true };
    if (/json/i.test(type) || /^\s*[{[]/.test(t)) {
      try { return pub ? { type: type, oeffentlich: true, json: shape(JSON.parse(t), true) } : { type: type, json: shape(JSON.parse(t)) }; } catch (e) { /* kein JSON */ }
    }
    if (/csv|excel|spreadsheet|text\/plain|octet-stream/i.test(type) && !/^\s*</.test(t)) return { type: type, size: t.length, file: maskFile(t) };
    return { type: type, size: t.length };
  }

  // Zählung und Werbung fremder Dienste: nur der Name des Dienstes, nichts aus der Anfrage
  var TRACKER = /(^|\.)(google-analytics\.com|googletagmanager\.com|doubleclick\.net|googleadservices\.com|facebook\.(com|net)|hotjar\.(com|io)|clarity\.ms|matomo\.cloud|etracker\.(com|de)|mouseflow\.com|newrelic\.com|nr-data\.net|sentry\.io|dynatrace\.com|bing\.com|linkedin\.com|cookiebot\.com|usercentrics\.eu|onetrust\.com)$/i;
  function trackerHost(url) {
    var m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(String(url));
    return m && TRACKER.test(m[1]) ? m[1].toLowerCase() : null;
  }
  var api = { maskUrl: maskUrl, maskText: maskText, shape: shape, maskParams: maskParams, maskFile: maskFile, bodyShape: bodyShape, headerNames: headerNames, responseShape: responseShape, isPublic: isPublic, trackerHost: trackerHost };
  if (!install || !global || global.__nbScout) return api;
  global.__nbScout = true;

  /* ---------------- ab hier nur im Fenster des Portals ---------------- */
  var bridge = global.NetzblickScout;
  var log = [], seen = {};
  try { log = JSON.parse(global.sessionStorage.getItem('__nbScout') || '[]'); } catch (e) { log = []; }
  function emit(rec) {
    try {
      if (rec.kind === 'request' && rec.tracker) {
        var tk = 'tracker ' + rec.tracker;
        seen[tk] = (seen[tk] || 0) + 1;
        if (seen[tk] > 1) return;
        rec = { kind: 'tracker', host: rec.tracker };
      }
      // derselbe Abruf zum dritten Mal: bringt nichts Neues. Gleich heißt: gleiche Adresse samt Parametern nach dem
      // Ersetzen (andere Tage zählen als gleich, ein anderes Register oder ein anderer Zeitraster nicht)
      if (rec.kind === 'request') {
        var k = rec.method + ' ' + String(rec.url) + ' ' + rec.status;
        seen[k] = (seen[k] || 0) + 1;
        if (seen[k] > 2) return;
      }
      rec.page = maskUrl(global.location.href);
      if (bridge && bridge.record) { bridge.record(JSON.stringify(rec)); return; }
      if (log.length < MAX) log.push(rec);
      try { global.sessionStorage.setItem('__nbScout', JSON.stringify(log).slice(0, 1500000)); } catch (e) { /* voll */ }
    } catch (e) { /* nie das Portal stören */ }
  }
  function abs(u) { try { return new global.URL(String(u), global.location.href).href; } catch (e) { return String(u); } }

  // fetch
  var realFetch = global.fetch;
  if (typeof realFetch === 'function') {
    global.fetch = function (input, init) {
      var rec = { kind: 'request', via: 'fetch' };
      try {
        var isReq = input && typeof input === 'object' && 'url' in input;
        rec.method = String((init && init.method) || (isReq && input.method) || 'GET').toUpperCase();
        var rawUrl = abs(isReq ? input.url : input);
        rec.tracker = trackerHost(rawUrl);
        rec.url = rec.tracker ? '' : maskUrl(rawUrl);
        rec.headers = headerNames((init && init.headers) || (isReq && input.headers));
        rec.body = rec.tracker ? undefined : bodyShape(init && init.body, rec.headers['content-type']);
        rec.pub = isPublic(rec.method, rec.url, rec.headers);
      } catch (e) { /* weiter */ }
      var p = realFetch.apply(this, arguments);
      p.then(function (res) {
        try {
          rec.status = res.status;
          var type = res.headers.get('content-type') || '';
          var len = Number(res.headers.get('content-length') || 0);
          if (rec.tracker || len > 4000000 || /image|font|video|audio|javascript|css|html/i.test(type)) { rec.response = { type: type }; emit(rec); return; }
          res.clone().text().then(function (t) { rec.response = responseShape(type, t, rec.pub, rec.url); emit(rec); }, function () { rec.response = { type: type }; emit(rec); });
        } catch (e) { emit(rec); }
      }, function () { rec.error = true; emit(rec); });
      return p;
    };
  }

  // XMLHttpRequest
  var X = global.XMLHttpRequest;
  if (X && X.prototype) {
    var open = X.prototype.open, send = X.prototype.send, setH = X.prototype.setRequestHeader;
    X.prototype.open = function (method, url) {
      try {
        var raw = abs(url), tr = trackerHost(raw);
        this.__nb = { kind: 'request', via: 'xhr', method: String(method || 'GET').toUpperCase(), url: tr ? '' : maskUrl(raw), tracker: tr, headers: {} };
      } catch (e) { /* weiter */ }
      return open.apply(this, arguments);
    };
    X.prototype.setRequestHeader = function (k, v) {
      try { if (this.__nb) { var h = {}; h[k] = v; var n = headerNames(h); for (var x in n) this.__nb.headers[x] = n[x]; } } catch (e) { /* weiter */ }
      return setH.apply(this, arguments);
    };
    X.prototype.send = function (body) {
      var xhr = this, rec = this.__nb;
      if (rec) {
        try { rec.body = rec.tracker ? undefined : bodyShape(body, rec.headers['content-type']); rec.pub = isPublic(rec.method, rec.url, rec.headers); } catch (e) { /* weiter */ }
        xhr.addEventListener('loadend', function () {
          try {
            rec.status = xhr.status;
            var type = xhr.getResponseHeader('content-type') || '';
            var rt = xhr.responseType;
            if (rec.tracker || /image|font|javascript|css|html/i.test(type)) rec.response = { type: type };
            else if (rt === '' || rt === 'text') rec.response = responseShape(type, xhr.responseText, rec.pub, rec.url);
            else if (rt === 'json') rec.response = rec.pub && LANG_FILE.test(rec.url) ? { type: type, sprachdatei: true } : { type: type, json: shape(xhr.response, rec.pub) };
            else rec.response = { type: type, as: rt };
          } catch (e) { /* weiter */ }
          emit(rec);
        });
      }
      return send.apply(this, arguments);
    };
  }

  // Dateien, die das Portal zum Herunterladen erzeugt (CSV-Export)
  try {
    var U = global.URL, realCreate = U && U.createObjectURL;
    if (realCreate) {
      U.createObjectURL = function (obj) {
        try {
          if (global.Blob && obj instanceof global.Blob && obj.size < 6000000 && !/image|video|audio|pdf|zip|openxml|ms-excel/i.test(obj.type)) {
            var type = obj.type, size = obj.size;
            obj.slice(0, 20000).text().then(function (t) { emit({ kind: 'file', type: type, size: size, file: maskFile(t) }); });
          } else if (global.Blob && obj instanceof global.Blob) emit({ kind: 'file', type: obj.type, size: obj.size });
        } catch (e) { /* weiter */ }
        return realCreate.apply(this, arguments);
      };
    }
  } catch (e) { /* weiter */ }

  function keysOf(store) {
    var out = [];
    try { for (var i = 0; i < store.length && i < 60; i++) { var k = store.key(i); if (k !== '__nbScout') out.push(maskUrl(k).slice(0, 80)); } } catch (e) { /* gesperrt */ }
    return out;
  }
  function pageInfo() {
    var d = global.document, captcha = [];
    try {
      var marks = { friendlycaptcha: 'script[src*="friendlycaptcha"],.frc-captcha', recaptcha: 'script[src*="recaptcha"],.g-recaptcha', hcaptcha: 'script[src*="hcaptcha"],.h-captcha', turnstile: 'script[src*="turnstile"],.cf-turnstile' };
      for (var name in marks) if (d.querySelector(marks[name])) captcha.push(name);
    } catch (e) { /* weiter */ }
    var cookies = [];
    try { cookies = d.cookie.split(';').map(function (c) { return maskKey(c.split('=')[0].trim()); }).filter(Boolean).slice(0, 40); } catch (e) { /* weiter */ }
    var forms = [];
    try {
      d.querySelectorAll('form').forEach(function (f) {
        var fields = [];
        f.querySelectorAll('input,select,textarea').forEach(function (i) { fields.push((i.getAttribute('type') || i.tagName.toLowerCase()) + ':' + maskKey(i.getAttribute('name') || i.id || '')); });
        forms.push({ method: (f.getAttribute('method') || 'get').toLowerCase(), action: maskUrl(abs(f.getAttribute('action') || '')), fields: fields.slice(0, 30) });
      });
      // Seiten aus Angular, React und Co. haben oft gar kein <form>: Eingabefelder trotzdem festhalten (nur Art und Name)
      var loose = [];
      d.querySelectorAll('input,select,textarea').forEach(function (i) {
        if (i.closest && i.closest('form')) return;
        var type = (i.getAttribute('type') || i.tagName.toLowerCase()).toLowerCase();
        if (type === 'hidden') return;
        loose.push(type + ':' + maskKey(i.getAttribute('name') || i.getAttribute('formcontrolname') || i.id || ''));
      });
      if (loose.length) forms.push({ method: '-', action: '(ohne Formular)', fields: loose.slice(0, 30) });
    } catch (e) { /* weiter */ }
    return { kind: 'page', url: maskUrl(global.location.href), captcha: captcha, cookies: cookies, localStorage: keysOf(global.localStorage), sessionStorage: keysOf(global.sessionStorage), forms: forms.slice(0, 6) };
  }
  // Seiten mit Formular (Anmeldung) gleich festhalten: nur Feldnamen und Feldarten, nie Eingaben
  function notePage() { try { var p = pageInfo(); if (p.forms.length || p.captcha.length) emit(p); } catch (e) { /* weiter */ } }
  try { global.addEventListener('load', function () { global.setTimeout(notePage, 800); }); } catch (e) { /* weiter */ }

  // Wechsel der Ansicht innerhalb der Seite (Angular, React …): laden keine neue Seite, ändern nur die Adresse
  var lastNav = '';
  function noteNav() {
    try {
      var u = maskUrl(global.location.href);
      if (u === lastNav) return;
      lastNav = u;
      emit({ kind: 'nav', url: u });
      global.setTimeout(notePage, 1200);
    } catch (e) { /* weiter */ }
  }
  try {
    var H = global.history;
    ['pushState', 'replaceState'].forEach(function (fn) {
      var real = H && H[fn];
      if (typeof real !== 'function') return;
      H[fn] = function () { var r = real.apply(this, arguments); noteNav(); return r; };
    });
    global.addEventListener('hashchange', noteNav);
    global.addEventListener('popstate', noteNav);
  } catch (e) { /* weiter */ }

  /** Am Ende: Stand der Seite festhalten und (am Desktop) alles an Netzblick übergeben */
  global.__nbScoutFlush = function () {
    try { emit(pageInfo()); } catch (e) { /* weiter */ }
    if (bridge && bridge.record) return 'ok';
    try {
      var json = JSON.stringify(log);
      var b64 = global.btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      try { global.sessionStorage.removeItem('__nbScout'); } catch (e) { /* weiter */ }
      global.location.href = 'netzblick-scout://done/' + b64;
    } catch (e) { /* weiter */ }
    return 'ok';
  };

  // Desktop: Knopf im Fenster des Portals, damit man dort fertig machen kann
  if (!bridge) {
    var addButton = function () {
      try {
        var d = global.document;
        if (!d.body || d.getElementById('__nbScoutDone')) return;
        var b = d.createElement('button');
        b.id = '__nbScoutDone';
        b.type = 'button';
        b.textContent = 'Netzblick: Fertig, Bericht erstellen';
        b.setAttribute('style', 'position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:12px 18px;border:0;border-radius:999px;background:#14202e;color:#fff;font:600 15px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35);cursor:pointer');
        b.addEventListener('click', function () { global.__nbScoutFlush(); });
        d.body.appendChild(b);
      } catch (e) { /* weiter */ }
    };
    try { global.addEventListener('DOMContentLoaded', addButton); global.setInterval(addButton, 2000); } catch (e) { /* weiter */ }
  }
  return api;
}

/** Text, der in das Fenster des Portals eingeschleust wird */
export const SCOUT_SCRIPT = `(${scoutRecorder.toString()})(window, true);`;

const tools = scoutRecorder(null, false);
export const { maskUrl, shape, maskFile } = tools;

/**
 * Bericht aus dem, was das Fenster geliefert hat.
 * records: Einträge des Mitschreibers (Objekte oder JSON-Texte, schon ohne Inhalte)
 * nav: Adressen, die das Fenster nacheinander geöffnet hat (roh, werden hier ersetzt)
 * → {text, counts: {requests, pages, files}}
 */
export function buildScoutReport({ records = [], nav = [], operator = '', portal = '', version = '', device = '' }) {
  // portal: eine Adresse oder mehrere (Netzbetreiber mit zwei Portalen, etwa Messwerte und Verträge)
  const portals = (Array.isArray(portal) ? portal : [portal]).filter(Boolean).map((p) => maskUrl(p));
  const recs = [];
  for (const r of records) {
    try { const o = typeof r === 'string' ? JSON.parse(r) : r; if (o && typeof o === 'object') recs.push(o); } catch { /* kaputter Eintrag */ }
  }
  // gleiche Abrufe zusammenfassen: der erste zählt, die Anzahl steht dabei
  const requests = new Map();
  const pages = new Map();
  const files = [];
  const views = [];
  const trackers = new Set();
  for (const r of recs) {
    if (r.kind === 'nav') { if (views[views.length - 1] !== r.url) views.push(r.url); continue; }
    if (r.kind === 'tracker') { trackers.add(r.host); continue; }
    if (r.kind === 'request') {
      const k = `${r.method} ${r.url} ${r.status}`;
      const have = requests.get(k);
      if (have) {
        have.times++;
        // die ergiebigere Antwort behalten (eine leere Liste sagt nichts über den Aufbau)
        if (richness(r.response) > richness(have.response)) have.response = r.response;
        continue;
      }
      requests.set(k, { method: r.method, url: r.url, via: r.via, status: r.status, error: r.error || undefined, headers: r.headers, body: r.body, response: r.response, times: 1, pub: !!r.pub });
    } else if (r.kind === 'page') {
      pages.set(r.url.split('?')[0].split('#')[0], { url: r.url, captcha: r.captcha, cookies: r.cookies, localStorage: r.localStorage, sessionStorage: r.sessionStorage, forms: r.forms });
    } else if (r.kind === 'file') files.push({ type: r.type, size: r.size, file: r.file });
    // Downloads aus dem Speicher der Seite (blob:) stehen schon als Datei mit ihrem Kopf da
    else if (r.kind === 'download' && !/^blob:/i.test(String(r.url || ''))) files.push({ download: maskUrl(r.url || ''), type: r.type, size: r.size, disposition: String(r.disposition || '').replace(/\d/g, '9').slice(0, 120) });
  }
  const steps = [];
  for (const u of nav) { const m = maskUrl(u); if (steps[steps.length - 1] !== m) steps.push(m); }
  // Schnittstellen zuerst (mit Anmeldung oder unter /api/), öffentliche Dateien und Sonstiges danach
  const isApi = (q) => !q.pub && (!!(q.headers && q.headers.authorization) || /\/api\//i.test(q.url) || !!(q.response && q.response.json));
  const all = [...requests.values()];
  const ordered = [...all.filter(isApi), ...all.filter((q) => !isApi(q))].slice(0, 150).map(({ pub, ...q }) => q);
  const report = {
    was: 'Netzblick: Aufbau eines Portals (ohne Inhalte)',
    netzbetreiber_des_nutzers: operator,
    portale: portals,
    netzblick: version,
    geraet: device,
    seitenfolge: steps.slice(0, 120),
    ansichten: views.slice(0, 80),
    seiten: [...pages.values()].slice(0, 30),
    abrufe: ordered,
    dateien: files.slice(0, 10),
    fremde_dienste: [...trackers].slice(0, 30),
  };
  // Zu lang für einen Chat oder eine Nachricht: zuerst den Inhalt öffentlicher Dateien kürzen (nur die obersten Felder)
  let text = JSON.stringify(report, null, 1);
  if (text.length > REPORT_SOFT_LIMIT) {
    for (const q of report.abrufe) {
      if (isApi({ ...q, pub: q.response && q.response.oeffentlich }) || !q.response || !q.response.json) continue;
      const j = q.response.json;
      q.response = { ...q.response, json: j && typeof j === 'object' && !Array.isArray(j) ? { felder: Object.keys(j).slice(0, 60) } : j };
    }
    text = JSON.stringify(report, null, 1);
  }
  if (text.length > REPORT_SOFT_LIMIT) text = JSON.stringify(report);
  return { text, long: text.length > REPORT_SOFT_LIMIT, counts: { requests: requests.size, pages: steps.length + views.length, files: files.length } };
}

/** Wie viel eine Antwort über ihren Aufbau verrät: keine < leere Liste < alles andere */
function richness(res) {
  if (!res || res.json === undefined) return 0;
  const j = res.json;
  if (j && typeof j === 'object' && j['[]'] === 0) return 1;
  return 2;
}

/** Ab dieser Länge kürzt der Bericht öffentliche Dateien; manche Chats schneiden eingefügte Texte bei 20 000 Zeichen ab */
export const REPORT_SOFT_LIMIT = 18000;

/** Kurzname eines Portals für Dateinamen und Betreff: „prod.eda-portal.at“ */
export function portalName(url) {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:@]+)/i.exec(String(url || ''));
  return m ? m[1].toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '') : 'portal';
}
