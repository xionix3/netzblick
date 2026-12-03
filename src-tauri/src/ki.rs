// Lokale KI für „Frag den Geist“: Modell laden (einmalig, geprüft) und das Programm netzblick-ki
// (native/ki, llama.cpp) als Kindprozess betreiben. Anfragen und Antworten laufen über stdin/stdout,
// es gibt keinen Netzwerk-Port. Nichts verlässt den Rechner, außer dem Download des Modells.
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct Ki {
    proc: Mutex<Option<Runner>>,
    stdin: Mutex<Option<ChildStdin>>,
    downloading: AtomicBool,
    cancel: AtomicBool,
    dl_loaded: AtomicU64,
    dl_total: AtomicU64,
    dl_error: Mutex<Option<String>>,
}

struct Runner {
    child: Child,
    lines: Receiver<String>,
    model: PathBuf,
}

impl Ki {
    /// Programm beenden (beim Schließen von Netzblick oder beim Entfernen des Modells)
    pub fn shutdown(&self) {
        if let Ok(mut s) = self.stdin.lock() {
            *s = None;
        }
        if let Ok(mut p) = self.proc.lock() {
            if let Some(mut r) = p.take() {
                let _ = r.child.kill();
                let _ = r.child.wait();
            }
        }
    }
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?.join("ki");
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

/// Jede Modellversion hat ihre eigene Datei; nur Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich
fn model_file(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_')) {
        return Err("Ungültige Modellkennung".into());
    }
    Ok(dir(app)?.join(format!("{id}.gguf")))
}

fn part_file(model: &std::path::Path) -> PathBuf {
    model.with_extension("gguf.part")
}

/// neueste andere Modelldatei (bisheriges Modell, bis das neue geladen ist)
fn other_model(app: &AppHandle, id: &str) -> Option<PathBuf> {
    let keep = format!("{id}.gguf");
    std::fs::read_dir(dir(app).ok()?)
        .ok()?
        .filter_map(|e| e.ok())
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_string();
            n.ends_with(".gguf") && n != keep
        })
        .max_by_key(|e| e.metadata().and_then(|m| m.modified()).ok())
        .map(|e| e.path())
}

/// Modell für den Chat: das aktuelle, sonst das bisherige
fn usable_model(app: &AppHandle, id: &str, size: u64) -> Option<PathBuf> {
    let m = model_file(app, id).ok()?;
    if std::fs::metadata(&m).map(|x| size == 0 || x.len() == size).unwrap_or(false) {
        return Some(m);
    }
    other_model(app, id)
}

