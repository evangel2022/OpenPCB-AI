// SPDX-License-Identifier: Apache-2.0
// P1-001 WP3: OpenPCB Static Checks — rule coverage, geometric rules from saved .kicad_pro
// settings, and honest "not KiCad official DRC/ERC" labelling.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runStaticChecks, CHECK_RULES, CHECK_NOT_COVERED } from '../core/p1/checks';
import { parsePcb, parsePro } from '../core/p1/model';
import { buildPcbNetlist } from '../core/p1/netlist';
import { loadFixture, UI005_TEST_ROOT, P1_TEST_ROOT } from './p1Fixtures';

const hasReal = fs.existsSync(UI005_TEST_ROOT);
const hasKnown = fs.existsSync(`${P1_TEST_ROOT}/known-issues`);

const syntheticPcb = `(kicad_pcb (version 20241229)
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
  (net 0 "") (net 1 "A") (net 2 "B") (net 3 "ORPHAN")
  (footprint "T:R_0603" (layer "F.Cu") (at 10 10) (property "Reference" "R1") (property "Value" "10k")
    (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "A"))
    (pad "2" smd rect (at 2 0) (size 1 1) (layers "F.Cu") (net 2 "B")))
  (footprint "T:TH" (layer "F.Cu") (at 30 10) (property "Reference" "J1") (property "Value" "CONN")
    (pad "1" thru_hole circle (at 0 0) (size 1.5 1.5) (drill 0.3) (layers "*.Cu") (net 1 "A"))
    (pad "2" thru_hole circle (at 2 0) (size 1.5 1.5) (drill 0.3) (layers "*.Cu") (net 2 "B")))
  (segment (start 10 10) (end 14 10) (width 0.15) (layer "F.Cu") (net 1))
  (via (at 14 10) (size 0.5) (drill 0.35) (layers "F.Cu" "B.Cu") (net 1))
)`;
const syntheticPro = parsePro(
  JSON.stringify({
    board: {
      design_settings: {
        rules: {
          min_track_width: 0.2,
          min_via_diameter: 0.6,
          min_via_annular_width: 0.1,
          min_through_hole_diameter: 0.4,
        },
      },
    },
  })
);

describe('P1 OpenPCB Static Checks (synthetic board)', () => {
  const pcb = parsePcb(syntheticPcb);
  const res = runStaticChecks({
    project: { pcb: true, schematicRoot: null, sheetFiles: [], sheetInstanceCount: 0 } as never,
    pcb,
    pro: syntheticPro,
    mapping: {
      components: [],
      matched: 0,
      pcbOnly: 0,
      schOnly: 0,
      mismatched: 0,
      duplicates: 0,
      issues: [],
      summary: '',
    },
    pcbNetlist: buildPcbNetlist(pcb),
    schNetlist: null,
    comparison: null,
    schematics: new Map(),
  });

  it('is clearly labelled as OpenPCB static checks, not official KiCad DRC/ERC', () => {
    expect(res.source).toBe('OpenPCB Static Checks');
    expect(res.official).toBe(false);
    expect(res.summary).toContain('非 KiCad 官方 DRC/ERC');
    expect(res.summary).not.toMatch(/\bPASS\b/i);
    expect(res.summary).not.toContain('通过');
    expect(res.unavailable.join('\n')).toContain('kicad-cli');
    expect(res.unavailable.join('\n')).toContain('KiCad 官方 DRC/ERC');
    expect(res.notCovered).toEqual(CHECK_NOT_COVERED);
    expect(res.notCovered.join('\n')).toContain('ERC');
    expect(res.notCovered.join('\n')).toContain('间距');
    expect(res.rules).toHaveLength(CHECK_RULES.length);
    expect(res.rules.length).toBeGreaterThanOrEqual(20);
  });

  it('detects geometric rule violations using saved .kicad_pro settings', () => {
    const byRule = new Map<string, number>();
    for (const f of res.findings) byRule.set(f.ruleId, (byRule.get(f.ruleId) ?? 0) + 1);
    expect(byRule.get('OP-GEO-TRACK-WIDTH')).toBe(1);
    expect(byRule.get('OP-GEO-VIA-DIAMETER')).toBe(1);
    expect(byRule.get('OP-GEO-VIA-ANNULAR')).toBe(1);
    expect(byRule.get('OP-GEO-TH-DRILL')).toBeGreaterThanOrEqual(2);
    const tw = res.findings.find((f) => f.ruleId === 'OP-GEO-TRACK-WIDTH')!;
    expect(tw.severity).toBe('warning');
    expect(tw.message).toContain('0.15');
    expect(tw.message).toContain('0.2');
    expect(tw.basis).toContain('min_track_width');
    expect(tw.objects[0]).toMatchObject({ kind: 'track', net: 'A', layer: 'F.Cu' });
    const via = res.findings.find((f) => f.ruleId === 'OP-GEO-VIA-ANNULAR')!;
    expect(via.message).toContain('0.075');
  });

  it('detects missing board outline, unrouted nets, single-pin/unused nets and floating pads', () => {
    const rules = new Set(res.findings.map((f) => f.ruleId));
    expect(rules.has('OP-PCB-NO-EDGE')).toBe(true);
    expect(rules.has('OP-PCB-NET-UNROUTED')).toBe(true);
    expect(rules.has('OP-PCB-NET-NO-PADS')).toBe(true); // ORPHAN
    expect(rules.has('OP-PCB-NET-SINGLE-PIN')).toBe(false); // A has 2 pads + track; B has 2 pads but no track
    const unrouted = res.findings.filter((f) => f.ruleId === 'OP-PCB-NET-UNROUTED').map((f) => f.message);
    expect(unrouted.join('\n')).toContain('"B"');
    expect(unrouted.join('\n')).toContain('启发式');
    expect(res.findings.some((f) => f.ruleId === 'OP-PCB-MISSING-VALUE')).toBe(false);
  });

  it('reports skipped geometry rules when no design rules are available (no silent pass)', () => {
    const r2 = runStaticChecks({
      project: { pcb: true, schematicRoot: null, sheetFiles: [], sheetInstanceCount: 0 } as never,
      pcb,
      pro: null,
      mapping: { components: [], matched: 0, pcbOnly: 0, schOnly: 0, mismatched: 0, duplicates: 0, issues: [], summary: '' },
      pcbNetlist: buildPcbNetlist(pcb),
      schNetlist: null,
      comparison: null,
      schematics: new Map(),
    });
    const skipped = r2.skipped.map((s) => s.ruleId);
    expect(skipped).toContain('OP-GEO-TRACK-WIDTH');
    expect(skipped).toContain('OP-GEO-VIA-DIAMETER');
    expect(skipped).toContain('OP-GEO-VIA-ANNULAR');
    expect(skipped).toContain('OP-GEO-TH-DRILL');
    expect(skipped).toContain('OP-NETLIST-MISMATCH');
    expect(r2.findings.some((f) => f.ruleId.startsWith('OP-GEO-'))).toBe(false);
  });
});

