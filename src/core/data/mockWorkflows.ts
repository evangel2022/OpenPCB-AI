// SPDX-License-Identifier: Apache-2.0
// Demo workflow data: ECO (schematic <-> PCB sync), AI proposals & conversation, operation history.
// Everything here is illustrative workflow state; no real netlist sync or Agent execution occurs.
import type {
  AiProposal,
  AssistantConversation,
  ChatMessage,
  EcoDocument,
  OperationHistoryItem,
  PinPadMapping,
} from '../model/entities';

/* ----------------------------------------------------------------------------
 * ECO
 * -------------------------------------------------------------------------- */

const pinPad = (pinNumber: string, pinName: string, padNumber: string, matched = true): PinPadMapping => ({
  pinNumber,
  pinName,
  padNumber,
  padId: matched ? `pad:${padNumber}` : undefined,
  matched,
});

export const initialEco: EcoDocument = {
  id: 'eco:main',
  name: 'Schematic ↔ PCB Synchronization',
  projectId: 'project:demo',
  status: 'draft',
  createdAt: '2026-12-16T19:20:00+08:00',
  updatedAt: '2026-12-16T19:20:00+08:00',
  changes: [
    {
      id: 'ecochg:1',
      kind: 'component-added',
      title: 'C7 added on Buck_Converter page',
      description: 'Demo schematic change: capacitor C7 (100nF) was added after the PCB was last synced and has no footprint on the board.',
      side: 'schematic',
      componentId: 'cmp:c7',
      severity: 'warning',
      resolved: false,
    },
    {
      id: 'ecochg:2',
      kind: 'component-value-changed',
      title: 'R1 value changed 10k → 12k (demo)',
      description: 'Demo schematic change: feedback resistor R1 value differs between schematic and PCB.',
      side: 'both',
      componentId: 'cmp:r1',
      from: '10k',
      to: '12k',
      severity: 'warning',
      resolved: false,
    },
    {
      id: 'ecochg:3',
      kind: 'missing-footprint',
      title: 'TP1 has no footprint',
      description: 'Demo schematic component TP1 (VOUT_SENSE test point) has no footprint assigned on the PCB.',
      side: 'schematic',
      componentId: 'cmp:tp1',
      severity: 'warning',
      resolved: false,
    },
    {
      id: 'ecochg:4',
      kind: 'net-changed',
      title: 'PG net not yet routed on PCB',
      description: 'Demo net difference: PG exists on the schematic (U1.5 → R6.1) but the PCB net is not fully routed.',
      side: 'pcb',
      netId: 'net:pg',
      severity: 'info',
      resolved: false,
    },
  ],
  mappings: [
    { componentId: 'cmp:u1', reference: 'U1', value: 'BUCK-CTRL-01', schematicSymbolId: 'sym:ic', footprintId: 'fpinst:U1', footprintRef: 'U1', matched: true, pinPad: [pinPad('1', 'VIN', '1'), pinPad('2', 'EN', '2'), pinPad('3', 'FB', '3'), pinPad('4', 'GND', '4'), pinPad('5', 'PG', '5'), pinPad('6', 'BOOT', '6'), pinPad('7', 'SW', '7'), pinPad('8', 'GND', '8')] },
    { componentId: 'cmp:l1', reference: 'L1', value: '4.7µH', schematicSymbolId: 'sym:inductor', footprintId: 'fpinst:L1', footprintRef: 'L1', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:d1', reference: 'D1', value: 'SS34', schematicSymbolId: 'sym:diode', footprintId: 'fpinst:D1', footprintRef: 'D1', matched: true, pinPad: [pinPad('1', 'K', '1'), pinPad('2', 'A', '2')] },
    { componentId: 'cmp:c3', reference: 'C3', value: '100nF', schematicSymbolId: 'sym:capacitor', footprintId: 'fpinst:C3', footprintRef: 'C3', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:c4', reference: 'C4', value: '22µF', schematicSymbolId: 'sym:capacitor', footprintId: 'fpinst:C4', footprintRef: 'C4', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:c5', reference: 'C5', value: '22µF', schematicSymbolId: 'sym:capacitor', footprintId: 'fpinst:C5', footprintRef: 'C5', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:c6', reference: 'C6', value: '4.7nF', schematicSymbolId: 'sym:capacitor', footprintId: 'fpinst:C6', footprintRef: 'C6', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:r1', reference: 'R1', value: '10k → 12k', schematicSymbolId: 'sym:resistor', footprintId: 'fpinst:R1', footprintRef: 'R1', matched: true, issue: 'Value differs (demo)', pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:r2', reference: 'R2', value: '2.2Ω', schematicSymbolId: 'sym:resistor', footprintId: 'fpinst:R2', footprintRef: 'R2', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:r3', reference: 'R3', value: '100k', schematicSymbolId: 'sym:resistor', footprintId: 'fpinst:R3', footprintRef: 'R3', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:r4', reference: 'R4', value: '20k', schematicSymbolId: 'sym:resistor', footprintId: 'fpinst:R4', footprintRef: 'R4', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:r6', reference: 'R6', value: '10k', schematicSymbolId: 'sym:resistor', footprintId: 'fpinst:R6', footprintRef: 'R6', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:j1', reference: 'J1', value: '24V IN', schematicSymbolId: 'sym:conn-2-screw', footprintId: 'fpinst:J1', footprintRef: 'J1', matched: true, pinPad: [pinPad('1', 'Pin_1', '1'), pinPad('2', 'Pin_2', '2')] },
    { componentId: 'cmp:j2', reference: 'J2', value: '5V OUT', schematicSymbolId: 'sym:conn-2', footprintId: 'fpinst:J2', footprintRef: 'J2', matched: true, pinPad: [pinPad('1', 'Pin_1', '1'), pinPad('2', 'Pin_2', '2')] },
    { componentId: 'cmp:c1', reference: 'C1', value: '10µF', schematicSymbolId: 'sym:capacitor', footprintId: 'fpinst:C1', footprintRef: 'C1', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:c2', reference: 'C2', value: '10µF', schematicSymbolId: 'sym:capacitor', footprintId: 'fpinst:C2', footprintRef: 'C2', matched: true, pinPad: [pinPad('1', '~', '1'), pinPad('2', '~', '2')] },
    { componentId: 'cmp:tp1', reference: 'TP1', value: 'VOUT_SENSE', schematicSymbolId: 'sym:testpoint', matched: false, issue: 'Missing footprint (demo)', pinPad: [{ pinNumber: '1', pinName: 'TP', padNumber: '—', matched: false }] },
    { componentId: 'cmp:c7', reference: 'C7', value: '100nF', schematicSymbolId: 'sym:capacitor', matched: false, issue: 'Not matched on PCB (demo)', pinPad: [{ pinNumber: '1', pinName: '~', padNumber: '—', matched: false }, { pinNumber: '2', pinName: '~', padNumber: '—', matched: false }] },
  ],
  netDiff: [
    { netName: '+24V', schematicOnly: false, pcbOnly: false },
    { netName: 'GND', schematicOnly: false, pcbOnly: false },
    { netName: 'SW', schematicOnly: false, pcbOnly: false },
    { netName: '+5V', schematicOnly: false, pcbOnly: false },
    { netName: 'EN', schematicOnly: false, pcbOnly: false },
    { netName: 'FB', schematicOnly: false, pcbOnly: false },
    { netName: 'BOOT', schematicOnly: false, pcbOnly: false },
    { netName: 'PG', schematicOnly: false, pcbOnly: false, change: 'PCB: not fully routed (demo)' },
    { netName: 'GND_SENSE', schematicOnly: true, pcbOnly: false },
    { netName: 'VOUT_SENSE', schematicOnly: false, pcbOnly: false, change: 'PCB: unrouted (demo)' },
  ],
  summary: { added: 1, removed: 0, changed: 1, unmatched: 2, missingFootprint: 1 },
  history: [
    { at: '2026-12-16T19:20:00+08:00', event: 'ECO comparison snapshot created (demo)', by: 'Design Sync' },
    { at: '2026-12-16T19:18:00+08:00', event: 'Schematic change: C7 added (demo)', by: 'Schematic Editor' },
    { at: '2026-12-16T19:12:00+08:00', event: 'Schematic change: R1 value 10k → 12k (demo)', by: 'Schematic Editor' },
  ],
};

/* ----------------------------------------------------------------------------
 * AI proposals & conversation
 * -------------------------------------------------------------------------- */

export const initialProposals: AiProposal[] = [
  {
    id: 'proposal:p1',
    name: 'Move C4 closer to the +5V output',
    state: 'pending',
    title: 'Move C4 closer to +5V output',
    summary: 'Move output capacitor C4 from (31.0, 9.4) mm closer to the +5V rail near J2, and raise the +5V clearance rule from 0.30 mm to 0.35 mm.',
    rationale: 'The demo DRC highlights a copper-to-edge warning at J1 and an unrouted +5V sense path. Moving C4 improves output cap placement and the clearance change reduces edge risk for the +5V rail.',
    changes: [
      { id: 'chg:1', kind: 'move', target: 'C4', description: 'Move footprint C4', before: '(31.00, 9.40) mm', after: '(33.00, 9.40) mm' },
      { id: 'chg:2', kind: 'change-rule', target: 'rule:clearance-highcurrent', description: 'High-current clearance', before: '0.30 mm', after: '0.35 mm' },
    ],
    impact: {
      objectIds: ['fpinst:C4', 'rule:clearance-highcurrent'],
      objectLabels: ['C4', 'High-current clearance rule'],
      netIds: ['net:vout5'],
      netLabels: ['+5V'],
      risks: [
        { level: 'low', text: 'Demo proposal only — will not modify the real board file.' },
        { level: 'medium', text: 'Moving C4 changes the +5V return path; thermal/EMI behavior is not evaluated in the demo.' },
      ],
    },
    createdAt: '2026-12-16T19:26:00+08:00',
    updatedAt: '2026-12-16T19:26:00+08:00',
    executionLog: [],
    demo: 'demo',
  },
  {
    id: 'proposal:p2',
    name: 'Widen EN net track',
    state: 'completed',
    title: 'Widen EN net track to 0.20 mm',
    summary: 'Increase the EN signal track width from 0.12 mm to 0.20 mm to match the track-width rule.',
    rationale: 'Demo DRC issue drc:5 reports EN track width 0.12 mm < 0.15 mm minimum.',
    changes: [{ id: 'chg:3', kind: 'set-attribute', target: 'trk:34', description: 'EN track width', before: '0.12 mm', after: '0.20 mm' }],
    impact: {
      objectIds: ['trk:34'],
      objectLabels: ['EN track #34'],
      netIds: ['net:en'],
      netLabels: ['EN'],
      risks: [{ level: 'low', text: 'Demo execution only — no real geometry change.' }],
    },
    createdAt: '2026-12-16T19:05:00+08:00',
    updatedAt: '2026-12-16T19:08:00+08:00',
    executionLog: [
      { at: '2026-12-16T19:05:00+08:00', message: 'Proposal created from DRC issue drc:5 (demo)', kind: 'info' },
      { at: '2026-12-16T19:06:00+08:00', message: 'Approved by Engineer (Demo)', kind: 'info' },
      { at: '2026-12-16T19:08:00+08:00', message: 'Simulated execution: track width attribute set (demo)', kind: 'success' },
      { at: '2026-12-16T19:08:00+08:00', message: 'Verification skipped — UI demo (no real DRC)', kind: 'info' },
    ],
    resultNote: 'Simulated result recorded in Demo state only.',
    demo: 'demo',
  },
];

export const initialConversation: AssistantConversation = {
  id: 'conv:main',
  title: 'Design review (Demo)',
  createdAt: '2026-12-16T19:22:00+08:00',
  updatedAt: '2026-12-16T19:28:00+08:00',
  messages: [
    {
      id: 'msg:1',
      role: 'assistant',
      content: '你好，我是 OpenPCB AI 演示助手。\n\n我可以分析当前演示工程的数据、生成结构化修改提案并等待审批。**所有输出均为演示数据，不调用真实模型，不修改真实工程文件。**',
      at: '2026-12-16T19:22:00+08:00',
      welcome: true,
      demo: 'demo',
    } as ChatMessage,
    {
      id: 'msg:2',
      role: 'user',
      content: '分析当前 DRC 问题并给出修复提案',
      at: '2026-12-16T19:24:00+08:00',
    },
    {
      id: 'msg:3',
      role: 'assistant',
      content: '**演示分析摘要**\n\n当前演示 DRC 共有 10 个问题：4 个 error、5 个 warning、1 个 info。主要集中在：\n\n1. 未布通网络：PG、GND、VOUT_SENSE 各 1 项；\n2. 间距/线宽：FB 走线与 +24V 过孔间距、EN 走线宽度；\n3. 封装与板边：J1 铜到边、R1/J2 封装重叠、TP1 缺封装；\n4. 过孔：SW 过孔环宽偏小。\n\n**建议处理顺序**：先修复未布通网络与铜到边 error → 再处理间距/线宽 warning → 最后处理 info 与缺封装。\n\n> 以上为演示数据，非真实 DRC 结果。',
      at: '2026-12-16T19:24:30+08:00',
      thinkingMs: 1400,
      thinking: ['解析设计需求与工程上下文…', '查询工程数据与规则…', '生成分析摘要与建议…'],
      toolCalls: [
        { id: 'tool:1', name: 'drc.list_issues', displayName: 'DRC · 获取问题列表', state: 'done', durationMs: 42, summary: '10 个演示问题（4E / 5W / 1I）', demo: 'demo' },
        { id: 'tool:2', name: 'project.get_context', displayName: '工程 · 获取上下文', state: 'done', durationMs: 18, summary: '24V-to-5V-3A-Demo · 10 网络 · 16 封装', demo: 'demo' },
        { id: 'tool:3', name: 'rules.list', displayName: '规则 · 读取规则摘要', state: 'done', durationMs: 12, summary: '18 条演示规则', demo: 'demo' },
      ],
      proposalId: 'proposal:p1',
      demo: 'demo',
    },
    {
      id: 'msg:4',
      role: 'assistant',
      content: '我基于以上分析生成了一个**结构化修改提案**（待审核）：将 C4 移近 +5V 输出并调整 High Current 间距规则。请在下方提案卡片中**批准或拒绝**；批准后才会执行模拟执行步骤。',
      at: '2026-12-16T19:26:00+08:00',
      proposalId: 'proposal:p1',
      locate: { kind: 'issue', id: 'drc:7', label: '定位到 J1 铜到边问题' },
      demo: 'demo',
    },
  ] as ChatMessage[],
};

/* ----------------------------------------------------------------------------
 * Operation history
 * -------------------------------------------------------------------------- */

export const initialHistory: OperationHistoryItem[] = [
  { id: 'hist:1', name: 'Project opened', kind: 'create', category: 'project', summary: 'Opened demo project 24V-to-5V-3A-Demo', at: '2026-12-16T19:22:00+08:00', by: 'Designer', undoable: false, demo: 'demo' },
  { id: 'hist:2', name: 'DRC simulated run', kind: 'run', category: 'drc', summary: 'Simulated DRC run: 10 issues (demo)', at: '2026-12-16T19:30:00+08:00', by: 'DRC Center', undoable: false, demo: 'demo' },
  { id: 'hist:3', name: 'Rule updated', kind: 'rule', category: 'rule', summary: 'High-current track width 1.00 mm → 1.20 mm (demo)', at: '2026-12-16T19:10:00+08:00', by: 'Engineer (Demo)', undoable: true, demo: 'demo' },
  { id: 'hist:4', name: 'Proposal approved', kind: 'approve', category: 'ai', summary: 'Approved proposal: Widen EN net track (demo)', at: '2026-12-16T19:06:00+08:00', by: 'Engineer (Demo)', undoable: false, demo: 'demo' },
  { id: 'hist:5', name: 'Proposal executed', kind: 'run', category: 'ai', summary: 'Simulated execution: Widen EN net track (demo)', at: '2026-12-16T19:08:00+08:00', by: 'AI Assistant', undoable: false, demo: 'demo' },
  { id: 'hist:6', name: 'ECO comparison', kind: 'sync', category: 'eco', summary: 'ECO comparison snapshot created: 4 differences (demo)', at: '2026-12-16T19:20:00+08:00', by: 'Design Sync', undoable: false, demo: 'demo' },
  { id: 'hist:7', name: 'PCB edit', kind: 'move', category: 'pcb', summary: 'Moved R1 to (36.0, 12.6) mm (demo)', at: '2026-12-16T19:14:00+08:00', by: 'Designer', undoable: true, demo: 'demo' },
  { id: 'hist:8', name: 'Schematic edit', kind: 'update', category: 'schematic', summary: 'Added component C7 (100nF) to Buck_Converter (demo)', at: '2026-12-16T19:18:00+08:00', by: 'Designer', undoable: true, demo: 'demo' },
];

