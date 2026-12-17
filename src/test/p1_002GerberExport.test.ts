// SPDX-License-Identifier: Apache-2.0
// P1-002 WP3 — fresh OpenPCB Preview exports for independent Gerber/Excellon verification.
//
// This file is the reproducible *generation* half of the WP3 audit:
//   - exports the three real fixtures with the current exporter into
//     artifacts/p1_002/independent/gerber/generated/{ecc83,complex,kit}/;
//   - exports hand-written synthetic edge-case boards into .../edge/<case>/;
//   - writes mutated (invalid) Gerber/Excellon samples into .../negative/<case>/ together with the
//     OpenPCB validator's own verdict (secondary evidence; the independent parsers are run by
//     scripts/p1_002/gerber_independent_check.py).
// Evidence JSON written by the Python script is the authoritative audit output; this test only
// generates the inputs and records the OpenPCB validators' behaviour for comparison.
//
// Writing under artifacts/ is OFF by default so that concurrent `npx vitest run` invocations (other
// agents / CI) cannot race on evidence files. To regenerate the evidence, run:
//   $env:P1_002_WRITE_EVIDENCE='1'; npx vitest run src/test/p1_002GerberExport.test.ts
//   python scripts/p1_002/gerber_independent_check.py
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parsePcb, type PcbData } from '../core/p1/model';
import { exportGerberSet, type GerberExportResult } from '../core/p1/gerber';
import { validateExcellon, validateGerber } from '../core/p1/gerberVerify';
import { loadFixture, locateFixture } from './p1Fixtures';

const FIXED_TS = '2026-02-01T00:00:00.000Z';
const OUT_ROOT = path.resolve(process.cwd(), 'artifacts/p1_002/independent/gerber');
const WRITE_EVIDENCE = process.env.P1_002_WRITE_EVIDENCE === '1' || process.env.P1_002_WRITE_EVIDENCE === 'true';

function cleanDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function fileEnding(res: GerberExportResult, suffix: string): string {
  const f = res.files.find((x) => x.name.endsWith(suffix));
  if (!f) throw new Error(`no file ending ${suffix}; files: ${res.files.map((x) => x.name).join(', ')}`);
  return f.content;
}

/** Write an export result plus an `_export-info.json` summary (OpenPCB's own view, for comparison). */
function writeExport(dir: string, res: GerberExportResult, meta: Record<string, unknown>): void {
  cleanDir(dir);
  let totalBytes = 0;
  for (const f of res.files) {
    fs.writeFileSync(path.join(dir, f.name), f.content, 'utf8');
    totalBytes += Buffer.byteLength(f.content, 'utf8');
  }
  const info = {
    ...meta,
    exporter: 'OpenPCB Preview (src/core/p1/gerber.ts)',
    generatedAt: FIXED_TS,
    jobName: res.jobName,
    fileCount: res.files.length,
    totalBytes,
    files: res.files.map((f) => ({ name: f.name, kind: f.kind, layer: f.layer, bytes: Buffer.byteLength(f.content, 'utf8') })),
    layers: res.layers,
    stats: res.stats,
    drills: res.drills,
    warnings: res.warnings,
    certified: res.certified,
    notice: res.notice,
    openpcbValidation: res.validation,
  };
  fs.writeFileSync(path.join(dir, '_export-info.json'), `${JSON.stringify(info, null, 2)}\n`, 'utf8');
}

/* ---------------------------------- fixtures --------------------------------- */

const FIXTURES = ['ecc83', 'complex_hierarchy', 'kit-dev-coldfire-xilinx_5213'] as const;
type FixtureName = (typeof FIXTURES)[number];

const fixturePcb: Partial<Record<FixtureName, PcbData>> = {};

