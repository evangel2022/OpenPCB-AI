// SPDX-License-Identifier: Apache-2.0
// P1-001 workflow state: analysis cache, BOM filters/columns, Gerber export, transaction workspace.
// External store (useSyncExternalStore) — separate from the demo store and the UI-005 project store.
import { useSyncExternalStore } from 'react';
import { useStore } from '../state/store';
import { readKicadText } from '../kicad/bridge';
import { getKicadState, openFromPath as kicadOpenFromPath, reloadProject as kicadReload, subscribeKicad } from '../kicad/projectStore';
import { analyzeP1Project, defaultCapabilities, type P1Analysis, type P1Capabilities } from './analysis';
import { buildBom, bomToCsv, type BomBuild, type BomColumnKey } from './bom';
import * as bridge from './bridge';
import type { GerberExportResult } from './gerber';

export type WorkflowTab = 'data' | 'bom' | 'checks' | 'export' | 'tx';

export interface P1StoreState {
  capabilities: P1Capabilities | null;
  analysis: P1Analysis | null;
  analysisFor: string | null;
  phase: 'idle' | 'analyzing' | 'ready' | 'error';
  error: string | null;
  tab: WorkflowTab;
  bomOptions: { includeDnp: boolean; includeExcluded: boolean };
  bomColumns: BomColumnKey[];
  bom: BomBuild | null;
  bomSearch: string;
  bomCategory: string;
  exportLayers: string[] | null;
  gerber: GerberExportResult | null;
  exportGeneratedAt: string | null;
  exportBusy: boolean;
  exportError: string | null;
  lastExport: bridge.ExportWriteResult | null;
  lastBomExport: { path: string; bytes: number; rows: number; sha256: string } | null;
  workspaces: bridge.WorkspaceInfo[];
  workspace: bridge.WorkspaceInfo | null;
  txPlan: bridge.TxPlan | null;
  txRecords: bridge.TxRecord[];
  txRecovery: bridge.RecoveryResult | null;
  txBusy: boolean;
  txError: string | null;
  txNotice: string | null;
}

const initial: P1StoreState = {
  capabilities: null,
  analysis: null,
  analysisFor: null,
  phase: 'idle',
  error: null,
  tab: 'data',
  bomOptions: { includeDnp: true, includeExcluded: false },
  bomColumns: ['value', 'footprint', 'quantity', 'dnp', 'excluded', 'description', 'datasheet', 'category', 'source'],
  bom: null,
  bomSearch: '',
  bomCategory: '',
  exportLayers: null,
  gerber: null,
  exportGeneratedAt: null,
  exportBusy: false,
  exportError: null,
  lastExport: null,
  lastBomExport: null,
  workspaces: [],
  workspace: null,
  txPlan: null,
  txRecords: [],
  txRecovery: null,
  txBusy: false,
  txError: null,
  txNotice: null,
};

let state: P1StoreState = { ...initial };
const listeners = new Set<() => void>();
let hookInstalled = false;
let capsPromise: Promise<P1Capabilities | null> | null = null;
let kicadWatchAttached = false;
let lastKicadProjectId: string | null = null;

