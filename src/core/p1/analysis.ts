// SPDX-License-Identifier: Apache-2.0
// P1-001 analysis orchestrator: parses real project files and produces the data used by the
// workflow UI (association/netlist, BOM, OpenPCB static checks, Gerber export, transactions).
// Pure module (no React/Tauri): the caller supplies `readText` and an optional capability probe.
import { isDesktopImportAvailable } from '../kicad/bridge';
import type { KicadProject } from '../kicad/types';
import { buildBom, type BomBuild } from './bom';
import { runStaticChecks, type ChecksResult } from './checks';
import { parsePcb, parsePro, parseSch, type PcbData, type ProData, type SchData } from './model';
import { buildComponentMapping, buildPcbNetlist, buildSchematicNetlist, compareNetlists, type MappingResult, type NetlistComparison, type PcbNetlist, type SchNetlist } from './netlist';

export interface P1Capabilities {
  checked_at: string;
  platform: string;
  kicad_cli: { available: boolean; path: string | null; version: string | null; note: string };
  ngspice: { available: boolean; note: string };
  gerbv: { available: boolean; note: string };
  java: { available: boolean; note: string };
  kicad_webview: { version: string; export_supported: boolean; gerber_parse_supported: boolean; note: string };
  python: { available: boolean; path: string | null; note: string };
  official_tools_note: string;
}

export interface P1Timings {
  readMs: number;
  parseMs: number;
  netlistMs: number;
  mappingMs: number;
  bomMs: number;
  checksMs: number;
  totalMs: number;
}

export interface P1Analysis {
  projectId: string;
  projectName: string;
  root: string;
  pcbFile: string | null;
  proFile: string | null;
  schematicRoot: string | null;
  sheetFiles: string[];
  analyzedAt: string;
  pcb: PcbData | null;
  pro: ProData | null;
  schematics: Map<string, SchData>;
  pcbNetlist: PcbNetlist | null;
  schNetlist: SchNetlist | null;
  comparison: NetlistComparison | null;
  mapping: MappingResult;
  bom: BomBuild;
  checks: ChecksResult;
  timings: P1Timings;
  diagnostics: string[];
  dataSources: {
    pcb: string;
    schematicNetlist: string;
    mapping: string;
    checks: string;
    official: string;
  };
  capabilities: P1Capabilities | null;
}

export interface AnalyzeInput {
  project: Pick<KicadProject, 'projectId' | 'name' | 'root' | 'pcb' | 'schematicRoot' | 'sheetFiles' | 'sheetTree' | 'sheetInstanceCount' | 'files' | 'mode'>;
  readText: (rel: string) => Promise<string | null>;
  capabilities?: P1Capabilities | null;
}

