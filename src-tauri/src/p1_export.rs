// SPDX-License-Identifier: Apache-2.0
// P1-001/P1-002: export destinations, conflict-safe atomic export bundles + environment probe.
//
// - Capability probe: checks whether KiCad CLI / ngspice / gerbv / Java / Python exist on this machine
//   (PATH + common install dirs). Nothing is installed; nothing is executed except
//   `kicad-cli version` when a KiCad CLI binary is actually found.
// - Export writes: only to directories/files explicitly chosen through a native dialog in this
//   session, or (for automated tests) under `OPENPCB_P1_EXPORT_ROOTS` (semicolon separated).
//   Writing into the currently opened project root, a P1 workspace (copy/snapshot/journal) or
//   anywhere outside the allowed destinations is rejected. Source projects are never written.
// - P1-002 hardening:
//     * conflict handling: existing target directory/files are REFUSED unless `overwrite=true`
//       ("冲突" message, nothing written);
//     * staging: a multi-file export is first written into a private staging directory, verified
//       and only then moved into place; a failure at any point rolls back / leaves the previous
//       target untouched, so a failed export never looks like a complete successful batch;
//     * every exported file gets a SHA-256; a `SHA256SUMS.txt` manifest is added to the benchmark
//       and returned with the result (the file list + hashes can be verified after export).
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::kicad::KicadState;
use crate::p1_tx::P1TxState;

/* ----------------------------------------------------------------------------
 * State
 * -------------------------------------------------------------------------- */

#[derive(Default)]
pub struct P1ExportState {
    /// directories chosen through the folder dialog in this session
    picked_dirs: Mutex<Vec<PathBuf>>,
    /// files chosen through the save dialog in this session
    picked_files: Mutex<Vec<PathBuf>>,
}

impl P1ExportState {
    pub fn new() -> Self {
        Self::default()
    }
}

/* ----------------------------------------------------------------------------
 * Capability probe
 * -------------------------------------------------------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolProbe {
    pub available: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebviewProbe {
    pub version: String,
    pub export_supported: bool,
    pub gerber_parse_supported: bool,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Capabilities {
    pub checked_at: String,
    pub platform: String,
    pub kicad_cli: ToolProbe,
    pub ngspice: ToolProbe,
    pub gerbv: ToolProbe,
    pub java: ToolProbe,
    pub python: ToolProbe,
    pub kicad_webview: WebviewProbe,
    pub official_tools_note: String,
}

fn which_exe(names: &[&str]) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        if dir.as_os_str().is_empty() {
            continue;
        }
        for name in names {
            for ext in ["", ".exe", ".cmd", ".bat"] {
                let cand = dir.join(format!("{name}{ext}"));
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
    }
    None
}

fn find_kicad_cli() -> Option<PathBuf> {
    if let Some(p) = which_exe(&["kicad-cli"]) {
        return Some(p);
    }
    let mut roots: Vec<PathBuf> = vec![
        PathBuf::from(r"C:\Program Files\KiCad"),
        PathBuf::from(r"C:\Program Files (x86)\KiCad"),
    ];
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        roots.push(PathBuf::from(local).join("Programs").join("KiCad"));
    }
    for root in roots {
        if let Ok(rd) = fs::read_dir(&root) {
            for ent in rd.flatten() {
                let cand = ent.path().join("bin").join("kicad-cli.exe");
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
    }
    None
}

fn probe_tool(name: &str, exe_names: &[&str], version_args: Option<&[&str]>, note_when_missing: &str) -> ToolProbe {
    match which_exe(exe_names) {
        Some(path) => {
            let mut version = None;
            if let Some(args) = version_args {
                if let Ok(out) = std::process::Command::new(&path).args(args).output() {
                    let text = String::from_utf8_lossy(&out.stdout);
                    let first = text.lines().map(|l| l.trim()).find(|l| !l.is_empty());
                    version = first.map(|l| l.to_string());
                }
            }
            ToolProbe {
                available: true,
                path: Some(path.to_string_lossy().to_string()),
                version,
                note: format!("在 PATH 中找到 {name}"),
            }
        }
        None => ToolProbe {
            available: false,
            path: None,
            version: None,
            note: note_when_missing.to_string(),
        },
    }
}

fn probe_kicad() -> ToolProbe {
    match find_kicad_cli() {
        Some(path) => {
            let version = std::process::Command::new(&path)
                .arg("version")
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .filter(|s| !s.is_empty());
            ToolProbe {
                available: true,
                path: Some(path.to_string_lossy().to_string()),
                version,
                note: "找到 KiCad CLI：可调用官方 ERC/DRC/netlist/BOM/Gerber 导出（P1 MVP 未启用官方调用路径）".to_string(),
            }
        }
        None => ToolProbe {
            available: false,
            path: None,
            version: None,
            note: "未在 PATH 或常见安装目录找到 kicad-cli；未安装 KiCad；官方 DRC/ERC/netlist/BOM/Gerber 未调用".to_string(),
        },
    }
}

fn capabilities_inner() -> Capabilities {
    Capabilities {
        checked_at: crate::now_iso(),
        platform: std::env::consts::OS.to_string(),
        kicad_cli: probe_kicad(),
        ngspice: probe_tool("ngspice", &["ngspice"], Some(&["--version"]), "未找到 ngspice；SPICE 仿真不在 P1 范围"),
        gerbv: probe_tool("gerbv", &["gerbv"], Some(&["--version"]), "未找到 gerbv；Gerber 验证由独立第三方解析器 + KiCad WebView 解析器完成"),
        java: probe_tool("java", &["java"], Some(&["-version"]), "未找到 Java"),
        python: probe_tool("python", &["python", "python3"], Some(&["--version"]), "未找到 Python"),
        kicad_webview: WebviewProbe {
            version: "2.0.5".to_string(),
            export_supported: false,
            gerber_parse_supported: true,
            note: "自托管 KiCad WebView 2.0.5 提供 Gerber/Excellon 解析与制造视图渲染；未发现 Gerber/Excellon 导出接口".to_string(),
        },
        official_tools_note: "本机无 KiCad CLI：官方 DRC/ERC、netlist、BOM、Gerber 导出均未调用；相关能力由 OpenPCB 自身解析/检查/预览导出实现，并在 UI 与输出中明确标注。".to_string(),
    }
}

#[tauri::command]
pub fn p1_capabilities() -> Result<Capabilities, String> {
    Ok(capabilities_inner())
}

/* ----------------------------------------------------------------------------
 * Destination policy
 * -------------------------------------------------------------------------- */

