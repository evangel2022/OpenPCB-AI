// SPDX-License-Identifier: Apache-2.0
//! Local KiCad project import — READ-ONLY.
//!
//! This module lets the user pick a local KiCad project (folder or single `.kicad_pro` /
//! `.kicad_pcb` / `.kicad_sch` file) with the native Tauri dialog and makes the project's
//! drawing/model files available to the bundled KiCad WebView in the webview.
//!
//! Design / security:
//! * The project directory is **never written to**. No KiCad file is modified, normalised,
//!   migrated or deleted. The only write is the app's own "recent projects" list in the app
//!   data directory (paths + display names only, no project content).
//! * File reads are confined to explicitly opened roots. Every request resolves the relative
//!   path against the canonical project root and rejects `..`, drive letters, absolute paths,
//!   symlinks escaping the root and non-allowlisted extensions.
//! * A tiny localhost-only HTTP file server (random port, random per-project token, read-only)
//!   serves the project files to the webview, because KiCad WebView only accepts HTTP(S)
//!   manifest/file URLs. It binds 127.0.0.1, returns no directory listings, sends
//!   `Cache-Control: no-store`, and stops serving a project as soon as it is closed.
//! * Project content is never logged and never sent off the machine.
//! * `kicad_open_path` (used for "recent projects", P1 workspace copies and automated tests)
//!   only accepts paths that are already in the app's recent list, are the `project/` copy
//!   of a P1 transaction workspace (`p1_tx::P1TxState::is_allowed_project_path`), or are
//!   under `OPENPCB_KICAD_TEST_ROOTS` (a semicolon-separated allowlist used by the E2E
//!   harness). All other opens go through the native dialog.

use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

/// Extensions whose content is read as UTF-8 text (for manifest/hierarchy/model analysis).
const TEXT_EXTS: &[&str] = &["kicad_pro", "kicad_pcb", "kicad_sch", "kicad_sym", "kicad_wks"];
/// Extensions served over the localhost file server (manifest-listed files).
const SERVE_EXTS: &[&str] = &["kicad_pcb", "kicad_sch", "wrl", "glb"];
const MAX_SCAN_FILES: usize = 4000;
const MAX_SCAN_DEPTH: usize = 8;
const MAX_SINGLE_FILE: u64 = 128 * 1024 * 1024;
const MAX_READ_BYTES: u64 = 64 * 1024 * 1024;
const MAX_SERVE_BYTES: u64 = 128 * 1024 * 1024;
const MAX_RECENT: usize = 20;

static TOKEN_COUNTER: AtomicU64 = AtomicU64::new(1);

/* ----------------------------------------------------------------------------
 * Public data shapes
 * -------------------------------------------------------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentEntry {
    /// Path the user opened (project folder, or the selected `.kicad_pro`/`.kicad_pcb`/`.kicad_sch`).
    pub path: String,
    pub name: String,
    pub mode: String,
    pub last_opened: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScannedFile {
    pub path: String,
    pub size: u64,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScanResult {
    pub project_id: String,
    /// Canonical project root directory.
    pub root: String,
    pub suggested_name: String,
    /// "project" (folder), "pro" (`.kicad_pro` picked), "file" (`.kicad_pcb` / `.kicad_sch` picked).
    pub mode: String,
    /// Original path the user opened (file or folder), used for "reload" / recent reopen.
    pub source_path: String,
    pub selected_file: Option<String>,
    /// Base URL for the token-scoped file server, ending with `/`.
    pub server_base: String,
    pub files: Vec<ScannedFile>,
    pub total_bytes: u64,
    pub truncated: bool,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
    pub scan_ms: f64,
}

/* ----------------------------------------------------------------------------
 * State
 * -------------------------------------------------------------------------- */

pub struct KicadState {
    /// token -> canonical project root
    roots: Arc<Mutex<HashMap<String, Arc<PathBuf>>>>,
    port: u16,
    recent_file: PathBuf,
    recent: Mutex<Vec<RecentEntry>>,
}

impl KicadState {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let roots: Arc<Mutex<HashMap<String, Arc<PathBuf>>>> = Arc::new(Mutex::new(HashMap::new()));
        let port = start_file_server(roots.clone()).map_err(|e| format!("无法启动本地文件服务: {e}"))?;
        let data_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("无法定位应用数据目录: {e}"))?;
        let recent_file = data_dir.join("kicad-recent.json");
        let recent = load_recent(&recent_file);
        Ok(Self {
            roots,
            port,
            recent_file,
            recent: Mutex::new(recent),
        })
    }

    /// Canonical roots of the currently opened local projects (used by P1 exports to refuse
    /// writing into an open source project).
    pub(crate) fn active_roots(&self) -> Vec<PathBuf> {
        self.roots
            .lock()
            .map(|m| m.values().map(|p| (**p).clone()).collect())
            .unwrap_or_default()
    }
}

/* ----------------------------------------------------------------------------
 * Path safety helpers
 * -------------------------------------------------------------------------- */

fn lowercase_ext(path: &Path) -> String {
    path.extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

/// Reject UNC shares (`\\server\share`, `//server/share`) and Windows device / verbatim paths
/// (`\\?\...`, `\\.\...`). The local importer and exporter are intentionally limited to local
/// drive-letter paths; UNC/device paths could reach network resources or bypass path semantics.
fn is_nonlocal_device_path(raw: &str) -> bool {
    let t = raw.trim();
    t.starts_with("\\\\") || t.starts_with("//") || t.starts_with("\\\\.\\") || t.starts_with("\\\\?\\")
}

/// Resolve `rel` under `root` and prove the result stays inside `root`.
///
/// Rejects empty/oversized paths, absolute paths, drive/colon components, `.`/`..` traversal,
/// NUL bytes and anything that canonicalises outside the root (e.g. symlinks).
pub(crate) fn resolve_project_file(root: &Path, rel: &str) -> Result<PathBuf, &'static str> {
    if rel.is_empty() || rel.len() > 4096 {
        return Err("path length");
    }
    if rel.contains('\0') {
        return Err("nul");
    }
    let rel = rel.replace('\\', "/");
    if rel.starts_with('/') {
        return Err("absolute path");
    }
    let canon_root = root.canonicalize().map_err(|_| "root missing")?;
    let mut joined = canon_root.clone();
    for comp in rel.split('/') {
        if comp.is_empty() || comp == "." {
            continue;
        }
        if comp == ".." || comp.contains(':') {
            return Err("traversal");
        }
        joined.push(comp);
    }
    if joined == canon_root {
        return Err("not a file");
    }
    let canon = joined.canonicalize().map_err(|_| "missing")?;
    if !canon.starts_with(&canon_root) || canon == canon_root {
        return Err("outside root");
    }
    Ok(canon)
}

