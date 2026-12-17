// SPDX-License-Identifier: Apache-2.0
// Tauri bridge for P1-001 (capabilities probe, exports, transactions).
// All filesystem work happens in Rust; this module only invokes commands and normalises errors.
import { isTauriRuntime } from '../services/storageBridge';
import type { P1Capabilities } from './analysis';

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const mod = await import('@tauri-apps/api/core');
  return (mod.invoke as unknown as InvokeFn)<T>(cmd, args);
}

export function p1DesktopAvailable(): boolean {
  return isTauriRuntime();
}

/* ------------------------------ capabilities ------------------------------ */

export async function p1Capabilities(): Promise<P1Capabilities | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<P1Capabilities>('p1_capabilities');
  } catch {
    return null;
  }
}

/* --------------------------------- exports -------------------------------- */

export interface ExportFileInput {
  name: string;
  content: string;
}

export interface ExportWriteResult {
  dir: string;
  files: Array<{ name: string; path: string; bytes: number; sha256: string }>;
  overwrite?: boolean;
  manifest?: string;
}

export async function p1PickExportDir(): Promise<string | null> {
  if (!isTauriRuntime()) throw new Error('导出仅在桌面版可用（浏览器预览无法写本地文件）');
  return invoke<string | null>('p1_pick_export_dir');
}

export async function p1ExportFiles(dir: string, files: ExportFileInput[], subdir?: string, overwrite = false): Promise<ExportWriteResult> {
  return invoke<ExportWriteResult>('p1_export_files', { dir, files, subdir: subdir ?? null, overwrite });
}

export async function p1PickSaveFile(defaultName: string): Promise<string | null> {
  if (!isTauriRuntime()) throw new Error('导出仅在桌面版可用（浏览器预览无法写本地文件）');
  return invoke<string | null>('p1_pick_save_file', { defaultName });
}

export async function p1WriteExportFile(path: string, content: string, overwrite = false): Promise<{ path: string; bytes: number; sha256: string }> {
  return invoke<{ path: string; bytes: number; sha256: string }>('p1_write_export_file', { path, content, overwrite });
}

/* ------------------------------ transactions ------------------------------ */

export type TxOpKind = 'pcb_set_property' | 'sch_set_property' | 'sch_set_dnp' | 'sch_set_in_bom';

export interface TxOperation {
  kind: TxOpKind;
  file: string;
  reference: string;
  property?: string | null;
  value: string;
}

export interface TxFileChange {
  file: string;
  sha256_before: string;
  sha256_after: string;
  bytes_before: number;
  bytes_after: number;
  diff: string;
  edits?: number;
}

export interface TxPlan {
  tx_id: string;
  workspace_id: string;
  created_at: string;
  base: Record<string, string>;
  files: TxFileChange[];
  summary: string;
}

export type TxState = 'planned' | 'committing' | 'committed' | 'undoing' | 'undone' | 'cancelled' | 'recovered' | 'failed';

export interface TxRecord {
  tx_id: string;
  workspace_id: string;
  created_at: string;
  updated_at: string;
  state: TxState;
  operations: TxOperation[];
  files: TxFileChange[];
  undo_count: number;
  redo_count: number;
  recovered: boolean;
  error?: string | null;
}

export interface WaitResult {
  tx_id: string;
  files: string[];
}

export interface WorkspaceFileInfo {
  path: string;
  size: number;
  sha256: string;
}

export interface WorkspaceInfo {
  workspace_id: string;
  root: string;
  source_root: string;
  created_at: string;
  file_count: number;
  total_bytes: number;
  files: WorkspaceFileInfo[];
}

export interface TxRecovery {
  tx_id: string;
  files_restored: string[];
  ok: boolean;
  note: string;
}

export interface RecoveryResult {
  checked: number;
  incomplete: string[];
  recovered: TxRecovery[];
  /** P1-002: corrupt / mismatched journals encountered during recovery (additive, optional) */
  warnings?: string[];
}

export async function p1WorkspaceCreate(sourceRoot: string): Promise<WorkspaceInfo> {
  return invoke<WorkspaceInfo>('p1_workspace_create', { source_root: sourceRoot });
}

export async function p1WorkspaceList(): Promise<WorkspaceInfo[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<WorkspaceInfo[]>('p1_workspace_list');
  } catch {
    return [];
  }
}

export async function p1TxPlan(workspaceId: string, operations: TxOperation[]): Promise<TxPlan> {
  return invoke<TxPlan>('p1_tx_plan', { workspace_id: workspaceId, operations });
}

export async function p1TxCommit(workspaceId: string, txId: string): Promise<TxRecord> {
  return invoke<TxRecord>('p1_tx_commit', { workspace_id: workspaceId, tx_id: txId });
}

export async function p1TxUndo(workspaceId: string, txId: string): Promise<TxRecord> {
  return invoke<TxRecord>('p1_tx_undo', { workspace_id: workspaceId, tx_id: txId });
}

export async function p1TxRedo(workspaceId: string, txId: string): Promise<TxRecord> {
  return invoke<TxRecord>('p1_tx_redo', { workspace_id: workspaceId, tx_id: txId });
}

export async function p1TxCancel(workspaceId: string, txId: string): Promise<TxRecord> {
  return invoke<TxRecord>('p1_tx_cancel', { workspace_id: workspaceId, tx_id: txId });
}

export async function p1TxRecover(workspaceId: string): Promise<RecoveryResult> {
  return invoke<RecoveryResult>('p1_tx_recover', { workspace_id: workspaceId });
}

export async function p1TxList(workspaceId: string): Promise<TxRecord[]> {
  return invoke<TxRecord[]>('p1_tx_list', { workspace_id: workspaceId });
}

export async function p1TxGet(workspaceId: string, txId: string): Promise<TxRecord> {
  return invoke<TxRecord>('p1_tx_get', { workspace_id: workspaceId, tx_id: txId });
}