describe.skipIf(!hasReal)('P1 OpenPCB Static Checks on real projects', () => {
  it('ecc83: clean board reports 0 errors / 0 warnings and only an honest info finding (not a PASS)', async () => {
    const { analysis: a } = await loadFixture('ecc83');
    expect(a.checks.errors).toBe(0);
    expect(a.checks.warnings).toBe(0);
    expect(a.checks.infos).toBeGreaterThanOrEqual(1);
    expect(a.checks.findings.map((f) => f.ruleId)).toEqual(['OP-PCB-NET-SINGLE-PIN']);
    expect(a.checks.summary).toContain('非 KiCad 官方 DRC/ERC');
    expect(a.checks.summary).not.toMatch(/\bPASS\b/i);
    expect(a.checks.limits.join('\n')).toContain('Edge.Cuts');
    expect(a.checks.skipped).toEqual([]);
  });

  it('complex_hierarchy: reports the repeated-sheet mapping gap; does not invent footprint mismatches', async () => {
    const { analysis: a } = await loadFixture('complex_hierarchy');
    expect(a.checks.errors).toBe(0);
    expect(a.checks.warnings).toBe(29);
    const rules = new Set(a.checks.findings.map((f) => f.ruleId));
    expect(rules.has('OP-MAP-PCB-NO-SCH')).toBe(true);
    expect(rules.has('OP-MAP-FOOTPRINT-MISMATCH')).toBe(false);
    expect(rules.has('OP-PCB-NET-UNROUTED')).toBe(false);
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-NETLIST-PARTIAL')).toBe(true);
    const c301 = a.checks.findings.find((f) => f.ruleId === 'OP-MAP-PCB-NO-SCH' && f.message.includes('C301'))!;
    expect(c301.severity).toBe('warning');
  });

  it('kit: reports the 6 pin-level netlist mismatches (P1-002 label-scope fix adds R115.2) and partial comparison; no false unrouted/footprint findings', async () => {
    const { analysis: a } = await loadFixture('kit-dev-coldfire-xilinx_5213');
    expect(a.checks.errors).toBe(0);
    expect(a.checks.warnings).toBe(6);
    const mism = a.checks.findings.filter((f) => f.ruleId === 'OP-NETLIST-MISMATCH');
    expect(mism).toHaveLength(6);
    expect(mism.map((f) => f.message).join('\n')).toContain('R104.1');
    expect(mism.map((f) => f.message).join('\n')).toContain('R115.2');
    expect(mism.every((f) => f.severity === 'warning')).toBe(true);
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-NETLIST-PARTIAL')).toBe(true);
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-MAP-FOOTPRINT-MISMATCH')).toBe(false);
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-PCB-NET-UNROUTED')).toBe(false);
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-PCB-DUP-REF')).toBe(false);
  });
});

describe.skipIf(!hasKnown)('P1 known-issues fixture checks', () => {
  it('finds the injected defects with the expected rules and severities', async () => {
    const { analysis: a } = await loadFixture('known-issues');
    const byRule = new Map<string, number>();
    for (const f of a.checks.findings) byRule.set(f.ruleId, (byRule.get(f.ruleId) ?? 0) + 1);
    expect(byRule.get('OP-PCB-DUP-REF')).toBe(1);
    expect(byRule.get('OP-MAP-SCH-NO-PCB')).toBeGreaterThanOrEqual(1);
    expect(byRule.get('OP-MAP-VALUE-MISMATCH')).toBe(1);
    expect(byRule.get('OP-MAP-FOOTPRINT-MISMATCH')).toBe(1);
    expect(byRule.get('OP-SCH-MISSING-FOOTPRINT')).toBe(1);
    expect(byRule.get('OP-PCB-NET-UNROUTED')).toBeGreaterThanOrEqual(1);
    expect(a.checks.errors).toBeGreaterThanOrEqual(2);
    expect(a.checks.warnings).toBeGreaterThanOrEqual(5);
    // errors must be the duplicate reference + schematic-only component(s)
    const errRules = new Set(a.checks.findings.filter((f) => f.severity === 'error').map((f) => f.ruleId));
    expect(errRules.has('OP-PCB-DUP-REF')).toBe(true);
    expect(errRules.has('OP-MAP-SCH-NO-PCB')).toBe(true);
    // the DNP / exclude checks still work on this fixture (nothing excluded by default)
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-PCB-NO-EDGE')).toBe(false);
  });
});
