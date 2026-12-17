// SPDX-License-Identifier: Apache-2.0
// Demo design rules, DRC issues, standards placeholders, readiness, and BOM.
// All values are illustrative DEMO configuration; no real rule computation is done.
import type {
  BomItem,
  DesignRule,
  DesignRuleIssue,
  DrcRun,
  ManufacturingReadiness,
  RuleChange,
  StandardRef,
} from '../model/entities';
import { mm } from '../model/geometry';

/* ----------------------------------------------------------------------------
 * Design Rules (18 rules)
 * -------------------------------------------------------------------------- */

const rule = (
  id: string,
  name: string,
  category: DesignRule['category'],
  categoryLabel: string,
  description: string,
  value: string,
  unit: string,
  scope: DesignRule['scope'],
  scopeLabel: string,
  priority: number,
  appliesTo: string[],
  standards: string[],
  extra: Partial<DesignRule> = {},
): DesignRule => ({
  id,
  name,
  category,
  categoryLabel,
  description,
  value,
  unit,
  scope,
  scopeLabel,
  priority,
  enabled: true,
  severity: 'error',
  appliesTo,
  standards,
  demoConfig: true,
  ...extra,
  demo: 'demo',
});

export const designRules: DesignRule[] = [
  rule('rule:clearance-min', 'Minimum copper clearance', 'clearance', 'Clearance', 'Minimum copper-to-copper spacing on the same layer.', '0.20', 'mm', 'board', 'Board-wide', 100, ['All net classes'], ['IPC-2221'], { minValue: '0.10', maxValue: '1.00' }),
  rule('rule:clearance-power', 'Power rail clearance', 'clearance', 'Clearance', 'Clearance for power net class copper.', '0.25', 'mm', 'netclass', 'Net class: Power', 90, ['Power'], ['IPC-2221'], { minValue: '0.15', maxValue: '2.00' }),
  rule('rule:clearance-highcurrent', 'High-current clearance', 'clearance', 'Clearance', 'Clearance for high-current net class copper.', '0.30', 'mm', 'netclass', 'Net class: High Current', 95, ['High Current'], ['IPC-2221', 'IPC-2152'], { minValue: '0.20', maxValue: '3.00' }),
  rule('rule:track-min', 'Minimum track width', 'track', 'Track Width', 'Minimum allowed track width on signal layers.', '0.15', 'mm', 'board', 'Board-wide', 80, ['All net classes'], ['IPC-2221'], { minValue: '0.10', maxValue: '1.00' }),
  rule('rule:track-power', 'Power net track width', 'track', 'Track Width', 'Track width for Power net class.', '0.40', 'mm', 'netclass', 'Net class: Power', 75, ['Power'], ['IPC-2152'], { minValue: '0.20', maxValue: '2.00' }),
  rule('rule:track-highcurrent', 'High-current track width', 'track', 'Track Width', 'Track width for High Current net class (demo value).', '1.20', 'mm', 'netclass', 'Net class: High Current', 85, ['High Current'], ['IPC-2152'], { minValue: '0.50', maxValue: '5.00' }),
  rule('rule:via-diameter', 'Via diameter', 'via', 'Via', 'Minimum outer diameter of vias.', '0.60', 'mm', 'board', 'Board-wide', 70, ['All net classes'], ['IPC-2221'], { minValue: '0.40', maxValue: '1.50' }),
  rule('rule:via-drill', 'Via drill', 'via', 'Via', 'Minimum via drill diameter.', '0.30', 'mm', 'board', 'Board-wide', 70, ['All net classes'], ['IPC-2221'], { minValue: '0.15', maxValue: '1.00' }),
  rule('rule:annular-ring', 'Annular ring', 'via', 'Via', 'Minimum copper annular ring around via holes.', '0.13', 'mm', 'board', 'Board-wide', 65, ['All net classes'], ['IPC-2221', 'IPC-2222'], { minValue: '0.10', maxValue: '0.50', severity: 'warning' }),
  rule('rule:via-to-via', 'Via to via clearance', 'via', 'Via', 'Minimum hole-to-hole / via-to-via spacing.', '0.50', 'mm', 'board', 'Board-wide', 60, ['All net classes'], ['IPC-2221'], { minValue: '0.25', maxValue: '2.00' }),
  rule('rule:mask-clearance', 'Solder mask clearance', 'mask', 'Solder Mask', 'Solder mask opening expansion beyond copper.', '0.05', 'mm', 'board', 'Board-wide', 50, ['All net classes'], ['IPC-2221', 'IPC-7351'], { minValue: '0.00', maxValue: '0.20', severity: 'warning' }),
  rule('rule:mask-dam', 'Solder mask dam width', 'mask', 'Solder Mask', 'Minimum solder mask web width between openings.', '0.10', 'mm', 'board', 'Board-wide', 45, ['All net classes'], ['IPC-2221'], { minValue: '0.05', maxValue: '0.30', severity: 'warning' }),
  rule('rule:copper-edge', 'Copper to board edge', 'copper', 'Copper to Edge', 'Minimum clearance from copper to the board edge.', '0.50', 'mm', 'board', 'Board-wide', 88, ['All net classes'], ['IPC-2221'], { minValue: '0.20', maxValue: '2.00' }),
  rule('rule:copper-edge-pour', 'Copper pour to edge', 'copper', 'Copper to Edge', 'Copper pour pull-back from the board edge.', '0.50', 'mm', 'board', 'Board-wide', 88, ['GND'], ['IPC-2221'], { minValue: '0.20', maxValue: '2.00', severity: 'warning' }),
  rule('rule:diff-width', 'Differential pair width', 'differential', 'Differential Pair', 'Differential pair trace width (reserved, no pairs in demo).', '0.20', 'mm', 'netclass', 'Net class: Differential Pair', 40, ['Differential Pair'], ['IPC-2221'], { minValue: '0.10', maxValue: '0.50', enabled: false, severity: 'info' }),
  rule('rule:diff-gap', 'Differential pair gap', 'differential', 'Differential Pair', 'Differential pair gap (reserved, no pairs in demo).', '0.20', 'mm', 'netclass', 'Net class: Differential Pair', 40, ['Differential Pair'], ['IPC-2221'], { minValue: '0.10', maxValue: '0.50', enabled: false, severity: 'info' }),
  rule('rule:netclass-power', 'Net Class constraints: Power', 'netclass', 'Net Class Constraints', 'Aggregated net class constraints for Power networks.', 'class defaults', '—', 'netclass', 'Net class: Power', 55, ['Power'], ['IPC-2152'], { severity: 'info' }),
  rule('rule:netclass-signal', 'Net Class constraints: Signal', 'netclass', 'Net Class Constraints', 'Aggregated net class constraints for Signal networks.', 'class defaults', '—', 'netclass', 'Net class: Signal', 55, ['Signal'], ['IPC-2221'], { severity: 'info' }),
];

