// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  baseName,
  buildKicadProject,
  dirnameRel,
  encodeRelPathForUrl,
  extOf,
  isSafeManifestPath,
  normalizeRelPath,
  parseCopperLayerCount,
  parseFormatVersion,
  parsePcbModelRefs,
  parseSheetRefs,
  resolveModelReference,
  resolveRelPath,
  stemOf,
} from '../core/kicad/manifest';
import type { ScannedFile, ScanResult } from '../core/kicad/types';

/* ----------------------------- helpers ------------------------------------ */

function scanOf(files: Array<[string, string, number?]>, root = 'C:/demo', overrides: Partial<ScanResult> = {}): ScanResult {
  const kinds: Record<string, string> = {
    kicad_pro: 'pro',
    kicad_pcb: 'pcb',
    kicad_sch: 'sch',
    kicad_sym: 'sym',
    kicad_wks: 'wks',
    wrl: 'wrl',
    glb: 'glb',
    step: 'step',
    stp: 'step',
  };
  const out: ScannedFile[] = files.map(([p, kind, size]) => ({ path: p, size: size ?? 100, kind: kind ?? kinds[extOf(p)] ?? 'other' }));
  return {
    project_id: 'tok123',
    root,
    suggested_name: 'demo',
    mode: 'project',
    source_path: root,
    selected_file: null,
    server_base: 'http://127.0.0.1:51234/p/tok123/',
    files: out,
    total_bytes: out.reduce((a, f) => a + f.size, 0),
    truncated: false,
    warnings: [],
    errors: [],
    scan_ms: 1.5,
    ...overrides,
  };
}

const PRO_JSON = JSON.stringify({ meta: { filename: 'demo.kicad_pro', version: 3 }, sheets: [['u1', 'Root'], ['u2', 'amp']] });

function simplePcb(models: string[] = []): string {
  const modelBlocks = models.map((m) => `(model "${m}"\n (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))`).join('\n');
  return `(kicad_pcb (version 20241229) (generator "pcbnew")
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (1 "In1.Cu" signal) (36 "B.SilkS" user))
  (net 0 "") (net 1 "VIN")
  (footprint "Demo:R" (layer "F.Cu") (at 10 10) (property "Reference" "R1")
    ${modelBlocks}
  )
)`;
}

const ROOT_SCH = `(kicad_sch (version 20250114) (generator "eeschema")
  (sheet (at 10 10) (property "Sheetname" "amp-a") (property "Sheetfile" "amp.kicad_sch"))
  (sheet (at 10 30) (property "Sheetname" "amp-b") (property "Sheetfile" "amp.kicad_sch"))
)`;

const AMP_SCH = `(kicad_sch (version 20250114) (generator "eeschema") (symbol (lib_id "Demo:R")))`;

/* ------------------------------ pure helpers ------------------------------- */

describe('kicad manifest — path helpers', () => {
  it('normalises and validates manifest paths (mirrors KiCad WebView rules)', () => {
    expect(normalizeRelPath('3d_shapes\\ecc83.wrl')).toBe('3d_shapes/ecc83.wrl');
    expect(normalizeRelPath('./a//b.kicad_sch')).toBe('a/b.kicad_sch');
    expect(isSafeManifestPath('board.kicad_pcb')).toBe(true);
    expect(isSafeManifestPath('3d_shapes/ecc83.wrl')).toBe(true);
    expect(isSafeManifestPath('3d_shapes/中文 模型.wrl')).toBe(true);
    for (const bad of ['', 'a/../b.kicad_pcb', '/abs.kicad_pcb', 'a\\b.kicad_pcb', 'a:b.kicad_pcb', 'a%b.kicad_pcb', 'a?b.kicad_pcb', 'a#b.kicad_pcb', './a.kicad_pcb', 'a//b.kicad_pcb', 'a/./b.kicad_pcb']) {
      expect(isSafeManifestPath(bad), bad).toBe(false);
    }
  });

  it('percent-encodes Chinese names and spaces per segment', () => {
    expect(encodeRelPathForUrl('3d_shapes/中文 模型.wrl')).toBe('3d_shapes/%E4%B8%AD%E6%96%87%20%E6%A8%A1%E5%9E%8B.wrl');
    expect(encodeRelPathForUrl('复杂层级 板.kicad_pcb')).toBe('%E5%A4%8D%E6%9D%82%E5%B1%82%E7%BA%A7%20%E6%9D%BF.kicad_pcb');
  });

  it('resolves relative paths against a base dir and never escapes the root', () => {
    expect(resolveRelPath('3d_shapes', 'ecc83.wrl')).toBe('3d_shapes/ecc83.wrl');
    expect(resolveRelPath('sub', '../models/a.wrl')).toBe('models/a.wrl');
    expect(resolveRelPath('', '../outside.wrl')).toBeNull();
    expect(resolveRelPath('sub', '../../outside.wrl')).toBeNull();
    expect(dirnameRel('a/b/c.kicad_pcb')).toBe('a/b');
    expect(dirnameRel('c.kicad_pcb')).toBe('');
    expect(baseName('a/b/中文.wrl')).toBe('中文.wrl');
    expect(stemOf('a/b/demo.kicad_pcb')).toBe('demo');
  });
});

