// SPDX-License-Identifier: Apache-2.0
// OpenPCB Static Checks (P1-001) — independent static checks implemented by OpenPCB on parsed
// real KiCad data. NOT KiCad official DRC/ERC (kicad-cli is not available in this environment and
// was not installed). Results are explicitly labelled and must never be presented as official
// verification or as a manufacturing sign-off.
import type { PcbData, ProData, SchData, PcbPad } from './model';
import { naturalCompareRef } from './model';
import type { MappingResult, NetlistComparison, PcbNetlist, SchNetlist } from './netlist';
import type { KicadProject } from '../kicad/types';

export type CheckSeverity = 'error' | 'warning' | 'info';
export type CheckCategory = 'mapping' | 'netlist' | 'geometry' | 'consistency' | 'data';

export interface CheckRule {
  id: string;
  title: string;
  severity: CheckSeverity;
  category: CheckCategory;
  /** What data the rule is based on. */
  basis: string;
}

export const CHECK_RULES: CheckRule[] = [
  { id: 'OP-PCB-MISSING', title: '未找到 PCB 文件', severity: 'error', category: 'data', basis: '工程扫描 / manifest' },
  { id: 'OP-MAP-SCH-NO-PCB', title: '原理图器件缺少 PCB 封装映射', severity: 'error', category: 'mapping', basis: '位号关联（OpenPCB 解析）' },
  { id: 'OP-MAP-PCB-NO-SCH', title: 'PCB 封装无原理图器件对应', severity: 'warning', category: 'mapping', basis: '位号关联（OpenPCB 解析）' },
  { id: 'OP-MAP-FOOTPRINT-MISMATCH', title: '原理图 Footprint 属性与 PCB 封装不一致', severity: 'warning', category: 'mapping', basis: '位号关联（OpenPCB 解析）' },
  { id: 'OP-MAP-VALUE-MISMATCH', title: '原理图 Value 与 PCB Value 不一致', severity: 'warning', category: 'mapping', basis: '位号关联（OpenPCB 解析）' },
  { id: 'OP-SCH-DUP-REF', title: '原理图位号重复（同一单元）', severity: 'error', category: 'mapping', basis: '原理图符号解析' },
  { id: 'OP-PCB-DUP-REF', title: 'PCB 位号重复', severity: 'error', category: 'mapping', basis: 'PCB 封装解析' },
  { id: 'OP-SCH-MISSING-VALUE', title: '原理图器件缺少 Value', severity: 'warning', category: 'mapping', basis: '原理图符号属性' },
  { id: 'OP-SCH-MISSING-FOOTPRINT', title: '原理图器件缺少 Footprint 属性', severity: 'warning', category: 'mapping', basis: '原理图符号属性' },
  { id: 'OP-PCB-MISSING-VALUE', title: 'PCB 封装缺少 Value', severity: 'warning', category: 'mapping', basis: 'PCB 封装属性' },
  { id: 'OP-PCB-NO-EDGE', title: '缺少板框（Edge.Cuts）', severity: 'error', category: 'geometry', basis: 'PCB Edge.Cuts 图形' },
  { id: 'OP-PCB-NET-UNROUTED', title: '网络无可用的走线/过孔/铺铜连接', severity: 'warning', category: 'netlist', basis: 'PCB 网络/走线/过孔/铺铜（启发式）' },
  { id: 'OP-PCB-NET-NO-PADS', title: '网络表中存在无焊盘网络', severity: 'warning', category: 'netlist', basis: 'PCB 网络表 + 焊盘' },
  { id: 'OP-PCB-NET-SINGLE-PIN', title: '单引脚网络', severity: 'info', category: 'netlist', basis: 'PCB 焊盘网络' },
  { id: 'OP-PCB-PAD-NO-NET', title: '焊盘未分配网络', severity: 'info', category: 'netlist', basis: 'PCB 焊盘' },
  { id: 'OP-GEO-TRACK-WIDTH', title: '走线宽度低于工程设置的最小线宽', severity: 'warning', category: 'geometry', basis: '.kicad_pro design_settings.rules.min_track_width' },
  { id: 'OP-GEO-VIA-DIAMETER', title: '过孔外径低于工程设置的最小过孔直径', severity: 'warning', category: 'geometry', basis: '.kicad_pro design_settings.rules.min_via_diameter' },
  { id: 'OP-GEO-VIA-ANNULAR', title: '过孔环宽低于工程设置的最小环宽', severity: 'warning', category: 'geometry', basis: '.kicad_pro design_settings.rules.min_via_annular_width' },
  { id: 'OP-GEO-TH-DRILL', title: '通孔钻孔低于工程设置的最小钻孔直径', severity: 'warning', category: 'geometry', basis: '.kicad_pro design_settings.rules.min_through_hole_diameter' },
  { id: 'OP-NETLIST-MISMATCH', title: '原理图派生网络与 PCB 保存网络不一致', severity: 'warning', category: 'netlist', basis: 'OpenPCB 网表对比（非 KiCad 官方网表）' },
  { id: 'OP-NETLIST-PARTIAL', title: '网表对比为部分结果', severity: 'info', category: 'netlist', basis: 'OpenPCB 网表解析限制（总线/层级近似）' },
];