/// Pfad zu netzblick-ki neben dem Hauptprogramm; auf x86 ohne AVX2 die Variante „compat“
fn runner_path() -> Option<PathBuf> {
    let base = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let ext = if cfg!(windows) { ".exe" } else { "" };
    #[cfg(target_arch = "x86_64")]
    let fast = std::is_x86_feature_detected!("avx2") && std::is_x86_feature_detected!("fma") && std::is_x86_feature_detected!("f16c");
    #[cfg(not(target_arch = "x86_64"))]
    let fast = true;
    let main = base.join(format!("netzblick-ki{ext}"));
    let compat = base.join(format!("netzblick-ki-compat{ext}"));
    if fast && main.exists() {
        Some(main)
    } else if compat.exists() {
        Some(compat)
    } else if main.exists() && fast {
        Some(main)
    } else {
        None
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KiStatus {
    supported: bool,
    installed: bool,
    other_installed: bool,
    downloading: bool,
    loaded: bool,
    part_bytes: u64,
    dl_loaded: u64,
    dl_total: u64,
    error: Option<String>,
    reason: Option<String>,
}

#[tauri::command]
pub fn ki_status(app: AppHandle, ki: State<'_, Ki>, size: u64, id: String) -> Result<KiStatus, String> {
    let m = model_file(&app, &id)?;
    let installed = std::fs::metadata(&m).map(|x| size == 0 || x.len() == size).unwrap_or(false);
    let part_bytes = std::fs::metadata(part_file(&m)).map(|x| x.len()).unwrap_or(0);
    let runner = runner_path();
    let total = ki.dl_total.load(Ordering::SeqCst);
    Ok(KiStatus {
        supported: runner.is_some(),
        installed,
        other_installed: other_model(&app, &id).is_some(),
        downloading: ki.downloading.load(Ordering::SeqCst),
        loaded: ki.proc.lock().map(|p| p.is_some()).unwrap_or(false),
        part_bytes,
        dl_loaded: ki.dl_loaded.load(Ordering::SeqCst),
        dl_total: if total > 0 { total } else { size },
        error: ki.dl_error.lock().ok().and_then(|e| e.clone()),
        reason: if runner.is_none() { Some("Die KI ist in dieser Ausgabe nicht enthalten.".into()) } else { None },
    })
}

#[derive(Clone, Serialize)]
struct Progress {
    loaded: u64,
    total: u64,
}

fn download_allowed(url: &reqwest::Url) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some_and(|h| h == "huggingface.co" || h.ends_with(".huggingface.co") || h.ends_with(".hf.co"))
}

#[derive(Clone, Serialize)]
struct Done {
    error: Option<String>,
    paused: bool,
}

/// Download im Hintergrund starten oder fortsetzen; kehrt sofort zurück. Ende: Ereignis „ki-download-done“.
#[tauri::command]
pub fn ki_download(app: AppHandle, ki: State<'_, Ki>, url: String, sha256: String, size: u64, id: String) -> Result<bool, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|e| e.to_string())?;
    if parsed.host_str() != Some("huggingface.co") || !download_allowed(&parsed) {
        return Err("Download-Adresse nicht erlaubt".into());
    }
    let model = model_file(&app, &id)?;
    if ki.downloading.load(Ordering::SeqCst) {
        return Ok(false);
    }
    // zu wenig Platz für ein neues Modell: das bisherige zuerst entfernen, dann das neue laden
    let have = std::fs::metadata(part_file(&model)).map(|m| m.len()).unwrap_or(0);
    let need = size.saturating_sub(have) + 300_000_000;
    let folder = dir(&app)?;
    let mut removed_old = false;
    if size > 0 && fs2::available_space(&folder).map(|f| f < need).unwrap_or(false) {
        if other_model(&app, &id).is_some() {
            ki.shutdown();
            let keep = format!("{id}.gguf");
            if let Ok(entries) = std::fs::read_dir(&folder) {
                for e in entries.flatten() {
                    let n = e.file_name().to_string_lossy().to_string();
                    if n.ends_with(".gguf") && n != keep {
                        let _ = std::fs::remove_file(e.path());
                    }
                }
            }
            removed_old = true;
        }
        if fs2::available_space(&folder).map(|f| f < need).unwrap_or(false) {
            return Err(format!("Zu wenig freier Speicher: es braucht etwa {:.1} GB", need as f64 / 1e9));
        }
    }
    if ki.downloading.swap(true, Ordering::SeqCst) {
        return Ok(removed_old);
    }
    ki.cancel.store(false, Ordering::SeqCst);
    if let Ok(mut e) = ki.dl_error.lock() {
        *e = None;
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let ki = handle.state::<Ki>();
        let r = download(&handle, &ki, parsed, sha256.to_lowercase(), size, &id).await;
        let paused = ki.cancel.load(Ordering::SeqCst);
        ki.downloading.store(false, Ordering::SeqCst);
        let error = match r {
            Ok(()) => None,
            Err(_) if paused => None,
            Err(e) => Some(e),
        };
        if let Ok(mut e) = ki.dl_error.lock() {
            *e = error.clone();
        }
        let _ = handle.emit("ki-download-done", Done { error, paused });
    });
    Ok(removed_old)
}

