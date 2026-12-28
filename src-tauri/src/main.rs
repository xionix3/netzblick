// Netzblick für Windows, macOS und Linux.
// Die Oberfläche ist dieselbe wie in der Android-App (www/). Dieses Programm stellt ihr bereit:
//   - Anfragen an die Portale direkt vom Programm aus (kein Umweg über einen Server, keine Browser-Sperre)
//   - Ablage der Zugangsdaten im Schlüsselbund des Systems
//   - Speichern von Dateien und Öffnen von Links im Standardprogramm
//   - Updates im Programm (signiert mit eigenem Schlüssel, siehe build.rs)
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, PermissionKind, PermissionResponse};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
#[cfg(feature = "selbstupdate")]
use tauri_plugin_updater::UpdaterExt;

mod ki;

/// Nur diese Server darf die Oberfläche ansprechen.
const ALLOWED_HOSTS: &[&str] = &[
    "smartmeter.netzburgenland.at", // Smart-Meter-Portal
    "api.portal.netzburgenland.at", // Kundenportal
    "api.salzburgnetz.at",          // Salzburg Netz (offizielle Schnittstelle)
    "api.energy-charts.info",       // Börsenpreise
    "www.smard.de",                 // Börsenpreise, wenn Energy-Charts ausfällt
    "re.jrc.ec.europa.eu",          // PVGIS (Sonnendaten für den PV-Rechner)
    "raw.githubusercontent.com",    // Tarifliste (Netzblick-Tarifcrawler)
    "api.github.com",               // Prüfung auf neue Versionen
];

/// Name im Schlüsselbund
const KEYRING_SERVICE: &str = "at.xionix.netzblick";

fn host_allowed(url: &reqwest::Url) -> bool {
    url.scheme() == "https" && url.host_str().is_some_and(|h| ALLOWED_HOSTS.contains(&h))
}

/* ------------------------------------------------------------------ HTTP */

struct Http(reqwest::Client);

#[derive(Deserialize)]
struct HttpRequest {
    method: String,
    url: String,
    #[serde(default)]
    headers: HashMap<String, String>,
    body: Option<String>,
}

#[derive(Serialize)]
struct HttpResponse {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

#[tauri::command]
async fn http_request(http: tauri::State<'_, Http>, req: HttpRequest) -> Result<HttpResponse, String> {
    let url = reqwest::Url::parse(&req.url).map_err(|e| e.to_string())?;
    if !host_allowed(&url) {
        return Err(format!("Adresse nicht erlaubt: {}", url.host_str().unwrap_or("?")));
    }
    let method = reqwest::Method::from_bytes(req.method.to_uppercase().as_bytes()).map_err(|e| e.to_string())?;
    let mut rb = http.0.request(method, url);
    for (k, v) in &req.headers {
        rb = rb.header(k.as_str(), v.as_str());
    }
    if let Some(body) = req.body {
        rb = rb.body(body);
    }
    let res = rb.send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    let mut headers = HashMap::new();
    for (k, v) in res.headers() {
        if let Ok(s) = v.to_str() {
            headers.insert(k.as_str().to_ascii_lowercase(), s.to_string());
        }
    }
    let body = res.text().await.map_err(|e| e.to_string())?;
    Ok(HttpResponse { status, headers, body })
}

/* ------------------------------------------------------------------ Schlüsselbund */

fn entry(key: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, key).map_err(|e| e.to_string())
}

