// SPDX-License-Identifier: Apache-2.0
// P1-001: AI ↔ transaction/fs isolation (static architecture assertions) + source write-surface audit.
// The AI assistant is a Demo proposal simulation. It must not be able to reach the P1 transaction
// layer or filesystem write commands, and only the P1 bridge may reference those Tauri commands.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const rel = (f: string) => path.relative(SRC, f).replace(/\\/g, '/');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(abs));
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(abs);
  }
  return out;
}
const ALL = walk(SRC);
const PROD = ALL.filter((f) => !rel(f).startsWith('test/'));
const read = (f: string) => fs.readFileSync(f, 'utf8');
const readRel = (r: string) => read(path.join(SRC, r));

const P1_COMMAND_PATTERNS: Array<[string, RegExp]> = [
  ['tx plan/commit/undo/redo/cancel/recover/list/get', /p1_tx_(plan|commit|undo|redo|cancel|recover|list|get)\b/],
  ['workspace create/list', /p1_workspace_(create|list)\b/],
  ['export files', /p1_export_files\b/],
  ['write export file', /p1_write_export_file\b/],
  ['capabilities', /p1_capabilities\b/],
  ['export/save dialogs', /p1_pick_(export_dir|save_file)\b/],
];

describe('P1 AI ↔ transaction / filesystem isolation', () => {
  it('only the P1 bridge references P1 transaction/export Tauri commands (single write path)', () => {
    const offenders: string[] = [];
    for (const f of PROD) {
      const t = read(f);
      if (P1_COMMAND_PATTERNS.some(([, re]) => re.test(t))) offenders.push(rel(f));
    }
    expect(offenders.sort()).toEqual(['core/p1/bridge.ts']);
  });

  it('only p1Store calls the P1 bridge transaction/export functions (UI cannot bypass the store)', () => {
    const callers: string[] = [];
    const re = /bridge\.(p1TxPlan|p1TxCommit|p1TxUndo|p1TxRedo|p1TxCancel|p1TxRecover|p1WorkspaceCreate|p1ExportFiles|p1WriteExportFile|p1PickExportDir|p1PickSaveFile)\b/;
    for (const f of PROD) {
      if (rel(f) === 'core/p1/bridge.ts' || rel(f) === 'core/p1/p1Store.ts') continue;
      if (re.test(read(f))) callers.push(rel(f));
    }
    expect(callers).toEqual([]);
  });

  it('AI assistant / demo services / demo store never reference P1 transactions, the P1 bridge or Tauri invoke', () => {
    const aiFiles = [
      'app/FloatingAssistant.tsx',
      'pages/AssistantPage.tsx',
      'core/services/mockServices.ts',
      'core/state/store.ts',
      'core/data/mockWorkflows.ts',
      'core/state/selectors.ts',
    ].filter((r) => fs.existsSync(path.join(SRC, r)));
    expect(aiFiles.length).toBeGreaterThanOrEqual(4);
    for (const r of aiFiles) {
      const t = readRel(r);
      expect(t, r).not.toMatch(/core\/p1\/p1Store|p1\/bridge|core\/p1\/bridge|p1_tx_|p1_workspace_|p1_export_files|p1_write_export_file|@tauri-apps\/api\/core/);
    }
  });

  it('P1 store has no AI wiring; automation hook exposes only P1 workflow/transaction/export actions', () => {
    const t = readRel('core/p1/p1Store.ts');
    expect(t).not.toMatch(/FloatingAssistant|assistant|approveProposal|sendMessage|aiOpen/i);
    // Automation hook keys (window.__openpcbP1) are the documented set — no AI/proposal execution.
    const hookBlock = /window\.__openpcbP1\s*=\s*\{([\s\S]*?)\n\s*\};/.exec(t);
    expect(hookBlock).toBeTruthy();
    const keys = Array.from(hookBlock![1].matchAll(/^\s{4}([A-Za-z0-9_]+):/gm)).map((m) => m[1]);
    expect(keys.length).toBeGreaterThanOrEqual(12);
    for (const k of keys) expect(k).not.toMatch(/ai|proposal|assistant/i);
    for (const required of ['createWorkspace', 'plan', 'commit', 'undo', 'redo', 'recover', 'exportTo', 'exportBomTo']) {
      expect(keys, required).toContain(required);
    }
  });

  it('kicad project store is read-only and has no P1 write/export commands', () => {
    const t = readRel('core/kicad/projectStore.ts');
    expect(t).not.toMatch(/p1_tx_|p1_workspace_create|p1_write_export_file|p1_export_files|p1_export_files/);
    const b = readRel('core/kicad/bridge.ts');
    expect(b).not.toMatch(/p1_tx_|p1_workspace_create|p1_write_export_file|p1_export_files/);
  });

  it('Rust side: workspace copies only; P1 write commands live in p1_tx/p1_export and source projects are not write targets', () => {
    const tx = read(path.join(ROOT, 'src-tauri/src/p1_tx.rs'));
    // Workspace copy only: source root is read/copied; writes target the workspace project dir.
    expect(tx).toContain('fn create_workspace');
    expect(tx).toMatch(/snapshots/);
    expect(tx).toMatch(/sha256/);
    // Export module refuses destinations inside the active project / workspace roots.
    const ex = read(path.join(ROOT, 'src-tauri/src/p1_export.rs'));
    expect(ex).toContain('ensure_not_in_project');
    expect(ex).toContain('禁止写入当前打开的工程目录');
    // kicad.rs (reader/import) has no fs::write of project files.
    const kc = read(path.join(ROOT, 'src-tauri/src/kicad.rs'));
    expect(kc).not.toMatch(/fs::write\([^)]*project/);
    expect(kc).not.toMatch(/File::create\([^)]*project/);
  });
});