async fn download(app: &AppHandle, ki: &Ki, url: reqwest::Url, sha: String, size: u64, id: &str) -> Result<(), String> {
    let model = model_file(app, id)?;
    let part = part_file(&model);
    let mut have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if size > 0 && have > size {
        let _ = std::fs::remove_file(&part);
        have = 0;
    }
    // vorhandenen Teil in die Prüfsumme nehmen (Fortsetzen nach Abbruch)
    let mut hasher = Sha256::new();
    if have > 0 {
        let mut f = std::fs::File::open(&part).map_err(|e| e.to_string())?;
        std::io::copy(&mut f, &mut hasher).map_err(|e| e.to_string())?;
    }
    let client = reqwest::Client::builder()
        .user_agent("Netzblick")
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.previous().len() < 8 && download_allowed(a.url()) { a.follow() } else { a.stop() }
        }))
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.get(url);
    if have > 0 {
        req = req.header("Range", format!("bytes={have}-"));
    }
    let mut resp = req.send().await.map_err(|e| format!("Download fehlgeschlagen: {e}"))?;
    let status = resp.status().as_u16();
    if status == 200 && have > 0 {
        have = 0;
        hasher = Sha256::new();
    } else if status != 200 && status != 206 {
        return Err(format!("Download fehlgeschlagen (HTTP {status})"));
    }
    let total = if size > 0 { size } else { have + resp.content_length().unwrap_or(0) };
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(have > 0)
        .truncate(have == 0)
        .open(&part)
        .map_err(|e| e.to_string())?;
    let mut loaded = have;
    ki.dl_total.store(total, Ordering::SeqCst);
    ki.dl_loaded.store(loaded, Ordering::SeqCst);
    let mut last = Instant::now() - Duration::from_secs(1);
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("Download unterbrochen: {e}"))? {
        if ki.cancel.load(Ordering::SeqCst) {
            return Err("Download abgebrochen".into());
        }
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        hasher.update(&chunk);
        loaded += chunk.len() as u64;
        ki.dl_loaded.store(loaded, Ordering::SeqCst);
        if last.elapsed() > Duration::from_millis(400) {
            last = Instant::now();
            let _ = app.emit("ki-download", Progress { loaded, total });
        }
    }
    file.flush().map_err(|e| e.to_string())?;
    drop(file);
    if size > 0 && loaded != size {
        return Err("Download unvollständig, bitte nochmal versuchen".into());
    }
    let got = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
    if !sha.is_empty() && got != sha {
        let _ = std::fs::remove_file(&part);
        return Err("Prüfsumme stimmt nicht, Datei verworfen".into());
    }
    let _ = std::fs::remove_file(&model);
    std::fs::rename(&part, &model).map_err(|e| e.to_string())?;
    // ältere Modelle und angefangene Downloads anderer Versionen entfernen; KI mit dem neuen Modell neu starten
    ki.shutdown();
    if let Ok(entries) = std::fs::read_dir(dir(app)?) {
        for e in entries.flatten() {
            if e.path() != model {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let _ = app.emit("ki-download", Progress { loaded, total });
    Ok(())
}

#[tauri::command]
pub fn ki_cancel_download(ki: State<'_, Ki>) {
    ki.cancel.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub fn ki_remove(app: AppHandle, ki: State<'_, Ki>) -> Result<(), String> {
    ki.cancel.store(true, Ordering::SeqCst);
    ki.shutdown();
    if let Ok(entries) = std::fs::read_dir(dir(&app)?) {
        for e in entries.flatten() {
            let _ = std::fs::remove_file(e.path());
        }
    }
    Ok(())
}

#[tauri::command]
pub fn ki_unload(ki: State<'_, Ki>) {
    ki.shutdown();
}

#[tauri::command]
pub fn ki_stop(ki: State<'_, Ki>) {
    if let Ok(mut s) = ki.stdin.lock() {
        if let Some(stdin) = s.as_mut() {
            let _ = stdin.write_all(b"{\"stop\":true}\n");
            let _ = stdin.flush();
        }
    }
}

#[derive(Deserialize, Serialize)]
pub struct Msg {
    role: String,
    content: String,
}

#[derive(Clone, Serialize)]
struct Token {
    id: u32,
    t: String,
}

fn threads() -> usize {
    let n = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    (n / 2).clamp(1, 8).max(if n >= 2 { 2 } else { 1 })
}

/// Programm starten und warten, bis das Modell geladen ist
fn start(ki: &Ki, model: &std::path::Path) -> Result<Runner, String> {
    let exe = runner_path().ok_or("Die KI ist in dieser Ausgabe nicht enthalten.")?;
    let ngl = if cfg!(all(target_os = "macos", target_arch = "aarch64")) { "99" } else { "0" };
    let mut cmd = Command::new(&exe);
    cmd.arg("--model").arg(model).args(["--ctx", "4096", "--threads", &threads().to_string(), "--ngl", ngl])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // kein Konsolenfenster
    }
    let mut child = cmd.spawn().map_err(|e| format!("KI startet nicht: {e}"))?;
    let stdout = child.stdout.take().ok_or("KI startet nicht")?;
    let stdin = child.stdin.take().ok_or("KI startet nicht")?;
    let (tx, rx) = mpsc::channel::<String>();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            match line {
                Ok(l) => {
                    if tx.send(l).is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
    });
    // auf {"ready":true} warten (Laden dauert je nach Rechner ein paar Sekunden)
    let deadline = Instant::now() + Duration::from_secs(180);
    loop {
        let left = deadline.saturating_duration_since(Instant::now());
        match rx.recv_timeout(left) {
            Ok(l) => {
                let v: serde_json::Value = serde_json::from_str(&l).unwrap_or_default();
                if v.get("ready").and_then(|x| x.as_bool()) == Some(true) {
                    break;
                }
                if let Some(e) = v.get("error").and_then(|x| x.as_str()) {
                    let _ = child.kill();
                    return Err(e.to_string());
                }
            }
            Err(_) => {
                let _ = child.kill();
                return Err("Die KI läuft auf diesem Rechner nicht (Prozessor oder Speicher).".into());
            }
        }
    }
    *ki.stdin.lock().map_err(|e| e.to_string())? = Some(stdin);
    Ok(Runner { child, lines: rx, model: model.to_path_buf() })
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn ki_chat(app: AppHandle, id: u32, messages: Vec<Msg>, max_tokens: u32, temperature: f32, model_id: String, size: u64) -> Result<String, String> {
    let handle = app.clone();
    let model = usable_model(&app, &model_id, size).ok_or("Das Sprachmodell ist noch nicht geladen")?;
    tauri::async_runtime::spawn_blocking(move || chat(&handle, id, messages, max_tokens, temperature, model))
        .await
        .map_err(|e| e.to_string())?
}

fn chat(app: &AppHandle, id: u32, messages: Vec<Msg>, max_tokens: u32, temperature: f32, model: PathBuf) -> Result<String, String> {
    let ki = app.state::<Ki>();
    let mut guard = ki.proc.lock().map_err(|e| e.to_string())?;
    // abgestürztes Programm oder anderes Modell: neu starten
    if let Some(r) = guard.as_mut() {
        if matches!(r.child.try_wait(), Ok(Some(_))) || r.model != model {
            let _ = r.child.kill();
            let _ = r.child.wait();
            *guard = None;
        }
    }
    if guard.is_none() {
        *guard = Some(start(&ki, &model)?);
    }
    let req = serde_json::json!({ "messages": messages, "max_tokens": max_tokens, "temperature": temperature });
    {
        let mut s = ki.stdin.lock().map_err(|e| e.to_string())?;
        let stdin = s.as_mut().ok_or("KI ist nicht bereit")?;
        stdin.write_all(format!("{req}\n").as_bytes()).map_err(|e| e.to_string())?;
        stdin.flush().map_err(|e| e.to_string())?;
    }
    enum End {
        Done(String),
        Fail(String),
        Restart(String),
    }
    let end = {
        let runner = guard.as_mut().ok_or("KI ist nicht bereit")?;
        let mut text = String::new();
        loop {
            match runner.lines.recv_timeout(Duration::from_secs(120)) {
                Ok(l) => {
                    let v: serde_json::Value = serde_json::from_str(&l).unwrap_or_default();
                    if let Some(t) = v.get("t").and_then(|x| x.as_str()) {
                        text.push_str(t);
                        let _ = app.emit("ki-token", Token { id, t: t.to_string() });
                    } else if v.get("done").is_some() {
                        break End::Done(text);
                    } else if let Some(e) = v.get("error").and_then(|x| x.as_str()) {
                        break End::Fail(e.to_string());
                    }
                }
                Err(RecvTimeoutError::Timeout) => break End::Restart("Die KI braucht zu lange und wurde neu gestartet.".into()),
                Err(RecvTimeoutError::Disconnected) => break End::Restart("Die KI wurde beendet. Versuch es nochmal.".into()),
            }
        }
    };
    match end {
        End::Done(t) => Ok(t),
        End::Fail(e) => Err(e),
        End::Restart(e) => {
            if let Some(mut r) = guard.take() {
                let _ = r.child.kill();
                let _ = r.child.wait();
            }
            drop(guard);
            if let Ok(mut s) = ki.stdin.lock() {
                *s = None;
            }
            Err(e)
        }
    }
}