/** Explicit list of what these checks do NOT cover (shown in the UI). */
export const CHECK_NOT_COVERED: string[] = [
  'KiCad 官方 DRC/ERC 引擎规则（本机无 kicad-cli；未安装系统软件）',
  '铜层/焊盘/走线/丝印/板边的间距（clearance）与短路检查（需完整几何引擎与规则参数）',
  '电气规则 ERC（引脚类型、电源驱动、输出冲突、未连接引脚等）',
  '差分对、阻抗、长度匹配、时序、热、EMC 规则',
  '铺铜连通性/孤岛/死铜、泪滴、盲埋孔/微孔、阻焊桥等制造规则',
  '原理图总线展开（bus）、隐藏电源引脚、多单元/重复实例的完整 KiCad 语义',
  '与 KiCad 官方 netlist 的一致性（无官方工具可调用）',
];

export interface CheckObject {
  kind: 'component' | 'net' | 'pad' | 'track' | 'via' | 'board';
  ref?: string;
  net?: string;
  layer?: string;
  x?: number;
  y?: number;
  detail?: string;
}

export interface CheckFinding {
  ruleId: string;
  ruleTitle: string;
  severity: CheckSeverity;
  category: CheckCategory;
  message: string;
  objects: CheckObject[];
  /** true when this finding is an aggregate of truncated items */
  aggregate?: boolean;
  /** number of underlying items for aggregates */
  count?: number;
  basis: string;
}

export interface ChecksInput {
  project: Pick<KicadProject, 'pcb' | 'schematicRoot' | 'sheetFiles' | 'sheetInstanceCount'>;
  pcb: PcbData | null;
  pro: ProData | null;
  mapping: MappingResult;
  pcbNetlist: PcbNetlist | null;
  schNetlist: SchNetlist | null;
  comparison: NetlistComparison | null;
  schematics: Map<string, SchData>;
}

export interface ChecksResult {
  source: 'OpenPCB Static Checks';
  official: false;
  checkedAt: string;
  durationMs: number;
  rules: CheckRule[];
  findings: CheckFinding[];
  errors: number;
  warnings: number;
  infos: number;
  rulesRun: number;
  skipped: Array<{ ruleId: string; reason: string }>;
  notCovered: string[];
  unavailable: string[];
  limits: string[];
  summary: string;
}

const MAX_PER_RULE = 30;

function ruleById(id: string): CheckRule {
  const r = CHECK_RULES.find((x) => x.id === id);
  if (!r) throw new Error(`unknown rule ${id}`);
  return r;
}