/* ------------------------------ parsers ----------------------------------- */

describe('kicad manifest — parsers', () => {
  it('parses saved child-sheet links (including repeated instances)', () => {
    const refs = parseSheetRefs(ROOT_SCH);
    expect(refs).toEqual([
      { name: 'amp-a', file: 'amp.kicad_sch' },
      { name: 'amp-b', file: 'amp.kicad_sch' },
    ]);
    expect(parseSheetRefs(AMP_SCH)).toEqual([]);
    // strings containing parentheses / escaped quotes must not confuse the block scanner
    const tricky = `(kicad_sch (sheet (property "Sheetname" "a (b) \\"c\\"") (property "Sheetfile" "s.kicad_sch")))`;
    expect(parseSheetRefs(tricky)).toEqual([{ name: 'a (b) "c"', file: 's.kicad_sch' }]);
    // `sheet_instances` must not be treated as a sheet block
    expect(parseSheetRefs(`(kicad_sch (sheet_instances (path "/" (page "1"))))`)).toEqual([]);
  });

  it('parses model references with their footprint reference', () => {
    const pcb = simplePcb(['${KIPRJMOD}/3d_shapes/ecc83.wrl', '${KICAD6_3DMODEL_DIR}/Resistor_THT.3dshapes/R.wrl']);
    const refs = parsePcbModelRefs(pcb);
    expect(refs).toEqual([
      { reference: 'R1', rawPath: '${KIPRJMOD}/3d_shapes/ecc83.wrl' },
      { reference: 'R1', rawPath: '${KICAD6_3DMODEL_DIR}/Resistor_THT.3dshapes/R.wrl' },
    ]);
    expect(parsePcbModelRefs('(kicad_pcb (footprint "X" (property "Reference" "U9")))')).toEqual([]);
  });

  it('counts copper layers and reads the format version', () => {
    const pcb = simplePcb();
    expect(parseCopperLayerCount(pcb)).toBe(3);
    expect(parseFormatVersion(pcb)).toBe('20241229');
    expect(parseFormatVersion(ROOT_SCH)).toBe('20250114');
    expect(parseFormatVersion('(kicad_pcb)')).toBeNull();
  });
});

/* --------------------------- model resolution ----------------------------- */

