// SPDX-License-Identifier: Apache-2.0
// P1-003 WP4 — large-PCB / high-layer performance benchmark (GATED).
//
// Does nothing unless P1_003_BENCH=1, so the default `npx vitest run` stays fast/green.
// Reads the self-authored synthetic fixtures under artifacts/p1_003/test-projects/ plus the
// read-only real fixtures (ecc83, complex_hierarchy, kit-dev-coldfire-xilinx_5213) and the P1-002
// `bom-large` reference; runs read+manifest+analysis, raw parse, netlist/mapping/BOM/checks,
// Gerber export + validation, BOM CSV, and writes evidence JSON + exported Gerber files under
// artifacts/p1_003/evidence/performance/.
//
// This is a Node/vitest worker measurement, NOT the desktop app. Viewer render, 3D loading,
// Gerber preview rendering and UI jank are NOT measured here (NOT TESTED).
//
// Usage (from repo root):
//   $env:P1_003_BENCH='1'; npx vitest run src/test/p1_003ScaleBench.test.ts
//   $env:P1_003_BENCH='1'; $env:P1_003_BENCH_FILTER='scale-500'; npx vitest run src/test/p1_003ScaleBench.test.ts
// The orchestrator scripts/p1_003/scale_run_bench.mjs runs one project per fresh vitest worker
// (so process memory is per-project) and aggregates the raw JSON files.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildBom, bomToCsv } from '../core/p1/bom';
import { runStaticChecks } from '../core/p1/checks';
import { exportGerberSet, type GerberExportResult } from '../core/p1/gerber';
import { validateExcellon, validateGerber } from '../core/p1/gerberVerify';
import { parsePcb, parseSch, type PcbData } from '../core/p1/model';
import { buildComponentMapping, buildPcbNetlist, buildSchematicNetlist, compareNetlists } from '../core/p1/netlist';
import type { P1Analysis } from '../core/p1/analysis';
import { loadFixture } from './p1Fixtures';

