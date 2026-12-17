// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { resetStore, useStore } from './helpers';
import { App } from '../app/App';
import {
  __resetKicadStateForTests,
  clearRecent,
  closeProject,
  getKicadState,
  initKicadState,
  navigateTo,
  openFromPath,
  openViaDialog,
  reloadProject,
} from '../core/kicad/projectStore';
import type { RecentEntry, ScanResult } from '../core/kicad/types';

/* --------------------------- Tauri invoke mock ----------------------------- */
const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  recent: [] as RecentEntry[],
  scans: {} as Record<string, ScanResult>,
  texts: {} as Record<string, string>,
  failPaths: new Set<string>(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: h.invoke }));

function makeScan(root: string, files: Array<[string, string, number]>, overrides: Partial<ScanResult> = {}): ScanResult {
  return {
    project_id: `tok-${root}`,
    root,
    suggested_name: root.split('/').pop() ?? 'proj',
    mode: 'project',
    source_path: root,
    selected_file: null,
    server_base: 'http://127.0.0.1:51234/p/tok/',
    files: files.map(([p, kind, size]) => ({ path: p, size: size ?? 100, kind })),
    total_bytes: 100,
    truncated: false,
    warnings: [],
    errors: [],
    scan_ms: 2,
    ...overrides,
  };
}

const PCB = `(kicad_pcb (version 20241229) (generator "pcbnew")
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
  (footprint "Demo:R" (layer "F.Cu") (at 10 10) (property "Reference" "R1")
    (model "\${KIPRJMOD}/3d_shapes/part.wrl" (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))
  )
)`;
const SCH_ROOT = `(kicad_sch (version 20250114) (sheet (property "Sheetname" "功放子页") (property "Sheetfile" "amp.kicad_sch")))`;
const SCH_AMP = `(kicad_sch (version 20250114))`;

const ROOT = 'E:/test/demo';
const CN_ROOT = 'E:/test/中文 路径 工程';

const TEXTS: Record<string, string> = {
  'demo.kicad_pro': JSON.stringify({ meta: { filename: 'demo.kicad_pro', version: 3 }, sheets: [['u', 'Root']] }),
  'demo.kicad_pcb': PCB,
  'demo.kicad_sch': SCH_ROOT,
  'amp.kicad_sch': SCH_AMP,
  '3d_shapes/part.wrl': 'Shape { }',
  '逻辑 工程.kicad_pro': JSON.stringify({ meta: { filename: '逻辑 工程.kicad_pro', version: 3 }, sheets: [] }),
  '逻辑 板.kicad_pcb': PCB,
  '逻辑 根.kicad_sch': `(kicad_sch (version 20250114) (sheet (property "Sheetname" "子页 A") (property "Sheetfile" "子页 A.kicad_sch")))`,
  '子页 A.kicad_sch': SCH_AMP,
};

const SCANS: Record<string, ScanResult> = {
  [ROOT]: makeScan(ROOT, [
    ['demo.kicad_pro', 'pro', 300],
    ['demo.kicad_pcb', 'pcb', 400],
    ['demo.kicad_sch', 'sch', 200],
    ['amp.kicad_sch', 'sch', 100],
    ['3d_shapes/part.wrl', 'wrl', 50],
  ]),
  [CN_ROOT]: makeScan(CN_ROOT, [
    ['逻辑 工程.kicad_pro', 'pro', 300],
    ['逻辑 板.kicad_pcb', 'pcb', 400],
    ['逻辑 根.kicad_sch', 'sch', 200],
    ['子页 A.kicad_sch', 'sch', 100],
  ]),
};