describe('kicad manifest — 3D model resolution', () => {
  const models = ['3d_shapes/ecc83.wrl', 'prj.3dshapes/Jack.wrl', 'models/LED.glb', 'models/part.step'];

  it('resolves KIPRJMOD paths relative to the PCB', () => {
    const r = resolveModelReference('${KIPRJMOD}/3d_shapes/ecc83.wrl', 'ecc83-pp.kicad_pcb', models);
    expect(r.status).toBe('present');
    expect(r.resolvedPath).toBe('3d_shapes/ecc83.wrl');
    expect(r.format).toBe('wrl');
  });

  it('matches external KICADx_3DMODEL_DIR paths by suffix (and case-insensitively)', () => {
    const r = resolveModelReference('${KICAD6_3DMODEL_DIR}/prj.3dshapes/Jack.wrl', 'board.kicad_pcb', models);
    expect(r.status).toBe('present');
    expect(r.resolvedPath).toBe('prj.3dshapes/Jack.wrl');
    const ci = resolveModelReference('${KICAD8_3DMODEL_DIR}/PRJ.3DSHAPES/jack.WRL', 'board.kicad_pcb', models);
    expect(ci.status).toBe('present');
    expect(ci.resolvedPath).toBe('prj.3dshapes/Jack.wrl');
  });

  it('reports missing external models instead of pretending they exist', () => {
    const r = resolveModelReference('${KICAD6_3DMODEL_DIR}/Resistor_THT.3dshapes/R_Axial.wrl', 'board.kicad_pcb', models);
    expect(r.status).toBe('missing');
    expect(r.resolvedPath).toBeNull();
    expect(r.reason).toContain('3D 模型');
  });

  it('recognises STEP but never decodes it (no silent substitution)', () => {
    const r = resolveModelReference('${KIPRJMOD}/models/part.step', 'board.kicad_pcb', models);
    expect(r.status).toBe('unsupported-step');
    expect(r.format).toBe('step');
    expect(r.reason).toContain('STEP');
    // a missing STEP file is still reported as STEP-unsupported, never as a loaded model
    const r2 = resolveModelReference('${KICAD7_3DMODEL_DIR}/X.3dshapes/part.step', 'board.kicad_pcb', models);
    expect(r2.status).toBe('unsupported-step');
  });

  it('rejects absolute model paths and relative escapes', () => {
  const abs = resolveModelReference('C:' + '/Users/<user>/models/x.wrl', 'board.kicad_pcb', models);
    expect(abs.status).toBe('missing');
    expect(abs.reason).toContain('绝对路径');
    const esc = resolveModelReference('${KIPRJMOD}/../../secret.wrl', 'board.kicad_pcb', models);
    expect(esc.status).toBe('missing');
    const rel = resolveModelReference('models/LED.glb', 'sub/board.kicad_pcb', models);
    expect(rel.status).toBe('missing'); // resolved relative to the PCB dir → sub/models/LED.glb not listed
  });

  it('marks unknown model formats as unsupported', () => {
    const r = resolveModelReference('${KIPRJMOD}/models/x.obj', 'board.kicad_pcb', models);
    expect(r.status).toBe('unsupported');
  });
});

/* --------------------------- manifest building ----------------------------- */