export function defaultCapabilities(): P1Capabilities {
  return {
    checked_at: new Date().toISOString(),
    platform: 'browser/preview',
    kicad_cli: { available: false, path: null, version: null, note: '桌面端探测；浏览器预览无本地环境探测' },
    ngspice: { available: false, note: '未探测（浏览器预览）' },
    gerbv: { available: false, note: '未探测（浏览器预览）' },
    java: { available: false, note: '未探测（浏览器预览）' },
    kicad_webview: { version: '2.0.5', export_supported: false, gerber_parse_supported: true, note: 'SDK 提供 Gerber/Excellon 解析与制造视图渲染；未发现 Gerber/Excellon 导出接口' },
    python: { available: false, path: null, note: '未探测（浏览器预览）' },
    official_tools_note: '本机无 KiCad CLI：官方 DRC/ERC、netlist、BOM、Gerber 导出均未调用；相关能力由 OpenPCB 自身解析/检查/导出实现，并明确标注。',
  };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const round = (n: number): number => Number(n.toFixed(1));

export async function analyzeP1Project(input: AnalyzeInput): Promise<P1Analysis> {
  const t0 = now();
  const { project } = input;
  const diagnostics: string[] = [];
  const files = project.files ?? [];
  const proCandidates = files.filter((f) => f.kind === 'pro');
  const proFile =
    proCandidates.find((f) => f.path.replace(/\.kicad_pro$/i, '') === project.name)?.path ??
    proCandidates[0]?.path ??
    null;

  // ---- read texts ----------------------------------------------------------
  const readStart = now();
  const read = async (rel: string | null): Promise<string | null> => {
    if (!rel) return null;
    try {
      return await input.readText(rel);
    } catch (e) {
      diagnostics.push(`无法读取 ${rel}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  };
  const [pcbText, proText, schTexts] = await Promise.all([
    read(project.pcb),
    read(proFile),
    Promise.all(project.sheetFiles.map(async (f) => [f, await read(f)] as const)),
  ]);
  const readMs = now() - readStart;

  // ---- parse ---------------------------------------------------------------
  const parseStart = now();
  let pcb: PcbData | null = null;
  let pro: ProData | null = null;
  const schematics = new Map<string, SchData>();
  if (pcbText !== null) {
    try {
      pcb = parsePcb(pcbText);
    } catch (e) {
      diagnostics.push(`PCB 解析失败: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else if (project.pcb) {
    diagnostics.push(`无法读取 PCB 文件 ${project.pcb}`);
  }
  if (proText !== null) {
    try {
      pro = parsePro(proText);
    } catch (e) {
      diagnostics.push(`.kicad_pro 解析失败: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  for (const [f, t] of schTexts) {
    if (t === null) {
      diagnostics.push(`无法读取原理图 ${f}`);
      continue;
    }
    try {
      schematics.set(f, parseSch(t));
    } catch (e) {
      diagnostics.push(`原理图解析失败 ${f}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const parseMs = now() - parseStart;

  // ---- netlists / mapping --------------------------------------------------
  const netStart = now();
  let pcbNetlist: PcbNetlist | null = null;
  if (pcb) {
    try {
      pcbNetlist = buildPcbNetlist(pcb);
    } catch (e) {
      diagnostics.push(`PCB 网表解析失败: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  let schNetlist: SchNetlist | null = null;
  if (schematics.size && project.schematicRoot && schematics.has(project.schematicRoot)) {
    try {
      schNetlist = buildSchematicNetlist(schematics, project);
      diagnostics.push(...schNetlist.diagnostics);
    } catch (e) {
      diagnostics.push(`原理图派生网表失败: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  let comparison: NetlistComparison | null = null;
  if (pcbNetlist && schNetlist) {
    try {
      comparison = compareNetlists(pcbNetlist, schNetlist);
      if (schNetlist.repeatedInstanceFiles.length > 0) {
        comparison.partial = true;
        const note = '重复子页实例的 PCB 位号重编号 / 子页局部网络可能仅存在于 PCB（OpenPCB 按位号与名称近似对比的局限）';
        if (!comparison.partialReasons.includes(note)) comparison.partialReasons.push(note);
      }
    } catch (e) {
      diagnostics.push(`网表对比失败: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const netlistMs = now() - netStart;

  // ---- mapping -------------------------------------------------------------
  const mapStart = now();
  let mapping: MappingResult;
  try {
    mapping = buildComponentMapping(pcb, schematics);
  } catch (e) {
    diagnostics.push(`器件映射失败: ${e instanceof Error ? e.message : String(e)}`);
    mapping = { components: [], matched: 0, pcbOnly: 0, schOnly: 0, mismatched: 0, duplicates: 0, issues: [], summary: '器件映射失败' };
  }
  const mappingMs = now() - mapStart;
  const repeatedSheets = schNetlist?.repeatedInstanceFiles ?? [];
  if (repeatedSheets.length > 0 && mapping.pcbOnly > 0) {
    diagnostics.push(
      `多页/重复子页工程：检测到 ${project.sheetInstanceCount} 个子页实例（重复子页：${repeatedSheets.join(', ')}），${mapping.pcbOnly} 个 PCB 器件无法按位号唯一对应到原理图（重复子页实例在 PCB 中可能按实例重新编号；KiCad 官方 netlist 通过实例路径消歧，OpenPCB 按位号匹配存在此限制）`,
    );
  }

  // ---- BOM (default options; UI can rebuild with options) ------------------
  const bomStart = now();
  const bom = buildBom(mapping);
  const bomMs = now() - bomStart;

  // ---- checks --------------------------------------------------------------
  const checksStart = now();
  const checks: ChecksResult = runStaticChecks({
    project,
    pcb,
    pro,
    mapping,
    pcbNetlist,
    schNetlist,
    comparison,
    schematics,
  });
  const checksMs = now() - checksStart;

  const totalMs = now() - t0;
  return {
    projectId: project.projectId,
    projectName: project.name,
    root: project.root,
    pcbFile: project.pcb,
    proFile,
    schematicRoot: project.schematicRoot,
    sheetFiles: project.sheetFiles,
    analyzedAt: new Date().toISOString(),
    pcb,
    pro,
    schematics,
    pcbNetlist,
    schNetlist,
    comparison,
    mapping,
    bom,
    checks,
    timings: {
      readMs: round(readMs),
      parseMs: round(parseMs),
      netlistMs: round(netlistMs),
      mappingMs: round(mappingMs),
      bomMs: round(bomMs),
      checksMs: round(checksMs),
      totalMs: round(totalMs),
    },
    diagnostics,
    dataSources: {
      pcb: 'OpenPCB 解析（.kicad_pcb 保存数据）',
      schematicNetlist: 'OpenPCB 派生（原理图导线/节点/标签/电源符号；非 KiCad 官方网表）',
      mapping: 'OpenPCB 解析（原理图符号 ↔ PCB 封装 按位号关联）',
      checks: 'OpenPCB Static Checks（非 KiCad 官方 DRC/ERC）',
      official: '未调用 KiCad 官方工具（本机无 kicad-cli）',
    },
    capabilities: input.capabilities ?? null,
  };
}

/** Human-friendly "not available in browser preview" helper for the UI. */
export function desktopOnlyNote(): string {
  return isDesktopImportAvailable() ? '' : '浏览器预览：无法读取本地工程文件；请使用桌面版打开真实工程。';
}
