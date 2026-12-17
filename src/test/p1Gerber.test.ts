// SPDX-License-Identifier: Apache-2.0
// P1-001 WP4 — OpenPCB Preview Gerber / Excellon exporter + independent structural validator tests.
//
// Real fixtures are KiCad official demo projects (GPL-3.0, local test data only) under
// artifacts/ui005/test-projects; they are loaded via loadFixture() and the tests skip gracefully when
// the data is absent. Synthetic boards are hand-written .kicad_pcb text passed through the real parsePcb().
//
// The exporter is "OpenPCB Preview": not manufacturing-certified and not verified by a CAM sign-off
// tool. The validators parse the emitted TEXT independently; they are not a CAM sign-off.
import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parsePcb, type PcbData } from '../core/p1/model';
import {
  availableLayers,
  DEFAULT_MASK_EXPANSION_MM,
  exportGerberSet,
  PREVIEW_NOTICE,
  resolveCopperLayers,
  type GerberExportResult,
  type GerberFile,
} from '../core/p1/gerber';
import { analyzeExcellon, validateExcellon, validateGerber } from '../core/p1/gerberVerify';
import { loadFixture, locateFixture } from './p1Fixtures';

const FIXED_TS = '2026-01-01T00:00:00.000Z';
const FIXTURE_NAMES = ['ecc83', 'complex_hierarchy', 'kit-dev-coldfire-xilinx_5213'] as const;
type FixtureName = (typeof FIXTURE_NAMES)[number];

function fixtureAvailable(name: string): boolean {
  const dir = locateFixture(name).root;
  try {
    return fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.kicad_pcb'));
  } catch {
    return false;
  }
}

const fixturePcb: Partial<Record<FixtureName, PcbData>> = {};

beforeAll(async () => {
  for (const name of FIXTURE_NAMES) {
    if (!fixtureAvailable(name)) continue;
    const loaded = await loadFixture(name);
    const pcb = loaded.analysis.pcb;
    if (pcb) fixturePcb[name] = pcb;
  }
}, 60000);

/* --------------------------------- helpers ---------------------------------- */

function fileByName(res: GerberExportResult, suffix: string): GerberFile {
  const f = res.files.find((x) => x.name === suffix || x.name.endsWith(suffix));
  if (!f) throw new Error(`missing file ${suffix}; have ${res.files.map((x) => x.name).join(', ')}`);
  return f;
}

function check(res: GerberExportResult, name: string): { name: string; ok: boolean; detail: string } {
  const c = res.validation.checks.find((x) => x.name === name);
  if (!c) throw new Error(`missing validation check "${name}"; have ${res.validation.checks.map((x) => x.name).join(', ')}`);
  return c;
}

function failedChecks(res: GerberExportResult): string[] {
  return res.validation.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
}

function expectValid(res: GerberExportResult): void {
  expect(failedChecks(res)).toEqual([]);
  expect(res.validation.issues).toEqual([]);
  expect(res.validation.ok).toBe(true);
}

interface LooseManifest {
  tool: string;
  certified: boolean;
  notice: string;
  generatedAt: string;
  jobName: string;
  coordinateConvention: string;
  source: string;
  gerberFormat: string;
  excellonFormat: string;
  options: { maskExpansionMm: number; includeSilkscreenText: boolean; copperText: boolean };
  layers: Array<{ layer: string; file: string; kind: string; description: string; itemCount: number }>;
  drills: {
    pthTools: Array<{ diameter: number; hits: number }>;
    npthTools: Array<{ diameter: number; hits: number }>;
    pthHits: number;
    npthHits: number;
  };
  stats: {
    copperLayers: number;
    footprints: number;
    pads: number;
    tracks: number;
    vias: number;
    zones: number;
    outlineBBox: { x1: number; y1: number; x2: number; y2: number } | null;
    warnings: number;
  };
  outline: {
    sourceBBox: { x1: number; y1: number; x2: number; y2: number } | null;
    gerberBBox: { x1: number; y1: number; x2: number; y2: number } | null;
  };
  warnings: string[];
  limitations: string[];
}

function manifestOf(res: GerberExportResult): LooseManifest {
  const m = fileByName(res, 'manifest.json');
  expect(m.kind).toBe('manifest');
  expect(m.layer).toBeNull();
  return JSON.parse(m.content) as LooseManifest;
}

/* -------------------------- hand-written synthetic boards ------------------- */

// KiCad 9 style layer table (copperLayers is not parsed by model.ts → exporter infers the stack).
const SYNTH_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers
    (0 "F.Cu" signal)
    (2 "B.Cu" signal)
    (5 "F.SilkS" user)
    (7 "B.SilkS" user)
    (1 "F.Mask" user)
    (3 "B.Mask" user)
    (25 "Edge.Cuts" user)
  )
  (net 0 "")
  (net 1 "GND")
  (footprint "Test:FP" (layer "F.Cu") (at 0 0)
    (property "Reference" "U1" (at 0 0 0) (layer "F.SilkS"))
    (pad "1" thru_hole circle (at 10 20) (size 2 2) (drill 1) (layers "*.Cu" "*.Mask") (net 1 "GND"))
    (pad "2" smd rect (at 30 40 90) (size 2 1) (layers "F.Cu" "F.Mask") (net 1 "GND"))
    (pad "3" smd roundrect (at 50 60) (size 4 2) (roundrect_rratio 0.25) (layers "F.Cu" "F.Mask") (net 1 "GND"))
    (pad "4" smd oval (at 70 80) (size 4 2) (layers "F.Cu" "F.Mask") (net 1 "GND"))
    (pad "5" smd rect (at 90 100 45) (size 2 1) (layers "F.Cu" "F.Mask") (net 1 "GND"))
    (pad "6" np_thru_hole circle (at 110 120) (size 2 2) (drill 1.2) (layers "*.Cu" "*.Mask"))
    (pad "7" thru_hole oval (at 130 140) (size 2.4 1.6) (drill 0.8) (layers "*.Cu" "*.Mask") (net 1 "GND"))
    (fp_line (start 1 1) (end 3 1) (stroke (width 0.15) (type solid)) (layer "F.SilkS"))
    (fp_line (start 1 2) (end 3 2) (stroke (width 0.05) (type solid)) (layer "F.SilkS"))
  )
  (gr_line (start 0 0) (end 100 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 100 0) (end 100 80) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 100 80) (end 0 80) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 0 80) (end 0 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_text "HI" (at 50 40) (layer "F.SilkS") (effects (font (size 1 1))))
  (gr_text "A" (at 60 20) (layer "F.Cu") (effects (font (size 1 1))))
  (gr_circle (center 40 20) (end 43 20) (stroke (width 0.12) (type solid)) (fill none) (layer "F.SilkS"))
  (gr_poly (pts (xy 60 60) (xy 64 60) (xy 64 64) (xy 60 64)) (stroke (width 0.1) (type solid)) (fill solid) (layer "F.SilkS"))
  (segment (start 10 20) (end 30 40) (width 0.5) (layer "F.Cu") (net 1))
  (segment (start 10 20) (end 10 40) (width 0.3) (layer "B.Cu") (net 1))
  (via (at 20 30) (size 0.8) (drill 0.4) (layers "F.Cu" "B.Cu") (net 1))
  (zone (net 1) (net_name "GND") (layer "F.Cu")
    (filled_polygon (layer "F.Cu") (pts (xy 2 2) (xy 6 2) (xy 6 6) (xy 2 6)))
  )
)
`;

// Tiny board with a single MAJOR (>180 deg) arc on F.SilkS, centred at (20,20) r=10:
// pcb start (30,20) -> mid (12.928932,12.928932) -> end (20,10). In Gerber space (Y=-pcbY) this is a
// 270-degree clockwise arc; bounds must be x 10..30, y -30..-10. Catches arc-direction/bounds mistakes.
const ARC_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (5 "F.SilkS" user) (7 "B.SilkS" user) (25 "Edge.Cuts" user))
  (net 0 "")
  (gr_line (start 0 0) (end 40 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 40 0) (end 40 40) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 40 40) (end 0 40) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 0 40) (end 0 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_arc (start 30 20) (mid 12.928932 12.928932) (end 20 10) (stroke (width 0.12) (type solid)) (layer "F.SilkS"))
)
`;