describe('kicad manifest — project build', () => {
  const baseFiles: Array<[string, string]> = [
    ['demo.kicad_pro', 'pro'],
    ['demo.kicad_pcb', 'pcb'],
    ['demo.kicad_sch', 'sch'],
    ['amp.kicad_sch', 'sch'],
    ['3d_shapes/ecc83.wrl', 'wrl'],
    ['models/part.step', 'step'],
  ];
  const texts = new Map<string, string>([
    ['demo.kicad_pro', PRO_JSON],
    ['demo.kicad_pcb', simplePcb(['${KIPRJMOD}/3d_shapes/ecc83.wrl', '${KIPRJMOD}/models/part.step', '${KICAD6_3DMODEL_DIR}/X.3dshapes/missing.wrl'])],
    ['demo.kicad_sch', ROOT_SCH],
    ['amp.kicad_sch', AMP_SCH],
  ]);

  it('builds identity, hierarchy, model inventory and a safe manifest', () => {
    const scan = scanOf(baseFiles);
    const { project } = buildKicadProject(scan, { readText: (p) => texts.get(p) ?? null });
    expect(project.name).toBe('demo');
    expect(project.pcb).toBe('demo.kicad_pcb');
    expect(project.schematicRoot).toBe('demo.kicad_sch');
    expect(project.entry).toBe('demo.kicad_pcb');
    expect(project.initialView).toBe('pcb');
    expect(project.sheetInstanceCount).toBe(2);
    expect(project.sheetTree?.children.map((c) => [c.title, c.file])).toEqual([
      ['amp-a', 'amp.kicad_sch'],
      ['amp-b', 'amp.kicad_sch'],
    ]);
    expect(project.sheetTree?.children.every((c) => !c.missing)).toBe(true);
    expect(project.boardStats.copperLayers).toBe(3);
    expect(project.boardStats.pcbVersion).toBe('20241229');
    expect(project.boardStats.proVersion).toBe('3');
    expect(project.models.map((m) => m.status)).toEqual(['present', 'unsupported-step', 'missing']);
    expect(project.modelSummary).toEqual({ total: 3, present: 1, missing: 1, step: 1, unsupported: 0 });
    // manifest: drawings + WRL only (STEP is not allowed by the viewer manifest rule)
    expect(project.manifest.entry).toBe('demo.kicad_pcb');
    expect(project.manifest.files.map((f) => f.path)).toEqual(['demo.kicad_pcb', 'demo.kicad_sch', 'amp.kicad_sch', '3d_shapes/ecc83.wrl']);
    expect(project.manifest.files.every((f) => f.url.startsWith('http://127.0.0.1:51234/p/tok123/'))).toBe(true);
    expect(project.manifest.files.find((f) => f.path === '3d_shapes/ecc83.wrl')?.url).toBe('http://127.0.0.1:51234/p/tok123/3d_shapes/ecc83.wrl');
    expect(project.warnings.some((w) => w.includes('未找到'))).toBe(true);
    expect(project.warnings.some((w) => w.includes('STEP'))).toBe(true);
    expect(project.errors).toEqual([]);
  });

  it('opens a single schematic file directly on the schematic view', () => {
    const scan = scanOf(baseFiles, 'C:/demo', { mode: 'file', selected_file: 'demo.kicad_sch', source_path: 'C:/demo/demo.kicad_sch' });
    const { project } = buildKicadProject(scan, { readText: (p) => texts.get(p) ?? null });
    expect(project.initialView).toBe('schematic');
    expect(project.entry).toBe('demo.kicad_sch');
    expect(project.schematicRoot).toBe('demo.kicad_sch');
    expect(project.warnings.some((w) => w.includes('单独打开'))).toBe(true);
  });

  it('opens a single PCB file without a .kicad_pro and keeps the project name from the file', () => {
    const files: Array<[string, string]> = baseFiles.filter(([p]) => p !== 'demo.kicad_pro');
    const scan = scanOf(files, 'C:/solo', { mode: 'file', selected_file: 'demo.kicad_pcb', source_path: 'C:/solo/demo.kicad_pcb' });
    const map = new Map(texts);
    map.delete('demo.kicad_pro');
    const { project } = buildKicadProject(scan, { readText: (p) => map.get(p) ?? null });
    expect(project.name).toBe('demo');
    expect(project.pcb).toBe('demo.kicad_pcb');
    expect(project.initialView).toBe('pcb');
    expect(project.warnings.some((w) => w.includes('.kicad_pro'))).toBe(true);
    expect(project.errors).toEqual([]);
  });

  it('treats a selected .kicad_pro as the project and uses its meta filename', () => {
    const scan = scanOf(baseFiles, 'C:/demo', { mode: 'pro', selected_file: 'demo.kicad_pro', source_path: 'C:/demo/demo.kicad_pro' });
    const { project } = buildKicadProject(scan, { readText: (p) => texts.get(p) ?? null });
    expect(project.mode).toBe('pro');
    expect(project.name).toBe('demo');
    expect(project.entry).toBe('demo.kicad_pcb');
    expect(project.initialView).toBe('pcb');
  });

  it('reports a missing child sheet (node flagged missing + warning)', () => {
    const files: Array<[string, string]> = baseFiles.filter(([p]) => p !== 'amp.kicad_sch');
    const map = new Map(texts);
    map.delete('amp.kicad_sch');
    const { project } = buildKicadProject(scanOf(files), { readText: (p) => map.get(p) ?? null });
    expect(project.sheetTree?.children).toHaveLength(2);
    expect(project.sheetTree?.children.every((c) => c.missing)).toBe(true);
    expect(project.warnings.some((w) => w.includes('子页文件缺失'))).toBe(true);
    expect(project.errors).toEqual([]);
  });

  it('detects a cyclic sheet reference without recursing forever', () => {
    const a = `(kicad_sch (sheet (property "Sheetname" "b") (property "Sheetfile" "b.kicad_sch")))`;
    const b = `(kicad_sch (sheet (property "Sheetname" "a") (property "Sheetfile" "a.kicad_sch")))`;
    const scan = scanOf([
      ['demo.kicad_pcb', 'pcb'],
      ['a.kicad_sch', 'sch'],
      ['b.kicad_sch', 'sch'],
    ]);
    const { project } = buildKicadProject(scan, {
      readText: (p) =>
        p === 'a.kicad_sch' ? a : p === 'b.kicad_sch' ? b : p === 'demo.kicad_pcb' ? simplePcb() : null,
    });
    expect(project.schematicRoot).toBe('a.kicad_sch');
    expect(project.warnings.some((w) => w.includes('循环引用'))).toBe(true);
    expect(project.errors).toEqual([]);
  });

  it('handles Chinese project/file names and percent-encodes manifest URLs', () => {
    const files: Array<[string, string]> = [
      ['复杂层级 工程.kicad_pro', 'pro'],
      ['复杂层级 板.kicad_pcb', 'pcb'],
      ['复杂层级 根.kicad_sch', 'sch'],
      ['功放 子页.kicad_sch', 'sch'],
    ];
    const cnPro = JSON.stringify({ meta: { filename: '复杂层级 工程.kicad_pro', version: 3 }, sheets: [['u', 'Root']] });
    const cnRoot = `(kicad_sch (sheet (property "Sheetname" "功放") (property "Sheetfile" "功放 子页.kicad_sch")))`;
    const map = new Map<string, string>([
      ['复杂层级 工程.kicad_pro', cnPro],
      ['复杂层级 板.kicad_pcb', simplePcb()],
      ['复杂层级 根.kicad_sch', cnRoot],
      ['功放 子页.kicad_sch', AMP_SCH],
    ]);
    const scan = scanOf(files, 'C:/测试/中文 路径 工程', { source_path: 'C:/测试/中文 路径 工程' });
    const { project } = buildKicadProject(scan, { readText: (p) => map.get(p) ?? null });
    expect(project.name).toBe('复杂层级 工程');
    expect(project.pcb).toBe('复杂层级 板.kicad_pcb');
    expect(project.schematicRoot).toBe('复杂层级 根.kicad_sch');
    expect(project.sheetTree?.children[0].file).toBe('功放 子页.kicad_sch');
    expect(project.sheetTree?.children[0].missing).toBe(false);
    expect(project.entry).toBe('复杂层级 板.kicad_pcb');
    const pcbEntry = project.manifest.files.find((f) => f.path === '复杂层级 板.kicad_pcb');
    expect(pcbEntry?.url).toContain('%E5%A4%8D%E6%9D%82%E5%B1%82%E7%BA%A7%20%E6%9D%BF.kicad_pcb');
    expect(project.errors).toEqual([]);
  });

  it('drops unsafe resource paths from the manifest with a warning (defence in depth)', () => {
    const scan = scanOf([
      ['demo.kicad_pcb', 'pcb'],
      ['demo.kicad_sch', 'sch'],
      ['models/bad%name.wrl', 'wrl'],
      ['models/ok.wrl', 'wrl'],
    ]);
    const map = new Map<string, string>([
      ['demo.kicad_pcb', simplePcb(['${KIPRJMOD}/models/ok.wrl'])],
      ['demo.kicad_sch', '(kicad_sch)'],
    ]);
    const { project } = buildKicadProject(scan, { readText: (p) => map.get(p) ?? null });
    expect(project.manifest.files.map((f) => f.path)).not.toContain('models/bad%name.wrl');
    expect(project.manifest.files.map((f) => f.path)).toContain('models/ok.wrl');
    expect(project.warnings.some((w) => w.includes('不安全的资源路径'))).toBe(true);
  });

  it('warns on invalid .kicad_pro JSON, multiple PCBs and newer format versions', () => {
    const files: Array<[string, string]> = [
      ['demo.kicad_pro', 'pro'],
      ['demo.kicad_pcb', 'pcb'],
      ['other.kicad_pcb', 'pcb'],
      ['demo.kicad_sch', 'sch'],
    ];
    const map = new Map<string, string>([
      ['demo.kicad_pro', '{ not json'],
      ['demo.kicad_pcb', '(kicad_pcb (version 20270101) (layers (0 "F.Cu" signal) (31 "B.Cu" signal)))'],
      ['other.kicad_pcb', simplePcb()],
      ['demo.kicad_sch', '(kicad_sch (version 20250114))'],
    ]);
    const { project } = buildKicadProject(scanOf(files), { readText: (p) => map.get(p) ?? null });
    expect(project.pcb).toBe('demo.kicad_pcb');
    expect(project.name).toBe('demo'); // fallback to dir name when meta is unreadable
    expect(project.warnings.some((w) => w.includes('不是有效的 JSON'))).toBe(true);
    expect(project.warnings.some((w) => w.includes('多个 .kicad_pcb'))).toBe(true);
    expect(project.warnings.some((w) => w.includes('比已验证版本更新'))).toBe(true);
  });

  it('opens a schematic-only folder on the schematic view and reports the missing PCB', () => {
    const scan = scanOf([
      ['demo.kicad_sch', 'sch'],
      ['amp.kicad_sch', 'sch'],
    ]);
    const map = new Map<string, string>([
      ['demo.kicad_sch', ROOT_SCH],
      ['amp.kicad_sch', AMP_SCH],
    ]);
    const { project } = buildKicadProject(scan, { readText: (p) => map.get(p) ?? null });
    expect(project.pcb).toBeNull();
    expect(project.initialView).toBe('schematic');
    expect(project.schematicRoot).toBe('demo.kicad_sch');
    expect(project.entry).toBe('demo.kicad_sch');
    expect(project.errors.some((e) => e.includes('.kicad_pcb'))).toBe(true);
    expect(project.manifest.files.map((f) => f.path)).toEqual(['demo.kicad_sch', 'amp.kicad_sch']);
    expect(project.errors.some((e) => e.includes('未找到可渲染'))).toBe(false);
  });

  it('reports an error when the folder has no drawing at all', () => {
    const scan = scanOf([['readme.txt', 'other']]);
    const { project } = buildKicadProject(scan, { readText: () => null });
    expect(project.entry).toBe('');
    expect(project.errors.some((e) => e.includes('未找到可渲染'))).toBe(true);
    expect(project.errors.some((e) => e.includes('.kicad_pcb'))).toBe(true);
  });
});