// P1-004 source-candidate testability: the three real-fixture exports need the local GPL-3.0 KiCad demo
// copies under artifacts/ui005/test-projects (NOT shipped with the source/binary candidates). When those
// local fixtures are absent, skip ONLY the real-fixture suite with an explanatory reason; the hand-written
// synthetic edge-case and negative-case suites below do not need any fixture and still run. When the
// fixtures ARE present the suite runs exactly as before (no masking of failures).
const REAL_FIXTURES_PRESENT = FIXTURES.every((name) => fs.existsSync(locateFixture(name).root));
const REAL_FIXTURE_SKIP_REASON = 'local GPL-3.0 KiCad demo fixtures absent under artifacts/ui005/test-projects (run `node scripts/fetch-test-fixtures.mjs`; see scripts/p1_004/FIXTURES.md) — real-fixture Gerber exports skipped';

if (!REAL_FIXTURES_PRESENT) {
  console.warn(`[p1_002GerberExport] ${REAL_FIXTURE_SKIP_REASON}`);
}

beforeAll(async () => {
  if (!REAL_FIXTURES_PRESENT) return;
  for (const name of FIXTURES) {
    const loaded = await loadFixture(name);
    if (loaded.analysis.pcb) fixturePcb[name] = loaded.analysis.pcb;
  }
}, 120000);

const GENERATED: Array<{ fixture: FixtureName; out: string; jobName: string; expectedFiles: number; pthHits: number; npthHits: number }> = [
  { fixture: 'ecc83', out: 'ecc83', jobName: 'ecc83', expectedFiles: 10, pthHits: 33, npthHits: 0 },
  { fixture: 'complex_hierarchy', out: 'complex', jobName: 'complex', expectedFiles: 10, pthHits: 165, npthHits: 0 },
  { fixture: 'kit-dev-coldfire-xilinx_5213', out: 'kit', jobName: 'kit', expectedFiles: 12, pthHits: 526, npthHits: 0 },
];

describe.skipIf(!REAL_FIXTURES_PRESENT)(`P1-002 WP3 — fresh exports of the real fixtures (for independent parsers)${REAL_FIXTURES_PRESENT ? '' : ' [SKIPPED: ' + REAL_FIXTURE_SKIP_REASON + ']'}`, () => {
  for (const g of GENERATED) {
    it(`exports ${g.fixture} -> generated/${g.out} (${g.expectedFiles} files)`, () => {
      const pcb = fixturePcb[g.fixture];
      expect(pcb).toBeDefined();
      const res = exportGerberSet(pcb!, { jobName: g.jobName, generatedAt: FIXED_TS });
      if (WRITE_EVIDENCE) {
        writeExport(path.join(OUT_ROOT, 'generated', g.out), res, {
          fixture: g.fixture,
          sourceFile: `${g.fixture}/${g.fixture === 'ecc83' ? 'ecc83-pp' : g.fixture}.kicad_pcb`,
        });
      }
      expect(res.validation.ok).toBe(true);
      expect(res.files.length).toBe(g.expectedFiles);
      expect(res.drills.pthHits).toBe(g.pthHits);
      expect(res.drills.npthHits).toBe(g.npthHits);
      if (g.fixture === 'kit-dev-coldfire-xilinx_5213') {
        expect(res.layers.filter((l) => l.kind === 'copper').map((l) => l.layer)).toEqual(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
      }
    });
  }
});

/* ------------------------------ edge-case boards ----------------------------- */

const LAYERS_2 = `(layers
  (0 "F.Cu" signal)
  (2 "B.Cu" signal)
  (5 "F.SilkS" user)
  (7 "B.SilkS" user)
  (1 "F.Mask" user)
  (3 "B.Mask" user)
  (25 "Edge.Cuts" user)
)`;

const LAYERS_4 = `(layers
  (0 "F.Cu" signal)
  (4 "In1.Cu" signal)
  (6 "In2.Cu" signal)
  (2 "B.Cu" signal)
  (5 "F.SilkS" user)
  (7 "B.SilkS" user)
  (1 "F.Mask" user)
  (3 "B.Mask" user)
  (25 "Edge.Cuts" user)
)`;

const OUTLINE_40 = `(gr_line (start 0 0) (end 40 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
(gr_line (start 40 0) (end 40 40) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
(gr_line (start 40 40) (end 0 40) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
(gr_line (start 0 40) (end 0 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))`;

// 4 copper layers each with a track; pads/via/mask/silk/outline present.
const MULTI_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  ${LAYERS_4}
  (net 0 "")
  (net 1 "GND")
  (footprint "Test:ML" (layer "F.Cu") (at 0 0)
    (pad "1" thru_hole circle (at 5 5) (size 2 2) (drill 0.8) (layers "*.Cu" "*.Mask") (net 1 "GND"))
    (pad "2" smd rect (at 15 5) (size 2 1) (layers "F.Cu" "F.Mask") (net 1 "GND"))
    (fp_line (start 0 0) (end 10 0) (stroke (width 0.15) (type solid)) (layer "F.SilkS"))
  )
  (segment (start 2 2) (end 12 2) (width 0.3) (layer "F.Cu") (net 1))
  (segment (start 2 4) (end 12 4) (width 0.3) (layer "In1.Cu") (net 1))
  (segment (start 2 6) (end 12 6) (width 0.3) (layer "In2.Cu") (net 1))
  (segment (start 2 8) (end 12 8) (width 0.3) (layer "B.Cu") (net 1))
  (via (at 8 8) (size 0.8) (drill 0.4) (layers "F.Cu" "B.Cu") (net 1))
  ${OUTLINE_40}
)`;

// Copper stack is supplied explicitly (as it would be once the layer table is parsed); only In1.Cu
// has an object, so F.Cu / In2.Cu / B.Cu must still be emitted as valid empty layers.
const EMPTY_LAYER_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  ${LAYERS_4}
  (net 0 "")
  (segment (start 2 2) (end 12 2) (width 0.3) (layer "In1.Cu") (net 0 ""))
  ${OUTLINE_40}
)`;

