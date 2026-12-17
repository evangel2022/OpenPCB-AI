// SPDX-License-Identifier: Apache-2.0
// OpenPCB AI — Unified Engineering Data Model (UI Demo)
//
// One coherent model shared by all UI regions: Project -> Schematic / PCB / Libraries /
// DesignRules / ECO / BOM / DRCIssues / History.
//
// IMPORTANT: All objects are ILLUSTRATIVE DEMO DATA. No electrical validation is implied.
// This layer intentionally contains no EDA computation — mock services only.

import type { Id } from './ids';
import type { Point, Rect } from './geometry';

export type Locale = 'zh-CN' | 'en';
export type DemoFlag = 'demo';

export interface EntityBase {
  id: Id;
  name: string;
  /** Marks illustrative data used in the UI Demo. */
  demo?: DemoFlag;
}

/* ----------------------------------------------------------------------------
 * Project & Documents
 * -------------------------------------------------------------------------- */

export type ProjectStatus = 'ui-demo' | 'concept' | 'archived';
export type ProjectType = 'dc-dc-power' | 'mcu-board' | 'sensor-board' | 'other';

export interface ProjectRequirements {
  inputVoltage: string;
  outputVoltage: string;
  targetCurrent: string;
  topology: string;
  projectType: string;
  notes?: string;
}

export interface Project extends EntityBase {
  code: string;
  description: string;
  type: ProjectType;
  typeLabel: string;
  status: ProjectStatus;
  demoNotice: string; // "Illustrative Project — Not Electrically Validated"
  requirements: ProjectRequirements;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string;
  revision: string;
  units: 'mm' | 'mil';
  libraryVersion: string;
  statistics: {
    components: number;
    nets: number;
    footprints: number;
    tracks: number;
    vias: number;
    pages: number;
    layers: number;
  };
}

export type DocumentKind =
  | 'dashboard'
  | 'schematic'
  | 'pcb'
  | 'viewer3d'
  | 'layerstack'
  | 'netclasses'
  | 'rules'
  | 'library'
  | 'ai'
  | 'drc'
  | 'eco'
  | 'reports'
  | 'manifest'
  | 'standards'
  | 'kicadview'
  | 'history'
  | 'workflow'
  | 'project';

export interface DocumentTab {
  id: Id;
  kind: DocumentKind;
  titleKey: string;
  icon: string;
  /** For schematic pages: the sheet id. For pcb/library/etc: optional context id. */
  contextId?: Id;
  closable: boolean;
  dirty?: boolean;
}

export type WorkspaceKind = 'project' | 'schematic' | 'pcb' | 'library' | 'constraints' | 'verification' | 'workflow';

export interface Workspace {
  id: WorkspaceKind;
  titleKey: string;
  icon: string;
  defaultDoc: DocumentKind;
}

/* ----------------------------------------------------------------------------
 * Schematic
 * -------------------------------------------------------------------------- */

export interface SchematicSheet extends EntityBase {
  projectId: Id;
  title: string;
  index: number;
  /** Symbol instances on this sheet. */
  componentIds: Id[];
}

export type PinElectricalType = 'input' | 'output' | 'bidirectional' | 'power' | 'passive' | 'open_collector';

export interface Pin {
  id: Id;
  number: string;
  name: string;
  x: number; // relative to symbol origin, nm
  y: number;
  length: number; // nm
  orientation: 'left' | 'right' | 'top' | 'bottom';
  electricalType: PinElectricalType;
}

export type SymbolShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; fill?: boolean }
  | { kind: 'polyline'; points: Array<{ x: number; y: number }>; close?: boolean; fill?: boolean }
  | { kind: 'circle'; x: number; y: number; r: number; fill?: boolean }
  | { kind: 'arc'; x: number; y: number; r: number; start: number; end: number };

export interface Symbol extends EntityBase {
  libraryId: Id;
  referencePrefix: string;
  description: string;
  pins: Pin[];
  shapes: SymbolShape[];
  keywords: string[];
  /** Default footprint association by name. */
  defaultFootprintId?: Id;
}

export interface SymbolInstance extends EntityBase {
  sheetId: Id;
  symbolId: Id;
  reference: string;
  value: string;
  /** Placement on the schematic sheet in nm. */
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  mirror: boolean;
  footprintId?: Id;
  properties: Record<string, string>;
  /** When placed outside sheet bounds, a simulated annotation marker can be shown. */
  annotations?: Array<{ kind: 'warning' | 'info'; message: string }>;
}

