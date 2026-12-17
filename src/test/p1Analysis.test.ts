// SPDX-License-Identifier: Apache-2.0
// P1-001 WP1: real-project data association, netlist derivation and comparison.
// Uses real KiCad demo projects under artifacts/ui005/test-projects (local test data only).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { atom, child, children, parseSexpr, propertyMap } from '../core/p1/sexpr';
import { parsePcb, parseSch } from '../core/p1/model';
import { buildComponentMapping } from '../core/p1/netlist';
import { loadFixture, UI005_TEST_ROOT, P1_TEST_ROOT } from './p1Fixtures';

const hasReal = fs.existsSync(UI005_TEST_ROOT);
const hasKnown = fs.existsSync(`${P1_TEST_ROOT}/known-issues`);

describe('P1 S-expression parser', () => {
  it('parses nested lists, quoted strings with escapes/parentheses/semicolons and comments', () => {
    const text = '\uFEFF; top comment\n(kicad_pcb (version 20240108) (property "Note" "a (b); c \\"q\\" \\\\ end") (net 1 "GND") (pts (xy 1.5 2.5) (xy 3 4)))';
    const root = parseSexpr(text);
    expect(root[0]).toBe('kicad_pcb');
    expect(atom(child(root, 'version'), 1)).toBe('20240108');
    const prop = child(root, 'property');
    expect(atom(prop, 1)).toBe('Note');
    expect(atom(prop, 2)).toBe('a (b); c "q" \\ end');
    const net = children(root, 'net')[0];
    expect(atom(net, 2)).toBe('GND');
    expect(children(child(root, 'pts'), 'xy')).toHaveLength(2);
  });

  it('reads property maps and tolerates semicolons inside strings', () => {
    const root = parseSexpr('(symbol (property "Reference" "R1") (property "Value" "1;2") (property "Footprint" "R:R_0603"))');
    expect(propertyMap(root)).toEqual({ Reference: 'R1', Value: '1;2', Footprint: 'R:R_0603' });
  });
});