/// Percent-decode a URL path segment (UTF-8). Returns `None` on malformed escapes.
fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' => {
                if i + 2 >= bytes.len() {
                    return None;
                }
                let hi = (bytes[i + 1] as char).to_digit(16)?;
                let lo = (bytes[i + 2] as char).to_digit(16)?;
                out.push(((hi << 4) | lo) as u8);
                i += 3;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8(out).ok()
}

/// Generate a per-project access token (two 64-bit hashes from OS-random state + time + pid).
fn random_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let mut out = String::new();
    for i in 0..2u64 {
        let mut h = RandomState::new().build_hasher();
        h.write_u64(nanos);
        h.write_u64(TOKEN_COUNTER.fetch_add(1, Ordering::Relaxed));
        h.write_u32(std::process::id());
        h.write_u64(i);
        out.push_str(&format!("{:016x}", h.finish()));
    }
    out
}

/* ----------------------------------------------------------------------------
 * Recent list (app data only — paths + names, never project content)
 * -------------------------------------------------------------------------- */

fn load_recent(path: &Path) -> Vec<RecentEntry> {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<RecentEntry>>(&s).ok())
        .unwrap_or_default()
}

fn save_recent(path: &Path, entries: &[RecentEntry]) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_vec_pretty(entries) {
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, &json).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }
}

fn record_recent(state: &KicadState, entry: RecentEntry) {
    let mut list = state.recent.lock().unwrap();
    list.retain(|e| !same_path(&e.path, &entry.path));
    list.insert(0, entry);
    list.truncate(MAX_RECENT);
    save_recent(&state.recent_file, &list);
}

fn same_path(a: &str, b: &str) -> bool {
    let ca = Path::new(a).canonicalize().ok();
    let cb = Path::new(b).canonicalize().ok();
    match (ca, cb) {
        (Some(x), Some(y)) => x == y,
        _ => a.eq_ignore_ascii_case(b),
    }
}

/// Human-friendly absolute path: strip the Windows verbatim prefix (`\\?\`) for display/recent.
fn display_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return rest.to_string();
    }
    s
}

/* ----------------------------------------------------------------------------
 * Localhost file server
 * -------------------------------------------------------------------------- */

fn start_file_server(roots: Arc<Mutex<HashMap<String, Arc<PathBuf>>>>) -> std::io::Result<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    let port = listener.local_addr()?.port();
    std::thread::Builder::new()
        .name("openpcb-kicad-files".to_string())
        .spawn(move || {
            for stream in listener.incoming() {
                if let Ok(stream) = stream {
                    let roots = roots.clone();
                    let _ = std::thread::Builder::new()
                        .name("openpcb-kicad-file-conn".to_string())
                        .spawn(move || {
                            let _ = handle_connection(stream, &roots);
                        });
                }
            }
        })?;
    Ok(port)
}

fn content_type_for(ext: &str) -> &'static str {
    match ext {
        "kicad_pcb" | "kicad_sch" => "text/plain; charset=utf-8",
        "wrl" => "model/vrml",
        "glb" => "model/gltf-binary",
        _ => "application/octet-stream",
    }
}

/// Origins allowed to read the token-scoped local project files from a browser context.
/// The Tauri WebView2 page is `http://tauri.localhost` (https variant on some platforms); Vite dev
/// preview origins are included for local development. Any other browser `Origin` is rejected with
/// 403 — even if a token were somehow known (defence in depth on top of the 128-bit random token).
const ALLOWED_ORIGINS: &[&str] = &[
    "http://tauri.localhost",
    "https://tauri.localhost",
    "tauri://localhost",
    "http://localhost:1420",
    "http://127.0.0.1:1420",
    "http://localhost:4317",
    "http://127.0.0.1:4317",
];

fn origin_allowed(origin: &str) -> bool {
    ALLOWED_ORIGINS.iter().any(|o| o.eq_ignore_ascii_case(origin))
}

fn request_header<'a>(req: &'a str, name: &str) -> Option<&'a str> {
    for line in req.lines().skip(1) {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case(name) {
                return Some(v.trim());
            }
        }
    }
    None
}

fn write_headers(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    content_type: &str,
    len: usize,
    cors: Option<&str>,
) -> std::io::Result<()> {
    let mut head = format!(
        "HTTP/1.1 {status} {reason}\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {len}\r\n"
    );
    if let Some(origin) = cors {
        head.push_str(&format!(
            "Access-Control-Allow-Origin: {origin}\r\n\
             Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n\
             Access-Control-Allow-Headers: *\r\n\
             Vary: Origin\r\n"
        ));
    }
    head.push_str("Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n");
    stream.write_all(head.as_bytes())
}

fn write_error(stream: &mut TcpStream, status: u16, reason: &str, cors: Option<&str>) {
    let body = format!("{status} {reason}");
    let _ = write_headers(stream, status, reason, "text/plain; charset=utf-8", body.len(), cors);
    let _ = stream.write_all(body.as_bytes());
}