export interface SchematicWire extends EntityBase {
  sheetId: Id;
  /** Net ID this electrical wire belongs to. Null for graphically-only segments. */
  netId?: Id;
  kind: 'electrical' | 'graphic';
  points: Point[];
}

export interface NetLabel extends EntityBase {
  sheetId: Id;
  netId: Id;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  kind: 'local' | 'global' | 'hierarchical';
}

export interface SchematicPowerSymbol extends EntityBase {
  sheetId: Id;
  kind: 'gnd' | 'vcc' | 'power-flag';
  label: string;
  netId?: Id;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface SchematicPage {
  sheet: SchematicSheet;
  instances: SymbolInstance[];
  wires: SchematicWire[];
  labels: NetLabel[];
  powerSymbols: SchematicPowerSymbol[];
  /** Sheet drawing bounds in nm. */
  frame: Rect;
}

/* ----------------------------------------------------------------------------
 * Nets
 * -------------------------------------------------------------------------- */

export type NetClassId = Id;

export interface Net extends EntityBase {
  classId: NetClassId;
  color: string;
  description?: string;
  /** Whether the net is fully routed on the board (demo state). */
  routed: boolean;
  unconnectedCount: number;
  lengthMm?: number;
  /** Highlight/selection helper. */
  isPower?: boolean;
  voltage?: string;
}

export interface NetClass extends EntityBase {
  color: string;
  trackWidthMm: number;
  clearanceMm: number;
  viaDiameterMm: number;
  viaDrillMm: number;
  netIds: Id[];
  description: string;
  demoConfig: boolean; // Demo Configuration label
}

/* ----------------------------------------------------------------------------
 * PCB
 * -------------------------------------------------------------------------- */

export type LayerId =
  | 'F.Cu'
  | 'B.Cu'
  | 'In1.Cu'
  | 'In2.Cu'
  | 'F.Silkscreen'
  | 'B.Silkscreen'
  | 'F.Mask'
  | 'B.Mask'
  | 'Edge.Cuts'
  | 'Drill'
  | 'Dwgs.User'
  | 'Cmts.User';

export type LayerType = 'copper' | 'silkscreen' | 'solder-mask' | 'edge' | 'drill' | 'user';

export interface BoardLayer {
  id: LayerId;
  index: number;
  name: string;
  type: LayerType;
  typeLabel: string;
  color: string;
  visible: boolean;
  locked?: boolean;
  order: number; // stack order for copper layers
  thicknessUm?: number; // copper thickness
  dielectricBelowUm?: number;
  material?: string;
  description: string;
}

export type PadShape = 'rect' | 'roundrect' | 'circle' | 'oval';
export type PadType = 'smd' | 'thru_hole' | 'np_thru_hole';
export type PadLayerSet = 'F.Cu' | 'B.Cu' | '*.Cu';

export interface Pad {
  id: Id;
  footprintId: Id;
  number: string;
  /** Pad center relative to footprint origin, nm. */
  x: number;
  y: number;
  width: number;
  height: number;
  shape: PadShape;
  shapeRadius?: number; // for roundrect, nm
  type: PadType;
  layers: PadLayerSet;
  drill?: number;
  netId?: Id;
  rotation?: number;
  /** Optional label override, e.g. "EP" for exposed pad. */
  label?: string;
}

export interface Footprint extends EntityBase {
  libraryId: Id;
  reference: string;
  value: string;
  /** Footprint instance placement on board, nm. */
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  side: 'top' | 'bottom';
  pads: Pad[];
  courtyard: Rect; // relative to origin
  silkscreen: SilkscreenShape[];
  /** Height approximation for 3D demo shapes (mm). */
  heightMm: number;
  /** Whether the footprint has been associated from the schematic. */
  linked: boolean;
  /** Link back to the schematic symbol instance. */
  componentId?: Id;
  annotations?: Array<{ kind: 'warning' | 'info'; message: string }>;
}

export type SilkscreenShape =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'circle'; x: number; y: number; r: number };

export interface Track extends EntityBase {
  layer: LayerId;
  netId: Id;
  width: number; // nm
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Optional arc bulge for future arc tracks (unused in UI demo). */
  arc?: boolean;
}

export interface Via extends EntityBase {
  netId: Id;
  x: number;
  y: number;
  diameter: number; // nm
  drill: number; // nm
  type: 'through' | 'blind' | 'buried';
  layers: [LayerId, LayerId];
}