// Demo conflict: minimum copper clearance (Priority 100) overlaps the Power rail clearance (Priority 90).
// Both rules can apply to the Power net class; the higher-priority board-wide value (0.20) and the
// class-specific value (0.25) give different results. Flagged as a conflict hint (this demo's conflict
// predicate requires the same scope and appliesTo, so the UI shows the conflict hint when the user edits
// either rule — see DesignRuleService.ruleConflictIds).
const clearanceMin = designRules.find((r) => r.id === 'rule:clearance-min');
const clearancePower = designRules.find((r) => r.id === 'rule:clearance-power');
if (clearanceMin && clearancePower) {
  clearanceMin.conflictsWith = ['rule:clearance-power'];
  clearancePower.conflictsWith = ['rule:clearance-min'];
}

export const initialRuleHistory: RuleChange[] = [
  { id: 'rulechg:1', ruleId: 'rule:track-highcurrent', ruleName: 'High-current track width', field: 'value', from: '1.00 mm', to: '1.20 mm', at: '2026-12-16T19:10:00+08:00', by: 'Engineer (Demo)', note: 'Demo change: widen output rail.' },
  { id: 'rulechg:2', ruleId: 'rule:copper-edge', ruleName: 'Copper to board edge', field: 'enabled', from: 'disabled', to: 'enabled', at: '2026-12-16T18:52:00+08:00', by: 'Engineer (Demo)', note: 'Demo change: enable edge clearance check.' },
];