beforeEach(() => {
  resetStore();
  window.localStorage.clear();
  __resetKicadStateForTests();
  h.recent = [];
  h.failPaths = new Set();
  (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
  h.invoke.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
    switch (cmd) {
      case 'kicad_open_path': {
        const p = String(args?.path ?? '');
        if (h.failPaths.has(p)) throw new Error('无法访问工程目录: ' + p);
        const allowed = h.recent.some((r) => r.path === p) || p.startsWith('E:/test/');
        if (!allowed) throw new Error('出于安全考虑，仅可打开最近工程列表中的路径');
        const scan = SCANS[p];
        if (!scan) throw new Error('路径不存在或不是文件/目录: ' + p);
        const entry: RecentEntry = { path: scan.source_path, name: scan.suggested_name, mode: scan.mode, last_opened: new Date().toISOString() };
        h.recent = [entry, ...h.recent.filter((r) => r.path !== entry.path)];
        return scan;
      }
      case 'kicad_pick_project': {
        // return the demo scan for both dialog modes (cancel is tested by clearing the mock)
        const scan = SCANS[ROOT];
        h.recent = [{ path: scan.source_path, name: scan.suggested_name, mode: scan.mode, last_opened: new Date().toISOString() }];
        return scan;
      }
      case 'kicad_read_text':
        return TEXTS[String(args?.path ?? '')] ?? '';
      case 'kicad_close_project':
        return true;
      case 'kicad_recent_list':
        return h.recent;
      case 'kicad_clear_recent':
        h.recent = [];
        return true;
      case 'kicad_remove_recent':
        h.recent = h.recent.filter((r) => r.path !== args?.path);
        return h.recent;
      case 'demo_load_state':
        return { found: false, path: '', state: null };
      case 'demo_save_state':
        return { ok: true, path: '', bytes: 0 };
      case 'demo_reset_state':
        return { removed: false };
      default:
        return null;
    }
  });
});

async function renderApp() {
  const utils = render(<App />);
  await act(async () => {
    await initKicadState();
  });
  return utils;
}

async function openProject(root = ROOT) {
  await act(async () => {
    await initKicadState();
    const ok = await openFromPath(root);
    expect(ok).toBe(true);
  });
}

function expandPanels() {
  act(() => {
    useStore.setState((s) => ({ ui: { ...s.ui, leftCollapsed: false, rightCollapsed: false } }));
  });
}

/* --------------------------------- tests ---------------------------------- */