export interface Zone extends EntityName {
  layer: LayerId;
  netId: Id;
  priority: number;
  fill: 'solid' | 'hatched';
  clearance: number;
  minThickness: number;
  /** Polygon outline in nm. */
  outline: Point[];
  keepout?: boolean;
  /** Whether this zone is currently "filled" in demo state. */
  filled: boolean;
  thermalRelief?: boolean;
}

interface EntityName {
  id: Id;
  name: string;
  demo?: DemoFlag;
}

export interface BoardOutline {
  /** Polygon points in nm (must be closed by the renderer). */
  points: Point[];
  cornerRadiusMm: number;
}

export interface Board extends EntityBase {
  projectId: Id;
  widthMm: number;
  heightMm: number;
  outline: BoardOutline;
  origin: Point;
  gridMm: number;
  layers: BoardLayer[];
  footprints: Footprint[];
  tracks: Track[];
  vias: Via[];
  zones: Zone[];
  activeLayer: LayerId;
  edgeClearanceMm: number;
  thicknessMm: number;
}

/* ----------------------------------------------------------------------------
 * Design Rules
 * -------------------------------------------------------------------------- */

export type RuleCategory = 'clearance' | 'track' | 'via' | 'mask' | 'copper' | 'differential' | 'netclass';
export type RuleSeverity = 'error' | 'warning' | 'info';
export type RuleScope = 'board' | 'netclass' | 'net' | 'layer' | 'area';

export interface DesignRule extends EntityBase {
  category: RuleCategory;
  categoryLabel: string;
  description: string;
  /** Constraint value as displayed string (e.g. "0.20 mm"). */
  value: string;
  minValue?: string;
  maxValue?: string;
  unit: string;
  scope: RuleScope;
  scopeLabel: string;
  priority: number;
  enabled: boolean;
  severity: RuleSeverity;
  /** Which net classes / nets this rule applies to. */
  appliesTo: string[];
  standards: string[]; // standard IDs referenced
  demoConfig: boolean;
  conflictsWith?: Id[];
  notes?: string;
}

export interface RuleChange {
  id: Id;
  ruleId: Id;
  ruleName: string;
  field: string;
  from: string;
  to: string;
  at: string;
  by: string;
  note?: string;
}

export interface StackLayer extends EntityBase {
  order: number;
  layerId: LayerId;
  name: string;
  type: 'copper' | 'dielectric' | 'silkscreen' | 'mask' | 'edge' | 'other';
  typeLabel: string;
  copperThicknessUm?: number;
  dielectricThicknessUm?: number;
  material?: string;
  color: string;
}

export interface LayerStack {
  layers: StackLayer[];
  totalThicknessMm: number;
  boardThicknessMm: number;
  surfaceFinish: string;
  demoConfig: boolean;
}

/* ----------------------------------------------------------------------------
 * DRC issues
 * -------------------------------------------------------------------------- */

export type DrcSeverity = 'error' | 'warning' | 'info';
export type DrcIssueType =
  | 'unconnected-net'
  | 'clearance'
  | 'track-width'
  | 'board-outline'
  | 'component-overlap'
  | 'missing-footprint'
  | 'annular-ring'
  | 'copper-to-edge'
  | 'diff-pair';

export interface DrcAnchor {
  kind: 'footprint' | 'track' | 'via' | 'pad' | 'zone' | 'outline' | 'point';
  objectId?: Id;
  x?: number;
  y?: number;
  layer?: LayerId;
}

export interface DesignRuleIssue extends EntityBase {
  type: DrcIssueType;
  typeLabel: string;
  severity: DrcSeverity;
  title: string;
  description: string;
  ruleId?: Id;
  ruleName?: string;
  netId?: Id;
  netName?: string;
  layerId?: LayerId;
  anchor: DrcAnchor;
  /** Objects affected for "locate" and highlight. */
  objectIds: Id[];
  status: 'open' | 'acknowledged' | 'fixed' | 'waived';
  detectedAt: string;
  runId: Id;
  suggestion?: string;
}

export interface DrcRun {
  id: Id;
  startedAt: string;
  durationMs: number;
  state: 'completed' | 'running' | 'failed';
  summary: { error: number; warning: number; info: number; total: number };
  demo: DemoFlag;
}

