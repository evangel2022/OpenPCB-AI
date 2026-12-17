// SPDX-License-Identifier: Apache-2.0
//! P1 safe project-transaction layer.
//!
//! This module owns the **workspace copies** of KiCad projects and every write that the
//! P1 edit flow can perform. The user's original project directory is only ever read
//! once (during `p1_workspace_create`) and is never written to.
//!
//! Storage layout (under `<app data dir>/p1_workspaces/`):
//!
//! ```text
//! p1_workspaces/
//!   <workspaceId>/
//!     meta.json                              WorkspaceInfo + current tracked hashes
//!     project/                               full bounded copy of the source project
//!     snapshots/<txId>/before/<rel file>     bytes before the edit
//!     snapshots/<txId>/after/<rel file>      bytes after a successful commit (for redo)
//!     tx/<txId>.json                         transaction journal (TxRecord)
//! ```
//!
//! Safety rules:
//! * `workspaceId` and `txId` are restricted to `[A-Za-z0-9._-]` and resolved strictly
//!   below the workspaces root (canonicalise + prefix check).
//! * All project-relative paths are normalised and rejected if absolute, contain a drive
//!   letter/colon, `..`, or escape the `project/` copy through a symlink.
//! * Every edit is a small, string/escape/comment-aware S-expression replacement: the
//!   affected top-level `(footprint ...)` / `(symbol ...)` block must be uniquely found by
//!   its `(property "Reference" "<ref>" ...)` property, and the target property / flag must
//!   already exist in that block. No new properties are invented.
//! * A plan records before/after SHA-256 for every touched file and a snapshot of the
//!   original bytes. Commit re-validates the base hashes, writes through temp files in the
//!   same directory + rename, verifies the post-write hash, then updates meta and journal.
//! * Undo/redo re-validate the current hashes before writing, so concurrent external
//!   modifications become a `冲突` error instead of silently overwriting user edits.
//! * Interrupted transactions (`planned`, `committing`, `undoing`, `failed`) are detected
//!   by `p1_tx_recover`, which restores the before snapshot and marks them `recovered`.
//!
//! Test-only hooks (production runs must never set them; all are no-ops when unset):
//! * `OPENPCB_P1_TEST_CRASH=1` (P1-002): `p1_tx_commit` writes the journal `committing`,
//!   writes the first target file, then returns an error **without restoring** (in-process
//!   simulated interruption; the process keeps running).
//! * `OPENPCB_P1_TERMINATE_AT=<point>` / `OPENPCB_P1_PAUSE_AT=<point>` (P1-003 WP3): real
//!   process termination at an explicit fault point — `std::process::abort()` (no cleanup) or
//!   a sleep long enough for an external `Stop-Process -Force`/TerminateProcess. See the
//!   "P1-003 WP3" block below and `artifacts/p1_003/reports/RECOVERY_AUDIT.md`. These die
//!   with the process only; system crash / power loss is NOT simulated (there is no fsync).

use std::collections::hash_map::RandomState;
use std::collections::HashMap;
use std::fs;
use std::hash::{BuildHasher, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

/* ----------------------------------------------------------------------------
 * Limits / constants
 * -------------------------------------------------------------------------- */

/// Maximum number of files copied into a workspace (source tree bound).
const MAX_WORKSPACE_FILES: usize = 4000;
/// Maximum total size copied into a workspace (source tree bound): 256 MB.
const MAX_WORKSPACE_BYTES: u64 = 256 * 1024 * 1024;
/// Maximum directory nesting walked while copying a source tree.
const MAX_COPY_DEPTH: usize = 64;
/// Number of context lines on each side of a diff hunk.
const DIFF_CONTEXT: usize = 3;
/// Maximum length accepted for ids / project-relative paths.
const MAX_ID_LEN: usize = 128;
const MAX_REL_LEN: usize = 4096;

/// Process-wide serialisation of workspace mutations. Every public transaction entry point
/// takes this lock, so two commands (or two tests) never interleave a read-modify-write on
/// the same workspace. It is a plain blocking mutex because all operations are short local
/// file I/O; poisoning is recovered so a panic in one call does not brick the layer.
static TX_LOCK: Mutex<()> = Mutex::new(());
static RAND_COUNTER: AtomicU64 = AtomicU64::new(1);
static TMP_COUNTER: AtomicU64 = AtomicU64::new(1);

fn tx_lock() -> MutexGuard<'static, ()> {
    TX_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/* ----------------------------------------------------------------------------
 * P1-003 WP3: test-only fault / termination injection points
 *
 * Two env-gated hooks, both off unless explicitly set (production runs never set them):
 *
 *   OPENPCB_P1_TERMINATE_AT=<point>  when the named point is reached, print a marker and
 *                                    call `std::process::abort()` — immediate real process
 *                                    death (Windows fast-fail), no destructors, no graceful
 *                                    flush, no cleanup, no recovery code run in-process.
 *   OPENPCB_P1_PAUSE_AT=<point>      when the named point is reached, sleep
 *                                    OPENPCB_P1_PAUSE_MS (default 8000 ms, max 300000 ms)
 *                                    so an external supervisor can kill the process with
 *                                    TerminateProcess (`Stop-Process -Force`).
 *
 * Both variables are matched against a point name **exactly**; an unset/mismatched value
 * does nothing. The helpers below only read env vars and never change files/state, so with
 * neither variable set the transaction layer behaves exactly as before. `OPENPCB_P1_TEST_CRASH`
 * keeps its P1-002 meaning (commit writes the first file then returns Err without restoring).
 *
 * These hooks simulate process death, NOT machine death: OS caches, the page cache and
 * directory metadata may still be flushed afterwards. There is no fsync anywhere in this
 * module, so system crash / power loss durability is explicitly NOT tested or claimed.
 * -------------------------------------------------------------------------- */

/// Default pause duration when `OPENPCB_P1_PAUSE_MS` is unset or unparsable.
const P1_DEFAULT_PAUSE_MS: u64 = 8000;
/// Upper bound for an injected pause (a few minutes), so a typo cannot hang forever.
const P1_MAX_PAUSE_MS: u64 = 300_000;

/// Pure decision function for the fault hooks (unit-testable without mutating env vars).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum P1FaultAction {
    None,
    Terminate,
    Pause(u64),
}

fn p1_fault_action(
    terminate_at: Option<&str>,
    pause_at: Option<&str>,
    pause_ms: Option<&str>,
    point: &str,
) -> P1FaultAction {
    if terminate_at == Some(point) {
        return P1FaultAction::Terminate;
    }
    if pause_at == Some(point) {
        let ms = pause_ms
            .and_then(|s| s.trim().parse::<u64>().ok())
            .unwrap_or(P1_DEFAULT_PAUSE_MS)
            .min(P1_MAX_PAUSE_MS);
        return P1FaultAction::Pause(ms);
    }
    P1FaultAction::None
}

/// Called at every documented fault point. With neither env var set this is only a couple of
/// failed env lookups (plus a thread-local recording in unit tests); it returns immediately.
fn p1_test_event(point: &str) {
    #[cfg(test)]
    tests::record_test_point(point);
    let terminate = std::env::var("OPENPCB_P1_TERMINATE_AT").ok();
    let pause = std::env::var("OPENPCB_P1_PAUSE_AT").ok();
    if terminate.is_none() && pause.is_none() {
        return;
    }
    let pause_ms = std::env::var("OPENPCB_P1_PAUSE_MS").ok();
    match p1_fault_action(
        terminate.as_deref(),
        pause.as_deref(),
        pause_ms.as_deref(),
        point,
    ) {
        P1FaultAction::None => {}
        P1FaultAction::Terminate => {
            // Real, immediate process death. Deliberately NOT a Rust panic / Err return:
            // destructors, file buffers and any in-process rollback must not run.
            eprintln!(
                "[p1-fault] OPENPCB_P1_TERMINATE_AT matched point '{point}': aborting process now (test-only injected real termination)"
            );
            std::process::abort();
        }
        P1FaultAction::Pause(ms) => {
            eprintln!(
                "[p1-fault] OPENPCB_P1_PAUSE_AT matched point '{point}': pausing {ms} ms for external termination (test-only)"
            );
            std::thread::sleep(std::time::Duration::from_millis(ms));
            eprintln!("[p1-fault] pause at point '{point}' elapsed after {ms} ms; continuing (no external kill arrived)");
        }
    }
}

/* ----------------------------------------------------------------------------
 * Public data shapes (JSON is snake_case, matching the Tauri frontend contract)
 * -------------------------------------------------------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FileInfo {
    pub path: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceInfo {
    pub workspace_id: String,
    /// Absolute path of the `project/` copy inside the workspace.
    pub root: String,
    /// Canonical absolute path of the original project directory (read-only source).
    pub source_root: String,
    pub created_at: String,
    pub file_count: usize,
    pub total_bytes: u64,
    /// File list / original hashes captured when the copy was created.
    pub files: Vec<FileInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TxOperation {
    pub kind: String,
    pub file: String,
    pub reference: String,
    /// Defaults to `"Value"` for property edits; ignored for dnp/in_bom edits.
    #[serde(default)]
    pub property: Option<String>,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TxFileChange {
    pub file: String,
    pub sha256_before: String,
    pub sha256_after: String,
    pub bytes_before: u64,
    pub bytes_after: u64,
    /// Unified-ish line diff: `--- a/<file>`, `+++ b/<file>`, one hunk, 3 context lines.
    pub diff: String,
    pub edits: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TxPlan {
    pub tx_id: String,
    pub workspace_id: String,
    pub created_at: String,
    /// file -> tracked SHA-256 before the edit (the plan baseline).
    pub base: HashMap<String, String>,
    pub files: Vec<TxFileChange>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TxRecord {
    pub tx_id: String,
    pub workspace_id: String,
    pub created_at: String,
    pub updated_at: String,
    /// planned | committing | committed | undoing | undone | failed | cancelled | recovered
    pub state: String,
    pub operations: Vec<TxOperation>,
    pub files: Vec<TxFileChange>,
    pub undo_count: u32,
    pub redo_count: u32,
    pub recovered: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TxRecovery {
    pub tx_id: String,
    pub files_restored: Vec<String>,
    pub ok: bool,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecoveryResult {
    pub checked: usize,
    /// Transaction ids that were in an incomplete state when the scan started.
    pub incomplete: Vec<String>,
    pub recovered: Vec<TxRecovery>,
    /// Additive field (P1-002 WP4, `serde(default)` for old consumers): journals that could
    /// not be trusted (corrupt JSON, wrong id/workspace, unknown state, symlinked journal).
    /// They are skipped by `recover`/`list` and reported here instead of being silently
    /// treated as "nothing to recover". Empty in the normal case.
    #[serde(default)]
    pub warnings: Vec<String>,
}

/* ----------------------------------------------------------------------------
 * State
 * -------------------------------------------------------------------------- */

pub struct P1TxState {
    workspaces_root: PathBuf,
}

impl P1TxState {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let data_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("无法定位应用数据目录: {e}"))?;
        let state = Self::from_root(data_dir.join("p1_workspaces"));
        fs::create_dir_all(state.workspaces_root())
            .map_err(|e| format!("无法创建事务工作区目录: {e}"))?;
        Ok(state)
    }

    /// Build state for an explicit workspaces root (used by unit tests and tooling).
    pub fn from_root(workspaces_root: PathBuf) -> Self {
        Self { workspaces_root }
    }

    pub fn workspaces_root(&self) -> &Path {
        &self.workspaces_root
    }

    /// True iff `path` resolves to the `project/` copy of a workspace under this root.
    /// Used by `kicad_open_path` so that workspace copies can be opened read-only through
    /// the existing KiCad import path without widening the recent/env allowlist.
    pub fn is_allowed_project_path(&self, path: &Path) -> bool {
        is_workspace_project_path(&self.workspaces_root, path)
    }
}

/// Path-level allowlist check for opening a KiCad workspace copy. `path` must canonicalise
/// to `<workspaces_root>/<valid workspace id>/project` or something below it. Anything
/// else (workspace metadata, snapshots, journals, the source project, arbitrary dirs,
/// symlinks escaping the copy) is rejected.
pub(crate) fn is_workspace_project_path(workspaces_root: &Path, path: &Path) -> bool {
    let root = match workspaces_root.canonicalize() {
        Ok(r) => r,
        Err(_) => return false,
    };
    let canon = match path.canonicalize() {
        Ok(c) => c,
        Err(_) => return false,
    };
    let rel = match canon.strip_prefix(&root) {
        Ok(r) => r,
        Err(_) => return false,
    };
    let mut comps = rel.components();
    let ws_name = match comps.next().and_then(|c| c.as_os_str().to_str()) {
        Some(s) => s,
        None => return false,
    };
    if validate_workspace_id(ws_name).is_err() {
        return false;
    }
    match comps.next().and_then(|c| c.as_os_str().to_str()) {
        Some("project") => {}
        _ => return false,
    }
    let project = root.join(ws_name).join("project");
    match project.canonicalize() {
        Ok(p) => p.starts_with(&root) && canon.starts_with(&p),
        Err(_) => false,
    }
}

/* ----------------------------------------------------------------------------
 * Small utilities: time, randomness, display path, SHA-256, atomic writes
 * -------------------------------------------------------------------------- */

fn unix_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn random_hex(len: usize) -> String {
    let mut out = String::new();
    while out.len() < len {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0);
        let mut h = RandomState::new().build_hasher();
        h.write_u64(nanos);
        h.write_u64(RAND_COUNTER.fetch_add(1, Ordering::Relaxed));
        h.write_u32(std::process::id());
        h.write_u64(out.len() as u64);
        out.push_str(&format!("{:016x}", h.finish()));
    }
    out.truncate(len);
    out
}

/// Human-friendly absolute path: strip the Windows verbatim prefix (`\\?\`) for display.
fn display_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return rest.to_string();
    }
    s
}

/// Self-contained SHA-256 (FIPS 180-4). Keeping this local avoids adding a crate
/// dependency and keeps the Cargo manifest/lockfile untouched.
fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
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
            *word = u32::from_be_bytes([
                chunk[4 * i],
                chunk[4 * i + 1],
                chunk[4 * i + 2],
                chunk[4 * i + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh) =
            (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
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
    let mut out = String::with_capacity(64);
    for word in h.iter() {
        out.push_str(&format!("{word:08x}"));
    }
    out
}

/// Write `bytes` to a temp file in the destination's directory and rename it over `path`.
/// Callers that need crash consistency persist their journal *before* calling this.
fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    atomic_write_at(path, bytes, None)
}

/// Same as `atomic_write`, plus optional P1-003 test-only fault points:
/// `{point}.before_temp` (before the temp file is created), `{point}.after_temp` (temp file
/// fully written, target not yet replaced) and — emitted by the caller after its post-write
/// hash verification — `{point}.after_replace`. With `point = None` no fault point is emitted.
fn atomic_write_at(path: &Path, bytes: &[u8], point: Option<&str>) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "无效的目标路径（没有父目录）".to_string())?;
    fs::create_dir_all(parent).map_err(|e| format!("无法创建目录 {}: {e}", display_path(parent)))?;
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".to_string());
    let tmp = parent.join(format!(
        ".{name}.p1tmp-{}-{}",
        std::process::id(),
        TMP_COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    if let Some(p) = point {
        p1_test_event(&format!("{p}.before_temp"));
    }
    if let Err(e) = fs::write(&tmp, bytes) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("写入临时文件失败 {}: {e}", display_path(&tmp)));
    }
    if let Some(p) = point {
        p1_test_event(&format!("{p}.after_temp"));
    }
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("替换目标文件失败 {}: {e}", display_path(path)));
    }
    Ok(())
}

/* ----------------------------------------------------------------------------
 * Ids and safe relative paths
 * -------------------------------------------------------------------------- */

fn validate_workspace_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > MAX_ID_LEN {
        return Err("无效的 workspace_id：长度必须在 1..=128 之间".to_string());
    }
    if id == "." || id == ".." || id.starts_with('.') || id.ends_with('.') {
        return Err(format!("无效的 workspace_id: \"{id}\"（不允许点开头、点结尾或 . / ..）"));
    }
    if !id
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err(format!(
            "无效的 workspace_id: \"{id}\"（只允许字母、数字、点、下划线和连字符）"
        ));
    }
    Ok(())
}

fn validate_tx_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > MAX_ID_LEN {
        return Err("无效的 tx_id：长度必须在 1..=128 之间".to_string());
    }
    if id == "." || id == ".." || id.starts_with('.') || id.ends_with('.') {
        return Err(format!("无效的 tx_id: \"{id}\"（不允许点开头、点结尾或 . / ..）"));
    }
    if !id
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err(format!(
            "无效的 tx_id: \"{id}\"（只允许字母、数字、点、下划线和连字符）"
        ));
    }
    Ok(())
}

/// Normalise a project-relative file path to forward-slash form and reject anything that
/// could escape the workspace copy: absolute paths, drive/colon components, NUL, empty or
/// `.` segments, and `..` segments. Backslashes are treated as separators (Windows input).
fn normalize_rel(rel: &str) -> Result<String, String> {
    if rel.is_empty() {
        return Err("文件路径为空".to_string());
    }
    if rel.len() > MAX_REL_LEN {
        return Err("文件路径过长".to_string());
    }
    if rel.contains('\0') {
        return Err("文件路径包含 NUL 字符".to_string());
    }
    let replaced = rel.replace('\\', "/");
    if replaced.starts_with('/') {
        return Err(format!("路径被拒绝：不允许绝对路径（{rel}）"));
    }
    let mut parts: Vec<&str> = Vec::new();
    for comp in replaced.split('/') {
        if comp.is_empty() || comp == "." {
            return Err(format!("路径被拒绝：包含空路径段或 . 段（{rel}）"));
        }
        if comp == ".." {
            return Err(format!("路径被拒绝：不允许包含 .. 路径穿越（{rel}）"));
        }
        if comp.contains(':') {
            return Err(format!("路径被拒绝：不允许盘符或冒号（{rel}）"));
        }
        parts.push(comp);
    }
    if parts.is_empty() {
        return Err(format!("路径被拒绝：不是文件路径（{rel}）"));
    }
    Ok(parts.join("/"))
}

/// Resolve `rel` to an absolute path that may or may not exist yet, while proving the
/// target's parent stays inside `project_dir`. Rejects symlink targets and symlinked
/// parents that resolve outside the copy.
fn target_path(project_dir: &Path, rel: &str) -> Result<PathBuf, String> {
    let key = normalize_rel(rel)?;
    let raw = project_dir.join(&key);
    if let Ok(md) = fs::symlink_metadata(&raw) {
        if md.file_type().is_symlink() {
            return Err(format!("路径不安全：{key} 是符号链接"));
        }
        if md.is_dir() {
            return Err(format!("目标路径是一个目录，不是普通文件（{key}）"));
        }
    }
    let parent = raw
        .parent()
        .ok_or_else(|| format!("无效的目标路径（{key}）"))?;
    let canon_parent = parent
        .canonicalize()
        .map_err(|_| format!("目标文件所在目录不存在（{key}）"))?;
    if !canon_parent.starts_with(project_dir) {
        return Err(format!("路径越界：{key} 不在工作区副本内"));
    }
    let name = raw
        .file_name()
        .ok_or_else(|| format!("无效的目标路径（{key}）"))?;
    let target = canon_parent.join(name);
    if let Ok(md) = fs::symlink_metadata(&target) {
        if md.file_type().is_symlink() {
            return Err(format!("路径不安全：{key} 是符号链接"));
        }
    }
    Ok(target)
}

/// Resolve an existing regular project file inside the copy; canonicalise + prefix check.
fn resolve_existing_project_file(project_dir: &Path, rel: &str) -> Result<PathBuf, String> {
    let key = normalize_rel(rel)?;
    let target = target_path(project_dir, &key)?;
    let md = fs::symlink_metadata(&target).map_err(|_| format!("文件不存在: {key}"))?;
    if md.file_type().is_symlink() {
        return Err(format!("路径不安全：{key} 是符号链接"));
    }
    if !md.is_file() {
        return Err(format!("不是普通文件: {key}"));
    }
    let canon = target
        .canonicalize()
        .map_err(|e| format!("无法访问文件 {key}: {e}"))?;
    if !canon.starts_with(project_dir) || canon == project_dir {
        return Err(format!("路径越界：{key} 不在工作区副本内"));
    }
    Ok(canon)
}

/* ----------------------------------------------------------------------------
 * Workspace metadata / resolution
 * -------------------------------------------------------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Meta {
    #[serde(flatten)]
    info: WorkspaceInfo,
    /// Relative file path -> currently tracked SHA-256 (updated by commit/undo/redo/recover).
    #[serde(default)]
    current_hashes: HashMap<String, String>,
}

#[derive(Debug, Clone)]
struct Ws {
    ws_dir: PathBuf,
    project_dir: PathBuf,
    meta: Meta,
}

fn read_meta(ws_dir: &Path) -> Result<Meta, String> {
    let path = ws_dir.join("meta.json");
    let md = fs::symlink_metadata(&path)
        .map_err(|e| format!("无法读取工作区元数据 meta.json: {e}"))?;
    if md.file_type().is_symlink() || !md.is_file() {
        return Err("工作区元数据 meta.json 不是普通文件（工作区已损坏）".to_string());
    }
    let raw = fs::read(&path).map_err(|e| format!("无法读取工作区元数据 meta.json: {e}"))?;
    serde_json::from_slice::<Meta>(&raw).map_err(|e| format!("工作区元数据 meta.json 损坏: {e}"))
}

fn save_meta(ws_dir: &Path, meta: &Meta) -> Result<(), String> {
    let mut json = serde_json::to_vec_pretty(meta).map_err(|e| format!("序列化工作区元数据失败: {e}"))?;
    json.push(b'\n');
    atomic_write(&ws_dir.join("meta.json"), &json)
}

/// Resolve `workspace_id` strictly under `workspaces_root` and load its meta.
fn resolve_workspace(workspaces_root: &Path, workspace_id: &str) -> Result<Ws, String> {
    validate_workspace_id(workspace_id)?;
    let root = workspaces_root
        .canonicalize()
        .map_err(|e| format!("无法访问事务工作区根目录: {e}"))?;
    let ws_raw = root.join(workspace_id);
    let ws_dir = ws_raw
        .canonicalize()
        .map_err(|_| format!("工作区不存在: {workspace_id}"))?;
    if !ws_dir.is_dir() || ws_dir.parent() != Some(root.as_path()) {
        return Err(format!("无效的工作区路径（已拒绝）: {workspace_id}"));
    }
    if ws_dir != root.join(workspace_id) {
        // A symlink or junction directly under the root must not masquerade as a workspace.
        return Err(format!("无效的工作区路径（已拒绝）: {workspace_id}"));
    }
    let project_raw = ws_dir.join("project");
    let project_dir = project_raw
        .canonicalize()
        .map_err(|_| format!("工作区已损坏：缺少 project 副本目录（{workspace_id}）"))?;
    if !project_dir.is_dir() || !project_dir.starts_with(&ws_dir) || project_dir == ws_dir {
        return Err(format!("工作区已损坏：project 副本目录无效（{workspace_id}）"));
    }
    if project_dir != project_raw {
        return Err(format!("工作区已损坏：project 副本目录是符号链接（{workspace_id}）"));
    }
    let meta = read_meta(&ws_dir)?;
    if meta.info.workspace_id != workspace_id {
        return Err(format!("工作区元数据与 workspace_id 不一致（{workspace_id}）"));
    }
    Ok(Ws {
        ws_dir,
        project_dir,
        meta,
    })
}

/* ----------------------------------------------------------------------------
 * Journals and snapshots
 * -------------------------------------------------------------------------- */

/// States the transaction state machine can persist. Anything else in a journal means the
/// journal cannot be trusted (e.g. torn/edited JSON that still parses as a `TxRecord`).
fn is_known_state(state: &str) -> bool {
    matches!(
        state,
        "planned"
            | "committing"
            | "committed"
            | "undoing"
            | "undone"
            | "failed"
            | "cancelled"
            | "recovered"
    )
}

fn load_record(ws: &Ws, tx_id: &str) -> Result<TxRecord, String> {
    validate_tx_id(tx_id)?;
    let path = ws.ws_dir.join("tx").join(format!("{tx_id}.json"));
    let md = fs::symlink_metadata(&path).map_err(|_| format!("事务不存在: {tx_id}"))?;
    if md.file_type().is_symlink() || !md.is_file() {
        return Err(format!("事务日志不是普通文件（{tx_id}）"));
    }
    let raw = fs::read(&path).map_err(|_| format!("事务不存在: {tx_id}"))?;
    let rec: TxRecord =
        serde_json::from_slice(&raw).map_err(|e| format!("事务日志损坏（{tx_id}）: {e}"))?;
    if rec.tx_id != tx_id {
        return Err(format!("事务日志 tx_id 与文件名不一致: {tx_id}"));
    }
    if rec.workspace_id != ws.meta.info.workspace_id {
        return Err(format!("事务 {tx_id} 不属于当前工作区"));
    }
    if !is_known_state(&rec.state) {
        return Err(format!("事务日志状态无效（{tx_id}）: \"{}\"", rec.state));
    }
    Ok(rec)
}

fn save_record(ws: &Ws, rec: &TxRecord) -> Result<(), String> {
    validate_tx_id(&rec.tx_id)?;
    let dir = ws.ws_dir.join("tx");
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建事务日志目录: {e}"))?;
    let mut json = serde_json::to_vec_pretty(rec).map_err(|e| format!("序列化事务日志失败: {e}"))?;
    json.push(b'\n');
    atomic_write(&dir.join(format!("{}.json", rec.tx_id)), &json)
}

#[derive(Debug, Clone)]
struct JournalIssue {
    tx_id: String,
    reason: String,
}

/// Scan `tx/*.json` once and split it into trustworthy records and journals that had to be
/// skipped (corrupt JSON, wrong tx id/workspace, unknown state, symlink/non-file, unreadable).
/// `list_records` callers keep their old behaviour (skip quietly); `recover_workspace`
/// additionally surfaces the issues as `warnings` so a corrupt journal is never silently
/// treated as "nothing to recover".
fn scan_journals(ws: &Ws) -> (Vec<TxRecord>, Vec<JournalIssue>) {
    let dir = ws.ws_dir.join("tx");
    let mut out = Vec::new();
    let mut issues: Vec<JournalIssue> = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        let mut items: Vec<_> = rd.filter_map(|e| e.ok()).collect();
        items.sort_by_key(|e| e.file_name());
        for item in items {
            let name = item.file_name().to_string_lossy().to_string();
            let id = match name.strip_suffix(".json") {
                Some(id) => id.to_string(),
                None => continue,
            };
            if validate_tx_id(&id).is_err() {
                continue;
            }
            let mut issue = |reason: String| {
                issues.push(JournalIssue {
                    tx_id: id.clone(),
                    reason,
                });
            };
            let md = match fs::symlink_metadata(item.path()) {
                Ok(m) => m,
                Err(e) => {
                    issue(format!("无法读取日志文件属性: {e}"));
                    continue;
                }
            };
            if md.file_type().is_symlink() || !md.is_file() {
                issue("事务日志不是普通文件（符号链接/目录），已跳过".to_string());
                continue;
            }
            let raw = match fs::read(item.path()) {
                Ok(r) => r,
                Err(e) => {
                    issue(format!("无法读取日志文件: {e}"));
                    continue;
                }
            };
            let rec = match serde_json::from_slice::<TxRecord>(&raw) {
                Ok(r) => r,
                Err(e) => {
                    issue(format!("事务日志 JSON 损坏: {e}"));
                    continue;
                }
            };
            if rec.tx_id != id {
                issue(format!("日志内 tx_id 与文件名不一致（{}）", rec.tx_id));
                continue;
            }
            if rec.workspace_id != ws.meta.info.workspace_id {
                issue(format!(
                    "日志 workspace_id 与当前工作区不一致（{}）",
                    rec.workspace_id
                ));
                continue;
            }
            if !is_known_state(&rec.state) {
                issue(format!("未知事务状态 \"{}\"", rec.state));
                continue;
            }
            out.push(rec);
        }
    }
    (out, issues)
}

fn list_records(ws: &Ws) -> Vec<TxRecord> {
    scan_journals(ws).0
}

fn snapshot_path(ws_dir: &Path, tx_id: &str, which: &str, rel: &str) -> Result<PathBuf, String> {
    validate_tx_id(tx_id)?;
    if which != "before" && which != "after" {
        return Err(format!("无效的快照类型: {which}"));
    }
    let key = normalize_rel(rel)?;
    let mut p = ws_dir.join("snapshots").join(tx_id).join(which);
    for comp in key.split('/') {
        p.push(comp);
    }
    Ok(p)
}

fn write_snapshot(ws_dir: &Path, tx_id: &str, which: &str, rel: &str, bytes: &[u8]) -> Result<(), String> {
    let path = snapshot_path(ws_dir, tx_id, which, rel)?;
    atomic_write(&path, bytes)?;
    let back = fs::read(&path).map_err(|e| format!("无法校验快照 {which}/{rel}: {e}"))?;
    if back != bytes {
        return Err(format!("快照校验失败（{which}/{rel} 写入内容不一致）"));
    }
    Ok(())
}

fn read_snapshot(ws_dir: &Path, tx_id: &str, which: &str, rel: &str) -> Result<Vec<u8>, String> {
    let path = snapshot_path(ws_dir, tx_id, which, rel)?;
    fs::read(&path).map_err(|e| format!("快照缺失或无法读取（{which}/{rel}）: {e}"))
}

fn remove_tx_snapshots(ws_dir: &Path, tx_id: &str) {
    if validate_tx_id(tx_id).is_ok() {
        let _ = fs::remove_dir_all(ws_dir.join("snapshots").join(tx_id));
    }
}