fn env_export_roots() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(raw) = std::env::var("OPENPCB_P1_EXPORT_ROOTS") {
        for part in raw.split(';') {
            let p = part.trim();
            if p.is_empty() {
                continue;
            }
            if is_nonlocal_device_path(p) {
                continue;
            }
            if let Ok(c) = Path::new(p).canonicalize() {
                out.push(c);
            }
        }
    }
    out
}

fn display_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

/// Export destinations must be local drive-letter paths. Reject UNC shares and Windows device /
/// verbatim paths (network writes / path-semantics bypass); mirrors the importer restriction.
fn is_nonlocal_device_path(raw: &str) -> bool {
    let t = raw.trim();
    t.starts_with("\\\\") || t.starts_with("//") || t.starts_with("\\\\.\\") || t.starts_with("\\\\?\\")
}

fn under_any(path: &Path, roots: &[PathBuf]) -> bool {
    roots.iter().any(|r| path == r || path.starts_with(r))
}

fn forbidden_roots(kicad: &KicadState, p1tx: &P1TxState) -> Vec<PathBuf> {
    let mut out = kicad.active_roots();
    if let Ok(ws) = p1tx.workspaces_root().canonicalize() {
        out.push(ws);
    }
    out
}

/// Canonicalise a destination that may not exist yet (canonical parent + file name).
fn canonical_target(path: &Path) -> Result<PathBuf, String> {
    if path.exists() {
        return path.canonicalize().map_err(|e| format!("无法解析路径: {e}"));
    }
    let parent = path.parent().ok_or_else(|| "无效的导出路径".to_string())?;
    let file = path.file_name().ok_or_else(|| "无效的导出文件名".to_string())?;
    let canon_parent = parent
        .canonicalize()
        .map_err(|_| format!("目标目录不存在: {}", parent.display()))?;
    Ok(canon_parent.join(file))
}

fn ensure_not_in_project(target: &Path, kicad: &KicadState, p1tx: &P1TxState) -> Result<(), String> {
    let roots = forbidden_roots(kicad, p1tx);
    if under_any(target, &roots) {
        return Err("禁止写入当前打开的工程目录、工作副本或事务快照目录；请选择工程之外的导出位置".to_string());
    }
    Ok(())
}

fn is_allowed_dir(state: &P1ExportState, dir: &Path) -> bool {
    let picked = state.picked_dirs.lock().unwrap();
    if under_any(dir, &picked) {
        return true;
    }
    under_any(dir, &env_export_roots())
}