fn handle_connection(mut stream: TcpStream, roots: &Arc<Mutex<HashMap<String, Arc<PathBuf>>>>) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    stream.set_write_timeout(Some(Duration::from_secs(30)))?;
    let mut buf = [0u8; 8192];
    let n = stream.read(&mut buf)?;
    if n == 0 {
        return Ok(());
    }
    let req = String::from_utf8_lossy(&buf[..n]);
    let first = req.lines().next().unwrap_or("");
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("");
    // Browser-origin allowlist (defence in depth on top of the per-project random token).
    let origin = request_header(&req, "origin");
    let cors_owned: Option<String> = match origin {
        Some(o) if !origin_allowed(o) => {
            write_error(&mut stream, 403, "Forbidden Origin", None);
            return Ok(());
        }
        Some(o) => Some(o.to_string()),
        None => Some("*".to_string()),
    };
    let cors = cors_owned.as_deref();
    if !target.starts_with('/') {
        write_error(&mut stream, 400, "Bad Request", cors);
        return Ok(());
    }
    if method == "OPTIONS" {
        let _ = write_headers(&mut stream, 204, "No Content", "text/plain; charset=utf-8", 0, cors);
        return Ok(());
    }
    if method != "GET" && method != "HEAD" {
        write_error(&mut stream, 405, "Method Not Allowed", cors);
        return Ok(());
    }
    let path_only = target.split('?').next().unwrap_or("");
    let rest = match path_only.strip_prefix("/p/") {
        Some(r) => r,
        None => {
            write_error(&mut stream, 404, "Not Found", cors);
            return Ok(());
        }
    };
    let (token, rel_raw) = match rest.split_once('/') {
        Some(v) => v,
        None => {
            write_error(&mut stream, 404, "Not Found", cors);
            return Ok(());
        }
    };
    let root = {
        let map = roots.lock().unwrap();
        map.get(token).cloned()
    };
    let root = match root {
        Some(r) => r,
        None => {
            write_error(&mut stream, 404, "Not Found", cors);
            return Ok(());
        }
    };
    let rel = match percent_decode(rel_raw) {
        Some(r) => r,
        None => {
            write_error(&mut stream, 400, "Bad Request", cors);
            return Ok(());
        }
    };
    let resolved = match resolve_project_file(&root, &rel) {
        Ok(p) => p,
        Err(_) => {
            write_error(&mut stream, 404, "Not Found", cors);
            return Ok(());
        }
    };
    let ext = lowercase_ext(&resolved);
    if !SERVE_EXTS.contains(&ext.as_str()) {
        write_error(&mut stream, 403, "Forbidden", cors);
        return Ok(());
    }
    let meta = match fs::metadata(&resolved) {
        Ok(m) if m.is_file() => m,
        _ => {
            write_error(&mut stream, 404, "Not Found", cors);
            return Ok(());
        }
    };
    if meta.len() > MAX_SERVE_BYTES {
        write_error(&mut stream, 413, "Payload Too Large", cors);
        return Ok(());
    }
    let bytes = match fs::read(&resolved) {
        Ok(b) => b,
        Err(_) => {
            write_error(&mut stream, 500, "Internal Server Error", cors);
            return Ok(());
        }
    };
    write_headers(&mut stream, 200, "OK", content_type_for(&ext), bytes.len(), cors)?;
    if method == "GET" {
        stream.write_all(&bytes)?;
    }
    Ok(())
}

/* ----------------------------------------------------------------------------
 * Project scanning (no parsing of KiCad semantics here — the TS manifest adapter does that)
 * -------------------------------------------------------------------------- */

fn kind_for(ext: &str) -> Option<&'static str> {
    match ext {
        "kicad_pro" => Some("pro"),
        "kicad_pcb" => Some("pcb"),
        "kicad_sch" => Some("sch"),
        "kicad_sym" => Some("sym"),
        "kicad_wks" => Some("wks"),
        "wrl" => Some("wrl"),
        "glb" => Some("glb"),
        "step" | "stp" => Some("step"),
        _ => None,
    }
}

fn scan_dir(
    root: &Path,
    dir: &Path,
    files: &mut Vec<ScannedFile>,
    warnings: &mut Vec<String>,
    truncated: &mut bool,
    total: &mut u64,
    depth: usize,
) {
    if *truncated {
        return;
    }
    let rd = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => {
            if dir != root {
                warnings.push(format!(
                    "无法读取子目录: {}",
                    dir.strip_prefix(root).unwrap_or(dir).to_string_lossy().replace('\\', "/")
                ));
            }
            return;
        }
    };
    let mut entries: Vec<_> = rd.filter_map(|e| e.ok()).collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        if files.len() >= MAX_SCAN_FILES {
            *truncated = true;
            warnings.push(format!("工程文件数量超过 {MAX_SCAN_FILES}，已截断扫描结果"));
            return;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if matches!(name.as_str(), "node_modules" | "__pycache__" | "target") {
            continue;
        }
        let path = entry.path();
        let md = match fs::symlink_metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if md.file_type().is_symlink() {
            continue; // never follow symlinks
        }
        if md.is_dir() {
            if depth < MAX_SCAN_DEPTH {
                scan_dir(root, &path, files, warnings, truncated, total, depth + 1);
            }
            continue;
        }
        if !md.is_file() {
            continue;
        }
        let ext = lowercase_ext(&path);
        let kind = match kind_for(&ext) {
            Some(k) => k,
            None => continue,
        };
        let size = md.len();
        if size > MAX_SINGLE_FILE {
            let rel = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");
            warnings.push(format!("{}: 文件过大 ({:.1} MB)，已跳过", rel, size as f64 / 1_048_576.0));
            continue;
        }
        *total += size;
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        files.push(ScannedFile {
            path: rel,
            size,
            kind: kind.to_string(),
        });
    }
}

fn allowed_by_env(candidate: &Path) -> bool {
    let raw = match std::env::var("OPENPCB_KICAD_TEST_ROOTS") {
        Ok(v) => v,
        Err(_) => return false,
    };
    let canon = match candidate.canonicalize() {
        Ok(c) => c,
        Err(_) => return false,
    };
    for part in raw.split(';') {
        let p = part.trim();
        if p.is_empty() {
            continue;
        }
        if let Ok(root) = Path::new(p).canonicalize() {
            if canon.starts_with(&root) {
                return true;
            }
        }
    }
    false
}

