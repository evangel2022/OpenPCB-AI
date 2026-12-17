// SPDX-License-Identifier: Apache-2.0
//! OpenPCB AI — Tauri shell + local Demo state persistence.
//!
//! This shell only provides desktop window hosting and local filesystem persistence for the
//! UI Demo state. It performs NO EDA computation: no DRC, no routing, no simulation and no
//! manufacturing output. The UI renders illustrative data only.
//!
//! Frontend <-> Rust boundary: three commands (`demo_ping`, `demo_load_state`,
//! `demo_save_state`, `demo_reset_state`). When the same UI runs in a plain browser (vite dev),
//! the frontend transparently falls back to `localStorage`. Future Rust EDA Core commands can
//! be added to this module without changing the page structure.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::Manager;

mod kicad;
mod p1_tx;
mod p1_export;

const STATE_FILE: &str = "demo-state.json";
const MAX_STATE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize)]
pub struct DemoEnvelope {
    #[serde(default)]
    pub schema_version: u32,
    #[serde(default)]
    pub saved_at: String,
    #[serde(default)]
    pub payload: serde_json::Value,
}

#[derive(Debug, Serialize)]
pub struct SaveResult {
    pub ok: bool,
    pub path: String,
    pub bytes: usize,
}

#[derive(Debug, Serialize)]
pub struct LoadResult {
    pub found: bool,
    pub path: String,
    pub state: Option<DemoEnvelope>,
}

/// Runtime self-check used by the UI status bar (not an EDA capability).
#[tauri::command]
fn demo_ping() -> serde_json::Value {
    serde_json::json!({
        "app": "openpcb-ai",
        "version": env!("CARGO_PKG_VERSION"),
        "mode": "ui-demo",
        "edaCompute": false,
    })
}

fn state_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("cannot resolve app data dir: {e}"))
}

fn state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(state_dir(app)?.join(STATE_FILE))
}

#[tauri::command]
fn demo_load_state(app: tauri::AppHandle) -> Result<LoadResult, String> {
    let path = state_path(&app)?;
    let path_str = path.to_string_lossy().to_string();
    if !path.exists() {
        return Ok(LoadResult {
            found: false,
            path: path_str,
            state: None,
        });
    }
    let raw = fs::read(&path).map_err(|e| format!("read state failed: {e}"))?;
    if raw.len() > MAX_STATE_BYTES {
        return Err(format!(
            "state file too large ({} bytes > {} limit)",
            raw.len(),
            MAX_STATE_BYTES
        ));
    }
    let state: DemoEnvelope =
        serde_json::from_slice(&raw).map_err(|e| format!("parse state failed: {e}"))?;
    Ok(LoadResult {
        found: true,
        path: path_str,
        state: Some(state),
    })
}

#[tauri::command]
fn demo_save_state(app: tauri::AppHandle, payload: serde_json::Value) -> Result<SaveResult, String> {
    let dir = state_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| format!("create state dir failed: {e}"))?;
    let path = dir.join(STATE_FILE);
    let envelope = DemoEnvelope {
        schema_version: 1,
        saved_at: now_iso(),
        payload,
    };
    let mut json = serde_json::to_vec_pretty(&envelope).map_err(|e| format!("serialize failed: {e}"))?;
    if json.len() > MAX_STATE_BYTES {
        return Err(format!(
            "state too large to save ({} bytes > {} limit)",
            json.len(),
            MAX_STATE_BYTES
        ));
    }
    // Atomic-ish write: write temp then rename so a crash never leaves a truncated state.
    let tmp = dir.join(format!("{STATE_FILE}.tmp"));
    json.push(b'\n');
    fs::write(&tmp, &json).map_err(|e| format!("write temp failed: {e}"))?;
    fs::rename(&tmp, &path).map_err(|e| format!("rename state failed: {e}"))?;
    Ok(SaveResult {
        ok: true,
        path: path.to_string_lossy().to_string(),
        bytes: json.len(),
    })
}

#[tauri::command]
fn demo_reset_state(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let path = state_path(&app)?;
    let removed = path.exists();
    if removed {
        fs::remove_file(&path).map_err(|e| format!("remove state failed: {e}"))?;
    }
    Ok(serde_json::json!({ "removed": removed }))
}

pub(crate) fn now_iso() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    // Minimal UTC formatter (days since epoch -> Y-M-D), avoids extra dependencies.
    let days = (secs / 86_400) as i64;
    let secs_of_day = secs % 86_400;
    let (y, m, d) = civil_from_days(days);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        y,
        m,
        d,
        secs_of_day / 3600,
        (secs_of_day % 3600) / 60,
        secs_of_day % 60
    )
}

/// Howard Hinnant's civil_from_days algorithm.
fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Local KiCad project import (read-only): token-scoped localhost file server + recent list.
            let state = kicad::KicadState::new(&app.handle())
                .map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(state);
            // P1 safe project transactions: workspace copies + snapshots + journals.
            let p1 = p1_tx::P1TxState::new(&app.handle())
                .map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(p1);
            // P1 export destination policy + environment capability probe.
            app.manage(p1_export::P1ExportState::new());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            demo_ping,
            demo_load_state,
            demo_save_state,
            demo_reset_state,
            kicad::kicad_pick_project,
            kicad::kicad_open_path,
            kicad::kicad_read_text,
            kicad::kicad_close_project,
            kicad::kicad_recent_list,
            kicad::kicad_clear_recent,
            kicad::kicad_remove_recent,
            p1_tx::p1_workspace_create,
            p1_tx::p1_workspace_list,
            p1_tx::p1_tx_plan,
            p1_tx::p1_tx_commit,
            p1_tx::p1_tx_undo,
            p1_tx::p1_tx_redo,
            p1_tx::p1_tx_cancel,
            p1_tx::p1_tx_recover,
            p1_tx::p1_tx_list,
            p1_tx::p1_tx_get,
            p1_export::p1_capabilities,
            p1_export::p1_pick_export_dir,
            p1_export::p1_export_files,
            p1_export::p1_pick_save_file,
            p1_export::p1_write_export_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenPCB AI");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn civil_date_conversion() {
        // 2027-01-01 is day 20819 since 1970-01-01; 2027-01-19 is day 20837.
        assert_eq!(civil_from_days(20_819), (2027, 1, 1));
        assert_eq!(civil_from_days(20_837), (2027, 1, 19));
        assert_eq!(civil_from_days(0), (1970, 1, 1));
    }

    #[test]
    fn now_iso_is_iso8601_like() {
        let s = now_iso();
        assert_eq!(s.len(), 20, "unexpected timestamp: {s}");
        assert!(s.ends_with('Z'));
    }
}
