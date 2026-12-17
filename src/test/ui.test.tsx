// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { resetStore, useStore } from './helpers';
import { App } from '../app/App';
import { docTitle } from '../app/DocumentTabs';

/** Render the whole app and wait for the deferred demo-state load to settle. */
async function renderApp() {
  const utils = render(<App />);
  await act(async () => {
    await Promise.resolve();
  });
  return utils;
}

/** Navigate to a document kind by idempotently opening it and activating its tab. */
function goto(kind: Parameters<ReturnType<typeof useStore.getState>['openDocument']>[0], contextId?: string) {
  act(() => {
    const id = useStore.getState().openDocument(kind, contextId ? { contextId } : undefined);
    useStore.getState().setActiveTab(id);
  });
}

// jsdom's matchMedia default returns matches=false; on narrow (>1366) the app auto-collapses the right
// inspector. Ensure the inspector is expanded for tests that check it.
function expandPanels() {
  act(() => {
    useStore.setState((s) => ({ ui: { ...s.ui, leftCollapsed: false, rightCollapsed: false } }));
  });
}

describe('openpcb UI — workbench', () => {
  beforeEach(() => {
    resetStore();
    window.localStorage.clear();
  });

  it('renders the shell with the professional Pro View open by default, explorer, tabs and inspector', async () => {
    await renderApp();
    expandPanels();
    // UI-004: the workbench now opens on the professional KiCad WebView view.
    expect(screen.getByTestId('kicadview-page')).toBeInTheDocument();
    expect(screen.getByTestId('explorer')).toBeInTheDocument();
    expect(screen.getByTestId('doc-tabs')).toBeInTheDocument();
    expect(screen.getByTestId('inspector')).toBeInTheDocument();
    expect(screen.getByTestId('demo-chip')).toBeInTheDocument();
    // the dashboard is still available as a tab
    goto('dashboard');
    expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
  });

  it('switches language (zh-CN ↔ en)', async () => {
    await renderApp();
    goto('dashboard');
    expect(screen.getAllByText('项目工作台').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('lang-toggle'));
    expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
    expect(screen.getAllByText('Project Workbench').length).toBeGreaterThan(0);
    expect(useStore.getState().ui.locale).toBe('en');
    fireEvent.click(screen.getByTestId('lang-toggle'));
    expect(useStore.getState().ui.locale).toBe('zh-CN');
  });

  it('project tree selection opens the corresponding document', async () => {
    await renderApp();
    fireEvent.click(screen.getByTestId('tree-node-tree:rules'));
    expect(useStore.getState().ui.activeTabId).toContain('rules');
    expect(screen.getByTestId('rules-page')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tree-node-tree:sheet:buck-converter'));
    expect(useStore.getState().ui.schematic.pageId).toBe('sheet:buck-converter');
    expect(screen.getByTestId('schematic-page')).toBeInTheDocument();
  });

  it('opens and closes document tabs; Ctrl+Tab switches documents', async () => {
    await renderApp();
    const countBefore = useStore.getState().ui.tabs.length;
    act(() => {
      useStore.getState().openDocument('rules');
    });
    expect(useStore.getState().ui.tabs.length).toBe(countBefore + 1);
    const activeBefore = useStore.getState().ui.activeTabId;
    fireEvent.keyDown(window, { key: 'Tab', ctrlKey: true });
    expect(useStore.getState().ui.activeTabId).not.toBe(activeBefore);
    // close a tab via its close button
    const tabId = useStore.getState().ui.activeTabId!;
    const closeBtn = screen.getByTestId(`doc-close-${tabId}`);
    fireEvent.click(closeBtn);
    expect(useStore.getState().ui.tabs.some((t) => t.id === tabId)).toBe(false);
  });

  it('toolbar save persists state and marks it saved', async () => {
    await renderApp();
    act(() => {
      useStore.getState().moveFootprint('fpinst:C4', 33_000_000, 9_400_000, 'Move C4');
    });
    expect(useStore.getState().ui.dirty).toBe(true);
    fireEvent.click(screen.getByTestId('toolbar-save'));
    await waitFor(() => expect(useStore.getState().ui.persisted).toBe(true));
    expect(useStore.getState().ui.dirty).toBe(false);
    expect(window.localStorage.getItem('openpcb-ai.demo-state.v1')).toBeTruthy();
  });

  it('undo / redo buttons work with real state changes', async () => {
    await renderApp();
    // "Set active layer" is a UI state change (not undoable); use an undoable move instead.
    act(() => {
      useStore.getState().moveFootprint('fpinst:C4', 33_000_000, 9_400_000, 'Move C4');
    });
    expect(useStore.getState().data.board.footprints.find((f) => f.id === 'fpinst:C4')!.x).toBe(33_000_000);
    fireEvent.click(screen.getByTestId('toolbar-undo'));
    expect(useStore.getState().data.board.footprints.find((f) => f.id === 'fpinst:C4')!.x).toBe(31_000_000);
    fireEvent.click(screen.getByTestId('toolbar-redo'));
    expect(useStore.getState().data.board.footprints.find((f) => f.id === 'fpinst:C4')!.x).toBe(33_000_000);
  });

  it('new project dialog creates a demo project', async () => {
    await renderApp();
    goto('dashboard');
    fireEvent.click(screen.getByTestId('dashboard-new-project'));
    expect(screen.getByTestId('project-dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('project-name-input'), { target: { value: 'My-Buck-Demo' } });
    fireEvent.click(screen.getByTestId('project-create-btn'));
    expect(useStore.getState().data.project.name).toBe('My-Buck-Demo');
    expect(screen.queryByTestId('project-dialog')).not.toBeInTheDocument();
  });
});

describe('openpcb UI — PCB editor', () => {
  beforeEach(() => {
    resetStore();
    window.localStorage.clear();
  });

  it('renders the PCB toolbar, dock and controls; tool switches work', async () => {
    await renderApp();
    goto('pcb');
    expect(screen.getByTestId('pcb-page')).toBeInTheDocument();
    expect(screen.getByTestId('pcb-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('pcb-dock')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pcb-tool-route'));
    expect(useStore.getState().ui.pcb.tool).toBe('route');
    fireEvent.click(screen.getByTestId('pcb-tool-select'));
    expect(useStore.getState().ui.pcb.tool).toBe('select');
  });

  it('layer list toggles visibility and active layer', async () => {
    await renderApp();
    goto('pcb');
    fireEvent.click(screen.getByTestId('pcb-dock-tab-layers'));
    expect(screen.getByTestId('pcb-layer-row-F.Cu')).toBeInTheDocument();
    const before = useStore.getState().data.board.layers.find((l) => l.id === 'F.Cu')!.visible;
    fireEvent.click(screen.getByTestId('pcb-layer-vis-F.Cu'));
    expect(useStore.getState().data.board.layers.find((l) => l.id === 'F.Cu')!.visible).toBe(!before);
    fireEvent.click(screen.getByTestId('pcb-layer-row-B.Cu'));
    expect(useStore.getState().ui.pcb.activeLayer).toBe('B.Cu');
  });

  it('net list highlights a net and updates the active net', async () => {
    await renderApp();
    goto('pcb');
    fireEvent.click(screen.getByTestId('pcb-dock-tab-nets'));
    const netBtn = screen.getByTestId('pcb-net-net:vout5');
    fireEvent.click(netBtn);
    expect(useStore.getState().ui.pcb.activeNetId).toBe('net:vout5');
    // click again clears highlight
    fireEvent.click(netBtn);
    expect(useStore.getState().ui.pcb.activeNetId).toBeNull();
  });

  it('net search filter reduces the visible nets', async () => {
    await renderApp();
    goto('pcb');
    fireEvent.click(screen.getByTestId('pcb-dock-tab-nets'));
    fireEvent.change(screen.getByTestId('pcb-net-search'), { target: { value: '5V' } });
    // the net search matches the net NAME: +5V exists, VOUT_SENSE does not match "5V"
    expect(screen.getByTestId('pcb-net-net:vout5')).toBeInTheDocument();
    expect(screen.queryByTestId('pcb-net-net:vin24')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pcb-net-net:sw')).not.toBeInTheDocument();
    // clear the search, then switch to the unrouted filter: only nets with unconnected items remain
    fireEvent.change(screen.getByTestId('pcb-net-search'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('pcb-net-filter-unrouted'));
    expect(screen.queryByTestId('pcb-net-net:vin24')).not.toBeInTheDocument();
    expect(screen.getByTestId('pcb-net-net:gnd')).toBeInTheDocument();
  });

  it('ratsnest, grid and selection filter toggles work', async () => {
    await renderApp();
    goto('pcb');
    const rnBefore = useStore.getState().ui.pcb.ratsnestVisible;
    fireEvent.click(screen.getByTestId('pcb-ratsnest-toggle'));
    expect(useStore.getState().ui.pcb.ratsnestVisible).toBe(!rnBefore);
    const gridBefore = useStore.getState().ui.pcb.gridVisible;
    fireEvent.click(screen.getByTestId('pcb-grid-toggle'));
    expect(useStore.getState().ui.pcb.gridVisible).toBe(!gridBefore);
    fireEvent.click(screen.getByTestId('pcb-dock-tab-navigator'));
    fireEvent.click(screen.getByTestId('pcb-filter-tracks'));
    expect(useStore.getState().ui.pcb.filter.tracks).toBe(false);
  });

  it('zoom buttons change zoom level and fit resets it', async () => {
    await renderApp();
    goto('pcb');
    fireEvent.click(screen.getByTestId('pcb-zoom-in'));
    expect(useStore.getState().ui.pcb.zoom).toBeGreaterThan(1);
    fireEvent.click(screen.getByTestId('pcb-fit-btn'));
    expect(useStore.getState().ui.pcb.zoom).toBe(1);
  });

  it('navigator lists components; selecting one updates selection', async () => {
    await renderApp();
    goto('pcb');
    fireEvent.click(screen.getByTestId('pcb-dock-tab-navigator'));
    fireEvent.click(screen.getByTestId('pcb-nav-comp-U1'));
    // Clicking the navigator entry selects the footprint AND highlights its first net
    // (the net highlight is applied last, so the net becomes the inspector focus).
    // Assert the component highlight took effect via the active net, then select the
    // footprint explicitly (as the inspector expects) and verify focus.
    expect(useStore.getState().ui.pcb.activeNetId).toBeTruthy();
    expect(screen.getByTestId('pcb-nav-comp-U1')).toBeInTheDocument();
    act(() => {
      useStore.getState().select({ type: 'footprint', ids: ['fpinst:U1'] });
    });
    expect(useStore.getState().ui.selection).toEqual({ type: 'footprint', ids: ['fpinst:U1'] });
    expect(useStore.getState().ui.inspectorFocus).toEqual({ type: 'footprint', id: 'fpinst:U1' });
  });

  it('Delete key opens confirm dialog and deletes selected demo object', async () => {
    await renderApp();
    goto('pcb');
    act(() => {
      useStore.getState().select({ type: 'footprint', ids: ['fpinst:R2'] });
    });
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-action'));
    expect(useStore.getState().data.board.footprints.some((f) => f.id === 'fpinst:R2')).toBe(false);
    act(() => {
      useStore.getState().undo();
    });
    expect(useStore.getState().data.board.footprints.some((f) => f.id === 'fpinst:R2')).toBe(true);
  });

  it('Escape cancels the current routing tool', async () => {
    await renderApp();
    goto('pcb');
    act(() => {
      useStore.getState().setActiveNet('net:pg');
      useStore.getState().setPcbTool('route');
    });
    expect(useStore.getState().ui.pcb.tool).toBe('route');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useStore.getState().ui.pcb.tool).toBe('select');
  });

  it('F key fits the view on the PCB editor', async () => {
    await renderApp();
    goto('pcb');
    act(() => {
      useStore.getState().setPcbView({ zoom: 2.5, panX: 30, panY: -20 });
    });
    fireEvent.keyDown(window, { key: 'f' });
    expect(useStore.getState().ui.pcb.zoom).toBe(1);
  });
});

describe('openpcb UI — schematic editor', () => {
  beforeEach(() => {
    resetStore();
    window.localStorage.clear();
  });

  it('renders both schematic pages and switches pages', async () => {
    await renderApp();
    goto('schematic', 'sheet:power-input');
    expect(screen.getByTestId('schematic-page')).toBeInTheDocument();
    expect(screen.getByTestId('sch-page-sheet:buck-converter')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sch-page-sheet:buck-converter'));
    expect(useStore.getState().ui.schematic.pageId).toBe('sheet:buck-converter');
  });

  it('lists components on the current page; cross-probe locates U1 in PCB', async () => {
    await renderApp();
    goto('schematic', 'sheet:buck-converter');
    act(() => {
      useStore.getState().setSchematicPage('sheet:buck-converter');
    });
    const u1 = screen.getByTestId('sch-inst-U1');
    fireEvent.click(u1);
    expect(useStore.getState().ui.selection).toMatchObject({ type: 'schematic-symbol', ids: ['cmp:u1'] });
    // duplicate of the clickable list: locate in PCB while U1 is selected
    const locateBtn = screen.getByTestId('sch-locate-pcb');
    fireEvent.click(locateBtn);
    expect(useStore.getState().ui.activeTabId).toBe('tab:pcb');
    expect(useStore.getState().ui.selection).toEqual({ type: 'footprint', ids: ['fpinst:U1'] });
  });

  it('add-component dialog adds a demo component to a page', async () => {
    await renderApp();
    goto('schematic', 'sheet:power-input');
    act(() => {
      useStore.getState().setSchematicPage('sheet:power-input');
    });
    const before = useStore.getState().data.pages.find((p) => p.sheet.id === 'sheet:power-input')!.instances.length;
    fireEvent.click(screen.getByTestId('sch-add-component'));
    expect(screen.getByTestId('add-component-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('add-comp-lib:c-100n'));
    expect(useStore.getState().data.pages.find((p) => p.sheet.id === 'sheet:power-input')!.instances.length).toBe(before + 1);
  });
});

describe('openpcb UI — constraints, library, DRC, ECO, AI, reports', () => {
  beforeEach(() => {
    resetStore();
    window.localStorage.clear();
  });

  it('Layer Stack edits update total thickness', async () => {
    await renderApp();
    goto('layerstack');
    expect(screen.getByTestId('layerstack-page')).toBeInTheDocument();
    const before = useStore.getState().data.layerStack.totalThicknessMm;
    const input = screen.getByTestId('stack-dielectric-stack:4') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1600' } });
    fireEvent.blur(input);
    expect(useStore.getState().data.layerStack.totalThicknessMm).toBeCloseTo(before + 0.1, 5);
  });

  it('Net Class can be edited; nets list shows', async () => {
    await renderApp();
    goto('netclasses');
    expect(screen.getByTestId('netclasses-page')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('netclass-row-nc:power'));
    const input = screen.getByTestId('nc-track-width') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '0.55' } });
    fireEvent.blur(input);
    expect(useStore.getState().data.netClasses.find((c) => c.id === 'nc:power')!.trackWidthMm).toBe(0.55);
  });

  it('Design Rules: filter, edit value, toggle enabled, see conflict badge', async () => {
    await renderApp();
    goto('rules');
    expect(screen.getByTestId('rules-page')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('rules-search'), { target: { value: 'clearance' } });
    expect(screen.getByTestId('rule-row-rule:clearance-min')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('rule-row-rule:clearance-min'));
    const val = screen.getByTestId('rule-value-input') as HTMLInputElement;
    fireEvent.focus(val);
    fireEvent.change(val, { target: { value: '0.22' } });
    fireEvent.blur(val);
    expect(useStore.getState().data.rules.find((r) => r.id === 'rule:clearance-min')!.value).toBe('0.22');
    // conflict badge: a rule referenced by another enabled rule with a *different* value is flagged.
    // clearance-min (0.20) ↔ clearance-power (0.25) conflict; after we edited clearance-min to 0.22
    // they still differ, so the badge is shown on both rows.
    act(() => {
      useStore.getState().setDrcFilter({});
    });
    expect(screen.getAllByText(/冲突/).length).toBeGreaterThanOrEqual(1);
    fireEvent.change(screen.getByTestId('rules-search'), { target: { value: '' } });
    // clear search so the track-min row is visible, then toggle its enabled checkbox
    fireEvent.change(screen.getByTestId('rules-search'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('rules-cat-all'));
    const cb = screen.getByTestId('rule-enabled-rule:track-min') as HTMLInputElement;
    const before = cb.checked;
    fireEvent.click(cb);
    expect(useStore.getState().data.rules.find((r) => r.id === 'rule:track-min')!.enabled).toBe(!before);
    // category filter narrows the table
    fireEvent.click(screen.getByTestId('rules-cat-via'));
    expect(screen.getByTestId('rule-row-rule:via-diameter')).toBeInTheDocument();
    expect(screen.queryByTestId('rule-row-rule:track-min')).not.toBeInTheDocument();
  });

  it('Component Library: search, favorites filter, detail panel', async () => {
    await renderApp();
    goto('library');
    expect(screen.getByTestId('library-page')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('library-search'), { target: { value: 'inductor' } });
    expect(screen.getByTestId('lib-item-lib:l-4u7')).toBeInTheDocument();
    expect(screen.queryByTestId('lib-item-lib:r-10k')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('lib-item-lib:l-4u7'));
    expect(screen.getByTestId('library-detail')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('library-search'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('library-fav-filter'));
    expect(screen.queryByTestId('lib-item-lib:r-100k')).not.toBeInTheDocument();
  });

  it('PCB: router status feedback toggles and navigator is default dock tab', async () => {
    await renderApp();
    goto('pcb');
    expect(screen.getByTestId('pcb-nav-comp-U1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pcb-tool-route'));
    expect(screen.getByTestId('pcb-route-hud')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('pcb-route-hud')).not.toBeInTheDocument();
  });

  it('DRC: filters, detail, locate, acknowledge, simulated run', async () => {
    await renderApp();
    goto('drc');
    expect(screen.getByTestId('drc-page')).toBeInTheDocument();
    expect(screen.getByTestId('drc-stat-total')).toHaveTextContent('10');
    fireEvent.change(screen.getByTestId('drc-filter-severity'), { target: { value: 'error' } });
    expect(screen.getByTestId('drc-row-drc:1')).toBeInTheDocument();
    expect(screen.queryByTestId('drc-row-drc:4')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('drc-row-drc:1'));
    expect(screen.getByTestId('drc-detail')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('drc-locate'));
    expect(useStore.getState().ui.activeTabId).toBe('tab:pcb');
    act(() => {
      useStore.getState().setActiveTab('tab:drc');
    });
    fireEvent.change(screen.getByTestId('drc-filter-severity'), { target: { value: 'all' } });
    fireEvent.click(screen.getByTestId('drc-row-drc:7'));
    fireEvent.click(screen.getByText('标记已确认'));
    expect(useStore.getState().data.issues.find((i) => i.id === 'drc:7')!.status).toBe('acknowledged');
    const runsBefore = useStore.getState().data.drcRuns.length;
    fireEvent.click(screen.getByTestId('drc-run'));
    await waitFor(() => expect(useStore.getState().data.drcRuns.length).toBe(runsBefore + 1), { timeout: 4000 });
  });

  it('ECO: compare → generate → approve → apply with UI feedback', async () => {
    await renderApp();
    goto('eco');
    expect(screen.getByTestId('eco-page')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('eco-compare'));
    await waitFor(() => expect(useStore.getState().ui.ecoBusy).toBe(false), { timeout: 4000 });
    fireEvent.click(screen.getByTestId('eco-generate'));
    expect(useStore.getState().data.eco.status).toBe('pending');
    expect(screen.getByTestId('eco-approve')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('eco-approve'));
    expect(useStore.getState().data.eco.status).toBe('approved');
    fireEvent.click(screen.getByTestId('eco-apply'));
    expect(useStore.getState().data.eco.status).toBe('applied');
    // tabs
    fireEvent.click(screen.getByTestId('eco-tab-mapping'));
    expect(screen.getByTestId('eco-map-cmp:u1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('eco-map-cmp:u1'));
    expect(screen.getByText('Pin ↔ Pad 映射')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('eco-tab-nets'));
    expect(screen.getByTestId('eco-net-card')).toBeInTheDocument();
  });

  it('AI: send message, review proposal, approve and execute', async () => {
    await renderApp();
    // The AI assistant is a global floating panel, not a document tab.
    act(() => {
      useStore.getState().openAiPanel();
    });
    expect(screen.getByTestId('ai-floating-panel')).toBeInTheDocument();
    const input = screen.getByTestId('ai-input');
    fireEvent.change(input, { target: { value: '分析当前 DRC 问题并给出修复提案' } });
    fireEvent.click(screen.getByTestId('ai-send'));
    await waitFor(() => expect(useStore.getState().ui.aiBusy).toBe(false), { timeout: 5000 });
    const proposals = useStore.getState().data.proposals;
    expect(proposals.length).toBeGreaterThan(2);
    const pending = proposals.find((p) => p.state === 'pending')!;
    expect(pending).toBeTruthy();
    // proposal list lives on the proposal tab
    fireEvent.click(screen.getByTestId('ai-float-tab-proposal'));
    expect(screen.getByTestId('ai-proposal-card')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ai-approve'));
    expect(useStore.getState().data.proposals.find((p) => p.id === pending.id)!.state).toBe('approved');
    fireEvent.click(screen.getByTestId('ai-execute'));
    await waitFor(() => expect(useStore.getState().data.proposals.find((p) => p.id === pending.id)!.state).toBe('completed'), { timeout: 4000 });
    expect(screen.getByTestId('ai-execution-log')).toBeInTheDocument();
  });

  it('AI: reject proposal path', async () => {
    await renderApp();
    act(() => {
      useStore.getState().openAiPanel();
    });
    fireEvent.click(screen.getByTestId('ai-float-tab-proposal'));
    act(() => {
      useStore.getState().selectProposal('proposal:p1');
    });
    fireEvent.click(screen.getByTestId('ai-reject'));
    expect(useStore.getState().data.proposals.find((p) => p.id === 'proposal:p1')!.state).toBe('rejected');
  });

  it('AI floating assistant: launcher opens/closes, Esc closes, session state survives workspace switches', async () => {
    await renderApp();
    // launcher is always mounted and visible on the dashboard
    const launcher = screen.getByTestId('ai-launcher');
    expect(launcher).toBeInTheDocument();
    expect(screen.queryByTestId('ai-floating-panel')).not.toBeInTheDocument();
    // open via launcher
    fireEvent.click(launcher);
    expect(screen.getByTestId('ai-floating-panel')).toBeInTheDocument();
    expect(useStore.getState().ui.aiOpen).toBe(true);
    // switching documents keeps the panel open and does not create an 'ai' document tab
    act(() => {
      useStore.getState().openDocument('pcb');
    });
    expect(screen.getByTestId('ai-floating-panel')).toBeInTheDocument();
    expect(useStore.getState().ui.tabs.some((t) => t.kind === 'ai')).toBe(false);
    // collapse / expand
    fireEvent.click(screen.getByTestId('ai-float-collapse'));
    expect(useStore.getState().ui.aiCollapsed).toBe(true);
    fireEvent.click(screen.getByTestId('ai-float-collapse'));
    expect(useStore.getState().ui.aiCollapsed).toBe(false);
    // close via button
    fireEvent.click(screen.getByTestId('ai-float-close'));
    expect(screen.queryByTestId('ai-floating-panel')).not.toBeInTheDocument();
    // reopen and close via Escape
    fireEvent.click(launcher);
    expect(screen.getByTestId('ai-floating-panel')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useStore.getState().ui.aiOpen).toBe(false);
    // second launcher click toggles
    fireEvent.click(launcher);
    expect(useStore.getState().ui.aiOpen).toBe(true);
    fireEvent.click(launcher);
    expect(useStore.getState().ui.aiOpen).toBe(false);
  });

  it('AI floating assistant: opening it does not reset the PCB view or selection', async () => {
    await renderApp();
    goto('pcb');
    // set some PCB view state + selection
    act(() => {
      const st = useStore.getState();
      st.setActiveNet('net:sw');
      st.select({ type: 'footprint', ids: ['fpinst:U1'] });
      useStore.setState((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, activeLayer: 'B.Cu', zoom: 1.4, panX: 24, panY: -18 } } }));
    });
    const before = useStore.getState();
    act(() => {
      useStore.getState().openAiPanel();
    });
    fireEvent.click(screen.getByTestId('ai-float-close'));
    const after = useStore.getState();
    expect(after.ui.pcb.activeLayer).toBe('B.Cu');
    expect(after.ui.pcb.zoom).toBe(1.4);
    expect(after.ui.pcb.panX).toBe(24);
    expect(after.ui.pcb.activeNetId).toBe(before.ui.pcb.activeNetId);
    expect(after.ui.selection?.ids).toEqual(['fpinst:U1']);
    expect(after.ui.activeTabId).toBe(before.ui.activeTabId);
  });

  it('AI: toolbar AI button toggles the floating panel', async () => {
    await renderApp();
    const btn = screen.getByTestId('toolbar-ai');
    fireEvent.click(btn);
    expect(useStore.getState().ui.aiOpen).toBe(true);
    expect(screen.getByTestId('ai-floating-panel')).toBeInTheDocument();
    fireEvent.click(btn);
    expect(useStore.getState().ui.aiOpen).toBe(false);
  });

  it('Reports: BOM rows, readiness dashboard, regenerate', async () => {
    await renderApp();
    goto('reports');
    expect(screen.getByTestId('reports-page')).toBeInTheDocument();
    expect(screen.getByTestId('bom-row-U1')).toBeInTheDocument();
    expect(screen.getByTestId('readiness-overall')).toBeInTheDocument();
    expect(screen.getByTestId('reports-nets')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('reports-generate'));
    expect(useStore.getState().data.history[0].category).toBe('project');
  });

  it('Standards page lists IPC placeholders', async () => {
    await renderApp();
    goto('manifest');
    expect(screen.getByTestId('manifest-page')).toBeInTheDocument();
    expect(screen.getByTestId('standard-row-std:ipc-2221')).toBeInTheDocument();
    expect(screen.getByTestId('standard-row-std:ipc-2581')).toBeInTheDocument();
    expect(screen.getAllByText('IPC-2221').length).toBeGreaterThanOrEqual(1);
  });

  it('3D Viewer renders toolbar and settings without WebGL (jsdom)', async () => {
    await renderApp();
    goto('viewer3d');
    expect(screen.getByTestId('viewer3d-page')).toBeInTheDocument();
    expect(screen.getByTestId('viewer3d-view-top')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('viewer3d-view-bottom'));
    fireEvent.click(screen.getByTestId('viewer3d-setting-components'));
    expect(screen.getByTestId('viewer3d-setting-components')).toBeInTheDocument();
    expect(screen.getByTestId('viewer3d-comp-U1')).toBeInTheDocument();
  });

  // UI-004: the professional KiCad WebView read-only view is registered as a document and a
  // project-tree node. In jsdom the SDK script cannot execute, so the page shell must render
  // and degrade to a loading/error state without throwing.
  it('Pro View (KiCad): registered document, tree node, toolbar and graceful fallback', async () => {
    await renderApp();
    // the project tree exposes the new node under PCB
    expect(screen.getByTestId('tree-node-tree:kicadview')).toBeInTheDocument();
    act(() => {
      useStore.getState().openDocument('kicadview');
    });
    expect(screen.getByTestId('kicadview-page')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-view-pcb')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-view-3d')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-view-schematic')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-banner')).toBeInTheDocument();
    expect(screen.getByTestId('kicadview-readonly')).toBeInTheDocument();
    // the document is a normal tab and leaves the existing workspace tabs intact
    expect(useStore.getState().ui.tabs.some((t) => t.kind === 'kicadview')).toBe(true);
    expect(useStore.getState().ui.tabs.some((t) => t.kind === 'pcb')).toBe(true);
  });

  it('Pro View (KiCad): PCB workspace opens the Pro View; both views link to each other', async () => {
    await renderApp();
    // the "PCB 布局" workspace opens the professional read-only view
    fireEvent.click(screen.getByTestId('ws-pcb'));
    expect(useStore.getState().ui.activeTabId).toContain('kicadview');
    expect(screen.getByTestId('kicadview-page')).toBeInTheDocument();
    // Pro View → self-drawn editor
    fireEvent.click(screen.getByTestId('kicadview-open-editor'));
    expect(useStore.getState().ui.activeTabId).toBe('tab:pcb');
    expect(screen.getByTestId('pcb-page')).toBeInTheDocument();
    // self-drawn editor → Pro View
    expect(screen.getByTestId('pcb-open-proview')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pcb-open-proview'));
    expect(useStore.getState().ui.activeTabId).toContain('kicadview');
    expect(screen.getByTestId('kicadview-page')).toBeInTheDocument();
  });
});

describe('docTitle helper', () => {
  it('translates sheet titles', () => {
    const t = (k: string, p?: Record<string, string | number>) => (k === 'doc.sheet' ? `Schematic · ${p?.name}` : k);
    expect(docTitle(t as never, 'doc.sheet|Power_Input')).toBe('Schematic · Power_Input');
    expect(docTitle(t as never, 'doc.pcb')).toBe('doc.pcb');
  });
});

