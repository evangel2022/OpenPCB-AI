// SPDX-License-Identifier: Apache-2.0
// Demo project metadata, requirements, documents, project tree and recent projects.
import type { DocumentKind, DocumentTab, Project, ProjectTreeNode } from '../model/entities';
import { buildBoard, buildFootprints, buildTracks, buildVias, nets } from './mockBoard';
import { buildSchematicPages } from './mockSchematic';

export const DEMO_NOTICE = 'Illustrative Project — Not Electrically Validated';

export function buildDemoProject(): Project {
  const board = buildBoard();
  const footprints = buildFootprints();
  const tracks = buildTracks();
  const vias = buildVias();
  const pages = buildSchematicPages();
  return {
    id: 'project:demo',
    code: 'OPC-24V-5V-3A',
    name: '24V-to-5V-3A-Demo',
    description: '24V input, 5V/3A output DC-DC power project (UI demo data only)',
    type: 'dc-dc-power',
    typeLabel: 'DC-DC Power Supply',
    status: 'ui-demo',
    demoNotice: DEMO_NOTICE,
    requirements: {
      inputVoltage: '24 V',
      outputVoltage: '5 V',
      targetCurrent: '3 A',
      topology: 'Synchronous Buck (demo)',
      projectType: 'DC-DC Power Supply',
      notes: 'Illustrative only. This project has NOT been electrically validated, simulated or manufactured.',
    },
    createdAt: '2026-12-16T10:00:00+08:00',
    updatedAt: '2026-12-16T19:32:00+08:00',
    lastOpenedAt: '2026-12-16T19:48:00+08:00',
    revision: 'r0.2-ui-demo',
    units: 'mm',
    libraryVersion: 'Demo-Lib 2026.12',
    statistics: {
      components: footprints.length,
      nets: nets.length,
      footprints: footprints.length,
      tracks: tracks.length,
      vias: vias.length,
      pages: pages.length,
      layers: board.layers.filter((l) => l.type === 'copper').length,
    },
    demo: 'demo',
  };
}

export function buildRecentProjects(): Project[] {
  const base = buildDemoProject();
  const mk = (id: string, name: string, typeLabel: string, code: string, desc: string, status: Project['status']): Project => ({
    ...base,
    id,
    name,
    code,
    typeLabel,
    description: desc,
    status,
    requirements: {
      inputVoltage: '—',
      outputVoltage: '—',
      targetCurrent: '—',
      topology: '—',
      projectType: typeLabel,
      notes: 'Illustrative concept only. Not validated.',
    },
    createdAt: '2026-12-10T09:00:00+08:00',
    updatedAt: '2026-12-14T17:20:00+08:00',
    lastOpenedAt: '2026-12-14T17:20:00+08:00',
  });
  return [
    mk('project:demo', '24V-to-5V-3A-Demo', 'DC-DC Power Supply', 'OPC-24V-5V-3A', '24V input, 5V/3A output DC-DC power project (UI demo data only)', 'ui-demo'),
    mk('project:mcu', 'MCU-Dev-Board-Demo', 'MCU Board', 'OPC-MCU-01', 'Concept placeholder project (illustrative)', 'concept'),
    mk('project:sensor', 'Sensor-Board-Demo', 'Sensor Board', 'OPC-SNS-01', 'Archived concept placeholder (illustrative)', 'archived'),
  ];
}

export interface DocDefinition {
  kind: DocumentKind;
  titleKey: string;
  icon: string;
  closable: boolean;
}

export const DOC_DEFINITIONS: Record<DocumentKind, DocDefinition> = {
  dashboard: { kind: 'dashboard', titleKey: 'doc.dashboard', icon: 'LayoutDashboard', closable: true },
  schematic: { kind: 'schematic', titleKey: 'doc.schematic', icon: 'CircuitBoard', closable: true },
  pcb: { kind: 'pcb', titleKey: 'doc.pcb', icon: 'PenTool', closable: true },
  viewer3d: { kind: 'viewer3d', titleKey: 'doc.viewer3d', icon: 'Box', closable: true },
  layerstack: { kind: 'layerstack', titleKey: 'doc.layerstack', icon: 'Layers', closable: true },
  netclasses: { kind: 'netclasses', titleKey: 'doc.netclasses', icon: 'Cable', closable: true },
  rules: { kind: 'rules', titleKey: 'doc.rules', icon: 'ListChecks', closable: true },
  library: { kind: 'library', titleKey: 'doc.library', icon: 'Library', closable: true },
  ai: { kind: 'ai', titleKey: 'doc.ai', icon: 'Sparkles', closable: true },
  drc: { kind: 'drc', titleKey: 'doc.drc', icon: 'ShieldAlert', closable: true },
  eco: { kind: 'eco', titleKey: 'doc.eco', icon: 'GitCompareArrows', closable: true },
  reports: { kind: 'reports', titleKey: 'doc.reports', icon: 'FileText', closable: true },
  manifest: { kind: 'manifest', titleKey: 'doc.manifest', icon: 'BookOpen', closable: true },
  standards: { kind: 'standards', titleKey: 'doc.standards', icon: 'BookOpen', closable: true },
  history: { kind: 'history', titleKey: 'doc.history', icon: 'History', closable: true },
  project: { kind: 'project', titleKey: 'doc.project', icon: 'FolderOpen', closable: true },
  kicadview: { kind: 'kicadview', titleKey: 'doc.kicadview', icon: 'Scan', closable: true },
  workflow: { kind: 'workflow', titleKey: 'doc.workflow', icon: 'Workflow', closable: true },
};

