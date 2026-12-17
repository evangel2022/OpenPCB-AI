// SPDX-License-Identifier: Apache-2.0
// KiCad project manifest adapter (UI-005) — pure, framework-free.
//
// Takes the raw directory scan from Rust (`ScanResult`) and the project's text files and
// derives everything the professional view needs:
//   * project identity (`.kicad_pro` meta, PCB / root schematic detection),
//   * a KiCad WebView manifest ({entry, files:[{path,url}]}) served from the localhost file
//     server, with only safe relative drawing/model paths,
//   * the saved schematic hierarchy (root page → child sheets, repeated instances, missing
//     sheets, cycles),
//   * the 3D model inventory (present WRL/GLB, missing references, STEP refs that this build
//     cannot decode),
//   * version info, board stats (copper layers, footprint estimate) and diagnostics.
//
// No React, no Tauri imports — unit-tested in `src/test/kicadManifest.test.ts`.
import type {
  KicadBoardStats,
  KicadManifest,
  KicadModelInfo,
  KicadModelSummary,
  KicadProject,
  KicadSheetNode,
  KicadSheetRef,
  ScannedFile,
  ScanResult,
} from './types';

/* ----------------------------------------------------------------------------
 * Path helpers (defence in depth: the Rust side also enforces these)
 * -------------------------------------------------------------------------- */

/** Normalise a project-relative path to POSIX separators (no leading `./`). */
export function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/{2,}/g, '/');
}

/**
 * Mirrors the KiCad WebView manifest path rule: safe relative path without `\`, control
 * chars, `%`, `?`, `#`, `:` and without `.`/`..`/empty segments.
 */