// 0.01/0.02/0.05 mm features, negative coordinates, coordinates around x=500 mm.
const TINY_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  ${LAYERS_2}
  (net 0 "")
  (footprint "Test:Tiny" (layer "F.Cu") (at 0 0)
    (pad "1" smd rect (at 10 12) (size 0.05 0.05) (layers "F.Cu" "F.Mask") (net 0 ""))
    (pad "2" thru_hole circle (at 20 20) (size 1 1) (drill 0.1) (layers "*.Cu" "*.Mask") (net 0 ""))
  )
  (segment (start 10 10) (end 10.01 10) (width 0.01) (layer "F.Cu") (net 0 ""))
  (segment (start 10 10.02) (end 10.05 10.02) (width 0.02) (layer "F.Cu") (net 0 ""))
  (segment (start 10 10.04) (end 10.05 10.04) (width 0.05) (layer "B.Cu") (net 0 ""))
  (segment (start -10 -20) (end -5 -20) (width 0.2) (layer "F.Cu") (net 0 ""))
  (segment (start 500 200) (end 510 200) (width 0.5) (layer "B.Cu") (net 0 ""))
  (gr_line (start -20 -30) (end 520 -30) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 520 -30) (end 520 230) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 520 230) (end -20 230) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start -20 230) (end -20 -30) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
)`;

// 270-degree silk arc + a non-semicircular outline arc + an arc track.
const ARC_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (5 "F.SilkS" user) (7 "B.SilkS" user) (25 "Edge.Cuts" user))
  (net 0 "")
  (gr_line (start 0 0) (end 40 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_arc (start 40 0) (mid 15.658796 9.620194) (end 0 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_arc (start 30 20) (mid 12.928932 12.928932) (end 20 10) (stroke (width 0.12) (type solid)) (layer "F.SilkS"))
  (arc (start 5 18) (mid 10 13) (end 15 18) (width 0.2) (layer "F.Cu") (net 0 ""))
)`;