/// P1-003 WP3: remove stale atomic-write temp files for the files of an incomplete
/// transaction. A process killed between `fs::write(temp)` and `fs::rename(temp, target)`
/// leaves `.<target-name>.p1tmp-<pid>-<counter>` next to the target. Recovery owns cleanup so
/// a recovered workspace is byte-for-byte its tracked file set again (no untracked leftovers).
///
/// Conservative match: only regular files named exactly
/// `.<tracked-file-name>.p1tmp-<digits>-<digits>` in the tracked file's own directory are
/// removed; symlinks and any other name are left alone. Returns the temp names removed.
fn cleanup_stale_temps(ws: &Ws, rec: &TxRecord) -> Vec<String> {
    let mut removed = Vec::new();
    for fc in &rec.files {
        let Ok(key) = normalize_rel(&fc.file) else {
            continue;
        };
        let Ok(target) = target_path(&ws.project_dir, &key) else {
            continue;
        };
        let (Some(parent), Some(name)) = (
            target.parent(),
            target.file_name().and_then(|s| s.to_str()),
        ) else {
            continue;
        };
        let prefix = format!(".{name}.p1tmp-");
        let Ok(rd) = fs::read_dir(parent) else {
            continue;
        };
        for item in rd.filter_map(|e| e.ok()) {
            let fname = item.file_name().to_string_lossy().to_string();
            let Some(suffix) = fname.strip_prefix(&prefix) else {
                continue;
            };
            let mut parts = suffix.split('-');
            let (Some(pid), Some(counter), None) = (parts.next(), parts.next(), parts.next()) else {
                continue;
            };
            if pid.is_empty()
                || counter.is_empty()
                || !pid.bytes().all(|b| b.is_ascii_digit())
                || !counter.bytes().all(|b| b.is_ascii_digit())
            {
                continue;
            }
            let md = match fs::symlink_metadata(item.path()) {
                Ok(m) => m,
                Err(_) => continue,
            };
            if md.file_type().is_symlink() || !md.is_file() {
                continue;
            }
            if fs::remove_file(item.path()).is_ok() {
                removed.push(fname);
            }
        }
    }
    removed
}

/* ----------------------------------------------------------------------------
 * S-expression scanning (string / escape / comment aware)
 *
 * We deliberately do not build a full typed KiCad AST: edits are small, localised token
 * replacements. The scanner below understands:
 *   * `"..."` strings with backslash escapes (`\"`, `\\`, `\n`, ...),
 *   * `;` line comments,
 *   * nested parentheses,
 *   * direct children vs. nested lists (so `(lib_symbols (symbol ...))` is never treated as
 *     a schematic symbol instance).
 * -------------------------------------------------------------------------- */

fn is_ws_byte(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\r' | b'\n')
}

/// Skip whitespace and `;` line comments (outside strings).
fn skip_ws_comments(s: &str, mut i: usize) -> usize {
    let b = s.as_bytes();
    let n = b.len();
    loop {
        while i < n && is_ws_byte(b[i]) {
            i += 1;
        }
        if i < n && b[i] == b';' {
            while i < n && b[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        break;
    }
    i
}

/// Given the index of an opening `(`, return the index of the matching `)` or `None`.
/// Strings (with escapes) and `;` comments are skipped; parentheses inside them are inert.
fn find_matching_paren(s: &str, open: usize) -> Option<usize> {
    let b = s.as_bytes();
    let n = b.len();
    if open >= n || b[open] != b'(' {
        return None;
    }
    let mut depth: i32 = 0;
    let mut i = open;
    let mut in_str = false;
    let mut esc = false;
    let mut comment = false;
    while i < n {
        let c = b[i];
        if comment {
            if c == b'\n' {
                comment = false;
            }
            i += 1;
            continue;
        }
        if in_str {
            if esc {
                esc = false;
            } else if c == b'\\' {
                esc = true;
            } else if c == b'"' {
                in_str = false;
            }
            i += 1;
            continue;
        }
        match c {
            b'"' => in_str = true,
            b';' => comment = true,
            b'(' => depth += 1,
            b')' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
                if depth < 0 {
                    return None;
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

/// Parse a quoted string starting at `start` (which must be a `"`). Returns the unescaped
/// value and the index just after the closing quote.
fn parse_string_at(s: &str, start: usize) -> Option<(String, usize)> {
    let b = s.as_bytes();
    if start >= b.len() || b[start] != b'"' {
        return None;
    }
    let mut out: Vec<u8> = Vec::new();
    let mut i = start + 1;
    while i < b.len() {
        let c = b[i];
        if c == b'\\' {
            i += 1;
            if i >= b.len() {
                return None;
            }
            match b[i] {
                b'n' => out.push(b'\n'),
                b'r' => out.push(b'\r'),
                b't' => out.push(b'\t'),
                b'\\' => out.push(b'\\'),
                b'"' => out.push(b'"'),
                other => out.push(other),
            }
            i += 1;
        } else if c == b'"' {
            return Some((String::from_utf8(out).ok()?, i + 1));
        } else {
            out.push(c);
            i += 1;
        }
    }
    None
}

/// Escape a value for use inside a KiCad double-quoted S-expression string.
fn escape_sexpr(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 8);
    for ch in value.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            other => out.push(other),
        }
    }
    out
}

/// Read the head atom of a list (the first token after `(`), plus the index after it.
fn read_head(s: &str, open: usize) -> (&str, usize) {
    let b = s.as_bytes();
    let n = b.len();
    let mut i = skip_ws_comments(s, open + 1);
    let start = i;
    while i < n {
        let c = b[i];
        if is_ws_byte(c) || matches!(c, b'(' | b')' | b'"' | b';') {
            break;
        }
        i += 1;
    }
    (&s[start..i], i)
}

/// One argument of a list form: a quoted string, an atom, or a nested list.
struct SxArg {
    value: String,
    quoted: bool,
    start: usize,
    end: usize,
}

/// Parse the arguments of a list form `s[open..=close]`, starting after its head.
fn parse_form_args(s: &str, _open: usize, close: usize, after_head: usize) -> Vec<SxArg> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = after_head;
    while i < close {
        i = skip_ws_comments(s, i);
        if i >= close {
            break;
        }
        let c = b[i];
        if c == b'(' {
            let end = match find_matching_paren(s, i) {
                Some(e) if e <= close => e,
                _ => break,
            };
            out.push(SxArg {
                value: s[i..=end].to_string(),
                quoted: false,
                start: i,
                end: end + 1,
            });
            i = end + 1;
        } else if c == b'"' {
            let (value, end) = match parse_string_at(s, i) {
                Some(v) => v,
                None => break,
            };
            out.push(SxArg {
                value,
                quoted: true,
                start: i,
                end,
            });
            i = end;
        } else if c == b')' {
            i += 1;
        } else {
            let start = i;
            while i < close
                && !is_ws_byte(b[i])
                && !matches!(b[i], b'(' | b')' | b'"' | b';')
            {
                i += 1;
            }
            if i == start {
                i += 1;
            }
            out.push(SxArg {
                value: s[start..i].to_string(),
                quoted: false,
                start,
                end: i,
            });
        }
    }
    out
}

/// Direct child list forms of the list `s[open..=close]`: `(child_open, child_close, head)`.
/// Nested forms are skipped as a whole, so only depth-1 children are returned.
fn direct_child_forms(s: &str, open: usize, close: usize) -> Vec<(usize, usize, String)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = open + 1;
    while i < close {
        i = skip_ws_comments(s, i);
        if i >= close {
            break;
        }
        let c = b[i];
        if c == b'(' {
            let end = match find_matching_paren(s, i) {
                Some(e) if e <= close => e,
                _ => break,
            };
            let (head, _) = read_head(s, i);
            out.push((i, end, head.to_string()));
            i = end + 1;
        } else if c == b'"' {
            match parse_string_at(s, i) {
                Some((_, end)) => i = end,
                None => break,
            }
        } else if c == b')' {
            i += 1;
        } else {
            let start = i;
            while i < close
                && !is_ws_byte(b[i])
                && !matches!(b[i], b'(' | b')' | b'"' | b';')
            {
                i += 1;
            }
            if i == start {
                i += 1;
            }
            let _ = start;
        }
    }
    out
}

/// Find top-level `(head ...)` blocks.
///
/// * If a top-level form itself has `head`, it is a block (synthetic minimal files).
/// * Otherwise the direct children of each top-level form are inspected; children whose
///   head matches are blocks. Deeper nesting is never searched, which keeps schematic
///   `(lib_symbols (symbol ...))` definitions and nested symbol units out of the results.
fn find_top_blocks(s: &str, head: &str) -> Vec<(usize, usize)> {
    let b = s.as_bytes();
    let n = b.len();
    let mut out = Vec::new();
    let mut i = 0;
    while i < n {
        let c = b[i];
        if c == b'"' {
            match parse_string_at(s, i) {
                Some((_, end)) => i = end,
                None => break,
            }
            continue;
        }
        if c == b';' {
            while i < n && b[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if c == b'(' {
            let close = match find_matching_paren(s, i) {
                Some(e) => e,
                None => break,
            };
            let (h, _) = read_head(s, i);
            if h == head {
                out.push((i, close));
            } else {
                for (cs, ce, ch) in direct_child_forms(s, i, close) {
                    if ch == head {
                        out.push((cs, ce));
                    }
                }
            }
            i = close + 1;
            continue;
        }
        i += 1;
    }
    out
}

#[derive(Debug, Clone)]
struct PropertyRef {
    name: String,
    value: String,
    /// Span of the value token including its surrounding quotes.
    value_start: usize,
    value_end: usize,
}

fn properties_in_block(s: &str, open: usize, close: usize) -> Vec<PropertyRef> {
    let mut out = Vec::new();
    for (cs, ce, head) in direct_child_forms(s, open, close) {
        if head != "property" {
            continue;
        }
        let (_, after_head) = read_head(s, cs);
        let args = parse_form_args(s, cs, ce, after_head);
        if args.len() >= 2 && args[0].quoted && args[1].quoted {
            out.push(PropertyRef {
                name: args[0].value.clone(),
                value: args[1].value.clone(),
                value_start: args[1].start,
                value_end: args[1].end,
            });
        }
    }
    out
}

#[derive(Debug, Clone)]
struct FlagRef {
    value: String,
    value_start: usize,
    value_end: usize,
}

fn flags_in_block(s: &str, open: usize, close: usize, flag: &str) -> Vec<FlagRef> {
    let mut out = Vec::new();
    for (cs, ce, head) in direct_child_forms(s, open, close) {
        if head != flag {
            continue;
        }
        let (_, after_head) = read_head(s, cs);
        let args = parse_form_args(s, cs, ce, after_head);
        if let Some(a) = args.first() {
            out.push(FlagRef {
                value: a.value.clone(),
                value_start: a.start,
                value_end: a.end,
            });
        }
    }
    out
}

/// Find the unique top-level `(head ...)` block whose direct `(property "Reference" "<ref>")`
/// matches `reference`. Zero or duplicate matches are errors.
fn find_reference_block(s: &str, head: &str, reference: &str) -> Result<(usize, usize), String> {
    let blocks = find_top_blocks(s, head);
    let mut matched: Option<(usize, usize)> = None;
    for (bs, be) in &blocks {
        let props = properties_in_block(s, *bs, *be);
        if props
            .iter()
            .any(|p| p.name == "Reference" && p.value == reference)
        {
            if matched.is_some() {
                return Err(format!(
                    "发现多个 Reference 为 \"{reference}\" 的顶层 ({head} ...) 块，存在重复，无法安全确定要修改的目标"
                ));
            }
            matched = Some((*bs, *be));
        }
    }
    match matched {
        Some(b) => Ok(b),
        None => Err(format!(
            "未找到 Reference 为 \"{reference}\" 的顶层 ({head} ...) 块"
        )),
    }
}

/// Verify parentheses stay balanced after a replacement (strings/comments aware).
fn ensure_balanced(s: &str) -> Result<(), String> {
    let b = s.as_bytes();
    let mut depth: i64 = 0;
    let mut in_str = false;
    let mut esc = false;
    let mut comment = false;
    for &c in b {
        if comment {
            if c == b'\n' {
                comment = false;
            }
            continue;
        }
        if in_str {
            if esc {
                esc = false;
            } else if c == b'\\' {
                esc = true;
            } else if c == b'"' {
                in_str = false;
            }
            continue;
        }
        match c {
            b'"' => in_str = true,
            b';' => comment = true,
            b'(' => depth += 1,
            b')' => {
                depth -= 1;
                if depth < 0 {
                    return Err("内部错误：修改后的内容括号不平衡，已中止".to_string());
                }
            }
            _ => {}
        }
    }
    if depth != 0 || in_str {
        return Err("内部错误：修改后的内容括号不平衡，已中止".to_string());
    }
    Ok(())
}

/* ----------------------------------------------------------------------------
 * Localised edits
 * -------------------------------------------------------------------------- */

/// Replace the value of an existing `(property "<property>" "<old>" ...)` inside the unique
/// block matching `reference`. Returns `(new content, old value, new value)`.
fn set_property_edit(
    content: &str,
    head: &str,
    reference: &str,
    property: &str,
    value: &str,
) -> Result<(String, String, String), String> {
    if reference.is_empty() {
        return Err("reference 不能为空".to_string());
    }
    if property.is_empty() {
        return Err("property 不能为空".to_string());
    }
    if value.contains('\0') {
        return Err("value 不能包含 NUL 字符".to_string());
    }
    let (bs, be) = find_reference_block(content, head, reference)?;
    let props = properties_in_block(content, bs, be);
    let targets: Vec<&PropertyRef> = props.iter().filter(|p| p.name == property).collect();
    match targets.len() {
        0 => Err(format!(
            "在 Reference 为 \"{reference}\" 的 {head} 块中未找到属性 \"{property}\"（不会自动新增属性）"
        )),
        1 => {
            let target = targets[0];
            let old = target.value.clone();
            let new_token = format!("\"{}\"", escape_sexpr(value));
            let mut new_content = String::with_capacity(content.len() + new_token.len());
            new_content.push_str(&content[..target.value_start]);
            new_content.push_str(&new_token);
            new_content.push_str(&content[target.value_end..]);
            ensure_balanced(&new_content)?;
            Ok((new_content, old, value.to_string()))
        }
        n => Err(format!(
            "在 Reference 为 \"{reference}\" 的 {head} 块中发现 {n} 个 \"{property}\" 属性，存在歧义，拒绝修改"
        )),
    }
}

/// Replace an existing `(flag yes|no)` inside the unique block matching `reference`.
fn set_flag_edit(
    content: &str,
    head: &str,
    reference: &str,
    flag: &str,
    value: &str,
) -> Result<(String, String, String), String> {
    if value != "yes" && value != "no" {
        return Err(format!(
            "{flag} 的值必须为 \"yes\" 或 \"no\"，收到 \"{value}\""
        ));
    }
    if reference.is_empty() {
        return Err("reference 不能为空".to_string());
    }
    let (bs, be) = find_reference_block(content, head, reference)?;
    let flags = flags_in_block(content, bs, be, flag);
    match flags.len() {
        0 => Err(format!(
            "在 Reference 为 \"{reference}\" 的 {head} 块中未找到 ({flag} ...) 字段"
        )),
        1 => {
            let target = &flags[0];
            let old = target.value.clone();
            let mut new_content = String::with_capacity(content.len() + value.len());
            new_content.push_str(&content[..target.value_start]);
            new_content.push_str(value);
            new_content.push_str(&content[target.value_end..]);
            ensure_balanced(&new_content)?;
            Ok((new_content, old, value.to_string()))
        }
        n => Err(format!(
            "在 Reference 为 \"{reference}\" 的 {head} 块中发现 {n} 个 ({flag} ...) 字段，存在歧义，拒绝修改"
        )),
    }
}

/// Apply one structured edit to `content`. Returns `(new content, human summary line)`.
/// The file extension is checked here so a PCB op can never be applied to a schematic and
/// vice versa, even if a caller lies about the path.
fn apply_operation(
    content: &str,
    file_key: &str,
    op: &TxOperation,
) -> Result<(String, String), String> {
    let lower = file_key.to_ascii_lowercase();
    let is_pcb = lower.ends_with(".kicad_pcb");
    let is_sch = lower.ends_with(".kicad_sch");

    let (new_content, old, new) = match op.kind.as_str() {
        "pcb_set_property" => {
            if !is_pcb {
                return Err(format!(
                    "pcb_set_property 只能用于 .kicad_pcb 文件，收到: {file_key}"
                ));
            }
            let prop = op
                .property
                .as_deref()
                .filter(|p| !p.is_empty())
                .unwrap_or("Value");
            set_property_edit(content, "footprint", &op.reference, prop, &op.value)?
        }
        "sch_set_property" => {
            if !is_sch {
                return Err(format!(
                    "sch_set_property 只能用于 .kicad_sch 文件，收到: {file_key}"
                ));
            }
            let prop = op
                .property
                .as_deref()
                .filter(|p| !p.is_empty())
                .unwrap_or("Value");
            set_property_edit(content, "symbol", &op.reference, prop, &op.value)?
        }
        "sch_set_dnp" => {
            if !is_sch {
                return Err(format!(
                    "sch_set_dnp 只能用于 .kicad_sch 文件，收到: {file_key}"
                ));
            }
            set_flag_edit(content, "symbol", &op.reference, "dnp", &op.value)?
        }
        "sch_set_in_bom" => {
            if !is_sch {
                return Err(format!(
                    "sch_set_in_bom 只能用于 .kicad_sch 文件，收到: {file_key}"
                ));
            }
            set_flag_edit(content, "symbol", &op.reference, "in_bom", &op.value)?
        }
        other => {
            return Err(format!(
                "不支持的操作类型: \"{other}\"（支持: pcb_set_property, sch_set_property, sch_set_dnp, sch_set_in_bom）"
            ))
        }
    };

    let summary = match op.kind.as_str() {
        "pcb_set_property" | "sch_set_property" => {
            let prop = op
                .property
                .as_deref()
                .filter(|p| !p.is_empty())
                .unwrap_or("Value");
            format!(
                "{file_key}: {} {}.{} \"{}\" -> \"{}\"",
                op.kind, op.reference, prop, old, new
            )
        }
        _ => format!(
            "{file_key}: {} {} {} -> {}",
            op.kind, op.reference, old, new
        ),
    };
    Ok((new_content, summary))
}

/* ----------------------------------------------------------------------------
 * Line diff (unified-ish: single hunk, 3 context lines, file headers)
 * -------------------------------------------------------------------------- */

fn display_diff_line(line: &str) -> &str {
    line.strip_suffix('\r').unwrap_or(line)
}

fn unified_diff(rel: &str, old: &str, new: &str) -> String {
    let old_lines: Vec<&str> = old.split('\n').collect();
    let new_lines: Vec<&str> = new.split('\n').collect();
    let mut out = String::new();
    out.push_str(&format!("--- a/{rel}\n+++ b/{rel}\n"));

    let mut prefix = 0usize;
    while prefix < old_lines.len() && prefix < new_lines.len() && old_lines[prefix] == new_lines[prefix] {
        prefix += 1;
    }
    if prefix == old_lines.len() && prefix == new_lines.len() {
        return out; // identical content (e.g. setting a property to its current value)
    }
    let mut suffix = 0usize;
    while suffix < old_lines.len() - prefix
        && suffix < new_lines.len() - prefix
        && old_lines[old_lines.len() - 1 - suffix] == new_lines[new_lines.len() - 1 - suffix]
    {
        suffix += 1;
    }
    let old_mid_end = old_lines.len() - suffix;
    let new_mid_end = new_lines.len() - suffix;
    let ctx_start = prefix.saturating_sub(DIFF_CONTEXT);
    let old_tail = (old_lines.len() - old_mid_end).min(DIFF_CONTEXT);
    let new_tail = (new_lines.len() - new_mid_end).min(DIFF_CONTEXT);
    let tail = old_tail.min(new_tail);
    let old_count = (prefix - ctx_start) + (old_mid_end - prefix) + tail;
    let new_count = (prefix - ctx_start) + (new_mid_end - prefix) + tail;
    let old_start = if old_count == 0 { ctx_start } else { ctx_start + 1 };
    let new_start = if new_count == 0 { ctx_start } else { ctx_start + 1 };
    out.push_str(&format!(
        "@@ -{old_start},{old_count} +{new_start},{new_count} @@\n"
    ));
    for line in &old_lines[ctx_start..prefix] {
        out.push(' ');
        out.push_str(display_diff_line(line));
        out.push('\n');
    }
    for line in &old_lines[prefix..old_mid_end] {
        out.push('-');
        out.push_str(display_diff_line(line));
        out.push('\n');
    }
    for line in &new_lines[prefix..new_mid_end] {
        out.push('+');
        out.push_str(display_diff_line(line));
        out.push('\n');
    }
    for line in &old_lines[old_mid_end..old_mid_end + tail] {
        out.push(' ');
        out.push_str(display_diff_line(line));
        out.push('\n');
    }
    out
}

/* ----------------------------------------------------------------------------
 * Workspace creation (bounded copy; source stays read-only)
 * -------------------------------------------------------------------------- */

struct CopyEntry {
    rel: String,
    abs: PathBuf,
}

fn collect_copy_entries(
    root: &Path,
    dir: &Path,
    entries: &mut Vec<CopyEntry>,
    total: &mut u64,
    depth: usize,
) -> Result<(), String> {
    if depth > MAX_COPY_DEPTH {
        return Err(format!(
            "工程目录嵌套过深（超过 {MAX_COPY_DEPTH} 层），无法创建安全副本"
        ));
    }
    let rd = fs::read_dir(dir)
        .map_err(|e| format!("无法读取源目录 {}: {e}", display_path(dir)))?;
    let mut items: Vec<_> = rd.filter_map(|e| e.ok()).collect();
    items.sort_by_key(|e| e.file_name());
    for item in items {
        let name = item.file_name().to_string_lossy().to_string();
        // Skip hidden files/dirs, .git (dot-prefixed), node_modules and similar build dirs.
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let path = item.path();
        let md = match fs::symlink_metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if md.file_type().is_symlink() {
            continue; // never follow symlinks / junctions
        }
        if md.is_dir() {
            collect_copy_entries(root, &path, entries, total, depth + 1)?;
            continue;
        }
        if !md.is_file() {
            continue;
        }
        if entries.len() >= MAX_WORKSPACE_FILES {
            return Err(format!(
                "工程文件数量超过 {MAX_WORKSPACE_FILES} 个上限，无法创建安全副本"
            ));
        }
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        if rel.is_empty() || rel.contains('\0') {
            continue;
        }
        *total = total.saturating_add(md.len());
        if *total > MAX_WORKSPACE_BYTES {
            return Err("工程总大小超过 256 MB 上限，无法创建安全副本".to_string());
        }
        entries.push(CopyEntry {
            rel,
            abs: path,
        });
    }
    Ok(())
}

/// Turn an arbitrary directory name into the readable prefix of a workspace id.
fn sanitize_ws_name(name: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-' | '.') {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches(|c: char| c == '-' || c == '.');
    let limited: String = trimmed.chars().take(48).collect();
    let limited = limited.trim_matches(|c: char| c == '-' || c == '.');
    if limited.is_empty() {
        "project".to_string()
    } else {
        limited.to_string()
    }
}

/// Create a bounded copy of `source_root` under `workspaces_root` and return its info.
/// The source directory is only read (metadata, directory listing, file reads); nothing
/// in it — including mtimes — is modified.
fn create_workspace(workspaces_root: &Path, source_root: &str) -> Result<WorkspaceInfo, String> {
    let _guard = tx_lock();
    let raw = source_root.trim().trim_matches('"').to_string();
    if raw.is_empty() {
        return Err("源工程路径为空".to_string());
    }
    let input = Path::new(&raw);
    if !input.is_absolute() {
        return Err("源工程路径必须是绝对路径".to_string());
    }
    let src_md = fs::metadata(input).map_err(|_| format!("源工程目录不存在或无法访问: {raw}"))?;
    if !src_md.is_dir() {
        return Err(format!("源工程路径不是目录: {raw}"));
    }
    let source = input
        .canonicalize()
        .map_err(|e| format!("无法访问源工程目录: {e}"))?;

    // First pass: validate/bound the tree before creating anything.
    let mut entries: Vec<CopyEntry> = Vec::new();
    let mut total: u64 = 0;
    collect_copy_entries(&source, &source, &mut entries, &mut total, 0)?;
    let has_kicad = entries.iter().any(|e| {
        let lower = e.rel.to_ascii_lowercase();
        lower.ends_with(".kicad_pcb") || lower.ends_with(".kicad_sch")
    });
    if !has_kicad {
        return Err("不是有效的 KiCad 工程目录".to_string());
    }

    fs::create_dir_all(workspaces_root)
        .map_err(|e| format!("无法创建事务工作区根目录: {e}"))?;
    let canon_root = workspaces_root
        .canonicalize()
        .map_err(|e| format!("无法访问事务工作区根目录: {e}"))?;
    let base_name = sanitize_ws_name(
        source
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("project"),
    );
    let mut ws_choice: Option<(String, PathBuf)> = None;
    for _ in 0..16 {
        let candidate = format!("{base_name}-{}", random_hex(8));
        let dir = canon_root.join(&candidate);
        match fs::create_dir(&dir) {
            Ok(()) => {
                ws_choice = Some((candidate, dir));
                break;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("无法创建事务工作区目录: {e}")),
        }
    }
    let (ws_id, ws_raw) = ws_choice.ok_or_else(|| "无法生成唯一的工作区 ID，请重试".to_string())?;
    let ws_dir = ws_raw
        .canonicalize()
        .map_err(|e| format!("无法访问新建的工作区目录: {e}"))?;
    if ws_dir.parent() != Some(canon_root.as_path()) || ws_dir != canon_root.join(&ws_id) {
        let _ = fs::remove_dir_all(&ws_dir);
        return Err("内部错误：工作区目录越界，已中止".to_string());
    }

    let result: Result<WorkspaceInfo, String> = (|| {
        let project_dir = ws_dir.join("project");
        fs::create_dir_all(&project_dir).map_err(|e| format!("无法创建工程副本目录: {e}"))?;
        let project_dir = project_dir
            .canonicalize()
            .map_err(|e| format!("无法访问工程副本目录: {e}"))?;

        let mut files: Vec<FileInfo> = Vec::with_capacity(entries.len());
        let mut total_actual: u64 = 0;
        for entry in &entries {
            let dst = project_dir.join(&entry.rel);
            if let Some(parent) = dst.parent() {
                fs::create_dir_all(parent)
                    .map_err(|err| format!("无法创建副本子目录 {}: {err}", entry.rel))?;
            }
            let data = fs::read(&entry.abs)
                .map_err(|err| format!("无法读取源文件 {}: {err}", entry.rel))?;
            total_actual = total_actual.saturating_add(data.len() as u64);
            if total_actual > MAX_WORKSPACE_BYTES {
                return Err("工程总大小超过 256 MB 上限，无法创建安全副本".to_string());
            }
            fs::write(&dst, &data)
                .map_err(|err| format!("无法写入副本文件 {}: {err}", entry.rel))?;
            let copied = fs::read(&dst)
                .map_err(|err| format!("无法校验副本文件 {}: {err}", entry.rel))?;
            if copied != data {
                return Err(format!("副本校验失败（写入内容不一致）: {}", entry.rel));
            }
            files.push(FileInfo {
                path: entry.rel.clone(),
                size: copied.len() as u64,
                sha256: sha256_hex(&copied),
            });
        }
        files.sort_by(|a, b| a.path.cmp(&b.path));
        let current_hashes: HashMap<String, String> = files
            .iter()
            .map(|f| (f.path.clone(), f.sha256.clone()))
            .collect();
        let info = WorkspaceInfo {
            workspace_id: ws_id.clone(),
            root: display_path(&project_dir),
            source_root: display_path(&source),
            created_at: crate::now_iso(),
            file_count: files.len(),
            total_bytes: total_actual,
            files,
        };
        let meta = Meta {
            info: info.clone(),
            current_hashes,
        };
        save_meta(&ws_dir, &meta).map_err(|e| format!("无法写入工作区元数据: {e}"))?;
        Ok(info)
    })();

    if result.is_err() {
        let _ = fs::remove_dir_all(&ws_dir);
    }
    result
}

fn list_workspaces(workspaces_root: &Path) -> Result<Vec<WorkspaceInfo>, String> {
    let _guard = tx_lock();
    let root = match workspaces_root.canonicalize() {
        Ok(r) => r,
        Err(_) => return Ok(Vec::new()),
    };
    let rd = match fs::read_dir(&root) {
        Ok(r) => r,
        Err(e) => return Err(format!("无法读取事务工作区目录: {e}")),
    };
    let mut out: Vec<WorkspaceInfo> = Vec::new();
    for item in rd.filter_map(|e| e.ok()) {
        let name = item.file_name().to_string_lossy().to_string();
        if validate_workspace_id(&name).is_err() {
            continue;
        }
        let md = match fs::symlink_metadata(item.path()) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if md.file_type().is_symlink() || !md.is_dir() {
            continue;
        }
        let ws_dir = match item.path().canonicalize() {
            Ok(p) if p.parent() == Some(root.as_path()) && p == root.join(&name) => p,
            _ => continue,
        };
        let meta = match read_meta(&ws_dir) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.info.workspace_id != name {
            continue;
        }
        out.push(meta.info);
    }
    out.sort_by(|a, b| {
        b.created_at
            .cmp(&a.created_at)
            .then_with(|| a.workspace_id.cmp(&b.workspace_id))
    });
    Ok(out)
}

/* ----------------------------------------------------------------------------
 * Hash-verified reads
 * -------------------------------------------------------------------------- */

/// Read `file` and prove its current on-disk SHA-256 (and the workspace's tracked hash)
/// equals `expected`. Any mismatch is reported as a `冲突` error.
fn read_verified_file(
    ws: &Ws,
    file: &str,
    expected: &str,
    label: &str,
) -> Result<(PathBuf, Vec<u8>), String> {
    let meta_hash = ws
        .meta
        .current_hashes
        .get(file)
        .ok_or_else(|| format!("冲突：文件 {file} 不在工作区跟踪列表中"))?;
    if meta_hash != expected {
        return Err(format!(
            "冲突：文件 {file} 的工作区记录哈希与{label}不一致（可能已被外部修改）"
        ));
    }
    let path = resolve_existing_project_file(&ws.project_dir, file)
        .map_err(|e| format!("冲突：文件 {file} 已不存在或被外部替换（{e}）"))?;
    let disk = fs::read(&path).map_err(|e| format!("冲突：无法读取文件 {file}（{e}）"))?;
    let disk_hash = sha256_hex(&disk);
    if disk_hash != expected {
        return Err(format!(
            "冲突：文件 {file} 已被外部修改（当前 SHA-256 与{label}不一致）。请重新生成修改计划或恢复工作区。"
        ));
    }
    Ok((path, disk))
}

/* ----------------------------------------------------------------------------
 * Plan
 * -------------------------------------------------------------------------- */

fn new_tx_id() -> String {
    // millis + monotonic counter keep ids sortable (newest first) within the same millisecond;
    // the random suffix makes collisions between processes practically impossible.
    format!(
        "tx-{:013}-{:06}-{}",
        unix_millis(),
        RAND_COUNTER.fetch_add(1, Ordering::Relaxed) % 1_000_000,
        random_hex(8)
    )
}

/// Safety guard: while the workspace still has an interrupted transaction (`committing`,
/// `undoing` or `failed`), new plans / commits / undos / redos are refused until
/// `p1_tx_recover` has restored a consistent state. Without this, a later committed edit
/// could be silently rolled back by recovering an older interrupted transaction.
/// `allowed_tx` lets the transaction being operated on pass (it must be `planned` /
/// `committed` / `undone`, so in practice no incomplete record is allowed through).
fn ensure_no_interrupted(ws: &Ws, allowed_tx: Option<&str>) -> Result<(), String> {
    let mut bad: Vec<String> = Vec::new();
    for rec in list_records(ws) {
        if matches!(rec.state.as_str(), "committing" | "undoing" | "failed")
            && Some(rec.tx_id.as_str()) != allowed_tx
        {
            bad.push(format!("{} ({})", rec.tx_id, rec.state));
        }
    }
    if bad.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "检测到未完成的事务：{}；请先运行 p1_tx_recover 恢复工作区后再继续",
            bad.join(", ")
        ))
    }
}