export function isSafeManifestPath(p: string): boolean {
  if (typeof p !== 'string' || p.length === 0 || p.length > 1000) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\\\x00-\x1f\x7f%?#:]/.test(p)) return false;
  return p.split('/').every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

/** Percent-encode each segment of a safe relative path for use in a URL. */
export function encodeRelPathForUrl(rel: string): string {
  return normalizeRelPath(rel)
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Resolve `rel` against a POSIX-style base directory inside the project. Returns `null` if the
 * path would escape the project root (leading `..`).
 */
export function resolveRelPath(baseDir: string, rel: string): string | null {
  const base = normalizeRelPath(baseDir)
    .split('/')
    .filter(Boolean);
  const parts = normalizeRelPath(rel).split('/');
  const out = [...base];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

export function dirnameRel(p: string): string {
  const n = normalizeRelPath(p);
  const i = n.lastIndexOf('/');
  return i < 0 ? '' : n.slice(0, i);
}

/** Basename of a project-relative or absolute path. */
export function baseName(p: string | null | undefined): string {
  if (!p) return '';
  const n = p.replace(/\\/g, '/');
  return n.slice(n.lastIndexOf('/') + 1);
}

export function stemOf(p: string): string {
  const n = normalizeRelPath(p);
  const base = n.slice(n.lastIndexOf('/') + 1);
  const i = base.lastIndexOf('.');
  return i <= 0 ? base : base.slice(0, i);
}

export function extOf(p: string): string {
  const n = normalizeRelPath(p);
  const base = n.slice(n.lastIndexOf('/') + 1);
  const i = base.lastIndexOf('.');
  return i < 0 ? '' : base.slice(i + 1).toLowerCase();
}

/* ----------------------------------------------------------------------------
 * Minimal S-expression helpers (only what the adapter needs)
 * -------------------------------------------------------------------------- */

/**
 * Iterate over top-level-ish `(head ...)` blocks of a KiCad S-expression text. Strings and
 * `;` comments are respected; nested parentheses are balanced. `head` may not be followed by
 * an identifier character (so `sheet` does not match `sheets` or `sheet_instances`).
 */
function forEachBlock(text: string, head: string, cb: (block: string, inner: string) => void): void {
  const re = new RegExp(`\\(${head}(?=[\\s()])`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const start = m.index;
    const open = start;
    let depth = 0;
    let inStr = false;
    let out: number | null = null;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        continue;
      }
      if (ch === ';') {
        while (i < text.length && text[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) {
          out = i;
          break;
        }
      }
    }
    if (out === null) break;
    const block = text.slice(open, out + 1);
    cb(block, block.slice(1, -1));
    re.lastIndex = out + 1;
  }
}

/** Unescape a KiCad S-expression quoted string. */
function unquote(s: string): string {
  return s.replace(/\\(["\\])/g, '$1');
}

/** Extract the value of a `(property "KEY" "value" ...)` entry from a block. */
function readProperty(block: string, key: string): string | null {
  const re = new RegExp(`\\(property\\s+"${key}"\\s+"((?:\\\\.|[^"\\\\])*)"`);
  const m = re.exec(block);
  return m ? unquote(m[1]) : null;
}

/* ----------------------------------------------------------------------------
 * Schematic hierarchy
 * -------------------------------------------------------------------------- */

/** Parse the child-sheet links saved in a `.kicad_sch` file. */
export function parseSheetRefs(schText: string): KicadSheetRef[] {
  const refs: KicadSheetRef[] = [];
  forEachBlock(schText, 'sheet', (block) => {
    const file = readProperty(block, 'Sheetfile');
    const name = readProperty(block, 'Sheetname');
    if (file && file.trim()) {
      refs.push({ name: (name ?? '').trim() || stemOf(file), file: normalizeRelPath(file.trim()) });
    }
  });
  return refs;
}

/** Parse the `(version ...)` format date at the top of a KiCad drawing. */
export function parseFormatVersion(text: string): string | null {
  const head = text.slice(0, 4096);
  const m = /\(version\s+(\d+)\)/.exec(head);
  return m ? m[1] : null;
}

/* ----------------------------------------------------------------------------
 * PCB parsing: model references, copper layers, footprint count
 * -------------------------------------------------------------------------- */

export interface RawModelRef {
  reference: string;
  rawPath: string;
}

/** Extract every `(model "path" ...)` reference from the PCB's footprints. */
export function parsePcbModelRefs(pcbText: string): RawModelRef[] {
  const refs: RawModelRef[] = [];
  forEachBlock(pcbText, 'footprint', (block) => {
    let ref = readProperty(block, 'Reference') ?? '';
    // Some older files use fp_text reference instead of a property.
    if (!ref) {
      const m = /\(fp_text\s+reference\s+"((?:\\.|[^"\\])*)"/.exec(block);
      if (m) ref = unquote(m[1]);
    }
    forEachBlock(block, 'model', (modelBlock) => {
      const m = /^\(model\s+"((?:\\.|[^"\\])*)"/.exec(modelBlock);
      if (m) refs.push({ reference: ref || '?', rawPath: unquote(m[1]).trim() });
    });
  });
  return refs;
}

/** Copper layers from the PCB `(layers ...)` definitions (`F.Cu`, `B.Cu`, `In1.Cu`, …). */
export function parseCopperLayerCount(pcbText: string): number {
  const head = pcbText.slice(0, 64 * 1024);
  const names = new Set<string>();
  const re = /\(\s*\d+\s+"([^"]+\.Cu)"\s+(?:signal|power|mixed|jumper)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(head)) !== null) names.add(m[1]);
  return names.size;
}