function setState(patch: Partial<P1StoreState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function subscribeP1(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export function getP1State(): P1StoreState {
  return state;
}
export function useP1State(): P1StoreState {
  return useSyncExternalStore(subscribeP1, getP1State, getP1State);
}

/** Test-only reset. */
export function __resetP1StateForTests(): void {
  state = { ...initial };
  hookInstalled = false;
  capsPromise = null;
  for (const l of listeners) l();
}

export function safeJobName(name: string): string {
  const s = name.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return s || 'project';
}

/**
 * P1-003 WP1 memory hygiene: drop the current project's derived analysis / BOM / Gerber previews
 * as soon as the local project is closed, so the workflow store does not keep the last project's
 * parsed model and multi-MB Gerber file strings alive while no project is open. The transaction
 * workspace selection/records are independent of the open project and are kept.
 */
export function clearP1ProjectData(): void {
  setState({
    analysis: null,
    analysisFor: null,
    phase: 'idle',
    error: null,
    bom: null,
    gerber: null,
    exportLayers: null,
    exportGeneratedAt: null,
    exportError: null,
    lastExport: null,
    lastBomExport: null,
  });
}

/** Subscribe once to local-project lifecycle: closing the project clears derived P1 data. */
function watchKicadProjectLifecycle(): void {
  if (kicadWatchAttached) return;
  kicadWatchAttached = true;
  lastKicadProjectId = getKicadState().project?.projectId ?? null;
  subscribeKicad(() => {
    const pid = getKicadState().project?.projectId ?? null;
    if (pid === lastKicadProjectId) return;
    lastKicadProjectId = pid;
    if (!pid) clearP1ProjectData();
  });
}

/** Load capabilities, existing workspaces and expose the automation hook (idempotent). */
export async function initP1(): Promise<void> {
  watchKicadProjectLifecycle();
  if (capsPromise) {
    await capsPromise;
  } else {
    capsPromise = bridge.p1Capabilities().then((c) => {
      setState({ capabilities: c ?? defaultCapabilities() });
      return c;
    });
    await capsPromise;
  }
  try {
    const workspaces = await bridge.p1WorkspaceList();
    if (workspaces.length && !state.workspace) {
      const ws = workspaces[0];
      setState({ workspaces, workspace: ws });
      await refreshTx();
    } else if (workspaces.length) {
      setState({ workspaces });
    }
  } catch {
    /* ignore */
  }
  installHook();
}

function installHook(): void {
  if (hookInstalled || typeof window === 'undefined') return;
  hookInstalled = true;
  window.__openpcbP1 = {
    state: () => state,
    openWorkflow: (tab?: WorkflowTab) => openWorkflow(tab),
    analyze: () => ensureAnalysis(true),
    runExport: (layers?: string[]) => runExport(layers),
    exportTo: (dir: string, subdir?: string, overwrite?: boolean) => exportGerberTo(dir, subdir, overwrite ?? false),
    exportBomTo: (path: string, overwrite?: boolean) => exportBomCsvTo(path, overwrite ?? false),
    exportBomDialog: () => exportBomViaDialog(),
    createWorkspace: () => createWorkspace(),
    openWorkspaceCopy: () => openWorkspaceCopy(),
    selectWorkspace: (id: string) => selectWorkspace(id),
    listWorkspaces: () => listWorkspaces(),
    plan: (op: bridge.TxOperation | bridge.TxOperation[]) => planOperation(op),
    commit: () => commitPlan(),
    cancel: () => cancelPlan(),
    cancelTx: (id: string) => cancelTxRecord(id),
    undo: (id: string) => undoTx(id),
    redo: (id: string) => redoTx(id),
    recover: () => recoverWorkspace(),
    refreshTx: () => refreshTx(),
    setBomOptions: (patch: Partial<P1StoreState['bomOptions']>) => setBomOptions(patch),
    setBomColumns: (cols: BomColumnKey[]) => setBomColumns(cols),
    setBomSearch: (q: string) => setBomSearch(q),
    setBomCategory: (c: string) => setBomCategory(c),
    setExportLayers: (layers: string[] | null) => setState({ exportLayers: layers, gerber: null }),
  };
}

export function setTab(tab: WorkflowTab): void {
  setState({ tab });
}

export function openWorkflow(tab?: WorkflowTab): void {
  if (tab) setState({ tab });
  try {
    useStore.getState().openDocument('workflow');
  } catch {
    /* ignore */
  }
}

/* --------------------------------- analysis -------------------------------- */

export async function ensureAnalysis(force = false): Promise<P1Analysis | null> {
  const k = getKicadState();
  const project = k.project;
  if (!project) {
    setState({ analysis: null, analysisFor: null, phase: 'idle', error: null, bom: null, gerber: null });
    return null;
  }
  if (!force && state.analysisFor === project.projectId && state.analysis) return state.analysis;
  setState({ phase: 'analyzing', error: null });
  try {
    if (!state.capabilities) {
      const c = await bridge.p1Capabilities();
      setState({ capabilities: c ?? defaultCapabilities() });
    }
    const analysis = await analyzeP1Project({
      project,
      readText: async (rel) => {
        try {
          return await readKicadText(project.projectId, rel);
        } catch {
          return null;
        }
      },
      capabilities: state.capabilities,
    });
    const bom = buildBom(analysis.mapping, state.bomOptions);
    setState({
      analysis,
      analysisFor: project.projectId,
      phase: 'ready',
      bom,
      bomSearch: '',
      bomCategory: '',
      gerber: null,
      exportGeneratedAt: null,
      exportError: null,
      lastExport: null,
      lastBomExport: null,
      txPlan: null,
      txError: null,
    });
    return analysis;
  } catch (e) {
    setState({ phase: 'error', error: e instanceof Error ? e.message : String(e), analysis: null, analysisFor: project.projectId, bom: null });
    return null;
  }
}

/* ----------------------------------- BOM ----------------------------------- */

export function setBomOptions(patch: Partial<P1StoreState['bomOptions']>): void {
  const bomOptions = { ...state.bomOptions, ...patch };
  const bom = state.analysis ? buildBom(state.analysis.mapping, bomOptions) : null;
  setState({ bomOptions, bom });
}

export function setBomColumns(cols: BomColumnKey[]): void {
  setState({ bomColumns: cols });
}

export function setBomSearch(q: string): void {
  setState({ bomSearch: q });
}

export function setBomCategory(c: string): void {
  setState({ bomCategory: c });
}

/** BOM groups after include/exclude options + UI search/category filters (used by preview & export). */
export function getVisibleBomRows(s: P1StoreState = state) {
  if (!s.bom) return [];
  const q = s.bomSearch.trim().toLowerCase();
  return s.bom.rows.filter((r) => {
    if (s.bomCategory && r.category !== s.bomCategory) return false;
    if (!q) return true;
    const hay = [r.refsLabel, r.value, r.footprint, r.description, r.datasheet, r.category].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

export function bomCsvNow(): string {
  if (!state.bom) return '';
  return bomToCsv(getVisibleBomRows(), state.bomColumns);
}

export async function exportBomCsvTo(path: string, overwrite = false): Promise<{ path: string; bytes: number; rows: number; sha256: string }> {
  if (!state.bom) throw new Error('尚无 BOM 数据，请先分析工程');
  const csv = bomCsvNow();
  const rows = getVisibleBomRows().length;
  try {
    const res = await bridge.p1WriteExportFile(path, csv, overwrite);
    const out = { path: res.path, bytes: res.bytes, rows, sha256: res.sha256 };
    setState({ lastBomExport: out, exportError: null });
    return out;
  } catch (e) {
    setState({ exportError: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

export async function exportBomViaDialog(): Promise<{ path: string; bytes: number; rows: number; sha256: string } | null> {
  if (!state.analysis || !state.bom) throw new Error('尚无 BOM 数据，请先分析工程');
  const name = `BOM-${safeJobName(state.analysis.projectName)}.csv`;
  const picked = await bridge.p1PickSaveFile(name);
  if (!picked) return null;
  // The native save dialog already confirms overwriting an existing file.
  return exportBomCsvTo(picked, true);
}

/* ---------------------------------- Gerber --------------------------------- */

export async function runExport(layers?: string[] | null): Promise<GerberExportResult | null> {
  const a = state.analysis;
  if (!a || !a.pcb) {
    setState({ exportError: '没有可用的 PCB 数据（需先打开含 .kicad_pcb 的真实工程）' });
    return null;
  }
  setState({ exportBusy: true, exportError: null });
  try {
    const mod = await import('./gerber');
    const generatedAt = new Date().toISOString();
    const opts: Record<string, unknown> = { jobName: safeJobName(a.projectName), generatedAt };
    if (layers && layers.length) opts.layers = layers;
    const result = mod.exportGerberSet(a.pcb, opts);
    setState({
      gerber: result,
      exportLayers: layers && layers.length ? layers : null,
      exportGeneratedAt: generatedAt,
      exportBusy: false,
      exportError: null,
    });
    return result;
  } catch (e) {
    setState({ exportBusy: false, exportError: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

export async function exportGerberTo(dir: string, subdir?: string, overwrite = false): Promise<bridge.ExportWriteResult> {
  let g = state.gerber;
  if (!g) {
    g = await runExport(state.exportLayers);
    if (!g) throw new Error(state.exportError ?? 'Gerber 导出失败');
  }
  const files = g.files.map((f) => ({ name: f.name, content: f.content }));
  const jobDir = subdir ?? `openpcb-preview-${safeJobName(state.analysis?.projectName ?? 'project')}`;
  try {
    const res = await bridge.p1ExportFiles(dir, files, jobDir, overwrite);
    setState({ lastExport: res, exportError: null });
    return res;
  } catch (e) {
    setState({ exportError: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

/* -------------------------------- Transactions ------------------------------ */

export async function listWorkspaces(): Promise<bridge.WorkspaceInfo[]> {
  try {
    const list = await bridge.p1WorkspaceList();
    setState({ workspaces: list });
    return list;
  } catch {
    return [];
  }
}

export async function refreshTx(): Promise<void> {
  const ws = state.workspace;
  if (!ws) {
    setState({ txRecords: [], txRecovery: null });
    return;
  }
  try {
    const records = await bridge.p1TxList(ws.workspace_id);
    // A `planned` transaction is an intentional uncommitted diff preview (no file writes): it is
    // NOT an interruption. Only committing/undoing/failed journals indicate a possible partial write.
    const incomplete = records.filter((r) => ['committing', 'undoing', 'failed'].includes(r.state)).map((r) => r.tx_id);
    setState({
      txRecords: records,
      txRecovery: incomplete.length
        ? state.txRecovery && state.txRecovery.incomplete.join(',') === incomplete.join(',')
          ? state.txRecovery
          : { checked: records.length, incomplete, recovered: [] }
        : state.txRecovery,
    });
  } catch (e) {
    setState({ txError: e instanceof Error ? e.message : String(e) });
  }
}

export async function selectWorkspace(id: string): Promise<void> {
  const ws = state.workspaces.find((w) => w.workspace_id === id) ?? (await bridge.p1WorkspaceList()).find((w) => w.workspace_id === id) ?? null;
  if (!ws) return;
  setState({ workspace: ws, txPlan: null, txError: null, txNotice: null, txRecovery: null });
  await refreshTx();
}

export async function createWorkspace(): Promise<bridge.WorkspaceInfo | null> {
  const a = state.analysis;
  if (!a) {
    setState({ txError: '请先打开并分析一个真实工程' });
    return null;
  }
  setState({ txBusy: true, txError: null, txNotice: null });
  try {
    const ws = await bridge.p1WorkspaceCreate(a.root);
    const list = await bridge.p1WorkspaceList();
    setState({ workspace: ws, workspaces: list, txRecords: [], txPlan: null, txRecovery: null, txBusy: false });
    await refreshTx();
    return ws;
  } catch (e) {
    setState({ txBusy: false, txError: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/** Open the workspace copy as the current project (the original project stays untouched). */
export async function openWorkspaceCopy(): Promise<boolean> {
  const ws = state.workspace;
  if (!ws) return false;
  try {
    const ok = await kicadOpenFromPath(ws.root);
    if (ok) {
      // Opening a project switches to Pro View; bring the workflow back so the user stays in context.
      try {
        useStore.getState().openDocument('workflow');
      } catch {
        /* ignore */
      }
    }
    return ok;
  } catch (e) {
    setState({ txError: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

async function reloadIfOnWorkspace(): Promise<void> {
  const ws = state.workspace;
  const k = getKicadState();
  if (!ws || !k.project) return;
  const same = k.project.root.replace(/\\/g, '/').toLowerCase() === ws.root.replace(/\\/g, '/').toLowerCase();
  if (!same) return;
  try {
    await kicadReload();
    // Reload re-opens the project (Pro View); stay on the workflow page after commit/undo/redo/recover.
    try {
      useStore.getState().openDocument('workflow');
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

export async function planOperation(opOrOps: bridge.TxOperation | bridge.TxOperation[]): Promise<bridge.TxPlan | null> {
  const ws = state.workspace;
  if (!ws) {
    setState({ txError: '请先创建或选择测试副本（工作副本）' });
    return null;
  }
  const operations = Array.isArray(opOrOps) ? opOrOps : [opOrOps];
  if (!operations.length) {
    setState({ txError: '没有修改操作' });
    return null;
  }
  setState({ txBusy: true, txError: null, txNotice: null });
  try {
    const plan = await bridge.p1TxPlan(ws.workspace_id, operations);
    setState({ txPlan: plan, txBusy: false });
    await refreshTx();
    return plan;
  } catch (e) {
    setState({ txBusy: false, txError: e instanceof Error ? e.message : String(e), txPlan: null });
    await refreshTx();
    return null;
  }
}

export async function commitPlan(): Promise<bridge.TxRecord | null> {
  const ws = state.workspace;
  const plan = state.txPlan;
  if (!ws || !plan) {
    setState({ txError: '没有待提交的事务计划' });
    return null;
  }
  setState({ txBusy: true, txError: null, txNotice: null });
  try {
    const rec = await bridge.p1TxCommit(ws.workspace_id, plan.tx_id);
    setState({ txBusy: false, txPlan: null, txNotice: `事务 ${rec.tx_id} 已提交（${rec.files.map((f) => f.file).join(', ')}）` });
    await refreshTx();
    await reloadIfOnWorkspace();
    return rec;
  } catch (e) {
    setState({
      txBusy: false,
      txError: e instanceof Error ? e.message : String(e),
      txNotice: '提交未完成：文件可能处于部分写入状态；请使用“恢复检测”回滚，不要当作成功。',
    });
    await refreshTx();
    return null;
  }
}

export async function cancelPlan(): Promise<void> {
  const ws = state.workspace;
  const plan = state.txPlan;
  if (!ws || !plan) {
    setState({ txPlan: null });
    return;
  }
  setState({ txBusy: true, txError: null });
  try {
    await bridge.p1TxCancel(ws.workspace_id, plan.tx_id);
    setState({ txBusy: false, txPlan: null, txNotice: `已取消计划事务 ${plan.tx_id}（未修改工程文件）` });
    await refreshTx();
    await reloadIfOnWorkspace();
  } catch (e) {
    setState({ txBusy: false, txError: e instanceof Error ? e.message : String(e) });
    await refreshTx();
  }
}

/** Cancel a planned (or interrupted) transaction record, e.g. a stale plan left from a previous session. */
export async function cancelTxRecord(txId: string): Promise<bridge.TxRecord | null> {
  const ws = state.workspace;
  if (!ws) return null;
  setState({ txBusy: true, txError: null, txNotice: null });
  try {
    const rec = await bridge.p1TxCancel(ws.workspace_id, txId);
    setState({
      txBusy: false,
      txPlan: state.txPlan && state.txPlan.tx_id === txId ? null : state.txPlan,
      txNotice: `已取消事务 ${txId}`,
    });
    await refreshTx();
    await reloadIfOnWorkspace();
    return rec;
  } catch (e) {
    setState({ txBusy: false, txError: e instanceof Error ? e.message : String(e) });
    await refreshTx();
    return null;
  }
}

export async function undoTx(txId: string): Promise<bridge.TxRecord | null> {
  const ws = state.workspace;
  if (!ws) return null;
  setState({ txBusy: true, txError: null, txNotice: null });
  try {
    const rec = await bridge.p1TxUndo(ws.workspace_id, txId);
    setState({ txBusy: false, txNotice: `事务 ${txId} 已撤销，文件已恢复为修改前内容` });
    await refreshTx();
    await reloadIfOnWorkspace();
    return rec;
  } catch (e) {
    setState({ txBusy: false, txError: e instanceof Error ? e.message : String(e) });
    await refreshTx();
    return null;
  }
}

export async function redoTx(txId: string): Promise<bridge.TxRecord | null> {
  const ws = state.workspace;
  if (!ws) return null;
  setState({ txBusy: true, txError: null, txNotice: null });
  try {
    const rec = await bridge.p1TxRedo(ws.workspace_id, txId);
    setState({ txBusy: false, txNotice: `事务 ${txId} 已重做` });
    await refreshTx();
    await reloadIfOnWorkspace();
    return rec;
  } catch (e) {
    setState({ txBusy: false, txError: e instanceof Error ? e.message : String(e) });
    await refreshTx();
    return null;
  }
}

export async function recoverWorkspace(): Promise<bridge.RecoveryResult | null> {
  const ws = state.workspace;
  if (!ws) return null;
  setState({ txBusy: true, txError: null, txNotice: null });
  try {
    const res = await bridge.p1TxRecover(ws.workspace_id);
    const warnings = res.warnings ?? [];
    const baseNotice = res.incomplete.length
      ? `检测到 ${res.incomplete.length} 个未完成事务，已恢复 ${res.recovered.filter((r) => r.ok).length} 个`
      : '未发现未完成事务';
    setState({
      txBusy: false,
      txRecovery: res,
      txNotice: warnings.length ? `${baseNotice}；另有 ${warnings.length} 条日志/工作区异常警告，请查看恢复结果` : baseNotice,
    });
    await refreshTx();
    await reloadIfOnWorkspace();
    return res;
  } catch (e) {
    setState({ txBusy: false, txError: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/** Clear workspace selection (does not delete files; original project untouched). */
export function clearWorkspaceSelection(): void {
  setState({ workspace: null, txPlan: null, txRecords: [], txRecovery: null, txError: null, txNotice: null });
}

declare global {
  interface Window {
    __openpcbP1?: {
      state: () => P1StoreState;
      openWorkflow: (tab?: WorkflowTab) => void;
      analyze: () => Promise<P1Analysis | null>;
      runExport: (layers?: string[]) => Promise<GerberExportResult | null>;
      exportTo: (dir: string, subdir?: string, overwrite?: boolean) => Promise<bridge.ExportWriteResult>;
      exportBomTo: (path: string, overwrite?: boolean) => Promise<{ path: string; bytes: number; rows: number; sha256: string }>;
      exportBomDialog: () => Promise<{ path: string; bytes: number; rows: number; sha256: string } | null>;
      createWorkspace: () => Promise<bridge.WorkspaceInfo | null>;
      openWorkspaceCopy: () => Promise<boolean>;
      selectWorkspace: (id: string) => Promise<void>;
      listWorkspaces: () => Promise<bridge.WorkspaceInfo[]>;
    plan: (op: bridge.TxOperation | bridge.TxOperation[]) => Promise<bridge.TxPlan | null>;
      commit: () => Promise<bridge.TxRecord | null>;
      cancel: () => Promise<void>;
      cancelTx: (id: string) => Promise<bridge.TxRecord | null>;
      undo: (id: string) => Promise<bridge.TxRecord | null>;
      redo: (id: string) => Promise<bridge.TxRecord | null>;
      recover: () => Promise<bridge.RecoveryResult | null>;
      refreshTx: () => Promise<void>;
      setBomOptions: (patch: Partial<P1StoreState['bomOptions']>) => void;
      setBomColumns: (cols: BomColumnKey[]) => void;
      setBomSearch: (q: string) => void;
      setBomCategory: (c: string) => void;
      setExportLayers: (layers: string[] | null) => void;
    };
  }
}