/* ----------------------------------------------------------------------------
 * ECO (Schematic <-> PCB synchronization)
 * -------------------------------------------------------------------------- */

export type EcoStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'applied';
export type EcoChangeKind =
  | 'component-added'
  | 'component-removed'
  | 'component-value-changed'
  | 'net-added'
  | 'net-removed'
  | 'net-changed'
  | 'footprint-missing'
  | 'missing-footprint'
  | 'unmatched-component'
  | 'pin-pad-mismatch';

export interface EcoChange {
  id: Id;
  kind: EcoChangeKind;
  title: string;
  description: string;
  side: 'schematic' | 'pcb' | 'both';
  componentId?: Id;
  netId?: Id;
  targetFootprintId?: Id;
  from?: string;
  to?: string;
  severity: 'error' | 'warning' | 'info';
  resolved: boolean;
}

export interface PinPadMapping {
  pinNumber: string;
  pinName: string;
  padNumber: string;
  padId?: Id;
  matched: boolean;
}

export interface ComponentMapping {
  componentId: Id;
  reference: string;
  value: string;
  schematicSymbolId?: Id;
  footprintId?: Id;
  footprintRef?: string;
  matched: boolean;
  issue?: string;
  pinPad?: PinPadMapping[];
}

export interface EcoDocument extends EntityName {
  projectId: Id;
  status: EcoStatus;
  createdAt: string;
  updatedAt: string;
  changes: EcoChange[];
  mappings: ComponentMapping[];
  netDiff: Array<{ netName: string; schematicOnly: boolean; pcbOnly: boolean; change?: string }>;
  summary: { added: number; removed: number; changed: number; unmatched: number; missingFootprint: number };
  approvedAt?: string;
  executedAt?: string;
  history: Array<{ at: string; event: string; by: string }>;
}

/* ----------------------------------------------------------------------------
 * AI Assistant
 * -------------------------------------------------------------------------- */

export type ProposalState = 'draft' | 'pending' | 'approved' | 'rejected' | 'executing' | 'completed' | 'failed';

export interface ProposalImpact {
  objectIds: Id[];
  objectLabels: string[];
  netIds: Id[];
  netLabels: string[];
  risks: Array<{ level: 'low' | 'medium' | 'high'; text: string }>;
}

export interface ProposalChange {
  id: Id;
  kind: 'move' | 'resize' | 'set-attribute' | 'add' | 'remove' | 'rename' | 'change-rule' | 'set-value';
  target: string;
  description: string;
  before: string;
  after: string;
}

export interface AiProposal extends EntityName {
  state: ProposalState;
  title: string;
  summary: string;
  rationale: string;
  changes: ProposalChange[];
  impact: ProposalImpact;
  createdAt: string;
  updatedAt: string;
  executionLog: Array<{ at: string; message: string; kind: 'info' | 'success' | 'error' }>;
  resultNote?: string;
  demo: DemoFlag;
}

export interface ToolCallRecord {
  id: Id;
  name: string;
  displayName: string;
  state: 'running' | 'done' | 'failed';
  durationMs: number;
  summary: string;
  output?: string;
  demo: DemoFlag;
}

export interface ChatMessage {
  id: Id;
  role: 'user' | 'assistant' | 'system';
  content: string;
  at: string;
  thinkingMs?: number;
  thinking?: string[];
  welcome?: boolean;
  toolCalls?: ToolCallRecord[];
  proposalId?: Id;
  /** Cross-link targets for "locate issue" entry. */
  locate?: { kind: 'issue' | 'object' | 'net' | 'doc'; id?: Id; label: string };
  demo?: DemoFlag;
}