// Roundrect + oval + rotated rect + zone region + silk polygon + silk circle + text (text must be omitted).
const REGION_BOARD = `(kicad_pcb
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
  (gr_line (start 0 0) (end 150 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 150 0) (end 150 150) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 150 150) (end 0 150) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 0 150) (end 0 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_text "HI" (at 50 40) (layer "F.SilkS") (effects (font (size 1 1))))
  (gr_circle (center 40 20) (end 43 20) (stroke (width 0.12) (type solid)) (fill none) (layer "F.SilkS"))
  (gr_poly (pts (xy 60 60) (xy 64 60) (xy 64 64) (xy 60 64)) (stroke (width 0.1) (type solid)) (fill solid) (layer "F.SilkS"))
  (segment (start 10 20) (end 30 40) (width 0.5) (layer "F.Cu") (net 1))
  (segment (start 10 20) (end 10 40) (width 0.3) (layer "B.Cu") (net 1))
  (via (at 20 30) (size 0.8) (drill 0.4) (layers "F.Cu" "B.Cu") (net 1))
  (zone (net 1) (net_name "GND") (layer "F.Cu")
    (filled_polygon (layer "F.Cu") (pts (xy 2 2) (xy 6 2) (xy 6 6) (xy 2 6)))
  )
)`;