describe('P1 PCB / schematic model parser (synthetic)', () => {
  const pcbText = `(kicad_pcb (version 20241229) (generator "pcbnew")
    (layers (0 "F.Cu" signal "top") (31 "B.Cu" signal "bottom") (36 "B.SilkS" user "bot silk") (44 "Edge.Cuts" user "edge"))
    (net 0 "") (net 1 "GND") (net 2 "SIG")
    (footprint "Test:R_0603" (layer "F.Cu") (at 10 20 90) (attr smd)
      (property "Reference" "R1") (property "Value" "10k")
      (pad "1" smd roundrect (at 1.5 0 90) (size 1.2 0.8) (layers "F.Cu" "F.Mask") (roundrect_rratio 0.25) (net 2 "SIG"))
      (pad "2" smd rect (at -1.5 0 90) (size 1.2 0.8) (layers "F.Cu" "F.Mask") (net 1 "GND")))
    (gr_line (start 0 0) (end 50 0) (layer "Edge.Cuts") (width 0.1))
    (gr_line (start 50 0) (end 50 30) (layer "Edge.Cuts") (width 0.1))
    (gr_line (start 50 30) (end 0 30) (layer "Edge.Cuts") (width 0.1))
    (gr_line (start 0 30) (end 0 0) (layer "Edge.Cuts") (width 0.1))
    (segment (start 10 20) (end 15 20) (width 0.25) (layer "F.Cu") (net 2))
    (via (at 15 20) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net 2))
  )`;
  it('parses copper layers, footprint/pad rotation, tracks, vias, outline', () => {
    const pcb = parsePcb(pcbText);
    expect(pcb.copperLayers).toEqual(['F.Cu', 'B.Cu']);
    expect(pcb.layerNames).toContain('Edge.Cuts');
    expect(pcb.footprints).toHaveLength(1);
    const fp = pcb.footprints[0];
    expect(fp.ref).toBe('R1');
    expect(fp.value).toBe('10k');
    expect(fp.attrs).toEqual(['smd']);
    expect(fp.pads).toHaveLength(2);
    // footprint rotated 90° CCW (screen): local pad (1.5, 0) → (10, 18.5); (-1.5, 0) → (10, 21.5)
    expect(fp.pads[0].x).toBeCloseTo(10, 5);
    expect(fp.pads[0].y).toBeCloseTo(18.5, 5);
    expect(fp.pads[0].shape).toBe('roundrect');
    expect(fp.pads[0].roundrectRratio).toBeCloseTo(0.25, 5);
    expect(fp.pads[0].netName).toBe('SIG');
    expect(fp.pads[1].x).toBeCloseTo(10, 5);
    expect(fp.pads[1].y).toBeCloseTo(21.5, 5);
    expect(pcb.tracks).toHaveLength(1);
    expect(pcb.tracks[0]).toMatchObject({ x1: 10, y1: 20, x2: 15, y2: 20, width: 0.25, layer: 'F.Cu', netName: 'SIG' });
    expect(pcb.vias).toHaveLength(1);
    expect(pcb.vias[0]).toMatchObject({ x: 15, y: 20, size: 0.6, drill: 0.3 });
    expect(pcb.edgeCuts).toHaveLength(4);
    expect(pcb.boardBBox).toEqual({ x1: 0, y1: 0, x2: 50, y2: 30 });
  });

  it('parses a schematic symbol with rotation/mirror pin transforms and wires/labels/sheets', () => {
    const schText = `(kicad_sch (version 20250114)
      (lib_symbols
        (symbol "T:R"
          (symbol "R_0_1" (pin passive line (at 0 3.81 270) (length 1.27) (name "~") (number "1")))
          (symbol "R_1_1" (pin passive line (at 0 -3.81 90) (length 1.27) (name "~") (number "2")))))
      (symbol (lib_id "T:R") (at 100 50 0) (unit 1) (in_bom yes) (on_board yes) (dnp no)
        (property "Reference" "R1") (property "Value" "1k") (property "Footprint" "T:R_0603"))
      (symbol (lib_id "T:R") (at 120 50 90) (mirror x) (unit 1) (in_bom yes) (on_board yes) (dnp yes)
        (property "Reference" "R2") (property "Value" "2k") (property "Footprint" ""))
      (wire (pts (xy 100 46.19) (xy 100 40)))
      (label "NET_A" (at 100 40))
      (junction (at 100 40))
      (no_connect (at 100 53.81))
      (sheet (at 10 10) (property "Sheetname" "child") (property "Sheetfile" "child.kicad_sch") (pin "SIG" input (at 20 20 0)))
    )`;
    const sch = parseSch(schText);
    expect(sch.symbols).toHaveLength(2);
    const r1 = sch.symbols[0];
    expect(r1.ref).toBe('R1');
    expect(r1.dnp).toBe(false);
    expect(r1.inBom).toBe(true);
    expect(r1.pins.map((p) => [p.number, p.x, p.y])).toEqual([
      ['1', 100, 46.19],
      ['2', 100, 53.81],
    ]);
    const r2 = sch.symbols[1];
    expect(r2.mirror).toBe('x');
    expect(r2.dnp).toBe(true);
    expect(r2.footprint).toBe('');
    // rotation 90 + mirror x: pins land at (123.81, 50) and (116.19, 50)
    expect(r2.pins.map((p) => [p.number, Number(p.x.toFixed(2)), Number(p.y.toFixed(2))])).toEqual([
      ['1', 123.81, 50],
      ['2', 116.19, 50],
    ]);
    expect(sch.wires).toHaveLength(1);
    expect(sch.labels[0]).toMatchObject({ kind: 'label', name: 'NET_A' });
    expect(sch.noConnects).toHaveLength(1);
    expect(sch.sheets[0]).toMatchObject({ name: 'child', file: 'child.kicad_sch' });
    expect(sch.sheets[0].pins[0]).toMatchObject({ name: 'SIG', x: 20, y: 20 });
  });
});