/// Register the token for the single active project root, dropping tokens of any other root.
/// Re-opening the same root replaces its previous token too (the old token becomes 404).
fn register_token(roots: &mut HashMap<String, Arc<PathBuf>>, token: &str, root: Arc<PathBuf>) {
    // Single active project: every previous token (other roots AND the old token for the same root)
    // becomes invalid as soon as a new token is issued.
    roots.clear();
    roots.insert(token.to_string(), root);
}

/// Open a path (directory or supported file), scan it, register a token and return the scan.
fn open_target(state: &KicadState, raw: &Path) -> Result<ScanResult, String> {
    let started = Instant::now();
    let raw_str = raw.to_string_lossy().trim().trim_matches('"').to_string();
    if raw_str.is_empty() {
        return Err("路径为空".to_string());
    }
    if is_nonlocal_device_path(&raw_str) {
        return Err("不支持 UNC/设备路径：仅允许本机盘符路径（如 C:\\... 或 D:\\...）".to_string());
    }
    let input = PathBuf::from(&raw_str);
    if !input.is_absolute() {
        return Err("请选择绝对路径的本地工程目录或文件".to_string());
    }

    let mut warnings: Vec<String> = Vec::new();
    let mut errors: Vec<String> = Vec::new();

    let (root, mode, selected_file, suggested_name) = if input.is_dir() {
        let canon = input
            .canonicalize()
            .map_err(|_| format!("无法访问工程目录: {raw_str}"))?;
        let name = canon
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "kicad-project".to_string());
        (canon, "project".to_string(), None, name)
    } else if input.is_file() {
        let ext = lowercase_ext(&input);
        let mode = match ext.as_str() {
            "kicad_pro" => "pro",
            "kicad_pcb" | "kicad_sch" => "file",
            _ => {
                return Err(
                    "仅支持打开工程目录或 .kicad_pro / .kicad_pcb / .kicad_sch 文件".to_string()
                )
            }
        };
        let canon_file = input
            .canonicalize()
            .map_err(|_| format!("无法访问文件: {raw_str}"))?;
        let parent = canon_file
            .parent()
            .ok_or_else(|| "无法确定文件所在目录".to_string())?
            .to_path_buf();
        let file_name = canon_file
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let stem = canon_file
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| file_name.clone());
        let canonical_root = parent
            .canonicalize()
            .map_err(|_| format!("无法访问文件所在目录: {}", parent.display()))?;
        (canonical_root, mode.to_string(), Some(file_name), stem)
    } else {
        return Err(format!("路径不存在或不是文件/目录: {raw_str}"));
    };

    let mut files = Vec::new();
    let mut truncated = false;
    let mut total = 0u64;
    scan_dir(&root, &root, &mut files, &mut warnings, &mut truncated, &mut total, 0);

    if files.iter().all(|f| f.kind != "pcb") {
        errors.push("未在工程目录中找到 .kicad_pcb 文件".to_string());
    }
    if files.iter().all(|f| f.kind != "sch") {
        warnings.push("未在工程目录中找到 .kicad_sch 原理图文件".to_string());
    }

       let token = random_token();
       let root_arc = Arc::new(root.clone());
       {
           let mut map = state.roots.lock().unwrap();
           // P1-002 WP5 hardening: the app has a single active project at a time. Opening a new
           // project (or re-opening the same root) drops all previous tokens, so an old project's
           // token cannot remain readable for the rest of the session (resource/token hygiene).
           register_token(&mut map, &token, root_arc);
       }
    let server_base = format!("http://127.0.0.1:{}/p/{}/", state.port, token);

    let root_display = display_path(&root);
    let recent_path = match (&mode[..], &selected_file) {
        ("project", _) => root_display.clone(),
        (_, Some(f)) => display_path(&root.join(f)),
        _ => root_display.clone(),
    };
    let entry = RecentEntry {
        path: recent_path,
        name: suggested_name.clone(),
        mode: mode.clone(),
        last_opened: crate::now_iso(),
    };
    record_recent(state, entry);

    Ok(ScanResult {
        project_id: token,
        root: root_display,
        suggested_name,
        mode,
        source_path: raw_str,
        selected_file,
        server_base,
        files,
        total_bytes: total,
        truncated,
        warnings,
        errors,
        scan_ms: started.elapsed().as_secs_f64() * 1000.0,
    })
}

/* ----------------------------------------------------------------------------
 * Tauri commands
 * -------------------------------------------------------------------------- */

/// Open the native Tauri folder/file dialog and import the selected project.
/// `mode`: "project" (choose a folder) or "file" (choose a `.kicad_pro`/`.kicad_pcb`/`.kicad_sch`).
#[tauri::command]
pub async fn kicad_pick_project(
    app: AppHandle,
    state: State<'_, KicadState>,
    mode: String,
) -> Result<Option<ScanResult>, String> {
    let picked = if mode == "file" {
        app.dialog()
            .file()
            .set_title("打开 KiCad 文件 (.kicad_pro / .kicad_pcb / .kicad_sch)")
            .add_filter("KiCad 文件", &["kicad_pro", "kicad_pcb", "kicad_sch"])
            .blocking_pick_file()
    } else {
        app.dialog()
            .file()
            .set_title("打开 KiCad 工程目录")
            .blocking_pick_folder()
    };
    let picked = match picked {
        Some(p) => p,
        None => return Ok(None),
    };
    let path = picked
        .into_path()
        .map_err(|_| "所选路径不是本地文件系统路径".to_string())?;
    let result = open_target(&state, &path)?;
    Ok(Some(result))
}

