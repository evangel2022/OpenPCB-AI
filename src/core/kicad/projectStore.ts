// SPDX-License-Identifier: Apache-2.0
// Local KiCad project state (UI-005) — a tiny external store shared by the Pro View page,
// the project explorer, the topbar menu and the dashboard. Kept out of the generated demo
// store so opening a local project NEVER touches the demo workbench state.
import { useSyncExternalStore } from 'react';
import { useStore } from '../state/store';
import {
  clearRecentKicad,
  closeKicadProject,
  isDesktopImportAvailable,
  listRecentKicad,
  openKicadPath,
  pickKicadProject,
  readKicadText,
  removeRecentKicad,
} from './bridge';
import { buildKicadProject } from './manifest';
import type { KicadProject, KicadViewerMetrics, RecentEntry, ScanResult } from './types';

export type KicadNavView = 'pcb' | '3d' | 'schematic';

export interface KicadNavRequest {
  file: string;
  view: KicadNavView;
  nonce: number;
}

export interface KicadStoreState {
  project: KicadProject | null;
  phase: 'idle' | 'opening' | 'ready' | 'error';
  error: string | null;
  recent: RecentEntry[];
  nav: KicadNavRequest | null;
  metrics: KicadViewerMetrics;
  /** Wall-clock duration of the last import (scan + text analysis + manifest). */
  lastOpenMs: number | null;
  /** Whether the desktop (Tauri) import APIs are available in this runtime. */
  desktopAvailable: boolean;
}

export function emptyMetrics(): KicadViewerMetrics {
  return { lastLoadMs: null, lastView: null, lastViewSwitchMs: null, last3dModels: null, last3dStatsAt: null, readyWarnings: [], readyPath: null };
}

let state: KicadStoreState = {
  project: null,
  phase: 'idle',
  error: null,
  recent: [],
  nav: null,
  metrics: emptyMetrics(),
  lastOpenMs: null,
  desktopAvailable: isDesktopImportAvailable(),
};

const listeners = new Set<() => void>();
let navNonce = 0;
let inited = false;

function setState(patch: Partial<KicadStoreState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function subscribeKicad(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Test-only: reset the module state between test cases (not used by the app). */
export function __resetKicadStateForTests(): void {
  state = {
    project: null,
    phase: 'idle',
    error: null,
    recent: [],
    nav: null,
    metrics: emptyMetrics(),
    lastOpenMs: null,
    desktopAvailable: false,
  };
  inited = false;
  navNonce = 0;
  for (const l of listeners) l();
}
export function getKicadState(): KicadStoreState {
  return state;
}
export function useKicadState(): KicadStoreState {
  return useSyncExternalStore(subscribeKicad, getKicadState, getKicadState);
}

/** Load the recent-projects list once at app start and expose the automation hook. */
export async function initKicadState(): Promise<void> {
  if (inited) return;
  inited = true;
  try {
    const recent = await listRecentKicad();
    setState({ recent, desktopAvailable: isDesktopImportAvailable() });
  } catch {
    /* ignore — browser preview */
  }
  installAutomationHook();
}

function installAutomationHook(): void {
  if (typeof window === 'undefined') return;
  window.__openpcbKicad = {
    state: () => state,
    openPath: (p: string) => openFromPath(p),
    pick: (mode: 'project' | 'file') => openViaDialog(mode),
    close: () => closeProject(),
    reload: () => reloadProject(),
    go: (file: string, view: KicadNavView) => navigateTo(file, view),
    clearRecent: () => clearRecent(),
  };
}

/** Prefetch `.kicad_pro` / `.kicad_pcb` / `.kicad_sch` texts for the manifest adapter (bounded). */
async function prefetchTexts(scan: ScanResult): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = scan.files.filter((f) => f.kind === 'pro' || f.kind === 'pcb' || f.kind === 'sch');
  const order = { pro: 0, pcb: 1, sch: 2 } as Record<string, number>;
  wanted.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || a.path.localeCompare(b.path));
  const budget = 96 * 1024 * 1024;
  let used = 0;
  let count = 0;
  await Promise.all(
    wanted.map(async (f) => {
      if (count > 96) return;
      if (used + f.size > budget) return;
      used += f.size;
      count += 1;
      try {
        const text = await readKicadText(scan.project_id, f.path);
        out.set(f.path, text);
      } catch {
        /* adapter reports missing texts as warnings */
      }
    }),
  );
  return out;
}