/* --------------------- integration with the licensed demos ------------------ */
// These tests run against the local-only KiCad demo copies under artifacts/ui005/test-projects
// (KiCad official demos, GPL-3.0). They are skipped automatically if the test data is absent.

const TEST_ROOT = path.resolve(process.cwd(), 'artifacts/ui005/test-projects');

function dirScan(root: string, overrides: Partial<ScanResult> = {}): ScanResult {
  const kinds: Record<string, string> = {
    kicad_pro: 'pro',
    kicad_pcb: 'pcb',
    kicad_sch: 'sch',
    kicad_sym: 'sym',
    kicad_wks: 'wks',
    wrl: 'wrl',
    glb: 'glb',
    step: 'step',
    stp: 'step',
  };
  const files: ScannedFile[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 6) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(abs, depth + 1);
        continue;
      }
      if (!ent.isFile()) continue;
      const ext = ent.name.slice(ent.name.lastIndexOf('.') + 1).toLowerCase();
      const kind = kinds[ext];
      if (!kind) continue;
      files.push({ path: path.relative(root, abs).replace(/\\/g, '/'), size: fs.statSync(abs).size, kind });
    }
  };
  walk(root, 0);
  return {
    project_id: 'tok-real',
    root,
    suggested_name: path.basename(root),
    mode: 'project',
    source_path: root,
    selected_file: null,
    server_base: 'http://127.0.0.1:50000/p/tok-real/',
    files,
    total_bytes: files.reduce((a, f) => a + f.size, 0),
    truncated: false,
    warnings: [],
    errors: [],
    scan_ms: 0.1,
    ...overrides,
  };
}