const BENCH = process.env.P1_003_BENCH === '1' || process.env.P1_003_BENCH === 'true';
const FILTER = (process.env.P1_003_BENCH_FILTER ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const ROOT = process.cwd();
const P1_003_FIXTURES = path.resolve(ROOT, 'artifacts/p1_003/test-projects');
const P1_002_FIXTURES = path.resolve(ROOT, 'artifacts/p1_002/test-projects');
const OUT_DIR = path.resolve(ROOT, 'artifacts/p1_003/evidence/performance');
const RAW_DIR = path.join(OUT_DIR, 'raw');
const GERBER_DIR = path.join(OUT_DIR, 'gerber');
const MANIFEST_PATH = path.join(P1_003_FIXTURES, 'manifest.json');
const FIXED_TS = '2026-02-01T00:00:00.000Z';

type FixtureKind = 'synthetic-p1-003' | 'real-baseline' | 'p1-002-reference';
interface ProjectCase {
  slug: string;
  kind: FixtureKind;
  /** root for loadFixture({root}); undefined = locateFixture(name) (real ui005 fixtures). */
  root?: string;
  loadName: string;
}
const CASES: ProjectCase[] = [
  { slug: 'scale-160', kind: 'synthetic-p1-003', root: path.join(P1_003_FIXTURES, 'scale-160'), loadName: 'scale-160' },
  { slug: 'scale-300', kind: 'synthetic-p1-003', root: path.join(P1_003_FIXTURES, 'scale-300'), loadName: 'scale-300' },
  { slug: 'scale-500', kind: 'synthetic-p1-003', root: path.join(P1_003_FIXTURES, 'scale-500'), loadName: 'scale-500' },
  { slug: 'scale-hier-300', kind: 'synthetic-p1-003', root: path.join(P1_003_FIXTURES, 'scale-hier-300'), loadName: 'scale-hier-300' },
  { slug: 'ecc83', kind: 'real-baseline', loadName: 'ecc83' },
  { slug: 'complex_hierarchy', kind: 'real-baseline', loadName: 'complex_hierarchy' },
  { slug: 'kit-dev-coldfire-xilinx_5213', kind: 'real-baseline', loadName: 'kit-dev-coldfire-xilinx_5213' },
  { slug: 'p1-002-bom-large', kind: 'p1-002-reference', root: path.join(P1_002_FIXTURES, 'bom-large'), loadName: 'bom-large' },
];
const SELECTED = CASES.filter((c) => FILTER.length === 0 || FILTER.includes(c.slug));

interface ManifestProject {
  slug: string;
  kind: string;
  components: number;
  pcbFootprints: number;
  pads: number;
  nets: number;
  copperLayers: string[];
  copperLayerCount: number;
  tracks: number;
  vias: number;
  zones: number;
  thPads: number;
  boardBBox: { x1: number; y1: number; x2: number; y2: number };
  sheetFiles: string[];
  sheetInstances: number;
  schematicSymbols: number;
  schematicPins: number;
  dnpCount: number;
  excludedCount: number;
  includedCount: number;
  mapping: { matched: number; duplicates: number; mismatched: number; pcbOnly: number; schOnly: number };
  netlistExpected: { pcbNets: number; schNets: number; exact: number; subset: number; overlap: number; split: number; unmatched: number; pcbOnlyNets: number };
  models: { total: number; present: number; step: number; missing: number; unsupported: number };
  expectedGerberFiles: number;
  expectedDrillHits: number;
}
interface Manifest {
  projects: Record<string, ManifestProject>;
  files: Record<string, { bytes: number; sha256: string }>;
}
let manifestCache: Manifest | null = null;
function manifest(): Manifest {
  if (!manifestCache) manifestCache = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as Manifest;
  return manifestCache;
}

const sha256 = (s: string | Buffer): string => crypto.createHash('sha256').update(s).digest('hex');
const round = (n: number): number => Math.round(n * 100) / 100;
const gcFn = (): (() => void) | null => {
  const g = (globalThis as unknown as { gc?: () => void }).gc;
  return typeof g === 'function' ? g : null;
};
interface MemSample {
  rss: number;
  heapTotal: number;
  heapUsed: number;
  external: number;
  arrayBuffers: number;
}
function mem(): MemSample {
  const m = process.memoryUsage();
  return { rss: m.rss, heapTotal: m.heapTotal, heapUsed: m.heapUsed, external: m.external, arrayBuffers: m.arrayBuffers };
}
const MB = 1024 * 1024;
function memMb(m: MemSample): Record<string, number> {
  return { rssMB: round(m.rss / MB), heapUsedMB: round(m.heapUsed / MB), heapTotalMB: round(m.heapTotal / MB), externalMB: round(m.external / MB) };
}

/** Deterministic digest of everything the analysis produced (no timestamps). */
function analysisDigest(a: P1Analysis): { full: string; pcb: string; mapping: string; bom: string; csv: string; checks: string; comparison: string } {
  const pcb = sha256(JSON.stringify(a.pcb));
  const mapping = sha256(JSON.stringify(a.mapping));
  const bom = sha256(JSON.stringify(a.bom));
  const csv = sha256(bomToCsv(a.bom.rows));
  const checks = sha256(JSON.stringify(a.checks.findings));
  const comparison = sha256(JSON.stringify(a.comparison));
  const full = sha256(
    JSON.stringify({
      pcb: a.pcb,
      pcbNetlist: a.pcbNetlist,
      schNetlist: a.schNetlist,
      comparison: a.comparison,
      mapping: a.mapping,
      bom: a.bom,
      findings: a.checks.findings,
      diagnostics: a.diagnostics,
    }),
  );
  return { full, pcb, mapping, bom, csv, checks, comparison };
}

function countPads(pcb: PcbData): number {
  let n = 0;
  for (const f of pcb.footprints) n += f.pads.length;
  return n;
}

function tallyFindings(a: P1Analysis): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const f of a.checks.findings) tally[f.ruleId] = (tally[f.ruleId] ?? 0) + 1;
  return Object.fromEntries(Object.entries(tally).sort(([x], [y]) => x.localeCompare(y)));
}

