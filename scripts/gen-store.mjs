// Generator for src/core/state/store.ts — keeps the large zustand store consistent and
// avoids hand-editing drift. Run: node scripts/gen-store.mjs
import fs from 'node:fs';

const out = [];
const w = (s = '') => out.push(s);

w(`// SPDX-License-Identifier: Apache-2.0
// Central UI + demo state store (zustand).
//
// - Owns all Demo state + workspace UI state (selection, tools, zoom, panel visibility).
// - Implements real undo/redo via design-data snapshots.
// - Persists to localStorage (browser) or Tauri app-data file (desktop) via storageBridge.
// - Contains NO EDA computation. Every mutation is a demo-level state change.
//
// NOTE: this file is maintained via scripts/gen-store.mjs to keep the store consistent.
import { create } from 'zustand';
import type {
  Board,
  ChatMessage,
  DesignRule,
  DesignRuleIssue,
  DocumentKind,
  DocumentTab,
  DrcIssueType,
  DrcSeverity,
  EcoDocument,
  LayerId,
  LayerStack,
  Locale,
  NetClass,
  ProposalState,
  RuleChange,
  StackLayer,
  WorkspaceKind,
} from '../model/entities';
import { mm, toMm } from '../model/geometry';
import {
  AssistantService,
  buildInitialDemoData,
  DesignCheckService,
  DesignRuleService,
  DesignSyncService,
  nowIso,
  ProjectService,
  ReportService,
} from '../services/mockServices';
import { saveState, loadState, clearState, isTauriRuntime } from '../services/storageBridge';
import type { DemoData } from '../model/entities';

/* ----------------------------------------------------------------------------
 * Types
 * -------------------------------------------------------------------------- */

export type PcbTool = 'select' | 'move' | 'rotate' | 'drag' | 'route' | 'via' | 'zone' | 'measure' | 'highlight' | 'delete' | 'inspect';
export type SchematicTool = 'select' | 'move' | 'highlight';
export type BottomTab = 'problems' | 'drc' | 'messages' | 'history' | 'tasks';
export type SelectionType =
  | 'footprint'
  | 'pad'
  | 'track'
  | 'via'
  | 'zone'
  | 'outline'
  | 'text'
  | 'schematic-symbol'
  | 'wire'
  | 'net-label'
  | 'net'
  | 'rule'
  | 'sheet'
  | 'layer'
  | 'issue'
  | 'proposal';

export interface Selection {
  type: SelectionType;
  ids: string[];
}

export interface SelectionFilter {
  footprints: boolean;
  pads: boolean;
  tracks: boolean;
  vias: boolean;
  zones: boolean;
  text: boolean;
  outline: boolean;
}

export interface PcbUi {
  tool: PcbTool;
  activeLayer: LayerId;
  activeNetId: string | null;
  zoom: number;
  panX: number;
  panY: number;
  gridVisible: boolean;
  ratsnestVisible: boolean;
  showCoords: boolean;
  filter: SelectionFilter;
  routeNetId: string | null;
  routeLayer: LayerId;
  routePoints: Array<{ x: number; y: number }>;
  routeSegmentsPlaced: number;
  routeWidthMm: number;
  measureStart: { x: number; y: number } | null;
  measureEnd: { x: number; y: number } | null;
  hoverId: string | null;
  cursorMm: { x: number; y: number } | null;
}

export interface SchematicUi {
  tool: SchematicTool;
  pageId: string;
  zoom: number;
  panX: number;
  panY: number;
  gridVisible: boolean;
  highlightedNetId: string | null;
  highlightedComponentId: string | null;
}

export interface UiState {
  locale: Locale;
  workspace: WorkspaceKind;
  activeTabId: string | null;
  tabs: DocumentTab[];
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  bottomCollapsed: boolean;
  bottomHeight: number;
  bottomTab: BottomTab;
  treeSelectedNodeId: string;
  treeExpanded: string[];
  treeSearch: string;
  selection: Selection | null;
  inspectorFocus: { type: 'project' | 'sheet' | 'board' | 'net' | 'footprint' | 'layer' | 'rule' | 'doc' | 'issue' | 'proposal' | 'symbol' | 'footprint-lib'; id?: string } | null;
  pcb: PcbUi;
  schematic: SchematicUi;
  drcFilterSeverity: DrcSeverity | 'all';
  drcFilterType: DrcIssueType | 'all';
  drcFilterStatus: DesignRuleIssue['status'] | 'all';
  drcSearch: string;
  drcSelectedIssueId: string | null;
  selectedProposalId: string | null;
  aiInput: string;
  aiBusy: boolean;
  /** Floating AI assistant panel state (global overlay, independent of the active document). */
  aiOpen: boolean;
  aiCollapsed: boolean;
  aiPanelX: number;
  aiPanelY: number;
  drcRunning: boolean;
  ecoBusy: boolean;
  ecoTab: 'changes' | 'mapping' | 'nets' | 'history';
  libraryTab: 'components' | 'symbols' | 'footprints';
  libraryCategory: string;
  librarySearch: string;
  libraryFavoritesOnly: boolean;
  libraryRecentOnly: boolean;
  selectedLibraryId: string | null;
  viewer3dSelectedId: string | null;
  toasts: ToastItem[];
  confirm: ConfirmState | null;
  projectDialogOpen: boolean;
  shortcutsOpen: boolean;
  addComponentOpen: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  persisted: boolean;
  messages: MessageItem[];
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  dirty: boolean;
}

export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  textKey?: string;
  text?: string;
  params?: Record<string, string | number>;
}

export interface ConfirmState {
  titleKey: string;
  bodyKey: string;
  actionKey: string;
  tone: 'danger' | 'default';
  onConfirm: () => void;
}

export interface MessageItem {
  id: string;
  at: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export interface UndoEntry {
  label: string;
  data: DesignSnapshot;
  ui: { selection: Selection | null; activeTabId: string | null; drcSelectedIssueId: string | null; selectedProposalId: string | null; ecoTab: UiState['ecoTab'] };
}

export type DesignSnapshot = Pick<
  DemoData,
  'project' | 'pages' | 'nets' | 'netClasses' | 'board' | 'layerStack' | 'rules' | 'ruleHistory' | 'issues' | 'drcRuns' | 'eco' | 'proposals' | 'bom' | 'readiness' | 'library' | 'history'
>;

export interface PersistedState {
  schemaVersion: number;
  data: DesignSnapshot;
  ui: {
    locale: Locale;
    tabs: DocumentTab[];
    activeTabId: string | null;
    workspace: WorkspaceKind;
    treeExpanded: string[];
    pcb: Pick<PcbUi, 'activeLayer' | 'showCoords'>;
    selectedProposalId: string | null;
  };
  savedAt: string;
}

export interface StoreState {
  data: DemoData;
  ui: UiState;
}

/* ----------------------------------------------------------------------------
 * Initial state
 * -------------------------------------------------------------------------- */

const DEFAULT_PCB_UI: PcbUi = {
  tool: 'select',
  activeLayer: 'F.Cu',
  activeNetId: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  gridVisible: true,
  ratsnestVisible: true,
  showCoords: true,
  filter: { footprints: true, pads: true, tracks: true, vias: true, zones: true, text: true, outline: true },
  routeNetId: null,
  routeLayer: 'F.Cu',
  routePoints: [],
  routeSegmentsPlaced: 0,
  routeWidthMm: 0.3,
  measureStart: null,
  measureEnd: null,
  hoverId: null,
  cursorMm: null,
};

const DEFAULT_SCHEMATIC_UI: SchematicUi = {
  tool: 'select',
  pageId: 'sheet:power-input',
  zoom: 1,
  panX: 0,
  panY: 0,
  gridVisible: true,
  highlightedNetId: null,
  highlightedComponentId: null,
};

export function initialUi(data: DemoData): UiState {
  return {
    locale: 'zh-CN',
    workspace: 'project',
    activeTabId: (data.documents.find((d) => d.kind === 'kicadview') ?? data.documents[0])?.id ?? null,
    tabs: data.documents,
    leftCollapsed: false,
    rightCollapsed: false,
    bottomCollapsed: false,
    bottomHeight: 200,
    bottomTab: 'problems',
    treeSelectedNodeId: 'tree:project',
    treeExpanded: ['tree:project', 'tree:schematic', 'tree:pcb', 'tree:libraries'],
    treeSearch: '',
    selection: null,
    inspectorFocus: { type: 'project' },
    pcb: { ...DEFAULT_PCB_UI },
    schematic: { ...DEFAULT_SCHEMATIC_UI },
    drcFilterSeverity: 'all',
    drcFilterType: 'all',
    drcFilterStatus: 'all',
    drcSearch: '',
    drcSelectedIssueId: null,
    selectedProposalId: null,
    aiInput: '',
    aiBusy: false,
    aiOpen: false,
    aiCollapsed: false,
    aiPanelX: 0,
    aiPanelY: 0,
    drcRunning: false,
    ecoBusy: false,
    ecoTab: 'changes',
    libraryTab: 'components',
    libraryCategory: 'all',
    librarySearch: '',
    libraryFavoritesOnly: false,
    libraryRecentOnly: false,
    selectedLibraryId: 'lib:r-10k',
    viewer3dSelectedId: null,
    toasts: [],
    confirm: null,
    projectDialogOpen: false,
    shortcutsOpen: false,
    addComponentOpen: false,
    saving: false,
    lastSavedAt: null,
    persisted: false,
    messages: [
      { id: 'msglog:1', at: '19:22', tone: 'info', text: '已加载演示工程 24V-to-5V-3A-Demo（演示数据，未经电气验证）' },
      { id: 'msglog:2', at: '19:30', tone: 'info', text: '模拟 DRC 检查完成（演示）：10 个问题' },
    ],
    undoStack: [],
    redoStack: [],
    dirty: false,
  };
}

export function designSnapshot(data: DemoData): DesignSnapshot {
  return JSON.parse(
    JSON.stringify({
      project: data.project,
      pages: data.pages,
      nets: data.nets,
      netClasses: data.netClasses,
      board: data.board,
      layerStack: data.layerStack,
      rules: data.rules,
      ruleHistory: data.ruleHistory,
      issues: data.issues,
      drcRuns: data.drcRuns,
      eco: data.eco,
      proposals: data.proposals,
      bom: data.bom,
      readiness: data.readiness,
      library: data.library,
      history: data.history,
    }),
  ) as DesignSnapshot;
}

function latestSelection(s: Pick<StoreState, 'ui'>): UndoEntry['ui'] {
  return {
    selection: s.ui.selection,
    activeTabId: s.ui.activeTabId,
    drcSelectedIssueId: s.ui.drcSelectedIssueId,
    selectedProposalId: s.ui.selectedProposalId,
    ecoTab: s.ui.ecoTab,
  };
}

interface Actions {
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  toast: (tone: ToastItem['tone'], textKey?: string, params?: Record<string, string | number>, text?: string) => void;
  dismissToast: (id: string) => void;
  addMessage: (tone: MessageItem['tone'], text: string) => void;
  openConfirm: (c: ConfirmState) => void;
  closeConfirm: () => void;
  setUi: (patch: Partial<UiState>) => void;
  setBottomTab: (tab: BottomTab) => void;
  openDocument: (kind: DocumentKind, options?: { titleKey?: string; contextId?: string; tabId?: string }) => string;
  closeDocument: (tabId: string) => void;
  setActiveTab: (tabId: string) => void;
  switchWorkspace: (ws: WorkspaceKind) => void;
  selectTreeNode: (nodeId: string) => void;
  toggleTreeExpanded: (nodeId: string) => void;
  setTreeSearch: (q: string) => void;
  focusObject: (type: NonNullable<UiState['inspectorFocus']>['type'], id?: string) => void;
  select: (sel: Selection | null) => void;
  toggleSelection: (type: SelectionType, id: string) => void;
  clearSelection: () => void;
  setPcbTool: (tool: PcbTool) => void;
  setActiveLayer: (layer: LayerId) => void;
  setActiveNet: (netId: string | null) => void;
  setPcbView: (patch: Partial<Pick<PcbUi, 'zoom' | 'panX' | 'panY'>>) => void;
  fitPcb: () => void;
  togglePcbLayer: (layerId: string) => void;
  setPcbFilter: (key: keyof SelectionFilter, value: boolean) => void;
  setRatsnest: (visible: boolean) => void;
  setGridVisible: (visible: boolean) => void;
  setCursorMm: (pos: { x: number; y: number } | null) => void;
  setHover: (id: string | null) => void;
  moveFootprint: (id: string, x: number, y: number, label: string) => void;
  rotateFootprint: (id: string) => void;
  deleteObjects: (ids: string[]) => void;
  addRouteSegment: (x1: number, y1: number, x2: number, y2: number, layer: LayerId, netId: string, widthMm: number) => string;
  addVia: (x: number, y: number, layer: LayerId, netId: string) => string;
  addZone: (x: number, y: number, layer: LayerId, netId: string) => string;
  setRouteState: (patch: Partial<Pick<PcbUi, 'routeNetId' | 'routeLayer' | 'routePoints' | 'routeSegmentsPlaced' | 'routeWidthMm' | 'measureStart' | 'measureEnd'>>) => void;
  setSchematicTool: (tool: SchematicTool) => void;
  setSchematicPage: (pageId: string) => void;
  setSchematicView: (patch: Partial<Pick<SchematicUi, 'zoom' | 'panX' | 'panY'>>) => void;
  fitSchematic: () => void;
  setSchematicGrid: (v: boolean) => void;
  highlightSchematicNet: (netId: string | null) => void;
  moveSymbolInstance: (id: string, x: number, y: number) => void;
  addSchematicComponent: (libraryComponentId: string, sheetId: string) => { ref: string; id: string } | null;
  deleteSchematicObjects: (selection: Selection) => void;
  updateStackLayer: (layerId: string, patch: Partial<StackLayer>) => void;
  updateNetClass: (classId: string, patch: Partial<Pick<NetClass, 'trackWidthMm' | 'clearanceMm' | 'viaDiameterMm' | 'viaDrillMm'>>) => void;
  updateRule: (ruleId: string, patch: Partial<Pick<DesignRule, 'value' | 'enabled' | 'severity' | 'priority' | 'description'>>, historyNote?: string) => void;
  setDrcFilter: (patch: Partial<Pick<UiState, 'drcFilterSeverity' | 'drcFilterType' | 'drcFilterStatus' | 'drcSearch'>>) => void;
  selectIssue: (id: string | null) => void;
  runDrcSimulation: () => Promise<void>;
  setIssueStatus: (id: string, status: DesignRuleIssue['status']) => void;
  setEcoTab: (tab: UiState['ecoTab']) => void;
  compareDesign: () => Promise<void>;
  generateEco: () => void;
  approveEco: () => void;
  rejectEco: () => void;
  applyEco: () => void;
  setAiInput: (v: string) => void;
  toggleAiPanel: () => void;
  openAiPanel: () => void;
  closeAiPanel: () => void;
  setAiPanelPos: (x: number, y: number) => void;
  toggleAiCollapsed: () => void;
  sendAiMessage: (text: string) => Promise<void>;
  selectProposal: (id: string | null) => void;
  approveProposal: (id: string) => void;
  rejectProposal: (id: string) => void;
  executeProposal: (id: string) => Promise<void>;
  newConversation: () => void;
  setLibraryTab: (tab: UiState['libraryTab']) => void;
  setLibraryCategory: (c: string) => void;
  setLibrarySearch: (q: string) => void;
  toggleLibraryFavoritesOnly: () => void;
  toggleLibraryRecentOnly: () => void;
  selectLibraryItem: (id: string) => void;
  toggleFavorite: (id: string) => void;
  markRecentlyUsed: (id: string) => void;
  regenerateReport: () => void;
  openProjectDialog: () => void;
  closeProjectDialog: () => void;
  createProject: (name: string, typeLabel: string) => void;
  openProjectById: (id: string) => void;
  pushHistory: (kind: DemoData['history'][number]['kind'], category: DemoData['history'][number]['category'], summary: string) => void;
  undo: () => void;
  redo: () => void;
  saveDemoState: () => Promise<void>;
  loadDemoState: () => Promise<void>;
  resetDemoState: () => void;
  resolveIssue: (id: string) => DesignRuleIssue | undefined;
  locateIssue: (id: string) => void;
  setShortcutsOpen: (v: boolean) => void;
  setAddComponentOpen: (v: boolean) => void;
  setViewer3dSelected: (id: string | null) => void;
}

export type Store = StoreState & Actions;

/* ----------------------------------------------------------------------------
 * Helpers
 * -------------------------------------------------------------------------- */

function snapshotForUndo(state: Store, label: string): UndoEntry {
  return { label, data: designSnapshot(state.data), ui: latestSelection(state) };
}

/**
 * Record an undoable demo-level mutation: push the pre-mutation snapshot onto the undo stack
 * and apply the design + UI patch atomically.
 */
function commitUndoable(state: Store, label: string, patch: Partial<DemoData>, uiPatch: Partial<UiState> = {}): Partial<Store> {
  const entry = snapshotForUndo(state, label);
  return {
    data: { ...state.data, ...patch },
    ui: {
      ...state.ui,
      ...uiPatch,
      undoStack: [...state.ui.undoStack.slice(-49), entry],
      redoStack: [],
      dirty: true,
    },
  };
}

function histEntry(kind: DemoData['history'][number]['kind'], category: DemoData['history'][number]['category'], summary: string, by = 'Designer'): DemoData['history'][number] {
  return {
    id: \`hist:\${Date.now().toString(36)}-\${Math.random().toString(36).slice(2, 5)}\`,
    name: summary,
    kind,
    category,
    summary,
    at: nowIso(),
    by,
    undoable: true,
    demo: 'demo',
  };
}

function focusFromSelection(sel: Selection): NonNullable<UiState['inspectorFocus']> {
  switch (sel.type) {
    case 'net':
      return { type: 'net', id: sel.ids[0] };
    case 'rule':
      return { type: 'rule', id: sel.ids[0] };
    case 'footprint':
      return { type: 'footprint', id: sel.ids[0] };
    case 'issue':
      return { type: 'issue', id: sel.ids[0] };
    case 'proposal':
      return { type: 'proposal', id: sel.ids[0] };
    case 'layer':
      return { type: 'layer', id: sel.ids[0] };
    case 'sheet':
      return { type: 'sheet', id: sel.ids[0] };
    default:
      return { type: 'board' };
  }
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function isDesktop(): boolean {
  return isTauriRuntime();
}

export function activeDoc(ui: UiState): DocumentTab | null {
  return ui.tabs.find((t) => t.id === ui.activeTabId) ?? ui.tabs[0] ?? null;
}

/* ----------------------------------------------------------------------------
 * Store
 * -------------------------------------------------------------------------- */

export const useStore = create<Store>()((set, get) => ({
  data: buildInitialDemoData(),
  ui: initialUi(buildInitialDemoData()),

  /* ------------------------------ generic ------------------------------ */
  setLocale: (locale) => set((s) => ({ ui: { ...s.ui, locale } })),
  toggleLocale: () => set((s) => ({ ui: { ...s.ui, locale: s.ui.locale === 'zh-CN' ? 'en' : 'zh-CN' } })),
  toast: (tone, textKey, params, text) => {
    const id = \`toast:\${Date.now().toString(36)}-\${Math.random().toString(36).slice(2, 7)}\`;
    set((s) => ({ ui: { ...s.ui, toasts: [...s.ui.toasts.slice(-4), { id, tone, textKey, text, params }] } }));
    setTimeout(() => {
      set((s) => ({ ui: { ...s.ui, toasts: s.ui.toasts.filter((t) => t.id !== id) } }));
    }, 3600);
  },
  dismissToast: (id) => set((s) => ({ ui: { ...s.ui, toasts: s.ui.toasts.filter((t) => t.id !== id) } })),
  addMessage: (tone, text) => set((s) => ({ ui: { ...s.ui, messages: [...s.ui.messages.slice(-99), { id: \`msglog:\${Date.now().toString(36)}-\${Math.random().toString(36).slice(2, 6)}\`, at: new Date().toTimeString().slice(0, 5), tone, text }] } })),
  openConfirm: (confirm) => set((s) => ({ ui: { ...s.ui, confirm } })),
  closeConfirm: () => set((s) => ({ ui: { ...s.ui, confirm: null } })),
  setUi: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),
  setBottomTab: (tab) => set((s) => ({ ui: { ...s.ui, bottomTab: tab, bottomCollapsed: false } })),

  /* ------------------------------ navigation ------------------------------ */
  openDocument: (kind, options) => {
    const state = get();
    // The AI assistant is a global floating panel, not a document tab.
    if (kind === 'ai') {
      set((s) => ({ ui: { ...s.ui, aiOpen: true, aiCollapsed: false } }));
      return state.ui.activeTabId ?? '';
    }
    const contextId = options?.contextId;
    const tabId = options?.tabId ?? \`tab:\${kind}\${contextId ? \`:\${contextId}\` : ''}\`;
    if (state.ui.tabs.some((t) => t.id === tabId)) {
      set((s) => ({ ui: { ...s.ui, activeTabId: tabId } }));
      return tabId;
    }
    // Document-tab budget: when full, reuse the active tab unless it is the dashboard (pinned home).
    // This keeps navigation predictable instead of silently failing.
    if (state.ui.tabs.length >= 8) {
      const activeIdx = state.ui.tabs.findIndex((t) => t.id === state.ui.activeTabId);
      const victim = activeIdx >= 0 && state.ui.tabs[activeIdx].kind !== 'dashboard' ? state.ui.tabs[activeIdx] : state.ui.tabs.find((t) => t.kind !== 'dashboard' && t.id !== state.ui.activeTabId);
      if (victim) {
        const def0 = ProjectService.documentDef(kind);
        let titleKey0 = def0.titleKey;
        if (kind === 'schematic' && contextId) {
          const sheet0 = state.data.pages.find((p) => p.sheet.id === contextId)?.sheet;
          if (sheet0) titleKey0 = \`doc.sheet|\${sheet0.title}\`;
        }
        const newTab: DocumentTab = { id: tabId, kind, titleKey: titleKey0, icon: def0.icon, contextId, closable: def0.closable };
        set((s) => ({ ui: { ...s.ui, tabs: s.ui.tabs.map((t) => (t.id === victim.id ? newTab : t)), activeTabId: tabId } }));
        return tabId;
      }
      state.toast('warning', 'toast.docLimit', { n: 8 });
      return tabId;
    }
    const def = ProjectService.documentDef(kind);
    let titleKey = def.titleKey;
    if (kind === 'schematic' && contextId) {
      const sheet = state.data.pages.find((p) => p.sheet.id === contextId)?.sheet;
      if (sheet) titleKey = \`doc.sheet|\${sheet.title}\`;
    }
    const tab: DocumentTab = { id: tabId, kind, titleKey, icon: def.icon, contextId, closable: def.closable };
    set((s) => ({ ui: { ...s.ui, tabs: [...s.ui.tabs, tab], activeTabId: tabId } }));
    return tabId;
  },
  closeDocument: (tabId) => {
    set((s) => {
      const tabs = s.ui.tabs.filter((t) => t.id !== tabId);
      const idx = s.ui.tabs.findIndex((t) => t.id === tabId);
      let activeTabId = s.ui.activeTabId;
      if (activeTabId === tabId) activeTabId = tabs.length ? tabs[Math.min(idx, tabs.length - 1)].id : null;
      return { ui: { ...s.ui, tabs, activeTabId } };
    });
  },
  setActiveTab: (tabId) => set((s) => ({ ui: { ...s.ui, activeTabId: tabId } })),
  switchWorkspace: (ws) => {
    const s = get();
    switch (ws) {
      case 'project':
        s.openDocument('dashboard');
        break;
      case 'schematic':
        s.openDocument('schematic', { contextId: s.ui.tabs.find((t) => t.kind === 'schematic')?.contextId ?? 'sheet:power-input' });
        break;
      case 'pcb':
        // UI-004: the PCB workspace opens the professional KiCad WebView (read-only) by default;
        // the self-drawn PCB editor stays available as a document/tab.
        s.openDocument('kicadview');
        break;
      case 'library':
        s.openDocument('library');
        break;
      case 'constraints':
        s.openDocument('rules');
        break;
      case 'verification':
        s.openDocument('drc');
        break;
      case 'workflow':
        // P1-001: real-project workflow (data / BOM / OpenPCB checks / Gerber preview / transactions)
        s.openDocument('workflow');
        break;
    }
    set((u) => ({ ui: { ...u.ui, workspace: ws } }));
  },
  selectTreeNode: (nodeId) => {
    const s = get();
    set((u) => ({ ui: { ...u.ui, treeSelectedNodeId: nodeId } }));
    const find = (nodes: DemoData['projectTree']['nodes']): (typeof nodes)[number] | undefined => {
      for (const n of nodes) {
        if (n.id === nodeId) return n;
        if (n.children) {
          const f = find(n.children);
          if (f) return f;
        }
      }
      return undefined;
    };
    const node = find(s.data.projectTree.nodes);
    if (!node) return;
    if (node.docKind) {
      if (node.docKind === 'schematic' && node.docContextId) {
        s.openDocument('schematic', { contextId: node.docContextId });
        s.setSchematicPage(node.docContextId);
      } else {
        s.openDocument(node.docKind);
      }
    }
    if (node.focus) s.focusObject(node.focus.type as NonNullable<UiState['inspectorFocus']>['type'], node.focus.id);
  },
  toggleTreeExpanded: (nodeId) =>
    set((s) => ({ ui: { ...s.ui, treeExpanded: s.ui.treeExpanded.includes(nodeId) ? s.ui.treeExpanded.filter((x) => x !== nodeId) : [...s.ui.treeExpanded, nodeId] } })),
  setTreeSearch: (q) => set((s) => ({ ui: { ...s.ui, treeSearch: q } })),
  focusObject: (type, id) => {
    const s = get();
    const patch: Partial<UiState> = { inspectorFocus: { type, id } };
    if (type === 'net' && id) {
      patch.selection = { type: 'net', ids: [id] };
      patch.pcb = { ...s.ui.pcb, activeNetId: id, routeNetId: s.ui.pcb.tool === 'route' ? id : s.ui.pcb.routeNetId };
    } else if (type === 'footprint' && id) {
      patch.selection = { type: 'footprint', ids: [id] };
    } else if (type === 'rule' && id) {
      patch.selection = { type: 'rule', ids: [id] };
    } else if (type === 'issue' && id) {
      patch.selection = { type: 'issue', ids: [id] };
      patch.drcSelectedIssueId = id;
    } else if (type === 'proposal' && id) {
      patch.selection = { type: 'proposal', ids: [id] };
      patch.selectedProposalId = id;
    } else if (type === 'doc' && id) {
      const map: Record<string, DocumentKind> = { symbols: 'library', footprints: 'library', components: 'library', bom: 'reports' };
      if (map[id]) s.openDocument(map[id]);
    } else if (type === 'board') {
      s.openDocument('pcb');
    } else if (type === 'layer') {
      s.openDocument('layerstack');
    } else if (type === 'rule') {
      s.openDocument('rules');
    } else if (type === 'sheet' && id) {
      s.openDocument('schematic', { contextId: id });
    } else if (type === 'project') {
      s.openDocument('dashboard');
    }
    set((u) => ({ ui: { ...u.ui, ...patch } }));
  },

  /* ------------------------------ selection ------------------------------ */
  select: (sel) => set((s) => ({ ui: { ...s.ui, selection: sel, inspectorFocus: sel ? focusFromSelection(sel) : s.ui.inspectorFocus } })),
  toggleSelection: (type, id) =>
    set((s) => {
      const cur = s.ui.selection;
      if (!cur || cur.type !== type) {
        const next: Selection = { type, ids: [id] };
        return { ui: { ...s.ui, selection: next, inspectorFocus: focusFromSelection(next) } };
      }
      const ids = cur.ids.includes(id) ? cur.ids.filter((x) => x !== id) : [...cur.ids, id];
      const next: Selection | null = ids.length ? { type, ids } : null;
      return { ui: { ...s.ui, selection: next, inspectorFocus: next ? focusFromSelection(next) : s.ui.inspectorFocus } };
    }),
  clearSelection: () => set((s) => ({ ui: { ...s.ui, selection: null } })),

  /* ------------------------------ pcb ------------------------------ */
  setPcbTool: (tool) =>
    set((s) => {
      const pcb: PcbUi = { ...s.ui.pcb, tool, hoverId: null };
      if (tool === 'route') {
        pcb.routeNetId = s.ui.pcb.activeNetId ?? s.ui.pcb.routeNetId;
        pcb.routeLayer = s.ui.pcb.activeLayer;
        pcb.routePoints = [];
        pcb.routeSegmentsPlaced = 0;
      }
      if (tool !== 'measure') {
        pcb.measureStart = null;
        pcb.measureEnd = null;
      }
      return { ui: { ...s.ui, pcb } };
    }),
  setActiveLayer: (layer) =>
    set((s) => {
      const board = { ...s.data.board, activeLayer: layer };
      const pcb: PcbUi = { ...s.ui.pcb, activeLayer: layer, routeLayer: s.ui.pcb.tool === 'route' ? layer : s.ui.pcb.routeLayer };
      return { data: { ...s.data, board }, ui: { ...s.ui, pcb, dirty: true } };
    }),
  setActiveNet: (netId) =>
    set((s) => {
      const pcb: PcbUi = { ...s.ui.pcb, activeNetId: netId, routeNetId: s.ui.pcb.tool === 'route' ? netId ?? s.ui.pcb.routeNetId : s.ui.pcb.routeNetId };
      const patch: Partial<UiState> = { pcb };
      if (netId) {
        patch.selection = { type: 'net', ids: [netId] };
        patch.inspectorFocus = { type: 'net', id: netId };
      }
      return { ui: { ...s.ui, ...patch } };
    }),
  setPcbView: (patch) => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, ...patch } } })),
  fitPcb: () => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, zoom: 1, panX: 0, panY: 0 } } })),
  togglePcbLayer: (layerId) =>
    set((s) => {
      const board = { ...s.data.board, layers: s.data.board.layers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)) };
      return { data: { ...s.data, board }, ui: { ...s.ui, dirty: true } };
    }),
  setPcbFilter: (key, value) => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, filter: { ...s.ui.pcb.filter, [key]: value } } } })),
  setRatsnest: (visible) => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, ratsnestVisible: visible } } })),
  setGridVisible: (visible) => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, gridVisible: visible } } })),
  setCursorMm: (pos) => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, cursorMm: pos } } })),
  setHover: (id) => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, hoverId: id } } })),

  moveFootprint: (id, x, y, label) => {
    const s = get();
    const fp = s.data.board.footprints.find((f) => f.id === id);
    if (!fp) return;
    const dx = x - fp.x;
    const dy = y - fp.y;
    const footprints = s.data.board.footprints.map((f) => (f.id === id ? { ...f, x, y, pads: f.pads.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) } : f));
    const board = { ...s.data.board, footprints };
    const history = [histEntry('move', 'pcb', label), ...s.data.history];
    set(commitUndoable(s, label, { board, history }));
  },
  rotateFootprint: (id) => {
    const s = get();
    const fp = s.data.board.footprints.find((f) => f.id === id);
    if (!fp) return;
    const nextRot = ((fp.rotation + 90) % 360) as 0 | 90 | 180 | 270;
    const footprints = s.data.board.footprints.map((f) => {
      if (f.id !== id) return f;
      const cos = nextRot === 0 ? 1 : nextRot === 180 ? -1 : 0;
      const sin = nextRot === 90 ? 1 : nextRot === 270 ? -1 : 0;
      const prevCos = f.rotation === 0 ? 1 : f.rotation === 180 ? -1 : 0;
      const prevSin = f.rotation === 90 ? 1 : f.rotation === 270 ? -1 : 0;
      const pads = f.pads.map((p) => {
        const lx = p.x - f.x;
        const ly = p.y - f.y;
        // undo previous rotation, apply new rotation (rotation around footprint centre)
        const origX = lx * prevCos + ly * prevSin;
        const origY = -lx * prevSin + ly * prevCos;
        const nx = origX * cos - origY * sin;
        const ny = origX * sin + origY * cos;
        const swap = nextRot === 90 || nextRot === 270;
        return { ...p, x: f.x + nx, y: f.y + ny, width: swap ? p.height : p.width, height: swap ? p.width : p.height, rotation: (p.rotation ?? 0) + 90 };
      });
      return { ...f, rotation: nextRot, pads };
    });
    const board = { ...s.data.board, footprints };
    const history = [histEntry('move', 'pcb', \`Rotated \${fp.reference} to \${nextRot}° (demo)\`), ...s.data.history];
    set(commitUndoable(s, \`Rotate \${fp.reference}\`, { board, history }));
  },
  deleteObjects: (ids) => {
    const s = get();
    if (!ids.length) {
      s.toast('info', 'pcb.delete.needSelect');
      return;
    }
    const del = new Set(ids);
    const board = {
      ...s.data.board,
      footprints: s.data.board.footprints.filter((f) => !del.has(f.id)),
      tracks: s.data.board.tracks.filter((t) => !del.has(t.id)),
      vias: s.data.board.vias.filter((v) => !del.has(v.id)),
      zones: s.data.board.zones.filter((z) => !del.has(z.id)),
    };
    const history = [histEntry('delete', 'pcb', \`Deleted \${ids.length} demo object(s)\`), ...s.data.history];
    set(commitUndoable(s, \`Delete \${ids.length} object(s)\`, { board, history }, { selection: null }));
    s.toast('success', 'pcb.delete.done', { n: ids.length });
  },
  addRouteSegment: (x1, y1, x2, y2, layer, netId, widthMm) => {
    const s = get();
    const id = \`trk:demo-\${Date.now().toString(36)}-\${Math.random().toString(36).slice(2, 5)}\`;
    const track: DemoData['board']['tracks'][number] = {
      id,
      name: \`Track \${s.data.board.tracks.length + 1}\`,
      layer,
      netId,
      width: mm(widthMm),
      x1: mm(x1),
      y1: mm(y1),
      x2: mm(x2),
      y2: mm(y2),
      demo: 'demo',
    };
    const board = { ...s.data.board, tracks: [...s.data.board.tracks, track] };
    const history = [histEntry('move', 'pcb', \`Simulated route segment on \${layer} (demo)\`), ...s.data.history];
    set(commitUndoable(s, 'Route segment', { board, history }));
    return id;
  },
  addVia: (x, y, layer, netId) => {
    const s = get();
    const id = \`via:demo-\${Date.now().toString(36)}-\${Math.random().toString(36).slice(2, 5)}\`;
    const via: DemoData['board']['vias'][number] = {
      id,
      name: \`Via \${s.data.board.vias.length + 1}\`,
      netId,
      x: mm(x),
      y: mm(y),
      diameter: mm(0.7),
      drill: mm(0.35),
      type: 'through',
      layers: ['F.Cu', 'B.Cu'],
      demo: 'demo',
    };
    const board = { ...s.data.board, vias: [...s.data.board.vias, via] };
    const history = [histEntry('move', 'pcb', \`Placed demo via on \${layer}\`), ...s.data.history];
    set(commitUndoable(s, 'Place via', { board, history }));
    return id;
  },
  addZone: (x, y, layer, netId) => {
    const s = get();
    const id = \`zone:demo-\${Date.now().toString(36)}-\${Math.random().toString(36).slice(2, 5)}\`;
    const half = 5;
    const zone: DemoData['board']['zones'][number] = {
      id,
      name: \`Demo Zone \${s.data.board.zones.length + 1}\`,
      layer,
      netId,
      priority: 1,
      fill: 'solid',
      clearance: mm(0.3),
      minThickness: mm(0.2),
      outline: [
        { x: mm(x - half), y: mm(y - half) },
        { x: mm(x + half), y: mm(y - half) },
        { x: mm(x + half), y: mm(y + half) },
        { x: mm(x - half), y: mm(y + half) },
      ],
      filled: true,
      thermalRelief: true,
      demo: 'demo',
    };
    const board = { ...s.data.board, zones: [...s.data.board.zones, zone] };
    const history = [histEntry('move', 'pcb', \`Placed demo zone on \${layer}\`), ...s.data.history];
    set(commitUndoable(s, 'Place zone', { board, history }));
    return id;
  },
  setRouteState: (patch) => set((s) => ({ ui: { ...s.ui, pcb: { ...s.ui.pcb, ...patch } } })),

  /* ------------------------------ schematic ------------------------------ */
  setSchematicTool: (tool) => set((s) => ({ ui: { ...s.ui, schematic: { ...s.ui.schematic, tool } } })),
  setSchematicPage: (pageId) => {
    const s = get();
    if (!s.data.pages.some((p) => p.sheet.id === pageId)) return;
    set((u) => ({ ui: { ...u.ui, schematic: { ...u.ui.schematic, pageId, zoom: 1, panX: 0, panY: 0 } } }));
  },
  setSchematicView: (patch) => set((s) => ({ ui: { ...s.ui, schematic: { ...s.ui.schematic, ...patch } } })),
  fitSchematic: () => set((s) => ({ ui: { ...s.ui, schematic: { ...s.ui.schematic, zoom: 1, panX: 0, panY: 0 } } })),
  setSchematicGrid: (v) => set((s) => ({ ui: { ...s.ui, schematic: { ...s.ui.schematic, gridVisible: v } } })),
  highlightSchematicNet: (netId) => set((s) => ({ ui: { ...s.ui, schematic: { ...s.ui.schematic, highlightedNetId: netId } } })),
  moveSymbolInstance: (id, x, y) => {
    const s = get();
    const page = s.data.pages.find((p) => p.instances.some((i) => i.id === id));
    const inst = page?.instances.find((i) => i.id === id);
    if (!page || !inst) return;
    const pages = s.data.pages.map((p) => (p.sheet.id === page.sheet.id ? { ...p, instances: p.instances.map((i) => (i.id === id ? { ...i, x, y } : i)) } : p));
    set(commitUndoable(s, \`Move \${inst.reference}\`, { pages }));
  },
  addSchematicComponent: (libraryComponentId, sheetId) => {
    const s = get();
    const comp = s.data.library.components.find((c) => c.id === libraryComponentId);
    const page = s.data.pages.find((p) => p.sheet.id === sheetId);
    if (!comp || !page) return null;
    const prefixMap: Record<string, string> = {
      'sym:ic': 'U',
      'sym:mosfet-n': 'Q',
      'sym:inductor': 'L',
      'sym:diode': 'D',
      'sym:resistor': 'R',
      'sym:capacitor': 'C',
    };
    const prefix = comp.symbolId.startsWith('sym:conn') ? 'J' : (prefixMap[comp.symbolId] ?? 'X');
    const used = new Set(s.data.pages.flatMap((p) => p.instances.map((i) => i.reference)));
    let n = 20;
    let ref = \`\${prefix}\${n}\`;
    while (used.has(ref)) {
      n += 1;
      ref = \`\${prefix}\${n}\`;
    }
    const id = \`cmp:\${ref.toLowerCase()}-\${Date.now().toString(36)}\`;
    const fx = Math.max(20, toMm(page.frame.w) - 30);
    const fy = toMm(page.frame.h) / 2;
    const inst: DemoData['pages'][number]['instances'][number] = {
      id,
      name: ref,
      sheetId,
      symbolId: comp.symbolId,
      reference: ref,
      value: comp.value,
      x: mm(fx),
      y: mm(fy),
      rotation: 0,
      mirror: false,
      footprintId: comp.footprintId,
      properties: { Manufacturer: comp.manufacturer, MPN: comp.mpn, Note: 'Added from library in demo (unconnected)' },
      demo: 'demo',
    };
    const pages = s.data.pages.map((p) => (p.sheet.id === sheetId ? { ...p, instances: [...p.instances, inst] } : p));
    const history = [histEntry('create', 'schematic', \`Added demo component \${ref} (\${comp.value}) to \${page.sheet.title}\`), ...s.data.history];
    set(commitUndoable(s, \`Add \${ref}\`, { pages, history }, { selection: { type: 'schematic-symbol', ids: [id] }, inspectorFocus: { type: 'board' } }));
    return { ref, id };
  },
  deleteSchematicObjects: (selection) => {
    const s = get();
    if (selection.type !== 'schematic-symbol' || selection.ids.length === 0) {
      s.toast('info', 'pcb.delete.needSelect');
      return;
    }
    const pages = s.data.pages.map((p) => ({ ...p, instances: p.instances.filter((i) => !selection.ids.includes(i.id)) }));
    const history = [histEntry('delete', 'schematic', \`Deleted \${selection.ids.length} demo component(s)\`), ...s.data.history];
    set(commitUndoable(s, 'Delete schematic component', { pages, history }, { selection: null }));
  },

  /* ------------------------------ rules / stack / net classes ------------------------------ */
  updateStackLayer: (layerId, patch) => {
    const s = get();
    const layers = s.data.layerStack.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l));
    const layerStack: LayerStack = { ...s.data.layerStack, layers, demoConfig: true };
    layerStack.totalThicknessMm = +(DesignRuleService.stackTotal(layerStack) / 1000).toFixed(3);
    set(commitUndoable(s, 'Update layer stack', { layerStack }));
  },
  updateNetClass: (classId, patch) => {
    const s = get();
    const nc = s.data.netClasses.find((n) => n.id === classId);
    if (!nc) return;
    const netClasses = s.data.netClasses.map((n) => (n.id === classId ? { ...n, ...patch, demoConfig: true } : n));
    const history = [histEntry('rule', 'rule', \`Updated demo net class \${nc.name}\`), ...s.data.history];
    set(commitUndoable(s, \`Update net class \${nc.name}\`, { netClasses, history }));
    s.toast('success', 'netclass.saved', { name: nc.name });
  },
  updateRule: (ruleId, patch, historyNote) => {
    const s = get();
    const rule = s.data.rules.find((r) => r.id === ruleId);
    if (!rule) return;
    const changes: RuleChange[] = [];
    const next: DesignRule = { ...rule, ...patch };
    const now = nowIso();
    if (patch.value !== undefined && patch.value !== rule.value) changes.push({ id: \`rulechg:\${Date.now().toString(36)}-v\`, ruleId, ruleName: rule.name, field: 'value', from: rule.value, to: patch.value, at: now, by: 'Designer', note: historyNote });
    if (patch.enabled !== undefined && patch.enabled !== rule.enabled) changes.push({ id: \`rulechg:\${Date.now().toString(36)}-e\`, ruleId, ruleName: rule.name, field: 'enabled', from: rule.enabled ? 'enabled' : 'disabled', to: patch.enabled ? 'enabled' : 'disabled', at: now, by: 'Designer', note: historyNote });
    if (patch.severity !== undefined && patch.severity !== rule.severity) changes.push({ id: \`rulechg:\${Date.now().toString(36)}-s\`, ruleId, ruleName: rule.name, field: 'severity', from: rule.severity, to: patch.severity, at: now, by: 'Designer', note: historyNote });
    if (patch.priority !== undefined && patch.priority !== rule.priority) changes.push({ id: \`rulechg:\${Date.now().toString(36)}-p\`, ruleId, ruleName: rule.name, field: 'priority', from: String(rule.priority), to: String(patch.priority), at: now, by: 'Designer', note: historyNote });
    if (patch.description !== undefined && patch.description !== rule.description) changes.push({ id: \`rulechg:\${Date.now().toString(36)}-d\`, ruleId, ruleName: rule.name, field: 'description', from: rule.description, to: patch.description, at: now, by: 'Designer', note: historyNote });
    const rules = s.data.rules.map((r) => (r.id === ruleId ? next : r));
    const ruleHistory = [...changes, ...s.data.ruleHistory];
    const history = [histEntry('rule', 'rule', \`Updated demo rule: \${rule.name}\${changes[0] ? \` (\${changes[0].field}: \${changes[0].from} → \${changes[0].to})\` : ''}\`), ...s.data.history];
    set(commitUndoable(s, \`Update rule \${rule.name}\`, { rules, ruleHistory, history }));
    s.toast('success', 'rules.saved', { name: rule.name });
  },

  /* ------------------------------ drc ------------------------------ */
  setDrcFilter: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),
  selectIssue: (id) =>
    set((s) => ({
      ui: {
        ...s.ui,
        drcSelectedIssueId: id,
        selection: id ? { type: 'issue', ids: [id] } : s.ui.selection,
        inspectorFocus: id ? { type: 'issue', id } : s.ui.inspectorFocus,
      },
    })),
  runDrcSimulation: async () => {
    if (get().ui.drcRunning) return;
    set((s) => ({ ui: { ...s.ui, drcRunning: true } }));
    await delay(900);
    const s = get();
    const { run, runs } = DesignCheckService.simulateRun(s.data.drcRuns);
    const history = [histEntry('run', 'drc', \`Simulated DRC run: \${run.summary.total} issues (demo)\`, 'DRC Center'), ...s.data.history];
    set((u) => ({ data: { ...u.data, drcRuns: runs, history }, ui: { ...u.ui, drcRunning: false, dirty: true } }));
    s.toast('success', 'drc.runDone', { total: run.summary.total });
    s.addMessage('info', \`模拟 DRC 检查完成（演示）：\${run.summary.error} error / \${run.summary.warning} warning / \${run.summary.info} info\`);
  },
  setIssueStatus: (id, status) => {
    const s = get();
    const issues = s.data.issues.map((i) => (i.id === id ? { ...i, status } : i));
    set(commitUndoable(s, 'Update issue status', { issues }));
    if (status === 'acknowledged') s.toast('success', 'drc.ackDone');
    if (status === 'waived') s.toast('warning', 'drc.waivedDone');
  },

  /* ------------------------------ eco ------------------------------ */
  setEcoTab: (tab) => set((s) => ({ ui: { ...s.ui, ecoTab: tab } })),
  compareDesign: async () => {
    if (get().ui.ecoBusy) return;
    set((s) => ({ ui: { ...s.ui, ecoBusy: true } }));
    await delay(650);
    const s = get();
    const eco = DesignSyncService.compare(s.data.eco);
    set((u) => ({ data: { ...u.data, eco }, ui: { ...u.ui, ecoBusy: false } }));
    s.toast('info', 'eco.compareDone', { n: eco.changes.length });
  },
  generateEco: () => {
    const s = get();
    const eco = s.data.eco;
    if (eco.status === 'pending' || eco.status === 'approved') {
      s.toast('info', 'eco.changesFound', { n: eco.changes.length });
      return;
    }
    const next: EcoDocument = {
      ...eco,
      status: 'pending',
      updatedAt: nowIso(),
      changes: eco.changes.map((c) => ({ ...c, resolved: false })),
      summary: DesignSyncService.summarize(eco.changes, eco.mappings),
      history: [{ at: nowIso(), event: 'ECO preview generated (demo)', by: 'Design Sync' }, ...eco.history],
    };
    const history = [histEntry('sync', 'eco', \`ECO preview generated: \${next.changes.length} differences (demo)\`, 'Design Sync'), ...s.data.history];
    set(commitUndoable(s, 'Generate ECO preview', { eco: next, history }));
    s.toast('info', 'eco.changesFound', { n: next.changes.length });
  },
  approveEco: () => {
    const s = get();
    if (s.data.eco.status !== 'pending') {
      s.toast('warning', 'eco.approveFirst');
      return;
    }
    const eco: EcoDocument = {
      ...s.data.eco,
      status: 'approved',
      updatedAt: nowIso(),
      approvedAt: nowIso(),
      history: [{ at: nowIso(), event: 'ECO approved by Engineer (Demo)', by: 'Engineer' }, ...s.data.eco.history],
    };
    const history = [histEntry('approve', 'eco', 'ECO approved (demo)', 'Engineer (Demo)'), ...s.data.history];
    set(commitUndoable(s, 'Approve ECO', { eco, history }));
    s.toast('success', 'eco.approvedToast');
  },
  rejectEco: () => {
    const s = get();
    if (s.data.eco.status !== 'pending') {
      s.toast('warning', 'eco.approveFirst');
      return;
    }
    const eco: EcoDocument = {
      ...s.data.eco,
      status: 'rejected',
      updatedAt: nowIso(),
      history: [{ at: nowIso(), event: 'ECO rejected by Engineer (Demo)', by: 'Engineer' }, ...s.data.eco.history],
    };
    const history = [histEntry('reject', 'eco', 'ECO rejected (demo)', 'Engineer (Demo)'), ...s.data.history];
    set(commitUndoable(s, 'Reject ECO', { eco, history }));
    s.toast('warning', 'eco.rejectedToast');
  },
  applyEco: () => {
    const s = get();
    if (s.data.eco.status !== 'approved') {
      s.toast('warning', 'eco.reviewPending');
      return;
    }
    const eco: EcoDocument = {
      ...s.data.eco,
      status: 'applied',
      updatedAt: nowIso(),
      executedAt: nowIso(),
      changes: s.data.eco.changes.map((c) => ({ ...c, resolved: true })),
      summary: { added: 0, removed: 0, changed: 0, unmatched: 0, missingFootprint: 1 },
      history: [{ at: nowIso(), event: 'Simulated synchronization applied (demo) — no real netlist sync', by: 'Design Sync' }, ...s.data.eco.history],
    };
    const history = [histEntry('sync', 'eco', 'Simulated ECO synchronization applied (demo)', 'Design Sync'), ...s.data.history];
    set(commitUndoable(s, 'Simulate ECO sync', { eco, history }));
    s.toast('success', 'eco.appliedToast');
  },

  /* ------------------------------ ai ------------------------------ */
  setAiInput: (v) => set((s) => ({ ui: { ...s.ui, aiInput: v } })),
  toggleAiPanel: () => set((s) => ({ ui: { ...s.ui, aiOpen: !s.ui.aiOpen, aiCollapsed: false } })),
  openAiPanel: () => set((s) => ({ ui: { ...s.ui, aiOpen: true, aiCollapsed: false } })),
  closeAiPanel: () => set((s) => ({ ui: { ...s.ui, aiOpen: false } })),
  setAiPanelPos: (x, y) => set((s) => ({ ui: { ...s.ui, aiPanelX: x, aiPanelY: y } })),
  toggleAiCollapsed: () => set((s) => ({ ui: { ...s.ui, aiCollapsed: !s.ui.aiCollapsed } })),
  selectProposal: (id) =>
    set((s) => ({
      ui: {
        ...s.ui,
        selectedProposalId: id,
        selection: id ? { type: 'proposal', ids: [id] } : s.ui.selection,
        inspectorFocus: id ? { type: 'proposal', id } : s.ui.inspectorFocus,
      },
    })),
  sendAiMessage: async (text) => {
    const s = get();
    const trimmed = text.trim();
    if (!trimmed || s.ui.aiBusy) return;
    const userMsg: ChatMessage = { id: \`msg:\${Date.now().toString(36)}-u\`, role: 'user', content: trimmed, at: nowIso() };
    set((u) => ({
      ui: { ...u.ui, aiBusy: true, aiInput: '' },
      data: { ...u.data, conversation: { ...u.data.conversation, messages: [...u.data.conversation.messages, userMsg], updatedAt: nowIso() } },
    }));
    await delay(1500);
    const r = AssistantService.reply(trimmed);
    set((u) => {
      const proposals = r.proposal ? [r.proposal, ...u.data.proposals] : u.data.proposals;
      const patch: Partial<UiState> = { aiBusy: false, selectedProposalId: r.proposal ? r.proposal.id : u.ui.selectedProposalId };
      if (r.proposal) {
        patch.selection = { type: 'proposal', ids: [r.proposal.id] };
        patch.inspectorFocus = { type: 'proposal', id: r.proposal.id };
      }
      return {
        data: { ...u.data, conversation: { ...u.data.conversation, messages: [...u.data.conversation.messages, r.message], updatedAt: nowIso() }, proposals },
        ui: { ...u.ui, ...patch },
      };
    });
  },
  approveProposal: (id) => {
    const s = get();
    const p = s.data.proposals.find((x) => x.id === id);
    if (!p || p.state !== 'pending') return;
    const proposals = s.data.proposals.map((x) =>
      x.id === id
        ? { ...x, state: 'approved' as ProposalState, updatedAt: nowIso(), executionLog: [...x.executionLog, { at: nowIso(), message: 'Approved by Engineer (Demo)', kind: 'info' as const }] }
        : x,
    );
    const history = [histEntry('approve', 'ai', \`Approved proposal: \${p.title} (demo)\`, 'Engineer (Demo)'), ...s.data.history];
    set(commitUndoable(s, \`Approve proposal: \${p.title}\`, { proposals, history }));
    s.toast('success', 'ai.proposal.approvedToast');
  },
  rejectProposal: (id) => {
    const s = get();
    const p = s.data.proposals.find((x) => x.id === id);
    if (!p || p.state !== 'pending') return;
    const proposals = s.data.proposals.map((x) =>
      x.id === id
        ? {
            ...x,
            state: 'rejected' as ProposalState,
            updatedAt: nowIso(),
            resultNote: 'Rejected — no execution performed (demo).',
            executionLog: [...x.executionLog, { at: nowIso(), message: 'Rejected by Engineer (Demo)', kind: 'info' as const }],
          }
        : x,
    );
    const history = [histEntry('reject', 'ai', \`Rejected proposal: \${p.title} (demo)\`, 'Engineer (Demo)'), ...s.data.history];
    set(commitUndoable(s, \`Reject proposal: \${p.title}\`, { proposals, history }));
    s.toast('warning', 'ai.proposal.rejectedToast');
  },
  executeProposal: async (id) => {
    const s0 = get();
    const p0 = s0.data.proposals.find((x) => x.id === id);
    if (!p0 || p0.state !== 'approved') return;
    set((u) => ({ data: { ...u.data, proposals: u.data.proposals.map((x) => (x.id === id ? { ...x, state: 'executing' as ProposalState, updatedAt: nowIso() } : x)) } }));
    await delay(900);
    const s = get();
    const p = s.data.proposals.find((x) => x.id === id);
    if (!p) return;
    const steps = AssistantService.executeSteps(p);
    const result = AssistantService.simulateResult(p);
    const finalState: ProposalState = result.ok ? 'completed' : 'failed';
    const executionLog = [...p.executionLog, ...steps, { at: nowIso(), message: result.note, kind: result.ok ? ('success' as const) : ('error' as const) }];
    const proposals = s.data.proposals.map((x) => (x.id === id ? { ...x, state: finalState, updatedAt: nowIso(), executionLog, resultNote: result.note } : x));
    const history = [histEntry('run', 'ai', \`Simulated execution: \${p.title} (demo) → \${result.ok ? 'completed' : 'failed'}\`, 'AI Assistant'), ...s.data.history];
    let board: Board = s.data.board;
    let rules: DesignRule[] = s.data.rules;
    const layerStack = s.data.layerStack;
    if (result.ok) {
      for (const c of p.changes) {
        if (c.kind === 'change-rule' && c.target.startsWith('rule:') && c.target !== 'rule:clearance-highcurrent') {
          const afterVal = c.after.replace(/\s*mm\s*$/i, '').trim();
          const targetRuleId = c.target;
          rules = rules.map((r) => (r.id === targetRuleId && afterVal ? { ...r, value: afterVal } : r));
        }
        if (c.kind === 'move' && (c.target === 'C4' || c.target === 'R1')) {
          const fpId = c.target === 'C4' ? 'fpinst:C4' : 'fpinst:R1';
          const tx = c.target === 'C4' ? 33.0 : 34.5;
          const ty = c.target === 'C4' ? 9.4 : 11.0;
          const fp = board.footprints.find((f) => f.id === fpId);
          if (fp) {
            const nx = mm(tx);
            const ny = mm(ty);
            const dx = nx - fp.x;
            const dy = ny - fp.y;
            board = { ...board, footprints: board.footprints.map((f) => (f.id === fp.id ? { ...f, x: nx, y: ny, pads: f.pads.map((pd) => ({ ...pd, x: pd.x + dx, y: pd.y + dy })) } : f)) };
          }
        }
        if (c.kind === 'change-rule' && c.target === 'rule:clearance-highcurrent') {
          rules = rules.map((r) => (r.id === c.target ? { ...r, value: c.after.replace(' mm', '') } : r));
        }
      }
    }
    set((u) => ({ data: { ...u.data, proposals, board, rules, layerStack, history }, ui: { ...u.ui, dirty: true } }));
    s.toast(result.ok ? 'success' : 'error', result.ok ? 'ai.proposal.executed' : 'ai.proposal.failed', { title: p.title });
  },
  newConversation: () => {
    const s = get();
    set((u) => ({ data: { ...u.data, conversation: { ...u.data.conversation, messages: [AssistantService.welcome(u.data.conversation)], updatedAt: nowIso() } } }));
    s.toast('info', 'ai.newChat');
  },

  /* ------------------------------ library ------------------------------ */
  setLibraryTab: (tab) => set((s) => ({ ui: { ...s.ui, libraryTab: tab } })),
  setLibraryCategory: (c) => set((s) => ({ ui: { ...s.ui, libraryCategory: c } })),
  setLibrarySearch: (q) => set((s) => ({ ui: { ...s.ui, librarySearch: q } })),
  toggleLibraryFavoritesOnly: () => set((s) => ({ ui: { ...s.ui, libraryFavoritesOnly: !s.ui.libraryFavoritesOnly } })),
  toggleLibraryRecentOnly: () => set((s) => ({ ui: { ...s.ui, libraryRecentOnly: !s.ui.libraryRecentOnly } })),
  selectLibraryItem: (id) => set((s) => ({ ui: { ...s.ui, selectedLibraryId: id } })),
  toggleFavorite: (id) => {
    set((s) => ({
      data: { ...s.data, library: { ...s.data.library, components: s.data.library.components.map((c) => (c.id === id ? { ...c, favorite: !c.favorite } : c)) } },
      ui: { ...s.ui, dirty: true },
    }));
    const c = get().data.library.components.find((x) => x.id === id);
    get().toast('info', c?.favorite ? 'library.favorited' : 'library.unfavorited');
  },
  markRecentlyUsed: (id) => {
    set((s) => ({
      data: { ...s.data, library: { ...s.data.library, components: s.data.library.components.map((c) => (c.id === id ? { ...c, recentlyUsed: true } : c)) } },
      ui: { ...s.ui, dirty: true },
    }));
    get().toast('success', 'library.addedRecent');
  },

  /* ------------------------------ reports ------------------------------ */
  regenerateReport: () => {
    const s = get();
    const bom = ReportService.bom();
    const readiness = ReportService.readiness();
    const history = [histEntry('run', 'project', 'Demo report regenerated (no formal manufacturing files)', 'Report Center'), ...s.data.history];
    set((u) => ({ data: { ...u.data, bom, readiness, history }, ui: { ...u.ui, dirty: true } }));
    s.toast('success', 'reports.generated');
  },

  /* ------------------------------ project ------------------------------ */
  openProjectDialog: () => set((s) => ({ ui: { ...s.ui, projectDialogOpen: true } })),
  closeProjectDialog: () => set((s) => ({ ui: { ...s.ui, projectDialogOpen: false } })),
  createProject: (name, typeLabel) => {
    const s = get();
    const p = ProjectService.createProject(name, typeLabel);
    const recent = [p, ...s.data.recentProjects];
    set((u) => ({ data: { ...u.data, project: p, recentProjects: recent }, ui: { ...u.ui, projectDialogOpen: false, dirty: true } }));
    s.openDocument('dashboard');
    s.toast('success', 'project.created', { name });
  },
  openProjectById: (id) => {
    const s = get();
    if (id === 'project:demo') {
      s.openDocument('dashboard');
      s.toast('info', 'toast.loadedFresh');
      return;
    }
    s.toast('info', 'toast.noAction');
  },

  /* ------------------------------ history / undo ------------------------------ */
  pushHistory: (kind, category, summary) => {
    set((s) => ({ data: { ...s.data, history: [histEntry(kind, category, summary), ...s.data.history] } }));
  },
  undo: () => {
    const s = get();
    const entry = s.ui.undoStack[s.ui.undoStack.length - 1];
    if (!entry) {
      s.toast('info', 'toast.nothingToUndo');
      return;
    }
    const redoEntry: UndoEntry = { label: entry.label, data: designSnapshot(s.data), ui: latestSelection(s) };
    set((u) => ({
      data: { ...u.data, ...entry.data },
      ui: {
        ...u.ui,
        undoStack: u.ui.undoStack.slice(0, -1),
        redoStack: [...u.ui.redoStack, redoEntry],
        selection: entry.ui.selection,
        activeTabId: entry.ui.activeTabId ?? u.ui.activeTabId,
        drcSelectedIssueId: entry.ui.drcSelectedIssueId,
        selectedProposalId: entry.ui.selectedProposalId,
        ecoTab: entry.ui.ecoTab,
        dirty: true,
      },
    }));
    s.toast('info', 'toast.undo', { summary: entry.label });
  },
  redo: () => {
    const s = get();
    const entry = s.ui.redoStack[s.ui.redoStack.length - 1];
    if (!entry) {
      s.toast('info', 'toast.nothingToRedo');
      return;
    }
    const undoEntry: UndoEntry = { label: entry.label, data: designSnapshot(s.data), ui: latestSelection(s) };
    set((u) => ({
      data: { ...u.data, ...entry.data },
      ui: {
        ...u.ui,
        redoStack: u.ui.redoStack.slice(0, -1),
        undoStack: [...u.ui.undoStack, undoEntry],
        selection: entry.ui.selection,
        activeTabId: entry.ui.activeTabId ?? u.ui.activeTabId,
        drcSelectedIssueId: entry.ui.drcSelectedIssueId,
        selectedProposalId: entry.ui.selectedProposalId,
        ecoTab: entry.ui.ecoTab,
        dirty: true,
      },
    }));
    s.toast('info', 'toast.redo', { summary: entry.label });
  },

  /* ------------------------------ persistence ------------------------------ */
  saveDemoState: async () => {
    const s = get();
    if (s.ui.saving) return;
    set((u) => ({ ui: { ...u.ui, saving: true } }));
    try {
      const payload: PersistedState = {
        schemaVersion: 1,
        data: designSnapshot(s.data),
        ui: {
          locale: s.ui.locale,
          tabs: s.ui.tabs,
          activeTabId: s.ui.activeTabId,
          workspace: s.ui.workspace,
          treeExpanded: s.ui.treeExpanded,
          pcb: { activeLayer: s.ui.pcb.activeLayer, showCoords: s.ui.pcb.showCoords },
          selectedProposalId: s.ui.selectedProposalId,
        },
        savedAt: nowIso(),
      };
      const res = await saveState(payload);
      set((u) => ({ ui: { ...u.ui, saving: false, lastSavedAt: nowIso(), persisted: true, dirty: false } }));
      if (res.path) s.toast('success', 'toast.savedAtFile', { path: res.path });
      else s.toast('success', 'toast.saved');
      s.addMessage('success', \`演示状态已保存（\${res.mode}）\`);
      s.pushHistory('save', 'system', \`Saved Demo state (\${res.mode})\`);
    } catch (e) {
      set((u) => ({ ui: { ...u.ui, saving: false } }));
      s.toast('error', 'toast.saveFailed', { error: (e as Error).message });
    }
  },
  loadDemoState: async () => {
    try {
      const res = await loadState();
      if (!res.found || !res.state) {
        set((u) => ({ ui: { ...u.ui, persisted: false } }));
        return;
      }
      const payload = res.state as PersistedState;
      if (payload.schemaVersion !== 1) return;
      const fresh = buildInitialDemoData();
      const data: DemoData = { ...fresh, ...payload.data };
      const baseUi = initialUi(data);
      // The AI assistant is now a floating overlay, not a document tab. Drop any legacy 'ai'
      // tab from older persisted states; make sure the dashboard tab exists.
      const storedTabs = (payload.ui.tabs ?? []).filter((t) => t.kind !== 'ai');
      const tabs = storedTabs.length ? storedTabs : baseUi.tabs;
      const ui: UiState = {
        ...baseUi,
        locale: payload.ui.locale ?? baseUi.locale,
        tabs,
        activeTabId: payload.ui.activeTabId && tabs.some((t) => t.id === payload.ui.activeTabId) ? payload.ui.activeTabId : tabs[0]?.id ?? null,
        workspace: payload.ui.workspace ?? baseUi.workspace,
        treeExpanded: payload.ui.treeExpanded ?? baseUi.treeExpanded,
        pcb: { ...baseUi.pcb, activeLayer: payload.ui.pcb?.activeLayer ?? baseUi.pcb.activeLayer, showCoords: payload.ui.pcb?.showCoords ?? baseUi.pcb.showCoords },
        selectedProposalId: payload.ui.selectedProposalId ?? null,
        persisted: true,
        lastSavedAt: payload.savedAt ?? null,
        dirty: false,
      };
      set({ data, ui });
    } catch (e) {
      get().toast('error', 'toast.saveFailed', { error: (e as Error).message });
    }
  },
  resetDemoState: () => {
    const s = get();
    void clearState();
    const data = buildInitialDemoData();
    let ui = initialUi(data);
    ui = { ...ui, leftCollapsed: s.ui.leftCollapsed, rightCollapsed: s.ui.rightCollapsed, bottomCollapsed: s.ui.bottomCollapsed, locale: s.ui.locale };
    if (s.ui.activeTabId && ui.tabs.some((t) => t.id === s.ui.activeTabId)) ui = { ...ui, activeTabId: s.ui.activeTabId };
    set({ data, ui });
    s.toast('success', 'confirm.resetDone');
    s.addMessage('info', '演示状态已重置为初始演示数据');
  },

  /* ------------------------------ derived helpers ------------------------------ */
  resolveIssue: (id) => get().data.issues.find((i) => i.id === id),
  locateIssue: (id) => {
    const s = get();
    const issue = s.data.issues.find((i) => i.id === id);
    if (!issue) return;
    s.selectIssue(id);

    const targetFootprintId = issue.anchor.kind === 'footprint' ? issue.anchor.objectId : issue.objectIds.find((o) => o.startsWith('fpinst:'));

    // Missing-footprint / schematic-only issues open the schematic page; others open the PCB.
    if (issue.type === 'missing-footprint') {
      s.openDocument('schematic', { contextId: 'sheet:buck-converter' });
      s.setSchematicPage('sheet:buck-converter');
      s.focusObject('issue', id);
      set((u) => ({ ui: { ...u.ui, selection: { type: 'issue', ids: [id] }, schematic: { ...u.ui.schematic, highlightedComponentId: issue.anchor.objectId ?? null, highlightedNetId: null } } }));
      s.toast('info', 'drc.located', { name: issue.name });
      return;
    }

    s.openDocument('pcb');
    s.setPcbTool('inspect');
    if (issue.anchor.layer) s.setActiveLayer(issue.anchor.layer);
    if (issue.netId) s.setActiveNet(issue.netId);

    const id0 = issue.objectIds[0];
    if (id0) {
      if (targetFootprintId) {
        set((u) => ({ ui: { ...u.ui, selection: { type: 'footprint', ids: [targetFootprintId] }, inspectorFocus: { type: 'footprint', id: targetFootprintId } } }));
      } else if (id0.startsWith('trk:')) {
        set((u) => ({ ui: { ...u.ui, selection: { type: 'track', ids: [id0] } } }));
      } else if (id0.startsWith('via:')) {
        set((u) => ({ ui: { ...u.ui, selection: { type: 'via', ids: [id0] } } }));
      } else if (id0.startsWith('board:')) {
        set((u) => ({ ui: { ...u.ui, selection: { type: 'outline', ids: [id0] } } }));
      } else if (id0.startsWith('pad:')) {
        set((u) => ({ ui: { ...u.ui, selection: { type: 'pad', ids: issue.objectIds.filter((o) => o.startsWith('pad:')) } } }));
      }
    }

    if (issue.anchor.x !== undefined && issue.anchor.y !== undefined) {
      const zoom = Math.max(1.8, s.ui.pcb.zoom);
      const boardW = s.data.board.widthMm;
      const boardH = s.data.board.heightMm;
      const ax = issue.anchor.x / 1_000_000;
      const ay = issue.anchor.y / 1_000_000;
      const panX = (boardW / 2 - ax) * 12 * zoom;
      const panY = (boardH / 2 - ay) * 12 * zoom;
      set((u) => ({ ui: { ...u.ui, pcb: { ...u.ui.pcb, zoom, panX, panY } } }));
    }
    s.toast('info', 'drc.located', { name: issue.name });
  },

  setShortcutsOpen: (v) => set((s) => ({ ui: { ...s.ui, shortcutsOpen: v } })),
  setAddComponentOpen: (v) => set((s) => ({ ui: { ...s.ui, addComponentOpen: v } })),
  setViewer3dSelected: (id) => set((s) => ({ ui: { ...s.ui, viewer3dSelectedId: id } })),
}));
`);

fs.writeFileSync(new URL('../src/core/state/store.ts', import.meta.url), out.join('\n'));
console.log('store.ts generated:', out.join('\n').split('\n').length, 'lines');