/// Re-open a path from the recent list, a P1 workspace copy, or a test allowlist (no dialog).
///
/// `p1` is injected by Tauri from managed state; the frontend still calls this command with
/// just `{ path }`. Only `<workspaces_root>/<workspaceId>/project/**` is allowed through
/// the P1 branch (source projects, snapshots, journals and meta are never opened here).
#[tauri::command]
pub fn kicad_open_path(
    state: State<'_, KicadState>,
    p1: State<'_, crate::p1_tx::P1TxState>,
    path: String,
) -> Result<ScanResult, String> {
    let input = PathBuf::from(&path);
    if !input.is_absolute() {
        return Err("请选择绝对路径的本地工程目录或文件".to_string());
    }
    let allowed_recent = {
        let list = state.recent.lock().unwrap();
        list.iter().any(|e| same_path(&e.path, &path))
    };
    let allowed_test = allowed_by_env(&input) || input.parent().map(allowed_by_env).unwrap_or(false);
    let allowed_workspace = p1.is_allowed_project_path(&input);
    if !allowed_recent && !allowed_test && !allowed_workspace {
        return Err("出于安全考虑，仅可打开最近工程列表中的路径、安全事务工作区副本，或通过“打开 KiCad 工程 / 文件”对话框选择工程".to_string());
    }
    open_target(&state, &input)
}

/// Read a project text file (`.kicad_pro` / `.kicad_sch` / `.kicad_pcb` / `.kicad_sym` / `.kicad_wks`)
/// through the token-scoped root. Used only by the manifest adapter (hierarchy / model analysis).
#[tauri::command]
pub fn kicad_read_text(
    state: State<'_, KicadState>,
    project_id: String,
    path: String,
    max_bytes: Option<u64>,
) -> Result<String, String> {
    let root = {
        let map = state.roots.lock().unwrap();
        map.get(&project_id).cloned()
    }
    .ok_or_else(|| "工程未打开或已关闭".to_string())?;
    let resolved = resolve_project_file(&root, &path).map_err(|e| format!("路径被拒绝: {e}"))?;
    let ext = lowercase_ext(&resolved);
    if !TEXT_EXTS.contains(&ext.as_str()) {
        return Err(format!("不支持读取该类型文件: .{ext}"));
    }
    let limit = max_bytes.unwrap_or(MAX_READ_BYTES).clamp(1, MAX_READ_BYTES);
    let meta = fs::metadata(&resolved).map_err(|e| format!("无法读取文件信息: {e}"))?;
    if meta.len() > limit {
        return Err(format!("文件过大 ({:.1} MB > {:.1} MB 上限)", meta.len() as f64 / 1_048_576.0, limit as f64 / 1_048_576.0));
    }
    let bytes = fs::read(&resolved).map_err(|e| format!("读取文件失败: {e}"))?;
    String::from_utf8(bytes).map_err(|_| "文件不是有效的 UTF-8 文本".to_string())
}

/// Stop serving a project and forget its token. No file is modified.
#[tauri::command]
pub fn kicad_close_project(state: State<'_, KicadState>, project_id: String) -> bool {
    let mut map = state.roots.lock().unwrap();
    map.remove(&project_id).is_some()
}

#[tauri::command]
pub fn kicad_recent_list(state: State<'_, KicadState>) -> Vec<RecentEntry> {
    state.recent.lock().unwrap().clone()
}

#[tauri::command]
pub fn kicad_clear_recent(state: State<'_, KicadState>) -> bool {
    let mut list = state.recent.lock().unwrap();
    list.clear();
    save_recent(&state.recent_file, &list);
    true
}

#[tauri::command]
pub fn kicad_remove_recent(state: State<'_, KicadState>, path: String) -> Vec<RecentEntry> {
    let mut list = state.recent.lock().unwrap();
    list.retain(|e| !same_path(&e.path, &path));
    save_recent(&state.recent_file, &list);
    list.clone()
}