fn plan_tx(
    workspaces_root: &Path,
    workspace_id: &str,
    operations: Vec<TxOperation>,
) -> Result<TxPlan, String> {
    let _guard = tx_lock();
    if operations.is_empty() {
        return Err("操作列表为空，无法生成修改计划".to_string());
    }
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    ensure_no_interrupted(&ws, None)?;

    let mut order: Vec<String> = Vec::new();
    let mut before_bytes: HashMap<String, Vec<u8>> = HashMap::new();
    let mut before_text: HashMap<String, String> = HashMap::new();
    let mut current_text: HashMap<String, String> = HashMap::new();
    let mut edits: HashMap<String, u32> = HashMap::new();
    let mut summaries: Vec<String> = Vec::new();

    for (idx, op) in operations.iter().enumerate() {
        // Cheap validation of the operation kind before touching the filesystem.
        if !matches!(
            op.kind.as_str(),
            "pcb_set_property" | "sch_set_property" | "sch_set_dnp" | "sch_set_in_bom"
        ) {
            return Err(format!(
                "第 {} 项操作失败: 不支持的操作类型 \"{}\"（支持: pcb_set_property, sch_set_property, sch_set_dnp, sch_set_in_bom）",
                idx + 1,
                op.kind
            ));
        }
        let key = normalize_rel(&op.file)
            .map_err(|e| format!("第 {} 项操作失败: {e}", idx + 1))?;
        let tracked = ws
            .meta
            .current_hashes
            .get(&key)
            .ok_or_else(|| {
                format!("第 {} 项操作失败: 文件未纳入工作区跟踪列表（不在 meta.json 中）: {key}", idx + 1)
            })?
            .clone();

        if !before_bytes.contains_key(&key) {
            // Validates meta hash + on-disk hash == tracked baseline -> `冲突` on mismatch.
            let (_, disk) = read_verified_file(&ws, &key, &tracked, "工作区记录")
                .map_err(|e| format!("第 {} 项操作失败: {e}", idx + 1))?;
            let text = String::from_utf8(disk.clone())
                .map_err(|_| format!("第 {} 项操作失败: 文件不是有效的 UTF-8 文本: {key}", idx + 1))?;
            order.push(key.clone());
            before_bytes.insert(key.clone(), disk);
            before_text.insert(key.clone(), text.clone());
            current_text.insert(key.clone(), text);
            edits.insert(key.clone(), 0);
        }

        let cur = current_text.get(&key).cloned().unwrap_or_default();
        let (next, summary) = apply_operation(&cur, &key, op).map_err(|e| {
            format!(
                "第 {} 项操作（{} {}）失败: {e}",
                idx + 1,
                op.kind,
                op.reference
            )
        })?;
        current_text.insert(key.clone(), next);
        if let Some(count) = edits.get_mut(&key) {
            *count += 1;
        }
        summaries.push(summary);
    }

    // Build per-file changes and the plan baseline.
    let mut plan_files: Vec<TxFileChange> = Vec::with_capacity(order.len());
    let mut base: HashMap<String, String> = HashMap::new();
    for key in &order {
        let old_bytes = &before_bytes[key];
        let old_text = &before_text[key];
        let new_text = &current_text[key];
        let sha_before = sha256_hex(old_bytes);
        let sha_after = sha256_hex(new_text.as_bytes());
        base.insert(key.clone(), sha_before.clone());
        plan_files.push(TxFileChange {
            file: key.clone(),
            sha256_before: sha_before,
            sha256_after: sha_after,
            bytes_before: old_bytes.len() as u64,
            bytes_after: new_text.as_bytes().len() as u64,
            diff: unified_diff(key, old_text, new_text),
            edits: *edits.get(key).unwrap_or(&0),
        });
    }

    // Unique tx id; the journal file must not already exist.
    let mut tx_id = new_tx_id();
    let tx_dir = ws.ws_dir.join("tx");
    fs::create_dir_all(&tx_dir).map_err(|e| format!("无法创建事务日志目录: {e}"))?;
    for _ in 0..8 {
        if !tx_dir.join(format!("{tx_id}.json")).exists() {
            break;
        }
        tx_id = new_tx_id();
    }

    // Snapshot before-bytes first, then write the planned journal.
    for key in &order {
        if let Err(e) = write_snapshot(&ws.ws_dir, &tx_id, "before", key, &before_bytes[key]) {
            remove_tx_snapshots(&ws.ws_dir, &tx_id);
            return Err(format!("无法写入修改前快照（{key}）: {e}"));
        }
    }

    let created_at = crate::now_iso();
    let record = TxRecord {
        tx_id: tx_id.clone(),
        workspace_id: workspace_id.to_string(),
        created_at: created_at.clone(),
        updated_at: created_at.clone(),
        state: "planned".to_string(),
        operations: operations.clone(),
        files: plan_files.clone(),
        undo_count: 0,
        redo_count: 0,
        recovered: false,
        error: None,
    };
    p1_test_event("plan.journal.before");
    if let Err(e) = save_record(&ws, &record) {
        remove_tx_snapshots(&ws.ws_dir, &tx_id);
        return Err(format!("无法写入事务日志（计划已放弃）: {e}"));
    }
    p1_test_event("plan.journal.after");

    let summary = format!(
        "共 {} 项修改（{} 个文件）：{}",
        operations.len(),
        plan_files.len(),
        summaries.join("；")
    );
    Ok(TxPlan {
        tx_id,
        workspace_id: workspace_id.to_string(),
        created_at,
        base,
        files: plan_files,
        summary,
    })
}

/* ----------------------------------------------------------------------------
 * Shared failure / restore helpers
 * -------------------------------------------------------------------------- */

/// Mark a transaction `failed` with `msg` and persist it best-effort. Returns `msg` so
/// callers can `return Err(mark_failed(...))`. Recovery (`p1_tx_recover`) restores the
/// before state for failed transactions.
fn mark_failed(ws: &Ws, rec: &mut TxRecord, msg: &str) -> String {
    rec.state = "failed".to_string();
    rec.updated_at = crate::now_iso();
    rec.error = Some(msg.to_string());
    let _ = save_record(ws, rec);
    msg.to_string()
}