// Outline whose top is a circular arc through (40,0) -> (15.658796, 9.620194) -> (0,0), centre (20,-15),
// r=25. The arc apex is (20,10): model.ts boardBBox only includes the three defining points, so
// pcb.boardBBox.y2 = 9.620194 while the true Gerber outline reaches y=10 (pcb) / -10 (Gerber).
const OUTLINE_ARC_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (25 "Edge.Cuts" user))
  (net 0 "")
  (gr_line (start 0 0) (end 40 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_arc (start 40 0) (mid 15.658796 9.620194) (end 0 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
)
`;

// Outline made of a single filled circle: centre (20,20), r=10. Emitted as a 96-gon region whose
// cardinal extrema are exact, so the outline bbox still equals pcb.boardBBox.
const OUTLINE_CIRCLE_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (25 "Edge.Cuts" user))
  (net 0 "")
  (gr_circle (center 20 20) (end 30 20) (stroke (width 0.1) (type solid)) (fill solid) (layer "Edge.Cuts"))
)
`;

// Board with a trapezoid pad (not modelled geometrically by PcbData) and no Edge.Cuts at all.
const TRAPEZOID_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (1 "F.Mask" user) (3 "B.Mask" user))
  (net 0 "")
  (footprint "Test:TRAP" (layer "F.Cu") (at 0 0)
    (pad "1" smd trapezoid (at 10 10) (size 3 2) (layers "F.Cu" "F.Mask") (net 0 ""))
  )
)
`;

const synthPcb = parsePcb(SYNTH_BOARD);
const synthRes = exportGerberSet(synthPcb, { generatedAt: FIXED_TS });

/* ------------------------- independent validator tests ---------------------- */

describe('gerberVerify — independent structural parsers', () => {
  it('accepts a minimal hand-written RS-274X file and reports draws/flashes/bounds', () => {
    const g = [
      'G04 hand-written*',
      '%FSLAX46Y46*%',
      '%MOMM*%',
      '%LPD*%',
      '%ADD10C,0.250*%',
      'G01*',
      'D10*',
      'X1000000Y2000000D02*',
      'X3000000Y4000000D01*',
      'X5000000Y6000000D03*',
      'M02*',
      '',
    ].join('\n');
    const v = validateGerber(g);
    expect(v.ok).toBe(true);
    expect(v.issues).toEqual([]);
    expect(v.stats).toEqual({
      format: 'RS-274X',
      units: 'mm',
      apertures: 1,
      flashes: 1,
      draws: 1,
      regions: 0,
      bounds: { x1: 1, y1: 2, x2: 5, y2: 6 },
    });
  });

  it('rejects malformed Gerber: empty, missing M02, missing MO, undefined aperture, unbalanced %', () => {
    expect(validateGerber('').ok).toBe(false);
    const base = ['%FSLAX46Y46*%', '%MOMM*%', '%ADD10C,0.250*%', 'D10*', 'X1000000Y2000000D03*', 'M02*', ''].join('\n');
    expect(validateGerber(base).ok).toBe(true);

    const noEnd = base.replace('M02*\n', '');
    const v1 = validateGerber(noEnd);
    expect(v1.ok).toBe(false);
    expect(v1.issues.join(' ')).toMatch(/M02/);

    const noMo = base.replace('%MOMM*%\n', '');
    const v2 = validateGerber(noMo);
    expect(v2.ok).toBe(false);
    expect(v2.issues.join(' ')).toMatch(/MO units/);

    const undef = base.replace('D10*\n', 'D11*\n');
    const v3 = validateGerber(undef);
    expect(v3.ok).toBe(false);
    expect(v3.issues.join(' ')).toMatch(/D11/);

    const unbalanced = base.replace('%MOMM*%', '%MOMM*');
    const v4 = validateGerber(unbalanced);
    expect(v4.ok).toBe(false);
    expect(v4.issues.join(' ')).toMatch(/%|extended/i);

    // D03 without any aperture selected
    const noAperture = ['%FSLAX46Y46*%', '%MOMM*%', 'X1000000Y2000000D03*', 'M02*', ''].join('\n');
    const v5 = validateGerber(noAperture);
    expect(v5.ok).toBe(false);
    expect(v5.issues.join(' ')).toMatch(/aperture/i);
  });

  it('parses a hand-written G75/G03 arc, includes its extrema in bounds, and flags an endpoint off the circle', () => {
    const good = [
      '%FSLAX46Y46*%',
      '%MOMM*%',
      '%ADD10C,0.250*%',
      'G01*',
      'G75*',
      'D10*',
      'X10000000Y0D02*',
      'G03*',
      'X0Y10000000I-10000000J0D01*',
      'G01*',
      'M02*',
      '',
    ].join('\n');
    const v = validateGerber(good);
    expect(v.ok).toBe(true);
    expect(v.stats.draws).toBe(1);
    expect(v.stats.bounds).toEqual({ x1: 0, y1: 0, x2: 10, y2: 10 });

    const bad = good.replace('X0Y10000000I-10000000J0D01*', 'X0Y12000000I-10000000J0D01*');
    const vb = validateGerber(bad);
    expect(vb.ok).toBe(false);
    expect(vb.issues.join(' ')).toMatch(/arc end point is not on/i);
  });

  it('validates a hand-written Excellon file and reports tools, hits and bounds', () => {
    const d = [
      'M48',
      ';hand-written',
      'FMAT,2',
      'METRIC,TZ',
      'T1C0.8',
      'T2C1.0',
      '%',
      'G90',
      'G05',
      'T1',
      'X10.5Y-20.25',
      'T2',
      'X30Y-40',
      'T0',
      'M30',
      '',
    ].join('\n');
    const v = validateExcellon(d);
    expect(v.ok).toBe(true);
    expect(v.issues).toEqual([]);
    expect(v.stats.tools).toEqual([
      { code: 'T1', diameter: 0.8 },
      { code: 'T2', diameter: 1 },
    ]);
    expect(v.stats.hits).toBe(2);
    expect(v.stats.bounds).toEqual({ x1: 10.5, y1: -40, x2: 30, y2: -20.25 });
    // Extended analysis (used by the exporter cross-check) exposes per-tool hits.
    expect(analyzeExcellon(d).toolHits).toEqual([
      { code: 'T1', diameter: 0.8, hits: 1 },
      { code: 'T2', diameter: 1, hits: 1 },
    ]);
  });

  it('rejects malformed Excellon: missing M30, hit on undefined tool, tool defined but unused, missing METRIC', () => {
    const base = ['M48', 'FMAT,2', 'METRIC,TZ', 'T1C0.8', '%', 'G90', 'G05', 'T1', 'X10Y-20', 'T0', 'M30', ''].join('\n');
    expect(validateExcellon(base).ok).toBe(true);
    expect(validateExcellon(base.replace('M30\n', '')).ok).toBe(false);

    const undef = base.replace('T1\nX10Y-20', 'T9\nX10Y-20');
    const vu = validateExcellon(undef);
    expect(vu.ok).toBe(false);
    expect(vu.issues.join(' ')).toMatch(/T9/);

    const unused = base.replace('T1C0.8\n', 'T1C0.8\nT2C1.2\n');
    const vn = validateExcellon(unused);
    expect(vn.ok).toBe(false);
    expect(vn.issues.join(' ')).toMatch(/T2.*never used/);

    const noMetric = base.replace('METRIC,TZ\n', '');
    const vm = validateExcellon(noMetric);
    expect(vm.ok).toBe(false);
    expect(vm.issues.join(' ')).toMatch(/METRIC/);
  });
});

/* ------------------------------ synthetic board ----------------------------- */

describe('OpenPCB Preview exporter — synthetic board (exact geometry, shapes, mask, drill)', () => {
  it('exports the 2-layer stack and the canonical layer/file set', () => {
    // The exporter must resolve F.Cu/B.Cu whether or not model.ts populates copperLayers.
    expect(resolveCopperLayers(synthPcb)).toEqual(['F.Cu', 'B.Cu']);
    if (synthPcb.copperLayers.length > 0) expect(synthPcb.copperLayers).toEqual(['F.Cu', 'B.Cu']);
    expect(availableLayers(synthPcb).map((l) => l.layer)).toEqual([
      'F.Cu',
      'B.Cu',
      'F.Mask',
      'B.Mask',
      'F.SilkS',
      'B.SilkS',
      'Edge.Cuts',
      'drill',
      'drill',
    ]);
    expect(synthRes.layers.map((l) => l.layer)).toEqual([
      'F.Cu',
      'B.Cu',
      'F.Mask',
      'B.Mask',
      'F.SilkS',
      'B.SilkS',
      'Edge.Cuts',
      'drill',
      'drill',
    ]);
    expect(synthRes.files.map((f) => f.name)).toEqual([
      'openpcb-preview-F_Cu.gbr',
      'openpcb-preview-B_Cu.gbr',
      'openpcb-preview-F_Mask.gbr',
      'openpcb-preview-B_Mask.gbr',
      'openpcb-preview-F_SilkS.gbr',
      'openpcb-preview-B_SilkS.gbr',
      'openpcb-preview-Edge_Cuts.gbr',
      'openpcb-preview-PTH.drl',
      'openpcb-preview-NPTH.drl',
      'manifest.json',
    ]);
    expect(synthRes.files.every((f) => f.bytes === Buffer.byteLength(f.content, 'utf8'))).toBe(true);
    expect(synthRes.stats.copperLayers).toBe(2);
    expect(synthRes.certified).toBe(false);
    expect(synthRes.notice).toContain('not manufacturing-certified');
    expect(PREVIEW_NOTICE).toContain('not verified by a CAM sign-off tool');
    expectValid(synthRes);
    for (const c of synthRes.validation.checks) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);
  });

  it('falls back to inferring the copper stack from board objects when PcbData.copperLayers is empty', () => {
    // Simulates the model.ts KiCad 9 layer-table parse gap: copperLayers=[] while objects reference F.Cu/B.Cu.
    const stripped: PcbData = { ...synthPcb, copperLayers: [] };
    const res = exportGerberSet(stripped, { generatedAt: FIXED_TS });
    expect(res.layers.filter((l) => l.kind === 'copper').map((l) => l.layer)).toEqual(['F.Cu', 'B.Cu']);
    expect(res.stats.copperLayers).toBe(2);
    expectValid(res);
    expect(check(res, 'copper-counts:F.Cu').ok).toBe(true);
    expect(check(res, 'copper-counts:B.Cu').ok).toBe(true);
    expect(res.warnings.some((w) => /copper stack inferred from board objects: F\.Cu, B\.Cu/.test(w))).toBe(true);
    // Geometry is identical to the export that used the declared copperLayers; only warnings differ.
    expect(fileByName(res, 'F_Cu.gbr').content).toBe(fileByName(synthRes, 'F_Cu.gbr').content);
    expect(fileByName(res, 'B_Cu.gbr').content).toBe(fileByName(synthRes, 'B_Cu.gbr').content);
    // With declared copper layers the inference warning is absent; if model.ts leaves copperLayers
    // empty, the same warning is expected instead.
    expect(synthRes.warnings.some((w) => /copper stack inferred/.test(w))).toBe(synthPcb.copperLayers.length === 0);
  });

  it('applies Y = -pcbY in Gerber and Excellon (outline bbox maps to y in [-y2, -y1])', () => {
    expect(synthPcb.boardBBox).toEqual({ x1: 0, y1: 0, x2: 100, y2: 80 });
    expect(synthRes.stats.outlineBBox).toEqual({ x1: 0, y1: 0, x2: 100, y2: 80 });
    const edge = fileByName(synthRes, 'Edge_Cuts.gbr');
    const v = validateGerber(edge.content);
    expect(v.ok).toBe(true);
    expect(v.stats.draws).toBe(4);
    expect(v.stats.bounds).toEqual({ x1: 0, y1: -80, x2: 100, y2: 0 });
    const ob = check(synthRes, 'outline-bbox');
    expect(ob.ok).toBe(true);
    expect(ob.detail).toMatch(/max delta 0\.000000 mm/);
    // A pcb line (0,0)->(100,0) is emitted as X0Y0 -> X100000000Y0.
    expect(edge.content).toContain('X0Y0D02*\nX100000000Y0D01*');
    // pcb (100,0) -> (100,80) becomes Y=-80 (negative Y).
    expect(edge.content).toContain('X100000000Y0D02*\nX100000000Y-80000000D01*');

    // Track from pcb (10,20) to (30,40) on F.Cu -> X..Y-.. (6-decimal integer units).
    const fcu = fileByName(synthRes, 'F_Cu.gbr');
    expect(fcu.content).toContain('X10000000Y-20000000D02*\nX30000000Y-40000000D01*');
    // Via at pcb (20,30) flashed at Y=-30 on copper and drilled at X20.0Y-30.0 (explicit decimal point).
    expect(fcu.content).toContain('X20000000Y-30000000D03*');
    expect(fileByName(synthRes, 'PTH.drl').content).toContain('X20.0Y-30.0');
    // Manifest records both coordinate spaces for the outline.
    const m = manifestOf(synthRes);
    expect(m.coordinateConvention).toBe('Y = -pcbY (mm)');
    expect(m.outline.sourceBBox).toEqual({ x1: 0, y1: 0, x2: 100, y2: 80 });
    expect(m.outline.gerberBBox).toEqual({ x1: 0, y1: -80, x2: 100, y2: 0 });
  });

  it('emits pad shapes / tracks / vias / zones with deterministic primitive counts', () => {
    const fcu = fileByName(synthRes, 'F_Cu.gbr');
    const bcu = fileByName(synthRes, 'B_Cu.gbr');
    const vF = validateGerber(fcu.content);
    const vB = validateGerber(bcu.content);
    expect(vF.ok).toBe(true);
    expect(vB.ok).toBe(true);

    // F.Cu: 1 track draw; flashes = via + TH circle pad + rect@90; regions = roundrect + oval +
    // rect@45 + TH oval + 1 zone fill = 5.
    expect(vF.stats.draws).toBe(1);
    expect(vF.stats.flashes).toBe(3);
    expect(vF.stats.regions).toBe(5);
    // B.Cu: 1 track draw; flashes = via + TH circle pad; regions = TH oval pad.
    expect(vB.stats.draws).toBe(1);
    expect(vB.stats.flashes).toBe(2);
    expect(vB.stats.regions).toBe(1);
    expect(check(synthRes, 'copper-counts:F.Cu').ok).toBe(true);
    expect(check(synthRes, 'copper-counts:B.Cu').ok).toBe(true);
    // 1 track + 5 region primitives on F.Cu => 6 D01 commands inside regions plus 1 track draw.
    expect((fcu.content.match(/G36\*/g) ?? []).length).toBe(5);
    expect((fcu.content.match(/G37\*/g) ?? []).length).toBe(5);
    // rect@90 (2x1) is flashed with swapped aperture 1.000 x 2.000.
    expect(fcu.content).toContain('R,1.000X2.000');
    // circle TH pad 2x2 flashed with C,2.000; TH oval pad is a region (not a flash).
    expect(fcu.content).toContain('C,2.000');
    // Zone fill vertices at pcb (2,2)..(6,6) -> Gerber X2Y-2 ... X6Y-6 in a G36 region.
      // Contour is closed explicitly (last D01 returns to the first vertex) for third-party parsers.
      expect(fcu.content).toMatch(/G36\*\nG01\*\nX2000000Y-2000000D02\*\nX6000000Y-2000000D01\*\nX6000000Y-6000000D01\*\nX2000000Y-6000000D01\*\nX2000000Y-2000000D01\*\nG37\*/);
    // via.aperture 0.8 on copper; 2-layer via appears on both F.Cu and B.Cu.
    expect(fcu.content).toContain('C,0.800');
    expect(bcu.content).toContain('C,0.800');
  });

  it('expands mask openings by maskExpansionMm, keeps vias tented, and honours *.Mask / side-mask layer membership', () => {
    const fmask = fileByName(synthRes, 'F_Mask.gbr');
    const bmask = fileByName(synthRes, 'B_Mask.gbr');
    const vFm = validateGerber(fmask.content);
    const vBm = validateGerber(bmask.content);
    expect(vFm.ok).toBe(true);
    expect(vBm.ok).toBe(true);
    expect(DEFAULT_MASK_EXPANSION_MM).toBe(0.05);

    // F.Mask openings: TH circle (C 2.1), rect@90 (R 1.1x2.1), roundrect (region), oval (region),
    // rect@45 (region), NPTH circle (C 2.1), TH oval (region) => 3 flashes + 4 regions.
    expect(vFm.stats.draws).toBe(0);
    expect(vFm.stats.flashes).toBe(3);
    expect(vFm.stats.regions).toBe(4);
    // B.Mask: TH circle flash, NPTH flash, TH oval region => 2 flashes + 1 region.
    expect(vBm.stats.flashes).toBe(2);
    expect(vBm.stats.regions).toBe(1);
    expect(fmask.content).toContain('C,2.100');
    expect(fmask.content).toContain('R,1.100X2.100');
    expect(check(synthRes, 'mask-counts:F.Mask').ok).toBe(true);
    expect(check(synthRes, 'mask-counts:B.Mask').ok).toBe(true);
    // Vias are tented: via at (20,30) never appears as a mask opening (no C,0.900 aperture, no flash at Y-30).
    expect(fmask.content).not.toContain('C,0.900');
    expect(bmask.content).not.toContain('C,0.900');
    expect(fmask.content).not.toContain('X20000000Y-30000000');
    expect(bmask.content).not.toContain('X20000000Y-30000000');
    // NPTH pad (110,120) is in both mask layers but not on copper.
    expect(fmask.content).toContain('X110000000Y-120000000D03*');
    expect(bmask.content).toContain('X110000000Y-120000000D03*');
    expect(fileByName(synthRes, 'F_Cu.gbr').content).not.toContain('X110000000Y-120000000');
    expect(fileByName(synthRes, 'B_Cu.gbr').content).not.toContain('X110000000Y-120000000');

    // Custom expansion 0.1 mm: circle 2.2, rect@90 1.2x2.2, all openings shift consistently.
    const wide = exportGerberSet(synthPcb, { layers: ['F.Mask', 'B.Mask'], maskExpansionMm: 0.1, generatedAt: FIXED_TS });
    expectValid(wide);
    const wf = fileByName(wide, 'F_Mask.gbr');
    expect(wf.content).toContain('C,2.200');
    expect(wf.content).toContain('R,1.200X2.200');
    expect(validateGerber(wf.content).stats.flashes).toBe(3);
    expect(validateGerber(wf.content).stats.regions).toBe(4);
    // Mask expansion is a documented assumption/option (manifest options + layer descriptions), not a warning.
    expect(wide.warnings.join(' ')).not.toMatch(/mask expansion|Mask openings/i);
    expect(manifestOf(wide).layers.find((l) => l.layer === 'F.Mask')!.description).toContain('0.1 mm');
    // Manifest records the option actually used.
    expect(manifestOf(wide).options.maskExpansionMm).toBe(0.1);
  });

  it('emits Excellon PTH/NPTH with sorted tools, grouped hits, decimal mm coordinates and Y = -pcbY', () => {
    const pth = fileByName(synthRes, 'PTH.drl');
    const npth = fileByName(synthRes, 'NPTH.drl');
    expect(pth.kind).toBe('excellon');
    expect(pth.layer).toBeNull();
    expect(npth.layer).toBeNull();

    // PTH = 1 via (0.4 @ 20,30) + thru_hole circle (1.0 @ 10,20) + thru_hole oval (0.8 @ 130,140) = 3.
    expect(synthRes.drills.pthHits).toBe(3);
    expect(synthRes.drills.npthHits).toBe(1);
    expect(synthRes.drills.pthTools).toEqual([
      { diameter: 0.4, hits: 1 },
      { diameter: 0.8, hits: 1 },
      { diameter: 1, hits: 1 },
    ]);
    expect(synthRes.drills.npthTools).toEqual([{ diameter: 1.2, hits: 1 }]);

    expect(pth.content.startsWith('M48\n')).toBe(true);
    expect(pth.content).toContain('FMAT,2\nMETRIC,TZ\n');
    expect(pth.content).toContain(';TYPE=PLATED');
    // Tools are sorted ascending T1..T3; hit lines are decimal mm, Y negated.
    const pthLines = pth.content.split('\n');
    // P1-002: tool diameters always carry a decimal point (gerbonara rejects bare `T3C1`).
    expect(pthLines.filter((l) => /^T\d+C/.test(l))).toEqual(['T1C0.4', 'T2C0.8', 'T3C1.0']);
    expect(pth.content).toContain('T1\nX20.0Y-30.0\nT2\nX130.0Y-140.0\nT3\nX10.0Y-20.0\nT0\nM30\n');
    expect(npth.content).toContain('T1C1.2');
    expect(npth.content).toContain('X110.0Y-120.0');
    expect(npth.content).toContain(';TYPE=NON_PLATED');

    const vp = validateExcellon(pth.content);
    const vn = validateExcellon(npth.content);
    expect(vp.ok).toBe(true);
    expect(vn.ok).toBe(true);
    expect(vp.stats.hits).toBe(3);
    expect(vp.stats.bounds).toEqual({ x1: 10, y1: -140, x2: 130, y2: -20 });
    expect(vp.stats.tools.map((t) => t.diameter)).toEqual([0.4, 0.8, 1]);
    expect(vn.stats.hits).toBe(1);
    expect(vn.stats.tools).toEqual([{ code: 'T1', diameter: 1.2 }]);
    expect(vn.stats.bounds).toEqual({ x1: 110, y1: -120, x2: 110, y2: -120 });
    // Cross-checks pass.
    expect(check(synthRes, 'drill-counts').ok).toBe(true);
    expect(check(synthRes, 'drill-counts').detail).toContain('1 vias + 2 thru_hole pads');
    expect(check(synthRes, 'drill-tools').ok).toBe(true);
    expect(check(synthRes, 'excellon:PTH').ok).toBe(true);
    expect(check(synthRes, 'excellon:NPTH').ok).toBe(true);
  });

  it('emits silkscreen strokes/arcs/circles/filled polygons but never text; warns about omitted text', () => {
    const silk = fileByName(synthRes, 'F_SilkS.gbr');
    const vs = validateGerber(silk.content);
    expect(vs.ok).toBe(true);
    // fp_line x2, stroked circle x2 arcs => 4 draws; filled gr_poly => 1 region; text "HI" omitted.
    expect(vs.stats.draws).toBe(4);
    expect(vs.stats.flashes).toBe(0);
    expect(vs.stats.regions).toBe(1);
    expect(silk.content).not.toContain('HI');
    expect(check(synthRes, 'silk-counts:F.SilkS').ok).toBe(true);
    expect(check(synthRes, 'silk-counts:F.SilkS').detail).toContain('text omitted: 1');
    // Thin 0.05 fp_line is raised to the 0.12 mm minimum silk stroke.
    expect(silk.content).toContain('C,0.120');
    expect(silk.content).toContain('C,0.150');
    expect(silk.content).toMatch(/G0[23]\*/); // stroked circle = two arcs
    expect(silk.content).toContain('G36*');
    // Empty silk layer still produces a valid minimal file with M02 and no apertures.
    const bsilk = fileByName(synthRes, 'B_SilkS.gbr');
    const vb = validateGerber(bsilk.content);
    expect(vb.ok).toBe(true);
    expect(vb.stats.apertures).toBe(0);
    expect(vb.stats.draws + vb.stats.flashes + vb.stats.regions).toBe(0);
    expect(bsilk.content.trimEnd().endsWith('M02*')).toBe(true);

    // Warnings mention omitted silkscreen text (PcbData text graphics) and the KiCad 9 property-text gap.
    expect(synthRes.warnings.some((w) => /Silkscreen text omitted: 1 text item\(s\) \(F\.SilkS: 1\)/.test(w))).toBe(true);
    expect(synthRes.warnings.some((w) => /Reference\/Value property texts/.test(w))).toBe(true);
    // includeSilkscreenText is accepted but does not cause text to be fabricated: content is identical.
    const requested = exportGerberSet(synthPcb, { layers: ['F.SilkS'], includeSilkscreenText: true, generatedAt: FIXED_TS });
    expect(fileByName(requested, 'F_SilkS.gbr').content).toBe(silk.content);
    expect(requested.warnings.some((w) => /includeSilkscreenText=true was requested/.test(w))).toBe(true);
    expect(manifestOf(requested).options.includeSilkscreenText).toBe(true);
  });

  it('omits copper text by default and renders it with the built-in approximate stroke font only when copperText=true', () => {
    // Default: copper text "A" at (60,20) on F.Cu is omitted, with a warning; F.Cu stays at 1 draw.
    expect(validateGerber(fileByName(synthRes, 'F_Cu.gbr').content).stats.draws).toBe(1);
    expect(synthRes.warnings.some((w) => /Copper-layer text omitted: 1 text item\(s\) \(F\.Cu: 1\)/.test(w))).toBe(true);
    expect(fileByName(synthRes, 'F_Cu.gbr').content).not.toContain('single-stroke');

    const withText = exportGerberSet(synthPcb, { copperText: true, generatedAt: FIXED_TS });
    expectValid(withText);
    const fcu = fileByName(withText, 'F_Cu.gbr');
    const v = validateGerber(fcu.content);
    expect(v.ok).toBe(true);
    // "A" glyph = 5 stroke segments + the one track draw.
    expect(v.stats.draws).toBe(6);
    expect(v.stats.flashes).toBe(3);
    expect(v.stats.regions).toBe(5);
    expect(check(withText, 'copper-counts:F.Cu').ok).toBe(true);
    expect(check(withText, 'items:F.Cu').ok).toBe(true);
    expect(withText.warnings.some((w) => /built-in approximate single-stroke font: 1 item\(s\), 5 stroke segment/.test(w))).toBe(true);
    expect(withText.warnings.some((w) => /Copper-layer text omitted/.test(w))).toBe(false);
    expect(manifestOf(withText).options.copperText).toBe(true);
    // Text strokes are inside the board area (centred on pcb 60,20 -> Gerber y -20).
    expect(v.stats.bounds?.x1).toBeLessThan(60);
    expect(v.stats.bounds?.y2).toBeGreaterThan(-20);
  });

  it('emits a major (>180 deg) arc with the correct direction and exact extrema in bounds', () => {
    const arcPcb = parsePcb(ARC_BOARD);
    expect(arcPcb.boardBBox).toEqual({ x1: 0, y1: 0, x2: 40, y2: 40 });
    const res = exportGerberSet(arcPcb, { layers: ['F.SilkS', 'Edge.Cuts'], generatedAt: FIXED_TS });
    expectValid(res);
    const silk = fileByName(res, 'F_SilkS.gbr');
    const v = validateGerber(silk.content);
    expect(v.ok).toBe(true);
    expect(v.stats.draws).toBe(1);
    // 270-degree clockwise arc in Gerber space: G02 with I/J centre offsets relative to start.
    expect(silk.content).toContain('G02*');
    expect(silk.content).not.toContain('G03*');
    expect(silk.content).toMatch(/X20000000Y-10000000I-10000000J0D01\*/);
    expect(v.stats.bounds).toEqual({ x1: 10, y1: -30, x2: 30, y2: -10 });
    expect(check(res, 'silk-counts:F.SilkS').ok).toBe(true);
    expect(check(res, 'gerber:F.SilkS').ok).toBe(true);
  });

  it('handles an Edge.Cuts arc: validator bounds include the arc apex, while model boardBBox only has start/mid/end', () => {
    const arcPcb = parsePcb(OUTLINE_ARC_BOARD);
    expect(arcPcb.edgeCuts.map((g) => g.kind)).toEqual(['line', 'arc']);
    // model.ts bbox only uses the three arc points (start/mid/end); the true apex is at pcb y=10.
    expect(arcPcb.boardBBox!.x1).toBe(0);
    expect(arcPcb.boardBBox!.x2).toBe(40);
    expect(arcPcb.boardBBox!.y2).toBeCloseTo(9.620194, 5);
    expect(arcPcb.boardBBox!.y2).toBeLessThan(10);

    const res = exportGerberSet(arcPcb, { layers: ['Edge.Cuts'], generatedAt: FIXED_TS });
    expectValid(res);
    const edge = fileByName(res, 'Edge_Cuts.gbr');
    const v = validateGerber(edge.content);
    expect(v.ok).toBe(true);
    expect(v.stats.draws).toBe(2); // one line + one native arc, no polyline approximation
    expect(edge.content).toMatch(/G0[23]\*/);
    // Gerber bounds are the true geometric extent: arc apex at pcb (20,10) -> Y = -10.
    expect(v.stats.bounds).toEqual({ x1: 0, y1: -10, x2: 40, y2: 0 });
    // Different from boardBBox by 0.379806 mm, so the check explains the model bbox limitation instead
    // of reporting a Gerber error; it still passes because the arc-aware geometric expectation matches.
    const ob = check(res, 'outline-bbox');
    expect(ob.ok).toBe(true);
    expect(ob.detail).toMatch(/full outline geometry/);
    expect(ob.detail).toMatch(/model\.ts only uses arc start\/mid\/end points/);
    expect(ob.detail).toMatch(/1 arc\(s\) on Edge\.Cuts/);
    expect(ob.detail).not.toMatch(/max delta 0\.000000/);
    expect(check(res, 'outline-counts').ok).toBe(true);
    expect(manifestOf(res).outline.gerberBBox).toEqual({ x1: 0, y1: -10, x2: 40, y2: 0 });
    // stats.outlineBBox remains the source boardBBox (KiCad coordinates).
    expect(res.stats.outlineBBox).toEqual(arcPcb.boardBBox);
  });

  it('emits a filled Edge.Cuts circle as a 96-gon region whose bounds equal centre ± radius (boardBBox match)', () => {
    const circPcb = parsePcb(OUTLINE_CIRCLE_BOARD);
    expect(circPcb.boardBBox).toEqual({ x1: 10, y1: 10, x2: 30, y2: 30 });
    const res = exportGerberSet(circPcb, { layers: ['Edge.Cuts'], generatedAt: FIXED_TS });
    expectValid(res);
    const edge = fileByName(res, 'Edge_Cuts.gbr');
    const v = validateGerber(edge.content);
    expect(v.ok).toBe(true);
    expect(v.stats.regions).toBe(1);
    expect(v.stats.flashes).toBe(0);
    expect(v.stats.apertures).toBe(0);
    expect(v.stats.bounds).toEqual({ x1: 10, y1: -30, x2: 30, y2: -10 });
    const ob = check(res, 'outline-bbox');
    expect(ob.ok).toBe(true);
    expect(ob.detail).toMatch(/max delta 0\.000000 mm/);
    expect(check(res, 'outline-counts').ok).toBe(true);
    expect(check(res, 'items:Edge.Cuts').ok).toBe(true);
  });

  it('falls back to a bounding-box region for trapezoid/custom pads with a warning, and handles a board without Edge.Cuts', () => {
    const pcb = parsePcb(TRAPEZOID_BOARD);
    expect(pcb.boardBBox).toBeNull();
    expect(pcb.edgeCuts).toEqual([]);
    expect(pcb.footprints[0].pads[0].shape).toBe('trapezoid');
    const res = exportGerberSet(pcb, { layers: ['F.Cu', 'F.Mask', 'Edge.Cuts'], generatedAt: FIXED_TS });
    expectValid(res);

    // Unsupported pad shape → bounding rectangle region (3x2 on copper, 3.1x2.1 on mask) + warning.
    expect(res.warnings.some((w) => /Pad shape "trapezoid" on 1 pad\(s\) is not modelled in PcbData; exported as its bounding-box region \(approximation\)/.test(w))).toBe(true);
    const fcu = validateGerber(fileByName(res, 'F_Cu.gbr').content);
    expect(fcu.ok).toBe(true);
    expect(fcu.stats.flashes).toBe(0);
    expect(fcu.stats.regions).toBe(1);
    expect(fcu.stats.bounds).toEqual({ x1: 8.5, y1: -11, x2: 11.5, y2: -9 });
    const fm = validateGerber(fileByName(res, 'F_Mask.gbr').content);
    expect(fm.stats.flashes).toBe(0);
    expect(fm.stats.regions).toBe(1);
    expect(fm.stats.bounds).toEqual({ x1: 8.45, y1: -11.05, x2: 11.55, y2: -8.95 });
    expect(check(res, 'copper-counts:F.Cu').ok).toBe(true);
    expect(check(res, 'mask-counts:F.Mask').ok).toBe(true);

    // No Edge.Cuts: outline layer is a valid empty Gerber; bbox check explains there is no source bbox.
    expect(res.warnings.some((w) => /No Edge\.Cuts graphics were found in PcbData/.test(w))).toBe(true);
    const edgeFile = fileByName(res, 'Edge_Cuts.gbr');
    const edge = validateGerber(edgeFile.content);
    expect(edge.ok).toBe(true);
    expect(edge.stats.draws + edge.stats.flashes + edge.stats.regions).toBe(0);
    expect(edge.stats.bounds).toBeNull();
    expect(edgeFile.content.trimEnd().endsWith('M02*')).toBe(true);
    expect(res.stats.outlineBBox).toBeNull();
    expect(manifestOf(res).outline).toEqual({ sourceBBox: null, gerberBBox: null });
    const ob = check(res, 'outline-bbox');
    expect(ob.ok).toBe(true);
    expect(ob.detail).toMatch(/source boardBBox is null/);
    expect(check(res, 'outline-counts').ok).toBe(true);
    expect(check(res, 'items:Edge.Cuts').ok).toBe(true);
  });

  it('is deterministic: fixed generatedAt → identical files; timestamps only in manifest.json', () => {
    const a = exportGerberSet(synthPcb, { generatedAt: FIXED_TS });
    const b = exportGerberSet(synthPcb, { generatedAt: FIXED_TS });
    expect(a.files).toEqual(b.files);
    expect(JSON.stringify(a.files)).toBe(JSON.stringify(b.files));
    expect(a.warnings).toEqual(b.warnings);
    expect(a.validation).toEqual(b.validation);

    for (const f of a.files) {
      if (f.kind === 'manifest') {
        expect(f.content).toContain(FIXED_TS);
      } else {
        expect(f.content).not.toContain(FIXED_TS);
        expect(f.content).not.toMatch(/20\d\d-\d\d-\d\dT/);
      }
    }
    // Different generatedAt: all Gerber/Excellon content identical, only manifest differs.
    const c = exportGerberSet(synthPcb, { generatedAt: '2030-12-31T23:59:59.000Z' });
    const nonManifest = (r: GerberExportResult): string[] => r.files.filter((f) => f.kind !== 'manifest').map((f) => f.content);
    expect(nonManifest(c)).toEqual(nonManifest(a));
    expect(fileByName(c, 'manifest.json').content).not.toBe(fileByName(a, 'manifest.json').content);
    expect(manifestOf(c).generatedAt).toBe('2030-12-31T23:59:59.000Z');

    // Default generatedAt is a real ISO timestamp and appears only in the manifest.
    const d = exportGerberSet(synthPcb);
    const m = manifestOf(d);
    expect(typeof m.generatedAt).toBe('string');
    expect(Number.isNaN(Date.parse(m.generatedAt))).toBe(false);
    expect(m.generatedAt).not.toBe(FIXED_TS);
    for (const f of d.files) if (f.kind !== 'manifest') expect(f.content).not.toContain(m.generatedAt);
  });

  it('supports layer subsets, drill aliases, unknown-layer warnings, jobName sanitisation and manifest-only export', () => {
    // Only F.Cu + Edge.Cuts: 2 Gerber files + manifest; no drill files, drill checks skipped-ok.
    const sub = exportGerberSet(synthPcb, { layers: ['Edge.Cuts', 'F.Cu'], generatedAt: FIXED_TS });
    expect(sub.files.map((f) => f.name)).toEqual(['openpcb-preview-F_Cu.gbr', 'openpcb-preview-Edge_Cuts.gbr', 'manifest.json']);
    expect(sub.layers.map((l) => l.layer)).toEqual(['F.Cu', 'Edge.Cuts']);
    expectValid(sub);
    expect(check(sub, 'drill-counts').ok).toBe(true);
    expect(check(sub, 'drill-counts').detail).toMatch(/skipped/);
    expect(check(sub, 'outline-bbox').ok).toBe(true);

    // 'drill PTH' selects only the PTH file; 'drill' selects both; 'drill NPTH' only NPTH.
    const pthOnly = exportGerberSet(synthPcb, { layers: ['drill PTH'], generatedAt: FIXED_TS });
    expect(pthOnly.files.map((f) => f.name)).toEqual(['openpcb-preview-PTH.drl', 'manifest.json']);
    expect(pthOnly.layers).toHaveLength(1);
    expect(pthOnly.layers[0].layer).toBe('drill');
    expect(pthOnly.layers[0].itemCount).toBe(3);
    expectValid(pthOnly);
    expect(check(pthOnly, 'drill-counts').detail).toContain('NPTH not selected');

    const npthOnly = exportGerberSet(synthPcb, { layers: ['drill NPTH'], generatedAt: FIXED_TS });
    expect(npthOnly.files.map((f) => f.name)).toEqual(['openpcb-preview-NPTH.drl', 'manifest.json']);
    expect(check(npthOnly, 'drill-counts').ok).toBe(true);
    expectValid(npthOnly);

    const bothDrills = exportGerberSet(synthPcb, { layers: ['drill'], generatedAt: FIXED_TS });
    expect(bothDrills.files.map((f) => f.name)).toEqual(['openpcb-preview-PTH.drl', 'openpcb-preview-NPTH.drl', 'manifest.json']);
    expect(bothDrills.layers.map((l) => l.file)).toEqual(['openpcb-preview-PTH.drl', 'openpcb-preview-NPTH.drl']);

    // Unknown layer names are ignored with a warning (not a validation failure).
    const unk = exportGerberSet(synthPcb, { layers: ['F.Cu', 'No.Such.Layer'], generatedAt: FIXED_TS });
    expect(unk.files.map((f) => f.name)).toEqual(['openpcb-preview-F_Cu.gbr', 'manifest.json']);
    expect(unk.warnings.some((w) => /Requested layer "No\.Such\.Layer" is not available/.test(w))).toBe(true);
    expectValid(unk);

    // Empty selection: manifest-only, still ok.
    const none = exportGerberSet(synthPcb, { layers: [], generatedAt: FIXED_TS });
    expect(none.files.map((f) => f.name)).toEqual(['manifest.json']);
    expect(none.layers).toEqual([]);
    expect(none.validation.ok).toBe(true);
    expect(check(none, 'outline-bbox').ok).toBe(true);

    // jobName is sanitised into a safe file prefix and recorded in the manifest.
    const named = exportGerberSet(synthPcb, { jobName: 'My Board/v2', generatedAt: FIXED_TS });
    expect(named.jobName).toBe('My_Board_v2');
    expect(named.files.map((f) => f.name)).toEqual([
      'My_Board_v2-F_Cu.gbr',
      'My_Board_v2-B_Cu.gbr',
      'My_Board_v2-F_Mask.gbr',
      'My_Board_v2-B_Mask.gbr',
      'My_Board_v2-F_SilkS.gbr',
      'My_Board_v2-B_SilkS.gbr',
      'My_Board_v2-Edge_Cuts.gbr',
      'My_Board_v2-PTH.drl',
      'My_Board_v2-NPTH.drl',
      'manifest.json',
    ]);
    expect(manifestOf(named).jobName).toBe('My_Board_v2');
    expect(named.warnings.some((w) => /my|My Board/.test(w))).toBe(false);
    // availableLayers optionally takes a jobName for file naming; default prefix otherwise.
    expect(availableLayers(synthPcb)[0].file).toBe('openpcb-preview-F_Cu.gbr');
    expect(availableLayers(synthPcb, 'custom')[0].file).toBe('custom-F_Cu.gbr');
  });

  it('manifest.json carries the preview labelling, stats, layers, drills, warnings and limitations', () => {
    const m = manifestOf(synthRes);
    expect(m.tool).toBe('OpenPCB Preview Gerber/Excellon');
    expect(m.certified).toBe(false);
    expect(m.notice).toBe(PREVIEW_NOTICE);
    expect(m.notice).toContain('not manufacturing-certified');
    expect(m.notice).toContain('not verified by a CAM sign-off tool');
    expect(m.generatedAt).toBe(FIXED_TS);
    expect(m.jobName).toBe('openpcb-preview');
    expect(m.coordinateConvention).toBe('Y = -pcbY (mm)');
    expect(m.source).toBe('OpenPCB parse of .kicad_pcb');
    expect(m.layers).toEqual(synthRes.layers);
    expect(m.drills).toEqual(synthRes.drills);
    expect(m.stats).toEqual(synthRes.stats);
    expect(m.warnings).toEqual(synthRes.warnings);
    expect(m.stats.warnings).toBe(synthRes.warnings.length);
    expect(Array.isArray(m.limitations)).toBe(true);
    expect(m.limitations.join(' ')).toMatch(/not manufacturing-certified/);
    expect(m.limitations.join(' ')).toMatch(/Silkscreen text is not exported/);
    expect(m.limitations.join(' ')).toMatch(/tented/);
    // Every layer entry (gerber/excellon) maps to an emitted file with matching kind.
    for (const l of m.layers) {
      const f = synthRes.files.find((x) => x.name === l.file);
      expect(f, `file for layer ${l.layer}`).toBeTruthy();
      expect(f!.kind).toBe(l.kind === 'drill' ? 'excellon' : 'gerber');
    }
    // Manifest is the final file in the set and is not labelled as a Gerber layer.
    expect(synthRes.files[synthRes.files.length - 1].name).toBe('manifest.json');
    // Every Gerber/Excellon file carries the preview / non-certified label.
    for (const f of synthRes.files) {
      if (f.kind === 'gerber') {
        expect(f.content).toContain('OpenPCB Preview Gerber - not manufacturing-certified; not verified by a CAM sign-off tool');
        expect(f.content).toContain('%FSLAX46Y46*%');
        expect(f.content).toContain('%MOMM*%');
        expect(f.content).toContain('%LPD*%');
        expect(f.content.trimEnd().endsWith('M02*')).toBe(true);
      } else if (f.kind === 'excellon') {
        expect(f.content).toContain('OpenPCB Preview Excellon drill');
        expect(f.content).toContain('not manufacturing-certified');
        expect(f.content.trimEnd().endsWith('M30')).toBe(true);
      }
    }
  });

  it('availableLayers item counts match the default export (incl. empty layers and drill files)', () => {
    const avail = availableLayers(synthPcb);
    expect(avail).toEqual(synthRes.layers);
    expect(avail.map((l) => l.kind)).toEqual(['copper', 'copper', 'mask', 'mask', 'silk', 'silk', 'outline', 'drill', 'drill']);
    expect(avail.filter((l) => l.kind === 'drill').map((l) => l.itemCount)).toEqual([3, 1]);
    expect(avail.find((l) => l.layer === 'F.Cu')!.itemCount).toBe(9);
    expect(avail.find((l) => l.layer === 'B.Cu')!.itemCount).toBe(4);
    expect(avail.find((l) => l.layer === 'F.Mask')!.itemCount).toBe(7);
    expect(avail.find((l) => l.layer === 'F.SilkS')!.itemCount).toBe(5);
    expect(avail.find((l) => l.layer === 'Edge.Cuts')!.itemCount).toBe(4);
    // availableLayers is a fresh array; mutating it does not affect later calls.
    avail[0].itemCount = 999;
    expect(availableLayers(synthPcb)[0].itemCount).toBe(9);
  });
});

/* --------------------------------- real fixtures ---------------------------- */

describe.skipIf(!fixtureAvailable('ecc83'))('ecc83 (2-layer valve amp demo, 15 footprints, 33 TH pads)', () => {
  it('exports 2 copper layers + masks/silk/outline/drill and validates every file', () => {
    const pcb = fixturePcb.ecc83!;
    expect(pcb).toBeTruthy();
    expect(pcb.tracks.length).toBe(59);
    expect(pcb.footprints.length).toBe(15);
    expect(pcb.vias.length).toBe(0);
    expect(pcb.zones.length).toBe(1);

    const t0 = performance.now();
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);

    expect(res.certified).toBe(false);
    expect(res.notice).toContain('not manufacturing-certified');
    // Layer list: F.Cu, B.Cu, F.Mask, B.Mask, F.SilkS, B.SilkS, Edge.Cuts + two drill entries.
    expect(res.layers.map((l) => l.layer)).toEqual([
      'F.Cu',
      'B.Cu',
      'F.Mask',
      'B.Mask',
      'F.SilkS',
      'B.SilkS',
      'Edge.Cuts',
      'drill',
      'drill',
    ]);
    expect(res.layers.filter((l) => l.kind === 'drill').map((l) => l.file)).toEqual([
      'openpcb-preview-PTH.drl',
      'openpcb-preview-NPTH.drl',
    ]);
    expect(res.files.map((f) => f.name)).toEqual([
      'openpcb-preview-F_Cu.gbr',
      'openpcb-preview-B_Cu.gbr',
      'openpcb-preview-F_Mask.gbr',
      'openpcb-preview-B_Mask.gbr',
      'openpcb-preview-F_SilkS.gbr',
      'openpcb-preview-B_SilkS.gbr',
      'openpcb-preview-Edge_Cuts.gbr',
      'openpcb-preview-PTH.drl',
      'openpcb-preview-NPTH.drl',
      'manifest.json',
    ]);
    expectValid(res);
    for (const c of res.validation.checks) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);

    // Stats mirror the source board.
    expect(res.stats.copperLayers).toBe(2);
    expect(res.stats.footprints).toBe(15);
    expect(res.stats.pads).toBe(33);
    expect(res.stats.tracks).toBe(59);
    expect(res.stats.vias).toBe(0);
    expect(res.stats.zones).toBe(1);
    expect(res.stats.outlineBBox).toEqual(pcb.boardBBox);
    expect(res.stats.warnings).toBe(res.warnings.length);
  });

  it('drill: PTH = 33 thru-hole pads + 0 vias; NPTH file is valid with 0 hits; tools sorted by diameter', () => {
    const pcb = fixturePcb.ecc83!;
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    expect(res.drills.pthHits).toBe(33);
    expect(res.drills.npthHits).toBe(0);
    expect(res.drills.pthTools.reduce((a, t) => a + t.hits, 0)).toBe(33);
    expect(res.drills.npthTools).toEqual([]);

    const thPads = pcb.footprints.flatMap((fp) => fp.pads).filter((p) => p.type === 'thru_hole');
    expect(thPads).toHaveLength(33);
    const expectedDiameters = [...new Set(thPads.map((p) => p.drill as number))].sort((a, b) => a - b);
    expect(res.drills.pthTools.map((t) => t.diameter)).toEqual(expectedDiameters);
    expect(expectedDiameters).toEqual([0.8, 1, 1.02, 1.5, 3.2]);
    expect(res.drills.pthTools.every((t) => t.hits > 0)).toBe(true);
    // Tool hit counts match a direct count over the pads.
    for (const t of res.drills.pthTools) {
      expect(t.hits).toBe(thPads.filter((p) => p.drill === t.diameter).length);
    }

    const pth = fileByName(res, 'PTH.drl');
    const npth = fileByName(res, 'NPTH.drl');
    const vp = validateExcellon(pth.content);
    const vn = validateExcellon(npth.content);
    expect(vp.ok).toBe(true);
    expect(vn.ok).toBe(true);
    expect(vp.stats.hits).toBe(33);
    expect(vn.stats.hits).toBe(0);
    expect(vn.stats.bounds).toBeNull();
    expect(vn.stats.tools).toEqual([]);
    // Minimal NPTH: header + % + T0 + M30, no tool definitions, no hits.
    expect(npth.content).toContain('M48\n');
    expect(npth.content).toMatch(/%\nG90\nG05\nT0\nM30\n$/);
    expect(npth.content).not.toMatch(/T\d+C/);
    // PTH tool table T1..T5 ascending and the first T1 hit at pcb (126.365, 125.095) -> Y -125.095.
    expect(pth.content).toContain('T1C0.8\nT2C1.0\nT3C1.02\nT4C1.5\nT5C3.2\n');
    expect(pth.content).toContain('T1\nX126.365Y-125.095\n');
    expect(check(res, 'drill-counts').ok).toBe(true);
    expect(check(res, 'drill-counts').detail).toContain('0 vias + 33 thru_hole pads');
    expect(check(res, 'drill-tools').ok).toBe(true);
    expect(manifestOf(res).drills.pthHits).toBe(33);
  });

  it('outline bbox equals pcb.boardBBox after Y = -pcbY; F.Cu/B.Cu counts match tracks/pads/zones', () => {
    const pcb = fixturePcb.ecc83!;
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    const bb = pcb.boardBBox!;
    expect(bb).toEqual({ x1: 121.285, y1: 90.17, x2: 173.355, y2: 136.525 });

    const edge = fileByName(res, 'Edge_Cuts.gbr');
    const ve = validateGerber(edge.content);
    expect(ve.ok).toBe(true);
    expect(ve.stats.draws).toBe(4);
    // Outline Y range is [-y2, -y1].
    expect(ve.stats.bounds).toEqual({ x1: bb.x1, y1: -bb.y2, x2: bb.x2, y2: -bb.y1 });
    const ob = check(res, 'outline-bbox');
    expect(ob.ok).toBe(true);
    expect(ob.detail).toMatch(/tolerance 0\.01 mm/);
    // Every outline coordinate line is Y = -pcbY (e.g. first line (173.355, 90.17) -> X173355000Y-90170000).
    expect(edge.content).toContain('X173355000Y-90170000D02*\nX173355000Y-136525000D01*');
    // stats.outlineBBox stays in source (KiCad) coordinates; manifest also carries Gerber-space bounds.
    expect(res.stats.outlineBBox).toEqual(bb);
    const m = manifestOf(res);
    expect(m.outline.sourceBBox).toEqual(bb);
    expect(m.outline.gerberBBox).toEqual({ x1: bb.x1, y1: -bb.y2, x2: bb.x2, y2: -bb.y1 });

    // Copper: F.Cu has no tracks; 33 TH pads = 24 circle + 5 rect flashes + 4 oval pads whose w == h
    // (1.6 x 1.6) are emitted as circles → 33 flashes, 0 regions.
    const fcu = fileByName(res, 'F_Cu.gbr');
    const bcu = fileByName(res, 'B_Cu.gbr');
    const vF = validateGerber(fcu.content);
    const vB = validateGerber(bcu.content);
    expect(vF.ok).toBe(true);
    expect(vB.ok).toBe(true);
    expect(vF.stats.draws).toBe(0);
    expect(vF.stats.flashes).toBe(33);
    expect(vF.stats.regions).toBe(0);
    expect(vF.stats.bounds).toEqual({ x1: 125.095, y1: -132.715, x2: 169.545, y2: -93.98 });
    // B.Cu: 59 track draws, the same 33 pad flashes, and 1 zone-fill region.
    expect(vB.stats.draws).toBe(59);
    expect(vB.stats.flashes).toBe(33);
    expect(vB.stats.regions).toBe(1);
    expect(vB.stats.apertures).toBeGreaterThan(0);
    expect(check(res, 'copper-counts:F.Cu').ok).toBe(true);
    expect(check(res, 'copper-counts:B.Cu').ok).toBe(true);
    expect(check(res, 'items:F.Cu').detail).toContain('model-expected=33');
    expect(check(res, 'items:B.Cu').detail).toContain('model-expected=93');
    // 1 track aperture (0.8) + circle apertures; TH pads on all copper via *.Cu.
    expect(fcu.content).toContain('C,2.030');
    expect(bcu.content).toContain('C,0.800');
    // Zone fill is emitted as a G36/G37 region on B.Cu.
    expect((bcu.content.match(/G36\*/g) ?? []).length).toBe(1);
    expect(bcu.content).toContain('G37*');

    // Mask openings: 33 TH pads on both sides (no vias to tent); expanded by 0.05; all circle/rect-like.
    const vFm = validateGerber(fileByName(res, 'F_Mask.gbr').content);
    const vBm = validateGerber(fileByName(res, 'B_Mask.gbr').content);
    expect(vFm.ok).toBe(true);
    expect(vBm.ok).toBe(true);
    expect(vFm.stats.flashes).toBe(33);
    expect(vFm.stats.regions).toBe(0);
    expect(vBm.stats.flashes).toBe(33);
    expect(vBm.stats.regions).toBe(0);
    expect(fileByName(res, 'F_Mask.gbr').content).toContain('C,2.100'); // 2.00 pad + 2*0.05
    expect(fileByName(res, 'F_Mask.gbr').content).toContain('C,2.130'); // 2.03 pad + 2*0.05
    expect(fileByName(res, 'F_Mask.gbr').content).toContain('R,2.100X2.100');
    expect(check(res, 'mask-counts:F.Mask').ok).toBe(true);

    // Silk: 246 fp lines + 2 unfilled fp circles (2 arcs each) = 250 draws; no silk text in PcbData.
    const vs = validateGerber(fileByName(res, 'F_SilkS.gbr').content);
    expect(vs.ok).toBe(true);
    expect(vs.stats.draws).toBe(250);
    expect(vs.stats.flashes).toBe(0);
    expect(vs.stats.regions).toBe(0);
    expect(fileByName(res, 'F_SilkS.gbr').content).toContain('C,0.120');
    expect(check(res, 'silk-counts:F.SilkS').ok).toBe(true);
    // B.SilkS is empty but valid.
    const vbs = validateGerber(fileByName(res, 'B_SilkS.gbr').content);
    expect(vbs.ok).toBe(true);
    expect(vbs.stats.draws + vbs.stats.flashes + vbs.stats.regions).toBe(0);
    // Warnings: no copper-layer text, no PcbData silk text; the KiCad 9 property-text gap is flagged.
    // The stack-inference warning only appears when model.ts leaves copperLayers empty.
    expect(resolveCopperLayers(pcb)).toEqual(['F.Cu', 'B.Cu']);
    if (pcb.copperLayers.length > 0) expect(pcb.copperLayers).toEqual(['F.Cu', 'B.Cu']);
    expect(res.warnings.some((w) => /Reference\/Value property texts/.test(w))).toBe(true);
    expect(res.warnings.some((w) => /Silkscreen text omitted/.test(w))).toBe(false);
    expect(res.warnings.some((w) => /Copper-layer text omitted/.test(w))).toBe(false);
    expect(res.warnings.some((w) => /copper stack inferred/.test(w))).toBe(pcb.copperLayers.length === 0);
    // Manifest remains preview-labelled and records the source limitation + evidence.
    const m2 = manifestOf(res);
    expect(m2.certified).toBe(false);
    expect(m2.notice).toContain('not verified by a CAM sign-off tool');
    expect(m2.stats.warnings).toBe(res.warnings.length);
  });
});

describe.skipIf(!fixtureAvailable('complex_hierarchy'))('complex_hierarchy (2-layer, 68 fp, 165 pads, 364 tracks, 166 zones)', () => {
  it('exports saved zone fills as regions, validates everything, and warns about omitted silk + copper text', () => {
    const pcb = fixturePcb.complex_hierarchy!;
    expect(pcb).toBeTruthy();
    expect(pcb.footprints.length).toBe(68);
    expect(pcb.tracks.length).toBe(364);
    expect(pcb.zones.length).toBe(166);
    const fillPolygons = pcb.zones.flatMap((z) => z.fills);
    expect(fillPolygons.length).toBe(167);
    const fillsByLayer = (layer: string): number => fillPolygons.filter((f) => f.layer === layer).length;

    const t0 = performance.now();
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);
    expectValid(res);
    for (const c of res.validation.checks) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);

    expect(res.layers.filter((l) => l.kind === 'copper').map((l) => l.layer)).toEqual(['F.Cu', 'B.Cu']);
    expect(res.stats.zones).toBe(166);

    // Zone fills: F.Cu 11, B.Cu 156 saved polygons → regions (plus roundrect/oval pads in regions).
    const fcu = validateGerber(fileByName(res, 'F_Cu.gbr').content);
    const bcu = validateGerber(fileByName(res, 'B_Cu.gbr').content);
    expect(fcu.ok).toBe(true);
    expect(bcu.ok).toBe(true);
    expect(fcu.stats.regions).toBeGreaterThanOrEqual(fillsByLayer('F.Cu'));
    expect(bcu.stats.regions).toBeGreaterThanOrEqual(fillsByLayer('B.Cu'));
    expect(fillsByLayer('F.Cu')).toBe(11);
    expect(fillsByLayer('B.Cu')).toBe(156);
    // 37 F.Cu tracks, 327 B.Cu tracks; neither layer has vias.
    expect(fcu.stats.draws).toBe(37);
    expect(bcu.stats.draws).toBe(327);
    expect(check(res, 'copper-counts:F.Cu').ok).toBe(true);
    expect(check(res, 'copper-counts:B.Cu').ok).toBe(true);
    expect(fileByName(res, 'F_Cu.gbr').content).toMatch(/G36\*/);
    expect(fileByName(res, 'B_Cu.gbr').content).toMatch(/G37\*/);
    // 167 fill regions exist across the two copper layers, plus pad regions.
    const totalCopperRegions = fcu.stats.regions + bcu.stats.regions;
    expect(totalCopperRegions).toBeGreaterThanOrEqual(167);

    // Drill: 165 TH pads, 0 vias; 7 tools; NPTH empty and valid.
    expect(res.drills.pthHits).toBe(165);
    expect(res.drills.npthHits).toBe(0);
    expect(res.drills.pthTools.map((t) => t.diameter)).toEqual([0.7, 0.75, 0.8, 1, 1.1, 1.2, 1.5]);
    expect(res.drills.pthTools.reduce((a, t) => a + t.hits, 0)).toBe(165);
    expect(check(res, 'drill-counts').ok).toBe(true);
    expect(validateExcellon(fileByName(res, 'NPTH.drl').content).ok).toBe(true);

    // Roundrect pads (18) and oval pads (61) are regions; circle/rect pads are flashes.
    expect(fcu.stats.flashes).toBeGreaterThan(0);
    expect(fcu.stats.regions).toBeGreaterThan(fillsByLayer('F.Cu'));
    // F.Mask openings: 165 TH pads (both sides).
    const vFm = validateGerber(fileByName(res, 'F_Mask.gbr').content);
    expect(vFm.ok).toBe(true);
    expect(vFm.stats.flashes + vFm.stats.regions).toBe(165);
    expect(check(res, 'mask-counts:F.Mask').ok).toBe(true);
    expect(check(res, 'mask-counts:B.Mask').ok).toBe(true);

    // Silk arcs: 21 native G02/G03 arcs (no polyline approximation) in F.SilkS; 472 draws.
    const silk = fileByName(res, 'F_SilkS.gbr');
    const vs = validateGerber(silk.content);
    expect(vs.ok).toBe(true);
    expect((silk.content.match(/G0[23]\*/g) ?? []).length).toBe(21);
    expect(vs.stats.draws).toBe(472);
    expect(vs.stats.regions).toBe(0);
    expect(check(res, 'silk-counts:F.SilkS').ok).toBe(true);
    // Frozen arcs from complex_hierarchy: the validator accepted every G02/G03 end point on its circle.
    expect(vs.issues).toEqual([]);

    // Warnings: 9 PcbData F.SilkS text items omitted; 2 copper-layer texts omitted; 14 F.Fab texts irrelevant.
    expect(res.warnings.some((w) => /Silkscreen text omitted: 9 text item\(s\) \(F\.SilkS: 9\)/.test(w))).toBe(true);
    expect(res.warnings.some((w) => /Copper-layer text omitted: 2 text item\(s\) \(F\.Cu: 1, B\.Cu: 1\)/.test(w))).toBe(true);
    // F.Fab texts are not silkscreen and are not counted as omitted silk text.
    expect(res.warnings.some((w) => /F\.Fab:/.test(w))).toBe(false);
    // Text is never fabricated into the silk Gerber: no "Complex hierarchy"/"Demo" strings (and no glyphs for them).
    expect(silk.content).not.toContain('Complex hierarchy');
    expect(silk.content).not.toContain('Demo');
    // Manifest: warnings + limitations + non-certified label.
    const m = manifestOf(res);
    expect(m.warnings).toEqual(res.warnings);
    expect(m.stats.warnings).toBe(res.warnings.length);
    expect(m.certified).toBe(false);
    expect(m.notice).toContain('not manufacturing-certified');
    expect(m.outline.gerberBBox).toEqual({ x1: 87.9, y1: -131.826, x2: 188.595, y2: -51.8 });
    expect(check(res, 'outline-bbox').ok).toBe(true);
    expect(check(res, 'outline-bbox').detail).toMatch(/max delta 0\.000000 mm/);
  });
});

describe.skipIf(!fixtureAvailable('kit-dev-coldfire-xilinx_5213'))('kit-dev-coldfire-xilinx_5213 (4-layer, 160 fp, 825 pads, 2935 tracks, 253 vias)', () => {
  it('exports the inferred 4-layer stack F.Cu/In1.Cu/In2.Cu/B.Cu and validates every file', () => {
    const pcb = fixturePcb['kit-dev-coldfire-xilinx_5213']!;
    expect(pcb).toBeTruthy();
    // KiCad 9 layer numbers are not stack order (F.Cu=0, In1=4, In2=6, B.Cu=2); the layer stack must
    // still come out F.Cu, In1.Cu, In2.Cu, B.Cu (from parsed copperLayers or from object inference).
    expect(resolveCopperLayers(pcb)).toEqual(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
    if (pcb.copperLayers.length > 0) expect(pcb.copperLayers).toEqual(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
    expect(pcb.footprints.length).toBe(160);
    expect(pcb.tracks.length).toBe(2935);
    expect(pcb.vias.length).toBe(253);
    expect(pcb.zones.length).toBe(3);

    const t0 = performance.now();
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);

    // 4 copper layers first, in stack order.
    expect(res.stats.copperLayers).toBe(4);
    const copper = res.layers.filter((l) => l.kind === 'copper');
    expect(copper.map((l) => l.layer)).toEqual(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
    expect(copper.map((l) => l.file)).toEqual([
      'openpcb-preview-F_Cu.gbr',
      'openpcb-preview-In1_Cu.gbr',
      'openpcb-preview-In2_Cu.gbr',
      'openpcb-preview-B_Cu.gbr',
    ]);
    expect(res.files.map((f) => f.name)).toEqual([
      'openpcb-preview-F_Cu.gbr',
      'openpcb-preview-In1_Cu.gbr',
      'openpcb-preview-In2_Cu.gbr',
      'openpcb-preview-B_Cu.gbr',
      'openpcb-preview-F_Mask.gbr',
      'openpcb-preview-B_Mask.gbr',
      'openpcb-preview-F_SilkS.gbr',
      'openpcb-preview-B_SilkS.gbr',
      'openpcb-preview-Edge_Cuts.gbr',
      'openpcb-preview-PTH.drl',
      'openpcb-preview-NPTH.drl',
      'manifest.json',
    ]);
    expectValid(res);
    for (const c of res.validation.checks) expect(c.ok, `${c.name}: ${c.detail}`).toBe(true);

    // Every selected Gerber layer bound is finite and well-formed.
    for (const l of copper) {
      const v = validateGerber(fileByName(res, l.file).content);
      expect(v.ok, l.layer).toBe(true);
      const b = v.stats.bounds;
      expect(b).not.toBeNull();
      expect(Number.isFinite(b!.x1) && Number.isFinite(b!.y1) && Number.isFinite(b!.x2) && Number.isFinite(b!.y2)).toBe(true);
      expect(b!.x1).toBeLessThanOrEqual(b!.x2);
      expect(b!.y1).toBeLessThanOrEqual(b!.y2);
    }
    for (const f of res.files) {
      if (f.kind !== 'gerber') continue;
      const v = validateGerber(f.content);
      expect(v.ok, f.name).toBe(true);
      if (f.name !== 'openpcb-preview-B_SilkS.gbr') expect(v.stats.bounds, f.name).not.toBeNull();
    }
    // Outline bbox == board bbox transformed by Y = -pcbY.
    const bb = pcb.boardBBox!;
    expect(bb).toEqual({ x1: 71.12, y1: 55.88, x2: 228.6, y2: 147.32 });
    expect(check(res, 'outline-bbox').ok).toBe(true);
    expect(check(res, 'outline-bbox').detail).toMatch(/max delta 0\.000000 mm/);
    expect(validateGerber(fileByName(res, 'Edge_Cuts.gbr').content).stats.bounds).toEqual({
      x1: 71.12,
      y1: -147.32,
      x2: 228.6,
      y2: -55.88,
    });
    expect(res.stats.outlineBBox).toEqual(bb);
    expect(manifestOf(res).outline.gerberBBox).toEqual({ x1: 71.12, y1: -147.32, x2: 228.6, y2: -55.88 });

    // Stats mirror the model.
    expect(res.stats).toMatchObject({ copperLayers: 4, footprints: 160, pads: 825, tracks: 2935, vias: 253, zones: 3 });
    expect(res.stats.warnings).toBe(res.warnings.length);
    expect(res.certified).toBe(false);
  });

  it('drill: PTH = 253 vias + 273 thru-hole pads = 526; NPTH 0; tools sorted ascending and grouped', () => {
    const pcb = fixturePcb['kit-dev-coldfire-xilinx_5213']!;
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    expect(res.drills.pthHits).toBe(526);
    expect(res.drills.npthHits).toBe(0);
    expect(res.drills.pthTools.reduce((a, t) => a + t.hits, 0)).toBe(526);
    expect(check(res, 'drill-counts').detail).toContain('253 vias + 273 thru_hole pads');

    // Expected tool diameters: unique vias drill (0.4) + TH pad drills, sorted ascending.
    const thPads = pcb.footprints.flatMap((fp) => fp.pads).filter((p) => p.type === 'thru_hole');
    expect(thPads).toHaveLength(273);
    const expected = [...new Set([...pcb.vias.map((v) => v.drill), ...thPads.map((p) => p.drill as number)])].sort((a, b) => a - b);
    expect(res.drills.pthTools.map((t) => t.diameter)).toEqual(expected);
    expect(expected).toEqual([0.4, 0.75, 0.8, 0.8128, 1, 1.2, 1.5, 1.6, 3.2, 4, 4.2]);
    // Via tool T1: 253 hits (all vias are through vias F.Cu..B.Cu with 0.4 drill).
    expect(res.drills.pthTools[0]).toEqual({ diameter: 0.4, hits: 253 });
    expect(res.drills.npthTools).toEqual([]);

    const pth = fileByName(res, 'PTH.drl');
    const vp = validateExcellon(pth.content);
    expect(vp.ok).toBe(true);
    expect(vp.stats.hits).toBe(526);
    expect(vp.stats.tools.map((t) => t.diameter)).toEqual(expected);
    expect(vp.stats.tools[0]).toEqual({ code: 'T1', diameter: 0.4 });
    const vn = validateExcellon(fileByName(res, 'NPTH.drl').content);
    expect(vn.ok).toBe(true);
    expect(vn.stats.hits).toBe(0);
    expect(check(res, 'drill-counts').ok).toBe(true);
    expect(check(res, 'drill-tools').ok).toBe(true);
    expect(check(res, 'drill-tools').detail).toContain('T1 d=0.4mm x253');
  });

  it('per-layer primitive counts are deterministic and match the model (tracks, vias on all layers, TH pads on all layers, SMD pads on their side, fills)', () => {
    const pcb = fixturePcb['kit-dev-coldfire-xilinx_5213']!;
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    const tracksOn = (layer: string): number => pcb.tracks.filter((t) => t.layer === layer).length;
    const fillsOn = (layer: string): number => pcb.zones.reduce((a, z) => a + z.fills.filter((f) => f.layer === layer).length, 0);
    const pads = pcb.footprints.flatMap((fp) => fp.pads);
    const thCount = pads.filter((p) => p.type === 'thru_hole').length;
    const smdF = pads.filter((p) => p.type === 'smd' && !/^B\./.test(p.layers.join(','))).length;
    const smdB = pads.filter((p) => p.type === 'smd' && /^B\./.test(p.layers.join(','))).length;
    // Sanity: 552 SMD = 524 on F side + 28 on B side; TH pads have *.Cu so appear on every copper layer.
    expect(smdF).toBe(524);
    expect(smdB).toBe(28);
    expect(thCount).toBe(273);
    expect(tracksOn('F.Cu')).toBe(1531);
    expect(tracksOn('In1.Cu')).toBe(470);
    expect(tracksOn('In2.Cu')).toBe(132);
    expect(tracksOn('B.Cu')).toBe(802);
    expect(fillsOn('In1.Cu')).toBe(5);
    expect(fillsOn('In2.Cu')).toBe(1);
    expect(fillsOn('B.Cu')).toBe(15);

    // Expected total primitives per copper layer = tracks + vias (all 253 through vias span every
    // layer) + pads on that layer (273 TH on all layers + SMD on its side) + saved fill polygons.
    const expectedDraws: Record<string, number> = { 'F.Cu': 1531, 'In1.Cu': 470, 'In2.Cu': 132, 'B.Cu': 802 };
    const expectedTotals: Record<string, number> = {
      'F.Cu': 1531 + 253 + 273 + smdF, // 2581
      'In1.Cu': 470 + 253 + 273 + 5, // 1001
      'In2.Cu': 132 + 253 + 273 + 1, // 659
      'B.Cu': 802 + 253 + 273 + smdB + 15, // 1371
    };
    expect(expectedTotals['F.Cu']).toBe(2581);
    expect(expectedTotals['In1.Cu']).toBe(1001);
    expect(expectedTotals['In2.Cu']).toBe(659);
    expect(expectedTotals['B.Cu']).toBe(1371);

    for (const layer of ['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']) {
      const v = validateGerber(fileByName(res, `${layer.replace('.', '_')}.gbr`).content);
      expect(v.ok, layer).toBe(true);
      // Draws == track count (no arc tracks / no copper text in these fixtures).
      expect(v.stats.draws, `${layer} draws`).toBe(expectedDraws[layer]);
      expect(v.stats.draws + v.stats.flashes + v.stats.regions, `${layer} total`).toBe(expectedTotals[layer]);
      // Vias (253) are flashed on every copper layer they span (all are F.Cu..B.Cu through vias).
      // TH pads contribute flashes or regions; at least the 253 via flashes must be present.
      expect(v.stats.flashes, `${layer} flashes`).toBeGreaterThanOrEqual(253);
      // In1/In2 have no SMD pads: regions == fills + roundrect/oval TH pad regions.
      expect(check(res, `copper-counts:${layer}`).ok).toBe(true);
      expect(check(res, `items:${layer}`).ok).toBe(true);
      expect(res.layers.find((l) => l.layer === layer)!.itemCount).toBe(expectedTotals[layer]);
    }
    // Via flash spot-check on an inner layer: first via at pcb (95.25, 105.41) -> X95250000Y-105410000D03*.
    const firstVia = pcb.vias[0];
    const viaFlash = `X${Math.round(firstVia.x * 1e6)}Y${-Math.round(firstVia.y * 1e6)}D03*`;
    for (const layer of ['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']) {
      expect(fileByName(res, `${layer.replace('.', '_')}.gbr`).content, layer).toContain(viaFlash);
    }
    // SMD pads on B side are not on F.Cu; F.Cu has all 273 TH + 524 SMD pads = 797 pads + 253 vias.
    const fcu = validateGerber(fileByName(res, 'F_Cu.gbr').content);
    expect(fcu.stats.flashes + fcu.stats.regions).toBe(253 + 273 + 524);
    // Mask: F = 273 TH + 520 SMD with F.Mask (4 F.Cu,F.Paste-only pads and 28 B-side SMD excluded) = 793.
    const fmask = validateGerber(fileByName(res, 'F_Mask.gbr').content);
    let expectedFMask = 0;
    for (const p of pads) {
      const ly = p.layers;
      if (ly.includes('*.Mask') || ly.includes('F.Mask')) expectedFMask += 1;
    }
    expect(expectedFMask).toBe(793);
    expect(fmask.stats.flashes + fmask.stats.regions).toBe(793);
    expectedFMask = 0;
    for (const p of pads) {
      const ly = p.layers;
      if (ly.includes('*.Mask') || ly.includes('B.Mask')) expectedFMask += 1;
    }
    expect(expectedFMask).toBe(301);
    const bmask = validateGerber(fileByName(res, 'B_Mask.gbr').content);
    expect(bmask.stats.flashes + bmask.stats.regions).toBe(301);
    expect(check(res, 'mask-counts:F.Mask').ok).toBe(true);
    expect(check(res, 'mask-counts:B.Mask').ok).toBe(true);
    // Vias are tented: F.Mask has no opening for the first via coordinate.
    expect(fileByName(res, 'F_Mask.gbr').content).not.toContain(viaFlash);
    // All 21 zone fill polygons across B.Cu (15), In1.Cu (5), In2.Cu (1) are emitted as regions.
    expect(fillsOn('B.Cu') + fillsOn('In1.Cu') + fillsOn('In2.Cu')).toBe(21);
    const allRegionCounts = ['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu'].map(
      (l) => validateGerber(fileByName(res, `${l.replace('.', '_')}.gbr`).content).stats.regions,
    );
    expect(allRegionCounts.reduce((a, n) => a + n, 0)).toBeGreaterThanOrEqual(21);
  });

  it('warns about omitted copper text (5 items) and never fabricates silk text; copperText=true validates and adds strokes', () => {
    const pcb = fixturePcb['kit-dev-coldfire-xilinx_5213']!;
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    expect(res.warnings.some((w) => /Copper-layer text omitted: 5 text item\(s\) \(F\.Cu: 4, B\.Cu: 1\)/.test(w))).toBe(true);
    // PcbData has no F.SilkS/B.SilkS text graphics for this board (fp_text user sits on F.Fab/B.Fab),
    // so no "Silkscreen text omitted" warning; the KiCad 9 property-text gap is always flagged.
    expect(res.warnings.some((w) => /Silkscreen text omitted/.test(w))).toBe(false);
    expect(res.warnings.some((w) => /Reference\/Value property texts/.test(w))).toBe(true);
    // 2 zero-length silk line/polyline graphics exist in this board and are skipped with a warning.
    expect(res.warnings.some((w) => /2 zero-length line\/polyline graphic\(s\) were skipped/.test(w))).toBe(true);
    // No text strings are embedded in the silk Gerber.
    const silk = fileByName(res, 'F_SilkS.gbr').content;
    expect(silk).not.toContain('CARTE COLDFIRE');
    expect(silk).not.toContain('JTAG_EN');
    expect(check(res, 'silk-counts:F.SilkS').ok).toBe(true);
    // F.SilkS: 2 gr/fp arcs + 6 unfilled fp circles × 2 half-arcs = 14 native G02/G03 arc commands
    // (no polyline approximation); 8 filled fp_poly → 8 G36/G37 regions; 852 fp/graphics lines = 864 draws.
    expect((silk.match(/G0[23]\*/g) ?? []).length).toBe(14);
    expect((silk.match(/G36\*/g) ?? []).length).toBe(8);
    const vs = validateGerber(silk);
    expect(vs.ok).toBe(true);
    expect(vs.stats.draws).toBe(864);
    expect(vs.stats.regions).toBe(8);
    // B.SilkS: 28 fp lines, all strokes.
    const bSilk = validateGerber(fileByName(res, 'B_SilkS.gbr').content);
    expect(bSilk.ok).toBe(true);
    expect(bSilk.stats.draws).toBe(28);

    // copperText=true: F.Cu + B.Cu get extra stroke draws; validator + cross-checks still pass.
    const baseF = validateGerber(fileByName(res, 'F_Cu.gbr').content);
    const baseB = validateGerber(fileByName(res, 'B_Cu.gbr').content);
    const withText = exportGerberSet(pcb, { layers: ['F.Cu', 'B.Cu'], copperText: true, generatedAt: FIXED_TS });
    expectValid(withText);
    const tf = validateGerber(fileByName(withText, 'F_Cu.gbr').content);
    const tb = validateGerber(fileByName(withText, 'B_Cu.gbr').content);
    expect(tf.ok).toBe(true);
    expect(tb.ok).toBe(true);
    expect(tf.stats.draws).toBeGreaterThan(baseF.stats.draws);
    expect(tb.stats.draws).toBeGreaterThan(baseB.stats.draws);
    expect(tf.stats.flashes).toBe(baseF.stats.flashes);
    expect(tf.stats.regions).toBe(baseF.stats.regions);
    expect(check(withText, 'copper-counts:F.Cu').ok).toBe(true);
    expect(check(withText, 'items:B.Cu').ok).toBe(true);
    // Both selected copper layers are rendered: 4 F.Cu texts + 1 B.Cu text = 5 items.
    expect(withText.warnings.some((w) => /built-in approximate single-stroke font: 5 item\(s\)/.test(w))).toBe(true);
    expect(withText.warnings.some((w) => /unsupported character|rendered as '\?'/.test(w))).toBe(false);
    expect(manifestOf(withText).options.copperText).toBe(true);
  });

  it('supports layer selection subsets: only F.Cu + Edge.Cuts → 2 Gerbers + manifest, no drill files; In1.Cu-only exports', () => {
    const pcb = fixturePcb['kit-dev-coldfire-xilinx_5213']!;
    const sub = exportGerberSet(pcb, { layers: ['F.Cu', 'Edge.Cuts'], generatedAt: FIXED_TS });
    expect(sub.files.map((f) => f.name)).toEqual([
      'openpcb-preview-F_Cu.gbr',
      'openpcb-preview-Edge_Cuts.gbr',
      'manifest.json',
    ]);
    expect(sub.layers.map((l) => l.layer)).toEqual(['F.Cu', 'Edge.Cuts']);
    expectValid(sub);
    expect(check(sub, 'drill-counts').ok).toBe(true);
    expect(check(sub, 'drill-counts').detail).toMatch(/skipped/);
    expect(check(sub, 'drill-tools').ok).toBe(true);
    expect(check(sub, 'outline-bbox').ok).toBe(true);
    expect(check(sub, 'copper-counts:F.Cu').ok).toBe(true);
    // Drills are still reported from the source even when the drill layer is not selected…
    expect(sub.drills.pthHits).toBe(526);
    // …but no .drl content is emitted.
    expect(sub.files.some((f) => f.kind === 'excellon')).toBe(false);
    expect(manifestOf(sub).layers.map((l: { layer: string }) => l.layer)).toEqual(['F.Cu', 'Edge.Cuts']);

    const in1 = exportGerberSet(pcb, { layers: ['In1.Cu'], generatedAt: FIXED_TS });
    expect(in1.files.map((f) => f.name)).toEqual(['openpcb-preview-In1_Cu.gbr', 'manifest.json']);
    expectValid(in1);
    expect(check(in1, 'gerber:In1.Cu').ok).toBe(true);
    expect(check(in1, 'copper-counts:In1.Cu').ok).toBe(true);
    // Inner layer has no pads of its own? It has TH pads (*.Cu) + vias; only tracks+flashes+regions matter.
    expect(in1.layers).toHaveLength(1);
    expect(in1.layers[0].itemCount).toBe(1001);

    // Adding 'drill' yields both drill files alongside the selected Gerbers.
    const withDrill = exportGerberSet(pcb, { layers: ['F.Cu', 'Edge.Cuts', 'drill'], generatedAt: FIXED_TS });
    expect(withDrill.files.map((f) => f.name)).toEqual([
      'openpcb-preview-F_Cu.gbr',
      'openpcb-preview-Edge_Cuts.gbr',
      'openpcb-preview-PTH.drl',
      'openpcb-preview-NPTH.drl',
      'manifest.json',
    ]);
    expectValid(withDrill);
    expect(check(withDrill, 'drill-counts').ok).toBe(true);
    expect(check(withDrill, 'drill-counts').detail).toContain('PTH parsed=526, expected=526');
  });
});

/* ----------------------- P1-002: KiCad pad drill offsets ---------------------- */

describe('P1-002 drill-offset fix (independent validation finding)', () => {
  // Pad at footprint (100,50) rot=90 + local (0,0); KiCad `(drill 1 (offset 0 0.4))` is rotated with
  // the pad → board offset (0.4, 0), so the Excellon hole is at X100.4, Y=-50 (not the pad centre).
  const OFFSET_BOARD = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (25 "Edge.Cuts" user))
    (net 0 "") (net 1 "GND")
    (footprint "Test:JACK" (layer "F.Cu") (at 100 50 90)
      (property "Reference" "J1" (at 0 0 0) (layer "F.SilkS"))
      (pad "1" thru_hole circle (at 0 0) (size 2 2) (drill 1 (offset 0 0.4)) (layers "*.Cu" "*.Mask") (net 1 "GND"))
      (pad "2" thru_hole circle (at 5 0) (size 2 2) (drill 1) (layers "*.Cu" "*.Mask") (net 1 "GND"))
    )
    (gr_line (start 90 40) (end 120 40) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    (gr_line (start 120 40) (end 120 60) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    (gr_line (start 120 60) (end 90 60) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    (gr_line (start 90 60) (end 90 40) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  )`;
  it('parses (drill ... (offset x y)), rotates it with the pad and emits the shifted hole (not pad centre)', () => {
    const pcb = parsePcb(OFFSET_BOARD);
    const p1 = pcb.footprints[0].pads[0];
    expect(p1.drill).toBe(1);
    expect(p1.drillOffsetX ?? 0).toBeCloseTo(0.4, 6);
    expect(p1.drillOffsetY ?? 0).toBeCloseTo(0, 6);
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    const pth = fileByName(res, '-PTH.drl').content;
    expect(pth).toContain('X100.4Y-50.0'); // offset hole (pad centre would be X100.0Y-50.0)
    expect(res.drills.pthHits).toBe(2);
    expect(validateExcellon(pth).ok).toBe(true);
  });
  it('complex_hierarchy really carries 27 offset PTH pads (independent kiutils source count) and exports them shifted', () => {
    const pcb = fixturePcb.complex_hierarchy;
    if (!pcb) return; // fixture unavailable
    const offsetPads = pcb.footprints.flatMap((f) => f.pads).filter((p) => Math.hypot(p.drillOffsetX ?? 0, p.drillOffsetY ?? 0) > 1e-9);
    expect(offsetPads.length).toBe(27);
    const res = exportGerberSet(pcb, { generatedAt: FIXED_TS });
    const pth = fileByName(res, '-PTH.drl').content;
    // sample offset pad: generated from the parsed model and independently expected in WP3 evidence
    const sample = offsetPads[0];
    const xs = (sample.x + (sample.drillOffsetX ?? 0)).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0');
    expect(pth).toContain(`X${xs}`);
    expect(res.drills.pthHits).toBe(165);
  });
});