describe('UI-005 — local KiCad project import (store + UI, mocked Tauri bridge)', () => {
  it('opens a local project: store, project tree, Pro View project panel, keeps demo state', async () => {
    await renderApp();
    expandPanels();
    const demoProjectBefore = useStore.getState().data.project.name;
    const demoRulesTab = useStore.getState().ui.tabs.map((t) => t.id);

    await openProject();

    const st = getKicadState();
    expect(st.project?.name).toBe('demo');
    expect(st.project?.pcb).toBe('demo.kicad_pcb');
    expect(st.project?.schematicRoot).toBe('demo.kicad_sch');
    expect(st.project?.sheetInstanceCount).toBe(1);
    expect(st.project?.models.map((m) => m.status)).toEqual(['present']);
    expect(st.phase).toBe('ready');

    // project tree (Explorer) — project / PCB / schematic root / sub-sheet / resources
    expect(screen.getByTestId('kicad-tree-project')).toHaveTextContent('demo');
    expect(screen.getByTestId('kicad-tree-pcb')).toHaveAttribute('data-file', 'demo.kicad_pcb');
    expect(screen.getByTestId('kicad-tree-sch-root')).toHaveAttribute('data-file', 'demo.kicad_sch');
    expect(screen.getByTestId('kicad-tree-sheet-root:demo.kicad_sch>0:amp.kicad_sch')).toHaveAttribute('data-file', 'amp.kicad_sch');
    expect(screen.getByTestId('kicad-tree-resources')).toBeInTheDocument();
    // topbar chip + Pro View project panel
    expect(screen.getByTestId('local-project-chip')).toHaveTextContent('demo');
    expect(await screen.findByTestId('kicadview-project-name')).toHaveTextContent('demo');
    expect(screen.getByTestId('kicadview-project-root')).toHaveTextContent('E:/test/demo');
    expect(screen.getByTestId('kicadview-project-pcb')).toHaveTextContent('demo.kicad_pcb');
    expect(screen.getByTestId('kicadview-local-badge')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-model-summary')).toHaveTextContent('1/1');
    expect(screen.getByTestId('kicadview-model-0')).toHaveAttribute('data-status', 'present');
    expect(screen.getByTestId('kicadview-view-pcb')).toBeInTheDocument();

    // the demo workbench state is untouched (only the active tab switched to the Pro View)
    expect(useStore.getState().data.project.name).toBe(demoProjectBefore);
    expect(useStore.getState().ui.tabs.map((t) => t.id)).toEqual(expect.arrayContaining(demoRulesTab));
    expect(useStore.getState().ui.activeTabId).toBe('tab:kicadview');
  });

  it('double-clicking PCB / schematic tree nodes navigates the Pro View; openDrawing is driven by nav', async () => {
    await renderApp();
    expandPanels();
    await openProject();
    expect(getKicadState().nav?.file).toBe('demo.kicad_pcb');

    fireEvent.doubleClick(screen.getByTestId('kicad-tree-sheet-root:demo.kicad_sch>0:amp.kicad_sch'));
    expect(getKicadState().nav).toMatchObject({ file: 'amp.kicad_sch', view: 'schematic' });
    expect(useStore.getState().ui.activeTabId).toBe('tab:kicadview');

    fireEvent.doubleClick(screen.getByTestId('kicad-tree-pcb'));
    expect(getKicadState().nav).toMatchObject({ file: 'demo.kicad_pcb', view: 'pcb' });

    // 3D shortcut on the PCB row
    fireEvent.click(screen.getByTestId('kicad-tree-pcb3d'));
    expect(getKicadState().nav).toMatchObject({ file: 'demo.kicad_pcb', view: '3d' });

    act(() => navigateTo('amp.kicad_sch', 'schematic'));
    expect(getKicadState().nav?.file).toBe('amp.kicad_sch');
  });

  it('closes the project (back to the bundled Demo) and reopens it from the recent list', async () => {
    await renderApp();
    expandPanels();
    await openProject();
    expect(getKicadState().recent[0].path).toBe(ROOT);

    await act(async () => {
      await closeProject();
    });
    expect(getKicadState().project).toBeNull();
    expect(screen.queryByTestId('kicad-tree-project')).not.toBeInTheDocument();
    expect(screen.getByTestId('local-project-empty')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-page')).toHaveAttribute('data-mode', 'demo');
    // recent list survives the close
    expect(screen.getByTestId('local-recent-list')).toBeInTheDocument();
    expect(getKicadState().recent[0].name).toBe('demo');

    // reopen from recent (the row click calls kicad_open_path, which is only allowed for recent paths)
    await act(async () => {
      fireEvent.click(screen.getByTestId('local-recent-0'));
    });
    await waitFor(() => expect(getKicadState().project?.name).toBe('demo'));
    expect(screen.getByTestId('kicad-tree-project')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-page')).toHaveAttribute('data-mode', 'local');
    expect(getKicadState().recent).toHaveLength(1); // deduped
  });

  it('reload re-scans the same source path and keeps serving the project', async () => {
    await renderApp();
    await openProject();
    const firstId = getKicadState().project?.projectId;
    const callsBefore = h.invoke.mock.calls.filter((c) => c[0] === 'kicad_open_path').length;
    await act(async () => {
      const ok = await reloadProject();
      expect(ok).toBe(true);
    });
    expect(h.invoke.mock.calls.filter((c) => c[0] === 'kicad_open_path').length).toBe(callsBefore + 1);
    expect(getKicadState().project?.projectId).toBe(firstId);
    expect(getKicadState().recent).toHaveLength(1);
  });

  it('reports a stale / disallowed path with a relocate hint and keeps the previous project', async () => {
    await renderApp();
    await openProject();
    h.failPaths.add('E:/test/missing-project');
    await act(async () => {
      const ok = await openFromPath('E:/test/missing-project');
      expect(ok).toBe(false);
    });
    expect(getKicadState().error).toContain('无法打开该工程');
    expect(getKicadState().project?.name).toBe('demo'); // previous project stays
    expect(screen.getByTestId('kicadview-store-error')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-store-error')).toHaveTextContent('重新定位');

    // a path outside the recent list / test allowlist is rejected by the bridge
    await act(async () => {
      await openFromPath('D:/somewhere/else');
    });
    expect(getKicadState().error).toContain('无法打开该工程');
    expect(getKicadState().project?.name).toBe('demo');
  });

  it('opens a Chinese-path project: tree labels, manifest URLs encoded, state intact', async () => {
    await renderApp();
    expandPanels();
    await openProject(CN_ROOT);
    const p = getKicadState().project!;
    expect(p.name).toBe('逻辑 工程');
    expect(p.pcb).toBe('逻辑 板.kicad_pcb');
    expect(p.schematicRoot).toBe('逻辑 根.kicad_sch');
    expect(screen.getByTestId('kicad-tree-project')).toHaveTextContent('逻辑 工程');
    expect(screen.getByTestId('kicad-tree-pcb')).toHaveAttribute('data-file', '逻辑 板.kicad_pcb');
    expect(screen.getByTestId('kicad-tree-sheet-root:逻辑 根.kicad_sch>0:子页 A.kicad_sch')).toBeInTheDocument();
    const entry = p.manifest.files.find((f) => f.path === '逻辑 板.kicad_pcb');
    expect(entry?.url).toContain('%E9%80%BB%E8%BE%91%20%E6%9D%BF.kicad_pcb');
    expect(screen.getByTestId('kicadview-project-name')).toHaveTextContent('逻辑 工程');
  });

  it('dashboard exposes the local project panel, open buttons and recent list; clear recent works', async () => {
    await renderApp();
    act(() => {
      useStore.getState().openDocument('dashboard');
    });
    expect(screen.getByTestId('local-project-panel')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-open-kicad')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-open-kicad-file')).toBeInTheDocument();
    expect(screen.getByTestId('local-panel-recent-empty')).toBeInTheDocument();

    await openProject();
    // opening a project activates the Pro View; go back to the dashboard tab
    act(() => {
      useStore.getState().openDocument('dashboard');
    });
    expect(screen.getByTestId('local-panel-current')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-reload-kicad')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-close-kicad')).toBeInTheDocument();
    expect(screen.getByTestId('local-panel-recent-0')).toBeInTheDocument();

    await act(async () => {
      await clearRecent();
    });
    expect(getKicadState().recent).toEqual([]);
    expect(await screen.findByTestId('local-panel-recent-empty')).toBeInTheDocument();
  });

  it('file menu opens projects/files via the native dialog command and handles cancel', async () => {
    await renderApp();
    fireEvent.click(screen.getByTestId('file-menu-btn'));
    expect(screen.getByTestId('file-menu')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('menu-open-file'));
    await waitFor(() => expect(getKicadState().project?.name).toBe('demo'));
    expect(h.invoke).toHaveBeenCalledWith('kicad_pick_project', { mode: 'file' });

    // cancel: dialog resolves null → previous state kept, no error
    await act(async () => {
      await closeProject();
    });
    h.invoke.mockImplementationOnce(async () => null);
    fireEvent.click(screen.getByTestId('file-menu-btn'));
    fireEvent.click(screen.getByTestId('menu-open-project'));
    await waitFor(() => expect(getKicadState().phase).not.toBe('opening'));
    expect(getKicadState().project).toBeNull();
    expect(getKicadState().error).toBeNull();

    // dialog error surfaces in the error banner
    h.invoke.mockImplementationOnce(async () => {
      throw new Error('仅支持打开工程目录或 .kicad_pro / .kicad_pcb / .kicad_sch 文件');
    });
    await act(async () => {
      const ok = await openViaDialog('file');
      expect(ok).toBe(false);
    });
    expect(getKicadState().error).toContain('仅支持打开工程目录');
  });

  it('menu close + recent clear are available once a project is open', async () => {
    await renderApp();
    await openProject();
    fireEvent.click(screen.getByTestId('file-menu-btn'));
    expect(screen.getByTestId('menu-close')).not.toBeDisabled();
    expect(screen.getByTestId('menu-reload')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('menu-close'));
    await waitFor(() => expect(getKicadState().project).toBeNull());
    expect(getKicadState().recent).toHaveLength(1);
    // clear recent via menu
    fireEvent.click(screen.getByTestId('file-menu-btn'));
    fireEvent.click(screen.getByTestId('menu-clear-recent'));
    await waitFor(() => expect(getKicadState().recent).toEqual([]));
  });

  it('keeps the AI assistant and the self-drawn Demo available while a local project is open', async () => {
    await renderApp();
    expandPanels();
    await openProject();
    // AI floating assistant still opens over the Pro View
    expect(useStore.getState().ui.aiOpen).toBe(false);
    fireEvent.click(screen.getByTestId('toolbar-ai'));
    expect(useStore.getState().ui.aiOpen).toBe(true);
    // and the self-drawn demo editor is still reachable from the Pro View
    fireEvent.click(screen.getByTestId('kicadview-open-editor'));
    expect(useStore.getState().ui.activeTabId).toBe('tab:pcb');
  });

  it('without Tauri (browser preview) the import entry points report a desktop-only error', async () => {
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    __resetKicadStateForTests();
    await renderApp();
    expandPanels();
    // web mode: the recent list is empty and the dialog command is not available
    await act(async () => {
      const ok = await openViaDialog('project');
      expect(ok).toBe(false);
    });
    expect(getKicadState().error).toContain('桌面版');
    expect(getKicadState().project).toBeNull();
  });
});