#[tauri::command]
fn secret_get(key: String) -> Result<Option<String>, String> {
    match entry(&key)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn secret_set(key: String, value: String) -> Result<(), String> {
    entry(&key)?.set_password(&value).map_err(|e| e.to_string())
}

#[tauri::command]
fn secret_remove(key: String) -> Result<(), String> {
    match entry(&key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/* ------------------------------------------------------------------ Updates im Programm */

/// Öffentlicher Schlüssel, mit dem Updates signiert sein müssen (aus tauri.conf.json, siehe build.rs)
#[cfg(feature = "selbstupdate")]
const UPDATER_PUBKEY: Option<&str> = option_env!("NETZBLICK_UPDATER_PUBKEY");

/// Kommt das Programm aus einem Store, der es selbst aktualisiert?
/// Mac App Store: eigenes Paket, gebaut ohne „selbstupdate“ (der Code zum Suchen und Installieren ist dort gar nicht enthalten).
/// Windows: Pakete aus dem Microsoft Store liegen unter …\WindowsApps\.
#[cfg(feature = "selbstupdate")]
fn store_build() -> bool {
    cfg!(windows)
        && std::env::current_exe()
            .map(|p| p.to_string_lossy().to_ascii_lowercase().contains("\\windowsapps\\"))
            .unwrap_or(false)
}

/// Selbst aktualisieren geht mit Schlüssel und unter Linux nur als AppImage (ein .deb-Paket aktualisiert die Paketverwaltung)
#[cfg(feature = "selbstupdate")]
fn updater_supported() -> bool {
    if UPDATER_PUBKEY.map_or(true, |k| k.trim().is_empty()) {
        return false;
    }
    if cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_none() {
        return false;
    }
    true
}

#[cfg(feature = "selbstupdate")]
#[derive(Default)]
struct PendingUpdate(Mutex<Option<tauri_plugin_updater::Update>>);

#[derive(Serialize)]
struct UpdateInfo {
    version: String,
    notes: Option<String>,
}

/// Neue Version suchen. Fehler „unsupported“: dann zeigt die Oberfläche den Download-Link.
/// Fehler „store“: der Store (Microsoft Store, Mac App Store) aktualisiert das Programm, die Oberfläche sucht nicht selbst.
#[cfg(feature = "selbstupdate")]
#[tauri::command]
async fn update_check(app: tauri::AppHandle, pending: tauri::State<'_, PendingUpdate>) -> Result<Option<UpdateInfo>, String> {
    if store_build() {
        return Err("store".into());
    }
    if !updater_supported() {
        return Err("unsupported".into());
    }
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let info = update.as_ref().map(|u| UpdateInfo { version: u.version.clone(), notes: u.body.clone() });
    *pending.0.lock().map_err(|e| e.to_string())? = update;
    Ok(info)
}

/// Gefundene Version herunterladen (Signatur wird geprüft), installieren und neu starten
#[cfg(feature = "selbstupdate")]
#[tauri::command]
async fn update_install(app: tauri::AppHandle, pending: tauri::State<'_, PendingUpdate>) -> Result<(), String> {
    let update = pending.0.lock().map_err(|e| e.to_string())?.take().ok_or("Keine neue Version gefunden")?;
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart();
}

/// Paket für den Mac App Store: kein eigenes Update, der Store aktualisiert.
#[cfg(not(feature = "selbstupdate"))]
#[tauri::command]
async fn update_check() -> Result<Option<UpdateInfo>, String> {
    Err("store".into())
}

#[cfg(not(feature = "selbstupdate"))]
#[tauri::command]
async fn update_install() -> Result<(), String> {
    Err("store".into())
}

/* ------------------------------------------------------------------ Dateien und Links */

/// Fragt nach dem Speicherort und schreibt die Textdatei. Ergebnis: false, wenn abgebrochen.
#[tauri::command]
async fn save_text_file(app: tauri::AppHandle, name: String, text: String) -> Result<bool, String> {
    let mut dialog = app.dialog().file().set_file_name(&name);
    if let Some(ext) = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()) {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext.as_str()]);
    }
    match dialog.blocking_save_file() {
        Some(path) => {
            let path = path.into_path().map_err(|e| e.to_string())?;
            std::fs::write(path, text).map_err(|e| e.to_string())?;
            Ok(true)
        }
        None => Ok(false),
    }
}

fn external_allowed(url: &str) -> bool {
    ["https://", "http://", "mailto:", "tel:"].iter().any(|p| url.starts_with(p))
}