/// Restore one file to its `sha256_before` using the before snapshot. Idempotent: if the
/// file is already at its before hash, no write happens (and a missing snapshot is fine).
///
/// P1-002 WP4 hardening: the transaction writers only ever leave a file at its `before` or
/// `after` hash (atomic per-file writes). If the current bytes hash to anything else, the file
/// was changed externally after the interruption; overwriting it from the snapshot would
/// silently destroy that edit. In that case we refuse and leave the transaction incomplete
/// (`ok:false`) with guidance instead. A missing file is still restored from the snapshot
/// (the file's prior bytes are known and verified by hash).
fn restore_one_to_before(ws: &Ws, rec: &TxRecord, fc: &TxFileChange) -> Result<(), String> {
    let key = normalize_rel(&fc.file)?;
    if key != fc.file {
        return Err("事务记录中的文件路径未规范化".to_string());
    }
    let target = target_path(&ws.project_dir, &key)?;
    let current = match fs::read(&target) {
        Ok(b) => Some(sha256_hex(&b)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(format!("无法读取当前文件: {e}")),
    };
    if current.as_deref() == Some(fc.sha256_before.as_str()) {
        return Ok(()); // already at the pre-edit state
    }
    if let Some(cur) = current.as_deref() {
        if cur != fc.sha256_after.as_str() {
            return Err(format!(
                "当前内容既不是修改前也不是修改后的哈希（疑似在事务中断后被外部修改）；为避免覆盖外部修改，未自动回滚该文件。请先备份/移走该文件，或把快照 {}/snapshots/{}/before/{key} 复制回该文件后再重试恢复",
                display_path(&ws.ws_dir),
                rec.tx_id
            ));
        }
    }
    let snap = read_snapshot(&ws.ws_dir, &rec.tx_id, "before", &key)
        .ok()
        .filter(|b| sha256_hex(b) == fc.sha256_before)
        .ok_or_else(|| "缺少可用的修改前快照，无法恢复到修改前状态".to_string())?;
    atomic_write(&target, &snap)?;
    let disk = fs::read(&target).map_err(|e| format!("恢复后无法读取文件: {e}"))?;
    if sha256_hex(&disk) != fc.sha256_before {
        return Err("恢复后校验 SHA-256 与修改前不一致".to_string());
    }
    Ok(())
}

struct RestoreOutcome {
    files_restored: Vec<String>,
    error: Option<String>,
}

/// Restore every file of `rec` to its before hash, updating `meta` in memory for each file
/// that reached the verified before state. Stops at the first failure.
/// `event_prefix` is `"recover"` or `"cancel"`; after each restored file the P1-003 test-only
/// point `{event_prefix}.after_restore.{index}` is emitted (no-op unless an env hook is set).
fn restore_before_files(
    ws: &Ws,
    rec: &TxRecord,
    meta: &mut Meta,
    event_prefix: &str,
) -> RestoreOutcome {
    let mut files_restored = Vec::new();
    let mut error: Option<String> = None;
    for (idx, fc) in rec.files.iter().enumerate() {
        match restore_one_to_before(ws, rec, fc) {
            Ok(()) => {
                meta.current_hashes
                    .insert(fc.file.clone(), fc.sha256_before.clone());
                files_restored.push(fc.file.clone());
                p1_test_event(&format!("{event_prefix}.after_restore.{idx}"));
            }
            Err(e) => {
                error = Some(format!("{}: {e}", fc.file));
                break;
            }
        }
    }
    RestoreOutcome {
        files_restored,
        error,
    }
}

/* ----------------------------------------------------------------------------
 * Commit
 * -------------------------------------------------------------------------- */

fn crash_sim_enabled_from(v: Option<&str>) -> bool {
    matches!(v, Some("1"))
}

fn crash_sim_enabled() -> bool {
    crash_sim_enabled_from(std::env::var("OPENPCB_P1_TEST_CRASH").ok().as_deref())
}

/// Commit a planned transaction. Honors `OPENPCB_P1_TEST_CRASH=1` (test-only interruption).
fn commit_tx(workspaces_root: &Path, workspace_id: &str, tx_id: &str) -> Result<TxRecord, String> {
    commit_tx_with(workspaces_root, workspace_id, tx_id, crash_sim_enabled())
}

/// Commit implementation with an explicit interruption switch so tests do not need to
/// mutate process-global environment variables (cargo tests run in parallel).
fn commit_tx_with(
    workspaces_root: &Path,
    workspace_id: &str,
    tx_id: &str,
    simulate_interrupt: bool,
) -> Result<TxRecord, String> {
    let _guard = tx_lock();
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    let mut rec = load_record(&ws, tx_id)?;
    if rec.state != "planned" {
        return Err(format!(
            "事务状态为 \"{}\"，只有 planned 状态可以提交",
            rec.state
        ));
    }
    ensure_no_interrupted(&ws, Some(&rec.tx_id))?;

    // ---- 1. Re-validate base hashes, snapshots and recompute the planned contents. ----
    let mut planned: Vec<(String, Vec<u8>)> = Vec::with_capacity(rec.files.len());
    for fc in &rec.files {
        if normalize_rel(&fc.file).map(|k| k != fc.file).unwrap_or(true) {
            return Err(format!(
                "事务日志中的文件路径不安全或未规范化: {}",
                fc.file
            ));
        }
        let (_, disk) = read_verified_file(&ws, &fc.file, &fc.sha256_before, "计划基线")?;
        let before_snap = read_snapshot(&ws.ws_dir, &rec.tx_id, "before", &fc.file)
            .map_err(|e| format!("无法提交：{e}"))?;
        if sha256_hex(&before_snap) != fc.sha256_before {
            return Err(format!("无法提交：修改前快照损坏（{}）", fc.file));
        }
        let text = String::from_utf8(disk)
            .map_err(|_| format!("文件不是有效的 UTF-8 文本: {}", fc.file))?;
        let mut cur = text;
        let mut applied: u32 = 0;
        for op in rec.operations.iter() {
            let op_key = normalize_rel(&op.file)?;
            if op_key != fc.file {
                continue;
            }
            let (next, _) = apply_operation(&cur, &fc.file, op).map_err(|e| {
                format!(
                    "重新计算修改失败（{} {}）: {e}",
                    op.kind, op.reference
                )
            })?;
            cur = next;
            applied += 1;
        }
        if applied != fc.edits {
            return Err(format!(
                "事务日志与操作记录不一致（文件 {} 的编辑次数不符），已中止提交",
                fc.file
            ));
        }
        let bytes = cur.into_bytes();
        if sha256_hex(&bytes) != fc.sha256_after || bytes.len() as u64 != fc.bytes_after {
            return Err(format!(
                "事务日志与重新计算的修改结果不一致（文件 {}），已中止提交；请取消该计划后重新生成",
                fc.file
            ));
        }
        planned.push((fc.file.clone(), bytes));
    }

    // Fault point: commit entry, after validation and before ANY write by commit (the
    // committing journal itself included). On disk the tx is still `planned` here.
    p1_test_event("commit.start");

    // ---- 2. Journal: committing (persisted before any project file is touched). ----
    p1_test_event("commit.journal.before");
    rec.state = "committing".to_string();
    rec.updated_at = crate::now_iso();
    rec.error = None;
    save_record(&ws, &rec).map_err(|e| format!("无法写入事务日志（提交未开始）: {e}"))?;
    p1_test_event("commit.journal.after");

    // ---- 3. Write each target atomically and verify the post-write hash. ----
    for (idx, (file, bytes)) in planned.iter().enumerate() {
        let expected_after = rec.files[idx].sha256_after.clone();
        let point = format!("commit.file.{idx}");
        let path = match resolve_existing_project_file(&ws.project_dir, file) {
            Ok(p) => p,
            Err(e) => {
                let msg = format!("提交失败：无法定位目标文件 {file}（{e}）");
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
        };
        if let Err(e) = atomic_write_at(&path, bytes, Some(&point)) {
            let msg = format!("提交失败：写入文件 {file} 失败（{e}）");
            return Err(mark_failed(&ws, &mut rec, &msg));
        }
        let disk = match fs::read(&path) {
            Ok(d) => d,
            Err(e) => {
                let msg = format!("提交失败：写入后无法读取文件 {file}（{e}）");
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
        };
        if sha256_hex(&disk) != expected_after {
            let msg = format!("提交失败：写入后 SHA-256 校验不一致（{file}）");
            return Err(mark_failed(&ws, &mut rec, &msg));
        }
        p1_test_event(&format!("{point}.after_replace"));
        if simulate_interrupt && idx == 0 {
            // Test-only interruption: leave the journal in `committing` and do NOT restore.
            let msg = "simulated interruption (test only) — run recovery".to_string();
            rec.error = Some(msg.clone());
            rec.updated_at = crate::now_iso();
            let _ = save_record(&ws, &rec);
            return Err(msg);
        }
    }

    p1_test_event("commit.after_all_files");

    // ---- 4. After snapshots (for redo). ----
    for (file, bytes) in &planned {
        if let Err(e) = write_snapshot(&ws.ws_dir, &rec.tx_id, "after", file, bytes) {
            let msg = format!("提交失败：写入提交后快照失败（{file}: {e}）");
            return Err(mark_failed(&ws, &mut rec, &msg));
        }
    }
    p1_test_event("commit.after_snapshots");

    // ---- 5. Update tracked hashes in meta.json. ----
    let mut meta = ws.meta.clone();
    for fc in &rec.files {
        meta.current_hashes
            .insert(fc.file.clone(), fc.sha256_after.clone());
    }
    if let Err(e) = save_meta(&ws.ws_dir, &meta) {
        let msg = format!("提交失败：更新工作区元数据失败（{e}）");
        return Err(mark_failed(&ws, &mut rec, &msg));
    }
    p1_test_event("commit.meta.after");

    // ---- 6. Journal: committed. If this fails the journal stays committing -> recover. ----
    p1_test_event("commit.journal_final.before");
    rec.state = "committed".to_string();
    rec.updated_at = crate::now_iso();
    rec.error = None;
    rec.recovered = false;
    save_record(&ws, &rec).map_err(|e| {
        format!(
            "工程文件已写入，但事务日志写入失败（{e}）；请运行 p1_tx_recover 回滚该事务"
        )
    })?;
    p1_test_event("commit.journal_final.after");
    Ok(rec)
}

/* ----------------------------------------------------------------------------
 * Undo / redo
 * -------------------------------------------------------------------------- */

fn undo_tx(workspaces_root: &Path, workspace_id: &str, tx_id: &str) -> Result<TxRecord, String> {
    let _guard = tx_lock();
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    let mut rec = load_record(&ws, tx_id)?;
    if rec.state != "committed" {
        return Err(format!(
            "事务状态为 \"{}\"，只有 committed 状态可以撤销",
            rec.state
        ));
    }
    ensure_no_interrupted(&ws, Some(&rec.tx_id))?;

    // Validate every file's current hash == after hash and load the before snapshots.
    let mut restores: Vec<(String, Vec<u8>, String)> = Vec::with_capacity(rec.files.len());
    for fc in &rec.files {
        read_verified_file(&ws, &fc.file, &fc.sha256_after, "提交后哈希")
            .map_err(|e| format!("无法撤销：{e}"))?;
        let bytes = read_snapshot(&ws.ws_dir, &rec.tx_id, "before", &fc.file)
            .map_err(|e| format!("无法撤销：{e}"))?;
        if sha256_hex(&bytes) != fc.sha256_before {
            return Err(format!("无法撤销：修改前快照损坏（{}）", fc.file));
        }
        restores.push((fc.file.clone(), bytes, fc.sha256_before.clone()));
    }

    p1_test_event("undo.start");
    p1_test_event("undo.journal.before");
    rec.state = "undoing".to_string();
    rec.updated_at = crate::now_iso();
    rec.error = None;
    save_record(&ws, &rec).map_err(|e| format!("无法写入事务日志（撤销未开始）: {e}"))?;
    p1_test_event("undo.journal.after");

    for (idx, (file, bytes, before_hash)) in restores.iter().enumerate() {
        let point = format!("undo.file.{idx}");
        let path = match resolve_existing_project_file(&ws.project_dir, file) {
            Ok(p) => p,
            Err(e) => {
                let msg = format!("撤销失败：无法定位文件 {file}（{e}）");
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
        };
        if let Err(e) = atomic_write_at(&path, bytes, Some(&point)) {
            let msg = format!("撤销失败：写入文件 {file} 失败（{e}）");
            return Err(mark_failed(&ws, &mut rec, &msg));
        }
        let disk = match fs::read(&path) {
            Ok(d) => d,
            Err(e) => {
                let msg = format!("撤销失败：恢复后无法读取文件 {file}（{e}）");
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
        };
        if sha256_hex(&disk) != *before_hash {
            let msg = format!("撤销失败：恢复后 SHA-256 校验不一致（{file}）");
            return Err(mark_failed(&ws, &mut rec, &msg));
        }
        p1_test_event(&format!("{point}.after_replace"));
    }
    p1_test_event("undo.after_all_files");

    let mut meta = ws.meta.clone();
    for (file, _, before_hash) in &restores {
        meta.current_hashes
            .insert(file.clone(), before_hash.clone());
    }
    if let Err(e) = save_meta(&ws.ws_dir, &meta) {
        let msg = format!("撤销失败：更新工作区元数据失败（{e}）");
        return Err(mark_failed(&ws, &mut rec, &msg));
    }
    p1_test_event("undo.meta.after");

    p1_test_event("undo.journal_final.before");
    rec.state = "undone".to_string();
    rec.undo_count += 1;
    rec.updated_at = crate::now_iso();
    rec.error = None;
    save_record(&ws, &rec).map_err(|e| {
        format!("工程文件已恢复，但事务日志写入失败（{e}）；请运行 p1_tx_recover 完成恢复")
    })?;
    p1_test_event("undo.journal_final.after");
    Ok(rec)
}

fn redo_tx(workspaces_root: &Path, workspace_id: &str, tx_id: &str) -> Result<TxRecord, String> {
    let _guard = tx_lock();
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    let mut rec = load_record(&ws, tx_id)?;
    if rec.state != "undone" {
        return Err(format!(
            "事务状态为 \"{}\"，只有 undone 状态可以重做",
            rec.state
        ));
    }
    ensure_no_interrupted(&ws, Some(&rec.tx_id))?;

    // Validate current hashes == before hashes and load the after snapshots.
    let mut restores: Vec<(String, Vec<u8>, String)> = Vec::with_capacity(rec.files.len());
    for fc in &rec.files {
        read_verified_file(&ws, &fc.file, &fc.sha256_before, "撤销后哈希")
            .map_err(|e| format!("无法重做：{e}"))?;
        let bytes = read_snapshot(&ws.ws_dir, &rec.tx_id, "after", &fc.file)
            .map_err(|e| format!("无法重做：{e}"))?;
        if sha256_hex(&bytes) != fc.sha256_after {
            return Err(format!("无法重做：提交后快照损坏（{}）", fc.file));
        }
        restores.push((fc.file.clone(), bytes, fc.sha256_after.clone()));
    }

    p1_test_event("redo.start");
    p1_test_event("redo.journal.before");
    rec.state = "committing".to_string();
    rec.updated_at = crate::now_iso();
    rec.error = None;
    save_record(&ws, &rec).map_err(|e| format!("无法写入事务日志（重做未开始）: {e}"))?;
    p1_test_event("redo.journal.after");

    for (idx, (file, bytes, after_hash)) in restores.iter().enumerate() {
        let point = format!("redo.file.{idx}");
        let path = match resolve_existing_project_file(&ws.project_dir, file) {
            Ok(p) => p,
            Err(e) => {
                let msg = format!("重做失败：无法定位文件 {file}（{e}）");
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
        };
        if let Err(e) = atomic_write_at(&path, bytes, Some(&point)) {
            let msg = format!("重做失败：写入文件 {file} 失败（{e}）");
            return Err(mark_failed(&ws, &mut rec, &msg));
        }
        let disk = match fs::read(&path) {
            Ok(d) => d,
            Err(e) => {
                let msg = format!("重做失败：写入后无法读取文件 {file}（{e}）");
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
        };
        if sha256_hex(&disk) != *after_hash {
            let msg = format!("重做失败：写入后 SHA-256 校验不一致（{file}）");
            return Err(mark_failed(&ws, &mut rec, &msg));
        }
        p1_test_event(&format!("{point}.after_replace"));
    }
    p1_test_event("redo.after_all_files");

    let mut meta = ws.meta.clone();
    for (file, _, after_hash) in &restores {
        meta.current_hashes.insert(file.clone(), after_hash.clone());
    }
    if let Err(e) = save_meta(&ws.ws_dir, &meta) {
        let msg = format!("重做失败：更新工作区元数据失败（{e}）");
        return Err(mark_failed(&ws, &mut rec, &msg));
    }
    p1_test_event("redo.meta.after");

    p1_test_event("redo.journal_final.before");
    rec.state = "committed".to_string();
    rec.redo_count += 1;
    rec.updated_at = crate::now_iso();
    rec.error = None;
    save_record(&ws, &rec).map_err(|e| {
        format!("工程文件已重做，但事务日志写入失败（{e}）；请运行 p1_tx_recover 回滚该事务")
    })?;
    p1_test_event("redo.journal_final.after");
    Ok(rec)
}

/* ----------------------------------------------------------------------------
 * Cancel
 * -------------------------------------------------------------------------- */

fn cancel_tx(workspaces_root: &Path, workspace_id: &str, tx_id: &str) -> Result<TxRecord, String> {
    let _guard = tx_lock();
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    let mut rec = load_record(&ws, tx_id)?;
    match rec.state.as_str() {
        "planned" => {
            // No project file has been written for a planned tx: just drop snapshots + close.
            rec.state = "cancelled".to_string();
            rec.updated_at = crate::now_iso();
            rec.error = None;
            save_record(&ws, &rec).map_err(|e| format!("无法写入事务日志: {e}"))?;
            remove_tx_snapshots(&ws.ws_dir, &rec.tx_id);
            Ok(rec)
        }
        "committing" | "failed" | "undoing" => {
            // Pre-check: every file must either have a valid before snapshot or already be at
            // its before hash. Nothing is written until this passes.
            for fc in &rec.files {
                let snap_ok = read_snapshot(&ws.ws_dir, &rec.tx_id, "before", &fc.file)
                    .ok()
                    .map(|b| sha256_hex(&b) == fc.sha256_before)
                    .unwrap_or(false);
                if !snap_ok {
                    let already_before = resolve_existing_project_file(&ws.project_dir, &fc.file)
                        .ok()
                        .and_then(|p| fs::read(&p).ok())
                        .map(|b| sha256_hex(&b) == fc.sha256_before)
                        .unwrap_or(false);
                    if !already_before {
                        return Err(format!(
                            "无法取消：缺少可用的修改前快照，且文件 {} 当前不处于修改前状态；请运行 p1_tx_recover 排查",
                            fc.file
                        ));
                    }
                }
            }

            let mut meta = ws.meta.clone();
            let outcome = restore_before_files(&ws, &rec, &mut meta, "cancel");
            if let Some(err) = outcome.error {
                let _ = save_meta(&ws.ws_dir, &meta);
                let msg = format!(
                    "取消失败：恢复修改前状态时出错（{err}）；请运行 p1_tx_recover 继续恢复"
                );
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
            if let Err(e) = save_meta(&ws.ws_dir, &meta) {
                let msg = format!(
                    "取消失败：工程文件已恢复，但更新 meta.json 失败（{e}）；请运行 p1_tx_recover 完成恢复"
                );
                return Err(mark_failed(&ws, &mut rec, &msg));
            }
            rec.state = "cancelled".to_string();
            rec.updated_at = crate::now_iso();
            rec.error = None;
            save_record(&ws, &rec).map_err(|e| {
                format!(
                    "工程文件已恢复，但事务日志写入失败（{e}）；请运行 p1_tx_recover 完成恢复"
                )
            })?;
            remove_tx_snapshots(&ws.ws_dir, &rec.tx_id);
            Ok(rec)
        }
        other => Err(format!(
            "事务状态为 \"{other}\"，不能取消（仅 planned、committing、failed、undoing 状态可取消；已提交的事务请先撤销）"
        )),
    }
}

/* ----------------------------------------------------------------------------
 * Recovery
 * -------------------------------------------------------------------------- */

fn is_incomplete_state(state: &str) -> bool {
    matches!(state, "planned" | "committing" | "undoing" | "failed")
}

/// Detect interrupted/incomplete transactions and restore the before state for each.
/// Idempotent: a second call reports `incomplete: []` / `recovered: []`.
fn recover_workspace(workspaces_root: &Path, workspace_id: &str) -> Result<RecoveryResult, String> {
    let _guard = tx_lock();
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    // Fault point: recovery entry, before journals are scanned and before any file is touched.
    p1_test_event("recover.start");
    let (mut records, issues) = scan_journals(&ws);
    // A corrupt/untrusted journal is reported, never silently treated as "nothing to do".
    // We cannot know which files such a tx touched, so we do not touch any file on its behalf;
    // the other (valid) journals are still recovered normally.
    let warnings: Vec<String> = issues
        .iter()
        .map(|i| {
            format!(
                "事务日志不可用，已跳过且未对其做任何文件改动：tx/{}.json — {}。请人工检查该日志、对应快照与 project/ 内文件；若怀疑曾中断于写入，请用 snapshots/<tx>/before/ 中的快照手动恢复并核对 SHA-256（勿直接删除 meta.json）。",
                i.tx_id, i.reason
            )
        })
        .collect();
    // Oldest first so nested/overlapping transactions unwind in creation order.
    records.sort_by(|a, b| a.tx_id.cmp(&b.tx_id).then_with(|| a.created_at.cmp(&b.created_at)));
    let checked = records.len();
    let mut meta = ws.meta.clone();
    let mut incomplete: Vec<String> = Vec::new();
    let mut recovered: Vec<TxRecovery> = Vec::new();

    for rec in records.iter_mut() {
        if !is_incomplete_state(&rec.state) {
            continue;
        }
        incomplete.push(rec.tx_id.clone());
        let tx_id = rec.tx_id.clone();
        // P1-003 WP3: remove stale atomic-write temp files left by a process killed between
        // temp write and rename (conservative name match, see `cleanup_stale_temps`).
        let _cleaned = cleanup_stale_temps(&ws, rec);

        if rec.state == "planned" {
            // A planned transaction never wrote to the project copy. Close it without
            // touching project files (any external modifications stay untouched).
            rec.state = "recovered".to_string();
            rec.recovered = true;
            rec.updated_at = crate::now_iso();
            rec.error = None;
            match save_record(&ws, rec) {
                Ok(()) => {
                    remove_tx_snapshots(&ws.ws_dir, &tx_id);
                    recovered.push(TxRecovery {
                        tx_id,
                        files_restored: Vec::new(),
                        ok: true,
                        note: "计划阶段未写入任何工程文件，已安全关闭该事务（无需恢复文件）".to_string(),
                    });
                }
                Err(e) => {
                    recovered.push(TxRecovery {
                        tx_id,
                        files_restored: Vec::new(),
                        ok: false,
                        note: format!("无法写入事务日志，事务仍为 planned: {e}"),
                    });
                }
            }
            continue;
        }

        // committing / undoing / failed: restore the before snapshot for every file.
        let outcome = restore_before_files(&ws, rec, &mut meta, "recover");
        if let Some(err) = outcome.error {
            let note = format!("恢复未完成：{err}（事务保持 {} 状态，可稍后重试恢复）", rec.state);
            rec.error = Some(note.clone());
            rec.updated_at = crate::now_iso();
            let _ = save_record(&ws, rec);
            let _ = save_meta(&ws.ws_dir, &meta);
            recovered.push(TxRecovery {
                tx_id,
                files_restored: outcome.files_restored,
                ok: false,
                note,
            });
            continue;
        }
        if let Err(e) = save_meta(&ws.ws_dir, &meta) {
            let note = format!(
                "工程文件已恢复到修改前状态，但更新 meta.json 失败（{e}）；事务未标记 recovered，可重试恢复"
            );
            rec.error = Some(note.clone());
            rec.updated_at = crate::now_iso();
            let _ = save_record(&ws, rec);
            recovered.push(TxRecovery {
                tx_id,
                files_restored: outcome.files_restored,
                ok: false,
                note,
            });
            continue;
        }

        // Fault point: every file is back at its before hash and meta.json has been saved,
        // but the journal still says committing/undoing/failed (not yet marked recovered).
        p1_test_event("recover.before_finalize");

        rec.state = "recovered".to_string();
        rec.recovered = true;
        rec.updated_at = crate::now_iso();
        rec.error = None;
        match save_record(&ws, rec) {
            Ok(()) => {
                remove_tx_snapshots(&ws.ws_dir, &tx_id);
                // Fault point: journal is `recovered` and snapshots are cleaned; the only
                // thing not yet done is returning the RecoveryResult to the caller.
                p1_test_event("recover.after_finalize");
                recovered.push(TxRecovery {
                    tx_id,
                    files_restored: outcome.files_restored,
                    ok: true,
                    note: "已从修改前快照恢复工程文件，事务标记为 recovered；不会自动重放修改，如需继续编辑请重新生成计划".to_string(),
                });
            }
            Err(e) => {
                recovered.push(TxRecovery {
                    tx_id,
                    files_restored: outcome.files_restored,
                    ok: false,
                    note: format!(
                        "工程文件与 meta 已恢复到修改前状态，但事务日志写入失败（{e}）；可重试恢复以完成标记"
                    ),
                });
            }
        }
    }

    Ok(RecoveryResult {
        checked,
        incomplete,
        recovered,
        warnings,
    })
}

/* ----------------------------------------------------------------------------
 * Listing / fetching
 * -------------------------------------------------------------------------- */

fn list_tx(workspaces_root: &Path, workspace_id: &str) -> Result<Vec<TxRecord>, String> {
    let _guard = tx_lock();
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    let mut records = list_records(&ws);
    records.sort_by(|a, b| {
        b.created_at
            .cmp(&a.created_at)
            .then_with(|| b.tx_id.cmp(&a.tx_id))
    });
    Ok(records)
}

fn get_tx(workspaces_root: &Path, workspace_id: &str, tx_id: &str) -> Result<TxRecord, String> {
    let _guard = tx_lock();
    let ws = resolve_workspace(workspaces_root, workspace_id)?;
    load_record(&ws, tx_id)
}

/* ----------------------------------------------------------------------------
 * Tauri commands
 *
 * NOTE: `rename_all = "snake_case"` is required so the JS side invokes these with
 * snake_case arguments (`{ source_root }`, `{ workspace_id, tx_id }`, `{ workspace_id,
 * operations }`), matching the Rust signatures and the snake_case JSON shapes. Tauri's
 * default would otherwise expect camelCase (`sourceRoot`, ...).
 * -------------------------------------------------------------------------- */

#[tauri::command(rename_all = "snake_case")]
pub fn p1_workspace_create(
    state: State<'_, P1TxState>,
    source_root: String,
) -> Result<WorkspaceInfo, String> {
    create_workspace(state.workspaces_root(), &source_root)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_workspace_list(state: State<'_, P1TxState>) -> Result<Vec<WorkspaceInfo>, String> {
    list_workspaces(state.workspaces_root())
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_plan(
    state: State<'_, P1TxState>,
    workspace_id: String,
    operations: Vec<TxOperation>,
) -> Result<TxPlan, String> {
    plan_tx(state.workspaces_root(), &workspace_id, operations)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_commit(
    state: State<'_, P1TxState>,
    workspace_id: String,
    tx_id: String,
) -> Result<TxRecord, String> {
    commit_tx(state.workspaces_root(), &workspace_id, &tx_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_undo(
    state: State<'_, P1TxState>,
    workspace_id: String,
    tx_id: String,
) -> Result<TxRecord, String> {
    undo_tx(state.workspaces_root(), &workspace_id, &tx_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_redo(
    state: State<'_, P1TxState>,
    workspace_id: String,
    tx_id: String,
) -> Result<TxRecord, String> {
    redo_tx(state.workspaces_root(), &workspace_id, &tx_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_cancel(
    state: State<'_, P1TxState>,
    workspace_id: String,
    tx_id: String,
) -> Result<TxRecord, String> {
    cancel_tx(state.workspaces_root(), &workspace_id, &tx_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_recover(
    state: State<'_, P1TxState>,
    workspace_id: String,
) -> Result<RecoveryResult, String> {
    recover_workspace(state.workspaces_root(), &workspace_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_list(
    state: State<'_, P1TxState>,
    workspace_id: String,
) -> Result<Vec<TxRecord>, String> {
    list_tx(state.workspaces_root(), &workspace_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn p1_tx_get(
    state: State<'_, P1TxState>,
    workspace_id: String,
    tx_id: String,
) -> Result<TxRecord, String> {
    get_tx(state.workspaces_root(), &workspace_id, &tx_id)
}

/* ----------------------------------------------------------------------------
 * Tests
 * -------------------------------------------------------------------------- */

#[cfg(test)]
mod tests {
    use super::*;

    static TEST_COUNTER: AtomicU64 = AtomicU64::new(1);

    /* ------------------- P1-003 WP3: fault-point recorder (thread-local) ------------------- */

    // Every `p1_test_event(point)` call records its point on the calling test thread. This lets
    // the reachability test assert the exact order of fault points without mutating process
    // environment variables (cargo runs tests in parallel). Env vars are still what drive the
    // real terminate/pause actions; this recorder is test-build-only and never aborts.
    thread_local! {
        static P1_TEST_POINTS: std::cell::RefCell<Vec<String>> = const { std::cell::RefCell::new(Vec::new()) };
    }

    pub(super) fn record_test_point(point: &str) {
        P1_TEST_POINTS.with(|v| v.borrow_mut().push(point.to_string()));
    }

    fn take_points() -> Vec<String> {
        P1_TEST_POINTS.with(|v| std::mem::take(&mut *v.borrow_mut()))
    }

    /// Synthetic PCB. Deliberately includes:
    /// * a `;` comment with an unbalanced `(` (comment awareness),
    /// * strings containing parentheses, semicolons, escapes and a literal backslash,
    /// * two top-level footprints R1 / R2 with Reference / Value / Datasheet / MPN etc.,
    /// * an `fp_text` and `pad` structure that a naive `find("R1")` would confuse.
    const BOARD: &str = r##"; synthetic P1 test board — comment with unbalanced ( paren
(kicad_pcb (version 20240108) (generator "pcbnew") (generator_version "8.0")
  (general (thickness 1.6))
  (paper "A4")
  (title_block (title "P1 (safe) transaction test \\ demo") (comment 1 "semi ; colon (nested) \"quote\""))
  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (44 "Edge.Cuts" user)
  )
  (setup (pad_to_mask_clearance 0))
  (net 0 "")
  (net 1 "GND")
  (footprint "Resistor_SMD:R_0603_1608Metric" (layer "F.Cu")
    (tstamp 11111111-1111-1111-1111-111111111111)
    (at 10 20)
    (property "Reference" "R1" (at 0 -1.5 0) (layer "F.SilkS")
      (effects (font (size 1 1) (thickness 0.15)))
    )
    (property "Value" "100k" (at 0 1.5 0) (layer "F.Fab") (effects (font (size 1 1))))
    (property "Footprint" "Resistor_SMD:R_0603_1608Metric" (at 0 0 0) (layer "F.Fab") hide)
    (property "Datasheet" "~" (at 0 0 0) (layer "F.Fab") hide)
    (property "Description" "100k resistor (0603) ; not a comment \"quoted\"" (at 0 0 0) (layer "F.Fab") hide)
    (property "MPN" "RC0603FR-07100KL" (at 0 0 0) (layer "F.Fab") hide)
    (fp_text reference "R1" (at 0 -1.5) (layer "F.SilkS") (effects (font (size 1 1))))
    (fp_text value "100k" (at 0 1.5) (layer "F.Fab") (effects (font (size 1 1))))
    (pad "1" smd roundrect (at -0.8 0) (size 0.9 0.95) (layers "F.Cu" "F.Paste" "F.Mask"))
    (pad "2" smd roundrect (at 0.8 0) (size 0.9 0.95) (layers "F.Cu" "F.Paste" "F.Mask"))
    (model "${KICAD8_3DMODEL_DIR}/Resistor_SMD.3dshapes/R_0603_1608Metric.wrl"
      (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))
  )
  (footprint "Resistor_SMD:R_0603_1608Metric" (layer "F.Cu")
    (tstamp 22222222-2222-2222-2222-222222222222)
    (at 30 20)
    (property "Reference" "R2" (at 0 -1.5 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
    (property "Value" "20k" (at 0 1.5 0) (layer "F.Fab") (effects (font (size 1 1))))
    (property "Footprint" "Resistor_SMD:R_0603_1608Metric" (at 0 0 0) (layer "F.Fab") hide)
    (property "Datasheet" "~" (at 0 0 0) (layer "F.Fab") hide)
    (pad "1" smd roundrect (at -0.8 0) (size 0.9 0.95) (layers "F.Cu" "F.Paste" "F.Mask"))
    (pad "2" smd roundrect (at 0.8 0) (size 0.9 0.95) (layers "F.Cu" "F.Paste" "F.Mask"))
  )
  ; inside-root comment with unbalanced ( paren
  (gr_text "Paren ( test ) ; semi \"quote\"" (at 0 0) (layer "F.SilkS") (tstamp 33333333-3333-3333-3333-333333333333))
)
"##;

    /// Synthetic schematic. `lib_symbols` contains nested `(symbol ...)` definitions with
    /// Reference "R"/"#PWR" (which must never be matched by the block finder); the R1/R2
    /// symbol instances are direct children of the root form and carry `in_bom` / `dnp`.
    const SCHEMATIC: &str = r##"; synthetic P1 test schematic — comment with unbalanced ( paren
(kicad_sch (version 20231120) (generator "eeschema") (generator_version "8.0")
  (uuid "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
  (paper "A4")
  (lib_symbols
    (symbol "Device:R" (pin_numbers hide) (pin_names (offset 0)) (in_bom yes) (on_board yes)
      (property "Reference" "R" (at 2.032 0 90) (effects (font (size 1.27 1.27))))
      (property "Value" "R" (at 0 0 90) (effects (font (size 1.27 1.27))))
      (property "Footprint" "" (at -1.778 0 90) (effects (font (size 1.27 1.27)) hide))
      (property "Datasheet" "~" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
      (property "Description" "Resistor (lib symbol)" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
      (symbol "R_0_1"
        (rectangle (start -1.016 -2.54) (end 1.016 2.54) (stroke (width 0.254) (type default)) (fill (type none)))
      )
      (symbol "R_1_1"
        (pin passive line (at 0 3.81 270) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
        (pin passive line (at 0 -3.81 90) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))
      )
    )
    (symbol "power:GND" (power) (pin_names (offset 0)) (in_bom yes) (on_board yes)
      (property "Reference" "#PWR" (at 0 -6.35 0) (effects (font (size 1.27 1.27)) hide))
      (property "Value" "GND" (at 0 -3.81 0) (effects (font (size 1.27 1.27))))
      (property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
      (symbol "GND_0_1"
        (polyline (pts (xy 0 0) (xy 0 -1.27) (xy 1.27 -1.27) (xy 0 -2.54) (xy -1.27 -1.27) (xy 0 -1.27)) (stroke (width 0) (type default)) (fill (type none)))
      )
    )
  )
  (symbol (lib_id "Device:R") (at 100 100 0) (unit 1)
    (in_bom yes) (on_board yes) (dnp no)
    (uuid "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb")
    (property "Reference" "R1" (at 102 98 0) (effects (font (size 1.27 1.27))))
    (property "Value" "100k" (at 102 102 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "Resistor_SMD:R_0603_1608Metric" (at 100 100 0) (effects (font (size 1.27 1.27)) hide))
    (property "Datasheet" "~" (at 100 100 0) (effects (font (size 1.27 1.27)) hide))
    (property "Description" "Resistor (precision) ; semi \"quoted\"" (at 100 100 0) (effects (font (size 1.27 1.27)) hide))
    (pin "1" (uuid "cccccccc-cccc-cccc-cccc-cccccccccccc"))
    (pin "2" (uuid "dddddddd-dddd-dddd-dddd-dddddddddddd"))
    (instances
      (project "demo"
        (path "/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
          (reference "R1") (unit 1)
        )
      )
    )
  )
  ; inside-root comment with unbalanced ( paren
  (symbol (lib_id "Device:R") (at 130 100 0) (unit 1)
    (in_bom yes) (on_board yes) (dnp no)
    (uuid "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee")
    (property "Reference" "R2" (at 132 98 0) (effects (font (size 1.27 1.27))))
    (property "Value" "20k" (at 132 102 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "Resistor_SMD:R_0603_1608Metric" (at 130 100 0) (effects (font (size 1.27 1.27)) hide))
    (property "Datasheet" "~" (at 130 100 0) (effects (font (size 1.27 1.27)) hide))
    (pin "1" (uuid "ffffffff-ffff-ffff-ffff-ffffffffffff"))
    (pin "2" (uuid "99999999-9999-9999-9999-999999999999"))
    (instances (project "demo" (path "/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" (reference "R2") (unit 1))))
  )
  (sheet_instances (path "/" (page "1")))
)
"##;

    struct TestEnv {
        base: PathBuf,
        source: PathBuf,
        workspaces: PathBuf,
    }

    impl TestEnv {
        fn new(tag: &str) -> Self {
            let base = std::env::temp_dir().join(format!(
                "openpcb-p1tx-test-{}-{}-{}",
                tag,
                std::process::id(),
                TEST_COUNTER.fetch_add(1, Ordering::Relaxed)
            ));
            let _ = fs::remove_dir_all(&base);
            let source = base.join("source-project");
            let workspaces = base.join("p1_workspaces");
            fs::create_dir_all(source.join("sub")).unwrap();
            fs::create_dir_all(source.join(".git")).unwrap();
            fs::create_dir_all(source.join("node_modules")).unwrap();
            fs::write(source.join("board.kicad_pcb"), BOARD).unwrap();
            fs::write(source.join("root.kicad_sch"), SCHEMATIC).unwrap();
            fs::write(
                source.join("demo.kicad_pro"),
                "{\"meta\":{\"filename\":\"demo\"}}",
            )
            .unwrap();
            fs::write(
                source.join("sub").join("notes.txt"),
                "not a kicad file, but part of the project\n",
            )
            .unwrap();
            fs::write(source.join(".git").join("config"), "[core]\n").unwrap();
            fs::write(
                source.join("node_modules").join("pkg.js"),
                "module.exports = {};\n",
            )
            .unwrap();
            fs::write(source.join(".hidden-file"), "hidden\n").unwrap();
            Self {
                base,
                source,
                workspaces,
            }
        }

        fn create(&self) -> WorkspaceInfo {
            create_workspace(&self.workspaces, &self.source.to_string_lossy()).unwrap()
        }

        fn board(&self, info: &WorkspaceInfo) -> PathBuf {
            Path::new(&info.root).join("board.kicad_pcb")
        }

        fn sch(&self, info: &WorkspaceInfo) -> PathBuf {
            Path::new(&info.root).join("root.kicad_sch")
        }

        fn read_board(&self, info: &WorkspaceInfo) -> String {
            fs::read_to_string(self.board(info)).unwrap()
        }

        fn read_sch(&self, info: &WorkspaceInfo) -> String {
            fs::read_to_string(self.sch(info)).unwrap()
        }
    }

    impl Drop for TestEnv {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.base);
        }
    }

    fn op(
        kind: &str,
        file: &str,
        reference: &str,
        property: Option<&str>,
        value: &str,
    ) -> TxOperation {
        TxOperation {
            kind: kind.to_string(),
            file: file.to_string(),
            reference: reference.to_string(),
            property: property.map(|s| s.to_string()),
            value: value.to_string(),
        }
    }

    /// The "R1" edit set from the WP5 spec: one PCB property + three schematic edits.
    fn r1_ops() -> Vec<TxOperation> {
        vec![
            op("pcb_set_property", "board.kicad_pcb", "R1", None, "47k"),
            op(
                "sch_set_property",
                "root.kicad_sch",
                "R1",
                Some("Value"),
                "47k",
            ),
            op("sch_set_dnp", "root.kicad_sch", "R1", None, "yes"),
            op("sch_set_in_bom", "root.kicad_sch", "R1", None, "no"),
        ]
    }

    fn ws_dir(info: &WorkspaceInfo) -> PathBuf {
        Path::new(&info.root).parent().unwrap().to_path_buf()
    }

    fn snap(info: &WorkspaceInfo, tx_id: &str, which: &str, rel: &str) -> PathBuf {
        ws_dir(info)
            .join("snapshots")
            .join(tx_id)
            .join(which)
            .join(rel)
    }

    fn walk_rel(root: &Path) -> Vec<String> {
        fn rec(base: &Path, dir: &Path, out: &mut Vec<String>) {
            let mut items: Vec<_> = fs::read_dir(dir)
                .unwrap()
                .filter_map(|e| e.ok())
                .collect();
            items.sort_by_key(|e| e.file_name());
            for item in items {
                let p = item.path();
                if p.is_dir() {
                    let rel = p.strip_prefix(base).unwrap().to_string_lossy().replace('\\', "/");
                    out.push(format!("{rel}/"));
                    rec(base, &p, out);
                } else {
                    out.push(p.strip_prefix(base).unwrap().to_string_lossy().replace('\\', "/"));
                }
            }
        }
        let mut out = Vec::new();
        rec(root, root, &mut out);
        out
    }

    fn tx_path(info: &WorkspaceInfo, tx_id: &str) -> PathBuf {
        ws_dir(info).join("tx").join(format!("{tx_id}.json"))
    }

    /// Load a journal as untyped JSON so tests can tamper with fields the typed structs
    /// would not normally let them change (e.g. a path traversal in `files[].file`).
    fn raw_record(info: &WorkspaceInfo, tx_id: &str) -> serde_json::Value {
        serde_json::from_slice(&fs::read(tx_path(info, tx_id)).unwrap()).unwrap()
    }

    fn write_raw_record(info: &WorkspaceInfo, tx_id: &str, v: &serde_json::Value) {
        fs::write(tx_path(info, tx_id), serde_json::to_vec_pretty(v).unwrap()).unwrap();
    }

    /// Fault injection: force a journal into `state` (e.g. simulate an interruption after all
    /// files were written but before meta/journal were updated). Files/meta are left exactly
    /// as the test set them up.
    fn force_state(info: &WorkspaceInfo, tx_id: &str, state: &str) {
        let mut v = raw_record(info, tx_id);
        v["state"] = serde_json::Value::String(state.to_string());
        v["updated_at"] = serde_json::Value::String(crate::now_iso());
        write_raw_record(info, tx_id, &v);
    }

    /// Hash/file-count consistency check: every regular file in `project/` is tracked in
    /// `meta.current_hashes` with a matching SHA-256, the tracked set equals the file set on
    /// disk, and the count still equals the creation-time `file_count`.
    fn assert_workspace_consistent(info: &WorkspaceInfo) -> Meta {
        let meta = read_meta(&ws_dir(info)).unwrap();
        assert_eq!(meta.info.workspace_id, info.workspace_id);
        let root = Path::new(&info.root);
        let mut files: Vec<String> = walk_rel(root)
            .into_iter()
            .filter(|p| !p.ends_with('/'))
            .collect();
        files.sort();
        let mut tracked: Vec<String> = meta.current_hashes.keys().cloned().collect();
        tracked.sort();
        assert_eq!(files, tracked, "file set on disk vs meta.current_hashes");
        assert_eq!(files.len(), info.file_count, "tracked file count drifted");
        for f in &files {
            let bytes = fs::read(root.join(f)).unwrap();
            assert_eq!(
                meta.current_hashes.get(f).map(String::as_str),
                Some(sha256_hex(&bytes).as_str()),
                "meta.current_hashes is stale for {f}"
            );
        }
        meta
    }

    /* ------------------------------ crypto / diff ------------------------------ */

    #[test]
    fn sha256_matches_known_vectors() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn unified_diff_has_headers_markers_and_three_context_lines() {
        let old = (0..10)
            .map(|i| format!("line{i}"))
            .collect::<Vec<_>>()
            .join("\n");
        let new = old.replace("line5", "line5-new");
        let d = unified_diff("a.txt", &old, &new);
        assert!(d.starts_with("--- a/a.txt\n+++ b/a.txt\n@@ "), "{d}");
        assert!(d.contains("-line5\n"), "{d}");
        assert!(d.contains("+line5-new\n"), "{d}");
        for i in [2usize, 3, 4, 6, 7, 8] {
            assert!(d.contains(&format!(" line{i}\n")), "missing context {i}: {d}");
        }
        assert!(!d.contains(" line0\n"), "context should be bounded: {d}");
        assert!(!d.contains(" line9\n"), "context should be bounded: {d}");
        // Identical content -> headers only, no hunk.
        let same = unified_diff("x", "same", "same");
        assert_eq!(same, "--- a/x\n+++ b/x\n");
    }

    #[test]
    fn crash_sim_flag_parsing_is_exact() {
        assert!(crash_sim_enabled_from(Some("1")));
        for v in [None, Some(""), Some("0"), Some("true"), Some("yes"), Some(" 1")] {
            assert!(!crash_sim_enabled_from(v), "{v:?} must not enable crash sim");
        }
    }

    /* ----------------------------- 1. workspace create ----------------------------- */

    #[test]
    fn workspace_create_copies_files_and_keeps_source_untouched() {
        let env = TestEnv::new("create");
        let source_before = walk_rel(&env.source);
        let board_bytes_before = fs::read(env.source.join("board.kicad_pcb")).unwrap();
        let board_mtime_before = fs::metadata(env.source.join("board.kicad_pcb"))
            .unwrap()
            .modified()
            .unwrap();
        let dir_mtime_before = fs::metadata(&env.source).unwrap().modified().unwrap();

        let info = env.create();

        // Id = sanitized project name + '-' + 8 random hex.
        assert!(info.workspace_id.starts_with("source-project-"), "{}", info.workspace_id);
        let suffix = info.workspace_id.strip_prefix("source-project-").unwrap();
        assert_eq!(suffix.len(), 8);
        assert!(suffix.bytes().all(|b| b.is_ascii_hexdigit()));
        assert!(validate_workspace_id(&info.workspace_id).is_ok());

        // root = absolute <workspaces>/<workspaceId>/project.
        let root = Path::new(&info.root);
        assert!(root.is_absolute());
        let canon_ws_root = env.workspaces.canonicalize().unwrap();
        assert!(
            root.canonicalize().unwrap().starts_with(&canon_ws_root),
            "{}",
            info.root
        );
        assert_eq!(root.file_name().unwrap(), "project");
        assert_eq!(
            root.parent().unwrap().file_name().unwrap().to_str().unwrap(),
            info.workspace_id
        );
        assert!(ws_dir(&info).join("meta.json").exists());

        // Copied: kicad files, .kicad_pro and ordinary project files; skipped: hidden,
        // .git, node_modules.
        let paths: Vec<&str> = info.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(info.file_count, 4, "{paths:?}");
        for expected in ["board.kicad_pcb", "root.kicad_sch", "demo.kicad_pro", "sub/notes.txt"] {
            assert!(paths.contains(&expected), "missing {expected} in {paths:?}");
        }
        assert!(paths
            .iter()
            .all(|p| !p.starts_with('.') && !p.contains(".git") && !p.contains("node_modules")));
        assert!(!root.join(".hidden-file").exists());
        assert!(!root.join(".git").exists());
        assert!(!root.join("node_modules").exists());
        assert_eq!(fs::read(root.join("board.kicad_pcb")).unwrap(), board_bytes_before);
        assert_eq!(
            fs::read_to_string(root.join("sub").join("notes.txt")).unwrap(),
            "not a kicad file, but part of the project\n"
        );

        // Per-file hashes / sizes match both list and meta.
        let expected_total: u64 = info.files.iter().map(|f| f.size).sum();
        assert_eq!(info.total_bytes, expected_total);
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes.len(), 4);
        for f in &info.files {
            let bytes = fs::read(root.join(&f.path)).unwrap();
            assert_eq!(f.sha256, sha256_hex(&bytes), "hash mismatch for {}", f.path);
            assert_eq!(f.size, bytes.len() as u64);
            assert_eq!(meta.current_hashes.get(&f.path), Some(&f.sha256));
        }
        assert_eq!(meta.info.workspace_id, info.workspace_id);
        assert_eq!(meta.info.root, info.root);
        assert_eq!(
            meta.info.source_root,
            display_path(&env.source.canonicalize().unwrap())
        );
        assert_eq!(meta.info.files.len(), 4);
        assert!(info.created_at.ends_with('Z'));

        // Source untouched: bytes, mtimes, directory listing.
        assert_eq!(walk_rel(&env.source), source_before);
        assert_eq!(fs::read(env.source.join("board.kicad_pcb")).unwrap(), board_bytes_before);
        assert_eq!(
            fs::metadata(env.source.join("board.kicad_pcb")).unwrap().modified().unwrap(),
            board_mtime_before
        );
        assert_eq!(fs::metadata(&env.source).unwrap().modified().unwrap(), dir_mtime_before);

        // List reads existing workspaces from disk.
        let listed = list_workspaces(&env.workspaces).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].workspace_id, info.workspace_id);
        assert_eq!(listed[0].root, info.root);

        // Invalid sources are rejected with the documented messages.
        let empty = env.base.join("empty-dir");
        fs::create_dir_all(&empty).unwrap();
        let e = create_workspace(&env.workspaces, &empty.to_string_lossy()).unwrap_err();
        assert!(e.contains("不是有效的 KiCad 工程目录"), "{e}");
        assert!(create_workspace(&env.workspaces, "relative/dir").is_err());
        assert!(create_workspace(&env.workspaces, &env.source.join("board.kicad_pcb").to_string_lossy()).is_err());
        assert!(create_workspace(&env.workspaces, &env.base.join("does-not-exist").to_string_lossy()).is_err());
        // Rejected creates must not leave a workspace behind.
        assert_eq!(list_workspaces(&env.workspaces).unwrap().len(), 1);
    }

    /* ------------------------------- 2. plan ------------------------------- */

    #[test]
    fn plan_is_localized_diffed_and_does_not_touch_project() {
        let env = TestEnv::new("plan");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let sch_before = fs::read(env.sch(&info)).unwrap();

        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();

        assert!(plan.tx_id.starts_with("tx-"), "{}", plan.tx_id);
        assert_eq!(plan.workspace_id, info.workspace_id);
        assert_eq!(plan.created_at.len(), 20);
        assert_eq!(plan.base.len(), 2);
        assert_eq!(plan.base["board.kicad_pcb"], sha256_hex(&board_before));
        assert_eq!(plan.base["root.kicad_sch"], sha256_hex(&sch_before));
        assert_eq!(plan.files.len(), 2);
        assert!(plan.summary.contains("pcb_set_property"), "{}", plan.summary);
        assert!(plan.summary.contains("sch_set_dnp"), "{}", plan.summary);
        assert!(plan.summary.contains("47k"), "{}", plan.summary);

        let pcb = plan.files.iter().find(|f| f.file == "board.kicad_pcb").unwrap();
        assert_eq!(pcb.edits, 1);
        assert_eq!(pcb.bytes_before as usize, board_before.len());
        assert_eq!(pcb.sha256_before, sha256_hex(&board_before));
        assert_ne!(pcb.sha256_before, pcb.sha256_after);
        assert!(pcb.diff.contains("--- a/board.kicad_pcb\n"), "{}", pcb.diff);
        assert!(pcb.diff.contains("+++ b/board.kicad_pcb\n"), "{}", pcb.diff);
        assert!(pcb.diff.contains("@@ -"), "{}", pcb.diff);
        assert!(pcb.diff.contains("-    (property \"Value\" \"100k\""), "{}", pcb.diff);
        assert!(pcb.diff.contains("+    (property \"Value\" \"47k\""), "{}", pcb.diff);
        // R1's MPN (a non-default property) is not touched by a Value edit.
        assert!(!pcb.diff.contains("MPN"));

        let sch = plan.files.iter().find(|f| f.file == "root.kicad_sch").unwrap();
        assert_eq!(sch.edits, 3);
        assert_eq!(sch.sha256_before, sha256_hex(&sch_before));
        assert!(sch.diff.contains("--- a/root.kicad_sch\n"));
        assert!(sch.diff.contains("+++ b/root.kicad_sch\n"));
        assert!(sch.diff.contains("-    (property \"Value\" \"100k\""), "{}", sch.diff);
        assert!(sch.diff.contains("+    (property \"Value\" \"47k\""), "{}", sch.diff);
        assert!(sch.diff.contains("-    (in_bom yes) (on_board yes) (dnp no)"), "{}", sch.diff);
        assert!(sch.diff.contains("+    (in_bom no) (on_board yes) (dnp yes)"), "{}", sch.diff);
        // R2's identical flag line and 20k Value remain (only context / not modified).
        let removed_flag_lines: Vec<&str> =
            sch.diff.lines().filter(|l| l.starts_with("-    (in_bom")).collect();
        assert_eq!(removed_flag_lines.len(), 1, "{}", sch.diff);
        assert!(!sch.diff.lines().any(|l| l.starts_with("-    (property \"Value\" \"20k\"")), "{}", sch.diff);
        // The single common-prefix/suffix hunk spans from the R1 flags line to the R1 Value
        // line, so identical R1 Reference/Footprint/Datasheet lines inside the middle appear
        // as both '-' and '+' (still unchanged in the result); R2 stays outside in the suffix.
        assert!(sch.diff.lines().any(|l| l == "+    (property \"Reference\" \"R1\" (at 102 98 0) (effects (font (size 1.27 1.27))))"), "{}", sch.diff);
        assert!(!sch.diff.contains("Reference\" \"R2\""), "R2 block must stay out of the diff: {}", sch.diff);

        // Project files were NOT modified by planning.
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&board_before));
        assert_eq!(meta.current_hashes["root.kicad_sch"], sha256_hex(&sch_before));

        // Journal + before snapshots exist; no after snapshot yet.
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "planned");
        assert_eq!(rec.workspace_id, info.workspace_id);
        assert_eq!(rec.operations, r1_ops());
        assert_eq!(rec.files, plan.files);
        assert_eq!(rec.undo_count, 0);
        assert_eq!(rec.redo_count, 0);
        assert!(!rec.recovered);
        assert_eq!(rec.error, None);
        assert_eq!(rec.created_at, rec.updated_at);
        assert!(ws_dir(&info).join("tx").join(format!("{}.json", plan.tx_id)).exists());
        assert_eq!(fs::read(snap(&info, &plan.tx_id, "before", "board.kicad_pcb")).unwrap(), board_before);
        assert_eq!(fs::read(snap(&info, &plan.tx_id, "before", "root.kicad_sch")).unwrap(), sch_before);
        assert!(!snap(&info, &plan.tx_id, "after", "board.kicad_pcb").exists());
        assert!(!snap(&info, &plan.tx_id, "after", "root.kicad_sch").exists());

        let listed = list_tx(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].tx_id, plan.tx_id);
    }

    /* ------------------------------- 3. commit ------------------------------- */

    #[test]
    fn commit_writes_changes_updates_meta_and_after_snapshots() {
        let env = TestEnv::new("commit");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let sch_before = fs::read(env.sch(&info)).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();

        let rec = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committed");
        assert_eq!(rec.error, None);
        assert!(!rec.recovered);
        assert_eq!(rec.undo_count, 0);
        assert_eq!(rec.redo_count, 0);
        assert_eq!(rec.operations, r1_ops());
        assert_eq!(rec.files, plan.files);
        assert_eq!(rec.created_at, plan.created_at);

        let board_after = fs::read(env.board(&info)).unwrap();
        let sch_after = fs::read(env.sch(&info)).unwrap();
        let pcb = plan.files.iter().find(|f| f.file == "board.kicad_pcb").unwrap();
        let sch = plan.files.iter().find(|f| f.file == "root.kicad_sch").unwrap();
        assert_eq!(sha256_hex(&board_after), pcb.sha256_after);
        assert_eq!(board_after.len() as u64, pcb.bytes_after);
        assert_eq!(sha256_hex(&sch_after), sch.sha256_after);
        assert_eq!(sch_after.len() as u64, sch.bytes_after);
        assert_ne!(board_after, board_before);
        assert_ne!(sch_after, sch_before);

        // Board: only R1's Value changed.
        let b = String::from_utf8(board_after.clone()).unwrap();
        assert!(b.contains("(property \"Value\" \"47k\" (at 0 1.5 0)"), "{b}");
        assert!(b.contains("(property \"Value\" \"20k\" (at 0 1.5 0)"), "R2 must stay 20k: {b}");
        assert!(b.contains("(property \"Reference\" \"R1\" (at 0 -1.5 0)"), "{b}");
        assert!(b.contains("(property \"Reference\" \"R2\" (at 0 -1.5 0)"), "{b}");
        assert!(b.contains("(property \"MPN\" \"RC0603FR-07100KL\""), "{b}");
        assert!(b.contains("(property \"Description\" \"100k resistor (0603) ; not a comment \\\"quoted\\\"\""), "{b}");
        assert_eq!(b.matches("(property \"Value\" \"47k\"").count(), 1);

        // Schematic: R1 Value/dnp/in_bom changed; R2 and lib_symbols untouched.
        let s = String::from_utf8(sch_after.clone()).unwrap();
        assert!(s.contains("(property \"Value\" \"47k\" (at 102 102 0)"), "{s}");
        assert!(s.contains("(property \"Value\" \"20k\" (at 132 102 0)"), "R2 must stay 20k: {s}");
        assert!(s.contains("(in_bom no) (on_board yes) (dnp yes)\n    (uuid \"bbbbbbbb"), "{s}");
        assert!(s.contains("(in_bom yes) (on_board yes) (dnp no)\n    (uuid \"eeeeeeee"), "R2 flags untouched: {s}");
        assert!(s.contains("(property \"Value\" \"R\" (at 0 0 90)"), "lib_symbol Value untouched: {s}");
        assert!(s.contains("(property \"Reference\" \"R\" (at 2.032 0 90)"), "lib_symbol Reference untouched: {s}");
        assert!(s.contains("(property \"Reference\" \"#PWR\""), "lib_symbol power ref untouched: {s}");
        assert_eq!(s.matches("(property \"Value\" \"47k\"").count(), 1);
        assert_eq!(s.matches("(dnp yes)").count(), 1);
        assert_eq!(s.matches("(in_bom no)").count(), 1);

        // Meta tracked hashes updated; original files list/hashes remain the creation snapshot.
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], pcb.sha256_after);
        assert_eq!(meta.current_hashes["root.kicad_sch"], sch.sha256_after);
        assert_eq!(meta.info.file_count, 4);
        assert_eq!(meta.info.files.len(), 4);
        assert_eq!(
            meta.info.files.iter().find(|f| f.path == "board.kicad_pcb").unwrap().sha256,
            pcb.sha256_before
        );

        // After snapshots exist and hold the committed bytes; before snapshots still hold originals.
        assert_eq!(fs::read(snap(&info, &plan.tx_id, "after", "board.kicad_pcb")).unwrap(), board_after);
        assert_eq!(fs::read(snap(&info, &plan.tx_id, "after", "root.kicad_sch")).unwrap(), sch_after);
        assert_eq!(fs::read(snap(&info, &plan.tx_id, "before", "board.kicad_pcb")).unwrap(), board_before);
        assert_eq!(fs::read(snap(&info, &plan.tx_id, "before", "root.kicad_sch")).unwrap(), sch_before);

        // Journal on disk says committed; committing it again is refused.
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committed");
        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("只有 planned"), "{e}");
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_after);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_after);

        // A second transaction on the committed state works; list is newest-first.
        std::thread::sleep(std::time::Duration::from_millis(5));
        let plan2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R2", None, "33k")],
        )
        .unwrap();
        assert_eq!(plan2.base["board.kicad_pcb"], pcb.sha256_after);
        std::thread::sleep(std::time::Duration::from_millis(5));
        let plan3 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R2", None, "22k")],
        )
        .unwrap();
        let listed = list_tx(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(listed.len(), 3);
        assert_eq!(listed[0].tx_id, plan3.tx_id, "newest first");
        assert_eq!(listed[1].tx_id, plan2.tx_id);
        assert_eq!(listed[2].tx_id, plan.tx_id);
    }

    /* --------------------------- 4. undo / redo --------------------------- */

    #[test]
    fn undo_restores_original_bytes_and_redo_reapplies_with_counts() {
        let env = TestEnv::new("undo-redo");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let sch_before = fs::read(env.sch(&info)).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let board_after = fs::read(env.board(&info)).unwrap();
        let sch_after = fs::read(env.sch(&info)).unwrap();
        let pcb = plan.files.iter().find(|f| f.file == "board.kicad_pcb").unwrap();
        let sch = plan.files.iter().find(|f| f.file == "root.kicad_sch").unwrap();

        // Undo -> exact original bytes, meta back to before hashes, state undone, count 1.
        let undone = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(undone.state, "undone");
        assert_eq!(undone.undo_count, 1);
        assert_eq!(undone.redo_count, 0);
        assert_eq!(undone.error, None);
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        assert_eq!(sha256_hex(&fs::read(env.board(&info)).unwrap()), pcb.sha256_before);
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], pcb.sha256_before);
        assert_eq!(meta.current_hashes["root.kicad_sch"], sch.sha256_before);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "undone");
        // Undo again is refused while undone.
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("只有 committed"), "{e}");

        // Redo -> exact committed bytes, meta back to after hashes, state committed.
        let redone = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(redone.state, "committed");
        assert_eq!(redone.undo_count, 1);
        assert_eq!(redone.redo_count, 1);
        assert_eq!(redone.error, None);
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_after);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_after);
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], pcb.sha256_after);
        assert_eq!(meta.current_hashes["root.kicad_sch"], sch.sha256_after);
        // Redo again is refused while committed.
        let e = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("只有 undone"), "{e}");
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_after);

        // A second undo/redo cycle keeps incrementing counts.
        let undone2 = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(undone2.state, "undone");
        assert_eq!(undone2.undo_count, 2);
        assert_eq!(undone2.redo_count, 1);
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        let redone2 = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(redone2.state, "committed");
        assert_eq!(redone2.undo_count, 2);
        assert_eq!(redone2.redo_count, 2);
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_after);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_after);
    }

    /* --------------------------- 5. conflict detection --------------------------- */

    #[test]
    fn external_modification_after_plan_is_a_commit_conflict() {
        let env = TestEnv::new("commit-conflict");
        let info = env.create();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let path = env.board(&info);
        let mut external = fs::read(&path).unwrap();
        external.extend_from_slice(b"\n; user edited the workspace copy externally\n");
        fs::write(&path, &external).unwrap();

        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突"), "{e}");
        assert!(e.contains("board.kicad_pcb"), "{e}");
        // Nothing was overwritten, no journal state transition, no after snapshot.
        assert_eq!(fs::read(&path).unwrap(), external);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "planned");
        assert!(!snap(&info, &plan.tx_id, "after", "board.kicad_pcb").exists());
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], plan.base["board.kicad_pcb"]);

        // A second file conflict (schematic) is also detected before any write.
        let env2 = TestEnv::new("commit-conflict-sch");
        let info2 = env2.create();
        let plan2 = plan_tx(&env2.workspaces, &info2.workspace_id, r1_ops()).unwrap();
        let sp = env2.sch(&info2);
        let mut ext2 = fs::read(&sp).unwrap();
        ext2.extend_from_slice(b"\n; external schematic edit\n");
        fs::write(&sp, &ext2).unwrap();
        let e = commit_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("root.kicad_sch"), "{e}");
        assert_eq!(fs::read(env2.board(&info2)).unwrap(), BOARD.as_bytes());
        assert_eq!(fs::read(&sp).unwrap(), ext2);

        // Planning against an already externally-modified file is refused too.
        let env3 = TestEnv::new("plan-conflict");
        let info3 = env3.create();
        let bp = env3.board(&info3);
        let mut ext3 = fs::read(&bp).unwrap();
        ext3.extend_from_slice(b"\n; external before plan\n");
        fs::write(&bp, &ext3).unwrap();
        let e = plan_tx(
            &env3.workspaces,
            &info3.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("冲突"), "{e}");
        assert_eq!(fs::read(&bp).unwrap(), ext3);
        assert!(list_tx(&env3.workspaces, &info3.workspace_id).unwrap().is_empty());
    }

    /* --------------------------- 6. crash + recovery --------------------------- */

    #[test]
    fn simulated_interruption_is_detected_and_recovered_idempotently() {
        let env = TestEnv::new("crash");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let sch_before = fs::read(env.sch(&info)).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let ws = ws_dir(&info);
        let board_planned_after = shas(&plan, "board.kicad_pcb").1;
        let sch_planned_after = shas(&plan, "root.kicad_sch").1;

        // Simulated crash: journal committing + first target file written, then Err, no restore.
        let e = commit_tx_with(&env.workspaces, &info.workspace_id, &plan.tx_id, true).unwrap_err();
        assert!(e.contains("simulated interruption"), "{e}");
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committing");
        assert!(rec.error.as_deref().unwrap_or("").contains("simulated interruption"), "{:?}", rec.error);
        // First planned file (board) was written and verified; second (sch) untouched.
        assert_eq!(sha256_hex(&fs::read(env.board(&info)).unwrap()), board_planned_after);
        assert_eq!(sha256_hex(&fs::read(env.sch(&info)).unwrap()), shas(&plan, "root.kicad_sch").0);
        assert_ne!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        let _ = sch_planned_after;
        // Meta still tracks the before hashes; no after snapshots were written.
        let meta = read_meta(&ws).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], shas(&plan, "board.kicad_pcb").0);
        assert_eq!(meta.current_hashes["root.kicad_sch"], shas(&plan, "root.kicad_sch").0);
        assert!(!snap(&info, &plan.tx_id, "after", "board.kicad_pcb").exists());

        // While an interrupted transaction exists, new mutations are refused with a recovery hint.
        for (name, res) in [
            (
                "plan",
                plan_tx(
                    &env.workspaces,
                    &info.workspace_id,
                    vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
                )
                .map(|_| ()),
            ),
            (
                "commit",
                commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).map(|_| ()),
            ),
            (
                "undo",
                undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).map(|_| ()),
            ),
            (
                "redo",
                redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).map(|_| ()),
            ),
        ] {
            let e = res.expect_err(&format!("{name} must be refused while a tx is committing"));
            assert!(
                e.contains("未完成的事务") || e.contains("只有") || e.contains("planned"),
                "{name}: {e}"
            );
        }
        assert!(
            plan_tx(
                &env.workspaces,
                &info.workspace_id,
                vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
            )
            .unwrap_err()
            .contains("p1_tx_recover")
        );

        // Recovery detects, restores, updates meta, marks recovered.
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.checked, 1);
        assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
        assert_eq!(r.recovered.len(), 1);
        let rr = &r.recovered[0];
        assert_eq!(rr.tx_id, plan.tx_id);
        assert!(rr.ok, "recovery failed: {}", rr.note);
        assert!(rr.files_restored.contains(&"board.kicad_pcb".to_string()), "{:?}", rr.files_restored);
        assert!(rr.files_restored.contains(&"root.kicad_sch".to_string()), "{:?}", rr.files_restored);
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        let meta = read_meta(&ws).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], shas(&plan, "board.kicad_pcb").0);
        assert_eq!(meta.current_hashes["root.kicad_sch"], shas(&plan, "root.kicad_sch").0);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "recovered");
        assert!(rec.recovered);
        assert_eq!(rec.error, None);
        assert!(!ws.join("snapshots").join(&plan.tx_id).exists(), "snapshots cleaned up");

        // Second recovery: clean and idempotent (no rewrite, no incomplete).
        let r2 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r2.checked, 1);
        assert!(r2.incomplete.is_empty(), "{:?}", r2.incomplete);
        assert!(r2.recovered.is_empty());
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);

        // Recovered is terminal: no undo/redo/cancel/commit.
        for (name, res) in [
            ("undo", undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id)),
            ("redo", redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id)),
            ("cancel", cancel_tx(&env.workspaces, &info.workspace_id, &plan.tx_id)),
            ("commit", commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id)),
        ] {
            assert!(res.is_err(), "{name} must be refused after recovery");
        }
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);

        // After recovery the workspace hashes are usable again: a fresh plan/commit works.
        let plan2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "12k")],
        )
        .unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap();
        assert!(env.read_board(&info).contains("(property \"Value\" \"12k\""));
        assert!(env.read_sch(&info).contains("(in_bom yes) (on_board yes) (dnp no)"));
        assert_eq!(
            fs::read(snap(&info, &plan2.tx_id, "before", "board.kicad_pcb")).unwrap(),
            board_before
        );
    }

    fn shas(plan: &TxPlan, file: &str) -> (String, String) {
        let f = plan.files.iter().find(|f| f.file == file).unwrap();
        (f.sha256_before.clone(), f.sha256_after.clone())
    }

    #[test]
    fn recovery_closes_an_abandoned_planned_tx_without_touching_files() {
        let env = TestEnv::new("recover-planned");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let ws = ws_dir(&info);
        assert!(ws.join("snapshots").join(&plan.tx_id).exists());

        // Even if the user edited the copy after planning, a planned tx never wrote anything,
        // so recovery must close it without clobbering that external edit.
        let external = b"external edit after plan, never committed\n".to_vec();
        fs::write(env.board(&info), &external).unwrap();
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.checked, 1);
        assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
        assert_eq!(r.recovered.len(), 1);
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert!(r.recovered[0].files_restored.is_empty());
        assert_eq!(fs::read(env.board(&info)).unwrap(), external);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), SCHEMATIC.as_bytes());
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "recovered");
        assert!(rec.recovered);
        assert!(!ws.join("snapshots").join(&plan.tx_id).exists());
        let r2 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r2.incomplete.is_empty());
        assert!(r2.recovered.is_empty());
        assert_eq!(r2.checked, 1);
        let _ = board_before;
    }

    #[test]
    fn recovery_restores_failed_and_undoing_transactions() {
        // failed: simulate a journal that recorded a write failure after the first write.
        let env = TestEnv::new("recover-failed");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let sch_before = fs::read(env.sch(&info)).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx_with(&env.workspaces, &info.workspace_id, &plan.tx_id, true).unwrap_err();
        let ws = resolve_workspace(&env.workspaces, &info.workspace_id).unwrap();
        let mut rec = load_record(&ws, &plan.tx_id).unwrap();
        rec.state = "failed".to_string();
        rec.error = Some("模拟写入失败（测试）".to_string());
        rec.updated_at = crate::now_iso();
        save_record(&ws, &rec).unwrap();

        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
        assert_eq!(r.recovered.len(), 1);
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "recovered");
        assert!(rec.recovered);
        assert_eq!(rec.error, None);

        // undoing: simulate a crash in the middle of an undo (meta still says after, file before).
        let env2 = TestEnv::new("recover-undoing");
        let info2 = env2.create();
        let plan2 = plan_tx(&env2.workspaces, &info2.workspace_id, r1_ops()).unwrap();
        commit_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap();
        let board_after = fs::read(env2.board(&info2)).unwrap();
        let ws2 = resolve_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        let mut rec2 = load_record(&ws2, &plan2.tx_id).unwrap();
        rec2.state = "undoing".to_string();
        rec2.updated_at = crate::now_iso();
        save_record(&ws2, &rec2).unwrap();
        // Crash after writing the first file's before-bytes, before meta/journal were updated.
        fs::write(env2.board(&info2), fs::read(snap(&info2, &plan2.tx_id, "before", "board.kicad_pcb")).unwrap()).unwrap();
        // san check: board is back to before while sch still holds after.
        assert_ne!(fs::read(env2.sch(&info2)).unwrap().as_slice(), fs::read(snap(&info2, &plan2.tx_id, "before", "root.kicad_sch")).unwrap().as_slice());
        let r2 = recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        assert_eq!(r2.incomplete, vec![plan2.tx_id.clone()]);
        assert!(r2.recovered[0].ok, "{}", r2.recovered[0].note);
        assert_eq!(r2.recovered[0].files_restored.len(), 2, "{:?}", r2.recovered[0].files_restored);
        assert_eq!(sha256_hex(&fs::read(env2.board(&info2)).unwrap()), plan2.base["board.kicad_pcb"]);
        assert_eq!(sha256_hex(&fs::read(env2.sch(&info2)).unwrap()), plan2.base["root.kicad_sch"]);
        let meta2 = read_meta(&ws_dir(&info2)).unwrap();
        assert_eq!(meta2.current_hashes["board.kicad_pcb"], plan2.base["board.kicad_pcb"]);
        assert_eq!(meta2.current_hashes["root.kicad_sch"], plan2.base["root.kicad_sch"]);
        assert_eq!(get_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap().state, "recovered");
        let _ = board_after;
    }

    /* --------------------------- 7. cancel --------------------------- */

    #[test]
    fn cancel_planned_removes_snapshot_and_cancel_interrupted_restores_files() {
        let env = TestEnv::new("cancel");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let sch_before = fs::read(env.sch(&info)).unwrap();
        let ws = ws_dir(&info);

        // Cancel a planned tx: snapshot removed, journal kept as cancelled, project untouched.
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        assert!(ws.join("snapshots").join(&plan.tx_id).exists());
        let cancelled = cancel_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(cancelled.state, "cancelled");
        assert_eq!(cancelled.error, None);
        assert!(!ws.join("snapshots").join(&plan.tx_id).exists(), "planned cancel must remove snapshots");
        assert!(ws.join("tx").join(format!("{}.json", plan.tx_id)).exists(), "journal record is kept");
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "cancelled");
        // Cancelled cannot be committed or cancelled again.
        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("planned"), "{e}");
        let e = cancel_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("不能取消"), "{e}");

        // Cancel after a simulated interruption: restores files + meta, marks cancelled.
        let plan2 = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx_with(&env.workspaces, &info.workspace_id, &plan2.tx_id, true).unwrap_err();
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap().state, "committing");
        assert_ne!(fs::read(env.board(&info)).unwrap(), board_before);
        let c2 = cancel_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap();
        assert_eq!(c2.state, "cancelled");
        assert_eq!(c2.error, None);
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        let meta = read_meta(&ws).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], plan2.base["board.kicad_pcb"]);
        assert_eq!(meta.current_hashes["root.kicad_sch"], plan2.base["root.kicad_sch"]);
        assert!(!ws.join("snapshots").join(&plan2.tx_id).exists());
        // Nothing left for recovery to do.
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r.incomplete.is_empty(), "{:?}", r.incomplete);
        assert!(r.recovered.is_empty());

        // Committed transactions cannot be cancelled (use undo first).
        let plan3 = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan3.tx_id).unwrap();
        let e = cancel_tx(&env.workspaces, &info.workspace_id, &plan3.tx_id).unwrap_err();
        assert!(e.contains("不能取消"), "{e}");
        assert!(env.read_board(&info).contains("(property \"Value\" \"47k\""));

        // Undone transactions cannot be cancelled either.
        undo_tx(&env.workspaces, &info.workspace_id, &plan3.tx_id).unwrap();
        let e = cancel_tx(&env.workspaces, &info.workspace_id, &plan3.tx_id).unwrap_err();
        assert!(e.contains("不能取消"), "{e}");
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan3.tx_id).unwrap().state, "undone");
    }

    /* --------------------------- 8. unsafe paths / targets --------------------------- */

    #[test]
    fn rejects_unsafe_ids_paths_and_unknown_targets() {
        let env = TestEnv::new("unsafe");
        let info = env.create();

        // Invalid workspace ids (traversal, separators, drive letters, dots, spaces, empty).
        for bad in [
            "../escape", "a/b", "a\\b", "C:\\Windows", "..", ".", ".hidden", "", "bad id",
            "bad:name", "bad\u{0}name",
        ] {
            assert!(plan_tx(&env.workspaces, bad, r1_ops()).is_err(), "ws id {bad:?}");
            assert!(list_tx(&env.workspaces, bad).is_err(), "ws id {bad:?}");
            assert!(get_tx(&env.workspaces, bad, "tx-x").is_err(), "ws id {bad:?}");
            assert!(recover_workspace(&env.workspaces, bad).is_err(), "ws id {bad:?}");
        }
        // Well-formed but non-existent workspace.
        let e = plan_tx(&env.workspaces, "no-such-ws", r1_ops()).unwrap_err();
        assert!(e.contains("工作区不存在"), "{e}");
        assert!(list_workspaces(&env.workspaces).unwrap().len() == 1);
        // A file (not a directory) under the workspaces root is not a workspace.
        fs::write(env.workspaces.join("not-a-workspace"), "x").unwrap();
        assert!(list_tx(&env.workspaces, "not-a-workspace").is_err());

        // Invalid tx ids for get/commit/undo/redo/cancel.
        for bad in ["../meta", "..", "tx/../meta", "a/b", "C:tx", ".hidden", ""] {
            assert!(get_tx(&env.workspaces, &info.workspace_id, bad).is_err(), "tx id {bad:?}");
            assert!(commit_tx(&env.workspaces, &info.workspace_id, bad).is_err(), "tx id {bad:?}");
            assert!(undo_tx(&env.workspaces, &info.workspace_id, bad).is_err(), "tx id {bad:?}");
            assert!(redo_tx(&env.workspaces, &info.workspace_id, bad).is_err(), "tx id {bad:?}");
            assert!(cancel_tx(&env.workspaces, &info.workspace_id, bad).is_err(), "tx id {bad:?}");
        }

        // Unsafe relative file paths in operations.
        for bad in [
            "../meta.json",
            "..\\meta.json",
            "sub/../../board.kicad_pcb",
            "/etc/passwd",
            "C:/Windows/win.ini",
            "C:\\Windows\\win.ini",
            "C:board.kicad_pcb",
            "",
            ".",
            "./board.kicad_pcb",
            "board.kicad_pcb/../../meta.json",
            "snapshots/x.kicad_pcb",
        ] {
            let e = plan_tx(
                &env.workspaces,
                &info.workspace_id,
                vec![op("pcb_set_property", bad, "R1", None, "1k")],
            )
            .unwrap_err();
            assert!(
                e.contains("路径") || e.contains("文件") || e.contains("未纳入工作区"),
                "unexpected error for {bad:?}: {e}"
            );
        }

        // Unknown / untracked files.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "missing.kicad_pcb", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("未纳入工作区") || e.contains("不存在"), "{e}");
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "meta.json", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("未纳入工作区"), "{e}");

        // Unknown reference.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R999", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("未找到") && e.contains("R999"), "{e}");
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_dnp", "root.kicad_sch", "R999", None, "yes")],
        )
        .unwrap_err();
        assert!(e.contains("未找到") && e.contains("R999"), "{e}");

        // Unsupported kinds / wrong file extension.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_delete_footprint", "board.kicad_pcb", "R1", None, "x")],
        )
        .unwrap_err();
        assert!(e.contains("不支持的操作类型"), "{e}");
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_property", "board.kicad_pcb", "R1", None, "x")],
        )
        .unwrap_err();
        assert!(e.contains("只能用于 .kicad_sch"), "{e}");
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "root.kicad_sch", "R1", None, "x")],
        )
        .unwrap_err();
        assert!(e.contains("只能用于 .kicad_pcb"), "{e}");
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_dnp", "board.kicad_pcb", "R1", None, "yes")],
        )
        .unwrap_err();
        assert!(e.contains("只能用于 .kicad_sch"), "{e}");

        // Empty operation list is refused.
        let e = plan_tx(&env.workspaces, &info.workspace_id, vec![]).unwrap_err();
        assert!(e.contains("操作列表为空"), "{e}");

        // Rejected plans left no journal/snapshot and did not touch the copy.
        assert_eq!(fs::read(env.board(&info)).unwrap(), BOARD.as_bytes());
        assert_eq!(fs::read(env.sch(&info)).unwrap(), SCHEMATIC.as_bytes());
        assert!(list_tx(&env.workspaces, &info.workspace_id).unwrap().is_empty());
        assert!(!ws_dir(&info).join("snapshots").exists());
    }

    /* --------------------------- 9. workspace allowlist --------------------------- */

    #[test]
    fn workspace_allowlist_accepts_only_project_copies() {
        let env = TestEnv::new("allow");
        let info = env.create();
        let root = env.workspaces.as_path();
        let project = Path::new(&info.root);
        let ws = project.parent().unwrap();

        assert!(is_workspace_project_path(root, project), "project dir");
        assert!(is_workspace_project_path(root, &project.join("board.kicad_pcb")));
        assert!(is_workspace_project_path(root, &project.join("root.kicad_sch")));
        assert!(is_workspace_project_path(root, &project.join("sub")));
        assert!(is_workspace_project_path(root, &project.join("sub").join("notes.txt")));
        // Non-canonical spelling of the same path is still accepted after resolving.
        assert!(is_workspace_project_path(
            root,
            &env.workspaces.join(&info.workspace_id).join("project").join("board.kicad_pcb")
        ));

        // Rejected: workspace dir, meta, snapshots, tx, source, arbitrary dirs/files.
        assert!(!is_workspace_project_path(root, ws));
        assert!(!is_workspace_project_path(root, &ws.join("meta.json")));
        assert!(!is_workspace_project_path(root, &ws.join("snapshots")));
        assert!(!is_workspace_project_path(root, &ws.join("tx")));
        assert!(!is_workspace_project_path(root, &env.source));
        assert!(!is_workspace_project_path(root, &env.source.join("board.kicad_pcb")));
        assert!(!is_workspace_project_path(root, &env.base));
        assert!(!is_workspace_project_path(root, &env.base.join("somewhere")));
        assert!(!is_workspace_project_path(root, &project.join("..").join("meta.json")));
        assert!(!is_workspace_project_path(root, &project.join("missing-file.kicad_pcb")));
        let windows = Path::new("C:\\Windows");
        if windows.exists() {
            assert!(!is_workspace_project_path(root, windows));
            assert!(!is_workspace_project_path(root, &windows.join("win.ini")));
        }
        // Non-existent workspaces root never allows anything.
        assert!(!is_workspace_project_path(&env.base.join("nope"), project));

        // State wrapper (what kicad_open_path calls).
        let state = P1TxState::from_root(root.to_path_buf());
        assert!(state.is_allowed_project_path(project));
        assert!(state.is_allowed_project_path(&project.join("board.kicad_pcb")));
        assert!(!state.is_allowed_project_path(&env.source));
        assert!(!state.is_allowed_project_path(&ws.join("meta.json")));

        // A symlink inside project/ that points outside must not widen the allowlist.
        #[cfg(windows)]
        {
            let outside = env.base.join("outside.kicad_pcb");
            fs::write(&outside, "outside").unwrap();
            let link = project.join("link-escape.kicad_pcb");
            if std::os::windows::fs::symlink_file(&outside, &link).is_ok() {
                assert!(!is_workspace_project_path(root, &link), "symlink escape must be rejected");
                assert!(!state.is_allowed_project_path(&link));
            }
        }
        #[cfg(unix)]
        {
            let outside = env.base.join("outside.kicad_pcb");
            fs::write(&outside, "outside").unwrap();
            let link = project.join("link-escape.kicad_pcb");
            std::os::unix::fs::symlink(&outside, &link).unwrap();
            assert!(!is_workspace_project_path(root, &link), "symlink escape must be rejected");
            assert!(!state.is_allowed_project_path(&link));
        }
    }

    /* --------------------------- 10. undo/redo conflict cases --------------------------- */

    #[test]
    fn undo_and_redo_reject_external_modifications_and_wrong_states() {
        let env = TestEnv::new("undo-redo-conflict");
        let info = env.create();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let board = env.board(&info);
        let ws = ws_dir(&info);

        // Wrong states before commit.
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("只有 committed"), "{e}");
        let e = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("只有 undone"), "{e}");
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let e = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("只有 undone"), "{e}");

        // Undo after an external modification -> 冲突; file untouched; state stays committed.
        let after_bytes = fs::read(snap(&info, &plan.tx_id, "after", "board.kicad_pcb")).unwrap();
        let before_bytes = fs::read(snap(&info, &plan.tx_id, "before", "board.kicad_pcb")).unwrap();
        let mut external = fs::read(&board).unwrap();
        external.extend_from_slice(b"\n; user edited after commit\n");
        fs::write(&board, &external).unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), external);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committed");
        // Missing file is also a conflict for undo.
        fs::remove_file(&board).unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突"), "{e}");
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committed");

        // Put the committed bytes back, then undo cleanly.
        fs::write(&board, &after_bytes).unwrap();
        let undone = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(undone.state, "undone");
        assert_eq!(fs::read(&board).unwrap(), before_bytes);

        // Redo after an external modification -> 冲突; state stays undone; file untouched.
        let mut external2 = fs::read(&board).unwrap();
        external2.extend_from_slice(b"\n; user edited after undo\n");
        fs::write(&board, &external2).unwrap();
        let e = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), external2);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "undone");
        assert_eq!(rec.redo_count, 0);
        // Missing file is also a conflict for redo.
        fs::remove_file(&board).unwrap();
        let e = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突"), "{e}");
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "undone");

        // Restore the before bytes, then redo cleanly.
        fs::write(&board, &before_bytes).unwrap();
        let redone = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(redone.state, "committed");
        assert_eq!(redone.redo_count, 1);
        assert_eq!(fs::read(&board).unwrap(), after_bytes);
        let meta = read_meta(&ws).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&after_bytes));

        // Unknown tx id (valid id shape) is a clean "not found" error.
        let e = get_tx(&env.workspaces, &info.workspace_id, "tx-0000000000000-deadbeef").unwrap_err();
        assert!(e.contains("事务不存在"), "{e}");
        let e = undo_tx(&env.workspaces, &info.workspace_id, "tx-0000000000000-deadbeef").unwrap_err();
        assert!(e.contains("事务不存在"), "{e}");
    }

    /* --------------------------- property/flag edge cases --------------------------- */

    #[test]
    fn property_edits_use_existing_fields_and_escape_values_correctly() {
        let env = TestEnv::new("props");
        let info = env.create();
        let ops = vec![
            op("pcb_set_property", "board.kicad_pcb", "R1", Some("MPN"), "RC0603FR-0747KL"),
            op(
                "pcb_set_property",
                "board.kicad_pcb",
                "R1",
                Some("Datasheet"),
                "https://example.invalid/r1 (datasheet).pdf",
            ),
            op(
                "sch_set_property",
                "root.kicad_sch",
                "R1",
                Some("Footprint"),
                "Resistor_SMD:R_0805_2012Metric",
            ),
            op(
                "sch_set_property",
                "root.kicad_sch",
                "R1",
                Some("Description"),
                "He said \"hi\" (ok) \\ done ; not comment",
            ),
        ];
        let plan = plan_tx(&env.workspaces, &info.workspace_id, ops.clone()).unwrap();
        assert_eq!(plan.files.len(), 2);
        assert_eq!(plan.files.iter().find(|f| f.file == "board.kicad_pcb").unwrap().edits, 2);
        assert_eq!(plan.files.iter().find(|f| f.file == "root.kicad_sch").unwrap().edits, 2);
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();

        let b = env.read_board(&info);
        let s = env.read_sch(&info);
        // Exactly the requested properties changed on R1.
        assert!(b.contains("(property \"MPN\" \"RC0603FR-0747KL\" (at 0 0 0)"), "{b}");
        assert!(b.contains("(property \"Datasheet\" \"https://example.invalid/r1 (datasheet).pdf\" (at 0 0 0)"), "{b}");
        assert!(b.contains("(property \"Value\" \"100k\" (at 0 1.5 0)"), "Value untouched: {b}");
        assert!(b.contains(r#"(property "Description" "100k resistor (0603) ; not a comment \"quoted\"" (at 0 0 0)"#), "{b}");
        assert!(!b.contains("RC0603FR-07100KL"), "R1's old MPN must be gone (R2 has no MPN): {b}");
        assert!(s.contains("(property \"Footprint\" \"Resistor_SMD:R_0805_2012Metric\""), "{s}");
        assert!(
            s.contains(r#"(property "Description" "He said \"hi\" (ok) \\ done ; not comment" (at 100 100 0)"#),
            "escaped value not written correctly: {s}"
        );
        // R2 and the lib_symbols definitions are untouched.
        assert!(s.contains("(property \"Footprint\" \"Resistor_SMD:R_0603_1608Metric\" (at 130 100 0)"), "{s}");
        assert!(s.contains("(property \"Footprint\" \"\" (at -1.778 0 90)"), "{s}");
        assert!(s.contains("(property \"Description\" \"Resistor (lib symbol)\""), "{s}");

        // Re-planning on the escaped property must parse the old value back correctly and
        // produce a diff whose removed line is the escaped on-disk form.
        let plan2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_property", "root.kicad_sch", "R1", Some("Description"), "plain")],
        )
        .unwrap();
        let d = &plan2.files[0].diff;
        assert!(
            d.contains(r#"-    (property "Description" "He said \"hi\" (ok) \\ done ; not comment""#),
            "diff should show escaped old value: {d}"
        );
        assert!(d.contains("+    (property \"Description\" \"plain\""), "{d}");
        // Commit + undo restores the exact escaped bytes.
        let before = fs::read(env.sch(&info)).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap();
        assert!(env.read_sch(&info).contains("(property \"Description\" \"plain\""));
        undo_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap();
        assert_eq!(fs::read(env.sch(&info)).unwrap(), before, "undo must restore exact bytes");
    }

    #[test]
    fn duplicate_references_missing_fields_and_bad_flag_values_are_rejected() {
        let env = TestEnv::new("edges");
        // Duplicate Reference "R4" footprints + an R3 symbol that has in_bom but no dnp.
        let board = BOARD.replacen(
            "  (gr_text",
            "  (footprint \"Dup:A\" (layer \"F.Cu\")\n    (property \"Reference\" \"R4\" (at 0 0 0))\n    (property \"Value\" \"1k\" (at 0 0 0))\n  )\n  (footprint \"Dup:B\" (layer \"F.Cu\")\n    (property \"Reference\" \"R4\" (at 0 0 0))\n    (property \"Value\" \"2k\" (at 0 0 0))\n  )\n  (gr_text",
            1,
        );
        let sch = SCHEMATIC.replacen(
            "  (sheet_instances",
            "  (symbol (lib_id \"Device:R\") (at 160 100 0) (unit 1)\n    (in_bom yes) (on_board yes)\n    (uuid \"12121212-1212-1212-1212-121212121212\")\n    (property \"Reference\" \"R3\" (at 162 98 0) (effects (font (size 1.27 1.27))))\n    (property \"Value\" \"1M\" (at 162 102 0) (effects (font (size 1.27 1.27))))\n    (property \"Footprint\" \"\" (at 160 100 0) (effects (font (size 1.27 1.27)) hide))\n  )\n  (sheet_instances",
            1,
        );
        fs::write(env.source.join("board.kicad_pcb"), &board).unwrap();
        fs::write(env.source.join("root.kicad_sch"), &sch).unwrap();
        let info = env.create();

        // Duplicate matching footprint blocks -> refused (no "first match wins").
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R4", None, "9k")],
        )
        .unwrap_err();
        assert!(e.contains("多个") || e.contains("重复"), "{e}");

        // Missing property -> refused, and nothing is added.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", Some("LCSC"), "C123")],
        )
        .unwrap_err();
        assert!(e.contains("未找到属性") && e.contains("LCSC"), "{e}");
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_property", "root.kicad_sch", "R1", Some("LCSC"), "C123")],
        )
        .unwrap_err();
        assert!(e.contains("未找到属性") && e.contains("LCSC"), "{e}");

        // Missing (dnp ...) on R3 -> refused; existing (in_bom ...) on R3 -> allowed.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_dnp", "root.kicad_sch", "R3", None, "yes")],
        )
        .unwrap_err();
        assert!(e.contains("未找到 (dnp"), "{e}");
        let p = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_in_bom", "root.kicad_sch", "R3", None, "no")],
        )
        .unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &p.tx_id).unwrap();
        let s = env.read_sch(&info);
        assert!(s.contains("(in_bom no) (on_board yes)\n    (uuid \"12121212-1212-1212-1212-121212121212\")"), "{s}");
        // R1/R2 flags untouched by the R3 edit.
        assert_eq!(s.matches("(in_bom yes) (on_board yes) (dnp no)").count(), 2, "{s}");

        // Bad dnp/in_bom values refused.
        for (kind, val) in [
            ("sch_set_dnp", "maybe"),
            ("sch_set_in_bom", "YES"),
            ("sch_set_dnp", ""),
            ("sch_set_in_bom", "true"),
            ("sch_set_dnp", "on"),
        ] {
            let e = plan_tx(
                &env.workspaces,
                &info.workspace_id,
                vec![op(kind, "root.kicad_sch", "R1", None, val)],
            )
            .unwrap_err();
            assert!(e.contains("yes") && e.contains("no"), "{kind} {val:?}: {e}");
        }

        // lib_symbols entries (Reference "R" / "#PWR", inside lib_symbols) must never match.
        for reference in ["R", "#PWR", "Device:R", "R_0_1"] {
            let e = plan_tx(
                &env.workspaces,
                &info.workspace_id,
                vec![op("sch_set_property", "root.kicad_sch", reference, None, "x")],
            )
            .unwrap_err();
            assert!(e.contains("未找到"), "lib_symbol reference {reference:?} must not match: {e}");
        }

        // Empty property name falls back to "Value" (documented default) and still edits R1.
        let p2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", Some(""), "56k")],
        )
        .unwrap();
        assert!(p2.files[0].diff.contains("+    (property \"Value\" \"56k\""));
    }

    /* --------------------------- JSON contract --------------------------- */

    #[test]
    fn json_shapes_use_snake_case_fields() {
        let env = TestEnv::new("json");
        let info = env.create();

        let v = serde_json::to_value(&info).unwrap();
        for k in [
            "workspace_id", "root", "source_root", "created_at", "file_count", "total_bytes",
            "files",
        ] {
            assert!(v.get(k).is_some(), "WorkspaceInfo missing {k}: {v}");
        }
        for k in ["path", "size", "sha256"] {
            assert!(v["files"][0].get(k).is_some(), "FileInfo missing {k}");
        }

        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let p = serde_json::to_value(&plan).unwrap();
        for k in ["tx_id", "workspace_id", "created_at", "base", "files", "summary"] {
            assert!(p.get(k).is_some(), "TxPlan missing {k}: {p}");
        }
        for k in [
            "file", "sha256_before", "sha256_after", "bytes_before", "bytes_after", "diff",
            "edits",
        ] {
            assert!(p["files"][0].get(k).is_some(), "TxFileChange missing {k}");
        }
        assert!(p["base"].get("board.kicad_pcb").is_some());

        let rec = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let r = serde_json::to_value(&rec).unwrap();
        for k in [
            "tx_id", "workspace_id", "created_at", "updated_at", "state", "operations", "files",
            "undo_count", "redo_count", "recovered", "error",
        ] {
            assert!(r.get(k).is_some(), "TxRecord missing {k}: {r}");
        }
        assert!(r["error"].is_null());
        assert_eq!(r["state"], "committed");
        for k in ["kind", "file", "reference", "property", "value"] {
            assert!(r["operations"][0].get(k).is_some(), "TxOperation missing {k}");
        }
        assert!(r["operations"][1]["property"].is_string());

        // `property` may be omitted entirely when deserializing (frontend may send no key).
        let parsed: TxOperation = serde_json::from_str(
            r#"{"kind":"sch_set_dnp","file":"root.kicad_sch","reference":"R1","value":"yes"}"#,
        )
        .unwrap();
        assert_eq!(parsed.property, None);
        assert_eq!(parsed.kind, "sch_set_dnp");

        let rr = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        let rv = serde_json::to_value(&rr).unwrap();
        for k in ["checked", "incomplete", "recovered"] {
            assert!(rv.get(k).is_some(), "RecoveryResult missing {k}");
        }
        // P1-002 WP4: additive `warnings` field is always serialized (empty without issues).
        assert_eq!(rv["warnings"], serde_json::json!([]));
    }

    /* =====================================================================================
     * P1-002 WP4 — transaction reliability / fault injection
     *
     * Everything below operates on auto-created temp workspaces (TestEnv). Faults are injected
     * by tampering with the temp copy's journal/snapshot/meta files or by the explicit
     * `commit_tx_with(..., true)` interruption switch — never via process-global env vars and
     * never on the user's originals or `artifacts/ui005/test-projects`.
     * =================================================================================== */

    /* ------------------- WP4-07: external deletion before plan/commit/undo/redo ------------------- */

    #[test]
    fn external_deletion_of_tracked_file_conflicts_without_recreation() {
        let env = TestEnv::new("delete-conflict");
        let info = env.create();
        let ws = ws_dir(&info);
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let sch_before = fs::read(&sch).unwrap();

        // (a) deleted before plan -> 冲突, no journal, file not recreated.
        fs::remove_file(&board).unwrap();
        let e = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert!(!board.exists(), "plan must not recreate a deleted file");
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        assert!(list_tx(&env.workspaces, &info.workspace_id).unwrap().is_empty());
        assert_eq!(
            read_meta(&ws).unwrap().current_hashes["board.kicad_pcb"],
            sha256_hex(&board_before)
        );
        fs::write(&board, &board_before).unwrap();

        // (b) deleted after planning, before commit -> 冲突, stays planned, nothing written.
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        fs::remove_file(&board).unwrap();
        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert!(!board.exists(), "commit must not recreate a deleted file");
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        assert_eq!(
            get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state,
            "planned"
        );
        assert!(!snap(&info, &plan.tx_id, "after", "board.kicad_pcb").exists());
        fs::write(&board, &board_before).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let board_after = fs::read(&board).unwrap();
        let sch_after = fs::read(&sch).unwrap();

        // (c) committed file deleted before undo -> 冲突, no recreation, state stays committed.
        fs::remove_file(&sch).unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("root.kicad_sch"), "{e}");
        assert!(!sch.exists(), "undo must not recreate a deleted file");
        assert_eq!(fs::read(&board).unwrap(), board_after, "board must stay at committed bytes");
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.undo_count), ("committed", 0));
        assert_eq!(
            read_meta(&ws).unwrap().current_hashes["root.kicad_sch"],
            sha256_hex(&sch_after)
        );
        fs::write(&sch, &sch_after).unwrap();
        undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);

        // (d) undone file deleted before redo -> 冲突, no recreation, state stays undone.
        fs::remove_file(&board).unwrap();
        let e = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert!(!board.exists(), "redo must not recreate a deleted file");
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.redo_count), ("undone", 0));
        fs::write(&board, &board_before).unwrap();
        let redone = redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(redone.state, "committed");
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_eq!(fs::read(&sch).unwrap(), sch_after);

        // (e) a two-file plan where the *second* file is deleted before commit: the commit is
        // refused before the first file is written (all files are re-validated up front).
        let plan2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![
                op("pcb_set_property", "board.kicad_pcb", "R2", None, "33k"),
                op("sch_set_property", "root.kicad_sch", "R2", Some("Value"), "33k"),
            ],
        )
        .unwrap();
        fs::remove_file(&sch).unwrap();
        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("root.kicad_sch"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), board_after, "no partial write when a sibling is missing");
        assert!(!sch.exists());
        assert_eq!(
            get_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap().state,
            "planned"
        );
        fs::write(&sch, &sch_after).unwrap();
        let cancelled = cancel_tx(&env.workspaces, &info.workspace_id, &plan2.tx_id).unwrap();
        assert_eq!(cancelled.state, "cancelled");
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_workspace_consistent(&info);
    }

    /* ------------------- WP4-08: missing / truncated / corrupt before snapshot ------------------- */

    #[test]
    fn missing_or_corrupt_before_snapshot_blocks_undo_and_commit_without_writing() {
        let env = TestEnv::new("snap-undo");
        let info = env.create();
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let sch_before = fs::read(&sch).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let board_after = fs::read(&board).unwrap();
        let sch_after = fs::read(&sch).unwrap();
        let ws = ws_dir(&info);
        let bsnap = snap(&info, &plan.tx_id, "before", "board.kicad_pcb");
        let ssnap = snap(&info, &plan.tx_id, "before", "root.kicad_sch");

        // (1) missing before snapshot for the first file -> refused before any write/state change.
        fs::remove_file(&bsnap).unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("无法撤销") && e.contains("board.kicad_pcb"), "{e}");
        assert!(e.contains("快照"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_eq!(fs::read(&sch).unwrap(), sch_after);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.undo_count), ("committed", 0));

        // (2) truncated snapshot -> SHA-256 mismatch, still refused, still no write.
        fs::write(&bsnap, &board_before[..board_before.len() / 2]).unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("无法撤销") && e.contains("board.kicad_pcb"), "{e}");
        assert!(e.contains("损坏") || e.contains("快照"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_eq!(fs::read(&sch).unwrap(), sch_after);

        // (3) good snapshot for file #1 but garbage for file #2: pre-validation means file #1 is
        // NOT written either; state and meta stay at "committed".
        fs::write(&bsnap, &board_before).unwrap();
        fs::write(&ssnap, b"garbage not the snapshot").unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("root.kicad_sch") && e.contains("损坏"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), board_after, "file #1 must stay untouched when file #2 snapshot is bad");
        assert_eq!(fs::read(&sch).unwrap(), sch_after);
        let meta = read_meta(&ws).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&board_after));
        assert_eq!(meta.current_hashes["root.kicad_sch"], sha256_hex(&sch_after));
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committed");

        // (4) restore the second snapshot -> undo now succeeds and restores exact bytes.
        fs::write(&ssnap, &sch_before).unwrap();
        let undone = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(undone.state, "undone");
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        assert_workspace_consistent(&info);

        // (5) commit: missing then truncated/corrupt before snapshot of the second file is
        // rejected before the first file is written; restoring the snapshot lets commit pass.
        let env2 = TestEnv::new("snap-commit");
        let info2 = env2.create();
        let plan2 = plan_tx(&env2.workspaces, &info2.workspace_id, r1_ops()).unwrap();
        let ssnap2 = snap(&info2, &plan2.tx_id, "before", "root.kicad_sch");
        fs::remove_file(&ssnap2).unwrap();
        let e = commit_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap_err();
        assert!(e.contains("无法提交") && e.contains("root.kicad_sch") && e.contains("快照"), "{e}");
        assert_eq!(fs::read(env2.board(&info2)).unwrap(), BOARD.as_bytes(), "board must not be written when a sibling snapshot is missing");
        assert_eq!(fs::read(env2.sch(&info2)).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(get_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap().state, "planned");
        assert!(!snap(&info2, &plan2.tx_id, "after", "board.kicad_pcb").exists());
        fs::write(&ssnap2, b"truncated").unwrap();
        let e = commit_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap_err();
        assert!(e.contains("无法提交") && e.contains("修改前快照损坏") && e.contains("root.kicad_sch"), "{e}");
        assert_eq!(fs::read(env2.board(&info2)).unwrap(), BOARD.as_bytes());
        assert_eq!(fs::read(env2.sch(&info2)).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(get_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap().state, "planned");
        fs::write(&ssnap2, SCHEMATIC.as_bytes()).unwrap();
        let rec = commit_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap();
        assert_eq!(rec.state, "committed");
        assert_workspace_consistent(&info2);
    }

    /* ------------------- WP4-09: corrupt journal JSON ------------------- */

    #[test]
    fn corrupt_journals_are_skipped_reported_and_other_transactions_still_work() {
        let env = TestEnv::new("bad-journal");
        let info = env.create();
        let board = env.board(&info);
        let ws = ws_dir(&info);
        let txdir = ws.join("tx");

        let tx1 = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).unwrap();
        let board_after_tx1 = fs::read(&board).unwrap();
        let tx2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R2", None, "33k")],
        )
        .unwrap();

        // 1) invalid JSON with a tx-id-shaped file name (must not panic, must not be silently ignored)
        let bad_json = "tx-corrupt-json-0001";
        let bad_json_path = txdir.join(format!("{bad_json}.json"));
        let bad_json_raw: &[u8] = b"{ this is not a TxRecord";
        fs::write(&bad_json_path, bad_json_raw).unwrap();
        // 2) valid JSON whose embedded tx_id does not match the file name
        let mismatch = "tx-mismatch-id-0002";
        let mut v = raw_record(&info, &tx1.tx_id);
        v["tx_id"] = serde_json::Value::String("tx-something-else".to_string());
        fs::write(txdir.join(format!("{mismatch}.json")), serde_json::to_vec(&v).unwrap()).unwrap();
        // 3) valid JSON with an unknown state
        let unknown = "tx-unknown-state-0003";
        let mut v = raw_record(&info, &tx1.tx_id);
        v["tx_id"] = serde_json::Value::String(unknown.to_string());
        v["state"] = serde_json::Value::String("committing?".to_string());
        fs::write(txdir.join(format!("{unknown}.json")), serde_json::to_vec(&v).unwrap()).unwrap();
        // 4) a journal-shaped symlink must not be followed as a journal
        let linked = "tx-symlink-journal-0004";
        let outside = env.base.join("outside-journal.json");
        let mut v = raw_record(&info, &tx1.tx_id);
        v["tx_id"] = serde_json::Value::String(linked.to_string());
        v["state"] = serde_json::Value::String("committing".to_string());
        v["files"] = serde_json::json!([]);
        v["operations"] = serde_json::json!([]);
        fs::write(&outside, serde_json::to_vec(&v).unwrap()).unwrap();
        #[cfg(windows)]
        let have_symlink =
            std::os::windows::fs::symlink_file(&outside, txdir.join(format!("{linked}.json"))).is_ok();
        #[cfg(unix)]
        let have_symlink = {
            std::os::unix::fs::symlink(&outside, txdir.join(format!("{linked}.json"))).unwrap();
            true
        };

        // list: never panics; valid journals only, corrupt ones skipped.
        let listed = list_tx(&env.workspaces, &info.workspace_id).unwrap();
        let listed_ids: Vec<&str> = listed.iter().map(|r| r.tx_id.as_str()).collect();
        assert_eq!(listed.len(), 2, "{listed_ids:?}");
        assert!(listed_ids.contains(&tx1.tx_id.as_str()));
        assert!(listed_ids.contains(&tx2.tx_id.as_str()));
        for bad in [bad_json, mismatch, unknown] {
            assert!(!listed_ids.contains(&bad), "{bad} must not be listed");
        }
        if have_symlink {
            assert!(!listed_ids.contains(&linked), "a symlinked journal must not be listed");
        }

        // get: per-journal clear error, no panic.
        let e = get_tx(&env.workspaces, &info.workspace_id, bad_json).unwrap_err();
        assert!(e.contains("事务日志损坏") && e.contains(bad_json), "{e}");
        let e = get_tx(&env.workspaces, &info.workspace_id, mismatch).unwrap_err();
        assert!(e.contains("tx_id 与文件名不一致"), "{e}");
        let e = get_tx(&env.workspaces, &info.workspace_id, unknown).unwrap_err();
        assert!(e.contains("状态无效"), "{e}");
        if have_symlink {
            let e = get_tx(&env.workspaces, &info.workspace_id, linked).unwrap_err();
            assert!(e.contains("不是普通文件"), "{e}");
        }
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).unwrap().state, "committed");

        // recover: reports corrupt journals as warnings, recovers the valid planned tx2, does not
        // touch the corrupt journal files nor the committed tx1's bytes.
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.checked, 2, "checked counts trustworthy journals only");
        assert_eq!(r.incomplete, vec![tx2.tx_id.clone()]);
        assert_eq!(r.recovered.len(), 1);
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert!(r.warnings.len() >= 3, "{:?}", r.warnings);
        for needle in [bad_json, mismatch, unknown] {
            assert!(
                r.warnings.iter().any(|w| w.contains(needle)),
                "missing warning for {needle}: {:?}",
                r.warnings
            );
        }
        assert!(r.warnings.iter().any(|w| w.contains("JSON 损坏")), "{:?}", r.warnings);
        assert!(r.warnings.iter().any(|w| w.contains("tx_id 与文件名不一致")), "{:?}", r.warnings);
        assert!(r.warnings.iter().any(|w| w.contains("未知事务状态")), "{:?}", r.warnings);
        if have_symlink {
            assert!(
                r.warnings.iter().any(|w| w.contains(linked) && w.contains("符号链接")),
                "{:?}",
                r.warnings
            );
        }
        assert_eq!(fs::read(&bad_json_path).unwrap(), bad_json_raw, "corrupt journal left for manual inspection");
        assert_eq!(fs::read(&board).unwrap(), board_after_tx1, "recover must not touch files on behalf of a corrupt journal");
        assert_eq!(
            get_tx(&env.workspaces, &info.workspace_id, &tx2.tx_id).unwrap().state,
            "recovered"
        );
        assert!(!ws.join("snapshots").join(&tx2.tx_id).exists());
        assert!(ws.join("snapshots").join(&tx1.tx_id).join("before").exists(), "tx1 snapshots intact");

        // duplicate recover: no more incomplete, warnings still reported (corrupt files remain).
        let r2 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r2.incomplete.is_empty() && r2.recovered.is_empty());
        assert_eq!(r2.checked, 2);
        assert!(r2.warnings.iter().any(|w| w.contains(bad_json)));

        // Other transactions still work while the corrupt journals remain on disk: tx1 can be
        // undone/redone, and a new plan -> commit -> undo runs normally.
        undo_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).unwrap();
        redo_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).unwrap();
        assert_eq!(fs::read(&board).unwrap(), board_after_tx1);
        let tx3 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "5k6")],
        )
        .unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &tx3.tx_id).unwrap();
        assert!(env.read_board(&info).contains("(property \"Value\" \"5k6\""));
        assert_workspace_consistent(&info);
        undo_tx(&env.workspaces, &info.workspace_id, &tx3.tx_id).unwrap();
        assert_eq!(fs::read(&board).unwrap(), board_after_tx1);
        assert_workspace_consistent(&info);
    }

    /* ------------------- WP4-10: corrupt / missing workspace meta, project dir, tracked file ------------------- */

    #[test]
    fn corrupt_or_missing_workspace_meta_or_project_rejects_mutations_without_writes() {
        // (a) corrupt meta.json -> plan/commit/undo/list/get/recover all fail clearly; nothing written.
        let env = TestEnv::new("bad-meta");
        let info = env.create();
        let ws = ws_dir(&info);
        let meta_path = ws.join("meta.json");
        let meta_good = fs::read(&meta_path).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let board_before = fs::read(env.board(&info)).unwrap();
        let meta_corrupt: &[u8] = b"{ \"broken\": ";
        fs::write(&meta_path, meta_corrupt).unwrap();
        for (name, res) in [
            (
                "plan",
                plan_tx(
                    &env.workspaces,
                    &info.workspace_id,
                    vec![op("pcb_set_property", "board.kicad_pcb", "R2", None, "33k")],
                )
                .map(|_| ()),
            ),
            ("commit", commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).map(|_| ())),
            ("undo", undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).map(|_| ())),
            ("recover", recover_workspace(&env.workspaces, &info.workspace_id).map(|_| ())),
            ("list", list_tx(&env.workspaces, &info.workspace_id).map(|_| ())),
            ("get", get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).map(|_| ())),
        ] {
            let e = res.expect_err(&format!("{name} must fail on corrupt meta"));
            assert!(e.contains("meta.json") && e.contains("损坏"), "{name}: {e}");
        }
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before, "no blind write on corrupt meta");
        assert_eq!(fs::read(&meta_path).unwrap(), meta_corrupt, "corrupt meta is not auto-overwritten");
        assert!(list_workspaces(&env.workspaces).unwrap().is_empty(), "corrupt workspace is not listed as usable");
        // restoring the meta makes the planned tx usable again.
        fs::write(&meta_path, &meta_good).unwrap();
        assert_eq!(list_workspaces(&env.workspaces).unwrap().len(), 1);
        let rec = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committed");
        let meta_after_commit = fs::read(&meta_path).unwrap();
        assert_workspace_consistent(&info);

        // (b) meta.json missing -> clear error on plan/undo/recover; existing files untouched.
        let board_after = fs::read(env.board(&info)).unwrap();
        fs::remove_file(&meta_path).unwrap();
        let e = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap_err();
        assert!(e.contains("meta.json"), "{e}");
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("meta.json"), "{e}");
        let e = recover_workspace(&env.workspaces, &info.workspace_id).unwrap_err();
        assert!(e.contains("meta.json"), "{e}");
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_after, "no write when meta is missing");
        assert!(!meta_path.exists(), "meta.json must not be recreated blindly");
        // putting the post-commit meta back lets undo work again (stale-meta refusal is covered
        // separately by `workspace_meta_hash_mismatch_rejects_plan_commit_and_undo_without_writing`).
        fs::write(&meta_path, &meta_after_commit).unwrap();
        undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_workspace_consistent(&info);

        // (c) meta.json replaced by a directory -> treated as corrupt workspace, rejected.
        fs::remove_file(&meta_path).unwrap();
        fs::create_dir(&meta_path).unwrap();
        let e = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap_err();
        assert!(e.contains("meta.json") && e.contains("不是普通文件"), "{e}");
        assert!(meta_path.is_dir());
        fs::remove_dir(&meta_path).unwrap();
        fs::write(&meta_path, &meta_good).unwrap();
        // meta.json replaced by a symlink -> not followed; rejected when the OS allows it.
        let outside_meta = env.base.join("outside-meta.json");
        fs::write(&outside_meta, &meta_good).unwrap();
        fs::remove_file(&meta_path).unwrap();
        #[cfg(windows)]
        let meta_link = std::os::windows::fs::symlink_file(&outside_meta, &meta_path).is_ok();
        #[cfg(unix)]
        let meta_link = {
            std::os::unix::fs::symlink(&outside_meta, &meta_path).unwrap();
            true
        };
        if meta_link {
            let e = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap_err();
            assert!(e.contains("meta.json") && e.contains("不是普通文件"), "{e}");
            assert_eq!(fs::read(&outside_meta).unwrap(), meta_good, "symlinked meta target untouched");
            fs::remove_file(&meta_path).unwrap();
        }
        fs::write(&meta_path, &meta_good).unwrap();

        // (d) project/ copy directory missing -> plan/commit/recover reject; nothing recreated.
        let env2 = TestEnv::new("missing-project");
        let info2 = env2.create();
        let board2 = env2.board(&info2);
        let plan2 = plan_tx(&env2.workspaces, &info2.workspace_id, r1_ops()).unwrap();
        let board2_before = fs::read(&board2).unwrap();
        fs::remove_dir_all(Path::new(&info2.root)).unwrap();
        for (name, res) in [
            (
                "plan",
                plan_tx(
                    &env2.workspaces,
                    &info2.workspace_id,
                    vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
                )
                .map(|_| ()),
            ),
            ("commit", commit_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).map(|_| ())),
            ("recover", recover_workspace(&env2.workspaces, &info2.workspace_id).map(|_| ())),
        ] {
            let e = res.expect_err(&format!("{name} must fail when project/ is missing"));
            assert!(e.contains("工作区已损坏") && e.contains("project"), "{name}: {e}");
        }
        assert!(!Path::new(&info2.root).exists(), "missing project/ must not be recreated");
        // (get_tx also resolves the workspace and therefore errors while project/ is missing;
        // inspect the journal on disk to prove no state transition happened.)
        assert_eq!(raw_record(&info2, &plan2.tx_id)["state"], "planned");
        let _ = board2_before;

        // (e) project/ replaced by a regular file -> rejected, file not overwritten.
        let env3 = TestEnv::new("project-is-file");
        let info3 = env3.create();
        let project3 = Path::new(&info3.root);
        let plan3 = plan_tx(&env3.workspaces, &info3.workspace_id, r1_ops()).unwrap();
        fs::remove_dir_all(project3).unwrap();
        fs::write(project3, b"not a directory").unwrap();
        for (name, res) in [
            (
                "plan",
                plan_tx(
                    &env3.workspaces,
                    &info3.workspace_id,
                    vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
                )
                .map(|_| ()),
            ),
            ("commit", commit_tx(&env3.workspaces, &info3.workspace_id, &plan3.tx_id).map(|_| ())),
            ("recover", recover_workspace(&env3.workspaces, &info3.workspace_id).map(|_| ())),
        ] {
            let e = res.expect_err(&format!("{name} must fail when project/ is a file"));
            assert!(e.contains("工作区已损坏") && e.contains("project"), "{name}: {e}");
        }
        assert_eq!(fs::read(project3).unwrap(), b"not a directory", "project placeholder untouched");
        assert_eq!(raw_record(&info3, &plan3.tx_id)["state"], "planned");
    }

    #[test]
    fn workspace_meta_hash_mismatch_rejects_plan_commit_and_undo_without_writing() {
        let env = TestEnv::new("meta-hash");
        let info = env.create();
        let ws = ws_dir(&info);
        let board = env.board(&info);
        let board_before = fs::read(&board).unwrap();
        let meta_path = ws.join("meta.json");
        let meta_good = fs::read(&meta_path).unwrap();

        // (a) tracked file disappears from current_hashes while the file itself is intact.
        let mut meta = read_meta(&ws).unwrap();
        meta.current_hashes.remove("board.kicad_pcb");
        save_meta(&ws, &meta).unwrap();
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("未纳入工作区跟踪列表") && e.contains("board.kicad_pcb"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert!(list_tx(&env.workspaces, &info.workspace_id).unwrap().is_empty());
        fs::write(&meta_path, &meta_good).unwrap();

        // (b) planned tx, then meta hash drifts from disk -> commit 冲突 and no write.
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let mut meta = read_meta(&ws).unwrap();
        meta.current_hashes.insert("board.kicad_pcb".to_string(), "0".repeat(64));
        save_meta(&ws, &meta).unwrap();
        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "planned");
        assert!(!snap(&info, &plan.tx_id, "after", "board.kicad_pcb").exists());
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        fs::write(&meta_path, &meta_good).unwrap();
        let rec = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committed");
        assert_workspace_consistent(&info);

        // (c) after commit, a tampered current hash blocks undo without touching the file.
        let meta_good_after = fs::read(&meta_path).unwrap();
        let board_after = fs::read(&board).unwrap();
        let mut meta = read_meta(&ws).unwrap();
        meta.current_hashes
            .insert("board.kicad_pcb".to_string(), sha256_hex(&board_before));
        save_meta(&ws, &meta).unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committed");
        fs::write(&meta_path, &meta_good_after).unwrap();
        undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_workspace_consistent(&info);
    }

    /* ------------------- WP4-14: concurrency on one workspace ------------------- */

    #[test]
    fn concurrent_commits_of_the_same_plan_have_exactly_one_winner() {
        use std::sync::{Arc, Barrier};
        let env = TestEnv::new("conc-same-plan");
        let info = env.create();
        let board_before = fs::read(env.board(&info)).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let root = Arc::new(env.workspaces.clone());
        let wsid = Arc::new(info.workspace_id.clone());
        let txid = Arc::new(plan.tx_id.clone());
        let n = 4usize;
        let barrier = Arc::new(Barrier::new(n));
        let mut handles = Vec::new();
        for _ in 0..n {
            let root = Arc::clone(&root);
            let wsid = Arc::clone(&wsid);
            let txid = Arc::clone(&txid);
            let barrier = Arc::clone(&barrier);
            handles.push(std::thread::spawn(move || {
                barrier.wait();
                commit_tx_with(root.as_path(), wsid.as_str(), txid.as_str(), false)
            }));
        }
        let mut oks = Vec::new();
        let mut errs = Vec::new();
        for h in handles {
            match h.join().expect("commit thread must not panic") {
                Ok(rec) => oks.push(rec),
                Err(e) => errs.push(e),
            }
        }
        assert_eq!(oks.len(), 1, "exactly one concurrent commit must win; errors: {errs:?}");
        assert_eq!(errs.len(), n - 1);
        for e in &errs {
            assert!(e.contains("只有 planned") || e.contains("未完成的事务"), "unexpected loser error: {e}");
        }
        assert_eq!(oks[0].state, "committed");
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committed");
        assert_eq!((rec.undo_count, rec.redo_count, rec.recovered), (0, 0, false));
        let board_after = fs::read(env.board(&info)).unwrap();
        let sch_after = fs::read(env.sch(&info)).unwrap();
        assert_eq!(sha256_hex(&board_after), shas(&plan, "board.kicad_pcb").1);
        assert_eq!(sha256_hex(&sch_after), shas(&plan, "root.kicad_sch").1);
        let meta = assert_workspace_consistent(&info);
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&board_after));
        assert_eq!(meta.current_hashes["root.kicad_sch"], sha256_hex(&sch_after));
        assert_eq!(fs::read(snap(&info, &plan.tx_id, "after", "board.kicad_pcb")).unwrap(), board_after);
        // Journal is one consistent committed record; no temp files leaked into project/.
        let parsed = raw_record(&info, &plan.tx_id);
        assert_eq!(parsed["state"], "committed");
        assert_eq!(parsed["undo_count"], 0);
        let tree = walk_rel(Path::new(&info.root));
        assert!(tree.iter().all(|p| !p.contains(".p1tmp-")), "temp files leaked: {tree:?}");
        // the single winner can be undone normally.
        let undone = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(undone.state, "undone");
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), SCHEMATIC.as_bytes());
        assert_workspace_consistent(&info);
    }

    #[test]
    fn concurrent_plans_from_same_base_serialize_commits_without_lost_updates() {
        use std::sync::{Arc, Barrier};
        let env = TestEnv::new("conc-plans");
        let info = env.create();
        let board = env.board(&info);
        let board_before = fs::read(&board).unwrap();
        let n = 3usize;
        let values = ["11k", "12k", "13k"];
        let root = Arc::new(env.workspaces.clone());
        let wsid = Arc::new(info.workspace_id.clone());
        let barrier = Arc::new(Barrier::new(n));
        let mut handles = Vec::new();
        for i in 0..n {
            let root = Arc::clone(&root);
            let wsid = Arc::clone(&wsid);
            let barrier = Arc::clone(&barrier);
            let v = values[i].to_string();
            handles.push(std::thread::spawn(move || {
                barrier.wait();
                plan_tx(
                    root.as_path(),
                    wsid.as_str(),
                    vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, &v)],
                )
            }));
        }
        let mut plans = Vec::new();
        for h in handles {
            plans.push(h.join().expect("plan thread must not panic").expect("plan must succeed"));
        }
        plans.sort_by(|a, b| a.tx_id.cmp(&b.tx_id));
        assert_eq!(plans.len(), n);
        for i in 0..n {
            for j in (i + 1)..n {
                assert_ne!(plans[i].tx_id, plans[j].tx_id);
            }
        }
        for p in &plans {
            assert_eq!(p.base["board.kicad_pcb"], sha256_hex(&board_before));
            assert_eq!(p.files.len(), 1);
            assert_eq!(
                fs::read(snap(&info, &p.tx_id, "before", "board.kicad_pcb")).unwrap(),
                board_before
            );
        }
        // Planning never writes project bytes or meta.
        assert_eq!(fs::read(&board).unwrap(), board_before);
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&board_before));
        assert_eq!(list_tx(&env.workspaces, &info.workspace_id).unwrap().len(), n);

        // Commit all plans concurrently: the first one to get the lock wins; the others see a
        // stale baseline and fail with 冲突 (no lost update, no overwrite of the winner).
        let barrier2 = Arc::new(Barrier::new(n));
        let txids: Vec<String> = plans.iter().map(|p| p.tx_id.clone()).collect();
        let mut handles = Vec::new();
        for txid in &txids {
            let root = Arc::clone(&root);
            let wsid = Arc::clone(&wsid);
            let barrier = Arc::clone(&barrier2);
            let txid = txid.clone();
            handles.push(std::thread::spawn(move || {
                barrier.wait();
                commit_tx_with(root.as_path(), wsid.as_str(), txid.as_str(), false)
            }));
        }
        let mut oks = Vec::new();
        let mut errs = Vec::new();
        for h in handles {
            match h.join().expect("commit thread must not panic") {
                Ok(r) => oks.push(r),
                Err(e) => errs.push(e),
            }
        }
        assert_eq!(oks.len(), 1, "exactly one same-baseline plan can commit; errors: {errs:?}");
        assert_eq!(errs.len(), n - 1);
        for e in &errs {
            assert!(e.contains("冲突"), "stale-baseline commit must be a 冲突: {e}");
        }
        let winner = &oks[0];
        let winner_plan = plans.iter().find(|p| p.tx_id == winner.tx_id).unwrap();
        let expected_after = winner_plan.files[0].sha256_after.clone();
        let board_after = fs::read(&board).unwrap();
        assert_eq!(sha256_hex(&board_after), expected_after);
        let meta = assert_workspace_consistent(&info);
        assert_eq!(meta.current_hashes["board.kicad_pcb"], expected_after);
        // losers stayed planned and left the winner's bytes/meta/snapshots alone.
        for p in &plans {
            let rec = get_tx(&env.workspaces, &info.workspace_id, &p.tx_id).unwrap();
            if p.tx_id == winner.tx_id {
                assert_eq!(rec.state, "committed");
                assert_eq!((rec.undo_count, rec.redo_count), (0, 0));
            } else {
                assert_eq!(rec.state, "planned", "loser {} must remain planned", p.tx_id);
                assert!(snap(&info, &p.tx_id, "before", "board.kicad_pcb").exists());
            }
        }
        // The stale plans can never be committed later either; cancel them cleanly.
        for p in &plans {
            if p.tx_id == winner.tx_id {
                continue;
            }
            let e = commit_tx(&env.workspaces, &info.workspace_id, &p.tx_id).unwrap_err();
            assert!(e.contains("冲突"), "{e}");
            let c = cancel_tx(&env.workspaces, &info.workspace_id, &p.tx_id).unwrap();
            assert_eq!(c.state, "cancelled");
        }
        assert_eq!(fs::read(&board).unwrap(), board_after, "cancelling stale plans must not touch files");
        assert_workspace_consistent(&info);
        // winner undo restores the exact baseline.
        let undone = undo_tx(&env.workspaces, &info.workspace_id, &winner.tx_id).unwrap();
        assert_eq!(undone.state, "undone");
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_workspace_consistent(&info);
    }

    /* ------------------- WP4-16: post-recovery commit / undo; recovered is terminal ------------------- */

    #[test]
    fn post_recovery_plan_commit_undo_redo_work_and_recovered_tx_is_terminal() {
        let env = TestEnv::new("post-recovery");
        let info = env.create();
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let sch_before = fs::read(&sch).unwrap();
        let tx1 = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx_with(&env.workspaces, &info.workspace_id, &tx1.tx_id, true).unwrap_err();
        assert_eq!(
            get_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).unwrap().state,
            "committing"
        );
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.incomplete, vec![tx1.tx_id.clone()]);
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert!(r.warnings.is_empty(), "{:?}", r.warnings);
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);

        // Recovered is terminal: no undo/redo/cancel/commit; files and counts stay untouched.
        let recovered = get_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).unwrap();
        assert_eq!((recovered.state.as_str(), recovered.recovered), ("recovered", true));
        for (name, res) in [
            ("undo", undo_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id)),
            ("redo", redo_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id)),
            ("cancel", cancel_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id)),
            ("commit", commit_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id)),
        ] {
            assert!(res.is_err(), "{name} must be refused for a recovered tx");
        }
        let again = get_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).unwrap();
        assert_eq!(
            (again.state.as_str(), again.undo_count, again.redo_count, again.recovered),
            ("recovered", 0, 0, true)
        );
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        assert_workspace_consistent(&info);

        // Fresh plan -> commit -> undo -> redo on the recovered workspace.
        let tx2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R2", None, "33k")],
        )
        .unwrap();
        assert_eq!(tx2.base["board.kicad_pcb"], sha256_hex(&board_before));
        let committed = commit_tx(&env.workspaces, &info.workspace_id, &tx2.tx_id).unwrap();
        assert_eq!(committed.state, "committed");
        let board_after = fs::read(&board).unwrap();
        assert!(env.read_board(&info).contains("(property \"Value\" \"33k\""));
        assert_eq!(sha256_hex(&board_after), shas(&tx2, "board.kicad_pcb").1);
        assert_workspace_consistent(&info);
        let undone = undo_tx(&env.workspaces, &info.workspace_id, &tx2.tx_id).unwrap();
        assert_eq!((undone.state.as_str(), undone.undo_count, undone.redo_count), ("undone", 1, 0));
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        let redone = redo_tx(&env.workspaces, &info.workspace_id, &tx2.tx_id).unwrap();
        assert_eq!((redone.state.as_str(), redone.undo_count, redone.redo_count), ("committed", 1, 1));
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_workspace_consistent(&info);
        // Old recovered tx is still terminal after newer activity; recover again is a no-op.
        let r3 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(
            (r3.checked, r3.incomplete.len(), r3.recovered.len(), r3.warnings.len()),
            (2, 0, 0, 0)
        );
        assert!(undo_tx(&env.workspaces, &info.workspace_id, &tx1.tx_id).is_err());
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_workspace_consistent(&info);
    }

    /* ------------------- WP4-17 / 18: recovery-failure safe state, then successful retry ------------------- */

    #[test]
    fn recovery_failure_on_missing_or_corrupt_snapshot_is_safe_and_retryable() {
        let env = TestEnv::new("recover-fail-snap");
        let info = env.create();
        let ws = ws_dir(&info);
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let sch_before = fs::read(&sch).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let board_after = fs::read(&board).unwrap();
        let sch_after = fs::read(&sch).unwrap();
        // Fault injection: ALL files already hold committed bytes and meta holds after hashes,
        // but the journal is still `committing` (as if the process died just before the final
        // journal write). Recovery must roll both files back to `before`.
        force_state(&info, &plan.tx_id, "committing");
        let bsnap = snap(&info, &plan.tx_id, "before", "board.kicad_pcb");
        let ssnap = snap(&info, &plan.tx_id, "before", "root.kicad_sch");
        assert_eq!(fs::read(&bsnap).unwrap(), board_before);
        assert_eq!(fs::read(&ssnap).unwrap(), sch_before);

        // (1) before snapshot of file #1 missing: recover fails safely, nothing overwritten.
        fs::remove_file(&bsnap).unwrap();
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
        assert_eq!(r.recovered.len(), 1);
        assert!(!r.recovered[0].ok);
        assert!(r.recovered[0].files_restored.is_empty(), "{:?}", r.recovered[0].files_restored);
        assert!(
            r.recovered[0].note.contains("恢复未完成") && r.recovered[0].note.contains("board.kicad_pcb"),
            "{}",
            r.recovered[0].note
        );
        assert!(r.recovered[0].note.contains("重试") || r.recovered[0].note.contains("事务保持"), "{}", r.recovered[0].note);
        assert_eq!(fs::read(&board).unwrap(), board_after, "unverifiable file must not be overwritten");
        assert_eq!(fs::read(&sch).unwrap(), sch_after);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committing", "tx must stay incomplete");
        assert!(!rec.recovered);
        assert!(rec.error.as_deref().unwrap_or("").contains("恢复未完成"), "{:?}", rec.error);
        let meta = read_meta(&ws).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&board_after));
        assert_eq!(meta.current_hashes["root.kicad_sch"], sha256_hex(&sch_after));
        assert!(ssnap.exists(), "other snapshot kept for retry");
        // new mutations remain blocked while the tx is incomplete.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("未完成的事务") && e.contains("p1_tx_recover"), "{e}");

        // (2) truncated/garbage snapshot for file #1: still refused, still nothing written.
        fs::write(&bsnap, &board_before[..board_before.len() / 2]).unwrap();
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(!r.recovered[0].ok);
        assert_eq!(fs::read(&board).unwrap(), board_after);
        assert_eq!(fs::read(&sch).unwrap(), sch_after);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committing");

        // (3) restore file #1's snapshot, corrupt file #2's: file #1 is rolled back (verified) and
        // recorded in meta; file #2 is NOT overwritten; tx stays committing.
        fs::write(&bsnap, &board_before).unwrap();
        fs::write(&ssnap, b"garbage").unwrap();
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(!r.recovered[0].ok);
        assert_eq!(r.recovered[0].files_restored, vec!["board.kicad_pcb".to_string()]);
        assert!(r.recovered[0].note.contains("root.kicad_sch"), "{}", r.recovered[0].note);
        assert_eq!(fs::read(&board).unwrap(), board_before, "verified file #1 restored to before");
        assert_eq!(fs::read(&sch).unwrap(), sch_after, "file #2 must stay untouched while its snapshot is corrupt");
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committing");
        let meta = read_meta(&ws).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&board_before));
        assert_eq!(meta.current_hashes["root.kicad_sch"], sha256_hex(&sch_after));

        // (4) retry while file #2's snapshot is still corrupt: file #1 is skipped (already at
        // before, no snapshot needed), file #2 still refused; no data loss.
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(!r.recovered[0].ok);
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_after);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committing");

        // (5) restore file #2's snapshot -> retry succeeds; both files and meta are back to before.
        fs::write(&ssnap, &sch_before).unwrap();
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(r.recovered[0].files_restored.len(), 2, "{:?}", r.recovered[0].files_restored);
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.recovered, rec.error.is_none()), ("recovered", true, true));
        assert_workspace_consistent(&info);
        assert!(!ws.join("snapshots").join(&plan.tx_id).exists());

        // (6) duplicate recovery is idempotent; normal work resumes afterwards.
        let r2 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r2.incomplete.is_empty() && r2.recovered.is_empty());
        assert_eq!(fs::read(&board).unwrap(), board_before);
        let p2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R2", None, "9k1")],
        )
        .unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
        assert!(env.read_board(&info).contains("(property \"Value\" \"9k1\""));
        assert_workspace_consistent(&info);
    }

    #[test]
    fn recovery_refuses_to_overwrite_external_edits_and_succeeds_after_user_resolution() {
        let env = TestEnv::new("recover-extmod");
        let info = env.create();
        let ws = ws_dir(&info);
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let sch_before = fs::read(&sch).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        // Simulated interruption: board at after bytes (partial write), sch still before.
        commit_tx_with(&env.workspaces, &info.workspace_id, &plan.tx_id, true).unwrap_err();
        let board_partial = fs::read(&board).unwrap();
        assert_eq!(sha256_hex(&board_partial), shas(&plan, "board.kicad_pcb").1);
        assert_eq!(sha256_hex(&sch_before), shas(&plan, "root.kicad_sch").0);

        // User edits the partially-written file externally while the tx is incomplete.
        let mut external = board_partial.clone();
        external.extend_from_slice(b"\n; user edit made after the interrupted commit\n");
        fs::write(&board, &external).unwrap();
        let external_backup = env.base.join("user-external-edit.backup.kicad_pcb");
        fs::write(&external_backup, &external).unwrap();

        // (1) first recover: must refuse to overwrite the external edit; tx stays incomplete.
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
        assert_eq!(r.recovered.len(), 1);
        assert!(r.warnings.is_empty(), "{:?}", r.warnings);
        assert!(!r.recovered[0].ok, "recover must refuse to overwrite the external edit");
        assert!(r.recovered[0].files_restored.is_empty(), "{:?}", r.recovered[0].files_restored);
        let note = &r.recovered[0].note;
        assert!(note.contains("外部修改") && note.contains("board.kicad_pcb"), "{note}");
        assert!(note.contains("快照"), "guidance should point at the snapshot: {note}");
        assert_eq!(fs::read(&board).unwrap(), external, "external edit must remain intact");
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "committing");
        assert!(!rec.recovered);
        assert!(rec.error.as_deref().unwrap_or("").contains("外部修改"), "{:?}", rec.error);
        assert!(snap(&info, &plan.tx_id, "before", "board.kicad_pcb").exists(), "snapshot kept for retry/manual recovery");
        assert_eq!(
            read_meta(&ws).unwrap().current_hashes["board.kicad_pcb"],
            sha256_hex(&board_before),
            "meta untouched by the refused recovery"
        );
        // still blocked from new mutations until recovery succeeds.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("未完成的事务"), "{e}");
        // (2) a second recover attempt is equally safe (idempotent refusal).
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(!r.recovered[0].ok);
        assert_eq!(fs::read(&board).unwrap(), external);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committing");

        // (3) User follows the guidance: backs up / moves the externally edited file away.
        // A missing file is restorable because its prior bytes are known and hash-verified.
        fs::remove_file(&board).unwrap();
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        assert_eq!(fs::read(&external_backup).unwrap(), external, "user's backup untouched");
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
        assert_workspace_consistent(&info);

        // (4) Alternative guidance path on a second workspace: restore the file from the before
        // snapshot (after backing up the edit), then retry -> succeeds without needing the snapshot.
        let env2 = TestEnv::new("recover-extmod-manual");
        let info2 = env2.create();
        let board2 = env2.board(&info2);
        let before2 = fs::read(&board2).unwrap();
        let plan2 = plan_tx(&env2.workspaces, &info2.workspace_id, r1_ops()).unwrap();
        commit_tx_with(&env2.workspaces, &info2.workspace_id, &plan2.tx_id, true).unwrap_err();
        let mut ext2 = fs::read(&board2).unwrap();
        ext2.extend_from_slice(b"\n; another external edit\n");
        fs::write(&board2, &ext2).unwrap();
        assert!(!recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap().recovered[0].ok);
        assert_eq!(fs::read(&board2).unwrap(), ext2);
        let backup2 = env2.base.join("kept-external-edit.kicad_pcb");
        fs::write(&backup2, &ext2).unwrap();
        fs::copy(snap(&info2, &plan2.tx_id, "before", "board.kicad_pcb"), &board2).unwrap();
        let r2 = recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        assert!(r2.recovered[0].ok, "{}", r2.recovered[0].note);
        assert_eq!(fs::read(&board2).unwrap(), before2);
        assert_eq!(fs::read(&backup2).unwrap(), ext2);
        assert_workspace_consistent(&info2);
    }

    #[test]
    fn cancel_of_interrupted_tx_refuses_to_overwrite_external_edits() {
        let env = TestEnv::new("cancel-extmod");
        let info = env.create();
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx_with(&env.workspaces, &info.workspace_id, &plan.tx_id, true).unwrap_err();
        let mut external = fs::read(&board).unwrap();
        external.extend_from_slice(b"\n; external edit before cancel\n");
        fs::write(&board, &external).unwrap();

        // cancel pre-check passes (the before snapshot is valid) but the restore step refuses to
        // clobber the external edit; the tx is left `failed` (incomplete) so recover can retry.
        let e = cancel_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("取消失败") && e.contains("外部修改"), "{e}");
        assert_eq!(fs::read(&board).unwrap(), external, "cancel must not overwrite the external edit");
        assert_eq!(fs::read(&sch).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(fs::read(&board).unwrap(), external);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(rec.state, "failed", "cancel failure leaves the tx incomplete (failed) so recover can retry");
        assert!(!rec.recovered);
        assert!(rec.error.as_deref().unwrap_or("").contains("外部修改"), "{:?}", rec.error);
        assert!(snap(&info, &plan.tx_id, "before", "board.kicad_pcb").exists(), "snapshot kept");

        // recover also refuses while the file is still externally modified.
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(!r.recovered[0].ok);
        assert_eq!(fs::read(&board).unwrap(), external);
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "failed");

        // user restores the before snapshot; now recover finishes the rollback.
        fs::copy(snap(&info, &plan.tx_id, "before", "board.kicad_pcb"), &board).unwrap();
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), SCHEMATIC.as_bytes());
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
        assert_workspace_consistent(&info);
    }

    /* ------------------- WP4-12 / 13: target replaced by directory / symlink / junction ------------------- */

    #[test]
    fn replaced_target_directory_or_symlink_is_refused_by_plan_commit_undo_and_recover() {
        let env = TestEnv::new("replace-target");
        let info = env.create();
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();

        // directory in place of the tracked file -> commit refused before any write.
        fs::remove_file(&board).unwrap();
        fs::create_dir(&board).unwrap();
        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert!(board.is_dir(), "must not replace the directory");
        assert_eq!(fs::read(&sch).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "planned");
        assert!(!snap(&info, &plan.tx_id, "after", "board.kicad_pcb").exists());
        // plan against a directory -> refused, no journal added.
        let e = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
        )
        .unwrap_err();
        assert!(e.contains("目录") && e.contains("board.kicad_pcb"), "{e}");
        assert_eq!(list_tx(&env.workspaces, &info.workspace_id).unwrap().len(), 1);
        // restore the real file, then commit normally.
        fs::remove_dir(&board).unwrap();
        fs::write(&board, &board_before).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let board_after = fs::read(&board).unwrap();
        let sch_after = fs::read(&sch).unwrap();

        // undo with a directory in place of the committed file -> 冲突, state/bytes intact.
        fs::remove_file(&board).unwrap();
        fs::create_dir(&board).unwrap();
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("board.kicad_pcb"), "{e}");
        assert!(board.is_dir());
        assert_eq!(fs::read(&sch).unwrap(), sch_after);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.undo_count), ("committed", 0));
        fs::remove_dir(&board).unwrap();

        // symlink in place of the target (where the OS/user allows creating symlinks): the link
        // points at a file whose bytes DO match the expected after hash, so only the symlink
        // check can refuse it.
        let decoy = env.base.join("decoy-after.kicad_pcb");
        fs::write(&decoy, &board_after).unwrap();
        #[cfg(windows)]
        let symlink_made = std::os::windows::fs::symlink_file(&decoy, &board).is_ok();
        #[cfg(unix)]
        let symlink_made = {
            std::os::unix::fs::symlink(&decoy, &board).unwrap();
            true
        };
        if symlink_made {
            assert!(fs::symlink_metadata(&board).unwrap().file_type().is_symlink());
            let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
            assert!(e.contains("冲突") && e.contains("board.kicad_pcb") && e.contains("符号链接"), "{e}");
            assert!(fs::symlink_metadata(&board).unwrap().file_type().is_symlink(), "undo must not replace the symlink");
            assert_eq!(fs::read(&decoy).unwrap(), board_after, "decoy target must not be written through");
            let e = plan_tx(
                &env.workspaces,
                &info.workspace_id,
                vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "1k")],
            )
            .unwrap_err();
            assert!(e.contains("冲突") && e.contains("符号链接"), "{e}");
            assert_eq!(fs::read(&decoy).unwrap(), board_after);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.undo_count), ("committed", 0));
            fs::remove_file(&board).unwrap();
        } else {
            eprintln!("note: symlink creation not permitted on this host; symlink-target case skipped (directory case covered)");
        }
        fs::write(&board, &board_after).unwrap();
        let undone = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(undone.state, "undone");
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), SCHEMATIC.as_bytes());

        // recovery with a directory in place of a partially-written file: refused safely, retry works.
        let env2 = TestEnv::new("replace-target-recover");
        let info2 = env2.create();
        let board2 = env2.board(&info2);
        let plan2 = plan_tx(&env2.workspaces, &info2.workspace_id, r1_ops()).unwrap();
        commit_tx_with(&env2.workspaces, &info2.workspace_id, &plan2.tx_id, true).unwrap_err();
        let partial = fs::read(&board2).unwrap();
        fs::remove_file(&board2).unwrap();
        fs::create_dir(&board2).unwrap();
        let r = recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        assert!(!r.recovered[0].ok);
        assert!(
            r.recovered[0].note.contains("board.kicad_pcb") && r.recovered[0].note.contains("目录"),
            "{}",
            r.recovered[0].note
        );
        assert!(board2.is_dir(), "directory must not be replaced by the snapshot");
        assert_eq!(get_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap().state, "committing");
        assert_eq!(fs::read(env2.sch(&info2)).unwrap(), SCHEMATIC.as_bytes());
        fs::remove_dir(&board2).unwrap();
        fs::write(&board2, &partial).unwrap();
        let r = recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(fs::read(&board2).unwrap(), BOARD.as_bytes());

        // symlinked / junctioned parent directory: a nested tracked file resolves outside the
        // copy -> the write is refused and the outside file is untouched.
        let env3 = TestEnv::new("replace-parent-link");
        fs::write(env3.source.join("sub").join("nested.kicad_pcb"), BOARD).unwrap();
        let info3 = env3.create();
        let project3 = Path::new(&info3.root);
        let outside3 = env3.base.join("outside-dir");
        fs::create_dir_all(&outside3).unwrap();
        fs::write(outside3.join("nested.kicad_pcb"), BOARD).unwrap();
        fs::write(outside3.join("notes.txt"), "outside notes\n").unwrap();
        fs::remove_dir_all(project3.join("sub")).unwrap();
        let link = project3.join("sub");
        #[cfg(windows)]
        let linked = {
            if std::os::windows::fs::symlink_dir(&outside3, &link).is_ok() {
                true
            } else {
                // Junctions work without the "create symbolic links" privilege on Windows.
                let status = std::process::Command::new("cmd")
                    .args(["/C", "mklink", "/J"])
                    .arg(&link)
                    .arg(&outside3)
                    .status();
                matches!(status, Ok(s) if s.success()) && fs::symlink_metadata(&link).is_ok()
            }
        };
        #[cfg(unix)]
        let linked = {
            std::os::unix::fs::symlink(&outside3, &link).unwrap();
            true
        };
        if linked {
            let e = plan_tx(
                &env3.workspaces,
                &info3.workspace_id,
                vec![op("pcb_set_property", "sub/nested.kicad_pcb", "R1", None, "1k")],
            )
            .unwrap_err();
            assert!(e.contains("冲突") || e.contains("路径") || e.contains("越界"), "{e}");
            assert!(e.contains("nested.kicad_pcb"), "{e}");
            assert_eq!(
                fs::read(outside3.join("nested.kicad_pcb")).unwrap(),
                BOARD.as_bytes(),
                "outside file must not be touched through the linked parent"
            );
            assert!(list_tx(&env3.workspaces, &info3.workspace_id).unwrap().is_empty());
            #[cfg(windows)]
            let _ = fs::remove_dir(&link);
            #[cfg(unix)]
            let _ = fs::remove_file(&link);
        } else {
            eprintln!("note: no symlink/junction privilege on this host; symlinked-parent case skipped");
        }
    }

    /* ------------------- WP4-11: path traversal via a tampered journal ------------------- */

    #[test]
    fn tampered_journal_paths_are_rejected_by_commit_undo_and_recover() {
        // commit: a journal whose files[].file escapes the copy is refused before any write.
        let env = TestEnv::new("tamper-commit");
        let info = env.create();
        let ws = ws_dir(&info);
        let meta_before = fs::read(ws.join("meta.json")).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let mut v = raw_record(&info, &plan.tx_id);
        v["files"][0]["file"] = serde_json::Value::String("../meta.json".to_string());
        write_raw_record(&info, &plan.tx_id, &v);
        let e = commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("路径不安全") && e.contains("未规范化"), "{e}");
        assert_eq!(fs::read(ws.join("meta.json")).unwrap(), meta_before);
        assert_eq!(fs::read(env.board(&info)).unwrap(), BOARD.as_bytes());
        assert_eq!(fs::read(env.sch(&info)).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "planned");
        // restore the entry -> commit works.
        let mut v = raw_record(&info, &plan.tx_id);
        v["files"][0]["file"] = serde_json::Value::String("board.kicad_pcb".to_string());
        write_raw_record(&info, &plan.tx_id, &v);
        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let board_after = fs::read(env.board(&info)).unwrap();
        let meta_after = fs::read(ws.join("meta.json")).unwrap();

        // undo: tampered journal path is not in the tracked list -> 冲突, state stays committed.
        let mut v = raw_record(&info, &plan.tx_id);
        v["files"][0]["file"] = serde_json::Value::String("../meta.json".to_string());
        write_raw_record(&info, &plan.tx_id, &v);
        let e = undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap_err();
        assert!(e.contains("冲突") && e.contains("不在工作区跟踪列表"), "{e}");
        assert_eq!(fs::read(ws.join("meta.json")).unwrap(), meta_after, "meta.json untouched by tampered undo");
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_after);
        let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!((rec.state.as_str(), rec.undo_count), ("committed", 0));
        // restore the entry -> undo/redo work again.
        let mut v = raw_record(&info, &plan.tx_id);
        v["files"][0]["file"] = serde_json::Value::String("board.kicad_pcb".to_string());
        write_raw_record(&info, &plan.tx_id, &v);
        undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        assert_eq!(fs::read(env.board(&info)).unwrap(), BOARD.as_bytes());

        // recover: a tampered journal path is refused per-file; meta.json and the rest of the
        // workspace are untouched and the tx stays incomplete until the journal is repaired.
        let env2 = TestEnv::new("tamper-recover");
        let info2 = env2.create();
        let ws2 = ws_dir(&info2);
        let plan2 = plan_tx(&env2.workspaces, &info2.workspace_id, r1_ops()).unwrap();
        commit_tx_with(&env2.workspaces, &info2.workspace_id, &plan2.tx_id, true).unwrap_err();
        let board2_partial = fs::read(env2.board(&info2)).unwrap();
        assert_eq!(sha256_hex(&board2_partial), shas(&plan2, "board.kicad_pcb").1);
        let mut v = raw_record(&info2, &plan2.tx_id);
        v["files"][0]["file"] = serde_json::Value::String("../meta.json".to_string());
        write_raw_record(&info2, &plan2.tx_id, &v);
        let r = recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        assert_eq!(r.incomplete, vec![plan2.tx_id.clone()]);
        assert!(!r.recovered[0].ok);
        assert!(r.recovered[0].files_restored.is_empty(), "{:?}", r.recovered[0].files_restored);
        assert!(
            r.recovered[0].note.contains("../meta.json") && r.recovered[0].note.contains("路径"),
            "{}",
            r.recovered[0].note
        );
        // recover rewrites meta.json even when no file was restored (same logical content; the
        // HashMap key order may differ), so compare the tracked hashes rather than raw bytes.
        let meta2_after = read_meta(&ws2).unwrap();
        for f in &info2.files {
            assert_eq!(
                meta2_after.current_hashes.get(&f.path),
                Some(&f.sha256),
                "meta entry changed by tampered recover for {}",
                f.path
            );
        }
        assert_eq!(fs::read(env2.board(&info2)).unwrap(), board2_partial, "no file written for the tampered entry");
        assert_eq!(fs::read(env2.sch(&info2)).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(get_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap().state, "committing");
        let r = recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        assert!(!r.recovered[0].ok, "still refused on retry while the journal is tampered");
        // repair the entry -> recovery completes normally.
        let mut v = raw_record(&info2, &plan2.tx_id);
        v["files"][0]["file"] = serde_json::Value::String("board.kicad_pcb".to_string());
        write_raw_record(&info2, &plan2.tx_id, &v);
        let r = recover_workspace(&env2.workspaces, &info2.workspace_id).unwrap();
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(fs::read(env2.board(&info2)).unwrap(), BOARD.as_bytes());
        assert_eq!(fs::read(env2.sch(&info2)).unwrap(), SCHEMATIC.as_bytes());
        assert_eq!(get_tx(&env2.workspaces, &info2.workspace_id, &plan2.tx_id).unwrap().state, "recovered");
        assert_workspace_consistent(&info2);
    }

    /* ------------------- WP4-17: duplicate recovery across multiple incomplete txs ------------------- */

    #[test]
    fn duplicate_recovery_handles_multiple_incomplete_transactions_idempotently() {
        let env = TestEnv::new("recover-multi");
        let info = env.create();
        let board = env.board(&info);
        let sch = env.sch(&info);
        let board_before = fs::read(&board).unwrap();
        let sch_before = fs::read(&sch).unwrap();

        // Three planned transactions from the same baseline (planning neither blocks on other
        // `planned` records nor writes project files).
        let plan_a = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        let plan_b = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R2", None, "33k")],
        )
        .unwrap();
        let plan_c = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("sch_set_property", "root.kicad_sch", "R2", Some("Value"), "33k")],
        )
        .unwrap();
        // Interrupt A mid-commit (board written to A's after bytes, sch still before).
        commit_tx_with(&env.workspaces, &info.workspace_id, &plan_a.tx_id, true).unwrap_err();
        assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan_a.tx_id).unwrap().state, "committing");
        assert!(env.read_board(&info).contains("(property \"Value\" \"47k\""));
        // Fault injection: B as if its commit had failed before writing; C as if an undo had
        // been interrupted (its file already at the before hash).
        force_state(&info, &plan_b.tx_id, "failed");
        force_state(&info, &plan_c.tx_id, "undoing");
        let meta = read_meta(&ws_dir(&info)).unwrap();
        assert_eq!(meta.current_hashes["board.kicad_pcb"], sha256_hex(&board_before));
        assert_eq!(meta.current_hashes["root.kicad_sch"], sha256_hex(&sch_before));

        // One recovery pass handles all three, oldest first; duplicate call is a no-op.
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.checked, 3);
        assert_eq!(
            r.incomplete,
            vec![plan_a.tx_id.clone(), plan_b.tx_id.clone(), plan_c.tx_id.clone()],
            "all incomplete txs, oldest first"
        );
        assert_eq!(r.recovered.len(), 3);
        for rr in &r.recovered {
            assert!(rr.ok, "{}: {}", rr.tx_id, rr.note);
        }
        let ra = r.recovered.iter().find(|x| x.tx_id == plan_a.tx_id).unwrap();
        assert_eq!(ra.files_restored.len(), 2, "{:?}", ra.files_restored);
        let rb = r.recovered.iter().find(|x| x.tx_id == plan_b.tx_id).unwrap();
        assert_eq!(rb.files_restored, vec!["board.kicad_pcb".to_string()]);
        let rc = r.recovered.iter().find(|x| x.tx_id == plan_c.tx_id).unwrap();
        assert_eq!(rc.files_restored, vec!["root.kicad_sch".to_string()]);
        assert!(r.warnings.is_empty(), "{:?}", r.warnings);
        // Everything is back to the shared baseline; each tx is terminal recovered, snapshots gone.
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        assert_workspace_consistent(&info);
        for p in [&plan_a, &plan_b, &plan_c] {
            let rec = get_tx(&env.workspaces, &info.workspace_id, &p.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered, rec.error.is_none()), ("recovered", true, true));
            assert!(
                !ws_dir(&info).join("snapshots").join(&p.tx_id).exists(),
                "snapshots cleaned for {}",
                p.tx_id
            );
        }
        let r2 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r2.checked, 3);
        assert!(r2.incomplete.is_empty(), "{:?}", r2.incomplete);
        assert!(r2.recovered.is_empty());
        assert!(r2.warnings.is_empty(), "{:?}", r2.warnings);
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_eq!(fs::read(&sch).unwrap(), sch_before);
        // all three remain terminal; a fresh plan/commit/undo works afterwards.
        for p in [&plan_a, &plan_b, &plan_c] {
            assert!(undo_tx(&env.workspaces, &info.workspace_id, &p.tx_id).is_err());
            assert!(cancel_tx(&env.workspaces, &info.workspace_id, &p.tx_id).is_err());
        }
        let p2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![op("pcb_set_property", "board.kicad_pcb", "R1", None, "8k2")],
        )
        .unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
        assert!(env.read_board(&info).contains("(property \"Value\" \"8k2\""));
        undo_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
        assert_eq!(fs::read(&board).unwrap(), board_before);
        assert_workspace_consistent(&info);
    }

    /* =====================================================================================
     * P1-003 WP3 — fault/termination injection points, deterministic abort states, temp cleanup
     *
     * These tests never set OPENPCB_P1_TERMINATE_AT / OPENPCB_P1_PAUSE_AT: they record the
     * points reached on the test thread via `p1_test_event` and reproduce the on-disk state of
     * each abort point by tampering with the temp workspace's journal/meta/files (like the
     * P1-002 tests). Real `abort()` / external `Stop-Process -Force` termination is exercised
     * end-to-end by `scripts/p1_003-crash-e2e.mjs`; a unit test cannot survive `abort()`.
     * =================================================================================== */

    fn require_no_fault_env() {
        for k in [
            "OPENPCB_P1_TERMINATE_AT",
            "OPENPCB_P1_PAUSE_AT",
            "OPENPCB_P1_PAUSE_MS",
        ] {
            assert!(
                std::env::var_os(k).is_none(),
                "refusing to run a WP3 fault test with {k} set (it would terminate/pause the test process)"
            );
        }
    }

    fn strs(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    fn file_cycle_points(prefix: &str, files: usize) -> Vec<String> {
        let mut out = Vec::new();
        for i in 0..files {
            out.push(format!("{prefix}.file.{i}.before_temp"));
            out.push(format!("{prefix}.file.{i}.after_temp"));
            out.push(format!("{prefix}.file.{i}.after_replace"));
        }
        out
    }

    #[test]
    fn fault_action_is_pure_exact_and_bounded() {
        require_no_fault_env();
        assert_eq!(
            p1_fault_action(None, None, None, "commit.start"),
            P1FaultAction::None
        );
        // exact point match only
        assert_eq!(
            p1_fault_action(Some("commit.start"), None, None, "commit.start"),
            P1FaultAction::Terminate
        );
        assert_eq!(
            p1_fault_action(Some("commit.start"), None, None, "commit.journal.before"),
            P1FaultAction::None
        );
        assert_eq!(
            p1_fault_action(Some("commit.start"), None, None, "commit.star"),
            P1FaultAction::None
        );
        assert_eq!(
            p1_fault_action(Some("commit.start"), None, None, " commit.start"),
            P1FaultAction::None
        );
        // pause default, explicit value, invalid value falls back to default, clamped to max
        assert_eq!(
            p1_fault_action(None, Some("commit.file.0.after_temp"), None, "commit.file.0.after_temp"),
            P1FaultAction::Pause(P1_DEFAULT_PAUSE_MS)
        );
        assert_eq!(P1_DEFAULT_PAUSE_MS, 8000);
        assert_eq!(
            p1_fault_action(None, Some("p"), Some("2500"), "p"),
            P1FaultAction::Pause(2500)
        );
        assert_eq!(
            p1_fault_action(None, Some("p"), Some(" 1200 "), "p"),
            P1FaultAction::Pause(1200)
        );
        assert_eq!(
            p1_fault_action(None, Some("p"), Some("0"), "p"),
            P1FaultAction::Pause(0)
        );
        assert_eq!(
            p1_fault_action(None, Some("p"), Some("bogus"), "p"),
            P1FaultAction::Pause(P1_DEFAULT_PAUSE_MS)
        );
        assert_eq!(
            p1_fault_action(None, Some("p"), Some("-5"), "p"),
            P1FaultAction::Pause(P1_DEFAULT_PAUSE_MS)
        );
        assert_eq!(
            p1_fault_action(None, Some("p"), Some("999999999999"), "p"),
            P1FaultAction::Pause(P1_MAX_PAUSE_MS)
        );
        assert_eq!(
            p1_fault_action(None, Some("p"), None, "q"),
            P1FaultAction::None
        );
        // terminate wins over pause when both name the same point
        assert_eq!(
            p1_fault_action(Some("p"), Some("p"), Some("10"), "p"),
            P1FaultAction::Terminate
        );
    }

    #[test]
    fn p1_fault_points_are_reachable_in_documented_order() {
        require_no_fault_env();
        let env = TestEnv::new("fault-points");
        let info = env.create();
        let files = ["board.kicad_pcb", "root.kicad_sch"];

        let _ = take_points();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        assert_eq!(take_points(), strs(&["plan.journal.before", "plan.journal.after"]));

        commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let mut want_commit = strs(&["commit.start", "commit.journal.before", "commit.journal.after"]);
        want_commit.extend(file_cycle_points("commit", 2));
        want_commit.extend(strs(&[
            "commit.after_all_files",
            "commit.after_snapshots",
            "commit.meta.after",
            "commit.journal_final.before",
            "commit.journal_final.after",
        ]));
        assert_eq!(take_points(), want_commit, "commit point order");

        undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let mut want_undo = strs(&["undo.start", "undo.journal.before", "undo.journal.after"]);
        want_undo.extend(file_cycle_points("undo", 2));
        want_undo.extend(strs(&[
            "undo.after_all_files",
            "undo.meta.after",
            "undo.journal_final.before",
            "undo.journal_final.after",
        ]));
        assert_eq!(take_points(), want_undo, "undo point order");

        redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
        let mut want_redo = strs(&["redo.start", "redo.journal.before", "redo.journal.after"]);
        want_redo.extend(file_cycle_points("redo", 2));
        want_redo.extend(strs(&[
            "redo.after_all_files",
            "redo.meta.after",
            "redo.journal_final.before",
            "redo.journal_final.after",
        ]));
        assert_eq!(take_points(), want_redo, "redo point order");

        // Recovery point order: interrupt a fresh 2-file commit after the first file replace.
        let plan2 = plan_tx(
            &env.workspaces,
            &info.workspace_id,
            vec![
                op("pcb_set_property", files[0], "R1", None, "33k"),
                op("sch_set_property", files[1], "R1", Some("Value"), "33k"),
            ],
        )
        .unwrap();
        let _ = take_points();
        let err = commit_tx_with(&env.workspaces, &info.workspace_id, &plan2.tx_id, true).unwrap_err();
        assert!(err.contains("simulated interruption"), "{err}");
        assert_eq!(
            take_points(),
            strs(&[
                "commit.start",
                "commit.journal.before",
                "commit.journal.after",
                "commit.file.0.before_temp",
                "commit.file.0.after_temp",
                "commit.file.0.after_replace",
            ]),
            "P1-002 OPENPCB_P1_TEST_CRASH hook still interrupts right after the first file"
        );
        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert_eq!(r.incomplete, vec![plan2.tx_id.clone()]);
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(
            take_points(),
            strs(&[
                "recover.start",
                "recover.after_restore.0",
                "recover.after_restore.1",
                "recover.before_finalize",
                "recover.after_finalize",
            ]),
            "recovery point order"
        );
        assert_workspace_consistent(&info);

        // Idempotent second pass: only the entry point is reached, nothing is changed.
        let r2 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r2.incomplete.is_empty() && r2.recovered.is_empty());
        assert_eq!(take_points(), strs(&["recover.start"]));
        assert_workspace_consistent(&info);
    }

    #[test]
    fn recovery_restores_expected_sha256_from_each_deterministic_abort_state() {
        require_no_fault_env();
        let files = ["board.kicad_pcb", "root.kicad_sch"];
        let file_names = vec![files[0].to_string(), files[1].to_string()];

        // ---- (a) journal still `planned` (no commit write happened): close, touch nothing ----
        {
            let env = TestEnv::new("abort-state-planned");
            let info = env.create();
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            assert_eq!(
                get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state,
                "planned"
            );
            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
            assert_eq!(r.recovered.len(), 1);
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            assert!(r.recovered[0].files_restored.is_empty(), "planned tx wrote no project file");
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            assert!(!ws_dir(&info).join("snapshots").join(&plan.tx_id).exists());
            assert_workspace_consistent(&info);
            let r2 = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert!(r2.incomplete.is_empty() && r2.recovered.is_empty());
        }

        // ---- (b) journal `committing`, no project file written yet ----
        {
            let env = TestEnv::new("abort-state-committing-only");
            let info = env.create();
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            force_state(&info, &plan.tx_id, "committing");
            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            assert_eq!(r.recovered[0].files_restored, file_names);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            assert!(!ws_dir(&info).join("snapshots").join(&plan.tx_id).exists());
            assert_workspace_consistent(&info);
        }

        // ---- (c) abort after first file replace: board=after, sch=before, meta=before ----
        {
            let env = TestEnv::new("abort-state-first-replace");
            let info = env.create();
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            let err = commit_tx_with(&env.workspaces, &info.workspace_id, &plan.tx_id, true).unwrap_err();
            assert!(err.contains("simulated interruption"), "{err}");
            // Deterministic state at the interruption point.
            assert_eq!(sha256_hex(&fs::read(env.board(&info)).unwrap()), plan.files[0].sha256_after);
            assert_eq!(sha256_hex(&fs::read(env.sch(&info)).unwrap()), plan.files[1].sha256_before);
            let meta_mid = read_meta(&ws_dir(&info)).unwrap();
            assert_eq!(meta_mid.current_hashes[files[0]], plan.files[0].sha256_before);
            assert_eq!(meta_mid.current_hashes[files[1]], plan.files[1].sha256_before);
            assert_eq!(
                get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state,
                "committing"
            );
            assert!(!snap(&info, &plan.tx_id, "after", files[0]).exists());
            assert!(snap(&info, &plan.tx_id, "before", files[0]).exists());

            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            assert_eq!(r.recovered[0].files_restored, file_names);
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
            assert_workspace_consistent(&info);
        }

        // ---- (d) abort after all files replaced, before after-snapshots/meta ----
        {
            let env = TestEnv::new("abort-state-after-all-files");
            let info = env.create();
            let ws = ws_dir(&info);
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            let meta_before = read_meta(&ws).unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            let board_after = fs::read(env.board(&info)).unwrap();
            let sch_after = fs::read(env.sch(&info)).unwrap();
            // Roll disk back to the state right after the last file replace: files=after,
            // after snapshots absent, meta still has the before hashes, journal committing.
            force_state(&info, &plan.tx_id, "committing");
            fs::remove_dir_all(ws.join("snapshots").join(&plan.tx_id).join("after")).unwrap();
            save_meta(&ws, &meta_before).unwrap();
            assert_eq!(sha256_hex(&fs::read(env.board(&info)).unwrap()), plan.files[0].sha256_after);
            assert_eq!(sha256_hex(&fs::read(env.sch(&info)).unwrap()), plan.files[1].sha256_after);
            assert_eq!(read_meta(&ws).unwrap().current_hashes[files[0]], plan.files[0].sha256_before);
            assert!(!snap(&info, &plan.tx_id, "after", files[1]).exists());

            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            assert_ne!(fs::read(env.board(&info)).unwrap(), board_after);
            assert_ne!(fs::read(env.sch(&info)).unwrap(), sch_after);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
            assert_workspace_consistent(&info);
        }

        // ---- (e) abort after meta updated, before the final `committed` journal write ----
        {
            let env = TestEnv::new("abort-state-before-final-journal");
            let info = env.create();
            let ws = ws_dir(&info);
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            force_state(&info, &plan.tx_id, "committing");
            assert_eq!(read_meta(&ws).unwrap().current_hashes[files[0]], plan.files[0].sha256_after);
            assert!(snap(&info, &plan.tx_id, "after", files[0]).exists());
            assert!(snap(&info, &plan.tx_id, "before", files[0]).exists());

            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            // Recovery rolls back even though files AND meta already said "after": the
            // journal was still `committing`, so the transaction is not committed.
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            assert_eq!(read_meta(&ws).unwrap().current_hashes[files[0]], plan.files[0].sha256_before);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
            assert!(!ws.join("snapshots").join(&plan.tx_id).exists());
            assert_workspace_consistent(&info);
        }

        // ---- (f) abort after the final `committed` journal write: fully committed, recover is a no-op ----
        {
            let env = TestEnv::new("abort-state-after-committed-journal");
            let info = env.create();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            let board_after = fs::read(env.board(&info)).unwrap();
            let sch_after = fs::read(env.sch(&info)).unwrap();
            let _ = take_points();
            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert_eq!(r.checked, 1);
            assert!(r.incomplete.is_empty(), "committed tx is not incomplete: {:?}", r.incomplete);
            assert!(r.recovered.is_empty());
            assert_eq!(take_points(), strs(&["recover.start"]));
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_after);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_after);
            assert_eq!(
                get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state,
                "committed"
            );
            assert_workspace_consistent(&info);
            // continued operation: undo and redo still work after the no-op recovery
            undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            redo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_after);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_after);
            assert_workspace_consistent(&info);
        }

        // ---- (g) undo interrupted after the first file was restored ----
        {
            let env = TestEnv::new("abort-state-undo-mid");
            let info = env.create();
            let ws = ws_dir(&info);
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            // Emulate the state at `undo.file.0.after_replace`: journal undoing, board back
            // at before, sch still after, meta still after (meta is saved after all files).
            force_state(&info, &plan.tx_id, "undoing");
            fs::write(env.board(&info), &board_before).unwrap();
            assert_eq!(sha256_hex(&fs::read(env.board(&info)).unwrap()), plan.files[0].sha256_before);
            assert_eq!(sha256_hex(&fs::read(env.sch(&info)).unwrap()), plan.files[1].sha256_after);
            assert_eq!(read_meta(&ws).unwrap().current_hashes[files[1]], plan.files[1].sha256_after);

            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            assert_eq!(r.recovered[0].files_restored, file_names);
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered, rec.undo_count), ("recovered", true, 0));
            assert_workspace_consistent(&info);

            // Post-recovery continued operation on the same workspace.
            let p2 = plan_tx(
                &env.workspaces,
                &info.workspace_id,
                vec![op("pcb_set_property", files[0], "R1", None, "8k2")],
            )
            .unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
            assert!(env.read_board(&info).contains("(property \"Value\" \"8k2\""));
            undo_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_workspace_consistent(&info);
        }

        // ---- (h) redo interrupted after the first file was re-applied: recover rolls back ----
        {
            let env = TestEnv::new("abort-state-redo-mid");
            let info = env.create();
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            let board_after = fs::read(env.board(&info)).unwrap();
            undo_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            // Emulate the state at `redo.file.0.after_replace`: journal committing (redo reuses
            // the committing state), board re-applied to after, sch still before, meta before.
            force_state(&info, &plan.tx_id, "committing");
            fs::write(env.board(&info), &board_after).unwrap();
            assert_eq!(sha256_hex(&fs::read(env.board(&info)).unwrap()), plan.files[0].sha256_after);
            assert_eq!(sha256_hex(&fs::read(env.sch(&info)).unwrap()), plan.files[1].sha256_before);

            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert_eq!(r.incomplete, vec![plan.tx_id.clone()]);
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            // Recovery always restores the before state; it never completes the interrupted redo.
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!(
                (rec.state.as_str(), rec.recovered, rec.undo_count, rec.redo_count),
                ("recovered", true, 1, 0)
            );
            assert_workspace_consistent(&info);

            // Post-recovery a fresh plan/commit/undo/redo cycle works.
            let p2 = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
            undo_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
            redo_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
            undo_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            assert_workspace_consistent(&info);
        }
    }

    #[test]
    fn recovery_cleans_stale_temps_for_tracked_files_only() {
        require_no_fault_env();
        let env = TestEnv::new("stale-temps");
        let info = env.create();
        let ws = ws_dir(&info);
        let project = Path::new(&info.root);
        let board_before = fs::read(env.board(&info)).unwrap();
        let sch_before = fs::read(env.sch(&info)).unwrap();
        let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        force_state(&info, &plan.tx_id, "committing");

        // Two genuine stale temp names produced by atomic_write (one per tracked target) and
        // several look-alikes that must never be removed by recovery.
        let stale = [
            ".board.kicad_pcb.p1tmp-424242-7",
            ".root.kicad_sch.p1tmp-424242-8",
        ];
        let keep = [
            ".board.kicad_pcb.p1tmp-abc-1",     // non-numeric pid
            ".board.kicad_pcb.p1tmp-1-2.bak",   // extra suffix
            "board.kicad_pcb.p1tmp-1-1",        // no leading dot
            ".other.kicad_pcb.p1tmp-1-1",       // not a tracked target
            ".root.kicad_sch.p1tmp-1",          // missing counter
            ".root.kicad_sch.p1tmp-1-2-3",      // extra numeric segment
        ];
        for f in stale.iter().chain(keep.iter()) {
            fs::write(project.join(f), b"stale temp payload").unwrap();
        }
        // A rogue directory with a temp-like name must not be removed either.
        fs::create_dir(project.join(".board.kicad_pcb.p1tmp-9-9")).unwrap();

        let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
        assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
        assert_eq!(r.recovered[0].files_restored, vec![
            "board.kicad_pcb".to_string(),
            "root.kicad_sch".to_string()
        ]);
        for f in stale {
            assert!(!project.join(f).exists(), "stale temp must be cleaned: {f}");
        }
        for f in keep {
            assert!(project.join(f).is_file(), "look-alike must be kept: {f}");
        }
        assert!(project.join(".board.kicad_pcb.p1tmp-9-9").is_dir(), "temp-like directory kept");
        // Tracked bytes are untouched and the journal is terminal; only our look-alikes remain.
        assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
        assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
        assert_eq!(
            get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state,
            "recovered"
        );
        assert!(!ws.join("snapshots").join(&plan.tx_id).exists());
        // Remove the deliberate look-alikes, then the workspace is a clean tracked file set.
        for f in keep {
            fs::remove_file(project.join(f)).unwrap();
        }
        fs::remove_dir(project.join(".board.kicad_pcb.p1tmp-9-9")).unwrap();
        assert_workspace_consistent(&info);

        // Normal commit / undo / redo also leave no .p1tmp-* leftovers behind.
        let p2 = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
        commit_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
        undo_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
        redo_tx(&env.workspaces, &info.workspace_id, &p2.tx_id).unwrap();
        let leftovers: Vec<String> = walk_rel(Path::new(&info.root))
            .into_iter()
            .filter(|p| p.contains(".p1tmp-"))
            .collect();
        assert!(leftovers.is_empty(), "temp leftovers after normal commit/undo/redo: {leftovers:?}");
        assert_workspace_consistent(&info);
    }

    #[test]
    fn recovery_is_idempotent_after_repeated_interruption_stages() {
        require_no_fault_env();
        let files = ["board.kicad_pcb", "root.kicad_sch"];

        // Stage 1: first recovery pass is itself interrupted after the first file is restored
        // (emulated); the second pass must finish and every later pass must be a no-op.
        {
            let env = TestEnv::new("recover-repeat-mid");
            let info = env.create();
            let ws = ws_dir(&info);
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            // All files after + meta after + journal committing (state before recovery).
            commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            force_state(&info, &plan.tx_id, "committing");
            // Emulate `recover.after_restore.0`: board already back at before, sch still after.
            fs::write(env.board(&info), &board_before).unwrap();
            assert_eq!(sha256_hex(&fs::read(env.sch(&info)).unwrap()), plan.files[1].sha256_after);
            assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committing");

            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert_eq!(r.incomplete, vec![plan.tx_id.clone()], "second pass still sees the tx");
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            assert_eq!(r.recovered[0].files_restored, vec![files[0].to_string(), files[1].to_string()]);
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            let rec = get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            assert_eq!((rec.state.as_str(), rec.recovered), ("recovered", true));
            assert_workspace_consistent(&info);

            let tree_once = walk_rel(Path::new(&info.root));
            for _ in 0..3 {
                let again = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
                assert!(again.incomplete.is_empty() && again.recovered.is_empty());
                assert_eq!(walk_rel(Path::new(&info.root)), tree_once, "repeated recover must not change files");
                assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
                assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
                assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "recovered");
            }
            assert_workspace_consistent(&info);
            let _ = ws;
        }

        // Stage 2: recovery interrupted after files + meta are restored but BEFORE the journal
        // says recovered. A repeat pass sees no-op restores and finalizes cleanly.
        {
            let env = TestEnv::new("recover-repeat-before-finalize");
            let info = env.create();
            let ws = ws_dir(&info);
            let board_before = fs::read(env.board(&info)).unwrap();
            let sch_before = fs::read(env.sch(&info)).unwrap();
            let plan = plan_tx(&env.workspaces, &info.workspace_id, r1_ops()).unwrap();
            let meta_before = read_meta(&ws).unwrap();
            commit_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap();
            force_state(&info, &plan.tx_id, "committing");
            fs::write(env.board(&info), &board_before).unwrap();
            fs::write(env.sch(&info), &sch_before).unwrap();
            save_meta(&ws, &meta_before).unwrap();
            // Journal still committing; snapshots still present (kill at recover.before_finalize).
            assert!(snap(&info, &plan.tx_id, "before", files[0]).exists());
            assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "committing");

            let _ = take_points();
            let r = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert_eq!(
                take_points(),
                strs(&[
                    "recover.start",
                    "recover.after_restore.0",
                    "recover.after_restore.1",
                    "recover.before_finalize",
                    "recover.after_finalize",
                ])
            );
            assert!(r.recovered[0].ok, "{}", r.recovered[0].note);
            assert_eq!(r.recovered[0].files_restored, vec![files[0].to_string(), files[1].to_string()]);
            assert_eq!(fs::read(env.board(&info)).unwrap(), board_before);
            assert_eq!(fs::read(env.sch(&info)).unwrap(), sch_before);
            assert_eq!(get_tx(&env.workspaces, &info.workspace_id, &plan.tx_id).unwrap().state, "recovered");
            assert!(!ws.join("snapshots").join(&plan.tx_id).exists());
            assert_workspace_consistent(&info);
            let again = recover_workspace(&env.workspaces, &info.workspace_id).unwrap();
            assert!(again.incomplete.is_empty() && again.recovered.is_empty());
            assert_workspace_consistent(&info);
        }
    }
}