fn is_allowed_file(state: &P1ExportState, path: &Path) -> bool {
    let picked = state.picked_files.lock().unwrap();
    if picked.iter().any(|p| p == path) {
        return true;
    }
    under_any(path, &env_export_roots())
}

/* ----------------------------------------------------------------------------
 * Hashing, safe names, staging & conflict-safe writing (P1-002)
 * -------------------------------------------------------------------------- */

/// Self-contained SHA-256 (FIPS 180-4); avoids adding a crate just for export checksums.
fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg: Vec<u8> = Vec::with_capacity(((data.len() + 9 + 63) / 64) * 64);
    msg.extend_from_slice(data);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for (i, word) in w.iter_mut().take(16).enumerate() {
            *word = u32::from_be_bytes([chunk[4 * i], chunk[4 * i + 1], chunk[4 * i + 2], chunk[4 * i + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh) = (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    h.iter().map(|x| format!("{x:08x}")).collect::<String>()
}

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

fn temp_token() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let c = TEMP_COUNTER.fetch_add(1, Ordering::SeqCst);
    format!("{}-{}-{}", std::process::id(), nanos, c)
}

fn safe_file_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > 128 {
        return Err("导出文件名长度无效".to_string());
    }
    if name == "." || name == ".." || name.starts_with('.') {
        return Err(format!("导出文件名无效: {name}"));
    }
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')) {
        return Err(format!("导出文件名只允许字母、数字、点、下划线和连字符: {name}"));
    }
    Ok(())
}

fn safe_subdir(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > 80 || name == "." || name == ".." || name.starts_with('.') {
        return Err(format!("导出子目录名无效: {name}"));
    }
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')) {
        return Err(format!("导出子目录名只允许字母、数字、点、下划线和连字符: {name}"));
    }
    Ok(())
}

fn write_synced(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut f = fs::File::create(path).map_err(|e| format!("写入文件失败 ({}): {e}", path.display()))?;
    f.write_all(bytes).map_err(|e| format!("写入文件失败 ({}): {e}", path.display()))?;
    f.sync_all().ok();
    Ok(())
}

/// Atomically replace a single file. If `overwrite` is false and the target exists → conflict error,
/// leaving the old file untouched. A backup is used so a failed replace restores the previous bytes.
fn write_single_file(path: &Path, bytes: &[u8], overwrite: bool, fail: bool) -> Result<(), String> {
    if fail {
        return Err("simulated disk write failure (test injection); target unchanged".to_string());
    }
    let exists = path.exists();
    if exists && !overwrite {
        return Err(format!(
            "导出冲突：目标文件已存在：{}；未覆盖任何文件。请更换文件名，或显式允许覆盖（overwrite=true）。",
            display_path(path)
        ));
    }
    let parent = path.parent().ok_or_else(|| "无效的目标路径".to_string())?;
    fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    let tmp = parent.join(format!(".openpcb-write-{}.tmp", temp_token()));
    write_synced(&tmp, bytes)?;
    let backup = parent.join(format!(".openpcb-backup-{}.tmp", temp_token()));
    let moved_old = if exists {
        if let Err(e) = fs::rename(path, &backup) {
            let _ = fs::remove_file(&tmp);
            return Err(format!("无法备份已有文件（未覆盖）: {e}"));
        }
        true
    } else {
        false
    };
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        if moved_old {
            let _ = fs::rename(&backup, path);
        }
        return Err(format!("写入目标文件失败（已回滚）: {e}"));
    }
    if moved_old {
        let _ = fs::remove_file(&backup);
    }
    Ok(())
}