function buildReal(name: string, overrides: Partial<ScanResult> = {}) {
  const root = path.join(TEST_ROOT, name);
  const scan = dirScan(root, overrides);
  const { project } = buildKicadProject(scan, {
    readText: (rel) => {
      try {
        return fs.readFileSync(path.join(root, rel), 'utf8');
      } catch {
        return null;
      }
    },
  });
  return project;
}

const hasDemos = fs.existsSync(TEST_ROOT);
describe.skipIf(!hasDemos)('kicad manifest — real KiCad official demo projects (local test data)', () => {
  it('ecc83: 2 layers, single sheet, 1 local WRL present + external models reported missing', () => {
    const p = buildReal('ecc83');
    expect(p.name).toBe('ecc83-pp');
    expect(p.pcb).toBe('ecc83-pp.kicad_pcb');
    expect(p.schematicRoot).toBe('ecc83-pp.kicad_sch');
    expect(p.boardStats.copperLayers).toBe(2);
    expect(p.boardStats.footprintsEstimate).toBe(15);
    expect(p.sheetInstanceCount).toBe(0);
    expect(p.sheetTree?.children).toEqual([]);
    expect(p.models.some((m) => m.status === 'present' && m.resolvedPath === '3d_shapes/ecc83.wrl')).toBe(true);
    expect(p.modelSummary.present).toBe(1);
    expect(p.modelSummary.missing).toBeGreaterThan(0);
    expect(p.modelSummary.step).toBe(0);
    expect(p.manifest.files.map((f) => f.path)).toContain('3d_shapes/ecc83.wrl');
    expect(p.errors).toEqual([]);
  });

  it('complex_hierarchy: multi-page schematic with two repeated instances of the child sheet', () => {
    const p = buildReal('complex_hierarchy');
    expect(p.name).toBe('complex_hierarchy');
    expect(p.boardStats.copperLayers).toBe(2);
    expect(p.boardStats.footprintsEstimate).toBe(68);
    expect(p.schematicRoot).toBe('complex_hierarchy.kicad_sch');
    expect(p.sheetInstanceCount).toBe(2);
    expect(p.sheetTree?.children.map((c) => c.file)).toEqual(['ampli_ht.kicad_sch', 'ampli_ht.kicad_sch']);
    expect(p.sheetTree?.children.map((c) => c.title)).toEqual(['ampli_ht_vertical', 'ampli_ht_horizontal']);
    expect(p.sheetTree?.children.every((c) => !c.missing)).toBe(true);
    expect(p.errors).toEqual([]);
  });

  it('kit-dev-coldfire: 4-layer board, two sub-sheets, 3 local WRL models present and 1 local model missing', () => {
    const p = buildReal('kit-dev-coldfire-xilinx_5213');
    expect(p.boardStats.copperLayers).toBe(4);
    expect(p.schematicRoot).toBe('kit-dev-coldfire-xilinx_5213.kicad_sch');
    expect(p.sheetInstanceCount).toBe(2);
    expect(p.sheetTree?.children.map((c) => c.file).sort()).toEqual(['in_out_conn.kicad_sch', 'xilinx.kicad_sch']);
    // 3 unique local WRL files are referenced 6 times in total (push_butt ×4); one local ref is missing.
    expect(p.modelSummary.present).toBe(6);
    expect(new Set(p.models.filter((m) => m.status === 'present').map((m) => m.resolvedPath)).size).toBe(3);
    expect(p.modelSummary.missing).toBeGreaterThan(0);
    expect(p.manifest.files.filter((f) => f.path.endsWith('.wrl')).length).toBe(3);
    expect(p.errors).toEqual([]);
  });

  it('zh project: Chinese folder + Chinese file names resolve and encode correctly', () => {
    const p = buildReal('zh-中文 路径 工程');
    expect(p.name).toBe('复杂层级 工程');
    expect(p.pcb).toBe('复杂层级 板.kicad_pcb');
    expect(p.schematicRoot).toBe('复杂层级 根.kicad_sch');
    expect(p.sheetInstanceCount).toBe(2);
    expect(p.sheetTree?.children.map((c) => c.file)).toEqual(['功放 子页.kicad_sch', '功放 子页.kicad_sch']);
    expect(p.sheetTree?.children.every((c) => !c.missing)).toBe(true);
    const entry = p.manifest.files.find((f) => f.path === '复杂层级 板.kicad_pcb');
    expect(entry?.url).toMatch(/%E5%A4%8D%E6%9D%82%E5%B1%82%E7%BA%A7%20%E6%9D%BF\.kicad_pcb$/);
    expect(p.boardStats.copperLayers).toBe(2);
    expect(p.errors).toEqual([]);
  });

  it('missing-files: the root sheet references a child file that is absent → flagged + warning', () => {
    const p = buildReal('missing-files');
    expect(p.schematicRoot).toBe('complex_hierarchy.kicad_sch');
    expect(p.sheetTree?.children.length).toBe(2);
    expect(p.sheetTree?.children.every((c) => c.missing)).toBe(true);
    expect(p.warnings.some((w) => w.includes('子页文件缺失'))).toBe(true);
    expect(p.errors).toEqual([]);
  });
});
