// SPDX-License-Identifier: Apache-2.0
// Types shared by the local KiCad project import layer (UI-005).
// This module is framework-free: the Rust scan shape, the manifest adapter output and the
// project state are plain data so they can be unit-tested without React.

/** Scan result returned by the Rust `kicad_pick_project` / `kicad_open_path` commands. */
export interface ScanResult {
  project_id: string;
  /** Canonical project root directory (absolute). */
  root: string;
  suggested_name: string;
  mode: 'project' | 'pro' | 'file';
  /** Path the user opened (folder or selected file) — used for reload / recent reopen. */
  source_path: string;
  selected_file: string | null;
  /** Token-scoped localhost base URL, e.g. `http://127.0.0.1:53123/p/<token>/`. */
  server_base: string;
  files: ScannedFile[];
  total_bytes: number;
  truncated: boolean;
  warnings: string[];
  errors: string[];
  scan_ms: number;
}

export interface ScannedFile {
  /** Project-relative POSIX path. */
  path: string;
  size: number;
  kind: 'pro' | 'pcb' | 'sch' | 'sym' | 'wks' | 'wrl' | 'glb' | 'step' | string;
}

export interface RecentEntry {
  path: string;
  name: string;
  mode: string;
  last_opened: string;
}

/** A manifest accepted by KiCad WebView 2.0.5 (`viewer.load(manifest)`). */
export interface KicadManifest {
  entry: string;
  files: Array<{ path: string; url: string }>;
}

/** A node in the saved schematic hierarchy (root page → repeated child sheets). */
export interface KicadSheetNode {
  /** Stable id (unique even for repeated instances of the same sheet file). */
  id: string;
  /** Project-relative `.kicad_sch` path. */
  file: string;
  /** Display title (saved Sheetname, or file stem). */
  title: string;
  /** Number of saved instances of this sheet block. */
  instances: number;
  missing: boolean;
  children: KicadSheetNode[];
}

export type KicadModelStatus = 'present' | 'missing' | 'unsupported-step' | 'unsupported';

export interface KicadModelInfo {
  /** Footprint reference designator (e.g. `R1`), if it could be read. */
  reference: string;
  /** Model path exactly as saved in the `.kicad_pcb`. */
  rawPath: string;
  /** Manifest-relative path when the model file is present. */
  resolvedPath: string | null;
  format: 'wrl' | 'glb' | 'step' | 'other';
  status: KicadModelStatus;
  /** Why the model is missing / unsupported (human-readable, English + zh kept simple). */
  reason?: string;
}

export interface KicadModelSummary {
  total: number;
  present: number;
  missing: number;
  step: number;
  unsupported: number;
}

export interface KicadBoardStats {
  /** Copper layers found in the PCB's `(layers ...)` block. */
  copperLayers: number;
  /** Raw `(version ...)` format date of the PCB file. */
  pcbVersion: string | null;
  /** Raw `(version ...)` format date of the root schematic. */
  schVersion: string | null;
  /** `.kicad_pro` `meta.version`, when present. */
  proVersion: string | null;
  /** Footprint count estimated from the PCB text (fallback; the viewer reports authoritative counts). */
  footprintsEstimate: number | null;
}

export interface KicadSheetRef {
  name: string;
  file: string;
}

export interface KicadProject {
  projectId: string;
  /** Absolute project root directory (display). */
  root: string;
  /** Original opened path (folder or file) — for reload. */
  sourcePath: string;
  name: string;
  mode: 'project' | 'pro' | 'file';
  /** The drawing the project opens with (PCB, or the schematic when a `.kicad_sch` was picked). */
  entry: string;
  initialView: 'pcb' | 'schematic';
  pcb: string | null;
  schematicRoot: string | null;
  /** Root schematic node (null when the project has no `.kicad_sch`). */
  sheetTree: KicadSheetNode | null;
  sheetFiles: string[];
  sheetInstanceCount: number;
  /** All supported files discovered by the scan. */
  files: ScannedFile[];
  manifest: KicadManifest;
  models: KicadModelInfo[];
  modelSummary: KicadModelSummary;
  boardStats: KicadBoardStats;
  warnings: string[];
  errors: string[];
  /** Timings measured during import (milliseconds, wall clock). */
  timings: {
    scanMs: number;
    manifestMs: number;
    totalMs: number;
  };
  openedAt: string;
}

/** Runtime metrics collected by the viewer page (not part of the pure import result). */
export interface KicadViewerMetrics {
  /** Time from `viewer.load()` start to the first `ready` event, per drawing/view. */
  lastLoadMs: number | null;
  lastView: 'pcb' | '3d' | 'schematic' | null;
  lastViewSwitchMs: number | null;
  last3dModels: { loaded: number | null; components: number | null } | null;
  last3dStatsAt: string | null;
  /** Viewer-reported warnings for the most recent `ready` event. */
  readyWarnings: string[];
  readyPath: string | null;
}