function nextNav(file: string, view: KicadNavView): KicadNavRequest {
  navNonce += 1;
  return { file, view, nonce: navNonce };
}

async function completeImport(scan: ScanResult): Promise<boolean> {
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const prefetchStart = now();
  const texts = await prefetchTexts(scan);
  const { project } = buildKicadProject(scan, { readText: (rel) => texts.get(rel) ?? null });
  const prefetchAndManifest = now() - prefetchStart;
  // Measured import time = Rust directory scan + text prefetch + manifest/hierarchy/model analysis
  // (wall clock; excludes the time the user spends in the native dialog).
  project.timings.manifestMs = Number(prefetchAndManifest.toFixed(1));
  project.timings.totalMs = Number((scan.scan_ms + prefetchAndManifest).toFixed(1));
  const fatal = project.errors.some((e) => e.includes('未找到可渲染'));
  const recent = await listRecentKicad();
  setState({
    project,
    phase: fatal ? 'error' : 'ready',
    error: fatal ? project.errors.join('；') : null,
    recent,
    nav: project.entry ? nextNav(project.entry, project.initialView) : null,
    metrics: emptyMetrics(),
    lastOpenMs: project.timings.totalMs,
  });
  if (!fatal) {
    try {
      useStore.getState().openDocument('kicadview');
    } catch {
      /* ignore */
    }
  }
  return !fatal;
}

function failOpen(e: unknown, previous: KicadProject | null): void {
  const msg = e instanceof Error ? e.message : String(e);
  setState({
    phase: previous ? 'ready' : 'error',
    error: msg,
  });
}

/** Open the native dialog and import the selected project/file. */
export async function openViaDialog(mode: 'project' | 'file'): Promise<boolean> {
  const previous = state.project;
  setState({ phase: 'opening', error: null });
  try {
    const scan = await pickKicadProject(mode);
    if (!scan) {
      // cancelled
      setState({ phase: previous ? 'ready' : 'idle' });
      return false;
    }
    return await completeImport(scan);
  } catch (e) {
    failOpen(e, previous);
    return false;
  }
}

/** Re-open a project path (recent list / reload / E2E allowlist). */
export async function openFromPath(path: string): Promise<boolean> {
  const previous = state.project;
  setState({ phase: 'opening', error: null });
  try {
    const scan = await openKicadPath(path);
    return await completeImport(scan);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // A stale recent entry: keep the old project visible (if any) and explain how to re-locate.
    failOpen(new Error(`无法打开该工程（路径可能已移动、被删除或已失效）：${msg}`), previous);
    return false;
  }
}

/** Close the current local project; the viewer falls back to the bundled Demo. */
export async function closeProject(): Promise<void> {
  const p = state.project;
  if (p) await closeKicadProject(p.projectId);
  setState({ project: null, phase: 'idle', error: null, nav: null, metrics: emptyMetrics() });
}

/** Reload the current project from disk (new scan + fresh viewer load; the source is re-read only). */
export async function reloadProject(): Promise<boolean> {
  const p = state.project;
  if (!p) return false;
  return openFromPath(p.sourcePath);
}

/** Ask the viewer page to open a specific drawing (used by the project tree / links). */
export function navigateTo(file: string, view: KicadNavView): void {
  if (!state.project) return;
  setState({ nav: nextNav(file, view) });
  try {
    useStore.getState().openDocument('kicadview');
  } catch {
    /* ignore */
  }
}

export function updateMetrics(patch: Partial<KicadViewerMetrics>): void {
  setState({ metrics: { ...state.metrics, ...patch } });
}

export function dismissError(): void {
  if (state.error) setState({ error: null, phase: state.project ? 'ready' : 'idle' });
}

export function clearProjectError(): void {
  dismissError();
}

export async function clearRecent(): Promise<void> {
  await clearRecentKicad();
  setState({ recent: [] });
}

export async function removeRecent(path: string): Promise<void> {
  const recent = await removeRecentKicad(path);
  setState({ recent });
}

export async function refreshRecent(): Promise<void> {
  try {
    setState({ recent: await listRecentKicad() });
  } catch {
    /* ignore */
  }
}

declare global {
  interface Window {
    __openpcbKicad?: {
      state: () => KicadStoreState;
      openPath: (p: string) => Promise<boolean>;
      pick: (mode: 'project' | 'file') => Promise<boolean>;
      close: () => Promise<void>;
      reload: () => Promise<boolean>;
      go: (file: string, view: KicadNavView) => void;
      clearRecent: () => Promise<void>;
    };
  }
}