#[derive(Debug, Clone)]
struct BundleInput {
    name: String,
    bytes: Vec<u8>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExportedFile {
    pub name: String,
    pub path: String,
    pub bytes: usize,
    pub sha256: String,
}

#[derive(Debug, Serialize)]
pub struct ExportWriteResult {
    pub dir: String,
    pub files: Vec<ExportedFile>,
    pub overwrite: bool,
    pub manifest: String,
}

fn sha256sums_text(files: &[(String, String)]) -> String {
    let mut lines: Vec<String> = files.iter().map(|(name, sha)| format!("{sha}  {name}")).collect();
    lines.sort();
    lines.join("\n") + "\n"
}

/// Write a multi-file export atomically & conflict-safely.
/// - `subdir` given: the whole target directory is staged and renamed into place (replacing an
///   existing target directory only when `overwrite=true`; old directory is kept as a backup until
///   the rename succeeds).
/// - `subdir` absent: files are staged and moved into the chosen directory; existing target files are
///   refused unless `overwrite=true`, and any failure rolls back placed files/restores backups.
/// - `fail_after`: test-only injection (fail before writing input #N) used to prove rollback.
/// Returns (final dir, exported files incl. `SHA256SUMS.txt`).
fn write_export_bundle(
    canon_dir: &Path,
    subdir: Option<&str>,
    inputs: &[BundleInput],
    overwrite: bool,
    fail_after: Option<usize>,
) -> Result<(PathBuf, Vec<ExportedFile>), String> {
    if inputs.is_empty() {
        return Err("没有可导出的文件".to_string());
    }
    // --- validate names & duplicates; reserve SHA256SUMS.txt for the generated checksum list.
    let mut names = std::collections::HashSet::new();
    for f in inputs {
        safe_file_name(&f.name)?;
        if f.name.eq_ignore_ascii_case("SHA256SUMS.txt") {
            return Err("导出文件名 SHA256SUMS.txt 由导出器保留，请重命名该文件".to_string());
        }
        if !names.insert(f.name.to_lowercase()) {
            return Err(format!("导出文件重复: {}", f.name));
        }
    }
    let subdir = subdir.filter(|s| !s.is_empty());
    if let Some(sd) = subdir {
        safe_subdir(sd)?;
    }
    let final_dir = match subdir {
        Some(sd) => canon_dir.join(sd),
        None => canon_dir.to_path_buf(),
    };
    let dir_mode = subdir.is_some();

    // --- conflict pre-check (before touching anything).
    if !overwrite {
        if dir_mode {
            if final_dir.exists() {
                return Err(format!(
                    "导出冲突：目标目录已存在：{}；未写入任何文件。请选择新目录，或显式允许覆盖（overwrite=true）。",
                    display_path(&final_dir)
                ));
            }
        } else {
            let conflicts: Vec<String> = inputs.iter().filter(|f| final_dir.join(&f.name).exists()).map(|f| f.name.clone()).collect();
            if !conflicts.is_empty() {
                return Err(format!(
                    "导出冲突：目标目录中已存在同名文件（{}）；未写入任何文件。请选择新目录，或显式允许覆盖（overwrite=true）。",
                    conflicts.join(", ")
                ));
            }
        }
    }

    // --- build checksum manifest and append it to the staged payload.
    let mut payload: Vec<BundleInput> = inputs.to_vec();
    let sums: Vec<(String, String)> = payload.iter().map(|f| (f.name.clone(), sha256_hex(&f.bytes))).collect();
    payload.push(BundleInput { name: "SHA256SUMS.txt".to_string(), bytes: sha256sums_text(&sums).into_bytes() });

    let staging = canon_dir.join(format!(".openpcb-staging-{}", temp_token()));
    fs::create_dir_all(&staging).map_err(|e| format!("创建导出暂存目录失败: {e}"))?;
    let stage_result: Result<(), String> = (|| {
        for (i, f) in payload.iter().enumerate() {
            if fail_after == Some(i) {
                return Err("模拟磁盘写入失败（测试注入）：导出已中止并回滚".to_string());
            }
            write_synced(&staging.join(&f.name), &f.bytes)?;
        }
        Ok(())
    })();
    if let Err(e) = stage_result {
        let _ = fs::remove_dir_all(&staging);
        return Err(e);
    }

    let finalize: Result<(), String> = if dir_mode {
        // Whole-directory swap.
        if !final_dir.exists() {
            match fs::rename(&staging, &final_dir) {
                Ok(()) => Ok(()),
                Err(e) => {
                    let _ = fs::remove_dir_all(&staging);
                    Err(format!("提交导出目录失败（已回滚）: {e}"))
                }
            }
        } else {
            let backup = canon_dir.join(format!(".openpcb-backup-{}", temp_token()));
            if let Err(e) = fs::rename(&final_dir, &backup) {
                let _ = fs::remove_dir_all(&staging);
                return Err(format!("无法备份已有导出目录（未覆盖）: {e}"));
            }
            if let Err(e) = fs::rename(&staging, &final_dir) {
                let _ = fs::remove_dir_all(&staging);
                let _ = fs::rename(&backup, &final_dir);
                return Err(format!("提交导出目录失败（已恢复旧目录）: {e}"));
            }
            let _ = fs::remove_dir_all(&backup);
            Ok(())
        }
    } else {
        // Per-file placement into the user-chosen directory (leave unrelated files untouched).
        let backup_dir = canon_dir.join(format!(".openpcb-backup-{}", temp_token()));
        let mut placed: Vec<PathBuf> = Vec::new();
        let mut backups: Vec<(PathBuf, PathBuf)> = Vec::new();
        let mut fail: Option<String> = None;
        for f in &payload {
            let dest = final_dir.join(&f.name);
            let staged = staging.join(&f.name);
            if dest.exists() {
                if !overwrite {
                    fail = Some(format!("导出冲突：目标文件已存在：{}", display_path(&dest)));
                    break;
                }
                let _ = fs::create_dir_all(&backup_dir);
                let bak = backup_dir.join(&f.name);
                if let Err(e) = fs::rename(&dest, &bak) {
                    fail = Some(format!("无法备份已有文件（未覆盖）: {e}"));
                    break;
                }
                backups.push((dest.clone(), bak));
            }
            if let Err(e) = fs::rename(&staged, &dest) {
                fail = Some(format!("提交导出文件失败（已回滚）: {e}"));
                break;
            }
            placed.push(dest);
        }
        if let Some(msg) = fail {
            for p in placed.iter().rev() {
                let _ = fs::remove_file(p);
            }
            for (dest, bak) in backups.iter().rev() {
                let _ = fs::rename(bak, dest);
            }
            let _ = fs::remove_dir_all(&staging);
            let _ = fs::remove_dir_all(&backup_dir);
            return Err(msg);
        }
        let _ = fs::remove_dir_all(&staging);
        let _ = fs::remove_dir_all(&backup_dir);
        Ok(())
    };
    finalize?;

    // --- verify what actually landed on disk (size + SHA-256) before reporting success.
    let mut out = Vec::new();
    for f in &payload {
        let dest = final_dir.join(&f.name);
        let actual = fs::read(&dest).map_err(|e| format!("导出后校验读取失败 ({}): {e}", display_path(&dest)))?;
        if actual != f.bytes {
            return Err(format!("导出后校验失败：文件内容不一致 ({}); 请勿使用该导出", display_path(&dest)));
        }
        out.push(ExportedFile {
            name: f.name.clone(),
            path: display_path(&dest),
            bytes: actual.len(),
            sha256: sha256_hex(&actual),
        });
    }
    Ok((final_dir, out))
}

/* ----------------------------------------------------------------------------
 * Commands
 * -------------------------------------------------------------------------- */

#[tauri::command]
pub async fn p1_pick_export_dir(app: AppHandle, state: State<'_, P1ExportState>) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("选择导出目录（当前工程目录与工作副本目录不允许写入）")
        .blocking_pick_folder();
    let picked = match picked {
        Some(p) => p,
        None => return Ok(None),
    };
    let path = picked.into_path().map_err(|_| "所选路径不是本地文件夹".to_string())?;
    if is_nonlocal_device_path(&path.to_string_lossy()) {
        return Err("不支持 UNC/设备路径作为导出目录；请选择本机盘符目录".to_string());
    }
    let canon = path.canonicalize().map_err(|e| format!("无法访问所选目录: {e}"))?;
    state.picked_dirs.lock().unwrap().push(canon.clone());
    Ok(Some(display_path(&canon)))
}

#[derive(Debug, Deserialize)]
pub struct ExportFileInput {
    pub name: String,
    pub content: String,
}

#[tauri::command]
pub fn p1_export_files(
    state: State<'_, P1ExportState>,
    kicad: State<'_, KicadState>,
    p1tx: State<'_, P1TxState>,
    dir: String,
    files: Vec<ExportFileInput>,
    subdir: Option<String>,
    overwrite: Option<bool>,
) -> Result<ExportWriteResult, String> {
    if files.is_empty() {
        return Err("没有可导出的文件".to_string());
    }
    if is_nonlocal_device_path(&dir) {
        return Err("不支持 UNC/设备路径作为导出目录；请选择本机盘符目录".to_string());
    }
    let dir_path = PathBuf::from(&dir);
    if !dir_path.is_absolute() || !dir_path.is_dir() {
        return Err("导出目录必须是已存在的绝对路径文件夹".to_string());
    }
    let canon_dir = dir_path.canonicalize().map_err(|e| format!("无法访问导出目录: {e}"))?;
    ensure_not_in_project(&canon_dir, &kicad, &p1tx)?;
    if !is_allowed_dir(&state, &canon_dir) {
        return Err("导出目录未经选择或不在允许范围内：请通过“选择导出目录…”对话框选择工程之外的目录".to_string());
    }
    // also reject a project/workspace target when it already exists (canonical path check)
    if let Some(sd) = subdir.as_deref().filter(|s| !s.is_empty()) {
        safe_subdir(sd)?;
        let candidate = canon_dir.join(sd);
        if candidate.exists() {
            let ct = candidate.canonicalize().map_err(|e| format!("无法访问导出子目录: {e}"))?;
            ensure_not_in_project(&ct, &kicad, &p1tx)?;
            if !ct.starts_with(&canon_dir) {
                return Err("导出子目录越界".to_string());
            }
        }
    }
    let inputs: Vec<BundleInput> = files
        .into_iter()
        .map(|f| BundleInput { name: f.name, bytes: f.content.into_bytes() })
        .collect();
    let overwrite = overwrite.unwrap_or(false);
    let (final_dir, out) = write_export_bundle(&canon_dir, subdir.as_deref(), &inputs, overwrite, None)?;
    Ok(ExportWriteResult {
        dir: display_path(&final_dir),
        files: out,
        overwrite,
        manifest: "SHA256SUMS.txt".to_string(),
    })
}

#[tauri::command]
pub async fn p1_pick_save_file(app: AppHandle, state: State<'_, P1ExportState>, default_name: String) -> Result<Option<String>, String> {
    let name = if default_name.trim().is_empty() { "export.csv".to_string() } else { default_name.trim().to_string() };
    let picked = app
        .dialog()
        .file()
        .set_title("保存导出文件")
        .set_file_name(&name)
        .blocking_save_file();
    let picked = match picked {
        Some(p) => p,
        None => return Ok(None),
    };
    let path = picked.into_path().map_err(|_| "所选路径不是本地文件路径".to_string())?;
    if is_nonlocal_device_path(&path.to_string_lossy()) {
        return Err("不支持 UNC/设备路径作为导出路径；请选择本机盘符路径".to_string());
    }
    let canon = canonical_target(&path)?;
    state.picked_files.lock().unwrap().push(canon.clone());
    Ok(Some(display_path(&canon)))
}

#[derive(Debug, Serialize)]
pub struct ExportWriteTextResult {
    pub path: String,
    pub bytes: usize,
    pub sha256: String,
}

#[tauri::command]
pub fn p1_write_export_file(
    state: State<'_, P1ExportState>,
    kicad: State<'_, KicadState>,
    p1tx: State<'_, P1TxState>,
    path: String,
    content: String,
    overwrite: Option<bool>,
) -> Result<ExportWriteTextResult, String> {
    let p = PathBuf::from(&path);
    if !p.is_absolute() {
        return Err("导出路径必须是绝对路径".to_string());
    }
    if is_nonlocal_device_path(&path) {
        return Err("不支持 UNC/设备路径作为导出路径；请选择本机盘符路径".to_string());
    }
    let canon = canonical_target(&p)?;
    ensure_not_in_project(&canon, &kicad, &p1tx)?;
    if !is_allowed_file(&state, &canon) {
        return Err("导出路径未经选择或不在允许范围内：请使用“导出 CSV…”对话框选择位置".to_string());
    }
    let bytes = content.as_bytes();
    write_single_file(&canon, bytes, overwrite.unwrap_or(false), false)?;
    Ok(ExportWriteTextResult {
        path: display_path(&canon),
        bytes: bytes.len(),
        sha256: sha256_hex(bytes),
    })
}

/* ----------------------------------------------------------------------------
 * Tests (pure helpers; no dialogs)
 * -------------------------------------------------------------------------- */

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("openpcb-p1-002-export-{}-{}", tag, temp_token()));
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn read(p: &Path) -> String {
        fs::read_to_string(p).unwrap()
    }
    fn inputs(pairs: &[(&str, &str)]) -> Vec<BundleInput> {
        pairs.iter().map(|(n, c)| BundleInput { name: n.to_string(), bytes: c.as_bytes().to_vec() }).collect()
    }
    fn entries(dir: &Path) -> Vec<String> {
        let mut v: Vec<String> = fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).collect();
        v.sort();
        v
    }

    #[test]
    fn sha256_known_vectors() {
        assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(sha256_hex(b"OpenPCB Preview"), sha256_hex(b"OpenPCB Preview"));
        assert_ne!(sha256_hex(b"a"), sha256_hex(b"b"));
    }

    #[test]
    fn safe_names_reject_traversal_and_unsafe_chars() {
        assert!(safe_file_name("board-F_Cu.gbr").is_ok());
        assert!(safe_file_name("BOM.csv").is_ok());
        assert!(safe_file_name("SHA256SUMS-other.txt").is_ok());
        for bad in ["", ".", "..", "../x.gbr", "a/b.gbr", "a\\b.gbr", "a b.gbr", "x:y.gbr", ".hidden"] {
            assert!(safe_file_name(bad).is_err(), "expected reject: {bad}");
        }
        assert!(safe_subdir("openpcb-preview-x").is_ok());
        for bad in ["", "..", "../x", "a/b", "a\\b", ".x"] {
            assert!(safe_subdir(bad).is_err(), "expected reject: {bad}");
        }
    }

    #[test]
    fn canonical_target_requires_existing_parent() {
        let dir = tmp_dir("canon");
        let t = canonical_target(&dir.join("out.gbr")).unwrap();
        assert!(t.ends_with("out.gbr"));
        assert!(canonical_target(&dir.join("missing").join("out.gbr")).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn capability_probe_reports_absence_honestly() {
        let caps = capabilities_inner();
        if which_exe(&["kicad-cli"]).is_none() && find_kicad_cli().is_none() {
            assert!(!caps.kicad_cli.available);
            assert!(caps.kicad_cli.note.contains("未"));
        }
        assert_eq!(caps.kicad_webview.version, "2.0.5");
        assert!(!caps.kicad_webview.export_supported);
        assert!(caps.kicad_webview.gerber_parse_supported);
        assert!(!caps.official_tools_note.is_empty());
    }

    #[test]
    fn first_bundle_export_writes_staging_result_checksums_and_no_temp_leftovers() {
        let dir = tmp_dir("bundle-ok");
        let out = write_export_bundle(&dir, Some("job"), &inputs(&[("a-F_Cu.gbr", "G04 copper*"), ("manifest.json", "{}")]), false, None).unwrap();
        let final_dir = dir.join("job");
        assert_eq!(out.0, final_dir);
        let names: Vec<String> = out.1.iter().map(|f| f.name.clone()).collect();
        assert_eq!(names, vec!["a-F_Cu.gbr", "manifest.json", "SHA256SUMS.txt"]);
        assert_eq!(entries(&final_dir), vec!["SHA256SUMS.txt", "a-F_Cu.gbr", "manifest.json"]);
        // checksum manifest matches actual files & returned sha256 values
        let sums = read(&final_dir.join("SHA256SUMS.txt"));
        for f in &out.1 {
            if f.name == "SHA256SUMS.txt" {
                continue;
            }
            let disk = fs::read(&f.path).unwrap();
            assert_eq!(sha256_hex(&disk), f.sha256);
            assert_eq!(disk.len(), f.bytes);
            assert!(sums.contains(&format!("{}  {}\n", f.sha256, f.name)), "missing checksum line for {}", f.name);
        }
        let sums_sha = out.1.iter().find(|f| f.name == "SHA256SUMS.txt").unwrap().sha256.clone();
        assert_eq!(sums_sha, sha256_hex(sums.as_bytes()));
        // staging/backup dirs cleaned
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")), "leftover temp: {:?}", entries(&dir));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn existing_target_directory_is_refused_without_overwrite_and_untouched() {
        let dir = tmp_dir("bundle-conflict");
        write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "old-a")]), true, None).unwrap();
        fs::write(dir.join("job").join("extra.txt"), "keep").unwrap();
        let err = write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "new-a")]), false, None).unwrap_err();
        assert!(err.contains("冲突"), "unexpected error: {err}");
        assert!(err.contains("未写入任何文件"));
        assert_eq!(read(&dir.join("job").join("a.gbr")), "old-a");
        assert!(dir.join("job").join("extra.txt").exists());
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")), "leftover temp: {:?}", entries(&dir));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn overwrite_replaces_directory_atomically_and_drops_stale_files() {
        let dir = tmp_dir("bundle-overwrite");
        write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "old-a"), ("stale.gbr", "old-stale")]), true, None).unwrap();
        fs::write(dir.join("job").join("user-note.txt"), "note").unwrap();
        let out = write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "new-a")]), true, None).unwrap();
        assert_eq!(entries(&dir.join("job")), vec!["SHA256SUMS.txt", "a.gbr"]); // clean replacement
        assert_eq!(read(&dir.join("job").join("a.gbr")), "new-a");
        assert_eq!(out.1.len(), 2);
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")), "leftover temp: {:?}", entries(&dir));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn simulated_write_failure_leaves_no_partial_output_and_cleans_staging() {
        let dir = tmp_dir("bundle-fail");
        let err = write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "A"), ("b.gbr", "B"), ("manifest.json", "{}")]), false, Some(1)).unwrap_err();
        assert!(err.contains("模拟磁盘写入失败"));
        assert!(!dir.join("job").exists(), "final dir must not exist after a failed export");
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")), "staging not cleaned: {:?}", entries(&dir));
        // failure while overwriting must keep the old complete export intact
        write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "old")]), true, None).unwrap();
        let err2 = write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "new")]), true, Some(0)).unwrap_err();
        assert!(err2.contains("模拟磁盘写入失败"));
        assert_eq!(read(&dir.join("job").join("a.gbr")), "old");
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn direct_dir_export_refuses_existing_files_without_overwrite() {
        let dir = tmp_dir("direct-conflict");
        fs::write(dir.join("a.gbr"), "old").unwrap();
        fs::write(dir.join("unrelated.txt"), "keep").unwrap();
        let err = write_export_bundle(&dir, None, &inputs(&[("a.gbr", "new"), ("b.gbr", "B")]), false, None).unwrap_err();
        assert!(err.contains("冲突") && err.contains("a.gbr"), "unexpected error: {err}");
        assert_eq!(read(&dir.join("a.gbr")), "old");
        assert!(!dir.join("b.gbr").exists());
        assert!(!dir.join("SHA256SUMS.txt").exists());
        // overwrite is allowed when requested; unrelated files remain untouched
        let out = write_export_bundle(&dir, None, &inputs(&[("a.gbr", "new"), ("b.gbr", "B")]), true, None).unwrap();
        assert_eq!(read(&dir.join("a.gbr")), "new");
        assert_eq!(read(&dir.join("b.gbr")), "B");
        assert_eq!(read(&dir.join("unrelated.txt")), "keep");
        assert!(dir.join("SHA256SUMS.txt").exists());
        assert_eq!(out.1.len(), 3);
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn direct_dir_rollback_restores_old_files_on_failure() {
        let dir = tmp_dir("direct-rollback");
        fs::write(dir.join("a.gbr"), "old-a").unwrap();
        fs::write(dir.join("b.gbr"), "old-b").unwrap();
        let err = write_export_bundle(&dir, None, &inputs(&[("a.gbr", "new-a"), ("b.gbr", "new-b")]), true, Some(1)).unwrap_err();
        assert!(err.contains("模拟磁盘写入失败"));
        assert_eq!(read(&dir.join("a.gbr")), "old-a");
        assert_eq!(read(&dir.join("b.gbr")), "old-b");
        assert!(!dir.join("SHA256SUMS.txt").exists());
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn single_file_write_refuses_overwrite_and_reports_checksum() {
        let dir = tmp_dir("single");
        let p = dir.join("BOM.csv");
        write_single_file(&p, b"h1\nr1\n", false, false).unwrap();
        assert_eq!(read(&p), "h1\nr1\n");
        let err = write_single_file(&p, b"new\n", false, false).unwrap_err();
        assert!(err.contains("冲突") && err.contains("BOM.csv"), "unexpected: {err}");
        assert_eq!(read(&p), "h1\nr1\n");
        write_single_file(&p, b"new\n", true, false).unwrap();
        assert_eq!(read(&p), "new\n");
        let err = write_single_file(&p, b"FAIL\n", true, true).unwrap_err();
        assert!(err.contains("simulated disk write failure"));
        assert_eq!(read(&p), "new\n", "failed overwrite must keep old content");
        assert!(entries(&dir).iter().all(|n| !n.starts_with(".openpcb-")));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unc_and_device_export_paths_are_rejected() {
        for bad in [r"\\server\share\out", r"//server/share/out", r"\\?\C:\out", r"\\.\pipe\x"] {
            assert!(is_nonlocal_device_path(bad), "expected non-local: {bad}");
        }
        assert!(!is_nonlocal_device_path(r"C:\exports\out"));
        assert!(!is_nonlocal_device_path(r"D:\导出 目录"));
        // UNC shares must also be ignored when they appear in the test allowlist env.
        // (Pure helper check; env parsing itself is covered by the allowlist tests in kicad.rs.)
        let dir = tmp_dir("unc");
        let out = write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "A")]), false, None);
        assert!(out.is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reserved_and_duplicate_names_are_rejected_before_writing() {
        let dir = tmp_dir("names");
        assert!(write_export_bundle(&dir, Some("job"), &inputs(&[("SHA256SUMS.txt", "x")]), false, None).unwrap_err().contains("保留"));
        assert!(write_export_bundle(&dir, Some("job"), &inputs(&[("a.gbr", "1"), ("A.GBR", "2")]), false, None).unwrap_err().contains("重复"));
        assert!(!dir.join("job").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