// Drill tool boundaries 0.1 / 0.8 / 3.2 / 6.0 mm PTH, 1.0 mm NPTH.
const TOOL_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (1 "F.Mask" user) (3 "B.Mask" user) (25 "Edge.Cuts" user))
  (net 0 "")
  (footprint "Test:TOOLS" (layer "F.Cu") (at 0 0)
    (pad "1" thru_hole circle (at 10 10) (size 3 3) (drill 0.1) (layers "*.Cu" "*.Mask") (net 0 ""))
    (pad "2" thru_hole circle (at 20 10) (size 3 3) (drill 0.8) (layers "*.Cu" "*.Mask") (net 0 ""))
    (pad "3" thru_hole circle (at 30 10) (size 5 5) (drill 3.2) (layers "*.Cu" "*.Mask") (net 0 ""))
    (pad "4" thru_hole circle (at 40 10) (size 8 8) (drill 6.0) (layers "*.Cu" "*.Mask") (net 0 ""))
    (pad "5" np_thru_hole circle (at 50 10) (size 1.5 1.5) (drill 1.0) (layers "*.Cu" "*.Mask"))
  )
  (gr_line (start 0 0) (end 60 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 60 0) (end 60 20) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 60 20) (end 0 20) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_line (start 0 20) (end 0 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
)`;

// Trapezoid pad (fallback bounding rect + warning) and no Edge.Cuts at all.
const TRAPEZOID_BOARD = `(kicad_pcb
  (version 20241229)
  (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (1 "F.Mask" user) (3 "B.Mask" user))
  (net 0 "")
  (footprint "Test:TRAP" (layer "F.Cu") (at 0 0)
    (pad "1" smd trapezoid (at 10 10) (size 3 2) (layers "F.Cu" "F.Mask") (net 0 ""))
  )
)`;

interface EdgeDef {
  id: string;
  board: string;
  options?: { layers?: string[]; maskExpansionMm?: number };
  copperLayers?: string[];
}

const EDGE_CASES: EdgeDef[] = [
  { id: 'multi-layer', board: MULTI_BOARD },
  { id: 'empty-layer', board: EMPTY_LAYER_BOARD, copperLayers: ['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu'] },
  { id: 'tiny-large-negative', board: TINY_BOARD },
  { id: 'arcs', board: ARC_BOARD },
  { id: 'regions', board: REGION_BOARD },
  { id: 'tool-boundaries', board: TOOL_BOARD },
  { id: 'missing-outline', board: TRAPEZOID_BOARD },
];

const edgeResults: Record<string, GerberExportResult> = {};

describe('P1-002 WP3 — synthetic edge-case exports', () => {
  for (const ec of EDGE_CASES) {
    it(`exports edge case ${ec.id}`, () => {
      const pcb = parsePcb(ec.board);
      if (ec.copperLayers) pcb.copperLayers = ec.copperLayers;
      const res = exportGerberSet(pcb, { jobName: `edge-${ec.id}`, generatedAt: FIXED_TS, ...(ec.options ?? {}) });
      edgeResults[ec.id] = res;
      if (WRITE_EVIDENCE) {
        writeExport(path.join(OUT_ROOT, 'edge', ec.id), res, {
          edgeCase: ec.id,
          copperLayersOverride: ec.copperLayers ?? null,
          options: ec.options ?? {},
        });
      }
      expect(res.files.length).toBeGreaterThan(0);
    });
  }

  it('multi-layer: 4 copper files emitted and all layers validate', () => {
    const res = edgeResults['multi-layer'];
    expect(res.layers.filter((l) => l.kind === 'copper').map((l) => l.layer)).toEqual(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
    expect(res.files.map((f) => f.name)).toContain('edge-multi-layer-In1_Cu.gbr');
    expect(res.files.map((f) => f.name)).toContain('edge-multi-layer-In2_Cu.gbr');
    expect(res.validation.ok).toBe(true);
  });

  it('empty-layer: requested empty copper layers are emitted as valid empty files', () => {
    const res = edgeResults['empty-layer'];
    expect(res.layers.filter((l) => l.kind === 'copper').map((l) => `${l.layer}:${l.itemCount}`)).toEqual([
      'F.Cu:0',
      'In1.Cu:1',
      'In2.Cu:0',
      'B.Cu:0',
    ]);
    expect(res.validation.ok).toBe(true);
    for (const suffix of ['F_Cu.gbr', 'In2_Cu.gbr', 'B_Cu.gbr']) {
      const v = validateGerber(fileEnding(res, suffix));
      expect(v.ok).toBe(true);
      expect(v.stats.draws + v.stats.flashes + v.stats.regions).toBe(0);
    }
  });

  it('tool-boundaries: 0.1/0.8/3.2/6.0 mm PTH + 1.0 mm NPTH, diameters carry an explicit decimal point', () => {
    const res = edgeResults['tool-boundaries'];
    expect(res.validation.ok).toBe(true);
    expect(res.drills.pthTools.map((t) => t.diameter)).toEqual([0.1, 0.8, 3.2, 6]);
    expect(res.drills.pthTools.map((t) => t.hits)).toEqual([1, 1, 1, 1]);
    expect(res.drills.npthTools).toEqual([{ diameter: 1, hits: 1 }]);
    const pth = fileEnding(res, 'PTH.drl');
    // P1-002 fix: integer-valued diameters are written with a decimal point (`1.0`, `6.0`).
    expect(pth).toContain('T1C0.1\nT2C0.8\nT3C3.2\nT4C6.0\n');
    expect(fileEnding(res, 'NPTH.drl')).toContain('T1C1.0\n');
    expect(validateExcellon(pth).ok).toBe(true);
    expect(validateExcellon(fileEnding(res, 'NPTH.drl')).ok).toBe(true);
  });

  it('missing-outline: export still valid; manifest outline bbox is null and a warning is recorded', () => {
    const res = edgeResults['missing-outline'];
    expect(res.validation.ok).toBe(true);
    const manifest = JSON.parse(fileEnding(res, 'manifest.json')) as {
      outline: { sourceBBox: unknown; gerberBBox: unknown };
      warnings: string[];
    };
    expect(manifest.outline.sourceBBox).toBeNull();
    expect(manifest.outline.gerberBBox).toBeNull();
    expect(manifest.warnings.some((w) => /Edge\.Cuts|outline/i.test(w))).toBe(true);
  });

  it('arcs / tiny / regions expose the expected primitives to the OpenPCB validator', () => {
    expect(validateGerber(fileEnding(edgeResults['arcs'], 'F_SilkS.gbr')).ok).toBe(true);
    expect(validateGerber(fileEnding(edgeResults['arcs'], 'Edge_Cuts.gbr')).ok).toBe(true);
    expect(validateGerber(fileEnding(edgeResults['arcs'], 'F_Cu.gbr')).ok).toBe(true);
    const tinyB = validateGerber(fileEnding(edgeResults['tiny-large-negative'], 'B_Cu.gbr'));
    expect(tinyB.ok).toBe(true);
    expect(tinyB.stats.bounds!.x2).toBeGreaterThan(500);
    const tinyF = validateGerber(fileEnding(edgeResults['tiny-large-negative'], 'F_Cu.gbr'));
    expect(tinyF.ok).toBe(true);
    expect(tinyF.stats.bounds!.x1).toBeLessThan(-5);
    const fm = validateGerber(fileEnding(edgeResults['regions'], 'F_Mask.gbr'));
    expect(fm.ok).toBe(true);
    expect(fm.stats.flashes + fm.stats.regions).toBeGreaterThan(0);
    const fc = validateGerber(fileEnding(edgeResults['regions'], 'F_Cu.gbr'));
    expect(fc.ok).toBe(true);
    expect(fc.stats.regions).toBeGreaterThan(0);
    expect(validateGerber(fileEnding(edgeResults['regions'], 'F_SilkS.gbr')).ok).toBe(true);
  });
});

/* ------------------------------- negative cases ------------------------------ */

interface NegativeCase {
  id: string;
  kind: 'gerber' | 'excellon';
  base: 'fcu' | 'fmask' | 'pth';
  fileName: string;
  mutate: (s: string) => string;
  reason: string;
  /** false when the sample is a deliberate *validator leniency* probe rather than a must-reject case. */
  expectOpenpcbReject?: boolean;
}

function mustReplace(s: string, from: string | RegExp, to: string): string {
  const out = s.replace(from, to);
  if (out === s) throw new Error(`mutation did not apply: ${String(from)}`);
  return out;
}

const NEGATIVE_CASES: NegativeCase[] = [
  { id: 'gerber-empty', kind: 'gerber', base: 'fcu', fileName: 'empty.gbr', mutate: () => '', reason: 'empty file' },
  { id: 'gerber-no-m02', kind: 'gerber', base: 'fcu', fileName: 'no-m02.gbr', mutate: (s) => s.replace(/M02\*\s*$/, ''), reason: 'missing M02 end-of-file' },
  { id: 'gerber-no-fs', kind: 'gerber', base: 'fcu', fileName: 'no-fs.gbr', mutate: (s) => mustReplace(s, '%FSLAX46Y46*%\n', ''), reason: 'missing FS format' },
  { id: 'gerber-no-mo', kind: 'gerber', base: 'fcu', fileName: 'no-mo.gbr', mutate: (s) => mustReplace(s, '%MOMM*%\n', ''), reason: 'missing MO units' },
  { id: 'gerber-bad-fs', kind: 'gerber', base: 'fcu', fileName: 'bad-fs.gbr', mutate: (s) => mustReplace(s, '%FSLAX46Y46*%', '%FSLAX00Y00*%'), reason: 'FS digit counts zero' },
  // Gerber X2 allows at most 6 integer and 6 decimal digits; the OpenPCB validator accepts 99/99
  // (it only checks >0 / >=0). Leniency probe: recorded, not asserted to fail.
  { id: 'gerber-fs-out-of-range', kind: 'gerber', base: 'fcu', fileName: 'fs-out-of-range.gbr', mutate: (s) => mustReplace(s, '%FSLAX46Y46*%', '%FSLAX99Y99*%'), reason: 'FS 99/99 exceeds the Gerber X2 1..6 digit limits (validator leniency probe)', expectOpenpcbReject: false },
  { id: 'gerber-bad-coord', kind: 'gerber', base: 'fcu', fileName: 'bad-coord.gbr', mutate: (s) => mustReplace(s, /^X(-?\d+)Y/m, 'X12.34Y'), reason: 'non-integer coordinate' },
  { id: 'gerber-no-aperture-select', kind: 'gerber', base: 'fcu', fileName: 'no-aperture-select.gbr', mutate: (s) => mustReplace(s, /\nD10\*\n/, '\n'), reason: 'D01/D03 before any aperture selection' },
  { id: 'gerber-undefined-aperture', kind: 'gerber', base: 'fcu', fileName: 'undefined-aperture.gbr', mutate: (s) => mustReplace(s, /\nD10\*\n/, '\nD99*\n'), reason: 'aperture D99 never defined' },
  { id: 'gerber-unclosed-region', kind: 'gerber', base: 'fmask', fileName: 'unclosed-region.gbr', mutate: (s) => s.replace(/^G37\*\n/gm, ''), reason: 'G36 region without G37' },
  { id: 'excellon-no-m48', kind: 'excellon', base: 'pth', fileName: 'no-m48.drl', mutate: (s) => mustReplace(s, 'M48\n', ''), reason: 'missing M48 header start' },
  { id: 'excellon-missing-metric', kind: 'excellon', base: 'pth', fileName: 'no-metric.drl', mutate: (s) => mustReplace(s, 'METRIC,TZ\n', ''), reason: 'missing METRIC units' },
  { id: 'excellon-no-m30', kind: 'excellon', base: 'pth', fileName: 'no-m30.drl', mutate: (s) => s.replace(/M30\s*$/, ''), reason: 'missing M30 end-of-program' },
  { id: 'excellon-undefined-tool', kind: 'excellon', base: 'pth', fileName: 'undefined-tool.drl', mutate: (s) => mustReplace(s, 'G05\nT1\n', 'G05\nT9\n'), reason: 'tool T9 selected but not defined' },
  { id: 'excellon-unused-tool', kind: 'excellon', base: 'pth', fileName: 'unused-tool.drl', mutate: (s) => mustReplace(s, '%\n', 'T9C0.5\n%\n'), reason: 'tool T9 defined but never used' },
  { id: 'excellon-bad-tooldef', kind: 'excellon', base: 'pth', fileName: 'bad-tooldef.drl', mutate: (s) => mustReplace(s, 'T1C0.1', 'T1C'), reason: 'tool definition without diameter' },
  { id: 'excellon-bad-coord', kind: 'excellon', base: 'pth', fileName: 'bad-coord.drl', mutate: (s) => mustReplace(s, /X(-?\d+(?:\.\d+)?)Y/, 'X12.Y'), reason: 'malformed coordinate' },
];

describe('P1-002 WP3 — invalid Gerber/Excellon samples (OpenPCB validator verdict, for cross-check)', () => {
  it('writes mutated samples and records the OpenPCB validators’ verdicts', () => {
    const fcu = fileEnding(edgeResults['regions'], 'F_Cu.gbr');
    const fmask = fileEnding(edgeResults['regions'], 'F_Mask.gbr');
    const pth = fileEnding(edgeResults['tool-boundaries'], 'PTH.drl');
    const baseByKey: Record<NegativeCase['base'], string> = { fcu, fmask, pth };
    const summary: Array<{ id: string; kind: string; fileName: string; reason: string; changed: boolean; openpcb: { ok: boolean; issues: string[] }; bytes: number }> = [];
    for (const nc of NEGATIVE_CASES) {
      const base = baseByKey[nc.base];
      const mutated = nc.mutate(base);
      expect(mutated).not.toBe(base);
      const v = nc.kind === 'gerber' ? validateGerber(mutated) : validateExcellon(mutated);
      const row = {
        id: nc.id,
        kind: nc.kind,
        fileName: nc.fileName,
        reason: nc.reason,
        changed: mutated !== base,
        openpcb: { ok: v.ok, issues: v.issues },
        bytes: Buffer.byteLength(mutated, 'utf8'),
      };
      summary.push(row);
      if (WRITE_EVIDENCE) {
        const dir = path.join(OUT_ROOT, 'negative', nc.id);
        cleanDir(dir);
        fs.writeFileSync(path.join(dir, nc.fileName), mutated, 'utf8');
        fs.writeFileSync(path.join(dir, '_opencb-validation.json'), `${JSON.stringify(row, null, 2)}\n`, 'utf8');
      }
    }
    if (WRITE_EVIDENCE) {
      fs.writeFileSync(path.join(OUT_ROOT, 'negative', '_summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    }
    // Every must-reject sample must be rejected by the OpenPCB validators (independent parsers are checked by Python).
    for (const nc of NEGATIVE_CASES) {
      if (nc.expectOpenpcbReject === false) continue;
      const row = summary.find((r) => r.id === nc.id)!;
      expect(row.openpcb.ok, `${row.id}: ${row.openpcb.issues.join('; ')}`).toBe(false);
    }
  });
});