describe('P1 mapping normalization (synthetic)', () => {
  it('treats a differing library nickname as the same footprint and flags real mismatches', () => {
    const pcb = parsePcb(`(kicad_pcb (version 20241229)
      (layers (0 "F.Cu" signal))
      (net 0 "") (net 1 "N1")
      (footprint "BoardLocal:R_0603" (layer "F.Cu") (at 0 0) (property "Reference" "R1") (property "Value" "10k")
        (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "N1")))
      (footprint "BoardLocal:R_0603" (layer "F.Cu") (at 10 0) (property "Reference" "R2") (property "Value" "20k")
        (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "N1")))
      (footprint "BoardLocal:R_0603" (layer "F.Cu") (at 20 0) (property "Reference" "R3") (property "Value" "30k")
        (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "N1"))))`);
    const mk = (ref: string, value: string, footprint: string) => `(symbol (lib_id "T:R") (at 0 0 0) (unit 1) (in_bom yes) (on_board yes) (dnp no) (property "Reference" "${ref}") (property "Value" "${value}") (property "Footprint" "${footprint}"))`;
    const sch = parseSch(`(kicad_sch (version 20250114) (lib_symbols) ${mk('R1', '10k', 'StdLib:R_0603')} ${mk('R2', '25k', 'StdLib:R_0603')} ${mk('R3', '30k', 'StdLib:C_0603')} ${mk('R4', '1k', 'StdLib:R_0603')})`);
    const m = buildComponentMapping(pcb, new Map([['a.kicad_sch', sch]]));
    const byRef = Object.fromEntries(m.components.map((c) => [c.ref, c]));
    expect(byRef.R1.status).toBe('matched');
    expect(byRef.R1.footprintMismatch).toBe(false);
    expect(byRef.R2.status).toBe('matched');
    expect(byRef.R2.valueMismatch).toBe(true);
    expect(byRef.R2.issues.some((i) => i.includes('Value 不一致'))).toBe(true);
    expect(byRef.R3.status).toBe('mismatch');
    expect(byRef.R3.footprintMismatch).toBe(true);
    expect(byRef.R4.status).toBe('sch-only');
    expect(m.matched).toBe(2); // R1 matched; R2 matched by footprint with a value mismatch issue
    expect(m.mismatched).toBe(1); // R3 footprint mismatch
    expect(m.schOnly).toBe(1);
  });
});

