// SPDX-License-Identifier: Apache-2.0
// Mock service layer.
//
// UI components never import demo fixture data directly; they go through these services.
// When the Rust EDA Core arrives, the services can be reimplemented (or proxied via Tauri
// commands) without changing page components.
//
// EVERY service call operates on the in-memory Demo data snapshot and is clearly labelled
// as demo. No real EDA, DRC, simulation, routing or Agent execution happens here.
import type {
  AiProposal,
  BomItem,
  Board,
  ChatMessage,
  ComponentMapping,
  DesignRule,
  DesignRuleIssue,
  DocumentKind,
  DocumentTab,
  DrcRun,
  DrcSeverity,
  EcoDocument,
  LayerStack,
  Net,
  NetClass,
  Project,
  ProjectReport,
  ProposalState,
  SchematicPage,
  StackLayer,
  ToolCallRecord,
} from '../model/entities';
import { buildBoard, buildFootprints, buildLayerStack, buildTracks, buildVias, nets as demoNets, netClasses as demoNetClasses } from '../data/mockBoard';
import { buildSchematicPages, SHEET_BUCK } from '../data/mockSchematic';
import {
  buildDemoProject,
  buildProjectTree,
  buildRecentProjects,
  buildInitialDocuments,
  DOC_DEFINITIONS,
} from '../data/mockProject';
import {
  bomItems as demoBom,
  buildReadiness,
  DEMO_DRC_RUN_ID,
  designRules as demoRules,
  initialDrcRuns,
  initialIssues,
  initialRuleHistory,
  standards as demoStandards,
} from '../data/mockRules';
import { buildLibraryData } from '../data/mockLibrary';
import { initialConversation, initialEco, initialHistory, initialProposals } from '../data/mockWorkflows';
import type { DemoData } from '../model/entities';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A deterministic-ish timestamp helper for demo events. */
export function nowIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}+08:00`;
}

let demoCounter = 0;
const nextDemoId = (prefix: string) => `${prefix}:demo-${Date.now().toString(36)}-${(++demoCounter).toString(36)}`;

/* ============================================================================
 * ProjectService
 * ========================================================================== */

export const ProjectService = {
  getProject(): Project {
    return clone(buildDemoProject());
  },
  listRecent(): Project[] {
    return clone(buildRecentProjects());
  },
  createProject(name: string, typeLabel: string): Project {
    const base = buildDemoProject();
    const p: Project = {
      ...base,
      id: nextDemoId('project'),
      name,
      code: `OPC-${name.replace(/[^A-Za-z0-9]+/g, '-').toUpperCase().slice(0, 16)}`,
      description: `${typeLabel} (Demo project — illustrative only, not validated)`,
      typeLabel,
      type: typeLabel === 'DC-DC Power Supply' ? 'dc-dc-power' : typeLabel === 'MCU Board' ? 'mcu-board' : typeLabel === 'Sensor Board' ? 'sensor-board' : 'other',
      status: 'ui-demo',
      requirements: {
        ...base.requirements,
        inputVoltage: '—',
        outputVoltage: '—',
        targetCurrent: '—',
        topology: '—',
        projectType: typeLabel,
        notes: 'New demo project. Illustrative only — not electrically validated.',
      },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lastOpenedAt: nowIso(),
    };
    return clone(p);
  },
  documents(): DocumentTab[] {
    return buildInitialDocuments();
  },
  documentDef(kind: DocumentKind) {
    return DOC_DEFINITIONS[kind];
  },
  projectTree() {
    return buildProjectTree();
  },
  recentActivity(): Array<{ at: string; text: string }> {
    return [
      { at: '19:30', text: '模拟 DRC 检查完成（演示）：10 个问题' },
      { at: '19:26', text: 'AI 助手生成提案：Move C4 closer to +5V output（演示）' },
      { at: '19:20', text: 'ECO 比较快照：4 项差异（演示）' },
      { at: '19:10', text: '规则更新：High-current track width 1.00 → 1.20 mm（演示）' },
      { at: '19:05', text: '提案已批准并模拟执行：Widen EN net track（演示）' },
    ];
  },
};

/* ============================================================================
 * SchematicService
 * ========================================================================== */

export const SchematicService = {
  pages(): SchematicPage[] {
    return clone(buildSchematicPages());
  },
  pageBySheet(sheetId: string): SchematicPage | undefined {
    return clone(buildSchematicPages().find((p) => p.sheet.id === sheetId));
  },
  sheets() {
    return buildSchematicPages().map((p) => p.sheet);
  },
};

/* ============================================================================
 * PCBService
 * ========================================================================== */

export const PCBService = {
  board(): Board {
    return clone(buildBoard());
  },
  footprintOptions() {
    return buildFootprints().map((f) => ({ id: f.id, reference: f.reference, value: f.value, x: f.x, y: f.y, rotation: f.rotation }));
  },
  netOptions() {
    return clone(demoNets);
  },
  netClassOptions() {
    return clone(demoNetClasses);
  },
  stats() {
    return { tracks: buildTracks().length, vias: buildVias().length, footprints: buildFootprints().length };
  },
};

/* ============================================================================
 * DesignRuleService
 * ========================================================================== */

export const DesignRuleService = {
  rules(): DesignRule[] {
    return clone(demoRules);
  },
  layers(): LayerStack {
    return clone(buildLayerStack());
  },
  netClasses(): NetClass[] {
    return clone(demoNetClasses);
  },
  ruleHistory() {
    return clone(initialRuleHistory);
  },
  /**
   * Demo conflict detection: an enabled rule that explicitly references another enabled rule
   * (conflictsWith) with a *different value* is surfaced as a conflict hint. The two rules may
   * differ in scope (e.g. a board-wide default vs a net-class override) — which is exactly the
   * case the demo wants to highlight.
   */
  ruleConflictIds(rules: DesignRule[]): Set<string> {
    const out = new Set<string>();
    for (const r of rules) {
      if (!r.enabled || !r.conflictsWith) continue;
      for (const otherId of r.conflictsWith) {
        const other = rules.find((x) => x.id === otherId);
        if (other && other.enabled && other.value !== r.value) {
          out.add(r.id);
          out.add(other.id);
        }
      }
    }
    return out;
  },
  /** Recompute total thickness after editing a stack layer (demo arithmetic only). */
  updateStackLayer(stack: LayerStack, layerId: string, patch: Partial<StackLayer>): LayerStack {
    return {
      ...stack,
      layers: stack.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
    };
  },
  stackTotal(stack: LayerStack): number {
    return stack.layers.reduce((sum, l) => sum + (l.copperThicknessUm ?? l.dielectricThicknessUm ?? 0), 0);
  },
};

/* ============================================================================
 * ComponentLibraryService
 * ========================================================================== */

export const ComponentLibraryService = {
  data() {
    return clone(buildLibraryData());
  },
  search(query: string, category: string | 'all', favoritesOnly: boolean, recentOnly: boolean) {
    const data = buildLibraryData();
    const q = query.trim().toLowerCase();
    return data.components.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (favoritesOnly && !c.favorite) return false;
      if (recentOnly && !c.recentlyUsed) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.mpn.toLowerCase().includes(q) ||
        c.tags.some((t) => t.includes(q)) ||
        c.value.toLowerCase().includes(q)
      );
    });
  },
};

/* ============================================================================
 * DesignCheckService (simulated DRC)
 * ========================================================================== */

export const DesignCheckService = {
  issues(): DesignRuleIssue[] {
    return clone(initialIssues);
  },
  runs(): DrcRun[] {
    return clone(initialDrcRuns);
  },
  summarize(issues: DesignRuleIssue[]): DrcRun['summary'] {
    const error = issues.filter((i) => i.severity === 'error').length;
    const warning = issues.filter((i) => i.severity === 'warning').length;
    const info = issues.filter((i) => i.severity === 'info').length;
    return { error, warning, info, total: error + warning + info };
  },
  filterIssues(issues: DesignRuleIssue[], f: { severity: DrcSeverity | 'all'; type: DesignRuleIssue['type'] | 'all'; status: DesignRuleIssue['status'] | 'all'; q: string }) {
    const q = f.q.trim().toLowerCase();
    return issues.filter((i) => {
      if (f.severity !== 'all' && i.severity !== f.severity) return false;
      if (f.type !== 'all' && i.type !== f.type) return false;
      if (f.status !== 'all' && i.status !== f.status) return false;
      if (!q) return true;
      return [i.title, i.description, i.netName ?? '', i.ruleName ?? '', i.typeLabel, i.layerId ?? ''].some((s) => s.toLowerCase().includes(q));
    });
  },
  /** Simulate a DRC run (demo): returns a new run descriptor. No real check occurs. */
  simulateRun(existing: DrcRun[]): { run: DrcRun; runs: DrcRun[] } {
    const issues = initialIssues;
    const summary = DesignCheckService.summarize(issues);
    const run: DrcRun = {
      id: nextDemoId('drcrun'),
      startedAt: nowIso(),
      durationMs: 80 + Math.floor(Math.random() * 90),
      state: 'completed',
      summary,
      demo: 'demo',
    };
    return { run, runs: [run, ...existing] };
  },
  /** Simulated issue-fix suggestion map for the demo. */
  suggestionFor(issue: DesignRuleIssue): string {
    return issue.suggestion ?? 'Review this demo issue against the referenced rule.';
  },
};

/* ============================================================================
 * DesignSyncService (ECO)
 * ========================================================================== */

export const DesignSyncService = {
  eco(): EcoDocument {
    return clone(initialEco);
  },
  compare(eco: EcoDocument): EcoDocument {
    // In the demo the comparison snapshot is deterministic; refresh timestamps and history.
    return {
      ...clone(eco),
      updatedAt: nowIso(),
      status: eco.status === 'applied' ? 'pending' : eco.status === 'rejected' ? 'pending' : eco.status,
      history: [{ at: nowIso(), event: 'Compare Design executed (demo)', by: 'Design Sync' }, ...eco.history],
    };
  },
  summarize(changes: EcoDocument['changes'], mappings: ComponentMapping[]) {
    const added = changes.filter((c) => c.kind === 'component-added').length;
    const removed = changes.filter((c) => c.kind === 'component-removed').length;
    const changed = changes.filter((c) => c.kind === 'component-value-changed' || c.kind === 'net-changed' || c.kind === 'net-added' || c.kind === 'net-removed').length;
    const unmatched = mappings.filter((m) => !m.matched).length;
    const missingFootprint = changes.filter((c) => c.kind === 'missing-footprint').length;
    return { added, removed, changed, unmatched, missingFootprint };
  },
};

/* ============================================================================
 * AssistantService (demo AI — no real model API)
 * ========================================================================== */

export interface AssistantReply {
  message: ChatMessage;
  proposal?: AiProposal;
}

export const AssistantService = {
  welcome(_conversation: { messages: ChatMessage[] }): ChatMessage {
    return {
      id: nextDemoId('msg'),
      role: 'assistant',
      content: 'welcome',
      at: nowIso(),
      welcome: true,
      demo: 'demo',
    };
  },
  /** Deterministically map a user prompt to a demo analysis reply (+ optional proposal). */
  reply(userText: string): AssistantReply {
    const q = userText.toLowerCase();
    const baseTools: ToolCallRecord[] = [
      { id: nextDemoId('tool'), name: 'project.get_context', displayName: '工程 · 获取上下文', state: 'done', durationMs: 16, summary: '24V-to-5V-3A-Demo · 10 网络 · 16 封装', demo: 'demo' },
      { id: nextDemoId('tool'), name: 'drc.list_issues', displayName: 'DRC · 获取问题列表', state: 'done', durationMs: 38, summary: '10 个演示问题（4E / 5W / 1I）', demo: 'demo' },
    ];
    const thinking = ['解析设计需求与工程上下文…', '查询工程数据与规则…', '生成分析摘要与建议…'];

    if (q.includes('bom') || q.includes('报告') || q.includes('report') || q.includes('制造')) {
      return {
        message: {
          id: nextDemoId('msg'),
          role: 'assistant',
          content: '**演示报告摘要**\n\n我已读取演示工程数据：\n\n- 器件：16 个（封装 16 个；TP1 缺封装）\n- 网络：10 个（4 个未布通项，分布在 PG / GND / VOUT_SENSE / BOOT）\n- DRC 演示结果：10 个问题（4 error / 5 warning / 1 info）\n- BOM：16 行演示物料，均为 Demo-Parts 占位料号\n\n制造准备度总体为 **Not Validated**（未验证）。本阶段不生成正式制造文件；制造放行需要专业工程师确认。\n\n> 以上为演示数据，非真实工程验证。',
          at: nowIso(),
          thinkingMs: 1300,
          thinking,
          toolCalls: [...baseTools, { id: nextDemoId('tool'), name: 'report.generate_demo', displayName: '报告 · 生成演示报告', state: 'done', durationMs: 25, summary: '报告章节已刷新（演示）', demo: 'demo' }],
          locate: { kind: 'doc', id: 'reports', label: '打开报告与制造准备' },
          demo: 'demo',
        },
      };
    }

    if (q.includes('规则') || q.includes('net class') || q.includes('网络类') || q.includes('rule')) {
      return {
        message: {
          id: nextDemoId('msg'),
          role: 'assistant',
          content: '**演示规则一致性检查**\n\n当前有 18 条演示规则（16 条启用）。我注意到 2 条规则作用于同一范围但取值不同，可能存在优先级冲突（演示提示）：\n\n- Minimum copper clearance（0.20 mm，优先级 100）\n- Power rail clearance（0.25 mm，优先级 90）\n\n两者都覆盖 Power 网络类。建议明确优先级或拆分为不同适用范围。\n\n> 仅演示提示，不执行真实规则计算。',
          at: nowIso(),
          thinkingMs: 1100,
          thinking,
          toolCalls: [...baseTools, { id: nextDemoId('tool'), name: 'rules.list', displayName: '规则 · 读取规则', state: 'done', durationMs: 12, summary: '18 条演示规则 · 2 组潜在冲突', demo: 'demo' }],
          locate: { kind: 'doc', id: 'rules', label: '打开设计规则' },
          demo: 'demo',
        },
      };
    }

    if (q.includes('布局') || q.includes('layout') || q.includes('电源') || q.includes('buck')) {
      return {
        message: {
          id: nextDemoId('msg'),
          role: 'assistant',
          content: '**演示布局建议**\n\n针对 24V→5V/3A Buck 演示工程：\n\n1. **输入回路**：J1 → C1/C2 → U1 的 +24V 与 GND 回路尽量短且宽（演示建议 0.6–0.8 mm）；\n2. **开关节点 SW**：U1.7 → L1 → D1 面积尽量小，SW 铜皮不要过大以降低 EMI（演示建议）；\n3. **输出电容**：C4/C5 靠近 L1 与 J2，+5V 主干道使用 High Current 类（1.2 mm）；\n4. **反馈**：FB 走线远离开关节点与电感，R1/R2 靠近 U1 的 FB 引脚；\n5. **散热**：L1/U1/D1 下方与周围铺铜，注意热焊盘连接（演示提示）。\n\n> 以上为演示级建议，未经过热/SI/PI 或 EMI 验证。',
          at: nowIso(),
          thinkingMs: 1500,
          thinking,
          toolCalls: [...baseTools, { id: nextDemoId('tool'), name: 'layout.review_demo', displayName: '布局 · 演示评审', state: 'done', durationMs: 30, summary: '16 个封装 · 2 个铜区', demo: 'demo' }],
          demo: 'demo',
        },
      };
    }

    // Default: DRC-focused analysis with a proposal
    const proposal: AiProposal = {
      id: nextDemoId('proposal'),
      name: 'Move R1 away from J2 courtyard',
      state: 'pending',
      title: 'Move R1 away from J2 courtyard',
      summary: 'Move feedback resistor R1 from (36.0, 12.6) mm to (34.5, 11.0) mm to clear the J2 courtyard overlap (demo).',
      rationale: 'Demo DRC issue drc:8 reports R1 courtyard overlapping J2 courtyard.',
      changes: [{ id: nextDemoId('chg'), kind: 'move', target: 'R1', description: 'Move footprint R1', before: '(36.00, 12.60) mm', after: '(34.50, 11.00) mm' }],
      impact: {
        objectIds: ['fpinst:R1', 'fpinst:J2'],
        objectLabels: ['R1', 'J2'],
        netIds: ['net:fb', 'net:vout5'],
        netLabels: ['FB', '+5V'],
        risks: [
          { level: 'low', text: 'Demo proposal only — does not modify the real board file.' },
          { level: 'medium', text: 'Moving R1 changes the FB/VOUT route geometry; not verified by real DRC.' },
        ],
      },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      executionLog: [],
      demo: 'demo',
    };
    return {
      proposal,
      message: {
        id: nextDemoId('msg'),
        role: 'assistant',
        content: '**演示分析摘要**\n\n当前演示 DRC 共有 10 个问题（4 error / 5 warning / 1 info）。我已识别出一个可自动生成提案的修复项：\n\n- **Component Overlap** — R1 courtyard 与 J2 courtyard 重叠（demo）。\n\n下方是**待审核提案**：Move R1 away from J2 courtyard。请选择**批准 / 拒绝**；批准后点击“模拟执行”。所有操作均只更新 Demo 状态，不修改真实工程文件。\n\n> 以上为演示数据，非真实 DRC 结果。',
        at: nowIso(),
        thinkingMs: 1400,
        thinking,
        toolCalls: baseTools,
        proposalId: proposal.id,
        demo: 'demo',
      },
    };
  },
  /** Demo execution steps produced when a proposal is simulated. */
  executeSteps(proposal: AiProposal): Array<{ at: string; message: string; kind: 'info' | 'success' | 'error' }> {
    const steps: Array<{ at: string; message: string; kind: 'info' | 'success' | 'error' }> = [];
    steps.push({ at: nowIso(), message: 'Simulated execution started — no real model/agent tool call (demo)', kind: 'info' });
    for (const c of proposal.changes) {
      steps.push({ at: nowIso(), message: `Apply ${c.kind}: ${c.description} (${c.before} → ${c.after})`, kind: 'info' });
    }
    steps.push({ at: nowIso(), message: 'Demo state updated; real project files untouched', kind: 'success' });
    return steps;
  },
  /** Deterministic simulation result: the UI marks it failed when a "required" risk is high. */
  simulateResult(proposal: AiProposal): { ok: boolean; note: string } {
    const critical = proposal.impact.risks.some((r) => r.level === 'high' && r.text.toLowerCase().includes('block'));
    return critical
      ? { ok: false, note: 'Simulated execution failed: a blocking risk was flagged (demo).' }
      : { ok: true, note: 'Simulated execution completed. Demo state only — no real engineering change was made.' };
  },
  /** Legal next states for the proposal lifecycle. */
  nextStates(state: ProposalState): ProposalState[] {
    switch (state) {
      case 'draft':
        return ['pending'];
      case 'pending':
        return ['approved', 'rejected'];
      case 'approved':
        return ['executing'];
      case 'executing':
        return ['completed', 'failed'];
      case 'completed':
      case 'rejected':
      case 'failed':
      default:
        return [];
    }
  },
};

/* ============================================================================
 * ReportService
 * ========================================================================== */

export const ReportService = {
  buildReport(bom: BomItem[], nets: Net[], rules: DesignRule[], issues: DesignRuleIssue[], board: Board, stack: LayerStack, project: Project, eco: EcoDocument, readiness: ReturnType<typeof buildReadiness>): ProjectReport {
    const drcSummary = DesignCheckService.summarize(issues);
    const byCategory: Record<string, number> = {};
    for (const b of bom) byCategory[b.categoryLabel] = (byCategory[b.categoryLabel] ?? 0) + b.quantity;
    const netSummary = nets.map((n) => {
      const nc = demoNetClasses.find((c) => c.id === n.classId);
      return { net: n.name, netClass: nc?.name ?? '—', lengthMm: n.lengthMm ?? 0, routed: n.routed, unconnected: n.unconnectedCount };
    });
    return {
      generatedAt: nowIso(),
      demoNotice: 'Demo report — illustrative content only, not an engineering validation.',
      sections: [
        { id: 'rs:project', title: 'Project', rows: [
          { label: 'Project', value: project.name },
          { label: 'Type', value: project.typeLabel },
          { label: 'Revision', value: project.revision },
          { label: 'Status', value: 'UI Demo (illustrative)' },
          { label: 'Notice', value: project.demoNotice },
        ] },
        { id: 'rs:board', title: 'Board Summary', rows: [
          { label: 'Board size', value: `${board.widthMm} × ${board.heightMm} mm (demo)` },
          { label: 'Board thickness', value: `${stack.boardThicknessMm} mm` },
          { label: 'Copper layers', value: String(board.layers.filter((l) => l.type === 'copper').length) },
          { label: 'Footprints', value: String(board.footprints.length) },
          { label: 'Tracks', value: String(board.tracks.length) },
          { label: 'Vias', value: String(board.vias.length) },
          { label: 'Zones', value: String(board.zones.length) },
        ] },
        { id: 'rs:stack', title: 'Layer Stack Summary', rows: [
          { label: 'Stackup', value: '2-layer FR-4 demo (F.Cu / 1.5 mm core / B.Cu)' },
          { label: 'Total thickness', value: `${stack.totalThicknessMm.toFixed(3)} mm (derived from layer thicknesses — demo)` },
          { label: 'Surface finish', value: stack.surfaceFinish },
        ] },
        { id: 'rs:drc', title: 'DRC Summary', rows: [
          { label: 'Errors', value: String(drcSummary.error) },
          { label: 'Warnings', value: String(drcSummary.warning) },
          { label: 'Info', value: String(drcSummary.info) },
          { label: 'Total', value: String(drcSummary.total) },
          { label: 'Note', value: 'Demo Results — Not a Real DRC Validation' },
        ] },
        { id: 'rs:eco', title: 'Design Change Report', rows: [
          { label: 'ECO status', value: eco.status },
          { label: 'Changes', value: String(eco.changes.length) },
          { label: 'History entries', value: String(eco.history.length) },
        ] },
        { id: 'rs:rules', title: 'Design Rules', rows: [
          { label: 'Rules', value: `${rules.length} (${rules.filter((r) => r.enabled).length} enabled)` },
          { label: 'Standards associated', value: String(demoStandards.length) },
          { label: 'Note', value: 'Placeholder associations only — no IPC certification or compliance claim.' },
        ] },
      ],
      bom,
      drcSummary,
      readiness,
      netSummary,
      componentSummary: { total: bom.reduce((s, b) => s + b.quantity, 0), byCategory },
    };
  },
  bom(): BomItem[] {
    return clone(demoBom);
  },
  readiness() {
    return buildReadiness();
  },
  standards() {
    return clone(demoStandards);
  },
};

/* ============================================================================
 * Demo store factory (initial in-memory state)
 * ========================================================================== */

export function buildInitialDemoData(): DemoData {
  return {
    project: buildDemoProject(),
    recentProjects: buildRecentProjects(),
    pages: buildSchematicPages(),
    nets: clone(demoNets),
    netClasses: clone(demoNetClasses),
    board: buildBoard(),
    layerStack: buildLayerStack(),
    rules: clone(demoRules),
    ruleHistory: clone(initialRuleHistory),
    issues: clone(initialIssues),
    drcRuns: clone(initialDrcRuns),
    eco: clone(initialEco),
    proposals: clone(initialProposals),
    conversation: clone(initialConversation),
    bom: clone(demoBom),
    readiness: buildReadiness(),
    standards: clone(demoStandards),
    library: buildLibraryData(),
    history: clone(initialHistory),
    documents: buildInitialDocuments(),
    projectTree: { nodes: buildProjectTree() },
  };
}

export const DEMO_RUN_ID = DEMO_DRC_RUN_ID;
export const DEMO_SHEET_BUCK = SHEET_BUCK.id;