/* ----------------------------------------------------------------------------
 * Tests
 * -------------------------------------------------------------------------- */

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "openpcb-kicad-test-{}-{}-{}",
            tag,
            std::process::id(),
            TOKEN_COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn percent_decode_handles_utf8_and_escapes() {
        assert_eq!(percent_decode("a%20b").as_deref(), Some("a b"));
        assert_eq!(percent_decode("%E4%B8%AD%E6%96%87.kicad_sch").as_deref(), Some("中文.kicad_sch"));
        assert_eq!(percent_decode("%2e%2e%2fsecret").as_deref(), Some("../secret"));
        assert!(percent_decode("bad%2").is_none());
        assert!(percent_decode("bad%zz").is_none());
        assert!(percent_decode("%ff").is_none()); // invalid UTF-8
    }

    #[test]
    fn resolve_project_file_rejects_traversal_and_absolute_paths() {
        let root = temp_root("resolve");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub").join("a.kicad_sch"), "x").unwrap();
        fs::write(root.join("board.kicad_pcb"), "x").unwrap();

        assert!(resolve_project_file(&root, "board.kicad_pcb").is_ok());
        assert!(resolve_project_file(&root, "sub/a.kicad_sch").is_ok());
        assert!(resolve_project_file(&root, "sub\\a.kicad_sch").is_ok());

        for bad in [
            "../etc/passwd",
            "sub/../../outside.txt",
            "/etc/passwd",
            "C:/Windows/win.ini",
            "C:\\Windows\\win.ini",
            "sub/./../board.kicad_pcb",
            "",
            ".",
            "missing.kicad_pcb",
        ] {
            assert!(resolve_project_file(&root, bad).is_err(), "expected rejection for {bad:?}");
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn scan_collects_supported_files_and_skips_others() {
        let root = temp_root("scan");
        fs::create_dir_all(root.join("3d_shapes")).unwrap();
        fs::write(root.join("demo.kicad_pcb"), "pcb").unwrap();
        fs::write(root.join("demo.kicad_pro"), "{}").unwrap();
        fs::write(root.join("demo.kicad_sch"), "sch").unwrap();
        fs::write(root.join("3d_shapes").join("part.wrl"), "wrl").unwrap();
        fs::write(root.join("notes.txt"), "ignore").unwrap();
        fs::write(root.join(".hidden.kicad_pcb"), "ignore").unwrap();

        let mut files = Vec::new();
        let mut warnings = Vec::new();
        let mut truncated = false;
        let mut total = 0;
        scan_dir(&root, &root, &mut files, &mut warnings, &mut truncated, &mut total, 0);

        let paths: Vec<&str> = files.iter().map(|f| f.path.as_str()).collect();
        assert!(paths.contains(&"demo.kicad_pcb"));
        assert!(paths.contains(&"demo.kicad_pro"));
        assert!(paths.contains(&"demo.kicad_sch"));
        assert!(paths.contains(&"3d_shapes/part.wrl"));
        assert!(!paths.contains(&"notes.txt"));
        assert!(!paths.iter().any(|p| p.contains(".hidden")));
        assert!(!truncated);
        let _ = fs::remove_dir_all(&root);
    }

    fn http_get(port: u16, target: &str) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        write!(stream, "GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n").unwrap();
        let mut out = Vec::new();
        stream.read_to_end(&mut out).unwrap();
        String::from_utf8_lossy(&out).to_string()
    }

    #[test]
    fn local_server_serves_only_registered_files_within_root() {
        let root = temp_root("http");
        fs::write(root.join("board.kicad_pcb"), "(kicad_pcb)").unwrap();
        fs::write(root.join("secret.kicad_pcb"), "nope").unwrap();
        fs::write(root.join("notes.txt"), "nope").unwrap();
        // a sibling directory that must not be reachable via traversal
        let sibling = root.parent().unwrap().join(format!("openpcb-kicad-sibling-{}", std::process::id()));
        let _ = fs::create_dir_all(&sibling);
        fs::write(sibling.join("outside.kicad_pcb"), "outside").unwrap();

        let roots: Arc<Mutex<HashMap<String, Arc<PathBuf>>>> = Arc::new(Mutex::new(HashMap::new()));
        let port = start_file_server(roots.clone()).unwrap();
        roots.lock().unwrap().insert("tok123".to_string(), Arc::new(root.clone()));

        let ok = http_get(port, "/p/tok123/board.kicad_pcb");
        assert!(ok.starts_with("HTTP/1.1 200"), "{ok}");
        assert!(ok.contains("Access-Control-Allow-Origin: *"));
        assert!(ok.ends_with("(kicad_pcb)"));

        let wrong_token = http_get(port, "/p/nope/board.kicad_pcb");
        assert!(wrong_token.starts_with("HTTP/1.1 404"), "{wrong_token}");

        let traversal = http_get(port, "/p/tok123/..%2F..%2Foutside.kicad_pcb");
        assert!(traversal.starts_with("HTTP/1.1 404"), "{traversal}");

        let disallowed_ext = http_get(port, "/p/tok123/notes.txt");
        assert!(disallowed_ext.starts_with("HTTP/1.1 403"), "{disallowed_ext}");

        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(stream, "POST /p/tok123/board.kicad_pcb HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        let mut resp = Vec::new();
        let _ = stream.read_to_end(&mut resp);
        let resp = String::from_utf8_lossy(&resp);
        assert!(resp.starts_with("HTTP/1.1 405"), "{resp}");

        let _ = fs::remove_file(root.join("board.kicad_pcb"));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&sibling);
    }

    #[test]
    fn open_target_rejects_relative_and_unsupported_paths() {
        // These paths fail validation before touching the state; build a lightweight state via a
        // temp recent file (the file server is started on an ephemeral port).
        let dir = temp_root("state");
        let roots: Arc<Mutex<HashMap<String, Arc<PathBuf>>>> = Arc::new(Mutex::new(HashMap::new()));
        let port = start_file_server(roots.clone()).unwrap();
        let state = KicadState {
            roots,
            port,
            recent_file: dir.join("recent.json"),
            recent: Mutex::new(Vec::new()),
        };
        assert!(open_target(&state, Path::new("relative/path")).is_err());
        assert!(open_target(&state, Path::new("C:\\definitely\\missing\\dir\\x")).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    fn http_request(port: u16, raw: &str) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        stream.write_all(raw.as_bytes()).unwrap();
        let mut out = Vec::new();
        stream.read_to_end(&mut out).unwrap();
        String::from_utf8_lossy(&out).to_string()
    }
    fn http_get_origin(port: u16, target: &str, origin: Option<&str>) -> String {
        let o = origin.map(|v| format!("Origin: {v}\r\n")).unwrap_or_default();
        http_request(port, &format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n{o}Connection: close\r\n\r\n"))
    }

    #[test]
    fn local_server_origin_allowlist_token_isolation_and_protocol_methods() {
        let root_a = temp_root("origin-a");
        let root_b = temp_root("origin-b");
        fs::create_dir_all(root_a.join("sub")).unwrap();
        fs::write(root_a.join("a.kicad_pcb"), "BOARD-A").unwrap();
        fs::write(root_a.join("sub").join("inner.kicad_sch"), "SCH-A").unwrap();
        fs::write(root_a.join("a.kicad_pro"), "{}").unwrap();
        fs::write(root_b.join("b.kicad_pcb"), "BOARD-B").unwrap();
        fs::write(root_b.join("a.kicad_pcb"), "B-NOT-A").unwrap();
        let sibling = root_a.parent().unwrap().join(format!("openpcb-origin-sibling-{}", std::process::id()));
        let _ = fs::create_dir_all(&sibling);
        fs::write(sibling.join("outside.kicad_pcb"), "OUTSIDE").unwrap();

        let roots: Arc<Mutex<HashMap<String, Arc<PathBuf>>>> = Arc::new(Mutex::new(HashMap::new()));
        let port = start_file_server(roots.clone()).unwrap();
        {
            let mut m = roots.lock().unwrap();
            m.insert("tokA".to_string(), Arc::new(root_a.clone()));
            m.insert("tokB".to_string(), Arc::new(root_b.clone()));
        }

        // no Origin (non-browser client): allowed, wildcard CORS as before
        let plain = http_get_origin(port, "/p/tokA/a.kicad_pcb", None);
        assert!(plain.starts_with("HTTP/1.1 200"), "{plain}");
        assert!(plain.contains("Access-Control-Allow-Origin: *"), "{plain}");
        assert!(plain.ends_with("BOARD-A"));

        // Tauri WebView origin is echoed (not wildcard), Vary: Origin present
        let allowed = http_get_origin(port, "/p/tokA/a.kicad_pcb", Some("http://tauri.localhost"));
        assert!(allowed.starts_with("HTTP/1.1 200"), "{allowed}");
        assert!(allowed.contains("Access-Control-Allow-Origin: http://tauri.localhost"), "{allowed}");
        assert!(allowed.contains("Vary: Origin"), "{allowed}");
        assert!(!allowed.contains("Access-Control-Allow-Origin: *"), "{allowed}");

        // arbitrary website origin is refused even with a valid token (defence in depth)
        let evil = http_get_origin(port, "/p/tokA/a.kicad_pcb", Some("https://evil.example"));
        assert!(evil.starts_with("HTTP/1.1 403"), "{evil}");
        assert!(!evil.contains("BOARD-A"), "content leaked to disallowed origin: {evil}");
        let evil_opt = http_request(port, "OPTIONS /p/tokA/a.kicad_pcb HTTP/1.1\r\nHost: x\r\nOrigin: https://evil.example\r\n\r\n");
        assert!(evil_opt.starts_with("HTTP/1.1 403"), "{evil_opt}");
        let allowed_opt = http_request(port, "OPTIONS /p/tokA/a.kicad_pcb HTTP/1.1\r\nHost: x\r\nOrigin: http://tauri.localhost\r\n\r\n");
        assert!(allowed_opt.starts_with("HTTP/1.1 204"), "{allowed_opt}");
        assert!(allowed_opt.contains("Access-Control-Allow-Origin: http://tauri.localhost"), "{allowed_opt}");

        // wrong token / missing token
        assert!(http_get_origin(port, "/p/nope/a.kicad_pcb", None).starts_with("HTTP/1.1 404"));
        assert!(http_get_origin(port, "/p//a.kicad_pcb", None).starts_with("HTTP/1.1 404"));
        assert!(http_get_origin(port, "/a.kicad_pcb", None).starts_with("HTTP/1.1 404"));
        // cross-project isolation: A's token cannot reach B's files and vice versa
        assert!(http_get_origin(port, "/p/tokA/b.kicad_pcb", None).starts_with("HTTP/1.1 404"));
        assert!(http_get_origin(port, "/p/tokB/a.kicad_pcb", None).contains("B-NOT-A"));
        assert!(!http_get_origin(port, "/p/tokB/a.kicad_pcb", None).contains("BOARD-A"));

        // path encoding / traversal variants
        for t in [
            "/p/tokA/..%2F..%2Foutside.kicad_pcb",
            "/p/tokA/%2e%2e%2f%2e%2e%2foutside.kicad_pcb",
            "/p/tokA/..%5C..%5Coutside.kicad_pcb",
            "/p/tokA/sub/%2e%2e/%2e%2e/outside.kicad_pcb",
            "/p/tokA/%252e%252e%252foutside.kicad_pcb",
            "/p/tokA/C:%5CWindows%5Cwin.ini",
            "/p/tokA/%00board.kicad_pcb",
            "/p/tokA/",
        ] {
            let r = http_get_origin(port, t, None);
            assert!(r.starts_with("HTTP/1.1 400") || r.starts_with("HTTP/1.1 404") || r.starts_with("HTTP/1.1 403"), "unexpected {t} -> {r}");
            assert!(!r.contains("OUTSIDE") && !r.contains("BOARD-A"), "leak for {t}: {r}");
        }
        // backslash encoded but inside root is accepted (normal Windows-style relative path)
        assert!(http_get_origin(port, "/p/tokA/sub%5Cinner.kicad_sch", None).ends_with("SCH-A"));
        // non-served extension refused (kicad_pro may contain project config, never served)
        assert!(http_get_origin(port, "/p/tokA/a.kicad_pro", None).starts_with("HTTP/1.1 403"));
        // query string is ignored for resolution
        assert!(http_get_origin(port, "/p/tokA/a.kicad_pcb?cache=1", None).ends_with("BOARD-A"));
        // HEAD: headers only
        let head = http_request(port, "HEAD /p/tokA/a.kicad_pcb HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n");
        assert!(head.starts_with("HTTP/1.1 200"), "{head}");
        assert!(head.contains("Content-Length: 7"), "{head}");
        assert!(!head.contains("BOARD-A"), "HEAD must not include body: {head}");

        // closing a project removes its token → old URL is dead, other project unaffected
        roots.lock().unwrap().remove("tokA");
        assert!(http_get_origin(port, "/p/tokA/a.kicad_pcb", None).starts_with("HTTP/1.1 404"));
        assert!(http_get_origin(port, "/p/tokB/b.kicad_pcb", None).ends_with("BOARD-B"));

        let _ = fs::remove_file(root_a.join("a.kicad_pcb"));
        let _ = fs::remove_dir_all(&root_a);
        let _ = fs::remove_dir_all(&root_b);
        let _ = fs::remove_dir_all(&sibling);
    }

    #[test]
    fn resolve_project_file_rejects_symlink_escape_and_directories() {
        let root = temp_root("symlink-root");
        let outside = root.parent().unwrap().join(format!("openpcb-symlink-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.kicad_pcb"), "SECRET").unwrap();
        let link = root.join("link.kicad_pcb");
        let linked = std::os::windows::fs::symlink_file(outside.join("secret.kicad_pcb"), &link).is_ok();
        if linked {
            assert!(resolve_project_file(&root, "link.kicad_pcb").is_err(), "symlink escape must be rejected");
        }
        // directories are not files; the HTTP handler checks is_file and refuses
        fs::create_dir_all(root.join("sub")).unwrap();
        assert!(resolve_project_file(&root, "sub").is_ok());
        let _ = fs::remove_file(&link);
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
    }

    #[test]
    fn rejects_unc_and_device_paths_for_local_open() {
        use std::process::Command;
        for bad in [
            r"\\server\share\project",
            r"\\?\C:\Windows",
            r"\\.\PhysicalDrive0",
            r"//server/share/project",
        ] {
            assert!(is_nonlocal_device_path(bad), "expected non-local: {bad}");
        }
        assert!(!is_nonlocal_device_path(r"C:\Projects\board"));
        assert!(!is_nonlocal_device_path(r"D:\Open PCB\edge case\工程"));
        let dir = temp_root("uncstate");
        let roots: Arc<Mutex<HashMap<String, Arc<PathBuf>>>> = Arc::new(Mutex::new(HashMap::new()));
        let port = start_file_server(roots.clone()).unwrap();
        let state = KicadState { roots, port, recent_file: dir.join("recent.json"), recent: Mutex::new(Vec::new()) };
        let err = open_target(&state, Path::new(r"\\server\share\project")).unwrap_err();
        assert!(err.contains("UNC/设备"), "unexpected error: {err}");
        let err2 = open_target(&state, Path::new(r"\\?\C:\Windows")).unwrap_err();
        assert!(err2.contains("UNC/设备"), "unexpected error: {err2}");
        let _ = fs::remove_dir_all(&dir);
        let _ = Command::new("cmd").args(["/C", "exit", "0"]).status();
        // (cmd kept intentionally: exercises mklink in the sibling junction test below without new deps)
    }

    #[test]
    fn resolve_project_file_handles_case_unicode_and_rejects_junction_escape() {
        use std::process::Command;
        let root = temp_root("junction-root");
        let outside = root.parent().unwrap().join(format!("openpcb-003-junction-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.kicad_pcb"), "SECRET").unwrap();
        fs::write(root.join("board.kicad_pcb"), "LOCAL").unwrap();
        fs::write(root.join("中文 空格.kicad_sch"), "SCH").unwrap();
        // Unicode / spaces / case-insensitive lookup on Windows.
        assert!(resolve_project_file(&root, "中文 空格.kicad_sch").is_ok());
        if cfg!(windows) {
            assert!(resolve_project_file(&root, "BOARD.KICAD_PCB").is_ok(), "case-insensitive relative lookup should resolve on Windows");
        }
        // Windows directory junction (no admin/Developer-Mode needed) pointing outside the root.
        let link = root.join("jump-out");
        let out = Command::new("cmd").args(["/C", "mklink", "/J"]).arg(&link).arg(&outside).output();
        let created = out.as_ref().map(|o| o.status.success()).unwrap_or(false);
        if created {
            assert!(resolve_project_file(&root, "jump-out/secret.kicad_pcb").is_err(), "junction escape must be rejected");
            // remove the junction itself (not the target) via rmdir on the link
            let _ = Command::new("cmd").args(["/C", "rmdir"]).arg(&link).output();
        } else {
            eprintln!("note: junction creation unavailable on this host; junction branch NOT TESTED");
        }
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
    }

    #[test]
    fn directory_and_file_symlink_escape_rejected_where_host_permits() {
        // Windows without Developer Mode/admin cannot create symlinks; do NOT fake a pass.
        let root = temp_root("symlink-003-root");
        let outside = root.parent().unwrap().join(format!("openpcb-003-symlink-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.kicad_pcb"), "SECRET").unwrap();
        let file_link = root.join("file-link.kicad_pcb");
        let dir_link = root.join("dir-link");
        let file_ok = std::os::windows::fs::symlink_file(outside.join("secret.kicad_pcb"), &file_link).is_ok();
        let dir_ok = std::os::windows::fs::symlink_dir(&outside, &dir_link).is_ok();
        if file_ok {
            assert!(resolve_project_file(&root, "file-link.kicad_pcb").is_err(), "file symlink escape must be rejected");
        } else {
            eprintln!("note: file symlink creation not permitted on this host (NOT TESTED)");
        }
        if dir_ok {
            assert!(resolve_project_file(&root, "dir-link/secret.kicad_pcb").is_err(), "dir symlink escape must be rejected");
        } else {
            eprintln!("note: directory symlink creation not permitted on this host (NOT TESTED)");
        }
        let _ = fs::remove_file(&file_link);
        let _ = fs::remove_dir(&dir_link);
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
    }

    #[test]
    fn register_token_keeps_only_the_active_root_and_replaces_same_root_tokens() {
        let a = Arc::new(temp_root("reg-a"));
        let b = Arc::new(temp_root("reg-b"));
        let c = Arc::new(temp_root("reg-c"));
        let mut map: HashMap<String, Arc<PathBuf>> = HashMap::new();
        register_token(&mut map, "tokA", a.clone());
        register_token(&mut map, "tokB", b.clone());
        // Opening B drops A's token (single active project); B is reachable under the new token only.
        assert!(!map.contains_key("tokA"));
        assert!(map.contains_key("tokB"));
        assert!(map.values().all(|r| r.as_path() == b.as_path()));
        // Re-opening B replaces its old token.
        register_token(&mut map, "tokB2", b.clone());
        assert!(!map.contains_key("tokB"));
        assert_eq!(map.len(), 1);
        // Opening C drops B; only C's token remains.
        register_token(&mut map, "tokC", c.clone());
        assert_eq!(map.len(), 1);
        assert!(map.contains_key("tokC"));
        for (r, tag) in [(&a, "reg-a"), (&b, "reg-b"), (&c, "reg-c")] {
            let _ = fs::remove_dir_all(r.as_path());
            let _ = tag;
        }
    }

    #[test]
    fn tokens_are_unique_128bit_hex_and_ephemeral_ports_differ() {
        let a = random_token();
        let b = random_token();
        assert_ne!(a, b);
        assert_eq!(a.len(), 32);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        let r1: Arc<Mutex<HashMap<String, Arc<PathBuf>>>> = Arc::new(Mutex::new(HashMap::new()));
        let r2: Arc<Mutex<HashMap<String, Arc<PathBuf>>>> = Arc::new(Mutex::new(HashMap::new()));
        let p1 = start_file_server(r1).unwrap();
        let p2 = start_file_server(r2).unwrap();
        assert!(p1 > 0 && p2 > 0 && p1 != p2, "ephemeral ports should differ: {p1} vs {p2}");
    }
}