describe.skipIf(!hasReal)('P1 real-project association (KiCad official demos, local test data)', () => {
  it('ecc83 (2-layer, single sheet): parses real files, matches all 15 components and 13/13 nets exactly', async () => {
    const { project, analysis: a } = await loadFixture('ecc83');
    expect(a.diagnostics).toEqual([]);
    expect(a.pcb?.copperLayers).toEqual(['F.Cu', 'B.Cu']);
    expect(a.pcb?.footprints).toHaveLength(15);
    expect(a.pcb?.tracks).toHaveLength(59);
    expect(a.pcb?.vias).toHaveLength(0);
    expect(a.pcb?.zones).toHaveLength(1);
    expect(a.pcb?.edgeCuts.length).toBeGreaterThanOrEqual(4);
    expect(a.pcb?.boardBBox).not.toBeNull();
    expect(a.schematics.size).toBe(1);
    expect(a.schNetlist?.instanceCount).toBe(1);
    expect(a.schNetlist?.nets.filter((n) => n.pins.length > 0)).toHaveLength(13);
    expect(a.schNetlist?.pinCount).toBe(33);
    expect(a.pcbNetlist?.nets).toHaveLength(13);
    expect(a.pcbNetlist?.padCount).toBe(33);
    expect(a.mapping.components).toHaveLength(15);
    expect(a.mapping.matched).toBe(15);
    expect(a.mapping.issues).toEqual([]);
    expect(a.comparison?.partial).toBe(false);
    expect(a.comparison?.exact).toBe(13);
    expect(a.comparison?.subset).toBe(0);
    expect(a.comparison?.split).toBe(0);
    expect(a.comparison?.unmatched).toBe(0);
    expect(a.comparison?.pcbOnlyNets).toEqual([]);
    expect(a.comparison?.mismatchedPins).toEqual([]);
    expect(a.comparison?.pinsMapped).toBe(33);
    expect(a.comparison?.pinsInSch).toBe(33);
    expect(project.sheetInstanceCount).toBe(0); // no child sheets
    expect(a.checks.source).toBe('OpenPCB Static Checks');
    expect(a.checks.official).toBe(false);
    expect(a.timings.totalMs).toBeGreaterThan(0);
  });

  it('complex_hierarchy (2-layer, multi-page): exposes repeated-sheet mapping gaps instead of hiding them', async () => {
    const { project, analysis: a } = await loadFixture('complex_hierarchy');
    expect(project.sheetInstanceCount).toBe(2); // two child sheet instances (same child file)
    expect(a.sheetFiles.length).toBe(2); // unique schematic files: root + shared child
    expect(a.pcb?.copperLayers).toEqual(['F.Cu', 'B.Cu']);
    expect(a.pcb?.footprints).toHaveLength(68);
    expect(a.pcb?.zones).toHaveLength(166);
    expect(a.schNetlist?.instanceCount).toBe(3);
    expect(a.schNetlist?.repeatedInstanceFiles).toEqual(['ampli_ht.kicad_sch']);
    // Repeated child sheet (same file, two instances) — PCB uses per-instance reference numbering.
    expect(a.mapping.matched).toBe(39);
    expect(a.mapping.pcbOnly).toBe(29);
    expect(a.mapping.schOnly).toBe(0);
    expect(a.mapping.mismatched).toBe(0);
    expect(a.mapping.issues.some((i) => i.ref === 'C301' && i.issue.includes('仅 PCB'))).toBe(true);
    expect(a.diagnostics.join('\n')).toContain('重复子页');
    expect(a.comparison?.partial).toBe(true);
    expect(a.comparison?.partialReasons.join(' ')).toContain('重复子页');
    expect(a.comparison?.exact).toBe(48);
    expect(a.comparison?.subset).toBe(4);
    expect(a.comparison?.mismatchedPins).toEqual([]);
    expect(a.comparison?.pcbOnlyNets.length).toBe(21);
    expect(a.comparison?.pcbOnlyNets.some((n) => n.name === '/ampli_ht_horizontal/PIEZO_OUT')).toBe(true);
    expect(a.checks.errors).toBe(0);
    expect(a.checks.warnings).toBe(29);
    expect(a.checks.findings.every((f) => f.ruleId === 'OP-MAP-PCB-NO-SCH' || f.severity === 'info')).toBe(true);
  });

  it('kit-dev-coldfire-xilinx_5213 (4-layer, multi-page with buses): parses full board, flags bus/hierarchy limits honestly', async () => {
    const { analysis: a } = await loadFixture('kit-dev-coldfire-xilinx_5213');
    expect(a.pcb?.copperLayers).toEqual(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
    expect(a.pcb?.footprints).toHaveLength(160);
    expect(a.pcb?.tracks).toHaveLength(2935);
    expect(a.pcb?.vias).toHaveLength(253);
    expect(a.pcb?.zones).toHaveLength(3);
    const pads = a.pcb!.footprints.reduce((n, f) => n + f.pads.length, 0);
    expect(pads).toBe(825);
    expect(a.pcbNetlist?.padCount).toBe(825);
    expect(a.pcbNetlist?.nets).toHaveLength(278);
    expect(a.mapping.components).toHaveLength(160);
    expect(a.mapping.matched).toBe(160);
    expect(a.mapping.mismatched).toBe(0);
    expect(a.checks.errors).toBe(0);
    expect(a.schNetlist?.instanceCount).toBe(3);
    expect(a.schNetlist?.repeatedInstanceFiles).toEqual([]);
    expect(a.schNetlist?.unresolvedBusCount).toBeGreaterThan(0);
    expect(a.diagnostics.join('\n')).toContain('总线');
    expect(a.comparison?.partial).toBe(true);
    expect(a.comparison?.partialReasons.join(' ')).toContain('总线未展开');
    expect(a.comparison?.pinsMapped).toBe(a.comparison?.pinsInSch);
    // P1-002 WP1 fix: same-sheet label-scope merging (BKPT-/RSTI- etc.) exposes R115.2 (pin swap) too.
    expect(a.comparison?.mismatchedPins.length).toBe(6);
    expect(a.comparison?.mismatchedPins.map((p) => `${p.ref}.${p.pin}`)).toContain('R104.1');
    expect(a.comparison?.mismatchedPins.map((p) => `${p.ref}.${p.pin}`)).toContain('R115.2');
    expect(a.checks.findings.filter((f) => f.ruleId === 'OP-NETLIST-MISMATCH')).toHaveLength(6);
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-PCB-NET-UNROUTED')).toBe(false);
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-MAP-FOOTPRINT-MISMATCH')).toBe(false);
  });

  it('handles a Chinese-path project and a standalone PCB / standalone schematic without crashing', async () => {
    const zh = await loadFixture('zh-中文 路径 工程');
    expect(zh.analysis.pcb?.footprints).toHaveLength(68);
    expect(zh.analysis.mapping.matched).toBe(39);
    expect(zh.analysis.comparison?.exact).toBe(48);

    const pcbOnly = await loadFixture('standalone-pcb');
    expect(pcbOnly.analysis.pcb?.footprints).toHaveLength(15);
    expect(pcbOnly.analysis.schematics.size).toBe(0);
    expect(pcbOnly.analysis.schNetlist).toBeNull();
    expect(pcbOnly.analysis.comparison).toBeNull();
    expect(pcbOnly.analysis.mapping.pcbOnly).toBe(15);
    expect(pcbOnly.analysis.checks.findings.some((f) => f.ruleId === 'OP-MAP-PCB-NO-SCH')).toBe(true);

    const schOnly = await loadFixture('standalone-sch');
    expect(schOnly.analysis.pcb).toBeNull();
    expect(schOnly.analysis.pcbNetlist).toBeNull();
    expect(schOnly.analysis.comparison).toBeNull();
    expect(schOnly.analysis.checks.findings.some((f) => f.ruleId === 'OP-PCB-MISSING' && f.severity === 'error')).toBe(true);
  });
});

describe.skipIf(!hasKnown)('P1 known-issues fixture (derived test copy)', () => {
  it('detects injected mapping / value / footprint / duplicate / unrouted defects', async () => {
    const { analysis: a } = await loadFixture('known-issues');
    const rules = new Set(a.checks.findings.map((f) => f.ruleId));
    expect(rules.has('OP-PCB-DUP-REF')).toBe(true);
    expect(rules.has('OP-MAP-SCH-NO-PCB')).toBe(true);
    expect(rules.has('OP-MAP-VALUE-MISMATCH')).toBe(true);
    expect(rules.has('OP-MAP-FOOTPRINT-MISMATCH')).toBe(true);
    expect(rules.has('OP-SCH-MISSING-FOOTPRINT')).toBe(true);
    expect(rules.has('OP-PCB-NET-UNROUTED')).toBe(true);
    expect(a.checks.errors).toBeGreaterThanOrEqual(2);
    expect(a.checks.warnings).toBeGreaterThanOrEqual(4);
    // C2 exists only in the schematic after the PCB reference was renamed to C1.
    const c2 = a.mapping.components.find((c) => c.ref === 'C2');
    expect(c2?.status).toBe('sch-only');
    // C1 duplicate PCB refs.
    const c1 = a.mapping.components.find((c) => c.ref === 'C1');
    expect(c1?.status).toBe('duplicate');
    // net 13 (U1B-K) still has pads, but no tracks remain.
    const net13 = a.pcbNetlist?.nets.find((n) => n.name === 'Net-(U1B-K)');
    expect(net13?.trackCount).toBe(0);
    expect(net13?.noRoutingCopper).toBe(true);
    // value mismatch is surfaced (PCB 22uF vs schematic 10uF)
    const vm = a.checks.findings.find((f) => f.ruleId === 'OP-MAP-VALUE-MISMATCH');
    expect(vm?.message).toContain('C1');
    expect(vm?.message).toContain('22uF');
    // scope is still labelled OpenPCB Static Checks, not official
    expect(a.checks.official).toBe(false);
  });
});