/* ----------------------------------------------------------------------------
 * DRC issues (10 demo issues across all 9 required types)
 * -------------------------------------------------------------------------- */

export const DEMO_DRC_RUN_ID = 'drcrun:demo-001';

export const initialIssues: DesignRuleIssue[] = [
  {
    id: 'drc:1',
    name: 'PG unconnected',
    type: 'unconnected-net',
    typeLabel: 'Unconnected Net',
    severity: 'error',
    title: 'PG net has an unrouted connection',
    description: 'Net PG (power-good) is not fully routed in the demo board: 1 unconnected item remains.',
    ruleId: 'rule:track-min',
    ruleName: 'Minimum track width',
    netId: 'net:pg',
    netName: 'PG',
    layerId: 'F.Cu',
    anchor: { kind: 'pad', objectId: 'pad:U1:5:4', x: mm(14.0), y: mm(13.365), layer: 'F.Cu' },
    objectIds: ['pad:U1:5:4', 'pad:R6:1:0'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Route PG from U1 pin 5 to R6 pad 1 (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:2',
    name: 'GND unconnected',
    type: 'unconnected-net',
    typeLabel: 'Unconnected Net',
    severity: 'error',
    title: 'GND net has an unrouted connection',
    description: 'Net GND is not fully routed in the demo board: 1 unconnected item remains.',
    ruleId: 'rule:track-min',
    ruleName: 'Minimum track width',
    netId: 'net:gnd',
    netName: 'GND',
    layerId: 'B.Cu',
    anchor: { kind: 'via', objectId: 'via:gnd:30.00:14.00', x: mm(30.0), y: mm(14.0), layer: 'B.Cu' },
    objectIds: ['via:gnd:30.00:14.00'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Connect the GND via at (30.0, 14.0) to the bottom pour (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:3',
    name: 'VOUT_SENSE unconnected',
    type: 'unconnected-net',
    typeLabel: 'Unconnected Net',
    severity: 'error',
    title: 'VOUT_SENSE net is unrouted',
    description: 'Net VOUT_SENSE exists in the demo schematic but has no routed path on the board.',
    ruleId: 'rule:track-min',
    ruleName: 'Minimum track width',
    netId: 'net:vout_sense',
    netName: 'VOUT_SENSE',
    layerId: 'B.Cu',
    anchor: { kind: 'footprint', objectId: 'fpinst:R6', x: mm(6.5), y: mm(27.5), layer: 'B.Cu' },
    objectIds: ['fpinst:R6'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Add a route from R6 pad 2 to TP1 (demo suggestion; TP1 has no footprint in demo).',
    demo: 'demo',
  },
  {
    id: 'drc:4',
    name: 'FB clearance near U1',
    type: 'clearance',
    typeLabel: 'Clearance Warning',
    severity: 'warning',
    title: 'Clearance 0.16 mm < 0.20 mm (FB track / GND track)',
    description: 'Demo clearance check: FB track on B.Cu is closer than the 0.20 mm rule to the GND track segment near (8.0, 17.0).',
    ruleId: 'rule:clearance-min',
    ruleName: 'Minimum copper clearance',
    netId: 'net:gnd',
    netName: 'GND',
    layerId: 'B.Cu',
    anchor: { kind: 'track', objectId: 'trk:25', x: mm(8.0), y: mm(17.0), layer: 'B.Cu' },
    objectIds: ['trk:25', 'trk:30'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Move the FB route further from the GND track segment (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:5',
    name: 'Thin EN track',
    type: 'track-width',
    typeLabel: 'Track Width Warning',
    severity: 'warning',
    title: 'Track width 0.12 mm < 0.15 mm',
    description: 'Demo width check: EN signal track is narrower than the 0.15 mm minimum.',
    ruleId: 'rule:track-min',
    ruleName: 'Minimum track width',
    netId: 'net:en',
    netName: 'EN',
    layerId: 'F.Cu',
    anchor: { kind: 'track', objectId: 'trk:34', x: mm(9.2), y: mm(18.0), layer: 'F.Cu' },
    objectIds: ['trk:34'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Widen the EN track to at least 0.15 mm (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:6',
    name: 'Board outline corner gap',
    type: 'board-outline',
    typeLabel: 'Board Outline Warning',
    severity: 'info',
    title: 'Board outline corner radius check (demo)',
    description: 'Demo outline check: the board outline uses a 1.5 mm corner radius; confirm the intended outline on Edge.Cuts.',
    ruleId: 'rule:copper-edge',
    ruleName: 'Copper to board edge',
    netId: undefined,
    netName: undefined,
    layerId: 'Edge.Cuts',
    anchor: { kind: 'outline', objectId: 'board:main', x: mm(0), y: mm(0), layer: 'Edge.Cuts' },
    objectIds: ['board:main'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Review board outline in Edge.Cuts (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:7',
    name: 'Connector near outline',
    type: 'copper-to-edge',
    typeLabel: 'Copper to Edge Warning',
    severity: 'error',
    title: 'Copper to edge 0.20 mm < 0.50 mm at J1',
    description: 'Demo edge check: J1 pad 2 copper is within the 0.50 mm copper-to-edge rule of the left board edge.',
    ruleId: 'rule:copper-edge',
    ruleName: 'Copper to board edge',
    netId: 'net:gnd',
    netName: 'GND',
    layerId: 'F.Cu',
    anchor: { kind: 'pad', objectId: 'pad:J1:2:1', x: mm(5.0), y: mm(17.54), layer: 'F.Cu' },
    objectIds: ['pad:J1:2:1', 'fpinst:J1'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Move J1 inboard or adjust the edge clearance rule (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:8',
    name: 'Moved footprint overlap',
    type: 'component-overlap',
    typeLabel: 'Component Overlap',
    severity: 'warning',
    title: 'R1 courtyard overlaps J2 courtyard',
    description: 'Demo placement check: R1 courtyard overlaps J2 courtyard after the demo move of R1.',
    ruleId: 'rule:track-min',
    ruleName: 'Minimum track width',
    netId: 'net:vout5',
    netName: '+5V',
    layerId: 'F.Cu',
    anchor: { kind: 'footprint', objectId: 'fpinst:R1', x: mm(36.0), y: mm(12.6), layer: 'F.Cu' },
    objectIds: ['fpinst:R1', 'fpinst:J2'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Move R1 away from J2 courtyard (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:9',
    name: 'TP1 missing footprint',
    type: 'missing-footprint',
    typeLabel: 'Missing Footprint',
    severity: 'warning',
    title: 'TP1 has no footprint on the PCB',
    description: 'Demo mapping check: schematic component TP1 (VOUT_SENSE test point) has no linked footprint in the demo board.',
    ruleId: undefined,
    ruleName: undefined,
    netId: 'net:vout_sense',
    netName: 'VOUT_SENSE',
    layerId: undefined,
    anchor: { kind: 'footprint', objectId: 'cmp:tp1', x: mm(36.0), y: mm(26.0), layer: 'F.Cu' },
    objectIds: ['cmp:tp1'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Assign a footprint to TP1 or remove it from the schematic (demo suggestion).',
    demo: 'demo',
  },
  {
    id: 'drc:10',
    name: 'Small annular ring via',
    type: 'annular-ring',
    typeLabel: 'Annular Ring Warning',
    severity: 'warning',
    title: 'Annular ring 0.15 mm on via at (18.26, 20.0)',
    description: 'Demo via check: via on SW at (18.26, 20.0) has a 0.15 mm annular ring; confirm minimum annular ring rule.',
    ruleId: 'rule:annular-ring',
    ruleName: 'Annular ring',
    netId: 'net:sw',
    netName: 'SW',
    layerId: 'F.Cu',
    anchor: { kind: 'via', objectId: 'via:sw:18.26:20.00', x: mm(18.26), y: mm(20.0), layer: 'F.Cu' },
    objectIds: ['via:sw:18.26:20.00'],
    status: 'open',
    detectedAt: '2026-12-16T19:30:00+08:00',
    runId: DEMO_DRC_RUN_ID,
    suggestion: 'Increase via diameter to 0.7 mm or larger (demo suggestion).',
    demo: 'demo',
  },
];

export const initialDrcRuns: DrcRun[] = [
  {
    id: DEMO_DRC_RUN_ID,
    startedAt: '2026-12-16T19:30:00+08:00',
    durationMs: 120,
    state: 'completed',
    summary: { error: 4, warning: 5, info: 1, total: 10 },
    demo: 'demo',
  },
];

/* ----------------------------------------------------------------------------
 * Standards placeholders
 * -------------------------------------------------------------------------- */

export const standards: StandardRef[] = [
  { id: 'std:ipc-2221', code: 'IPC-2221', name: 'Generic Standard on Printed Board Design', domain: '通用 PCB 设计 / Generic PCB design', status: 'placeholder', statusLabel: 'Placeholder', relatedRuleIds: ['rule:clearance-min', 'rule:track-min', 'rule:via-diameter', 'rule:copper-edge'], relatedRules: ['Minimum copper clearance', 'Minimum track width', 'Via diameter', 'Copper to board edge'], note: 'Reserved association only. No standard text is reproduced or adopted.', demo: 'demo' },
  { id: 'std:ipc-2222', code: 'IPC-2222', name: 'Sectional Design Standard for Rigid Organic Printed Boards', domain: '刚性 PCB 设计 / Rigid PCB design', status: 'placeholder', statusLabel: 'Placeholder', relatedRuleIds: ['rule:annular-ring', 'rule:copper-edge-pour'], relatedRules: ['Annular ring', 'Copper pour to edge'], note: 'Reserved association only. No standard text is reproduced or adopted.', demo: 'demo' },
  { id: 'std:ipc-2152', code: 'IPC-2152', name: 'Standard for Determining Current Carrying Capacity in Printed Board Design', domain: '导体载流与热设计 / Current carrying & thermal', status: 'pending-review', statusLabel: 'Pending Review', relatedRuleIds: ['rule:track-highcurrent', 'rule:track-power', 'rule:clearance-highcurrent'], relatedRules: ['High-current track width', 'Power net track width', 'High-current clearance'], note: 'Association reserved; review pending. Not a current-capacity or thermal validation.', demo: 'demo' },
  { id: 'std:ipc-7351', code: 'IPC-7351', name: 'Generic Requirement for Surface Mount Design and Land Pattern Standard', domain: 'SMT 焊盘与封装 / SMT pad & footprint', status: 'placeholder', statusLabel: 'Placeholder', relatedRuleIds: ['rule:mask-clearance'], relatedRules: ['Solder mask clearance'], note: 'Reserved association only. Footprint data in this demo is illustrative and not IPC-7351 validated.', demo: 'demo' },
  { id: 'std:ipc-2612', code: 'IPC-2612', name: 'Sectional Requirements for Electronic Diagram Documentation', domain: '原理图文档 / Schematic documentation', status: 'placeholder', statusLabel: 'Placeholder', relatedRuleIds: [], relatedRules: [], note: 'Reserved association only. Schematic UI is illustrative.', demo: 'demo' },
  { id: 'std:ipc-2581', code: 'IPC-2581', name: 'Generic Requirements for Printed Board Assembly Products Manufacturing Description Data and Transfer Methodology', domain: '制造数据交换 / Manufacturing data exchange', status: 'not-adopted', statusLabel: 'Not Adopted', relatedRuleIds: [], relatedRules: [], note: 'Reserved association only. No IPC-2581 output is generated in this phase.', demo: 'demo' },
];

/* ----------------------------------------------------------------------------
 * BOM (demo)
 * -------------------------------------------------------------------------- */

export const bomItems: BomItem[] = [
  { id: 'bom:u1', name: 'Buck Controller IC', reference: 'U1', value: 'BUCK-CTRL-01', footprint: 'SOIC-8', manufacturer: 'Demo-Parts', mpn: 'DP-IC-BUCK01', quantity: 1, category: 'ic', categoryLabel: 'IC', description: 'Synchronous buck controller, 24 V input class (demo)', lifecycle: 'demo', ratingNote: 'Not a validated specification', componentId: 'cmp:u1', demo: 'demo' },
  { id: 'bom:l1', name: 'Power Inductor', reference: 'L1', value: '4.7µH', footprint: 'L_Sunlord_SWPA6045S', manufacturer: 'Demo-Parts', mpn: 'DP-L-4U7-6045', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'Shielded power inductor 4.7 µH (demo)', lifecycle: 'demo', ratingNote: 'Saturation ≥ 6 A (demo value, not validated)', componentId: 'cmp:l1', demo: 'demo' },
  { id: 'bom:d1', name: 'Schottky Diode', reference: 'D1', value: 'SS34', footprint: 'D_SMA', manufacturer: 'Demo-Parts', mpn: 'DP-D-SS34', quantity: 1, category: 'diode', categoryLabel: 'Diode', description: 'Schottky diode 40 V 3 A (demo)', lifecycle: 'demo', componentId: 'cmp:d1', demo: 'demo' },
  { id: 'bom:c1', name: 'Capacitor 10µF', reference: 'C1', value: '10µF', footprint: 'C_1206', manufacturer: 'Demo-Parts', mpn: 'DP-C-10U-1206', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'MLCC 10 µF 25 V 1206 (demo)', lifecycle: 'demo', componentId: 'cmp:c1', demo: 'demo' },
  { id: 'bom:c2', name: 'Capacitor 10µF', reference: 'C2', value: '10µF', footprint: 'C_1206', manufacturer: 'Demo-Parts', mpn: 'DP-C-10U-1206', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'MLCC 10 µF 25 V 1206 (demo)', lifecycle: 'demo', componentId: 'cmp:c2', demo: 'demo' },
  { id: 'bom:c3', name: 'Capacitor 100nF', reference: 'C3', value: '100nF', footprint: 'R_0603', manufacturer: 'Demo-Parts', mpn: 'DP-C-100N-0603', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'X7R 100 nF 50 V 0603 (demo)', lifecycle: 'demo', componentId: 'cmp:c3', demo: 'demo' },
  { id: 'bom:c4', name: 'Capacitor 22µF', reference: 'C4', value: '22µF', footprint: 'C_1206', manufacturer: 'Demo-Parts', mpn: 'DP-C-22U-1206', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'MLCC 22 µF 10 V 1206 (demo)', lifecycle: 'demo', componentId: 'cmp:c4', demo: 'demo' },
  { id: 'bom:c5', name: 'Capacitor 22µF', reference: 'C5', value: '22µF', footprint: 'C_1206', manufacturer: 'Demo-Parts', mpn: 'DP-C-22U-1206', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'MLCC 22 µF 10 V 1206 (demo)', lifecycle: 'demo', componentId: 'cmp:c5', demo: 'demo' },
  { id: 'bom:c6', name: 'Capacitor 4.7nF', reference: 'C6', value: '4.7nF', footprint: 'R_0603', manufacturer: 'Demo-Parts', mpn: 'DP-C-4N7-0603', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'C0G 4.7 nF 50 V 0603 (demo)', lifecycle: 'demo', componentId: 'cmp:c6', demo: 'demo' },
  { id: 'bom:r1', name: 'Resistor 10k', reference: 'R1', value: '10k', footprint: 'R_0603', manufacturer: 'Demo-Parts', mpn: 'DP-R-10K-0603', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'Thick film resistor 10 kΩ 1% 0603 (demo)', lifecycle: 'demo', componentId: 'cmp:r1', demo: 'demo' },
  { id: 'bom:r2', name: 'Resistor 2.2Ω', reference: 'R2', value: '2.2Ω', footprint: 'R_0603', manufacturer: 'Demo-Parts', mpn: 'DP-R-2R2-0603', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'Current-limit resistor 2.2 Ω 0603 (demo)', lifecycle: 'demo', componentId: 'cmp:r2', demo: 'demo' },
  { id: 'bom:r3', name: 'Resistor 100k', reference: 'R3', value: '100k', footprint: 'R_0603', manufacturer: 'Demo-Parts', mpn: 'DP-R-100K-0603', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'Thick film resistor 100 kΩ 1% 0603 (demo)', lifecycle: 'demo', componentId: 'cmp:r3', demo: 'demo' },
  { id: 'bom:r4', name: 'Resistor 20k', reference: 'R4', value: '20k', footprint: 'R_0603', manufacturer: 'Demo-Parts', mpn: 'DP-R-20K-0603', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'Thick film resistor 20 kΩ 1% 0603 (demo)', lifecycle: 'demo', componentId: 'cmp:r4', demo: 'demo' },
  { id: 'bom:r6', name: 'Resistor 10k', reference: 'R6', value: '10k', footprint: 'R_0603', manufacturer: 'Demo-Parts', mpn: 'DP-R-10K-0603', quantity: 1, category: 'passive', categoryLabel: 'Passive', description: 'Thick film resistor 10 kΩ 1% 0603 (demo)', lifecycle: 'demo', componentId: 'cmp:r6', demo: 'demo' },
  { id: 'bom:j1', name: 'Screw Terminal 2P', reference: 'J1', value: '24V IN', footprint: 'Conn_01x02_P5.08mm', manufacturer: 'Demo-Parts', mpn: 'DP-J-2P-508', quantity: 1, category: 'connector', categoryLabel: 'Connector', description: '2-pin screw terminal 5.08 mm pitch (demo)', lifecycle: 'demo', componentId: 'cmp:j1', demo: 'demo' },
  { id: 'bom:j2', name: 'Screw Terminal 2P', reference: 'J2', value: '5V OUT', footprint: 'Conn_01x02_P5.08mm', manufacturer: 'Demo-Parts', mpn: 'DP-J-2P-508', quantity: 1, category: 'connector', categoryLabel: 'Connector', description: '2-pin screw terminal 5.08 mm pitch (demo)', lifecycle: 'demo', componentId: 'cmp:j2', demo: 'demo' },
];

/* ----------------------------------------------------------------------------
 * Manufacturing readiness
 * -------------------------------------------------------------------------- */

export function buildReadiness(): ManufacturingReadiness {
  return {
    items: [
      { id: 'ready:1', key: 'bom', label: 'BOM completeness', state: 'needs-review', detail: '16 demo components; TP1 has no footprint (demo). MPNs are illustrative.', linkedDoc: 'reports' },
      { id: 'ready:2', key: 'drc', label: 'DRC results', state: 'not-validated', detail: 'Demo check results only — not a real DRC validation. 4 errors / 5 warnings / 1 info.', linkedDoc: 'drc' },
      { id: 'ready:3', key: 'stackup', label: 'Layer stack & materials', state: 'needs-review', detail: 'Demo stack: 2-layer FR-4 1.6 mm, ENIG placeholder. Not impedance/manufacturing validated.', linkedDoc: 'layerstack' },
      { id: 'ready:4', key: 'placement', label: 'Placement review', state: 'in-progress', detail: 'Demo placement only; thermal/EMI review not performed.', linkedDoc: 'pcb' },
      { id: 'ready:5', key: 'routing', label: 'Routing & connectivity', state: 'in-progress', detail: 'Demo routing: 4 unconnected items across PG/GND/VOUT_SENSE/BOOT (demo state).', linkedDoc: 'pcb' },
      { id: 'ready:6', key: 'eco', label: 'Schematic ↔ PCB sync', state: 'needs-review', detail: 'Demo ECO comparison pending review (4 differences).', linkedDoc: 'eco' },
      { id: 'ready:7', key: 'simulation', label: 'Electrical simulation', state: 'not-started', detail: 'Not performed in UI demo (no real SPICE simulation).', linkedDoc: 'reports' },
      { id: 'ready:8', key: 'engineering', label: 'Professional engineering sign-off', state: 'not-started', detail: 'Required before any manufacturing release. Not part of the UI demo.', linkedDoc: 'reports' },
    ],
    overall: 'not-validated',
    demoOnly: true,
    note: 'Demo readiness dashboard — no formal manufacturing output is produced.',
  };
}

export const mmToDisplay = (nm: number): string => (nm / 1_000_000).toFixed(2);