/** Compare actual analysis against the generator's declared invariants (synthetic fixtures only). */
function checkInvariants(a: P1Analysis, project: { sheetInstanceCount: number; sheetFiles: string[] }, exp: ManifestProject): { checked: number; passed: number; failures: string[] } {
  const failures: string[] = [];
  let checked = 0;
  const eq = (name: string, actual: unknown, expected: unknown): void => {
    checked += 1;
    if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push(`${name}: actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
  };
  const pcb = a.pcb!;
  eq('pcb.footprints.length', pcb.footprints.length, exp.pcbFootprints);
  eq('pcb.pads', countPads(pcb), exp.pads);
  eq('pcb.copperLayers', pcb.copperLayers, exp.copperLayers);
  eq('pcb.tracks.length', pcb.tracks.length, exp.tracks);
  eq('pcb.vias.length', pcb.vias.length, exp.vias);
  eq('pcb.zones.length', pcb.zones.length, exp.zones);
  eq('pcb.thPads', pcb.footprints.reduce((n, f) => n + f.pads.filter((p) => p.type === 'thru_hole').length, 0), exp.thPads);
  eq('pcb.zoneFills', pcb.zones.reduce((n, z) => n + z.fills.length, 0), exp.zones);
  eq('pcbNetlist.nets.length', a.pcbNetlist?.nets.length, exp.nets);
  eq('pcbNetlist.padCount', a.pcbNetlist?.padCount, exp.pads);
  eq('pcbNetlist.padNoNet.length', a.pcbNetlist?.padNoNet.length, 0);
  eq('mapping.matched', a.mapping.matched, exp.mapping.matched);
  eq('mapping.duplicates', a.mapping.duplicates, exp.mapping.duplicates);
  eq('mapping.mismatched', a.mapping.mismatched, exp.mapping.mismatched);
  eq('mapping.pcbOnly', a.mapping.pcbOnly, exp.mapping.pcbOnly);
  eq('mapping.schOnly', a.mapping.schOnly, exp.mapping.schOnly);
  eq('bom.componentCount', a.bom.componentCount, exp.components);
  eq('bom.dnpCount', a.bom.dnpCount, exp.dnpCount);
  eq('bom.excludedCount', a.bom.excludedCount, exp.excludedCount);
  eq('bom.includedCount', a.bom.includedCount, exp.includedCount);
  eq('comparison.pcbNets', a.comparison?.pcbNets, exp.netlistExpected.pcbNets);
  eq('comparison.schNets', a.comparison?.schNets, exp.netlistExpected.schNets);
  eq('comparison.exact', a.comparison?.exact, exp.netlistExpected.exact);
  eq('comparison.subset', a.comparison?.subset, exp.netlistExpected.subset);
  eq('comparison.overlap', a.comparison?.overlap, exp.netlistExpected.overlap);
  eq('comparison.split', a.comparison?.split, exp.netlistExpected.split);
  eq('comparison.unmatched', a.comparison?.unmatched, exp.netlistExpected.unmatched);
  eq('comparison.pcbOnlyNets.length', a.comparison?.pcbOnlyNets.length, exp.netlistExpected.pcbOnlyNets);
  eq('schNetlist.instanceCount', a.schNetlist?.instanceCount, exp.sheetInstances + 1);
  eq('schNetlist.symbolCount', a.schNetlist?.symbolCount, exp.schematicSymbols);
  eq('schNetlist.pinCount', a.schNetlist?.pinCount, exp.schematicPins);
  eq('schNetlist.repeatedInstanceFiles', a.schNetlist?.repeatedInstanceFiles, exp.sheetInstances > 0 ? ['channel.kicad_sch'] : []);
  eq('project.sheetInstanceCount', project.sheetInstanceCount, exp.sheetInstances);
  eq('project.sheetFiles', project.sheetFiles, exp.sheetFiles);
  return { checked, passed: checked - failures.length, failures };
}

function modelSummaryFrom(project: { models?: Array<{ status: string }> }): { total: number; present: number; step: number; missing: number; unsupported: number } {
  const ms = project.models ?? [];
  return {
    total: ms.length,
    present: ms.filter((m) => m.status === 'present').length,
    step: ms.filter((m) => m.status === 'unsupported-step').length,
    missing: ms.filter((m) => m.status === 'missing').length,
    unsupported: ms.filter((m) => m.status === 'unsupported').length,
  };
}

interface StageTimes {
  rawPcbParseMs: number;
  rawSchParseMs: number;
  rawParseMs: number;
  pcbNetlistMs: number;
  schNetlistMs: number;
  compareMs: number;
  mappingMs: number;
  bomMs: number;
  checksMs: number;
  csvMs: number;
  csvAllMs: number;
  gerberMs: number;
  validationMs: number;
  gerberWriteMs: number | null;
}
interface GerberRecord {
  fileCount: number;
  totalBytes: number;
  copperLayerFiles: string[];
  copperLayers: number;
  files: Array<{ name: string; kind: string; layer: string | null; bytes: number }>;
  layersInfo: Array<{ layer: string; file: string; kind: string; itemCount: number }>;
  stats: GerberExportResult['stats'];
  drills: GerberExportResult['drills'];
  warnings: string[];
  certified: boolean;
  openpcbValidation: { ok: boolean; checks: Array<{ name: string; ok: boolean; detail: string }>; issues: string[] };
  independentValidation: { files: number; allOk: boolean; failed: Array<{ name: string; issues: string[]; detail?: string }>; kinds: Record<string, number> };
  exportSha256: string;
  writtenDir: string | null;
}
interface RunRecord {
  wallMs: number;
  loadWallMs: number;
  analysisTotalMs: number;
  timings: P1Analysis['timings'];
  stages: StageTimes;
  csv: { defaultBytes: number; defaultSha256: string; defaultRows: number; allRowsBytes: number; allRows: number; bomGroups: number; bomAllGroups: number; bomWarnings: number };
  gerber: GerberRecord;
  memory: { baseline: Record<string, number>; after: Record<string, number>; afterGc: Record<string, number> | null; peakSampledRssMB: number; peakSampledHeapMB: number; deltaRssMB: number; deltaHeapUsedMB: number };
  actual: Record<string, unknown>;
  findings: Record<string, number>;
  checks: { total: number; errors: number; warnings: number; infos: number; skipped: number };
  diagnostics: string[];
  digest: ReturnType<typeof analysisDigest>;
}

function actualOf(a: P1Analysis, project: { models?: Array<{ status: string }>; sheetInstanceCount: number; sheetFiles: string[] }, pcbBytes: number, schBytes: number): Record<string, unknown> {
  const pcb = a.pcb!;
  return {
    pcbBytes,
    schBytes,
    pcbFootprints: pcb.footprints.length,
    pads: countPads(pcb),
    thPads: pcb.footprints.reduce((n, f) => n + f.pads.filter((p) => p.type === 'thru_hole').length, 0),
    nets: a.pcbNetlist?.nets.length ?? 0,
    copperLayers: pcb.copperLayers,
    tracks: pcb.tracks.length,
    vias: pcb.vias.length,
    zones: pcb.zones.length,
    zoneFills: pcb.zones.reduce((n, z) => n + z.fills.length, 0),
    sheetFiles: project.sheetFiles,
    sheetInstances: project.sheetInstanceCount,
    schInstances: a.schNetlist?.instanceCount ?? 0,
    schSymbols: a.schNetlist?.symbolCount ?? 0,
    schPins: a.schNetlist?.pinCount ?? 0,
    repeatedInstanceFiles: a.schNetlist?.repeatedInstanceFiles ?? [],
    components: a.bom.componentCount,
    included: a.bom.includedCount,
    excluded: a.bom.excludedCount,
    dnp: a.bom.dnpCount,
    bomGroups: a.bom.groupCount,
    bomAllGroups: a.bom.allRows.length,
    mapping: { matched: a.mapping.matched, duplicates: a.mapping.duplicates, mismatched: a.mapping.mismatched, pcbOnly: a.mapping.pcbOnly, schOnly: a.mapping.schOnly },
    comparison: a.comparison
      ? { pcbNets: a.comparison.pcbNets, schNets: a.comparison.schNets, exact: a.comparison.exact, subset: a.comparison.subset, overlap: a.comparison.overlap, split: a.comparison.split, unmatched: a.comparison.unmatched, pcbOnlyNets: a.comparison.pcbOnlyNets.length, partial: a.comparison.partial, pinsInSch: a.comparison.pinsInSch, pinsInPcb: a.comparison.pinsInPcb, pinsMapped: a.comparison.pinsMapped }
      : null,
    models: modelSummaryFrom(project),
  };
}

async function runOnceAsync(c: ProjectCase, runIndex: 1 | 2, writeDisk: boolean): Promise<{ rec: RunRecord; invariants: { checked: number; passed: number; failures: string[] } | null }> {
  const gc = gcFn();
  gc?.();
  const baseline = mem();
  let peakRss = baseline.rss;
  let peakHeap = baseline.heapUsed;
  const sample = (): void => {
    const m = process.memoryUsage();
    if (m.rss > peakRss) peakRss = m.rss;
    if (m.heapUsed > peakHeap) peakHeap = m.heapUsed;
  };
  const tAll = performance.now();

  // ---- loadFixture: scan + manifest + read + analysis --------------------------
  let t = performance.now();
  const loaded = c.root ? await loadFixture(c.loadName, { root: c.root }) : await loadFixture(c.loadName);
  const loadWallMs = performance.now() - t;
  sample();
  const { project, analysis: a } = loaded;
  sample();
  void runIndex;
  const root = c.root ?? project.root;

  // ---- raw parse (fresh objects) ----------------------------------------------
  const pcbPath = path.join(root, project.pcb ?? '');
  const pcbText = fs.readFileSync(pcbPath, 'utf8');
  const schTexts: Array<[string, string]> = project.sheetFiles.map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]);
  const pcbBytes = Buffer.byteLength(pcbText, 'utf8');
  const schBytes = schTexts.reduce((n, [, s]) => n + Buffer.byteLength(s, 'utf8'), 0);
  t = performance.now();
  const pcb2 = parsePcb(pcbText);
  const rawPcbParseMs = performance.now() - t;
  t = performance.now();
  const schMap = new Map<string, ReturnType<typeof parseSch>>();
  for (const [f, s] of schTexts) schMap.set(f, parseSch(s));
  const rawSchParseMs = performance.now() - t;
  sample();

  // ---- netlist / mapping / BOM / checks (fresh) --------------------------------
  t = performance.now();
  const pcbNet = buildPcbNetlist(pcb2);
  const pcbNetlistMs = performance.now() - t;
  t = performance.now();
  const schNet = buildSchematicNetlist(schMap, project);
  const schNetlistMs = performance.now() - t;
  t = performance.now();
  const cmp = compareNetlists(pcbNet, schNet);
  const compareMs = performance.now() - t;
  t = performance.now();
  const mapping = buildComponentMapping(pcb2, schMap);
  const mappingMs = performance.now() - t;
  t = performance.now();
  const bom = buildBom(mapping);
  const bomMs = performance.now() - t;
  void bom; // timing-only: the analysis BOM (a.bom) is the primary object under test; consistency is asserted in digest/invariants
  t = performance.now();
  const checks = runStaticChecks({ project, pcb: pcb2, pro: a.pro, mapping, pcbNetlist: pcbNet, schNetlist: schNet, comparison: cmp, schematics: schMap });
  const checksMs = performance.now() - t;
  void checks; // timing-only: the analysis checks (a.checks) are the primary object under test
  sample();

  // ---- BOM CSV ----------------------------------------------------------------
  t = performance.now();
  const csvDefault = bomToCsv(a.bom.rows);
  const csvMs = performance.now() - t;
  t = performance.now();
  const csvAll = bomToCsv(a.bom.allRows);
  const csvAllMs = performance.now() - t;

  // ---- Gerber export + validation ---------------------------------------------
  t = performance.now();
  const gres = exportGerberSet(a.pcb!, { jobName: c.slug, generatedAt: FIXED_TS });
  const gerberMs = performance.now() - t;
  sample();
  t = performance.now();
  const failed: Array<{ name: string; issues: string[]; detail?: string }> = [];
  const kinds: Record<string, number> = {};
  let filesValidated = 0;
  for (const f of gres.files) {
    if (f.kind === 'gerber') {
      kinds.gerber = (kinds.gerber ?? 0) + 1;
      filesValidated += 1;
      const v = validateGerber(f.content);
      if (!v.ok) failed.push({ name: f.name, issues: [...v.issues] });
    } else if (f.kind === 'excellon') {
      kinds.excellon = (kinds.excellon ?? 0) + 1;
      filesValidated += 1;
      const v = validateExcellon(f.content);
      if (!v.ok) failed.push({ name: f.name, issues: [...v.issues] });
    } else {
      kinds.manifest = (kinds.manifest ?? 0) + 1;
    }
  }
  const validationMs = performance.now() - t;
  sample();

  // ---- write Gerber evidence (run 1 only) --------------------------------------
  let gerberWriteMs: number | null = null;
  let writtenDir: string | null = null;
  if (writeDisk) {
    const dir = path.join(GERBER_DIR, c.slug);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    t = performance.now();
    for (const f of gres.files) fs.writeFileSync(path.join(dir, f.name), f.content, 'utf8');
    gerberWriteMs = performance.now() - t;
    writtenDir = path.relative(ROOT, dir).replace(/\\/g, '/');
    const info = {
      fixture: c.slug,
      kind: c.kind,
      exporter: 'OpenPCB Preview (src/core/p1/gerber.ts)',
      generatedAt: FIXED_TS,
      jobName: gres.jobName,
      fileCount: gres.files.length,
      totalBytes: gres.files.reduce((n, f) => n + Buffer.byteLength(f.content, 'utf8'), 0),
      files: gres.files.map((f) => ({ name: f.name, kind: f.kind, layer: f.layer, bytes: Buffer.byteLength(f.content, 'utf8') })),
      layers: gres.layers,
      stats: gres.stats,
      drills: gres.drills,
      warnings: gres.warnings,
      certified: gres.certified,
      notice: gres.notice,
      openpcbValidation: gres.validation,
    };
    fs.writeFileSync(path.join(dir, '_export-info.json'), `${JSON.stringify(info, null, 2)}\n`, 'utf8');
  }
  sample();

  const exportSha256 = sha256(gres.files.map((f) => `${f.name}\n${f.content}`).join('\n\u0000\n'));
  const totalBytes = gres.files.reduce((n, f) => n + Buffer.byteLength(f.content, 'utf8'), 0);
  const copperLayerFiles = gres.layers.filter((l) => l.kind === 'copper').map((l) => l.layer);

  // ---- invariants (synthetic only) --------------------------------------------
  let inv: { checked: number; passed: number; failures: string[] } | null = null;
  if (c.kind === 'synthetic-p1-003') {
    const exp = manifest().projects[c.slug];
    inv = checkInvariants(a, project, exp);
    // 3D model summary is on the project built by loadFixture; include it via the digest-free path.
    const ms = (project as unknown as { modelSummary?: { total: number; present: number; missing: number; step: number; unsupported: number } }).modelSummary;
    if (ms) {
      for (const k of ['total', 'present', 'step', 'missing', 'unsupported'] as const) {
        inv.checked += 1;
        if (ms[k] !== exp.models[k]) inv.failures.push(`modelSummary.${k}: actual=${ms[k]} expected=${exp.models[k]}`);
        else inv.passed += 1;
      }
    }
  }

  const after = mem();
  const gc2 = gcFn();
  let afterGc: MemSample | null = null;
  if (gc2) {
    gc2();
    afterGc = mem();
  }
  const wallMs = performance.now() - tAll;
  sample();
  const rec: RunRecord = {
    wallMs: round(wallMs),
    loadWallMs: round(loadWallMs),
    analysisTotalMs: a.timings.totalMs,
    timings: a.timings,
    stages: {
      rawPcbParseMs: round(rawPcbParseMs),
      rawSchParseMs: round(rawSchParseMs),
      rawParseMs: round(rawPcbParseMs + rawSchParseMs),
      pcbNetlistMs: round(pcbNetlistMs),
      schNetlistMs: round(schNetlistMs),
      compareMs: round(compareMs),
      mappingMs: round(mappingMs),
      bomMs: round(bomMs),
      checksMs: round(checksMs),
      csvMs: round(csvMs),
      csvAllMs: round(csvAllMs),
      gerberMs: round(gerberMs),
      validationMs: round(validationMs),
      gerberWriteMs: gerberWriteMs === null ? null : round(gerberWriteMs),
    },
    csv: {
      defaultBytes: Buffer.byteLength(csvDefault, 'utf8'),
      defaultSha256: sha256(csvDefault),
      defaultRows: csvDefault.split('\r\n').filter(Boolean).length - 1,
      allRowsBytes: Buffer.byteLength(csvAll, 'utf8'),
      allRows: csvAll.split('\r\n').filter(Boolean).length - 1,
      bomGroups: a.bom.groupCount,
      bomAllGroups: a.bom.allRows.length,
      bomWarnings: a.bom.warnings.length,
    },
    gerber: {
      fileCount: gres.files.length,
      totalBytes,
      copperLayerFiles,
      copperLayers: copperLayerFiles.length,
      files: gres.files.map((f) => ({ name: f.name, kind: f.kind, layer: f.layer, bytes: Buffer.byteLength(f.content, 'utf8') })),
      layersInfo: gres.layers.map((l) => ({ layer: l.layer, file: l.file, kind: l.kind, itemCount: l.itemCount })),
      stats: gres.stats,
      drills: gres.drills,
      warnings: gres.warnings,
      certified: gres.certified,
      openpcbValidation: gres.validation,
      independentValidation: { files: filesValidated, allOk: failed.length === 0, failed, kinds },
      exportSha256,
      writtenDir,
    },
    memory: {
      baseline: memMb(baseline),
      after: memMb(after),
      afterGc: afterGc ? memMb(afterGc) : null,
      peakSampledRssMB: round(peakRss / MB),
      peakSampledHeapMB: round(peakHeap / MB),
      deltaRssMB: round((after.rss - baseline.rss) / MB),
      deltaHeapUsedMB: round((after.heapUsed - baseline.heapUsed) / MB),
    },
    actual: actualOf(a, project as unknown as { models?: Array<{ status: string }>; sheetInstanceCount: number; sheetFiles: string[] }, pcbBytes, schBytes),
    findings: tallyFindings(a),
    checks: { total: a.checks.findings.length, errors: a.checks.errors, warnings: a.checks.warnings, infos: a.checks.infos, skipped: a.checks.skipped.length },
    diagnostics: a.diagnostics,
    digest: analysisDigest(a),
  };
  return { rec, invariants: inv };
}

describe.skipIf(!BENCH)('P1-003 WP4 scale benchmark (gated: P1_003_BENCH=1)', () => {
  for (const c of SELECTED) {
    it(
      `${c.slug} (${c.kind}) — cold/warm, analysis/BOM/checks/Gerber + memory`,
      async () => {
        fs.mkdirSync(RAW_DIR, { recursive: true });
        fs.mkdirSync(GERBER_DIR, { recursive: true });
        const r1 = await runOnceAsync(c, 1, true);
        const r2 = await runOnceAsync(c, 2, false);
        const gcAvailable = gcFn() !== null;
        const determinism = {
          analysisHashEqual: r1.rec.digest.full === r2.rec.digest.full,
          pcbHashEqual: r1.rec.digest.pcb === r2.rec.digest.pcb,
          mappingHashEqual: r1.rec.digest.mapping === r2.rec.digest.mapping,
          bomHashEqual: r1.rec.digest.bom === r2.rec.digest.bom,
          csvHashEqual: r1.rec.csv.defaultSha256 === r2.rec.csv.defaultSha256,
          checksHashEqual: r1.rec.digest.checks === r2.rec.digest.checks,
          comparisonHashEqual: r1.rec.digest.comparison === r2.rec.digest.comparison,
          gerberExportHashEqual: r1.rec.gerber.exportSha256 === r2.rec.gerber.exportSha256,
        };
        const exp = c.kind === 'synthetic-p1-003' ? manifest().projects[c.slug] : null;
        const out = {
          schema: 'p1_003.performance.bench.v1',
          generatedAt: new Date().toISOString(),
          fixture: {
            slug: c.slug,
            kind: c.kind,
            root: path.relative(ROOT, c.root ?? path.resolve(ROOT, 'artifacts/ui005/test-projects', c.loadName)).replace(/\\/g, '/'),
            provenance: c.kind === 'synthetic-p1-003' ? 'self-authored P1-003 synthetic (scripts/p1_003/scale_gen.py)' : c.kind === 'p1-002-reference' ? 'self-authored P1-002 synthetic reference (read-only)' : 'real KiCad demo project in artifacts/ui005/test-projects (read-only)',
            manifestExpectations: exp,
          },
          environment: {
            node: process.version,
            platform: process.platform,
            arch: process.arch,
            vitest: '5.1.2',
            pool: 'threads',
            forcedGcAvailable: gcAvailable,
            gcNote: gcAvailable ? 'global.gc available; gc() called before baseline and after run' : 'global.gc NOT available; memory readings are before/after deltas without forced GC',
            measurementScope: 'Node vitest worker process, NOT the desktop app; viewer/3D/preview/UI jank NOT TESTED',
            cwd: ROOT,
            fixedGerberTimestamp: FIXED_TS,
          },
          invariants: r1.invariants,
          run1: r1.rec,
          run2: r2.rec,
          determinism,
        };
        fs.writeFileSync(path.join(RAW_DIR, `${c.slug}.json`), `${JSON.stringify(out, null, 2)}\n`, 'utf8');
        // Hard assertions: invariants (synthetic) + validation + determinism.
        if (r1.invariants) {
          expect(r1.invariants.failures, `invariant failures for ${c.slug}`).toEqual([]);
          expect(r1.invariants.checked).toBeGreaterThan(20);
        }
        expect(r1.rec.gerber.openpcbValidation.ok).toBe(true);
        expect(r1.rec.gerber.independentValidation.allOk, `validator failures: ${JSON.stringify(r1.rec.gerber.independentValidation.failed.slice(0, 5))}`).toBe(true);
        if (exp) {
          expect(r1.rec.gerber.fileCount).toBe(exp.expectedGerberFiles);
          expect(r1.rec.gerber.copperLayers).toBe(exp.copperLayerCount);
          expect(r1.rec.gerber.drills.pthHits).toBe(exp.expectedDrillHits);
        }
        expect(determinism.analysisHashEqual).toBe(true);
        expect(determinism.csvHashEqual).toBe(true);
        expect(determinism.gerberExportHashEqual).toBe(true);
        expect(r1.rec.gerber.totalBytes).toBe(r2.rec.gerber.totalBytes);
        expect(r1.rec.digest.full).toBe(r2.rec.digest.full);
      },
      600000,
    );
  }
});