export function buildInitialDocuments(): DocumentTab[] {
  const mk = (kind: DocumentKind, contextId?: string): DocumentTab => ({
    id: `tab:${kind}${contextId ? `:${contextId}` : ''}`,
    kind,
    titleKey: DOC_DEFINITIONS[kind].titleKey,
    icon: DOC_DEFINITIONS[kind].icon,
    contextId,
    closable: DOC_DEFINITIONS[kind].closable,
  });
  // UI-004: the professional KiCad WebView view is opened alongside the workbench; the
  // self-drawn PCB editor remains available as a tab / via the tree and the Pro View toggle.
  return [mk('dashboard'), mk('kicadview'), mk('schematic', 'sheet:power-input'), mk('schematic', 'sheet:buck-converter'), mk('pcb')];
}

export function buildProjectTree(): ProjectTreeNode[] {
  return [
    {
      id: 'tree:project',
      labelKey: 'tree.project',
      label: '24V-to-5V-3A-Demo',
      icon: 'FolderOpen',
      docKind: 'dashboard',
      focus: { type: 'project' },
      children: [
        {
          id: 'tree:schematic',
          labelKey: 'tree.schematic',
          icon: 'CircuitBoard',
          docKind: 'schematic',
          children: [
            { id: 'tree:sheet:power-input', labelKey: 'sch.pagePowerInput', icon: 'FileCircuit', docKind: 'schematic', docContextId: 'sheet:power-input', focus: { type: 'sheet', id: 'sheet:power-input' } },
            { id: 'tree:sheet:buck-converter', labelKey: 'sch.pageBuckConverter', icon: 'FileCircuit', docKind: 'schematic', docContextId: 'sheet:buck-converter', focus: { type: 'sheet', id: 'sheet:buck-converter' } },
          ],
        },
        {
          id: 'tree:pcb',
          labelKey: 'tree.pcb',
          icon: 'PenTool',
          docKind: 'pcb',
          children: [
            { id: 'tree:board', labelKey: 'tree.board', icon: 'Cpu', docKind: 'pcb', focus: { type: 'board' } },
            { id: 'tree:nets', labelKey: 'tree.nets', icon: 'Cable', docKind: 'pcb', focus: { type: 'board' } },
            { id: 'tree:footprints', labelKey: 'tree.footprints', icon: 'Boxes', docKind: 'pcb', focus: { type: 'board' } },
            { id: 'tree:layers', labelKey: 'tree.layers', icon: 'Layers', docKind: 'layerstack', focus: { type: 'layer' } },
            { id: 'tree:kicadview', labelKey: 'tree.kicadview', icon: 'Scan', docKind: 'kicadview', focus: { type: 'doc', id: 'kicadview' } },
          ],
        },
        {
          id: 'tree:libraries',
          labelKey: 'tree.libraries',
          icon: 'Library',
          docKind: 'library',
          children: [
            { id: 'tree:symbols', labelKey: 'tree.symbols', icon: 'Shapes', docKind: 'library', focus: { type: 'doc', id: 'symbols' } },
            { id: 'tree:footprint-lib', labelKey: 'tree.footprintLibrary', icon: 'SquareDashed', docKind: 'library', focus: { type: 'doc', id: 'footprints' } },
            { id: 'tree:components', labelKey: 'tree.components', icon: 'Package', docKind: 'library', focus: { type: 'doc', id: 'components' } },
          ],
        },
        { id: 'tree:rules', labelKey: 'tree.designRules', icon: 'ListChecks', docKind: 'rules', focus: { type: 'rule' }, badge: '18', badgeTone: 'info' },
        { id: 'tree:drc', labelKey: 'tree.drc', icon: 'ShieldAlert', docKind: 'drc', badge: '10', badgeTone: 'error' },
        { id: 'tree:eco', labelKey: 'tree.eco', icon: 'GitCompareArrows', docKind: 'eco', badge: '4', badgeTone: 'warning' },
        { id: 'tree:bom', labelKey: 'tree.bom', icon: 'FileSpreadsheet', docKind: 'reports', focus: { type: 'doc', id: 'bom' } },
        { id: 'tree:reports', labelKey: 'tree.reports', icon: 'FileText', docKind: 'reports' },
        { id: 'tree:standards', labelKey: 'manifest.standards', icon: 'BookOpen', docKind: 'manifest' },
        { id: 'tree:history', labelKey: 'tree.history', icon: 'History', docKind: 'history' },
      ],
    },
  ];
}

export const DEFAULT_EXPANDED_TREE = ['tree:project', 'tree:schematic', 'tree:pcb', 'tree:libraries'];