export function runStaticChecks(input: ChecksInput): ChecksResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const findings: CheckFinding[] = [];
  const skipped: Array<{ ruleId: string; reason: string }> = [];
  const limits: string[] = [];
  const usedRules = new Set<string>();

  const push = (ruleId: string, message: string, objects: CheckObject[], opts: { aggregate?: boolean; count?: number } = {}) => {
    const r = ruleById(ruleId);
    usedRules.add(ruleId);
    findings.push({ ruleId, ruleTitle: r.title, severity: r.severity, category: r.category, message, objects, basis: r.basis, ...opts });
  };
  const pushCapped = (ruleId: string, items: Array<{ message: string; objects: CheckObject[] }>, aggregateMessage: (n: number) => string) => {
    const r = ruleById(ruleId);
    if (!items.length) return;
    usedRules.add(ruleId);
    const shown = items.slice(0, MAX_PER_RULE);
    for (const it of shown) push(ruleId, it.message, it.objects);
    if (items.length > MAX_PER_RULE) {
      push(ruleId, aggregateMessage(items.length - MAX_PER_RULE), [], { aggregate: true, count: items.length - MAX_PER_RULE });
    }
    void r;
  };

  /* ------------------------------- data ------------------------------- */
  if (!input.pcb) {
    push('OP-PCB-MISSING', '未在工程目录中找到 .kicad_pcb 文件：板级检查（网络/几何/映射）未执行', [{ kind: 'board' }]);
  }

  /* ----------------------------- mapping ------------------------------ */
  const comps = input.mapping.components;
  const schOnly = comps.filter((c) => c.status === 'sch-only');
  pushCapped(
    'OP-MAP-SCH-NO-PCB',
    schOnly.map((c) => ({
      message: `原理图器件 ${c.ref}（Value=${c.value || '—'}，Footprint=${c.schFootprint || '—'}）在 PCB 中无对应封装`,
      objects: [{ kind: 'component', ref: c.ref }],
    })),
    (n) => `另有 ${n} 个原理图器件在 PCB 中无对应封装（仅列出前 ${MAX_PER_RULE} 条）`,
  );
  const pcbOnly = comps.filter((c) => c.status === 'pcb-only');
  pushCapped(
    'OP-MAP-PCB-NO-SCH',
    pcbOnly.map((c) => ({
      message: `PCB 封装 ${c.ref}（${c.footprint || '—'}）在原理图中无对应器件`,
      objects: [{ kind: 'component', ref: c.ref }],
    })),
    (n) => `另有 ${n} 个 PCB 封装在原理图中无对应器件（仅列出前 ${MAX_PER_RULE} 条）`,
  );
  pushCapped(
    'OP-MAP-FOOTPRINT-MISMATCH',
    comps
      .filter((c) => c.footprintMismatch)
      .map((c) => ({
        message: `${c.ref} 封装不一致：原理图 Footprint="${c.schFootprint}"，PCB 封装="${c.pcbFootprint}"`,
        objects: [{ kind: 'component', ref: c.ref }],
      })),
    (n) => `另有 ${n} 个器件的原理图 Footprint 与 PCB 封装不一致（仅列出前 ${MAX_PER_RULE} 条）`,
  );
  pushCapped(
    'OP-MAP-VALUE-MISMATCH',
    comps
      .filter((c) => c.valueMismatch)
      .map((c) => ({
        message: `${c.ref} Value 不一致：原理图="${c.schValue}"，PCB="${c.pcbValue}"`,
        objects: [{ kind: 'component', ref: c.ref }],
      })),
    (n) => `另有 ${n} 个器件的原理图 Value 与 PCB Value 不一致（仅列出前 ${MAX_PER_RULE} 条）`,
  );

  /* --------------------------- schematic checks ------------------------ */
  const schDuplicateRefs: Array<{ ref: string; n: number }> = [];
  const schDupMap = new Map<string, number>();
  const schMissingValue: string[] = [];
  const schMissingFootprint: string[] = [];
  const schRefSeen = new Set<string>();
  for (const sch of input.schematics.values()) {
    for (const s of sch.symbols) {
      if (!s.ref || s.ref.startsWith('#')) continue;
      const key = `${s.ref}#${s.unit}`;
      schDupMap.set(key, (schDupMap.get(key) ?? 0) + 1);
      if (schRefSeen.has(s.ref)) continue;
      schRefSeen.add(s.ref);
      if (!s.value.trim()) schMissingValue.push(s.ref);
      if (s.onBoard && !s.footprint.trim()) schMissingFootprint.push(s.ref);
    }
  }
  for (const [key, n] of schDupMap) {
    if (n > 1) schDuplicateRefs.push({ ref: key.replace(/#\d+$/, ''), n });
  }
  pushCapped(
    'OP-SCH-DUP-REF',
    schDuplicateRefs.map((d) => ({ message: `原理图位号 ${d.ref} 重复（同一单元出现 ${d.n} 次）`, objects: [{ kind: 'component', ref: d.ref }] })),
    (n) => `另有 ${n} 个原理图位号重复（仅列出前 ${MAX_PER_RULE} 条）`,
  );
  pushCapped(
    'OP-SCH-MISSING-VALUE',
    schMissingValue.map((r) => ({ message: `原理图器件 ${r} 的 Value 为空`, objects: [{ kind: 'component', ref: r }] })),
    (n) => `另有 ${n} 个原理图器件缺少 Value（仅列出前 ${MAX_PER_RULE} 条）`,
  );
  pushCapped(
    'OP-SCH-MISSING-FOOTPRINT',
    schMissingFootprint.map((r) => ({ message: `原理图器件 ${r} 缺少 Footprint 属性（on_board=yes）`, objects: [{ kind: 'component', ref: r }] })),
    (n) => `另有 ${n} 个原理图器件缺少 Footprint 属性（仅列出前 ${MAX_PER_RULE} 条）`,
  );

  /* ------------------------------ PCB checks --------------------------- */
  if (input.pcb) {
    const pcb = input.pcb;
    // duplicate refs
    const pcbRefs = new Map<string, number>();
    for (const fp of pcb.footprints) {
      if (!fp.ref) continue;
      pcbRefs.set(fp.ref, (pcbRefs.get(fp.ref) ?? 0) + 1);
    }
    pushCapped(
      'OP-PCB-DUP-REF',
      Array.from(pcbRefs.entries())
        .filter(([, n]) => n > 1)
        .map(([ref, n]) => ({ message: `PCB 位号 ${ref} 重复（${n} 个封装）`, objects: [{ kind: 'component', ref }] })),
      (n) => `另有 ${n} 个 PCB 位号重复（仅列出前 ${MAX_PER_RULE} 条）`,
    );
    // PCB missing value
    const noVal = pcb.footprints.filter((f) => f.ref && !f.ref.startsWith('(') && !f.value.trim());
    pushCapped(
      'OP-PCB-MISSING-VALUE',
      noVal.map((f) => ({ message: `PCB 封装 ${f.ref}（${f.libId || '—'}）的 Value 为空`, objects: [{ kind: 'component', ref: f.ref }] })),
      (n) => `另有 ${n} 个 PCB 封装缺少 Value（仅列出前 ${MAX_PER_RULE} 条）`,
    );
    // edge cuts
    if (!pcb.edgeCuts.length || !pcb.boardBBox) {
      push('OP-PCB-NO-EDGE', 'PCB 中没有 Edge.Cuts 板框图形（gr_line/gr_rect/gr_arc/…）', [{ kind: 'board' }]);
    } else {
      limits.push(`板框包围盒（由 Edge.Cuts 图形坐标推算，OpenPCB 解析）：x ${pcb.boardBBox.x1.toFixed(2)}–${pcb.boardBBox.x2.toFixed(2)} mm，y ${pcb.boardBBox.y1.toFixed(2)}–${pcb.boardBBox.y2.toFixed(2)} mm`);
    }
    // net checks
    const nets = input.pcbNetlist?.nets ?? [];
    pushCapped(
      'OP-PCB-NET-UNROUTED',
      nets
        .filter((n) => n.noRoutingCopper)
        .map((n) => ({
          message: `网络 "${n.name}" 有 ${n.pins.length} 个焊盘，但未发现走线/过孔/铺铜连接（启发式；未考虑内层/未填充铺铜/自定义连接）`,
          objects: [{ kind: 'net', net: n.name, detail: n.pins.slice(0, 8).map((p) => `${p.ref}.${p.pin}`).join(', ') }],
        })),
      (n) => `另有 ${n} 个网络未发现走线/过孔/铺铜连接（仅列出前 ${MAX_PER_RULE} 条）`,
    );
    pushCapped(
      'OP-PCB-NET-NO-PADS',
      nets
        .filter((n) => n.pins.length === 0)
        .map((n) => ({ message: `网络 "${n.name}" 已定义但没有任何焊盘`, objects: [{ kind: 'net', net: n.name }] })),
      (n) => `另有 ${n} 个无焊盘网络（仅列出前 ${MAX_PER_RULE} 条）`,
    );
    const singlePin = nets.filter((n) => n.pins.length === 1);
    if (singlePin.length) {
      push('OP-PCB-NET-SINGLE-PIN', `发现 ${singlePin.length} 个单引脚网络（${singlePin.slice(0, 8).map((n) => n.name).join(', ')}${singlePin.length > 8 ? '…' : ''}）`, singlePin.slice(0, 8).map((n) => ({ kind: 'net', net: n.name })));
    }
    const noNetPads = input.pcbNetlist?.padNoNet ?? [];
    if (noNetPads.length) {
      push(
        'OP-PCB-PAD-NO-NET',
        `发现 ${noNetPads.length} 个焊盘未分配网络（${noNetPads.slice(0, 8).map((p) => `${p.ref}.${p.pin}`).join(', ')}${noNetPads.length > 8 ? '…' : ''}）`,
        noNetPads.slice(0, 12).map((p) => ({ kind: 'pad', ref: p.ref, detail: p.pin })),
      );
    }

    /* ---------------------- geometric rule checks ---------------------- */
    const rules = input.pro?.rules;
    if (!rules) {
      skipped.push({ ruleId: 'OP-GEO-TRACK-WIDTH', reason: '未找到可解析的 .kicad_pro 设计规则' });
      skipped.push({ ruleId: 'OP-GEO-VIA-DIAMETER', reason: '未找到可解析的 .kicad_pro 设计规则' });
      skipped.push({ ruleId: 'OP-GEO-VIA-ANNULAR', reason: '未找到可解析的 .kicad_pro 设计规则' });
      skipped.push({ ruleId: 'OP-GEO-TH-DRILL', reason: '未找到可解析的 .kicad_pro 设计规则' });
    } else {
      const applies = (ruleId: string, value: number | null, reasonWhenMissing: string): value is number => {
        if (value === null || value <= 0) {
          skipped.push({ ruleId, reason: reasonWhenMissing });
          return false;
        }
        return true;
      };
      if (applies('OP-GEO-TRACK-WIDTH', rules.minTrackWidth, '工程规则未设置 min_track_width（或为 0）')) {
        const minW = rules.minTrackWidth as number;
        const bad = pcb.tracks.filter((t) => t.width > 0 && t.width + 1e-6 < minW);
        pushCapped(
          'OP-GEO-TRACK-WIDTH',
          bad.map((t) => ({
            message: `走线宽 ${t.width} mm < 工程最小线宽 ${minW} mm（网络 ${t.netName || '—'}，层 ${t.layer}）`,
            objects: [{ kind: 'track', net: t.netName, layer: t.layer, x: t.x1, y: t.y1, detail: `${t.x1},${t.y1} → ${t.x2},${t.y2}` }],
          })),
          (n) => `另有 ${n} 条走线宽度低于最小线宽 ${minW} mm（仅列出前 ${MAX_PER_RULE} 条）`,
        );
      }
      if (applies('OP-GEO-VIA-DIAMETER', rules.minViaDiameter, '工程规则未设置 min_via_diameter（或为 0）')) {
        const minD = rules.minViaDiameter as number;
        const bad = pcb.vias.filter((v) => v.size > 0 && v.size + 1e-6 < minD);
        pushCapped(
          'OP-GEO-VIA-DIAMETER',
          bad.map((v) => ({
            message: `过孔外径 ${v.size} mm < 工程最小过孔直径 ${minD} mm（网络 ${v.netName || '—'}）`,
            objects: [{ kind: 'via', net: v.netName, x: v.x, y: v.y, detail: `${v.x},${v.y}` }],
          })),
          (n) => `另有 ${n} 个过孔外径低于最小过孔直径 ${minD} mm（仅列出前 ${MAX_PER_RULE} 条）`,
        );
      }
      if (applies('OP-GEO-VIA-ANNULAR', rules.minViaAnnularWidth, '工程规则未设置 min_via_annular_width（或为 0）')) {
        const minA = rules.minViaAnnularWidth as number;
        const bad = pcb.vias.filter((v) => v.size > 0 && v.drill > 0 && (v.size - v.drill) / 2 + 1e-6 < minA);
        pushCapped(
          'OP-GEO-VIA-ANNULAR',
          bad.map((v) => ({
            message: `过孔环宽 ${((v.size - v.drill) / 2).toFixed(3)} mm < 工程最小环宽 ${minA} mm（外径 ${v.size} / 钻孔 ${v.drill}，网络 ${v.netName || '—'}）`,
            objects: [{ kind: 'via', net: v.netName, x: v.x, y: v.y, detail: `${v.x},${v.y}` }],
          })),
          (n) => `另有 ${n} 个过孔环宽低于最小环宽 ${minA} mm（仅列出前 ${MAX_PER_RULE} 条）`,
        );
      }
      if (applies('OP-GEO-TH-DRILL', rules.minThroughHoleDiameter, '工程规则未设置 min_through_hole_diameter（或为 0）')) {
        const minDrill = rules.minThroughHoleDiameter as number;
        const badPads: Array<{ fp: string; pad: PcbPad }> = [];
        for (const fp of pcb.footprints) {
          for (const p of fp.pads) {
            if (p.type === 'thru_hole' && p.drill && p.drill > 0 && p.drill + 1e-6 < minDrill) badPads.push({ fp: fp.ref, pad: p });
          }
        }
        pushCapped(
          'OP-GEO-TH-DRILL',
          badPads.map(({ fp, pad }) => ({
            message: `通孔焊盘 ${fp}.${pad.number} 钻孔 ${pad.drill} mm < 工程最小钻孔直径 ${minDrill} mm（网络 ${pad.netName || '—'}）`,
            objects: [{ kind: 'pad', ref: fp, net: pad.netName, x: pad.x, y: pad.y, detail: pad.number }],
          })),
          (n) => `另有 ${n} 个通孔钻孔低于最小钻孔直径 ${minDrill} mm（仅列出前 ${MAX_PER_RULE} 条）`,
        );
      }
    }
  }

  /* --------------------------- netlist comparison ---------------------- */
  if (input.comparison) {
    const cmp = input.comparison;
    if (cmp.partial) {
      push('OP-NETLIST-PARTIAL', `网表对比为部分结果：${cmp.partialReasons.join('；')}（引脚映射 ${cmp.pinsMapped}/${cmp.pinsInSch}）`, []);
    }
    if (cmp.mismatchedPins.length) {
      const list = cmp.mismatchedPins.slice(0, MAX_PER_RULE);
      for (const p of list) {
        push('OP-NETLIST-MISMATCH', `引脚 ${p.ref}.${p.pin}：原理图派生网络=${p.schNet}，PCB 网络=${p.pcbNet ?? '（无）'}`, [{ kind: 'pad', ref: p.ref, net: p.pcbNet ?? undefined, detail: `${p.ref}.${p.pin}` }]);
      }
      if (cmp.mismatchedPins.length > MAX_PER_RULE) {
        push('OP-NETLIST-MISMATCH', `另有 ${cmp.mismatchedPins.length - MAX_PER_RULE} 个引脚网络不一致（仅列出前 ${MAX_PER_RULE} 条）`, [], { aggregate: true, count: cmp.mismatchedPins.length - MAX_PER_RULE });
      }
    }
  } else {
    skipped.push({ ruleId: 'OP-NETLIST-MISMATCH', reason: '未生成原理图派生网表（无原理图或解析失败）' });
  }

  const allFindings = findings.slice().sort((a, b) => {
    const sev = { error: 0, warning: 1, info: 2 } as Record<CheckSeverity, number>;
    return sev[a.severity] - sev[b.severity] || a.ruleId.localeCompare(b.ruleId);
  });
  const errors = allFindings.filter((f) => f.severity === 'error').length;
  const warnings = allFindings.filter((f) => f.severity === 'warning').length;
  const infos = allFindings.filter((f) => f.severity === 'info').length;
  const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const runRules = CHECK_RULES.filter((r) => usedRules.has(r.id) || !skipped.some((s) => s.ruleId === r.id));
  const unavailable: string[] = [
    'KiCad 官方 DRC/ERC：本机未安装 KiCad（无 kicad-cli），未调用官方检查；本结果不是 KiCad 官方 DRC/ERC。',
    '官方 netlist / BOM / Gerber 导出：本机无 kicad-cli，未调用官方工具。',
  ];
  const summary = `OpenPCB Static Checks（非 KiCad 官方 DRC/ERC）：错误 ${errors}，警告 ${warnings}，提示 ${infos}；已执行规则 ${runRules.length} 条，跳过 ${skipped.length} 条；未覆盖项 ${CHECK_NOT_COVERED.length} 类。`;
  return {
    source: 'OpenPCB Static Checks',
    official: false,
    checkedAt: new Date().toISOString(),
    durationMs: Number(durationMs.toFixed(1)),
    rules: CHECK_RULES.map((r) => ({ ...r })),
    findings: allFindings,
    errors,
    warnings,
    infos,
    rulesRun: runRules.length,
    skipped,
    notCovered: [...CHECK_NOT_COVERED],
    unavailable,
    limits,
    summary,
  };
}

/** Convenience: natural-sorted unique references mentioned in findings. */
export function findingRefs(findings: CheckFinding[]): string[] {
  const set = new Set<string>();
  for (const f of findings) for (const o of f.objects) if (o.ref) set.add(o.ref);
  return Array.from(set).sort(naturalCompareRef);
}
