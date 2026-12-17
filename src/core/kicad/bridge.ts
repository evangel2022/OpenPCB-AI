// SPDX-License-Identifier: Apache-2.0
// Thin Tauri bridge for local KiCad project import (UI-005).
//
// All filesystem access happens in the Rust commands (`kicad_pick_project`, `kicad_open_path`,
// `kicad_read_text`, `kicad_close_project`, `kicad_recent_list`, …). In a plain browser the
// import entry points report a clear "desktop only" error and the bundled Demo project keeps
// working unchanged.
import { isTauriRuntime } from '../services/storageBridge';
import type { RecentEntry, ScanResult } from './types';

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const mod = await import('@tauri-apps/api/core');
  return (mod.invoke as unknown as InvokeFn)<T>(cmd, args);
}

export function isDesktopImportAvailable(): boolean {
  return isTauriRuntime();
}

/** Open the native Tauri folder/file dialog (`mode = 'project' | 'file'`). Resolves `null` on cancel. */
export async function pickKicadProject(mode: 'project' | 'file'): Promise<ScanResult | null> {
  if (!isTauriRuntime()) {
    throw new Error('本地 KiCad 工程导入仅在桌面版可用（当前为浏览器预览）');
  }
  return invoke<ScanResult | null>('kicad_pick_project', { mode });
}

/** Re-open a path that is in the backend recent list or under the E2E test allowlist. */
export async function openKicadPath(path: string): Promise<ScanResult> {
  if (!isTauriRuntime()) {
    throw new Error('本地 KiCad 工程导入仅在桌面版可用（当前为浏览器预览）');
  }
  return invoke<ScanResult>('kicad_open_path', { path });
}

/** Read a project text file (`.kicad_pro` / `.kicad_sch` / `.kicad_pcb` / `.kicad_sym` / `.kicad_wks`). */
export async function readKicadText(projectId: string, path: string, maxBytes?: number): Promise<string> {
  return invoke<string>('kicad_read_text', { projectId, path, maxBytes });
}

/** Forget a project's file-server token (no project file is touched). */
export async function closeKicadProject(projectId: string): Promise<boolean> {
  try {
    return await invoke<boolean>('kicad_close_project', { projectId });
  } catch {
    return false;
  }
}

export async function listRecentKicad(): Promise<RecentEntry[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<RecentEntry[]>('kicad_recent_list');
  } catch {
    return [];
  }
}

export async function clearRecentKicad(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await invoke<boolean>('kicad_clear_recent');
  } catch {
    return false;
  }
}

export async function removeRecentKicad(path: string): Promise<RecentEntry[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<RecentEntry[]>('kicad_remove_recent', { path });
  } catch {
    return [];
  }
}