/// Webseiten, E-Mail und Telefon im Standardprogramm öffnen
#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !external_allowed(&url) {
        return Err("Adresse nicht erlaubt".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Gehört die Adresse zur Oberfläche selbst? (tauri://localhost bzw. http://tauri.localhost unter Windows)
fn is_internal(url: &tauri::Url) -> bool {
    matches!(url.scheme(), "tauri" | "about" | "data" | "blob")
        || matches!(url.host_str(), Some("tauri.localhost") | Some("ipc.localhost"))
}

/* ------------------------------------------------------------------ Portal erkunden */
// Eigenes Fenster mit der Seite eines Netzbetreibers. Die Testerin meldet sich dort selbst an. Ein eingeschleustes
// Skript (src/erkundung.js) notiert den Aufbau der Abrufe und ersetzt alle Inhalte schon in der Seite. Am Ende
// übergibt es seinen Stand über die Adresse netzblick-scout://done/<Daten>, die hier abgefangen wird.
// Das Fenster hat keine Rechte in Netzblick (für fremde Seiten gibt es kein IPC) und läuft privat:
// Cookies und Speicher sind nach dem Schließen weg.

#[derive(Default)]
struct Scout(Mutex<ScoutState>);

#[derive(Default)]
struct ScoutState {
    nav: Vec<String>,
    data: Option<String>,
}

#[derive(Serialize)]
struct ScoutResult {
    nav: Vec<String>,
    data: Option<String>,
}

fn scout_has_data(app: &tauri::AppHandle) -> bool {
    let state = app.state::<Scout>();
    let has = match state.0.lock() {
        Ok(s) => s.data.is_some(),
        Err(_) => true,
    };
    has
}

#[tauri::command]
async fn scout_open(app: tauri::AppHandle, url: String, script: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|e| e.to_string())?;
    if parsed.scheme() != "https" {
        return Err("Nur https-Adressen".into());
    }
    if let Some(old) = app.get_webview_window("scout") {
        let _ = old.destroy();
    }
    {
        let state = app.state::<Scout>();
        let mut s = state.0.lock().map_err(|e| e.to_string())?;
        s.nav.clear();
        s.data = None;
    }
    let handle = app.clone();
    WebviewWindowBuilder::new(&app, "scout", WebviewUrl::External(parsed))
        .title("Netzblick: Portal erkunden")
        .inner_size(1100.0, 820.0)
        .incognito(true)
        .initialization_script(script.as_str())
        .on_navigation(move |u| {
            let state = handle.state::<Scout>();
            let done = {
                let Ok(mut s) = state.0.lock() else {
                    return true;
                };
                if u.scheme() == "netzblick-scout" {
                    s.data = Some(u.path().trim_start_matches('/').to_string());
                    true
                } else {
                    if s.nav.len() < 200 {
                        s.nav.push(u.to_string());
                    }
                    false
                }
            };
            if done {
                let _ = handle.emit("scout-done", ());
            }
            !done
        })
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn scout_finish(app: tauri::AppHandle) -> Result<ScoutResult, String> {
    if let Some(w) = app.get_webview_window("scout") {
        if !scout_has_data(&app) {
            // die Seite bitten, ihren Stand zu übergeben, und kurz darauf warten
            let _ = w.eval("try{window.__nbScoutFlush&&window.__nbScoutFlush()}catch(e){}");
            for _ in 0..30 {
                if scout_has_data(&app) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        }
        let _ = w.destroy();
    }
    let state = app.state::<Scout>();
    let mut s = state.0.lock().map_err(|e| e.to_string())?;
    let result = ScoutResult { nav: std::mem::take(&mut s.nav), data: s.data.take() };
    Ok(result)
}

/* ------------------------------------------------------------------ Portal-Fenster: Datei im Portal holen */
// Eigenes Fenster mit dem Portal eines Netzbetreibers. Man meldet sich dort selbst an und lädt die Datei mit den
// Messwerten herunter. Sie landet nicht im Ordner für Downloads, sondern gleich in Netzblick (src/portalfenster.js).
// Wie beim Erkunden: keine Rechte für die fremde Seite, und nach dem Schließen sind Cookies und Speicher weg.

/// Größer ist kein Lastprofil
const PORTAL_MAX_FILE: u64 = 60 * 1024 * 1024;

#[derive(Default)]
struct Portal(Mutex<PortalState>);

#[derive(Default)]
struct PortalState {
    last: u32,
    /// Laufende Downloads: Nummer, Adresse, Ablage, Name im Portal
    running: Vec<(u32, String, PathBuf, String)>,
    /// Fertige Dateien, bis die Oberfläche sie abholt
    files: HashMap<u32, Vec<u8>>,
}

#[derive(Serialize, Clone)]
struct PortalFile {
    id: u32,
    name: String,
    ok: bool,
}

fn portal_download(app: &tauri::AppHandle, dir: &Path, event: DownloadEvent<'_>) -> bool {
    let state = app.state::<Portal>();
    #[cfg(debug_assertions)]
    match &event {
        DownloadEvent::Requested { url, .. } => println!("Download beginnt: {}", url.as_str().chars().take(80).collect::<String>()),
        DownloadEvent::Finished { url, success, .. } => println!("Download fertig ({success}): {}", url.as_str().chars().take(80).collect::<String>()),
        _ => {}
    }
    match event {
        DownloadEvent::Requested { url, destination } => {
            // eine Datei ohne Namen heißt sonst „ (1)“
            let name = destination.file_name().map(|n| n.to_string_lossy().trim().to_string());
            let name = name.filter(|n| !n.is_empty() && !n.starts_with('(')).unwrap_or_else(|| "Datei".into());
            let Ok(mut s) = state.0.lock() else {
                return false;
            };
            s.last += 1;
            let id = s.last;
            // eigener Name in der Ablage: was das Portal vorschlägt, wird nie zu einem Pfad
            let file = dir.join(format!("{id}.tmp"));
            destination.clone_from(&file);
            s.running.push((id, url.to_string(), file, name));
            true
        }
        DownloadEvent::Finished { url, path, success } => {
            // macOS nennt hier keinen Pfad, dann entscheidet die Adresse
            let found = state.0.lock().ok().and_then(|mut s| {
                let at = s
                    .running
                    .iter()
                    .position(|r| path.as_ref() == Some(&r.2))
                    .or_else(|| s.running.iter().position(|r| r.1 == url.as_str()))?;
                Some(s.running.remove(at))
            });
            let Some((id, _, file, name)) = found else {
                // gescheitert, bevor überhaupt eine Datei begonnen hat: sonst erführe man es nicht
                if !success {
                    let last = url.path_segments().and_then(|mut p| p.next_back()).unwrap_or_default();
                    let name = if last.is_empty() { "Datei".to_string() } else { last.to_string() };
                    let _ = app.emit("portal-file", PortalFile { id: 0, name, ok: false });
                }
                return true;
            };
            let small = std::fs::metadata(&file).is_ok_and(|m| m.len() <= PORTAL_MAX_FILE);
            let data = if success && small { std::fs::read(&file).ok() } else { None };
            let _ = std::fs::remove_file(&file);
            let ok = data.is_some();
            if let (Some(d), Ok(mut s)) = (data, state.0.lock()) {
                s.files.insert(id, d);
            }
            let _ = app.emit("portal-file", PortalFile { id, name, ok });
            true
        }
        _ => true,
    }
}

#[tauri::command]
async fn portal_open(app: tauri::AppHandle, url: String, title: String, script: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|e| e.to_string())?;
    // zum Testen im Entwicklungsstand auch eine Seite auf dem eigenen Rechner
    let local = cfg!(debug_assertions) && parsed.host_str() == Some("127.0.0.1");
    if parsed.scheme() != "https" && !local {
        return Err("Nur https-Adressen".into());
    }
    if let Some(old) = app.get_webview_window("portal") {
        let _ = old.destroy();
    }
    let dir = std::env::temp_dir().join(format!("netzblick-portal-{}", std::process::id()));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    {
        let state = app.state::<Portal>();
        let mut s = state.0.lock().map_err(|e| e.to_string())?;
        s.running.clear();
        s.files.clear();
    }
    let (downloads, folder, links, closed) = (app.clone(), dir.clone(), app.clone(), app.clone());
    let window = WebviewWindowBuilder::new(&app, "portal", WebviewUrl::External(parsed))
        .title(title.as_str())
        .inner_size(1100.0, 820.0)
        .center()
        .incognito(true)
        .initialization_script_for_all_frames(script)
        .on_download(move |_, event| portal_download(&downloads, &folder, event))
        // Verweise, die ein neues Fenster wollen, bleiben in diesem: Hier ist man angemeldet, und nur hier kommen Dateien an.
        // Meist biegt sie schon das Skript um (sameWindow in src/portalfenster.js).
        .on_new_window(move |to, _| {
            if let Some(w) = links.get_webview_window("portal") {
                tauri::async_runtime::spawn(async move {
                    let _ = w.navigate(to);
                });
            }
            NewWindowResponse::Deny
        })
        // mehrere Dateien auf einmal (eine je Zähler): Windows würde bei der zweiten nachfragen
        .on_permission_request(|_, kind| match kind {
            PermissionKind::AutomaticDownloads => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        // auf welcher Seite man gerade ist: wer sein Passwort eingibt, soll das sehen
        .on_page_load(move |w, page| {
            if let (PageLoadEvent::Started, Some(host)) = (page.event(), page.url().host_str()) {
                let _ = w.set_title(&format!("{title} ({host})"));
            }
        })
        .build()
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    download_unknown(&window);
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            let _ = std::fs::remove_dir_all(&dir);
            let _ = closed.emit("portal-closed", ());
        }
    });
    Ok(())
}

/// Linux: Was das Fenster nicht anzeigen kann (Excel ohne Hinweis auf einen Download), würde sonst einfach verworfen
#[cfg(target_os = "linux")]
fn download_unknown(window: &tauri::WebviewWindow) {
    use webkit2gtk::glib::Cast;
    use webkit2gtk::{PolicyDecisionExt, PolicyDecisionType, ResponsePolicyDecision, ResponsePolicyDecisionExt, URIResponseExt, WebViewExt};
    let _ = window.with_webview(|view| {
        view.inner().connect_decide_policy(|_, decision, kind| {
            // eine Fehlermeldung ist keine Datei
            let good = |d: &ResponsePolicyDecision| d.response().is_some_and(|r| r.status_code() == 200);
            let unknown = kind == PolicyDecisionType::Response
                && decision.downcast_ref::<ResponsePolicyDecision>().is_some_and(|d| !d.is_mime_type_supported() && good(d));
            if unknown {
                decision.download();
            }
            unknown
        });
    });
}

/// Fertige Datei abholen, danach ist sie hier weg
#[tauri::command]
fn portal_file(state: tauri::State<'_, Portal>, id: u32) -> Result<tauri::ipc::Response, String> {
    let mut s = state.0.lock().map_err(|e| e.to_string())?;
    s.files.remove(&id).map(tauri::ipc::Response::new).ok_or_else(|| "Diese Datei gibt es nicht mehr".into())
}

#[tauri::command]
async fn portal_close(app: tauri::AppHandle) {
    // eine Datei, die gerade noch lädt, abwarten
    for _ in 0..100 {
        if app.state::<Portal>().0.lock().map_or(true, |s| s.running.is_empty()) {
            break;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    if let Some(w) = app.get_webview_window("portal") {
        let _ = w.destroy();
    }
}

fn main() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Scout::default())
        .manage(Portal::default())
        .manage(ki::Ki::default());
    #[cfg(feature = "selbstupdate")]
    {
        builder = builder.manage(PendingUpdate::default());
        if let Some(key) = UPDATER_PUBKEY.filter(|k| !k.trim().is_empty()) {
            builder = builder.plugin(tauri_plugin_updater::Builder::new().pubkey(key).build());
        }
    }
    builder
        .setup(|app| {
            let version = app.package_info().version.to_string();
            let client = reqwest::Client::builder()
                .user_agent(format!("Netzblick/{version} ({})", std::env::consts::OS))
                .connect_timeout(Duration::from_secs(20))
                .timeout(Duration::from_secs(60))
                .cookie_store(true)
                // Weiterleitungen nur zu erlaubten Servern
                .redirect(reqwest::redirect::Policy::custom(|attempt| {
                    if attempt.previous().len() < 5 && host_allowed(attempt.url()) {
                        attempt.follow()
                    } else {
                        attempt.stop()
                    }
                }))
                .build()?;
            app.manage(Http(client));

            // Fenstergröße passend zum Bildschirm: auf kleinen Bildschirmen maximiert, sonst groß und mittig.
            // Eine gespeicherte Größe vom letzten Mal (window-state) hat Vorrang.
            // Arbeitsbereich ohne Taskleiste, damit unten nichts hinter der Taskleiste verschwindet
            let screen = app.handle().primary_monitor().ok().flatten().map(|m| {
                let s = m.scale_factor();
                let wa = m.work_area();
                (wa.size.width as f64 / s, wa.size.height as f64 / s)
            });
            let (w, h, maximized) = match screen {
                Some((sw, sh)) if sw < 1400.0 || sh < 860.0 => (sw.min(1280.0), (sh - 40.0).max(520.0), true),
                Some((sw, sh)) => ((sw * 0.85).min(1480.0), ((sh - 40.0) * 0.92).min(1000.0), false),
                None => (1180.0, 760.0, false),
            };

            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Netzblick")
                .inner_size(w, h)
                .min_inner_size(380.0, 520.0)
                .maximized(maximized)
                .center()
                .focused(true)
                // Dateien, die man ins Fenster zieht, nimmt die Oberfläche selbst entgegen (Datei-Import)
                .disable_drag_drop_handler()
                // Strg + Plus/Minus/0 und Strg + Mausrad vergrößern die ganze Oberfläche
                .zoom_hotkeys_enabled(true)
                // Fremde Adressen nicht im Programmfenster laden, sondern im Browser öffnen
                .on_navigation(move |url| {
                    if is_internal(url) {
                        return true;
                    }
                    if external_allowed(url.as_str()) {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .build()?;
            // Eine gespeicherte Größe (window-state) darf nicht größer sein als der sichtbare Bereich
            if let (Some(win), Ok(Some(mon))) = (app.get_webview_window("main"), app.handle().primary_monitor()) {
                let wa = *mon.work_area();
                if let (Ok(size), Ok(pos), Ok(false)) = (win.outer_size(), win.outer_position(), win.is_maximized()) {
                    let fw = size.width.min(wa.size.width);
                    let fh = size.height.min(wa.size.height);
                    if fw != size.width || fh != size.height {
                        let _ = win.set_size(tauri::PhysicalSize::new(fw, fh));
                    }
                    let max_x = wa.position.x + wa.size.width as i32 - fw as i32;
                    let max_y = wa.position.y + wa.size.height as i32 - fh as i32;
                    let x = pos.x.clamp(wa.position.x, max_x.max(wa.position.x));
                    let y = pos.y.clamp(wa.position.y, max_y.max(wa.position.y));
                    if x != pos.x || y != pos.y {
                        let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
                    }
                }
                // Fokus gleich ins Fenster, damit Mausrad und Tastatur sofort scrollen
                let _ = win.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            http_request,
            secret_get,
            secret_set,
            secret_remove,
            save_text_file,
            open_external,
            scout_open,
            scout_finish,
            portal_open,
            portal_file,
            portal_close,
            update_check,
            update_install,
            ki::ki_status,
            ki::ki_download,
            ki::ki_cancel_download,
            ki::ki_remove,
            ki::ki_unload,
            ki::ki_stop,
            ki::ki_chat
        ])
        .build(tauri::generate_context!())
        .expect("Netzblick konnte nicht gestartet werden")
        .run(|app, event| match event {
            // KI-Programm beim Beenden mitnehmen
            tauri::RunEvent::Exit => app.state::<ki::Ki>().shutdown(),
            // Fenster mit einem Portal gehören zum Hauptfenster und gehen mit ihm zu
            tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label == "main" => {
                for other in ["portal", "scout"] {
                    if let Some(w) = app.get_webview_window(other) {
                        let _ = w.destroy();
                    }
                }
            }
            _ => {}
        });
}