export interface AssistantConversation {
  id: Id;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

/* ----------------------------------------------------------------------------
 * BOM / Reports / Manufacturing
 * -------------------------------------------------------------------------- */

export interface BomItem extends EntityName {
  reference: string;
  value: string;
  footprint: string;
  manufacturer: string;
  mpn: string;
  quantity: number;
  category: 'ic' | 'mosfet' | 'passive' | 'diode' | 'connector' | 'other';
  categoryLabel: string;
  description: string;
  lifecycle: 'demo' | 'active' | 'nrnd' | 'unknown';
  /** Demo-suggested rating note; not a validated specification. */
  ratingNote?: string;
  componentId?: Id;
}

export type ReadinessState = 'not-started' | 'in-progress' | 'needs-review' | 'ready-for-review' | 'not-validated';

export interface ReadinessItem {
  id: Id;
  key: string;
  label: string;
  state: ReadinessState;
  detail: string;
  linkedDoc?: DocumentKind;
}

export interface ManufacturingReadiness {
  items: ReadinessItem[];
  overall: ReadinessState;
  demoOnly: boolean;
  note: string;
}

export interface StandardRef {
  id: Id;
  code: string;
  name: string;
  domain: string;
  status: 'placeholder' | 'pending-review' | 'not-adopted';
  statusLabel: string;
  relatedRuleIds: Id[];
  relatedRules: string[];
  note: string;
  url?: string;
  demo?: DemoFlag;
}

export interface ReportSection {
  id: Id;
  title: string;
  rows: Array<{ label: string; value: string; note?: string }>;
}

export interface ProjectReport {
  generatedAt: string;
  demoNotice: string;
  sections: ReportSection[];
  bom: BomItem[];
  drcSummary: { error: number; warning: number; info: number; total: number };
  readiness: ManufacturingReadiness;
  netSummary: Array<{ net: string; netClass: string; lengthMm: number; routed: boolean; unconnected: number }>;
  componentSummary: { total: number; byCategory: Record<string, number> };
}

/* ----------------------------------------------------------------------------
 * Operation History
 * -------------------------------------------------------------------------- */

export type HistoryKind = 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'run' | 'save' | 'sync' | 'move' | 'rule';

export interface OperationHistoryItem extends EntityName {
  kind: HistoryKind;
  category: 'project' | 'pcb' | 'schematic' | 'rule' | 'ai' | 'drc' | 'eco' | 'system';
  summary: string;
  details?: string;
  at: string;
  by: string;
  undoable: boolean;
  undone?: boolean;
  /** snapshot/undo payload handled by the store. */
  snapshotId?: Id;
}

/* ----------------------------------------------------------------------------
 * Library
 * -------------------------------------------------------------------------- */

export interface LibraryComponent extends EntityName {
  symbolId: Id;
  footprintId: Id;
  category: 'resistor' | 'capacitor' | 'inductor' | 'mosfet' | 'diode' | 'ic' | 'connector';
  categoryLabel: string;
  description: string;
  value: string;
  manufacturer: string;
  mpn: string;
  tags: string[];
  favorite: boolean;
  recentlyUsed: boolean;
  preferred?: boolean;
}

export interface LibraryFootprint extends EntityName {
  reference: string;
  description: string;
  padCount: number;
  bodyMm: { w: number; h: number };
  tags: string[];
}

export interface LibrarySymbol extends EntityName {
  referencePrefix: string;
  description: string;
  pinCount: number;
  tags: string[];
}

export interface LibraryData {
  symbols: LibrarySymbol[];
  footprints: LibraryFootprint[];
  components: LibraryComponent[];
  libraryVersion: string;
}

/* ----------------------------------------------------------------------------
 * Root aggregate
 * -------------------------------------------------------------------------- */

export interface ProjectTreeState {
  selectedNodeId: string;
  expanded: string[];
  search: string;
}

export interface DemoData {
  project: Project;
  recentProjects: Project[];
  pages: SchematicPage[];
  nets: Net[];
  netClasses: NetClass[];
  board: Board;
  layerStack: LayerStack;
  rules: DesignRule[];
  ruleHistory: RuleChange[];
  issues: DesignRuleIssue[];
  drcRuns: DrcRun[];
  eco: EcoDocument;
  proposals: AiProposal[];
  conversation: AssistantConversation;
  bom: BomItem[];
  readiness: ManufacturingReadiness;
  standards: StandardRef[];
  library: LibraryData;
  history: OperationHistoryItem[];
  documents: DocumentTab[];
  projectTree: {
    nodes: ProjectTreeNode[];
  };
}

export interface ProjectTreeNode {
  id: string;
  labelKey: string;
  /** literal label override (e.g. project name, sheet name). */
  label?: string;
  icon: string;
  parentId?: string;
  children?: ProjectTreeNode[];
  /** Document to open when clicked. */
  docKind?: DocumentKind;
  docContextId?: Id;
  /** If selected, what object should be focused in inspector. */
  focus?: { type: 'project' | 'sheet' | 'board' | 'net' | 'footprint' | 'layer' | 'rule' | 'doc'; id?: Id };
  badge?: string;
  badgeTone?: 'info' | 'warning' | 'error' | 'success';
}