export function parseFootprintCount(pcbText: string): number {
  const m = pcbText.match(/\(footprint\s+"/g);
  return m ? m.length : 0;
}

/* ----------------------------------------------------------------------------
 * 3D model resolution
 * -------------------------------------------------------------------------- */

const VAR_KIPRJMOD = /^(?:\$\{KIPRJMOD\}|\$\(KIPRJMOD\))[\\/]/;
const VAR_KICAD_3D = /^(?:\$\{(?:KICAD\d+_3DMODEL_DIR|KISYS3DMOD)\}|\$\((?:KICAD\d+_3DMODEL_DIR|KISYS3DMOD)\))[\\/]/;

export interface ModelResolution {
  resolvedPath: string | null;
  format: KicadModelInfo['format'];
  status: KicadModelInfo['status'];
  reason?: string;
}

/**
 * Resolve one saved model path against the manifest-listed model files.
 * `pcbPath` is the project-relative PCB path; `modelFiles` are project-relative `.wrl`/`.glb`
 * paths available in the manifest.
 */
export function resolveModelReference(raw: string, pcbPath: string, modelFiles: string[]): ModelResolution {
  const rawNorm = normalizeRelPath(raw.trim());
  const ext = extOf(rawNorm);
  const format: KicadModelInfo['format'] =
    ext === 'wrl' || ext === 'vrml' ? 'wrl' : ext === 'glb' ? 'glb' : ext === 'step' || ext === 'stp' ? 'step' : 'other';

  const present = (resolved: string): ModelResolution => ({ resolvedPath: resolved, format: format === 'other' ? 'wrl' : format, status: 'present' });
  const missing = (reason: string): ModelResolution => ({ resolvedPath: null, format, status: format === 'step' ? 'unsupported-step' : 'missing', reason });

  if (format === 'other') {
    return { resolvedPath: null, format, status: 'unsupported', reason: `不支持的 3D 模型格式 (.${ext || '?'})` };
  }
  if (format === 'step') {
    // STEP is recognised but this build has no OCCT decoder; never silently substitute.
    let found: string | null = null;
    const rest = rawNorm.replace(VAR_KIPRJMOD, '').replace(VAR_KICAD_3D, '');
    const cand = resolveModelFile(rest, pcbPath, modelFiles, rawNorm);
    if (cand) found = cand;
    return {
      resolvedPath: found,
      format,
      status: 'unsupported-step',
      reason: 'STEP 模型当前版本不解码（仅支持 WRL / GLB）；不会用错误模型替代',
    };
  }

  // KIPRJMOD
  if (VAR_KIPRJMOD.test(rawNorm)) {
    const rest = rawNorm.replace(VAR_KIPRJMOD, '');
    const target = resolveRelPath(dirnameRel(pcbPath), rest);
    if (target && modelFiles.includes(target)) return present(target);
    return missing('工程目录内未找到模型文件');
  }
  // KiCad 3D library variable (external library, not bundled)
  if (VAR_KICAD_3D.test(rawNorm)) {
    const rest = rawNorm.replace(VAR_KICAD_3D, '');
    const found = matchLibraryModel(rest, modelFiles);
    if (found.exact) return present(found.exact);
    if (found.caseInsensitive) return present(found.caseInsensitive);
    return missing('未在工程内找到匹配的 3D 模型（外部 KiCad 3D 模型库未随工程提供）');
  }
  // absolute paths are never read
  if (/^[A-Za-z]:\//.test(rawNorm) || rawNorm.startsWith('/')) {
    return missing('模型使用绝对路径，出于安全考虑只允许读取工程目录内的资源');
  }
  // plain relative path: relative to the PCB directory
  const target = resolveRelPath(dirnameRel(pcbPath), rawNorm);
  if (target && modelFiles.includes(target)) return present(target);
  return missing('工程目录内未找到模型文件');
}

function matchLibraryModel(rest: string, modelFiles: string[]): { exact: string | null; caseInsensitive: string | null } {
  const r = normalizeRelPath(rest);
  const exact = modelFiles.find((f) => f === r || f.endsWith('/' + r)) ?? null;
  if (exact) return { exact, caseInsensitive: null };
  const lower = r.toLowerCase();
  const ci = modelFiles.find((f) => f.toLowerCase() === lower || f.toLowerCase().endsWith('/' + lower)) ?? null;
  return { exact: null, caseInsensitive: ci };
}

function resolveModelFile(rest: string, pcbPath: string, modelFiles: string[], rawNorm: string): string | null {
  if (VAR_KIPRJMOD.test(rawNorm)) {
    const target = resolveRelPath(dirnameRel(pcbPath), rest);
    return target && modelFiles.includes(target) ? target : null;
  }
  if (VAR_KICAD_3D.test(rawNorm)) {
    const m = matchLibraryModel(rest, modelFiles);
    return m.exact ?? m.caseInsensitive;
  }
  const target = resolveRelPath(dirnameRel(pcbPath), rest);
  return target && modelFiles.includes(target) ? target : null;
}

/* ----------------------------------------------------------------------------
 * Manifest build
 * -------------------------------------------------------------------------- */

export interface BuildOptions {
  readText: (relPath: string) => string | null;
}

export interface BuildResult {
  project: KicadProject;
  manifestMs: number;
}

function asArray<T>(v: T[] | undefined | null): T[] {
  return Array.isArray(v) ? v : [];
}

function safeRead(readText: (rel: string) => string | null, rel: string): string | null {
  try {
    const t = readText(rel);
    return typeof t === 'string' ? t : null;
  } catch {
    return null;
  }
}

/**
 * Build the complete import result from a directory scan. Deterministic and side-effect free.
 * Throws only for structurally impossible input (e.g. `files` missing); user-facing problems are
 * returned in `warnings` / `errors`.
 */
export function buildKicadProject(scan: ScanResult, opts: BuildOptions): BuildResult {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { readText } = opts;
  const warnings: string[] = [...asArray(scan.warnings)];
  const errors: string[] = [...asArray(scan.errors)];

  const files: ScannedFile[] = asArray(scan.files).map((f) => ({ ...f, path: normalizeRelPath(f.path) }));
  const byKind = (k: string) => files.filter((f) => f.kind === k);
  const pcbs = byKind('pcb');
  const schs = byKind('sch');
  const pros = byKind('pro');
  const wrls = byKind('wrl');
  const glbs = byKind('glb');
  const steps = byKind('step');
  // Keep unsafe paths in this list so the manifest builder can exclude them WITH a warning
  // (the model inventory then reports the reference as missing).
  const modelFiles = [...wrls, ...glbs].map((f) => f.path).sort();
  const dirName = (scan.root.split(/[\\/]/).filter(Boolean).pop() ?? 'kicad-project').trim() || 'kicad-project';

  /* ---------------------------- project config ---------------------------- */
  let proPath: string | null = null;
  if (scan.mode === 'pro' && scan.selected_file) proPath = normalizeRelPath(scan.selected_file);
  if (!proPath && pros.length > 0) {
    const byName = pros.find((f) => stemOf(f.path) === dirName);
    if (byName) proPath = byName.path;
    else if (pros.length === 1) proPath = pros[0].path;
    else {
      proPath = pros[0].path;
      warnings.push(`检测到 ${pros.length} 个 .kicad_pro，已使用 ${proPath}`);
    }
  }
  let proMeta: { filename?: string; version?: number | string } = {};
  let proSheets: Array<[string, string]> = [];
  if (proPath) {
    const text = safeRead(readText, proPath);
    if (text === null) {
      warnings.push(`无法读取工程配置 ${proPath}，将按文件名推断工程结构`);
    } else {
      try {
        const json = JSON.parse(text) as { meta?: { filename?: string; version?: number }; sheets?: unknown };
        proMeta = json.meta ?? {};
        if (Array.isArray(json.sheets)) {
          proSheets = (json.sheets as unknown[])
            .filter((s): s is [string, string] => Array.isArray(s) && s.length >= 2 && typeof s[1] === 'string')
            .map((s) => [String(s[0]), String(s[1])]);
        }
      } catch {
        warnings.push(`工程配置 ${proPath} 不是有效的 JSON，已忽略工程元数据`);
      }
    }
  } else if (scan.mode === 'project') {
    warnings.push('未找到 .kicad_pro 工程配置，将按文件名推断工程结构');
  } else if (scan.mode === 'file') {
    warnings.push('单独打开文件：未找到关联的 .kicad_pro 工程配置，仅加载该文件及其同目录资源');
  }
  if (scan.mode === 'file') {
    warnings.push('单独打开文件：仅加载所选图纸及其同目录资源；工程目录中发现的其他图纸仍可用于切换');
  }

  /* ------------------------------ project name ---------------------------- */
  let projectName: string;
  if (proMeta.filename) projectName = stemOf(String(proMeta.filename));
  else if (scan.mode !== 'project' && scan.selected_file) projectName = stemOf(scan.selected_file);
  else projectName = dirName;
  if (!projectName) projectName = dirName;

  /* --------------------------------- PCB ---------------------------------- */
  const selected = scan.selected_file ? normalizeRelPath(scan.selected_file) : null;
  let pcb: string | null = null;
  if (selected && extOf(selected) === 'kicad_pcb') pcb = pcbs.find((f) => f.path === selected)?.path ?? null;
  if (!pcb && pcbs.length > 0) {
    pcb =
      pcbs.find((f) => stemOf(f.path) === projectName)?.path ??
      pcbs.find((f) => stemOf(f.path) === dirName)?.path ??
      (pcbs.length === 1 ? pcbs[0].path : pcbs[0].path);
    if (pcbs.length > 1) warnings.push(`检测到多个 .kicad_pcb（${pcbs.length} 个），已选择 ${pcb}`);
  }
  if (!pcb) {
    errors.push('未在工程目录中找到 .kicad_pcb 文件，无法显示 PCB 专业视图');
  } else if (proPath && stemOf(pcb) !== projectName) {
    warnings.push(`工程配置 ${projectName} 未匹配到同名 PCB，已使用 ${pcb}`);
  }

  /* --------------------------- schematic hierarchy ------------------------ */
  const schText = new Map<string, string | null>();
  for (const s of schs) schText.set(s.path, safeRead(readText, s.path));
  const refsByFile = new Map<string, KicadSheetRef[]>();
  for (const s of schs) {
    const t = schText.get(s.path);
    if (t) refsByFile.set(s.path, parseSheetRefs(t));
  }
  const schSet = new Set(schs.map((s) => s.path));
  const referenced = new Set<string>();
  for (const [file, refs] of refsByFile) {
    for (const ref of refs) {
      const resolved = resolveSheetTarget(file, ref.file, schSet);
      if (resolved) referenced.add(resolved);
    }
  }
  const rootCandidates = schs.map((s) => s.path).filter((p) => !referenced.has(p));
  let schematicRoot: string | null = null;
  if (schs.length > 0) {
    const preferred =
      rootCandidates.find((p) => stemOf(p) === projectName) ?? rootCandidates.find((p) => stemOf(p) === dirName) ?? rootCandidates[0];
    schematicRoot = preferred ?? schs.find((s) => stemOf(s.path) === projectName)?.path ?? schs[0].path;
    if (selected && extOf(selected) === 'kicad_sch' && selected !== schematicRoot && schSet.has(selected)) {
      warnings.push(`单独打开原理图子页 ${selected}；工程根页为 ${schematicRoot}`);
    }
    if (!preferred) warnings.push('未能确定原理图根页（可能存在循环引用），已使用第一个原理图文件作为根页');
  } else {
    warnings.push('未在工程目录中找到 .kicad_sch 原理图文件');
  }

  let sheetTree: KicadSheetNode | null = null;
  let sheetInstanceCount = 0;
  if (schematicRoot) {
    const visited = new Set<string>();
    let nodeBudget = 400;
    const buildNode = (file: string, title: string, id: string, depth: number, ancestors: Set<string>): KicadSheetNode => {
      const node: KicadSheetNode = { id, file, title: title || stemOf(file), instances: 1, missing: false, children: [] };
      if (depth >= 12) {
        warnings.push(`原理图层级过深（>12 层），已在 ${file} 处截断`);
        return node;
      }
      const refs = refsByFile.get(file) ?? [];
      refs.forEach((ref, idx) => {
        if (nodeBudget <= 0) return;
        nodeBudget -= 1;
        const target = resolveSheetTarget(file, ref.file, schSet);
        const childId = `${id}>${idx}:${target ?? ref.file}`;
        if (!target) {
          node.children.push({
            id: childId,
            file: resolveSheetTargetDisplay(file, ref.file),
            title: ref.name || stemOf(ref.file),
            instances: 1,
            missing: true,
            children: [],
          });
          if (!warnings.includes(`子页文件缺失：${ref.file}`)) warnings.push(`子页文件缺失：${ref.file}`);
          return;
        }
        if (ancestors.has(target)) {
          node.children.push({ id: childId, file: target, title: ref.name || stemOf(target), instances: 1, missing: false, children: [] });
          warnings.push(`检测到循环引用的子页：${target}`);
          return;
        }
        const nextAnc = new Set(ancestors);
        nextAnc.add(target);
        node.children.push(buildNode(target, ref.name || stemOf(target), childId, depth + 1, nextAnc));
      });
      return node;
    };
    nodeBudget -= 1;
    visited.add(schematicRoot);
    const rootTitle = proSheets.find(([, name]) => name === 'Root') ? 'Root' : stemOf(schematicRoot);
    sheetTree = buildNode(schematicRoot, rootTitle, `root:${schematicRoot}`, 0, new Set([schematicRoot]));
    // count instances (all nodes except root)
    const countNodes = (n: KicadSheetNode): number => 1 + n.children.reduce((a, c) => a + countNodes(c), 0);
    sheetInstanceCount = countNodes(sheetTree) - 1;
    void visited;
  }

  /* ----------------------------- models / board --------------------------- */
  const pcbText = pcb ? safeRead(readText, pcb) : null;
  const models: KicadModelInfo[] = [];
  if (pcbText && pcb) {
    const rawRefs = parsePcbModelRefs(pcbText);
    for (const r of rawRefs) {
      const res = resolveModelReference(r.rawPath, pcb, modelFiles);
      models.push({ reference: r.reference, rawPath: r.rawPath, resolvedPath: res.resolvedPath, format: res.format, status: res.status, reason: res.reason });
    }
  } else if (pcb) {
    warnings.push('无法读取 PCB 文本以预扫描 3D 模型引用（文件可能过大）；3D 视图会在加载时报告模型状态');
  }
  const modelSummary: KicadModelSummary = {
    total: models.length,
    present: models.filter((m) => m.status === 'present').length,
    missing: models.filter((m) => m.status === 'missing').length,
    step: models.filter((m) => m.status === 'unsupported-step').length,
    unsupported: models.filter((m) => m.status === 'unsupported').length,
  };
  if (modelSummary.missing > 0) {
    warnings.push(`有 ${modelSummary.missing} 个 3D 模型引用在本机未找到（这些器件在 3D 视图中显示为占位物）`);
  }
  if (modelSummary.step > 0) {
    warnings.push(`有 ${modelSummary.step} 个 STEP 模型引用：当前版本不解码 STEP（仅支持 WRL/GLB）`);
  }
  if (steps.length > 0 && modelSummary.step === 0) {
    warnings.push(`工程内包含 ${steps.length} 个 .step/.stp 模型文件，当前版本不解码 STEP`);
  }

  const pcbVersion = pcbText ? parseFormatVersion(pcbText) : null;
  const schVersion = schematicRoot ? parseFormatVersion(schText.get(schematicRoot) ?? '') : null;
  const proVersion = proMeta.version !== undefined ? String(proMeta.version) : null;
  for (const [label, v] of [
    ['PCB', pcbVersion],
    ['原理图', schVersion],
  ] as const) {
    if (!v) continue;
    const n = Number(v);
    if (Number.isFinite(n)) {
      if (n > 20260101) warnings.push(`检测到比已验证版本更新的 KiCad 文件格式（${label} version ${v}）；可能无法完整渲染`);
      else if (n < 20200000) warnings.push(`检测到较旧的 KiCad 文件格式（${label} version ${v}）；部分特性可能不受支持`);
    }
  }
  if (proVersion && Number(proVersion) > 3) {
    warnings.push(`工程配置版本为 ${proVersion}（本版本主要按 KiCad 7–9 的 version 3 工程验证）`);
  }

  const boardStats: KicadBoardStats = {
    copperLayers: pcbText ? parseCopperLayerCount(pcbText) : 0,
    pcbVersion,
    schVersion,
    proVersion,
    footprintsEstimate: pcbText ? parseFootprintCount(pcbText) : null,
  };

  /* -------------------------------- manifest ------------------------------ */
  // Open on the schematic when a schematic was picked, or when the project has no PCB at all.
  const initialView: KicadProject['initialView'] =
    selected && extOf(selected) === 'kicad_sch' ? 'schematic' : pcb ? 'pcb' : schematicRoot ? 'schematic' : 'pcb';
  let entry: string | null = null;
  if (initialView === 'schematic' && selected && extOf(selected) === 'kicad_sch' && schSet.has(selected)) entry = selected;
  else entry = pcb ?? schematicRoot;
  if (!entry) {
    errors.push('未找到可渲染的 KiCad 图纸（.kicad_pcb / .kicad_sch）');
  }

  const manifestFiles: KicadManifest['files'] = [];
  const pushFile = (rel: string) => {
    if (!entry) return;
    if (!isSafeManifestPath(rel)) {
      if (!warnings.includes(`跳过不安全的资源路径：${rel}`)) warnings.push(`跳过不安全的资源路径：${rel}`);
      return;
    }
    if (manifestFiles.some((f) => f.path === rel)) return;
    manifestFiles.push({ path: rel, url: `${scan.server_base}${encodeRelPathForUrl(rel)}` });
  };
  if (pcb) pushFile(pcb);
  for (const s of schs) pushFile(s.path);
  for (const m of modelFiles) pushFile(m);
  const manifest: KicadManifest = { entry: entry ?? '', files: manifestFiles };

  const totalMs = scan.scan_ms + (typeof performance !== 'undefined' ? performance.now() - started : 0);
  const project: KicadProject = {
    projectId: scan.project_id,
    root: scan.root,
    sourcePath: scan.source_path,
    name: projectName,
    mode: scan.mode,
    entry: entry ?? '',
    initialView,
    pcb,
    schematicRoot,
    sheetTree,
    sheetFiles: schs.map((s) => s.path).sort(),
    sheetInstanceCount,
    files,
    manifest,
    models,
    modelSummary,
    boardStats,
    warnings: dedupe(warnings),
    errors: dedupe(errors),
    timings: {
      scanMs: Number(scan.scan_ms.toFixed(1)),
      manifestMs: Number((typeof performance !== 'undefined' ? performance.now() - started : 0).toFixed(1)),
      totalMs: Number(totalMs.toFixed(1)),
    },
    openedAt: new Date().toISOString(),
  };
  return { project, manifestMs: project.timings.manifestMs };
}

function dedupe(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function resolveSheetTarget(fromFile: string, refFile: string, schSet: Set<string>): string | null {
  const direct = resolveRelPath('', refFile);
  if (direct && schSet.has(direct)) return direct;
  const relToParent = resolveRelPath(dirnameRel(fromFile), refFile);
  if (relToParent && schSet.has(relToParent)) return relToParent;
  return null;
}

function resolveSheetTargetDisplay(fromFile: string, refFile: string): string {
  return resolveRelPath(dirnameRel(fromFile), refFile) ?? normalizeRelPath(refFile);
}
