// SPDX-License-Identifier: Apache-2.0
// P1-001 WP2: BOM grouping, DNP / Exclude from BOM, filters, CSV export & round-trip.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bomToCsv, buildBom, deriveCategory, parseCsv, BOM_COLUMNS, type BomRow } from '../core/p1/bom';
import type { ComponentMapping, MappingResult } from '../core/p1/netlist';
import { loadFixture, UI005_TEST_ROOT, P1_TEST_ROOT } from './p1Fixtures';

const hasReal = fs.existsSync(UI005_TEST_ROOT);
const hasKnown = fs.existsSync(`${P1_TEST_ROOT}/known-issues`);

function comp(partial: Partial<ComponentMapping> & { ref: string }): ComponentMapping {
  return {
    value: '10k',
    pcbValue: '10k',
    schValue: '10k',
    footprint: 'Resistor_SMD:R_0603',
    schFootprint: 'Resistor_SMD:R_0603',
    pcbFootprint: 'Local:R_0603',
    status: 'matched',
    issues: [],
    footprintMismatch: false,
    valueMismatch: false,
    dnp: false,
    inBom: true,
    units: [1],
    sheets: ['root.kicad_sch'],
    nets: ['N1'],
    padCount: 2,
    pinCount: 2,
    properties: {},
    ...partial,
  };
}
function mapping(comps: ComponentMapping[]): MappingResult {
  return {
    components: comps,
    matched: comps.filter((c) => c.status === 'matched').length,
    pcbOnly: comps.filter((c) => c.status === 'pcb-only').length,
    schOnly: comps.filter((c) => c.status === 'sch-only').length,
    mismatched: comps.filter((c) => c.status === 'mismatch').length,
    duplicates: comps.filter((c) => c.status === 'duplicate').length,
    issues: [],
    summary: 'test',
  };
}

describe('P1 BOM grouping & filters (synthetic)', () => {
  it('groups by Value + Footprint + DNP/Exclude state, counts quantity and keeps missing fields empty', () => {
    const m = mapping([
      comp({ ref: 'R1', value: '10k' }),
      comp({ ref: 'R2', value: '10k' }),
      comp({ ref: 'R3', value: '4.7k' }),
      comp({ ref: 'R4', value: '10k', dnp: true }),
      comp({ ref: 'R5', value: '10k', inBom: false }),
      comp({ ref: 'C1', value: '', pcbValue: '', schValue: '', footprint: 'Cap:C_0603', schFootprint: 'Cap:C_0603', pcbFootprint: 'Local:C_0603' }),
      comp({ ref: 'X1', value: '8MHz', footprint: 'Crystal:C_3225', schFootprint: 'Crystal:C_3225', pcbFootprint: '', pcbValue: '', padCount: 0 }),
    ]);
    const b = buildBom(m);
    expect(b.componentCount).toBe(7);
    expect(b.groupCount).toBe(5); // visible rows: 10k×2, 4.7k, 10k-DNP, C1 empty value, X1 (excluded R5 hidden)
    expect(b.allRows.length).toBe(6); // includes the Exclude-from-BOM group R5
    expect(b.includedCount).toBe(6); // excluded R5 not included by default; DNP R4 included & marked
    expect(b.dnpCount).toBe(1);
    expect(b.excludedCount).toBe(1);
    const g10k = b.rows.find((r) => r.value === '10k' && !r.dnp && !r.excluded)!;
    expect(g10k.refs).toEqual(['R1', 'R2']);
    expect(g10k.quantity).toBe(2);
    expect(g10k.refsLabel).toBe('R1, R2');
    expect(g10k.missing).toEqual([]);
    const gdnp = b.rows.find((r) => r.dnp)!;
    expect(gdnp.refs).toEqual(['R4']);
    expect(gdnp.missing).toEqual([]);
    expect(b.rows.some((r) => r.refs.includes('R5'))).toBe(false);
    expect(b.allRows.find((r) => r.refs.includes('R5'))!.excluded).toBe(true);
    const gc = b.rows.find((r) => r.refs.includes('C1'))!;
    expect(gc.value).toBe('');
    expect(gc.missing).toContain('missing-value');
    expect(gc.description).toBe('');
    expect(gc.datasheet).toBe('');
    // X1 only exists in the schematic in this synthetic mapping → missing no-pcb flagged
    const x1 = b.rows.find((r) => r.refs.includes('X1'))!;
    expect(x1.missing).toContain('no-pcb');
    expect(x1.noPcbRefs).toEqual(['X1']);

    // include DNP off
    const noDnp = buildBom(m, { includeDnp: false });
    expect(noDnp.rows.some((r) => r.refs.includes('R4'))).toBe(false);
    expect(noDnp.includedCount).toBe(5);
    // include Exclude on
    const withExcl = buildBom(m, { includeExcluded: true });
    expect(withExcl.rows.some((r) => r.refs.includes('R5'))).toBe(true);
    expect(withExcl.includedCount).toBe(7);
    expect(withExcl.rows.find((r) => r.refs.includes('R5'))!.excluded).toBe(true);

    // CSV column set is fixed — no fabricated Manufacturer/MPN/Price/Stock columns
    const csv = bomToCsv(b.rows);
    const header = csv.replace(/^\uFEFF/, '').split('\r\n')[0];
    expect(header).toBe('Reference,Value,Footprint,Quantity,DNP,ExcludeFromBOM,Description,Datasheet,Category,Source');
    for (const banned of ['Manufacturer', 'MPN', 'Price', 'Stock', 'Distributor']) {
      expect(header).not.toContain(banned);
    }
    expect(csv).toContain('\r\n');
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('derives categories from reference prefixes (documented as derived)', () => {
    expect(deriveCategory('R1').category).toBe('Resistor');
    expect(deriveCategory('C12').category).toBe('Capacitor');
    expect(deriveCategory('LED1').category).toBe('LED');
    expect(deriveCategory('U3').category).toBe('IC');
    expect(deriveCategory('CN1').category).toBe('Connector');
    expect(deriveCategory('X1').category).toBe('Crystal');
    expect(deriveCategory('SW1').category).toBe('Switch');
    expect(deriveCategory('TP2').category).toBe('TestPoint');
    expect(deriveCategory('ZZ9').category).toBe('Other');
    expect(deriveCategory('R1').derived).toBe(true);
  });

  it('escapes CSV fields (commas, quotes, newlines, Chinese) and round-trips through an RFC-4180 parser', () => {
    const rows: BomRow[] = [
      {
        key: 'a',
        refs: ['R1', 'R2'],
        refsLabel: 'R1, R2',
        value: '10k, 1% "precision"',
        footprint: 'Resistor_SMD:R_0603',
        quantity: 2,
        dnp: false,
        excluded: false,
        description: 'line1\nline2 中文描述',
        datasheet: 'https://example.com/a,b?x="1"',
        category: 'Resistor',
        missing: [],
        sources: { pcb: true, sch: true },
        noSchematicRefs: [],
        noPcbRefs: [],
      },
    ];
    const csv = bomToCsv(rows, ['value', 'footprint', 'quantity', 'dnp', 'excluded', 'description', 'datasheet', 'category', 'source']);
    const parsed = parseCsv(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual(['Reference', ...BOM_COLUMNS.map((c) => c.label)]);
    expect(parsed[1][0]).toBe('R1, R2');
    expect(parsed[1][1]).toBe('10k, 1% "precision"');
    expect(parsed[1][2]).toBe('Resistor_SMD:R_0603');
    expect(parsed[1][3]).toBe('2');
    expect(parsed[1][4]).toBe('no');
    expect(parsed[1][5]).toBe('no');
    expect(parsed[1][6]).toBe('line1\nline2 中文描述');
    expect(parsed[1][7]).toBe('https://example.com/a,b?x="1"');
    expect(parsed[1][9]).toBe('PCB+SCH');

    // column selection
    const csv2 = bomToCsv(rows, ['quantity', 'dnp']);
    const p2 = parseCsv(csv2);
    expect(p2[0]).toEqual(['Reference', 'Quantity', 'DNP']);
    expect(p2[1]).toEqual(['R1, R2', '2', 'no']);
  });
});

describe.skipIf(!hasReal)('P1 BOM on real projects', () => {
  it('ecc83: 15 components, grouped, sum of quantities aligns with the parsed component list, CSV parses back', async () => {
    const { analysis: a } = await loadFixture('ecc83');
    const b = buildBom(a.mapping);
    expect(b.componentCount).toBe(15);
    // ecc83 marks P5–P8 with (in_bom no): they are identified as Exclude from BOM and excluded by default.
    const excludedRefs = a.mapping.components.filter((c) => !c.inBom).map((c) => c.ref).sort();
    expect(excludedRefs).toEqual(['P5', 'P6', 'P7', 'P8']);
    expect(b.excludedCount).toBe(4);
    expect(b.includedCount).toBe(11);
    expect(b.rows.reduce((n, r) => n + r.quantity, 0)).toBe(11);
    const includedRefs = a.pcb!.footprints.map((f) => f.ref).filter((r) => !excludedRefs.includes(r)).sort();
    const refs = b.rows.flatMap((r) => r.refs).sort();
    expect(refs).toEqual(includedRefs);
    const bAll = buildBom(a.mapping, { includeExcluded: true });
    expect(bAll.includedCount).toBe(15);
    expect(bAll.rows.flatMap((r) => r.refs).sort()).toEqual(a.pcb!.footprints.map((f) => f.ref).sort());
    expect(b.missingFieldCount).toBe(0);
    for (const r of b.rows) {
      expect(r.quantity).toBe(r.refs.length);
      expect(r.value).not.toBe('');
      expect(r.footprint).not.toBe('');
      expect(typeof r.description).toBe('string');
      expect(r.sources).toEqual({ pcb: true, sch: true });
    }
    const r1 = b.rows.find((r) => r.refs.includes('R1'))!;
    const mapR1 = a.mapping.components.find((c) => c.ref === 'R1')!;
    expect(r1.value).toBe(mapR1.value);
    expect(r1.footprint).toBe(mapR1.footprint);
    expect(r1.category).toBe('Resistor');
    const csv = bomToCsv(b.rows);
    const parsed = parseCsv(csv);
    expect(parsed).toHaveLength(b.rows.length + 1);
    for (const row of parsed) expect(row).toHaveLength(10);
    expect(parsed.slice(1).reduce((n, row) => n + Number(row[3]), 0)).toBe(11);
    // every component from the parsed project appears exactly once in the CSV
    const csvRefs = parsed.slice(1).flatMap((row) => row[0].split(', ')).sort();
    expect(csvRefs).toEqual(includedRefs);
  });

  it('kit (4-layer, 160 components): all components accounted for, no fabricated missing fields, groups consistent', async () => {
    const { analysis: a } = await loadFixture('kit-dev-coldfire-xilinx_5213');
    const b = buildBom(a.mapping);
    expect(b.componentCount).toBe(160);
    expect(b.includedCount).toBe(160);
    expect(b.rows.reduce((n, r) => n + r.quantity, 0)).toBe(160);
    expect(b.groupCount).toBeLessThan(160);
    const refs = b.rows.flatMap((r) => r.refs).sort();
    expect(refs).toEqual(a.pcb!.footprints.map((f) => f.ref).sort());
    expect(b.missingFieldCount).toBe(0);
    const parsed = parseCsv(bomToCsv(b.rows));
    expect(parsed).toHaveLength(b.rows.length + 1);
    expect(parsed.slice(1).reduce((n, row) => n + Number(row[3]), 0)).toBe(160);
    expect(parsed[0]).toEqual(['Reference', 'Value', 'Footprint', 'Quantity', 'DNP', 'ExcludeFromBOM', 'Description', 'Datasheet', 'Category', 'Source']);
    // No fabricated data: every non-empty field in the CSV exists in the source component properties or derived fields.
    const allowedValues = new Set<string>();
    for (const c of a.mapping.components) {
      allowedValues.add(c.value);
      allowedValues.add(c.footprint);
      allowedValues.add(String(c.properties.Description ?? '').replace(/\s+/g, ' ').trim());
      allowedValues.add(String(c.properties.Datasheet ?? '').replace(/\s+/g, ' ').trim());
    }
    for (const row of parsed.slice(1)) {
      expect(allowedValues.has(row[1])).toBe(true);
      expect(allowedValues.has(row[2])).toBe(true);
      if (row[6]) expect(allowedValues.has(row[6])).toBe(true);
      if (row[7]) expect(allowedValues.has(row[7])).toBe(true);
    }
  });

  it('complex_hierarchy: includes PCB components without schematic matches and flags no-schematic, no fabricated fields', async () => {
    const { analysis: a } = await loadFixture('complex_hierarchy');
    const b = buildBom(a.mapping);
    expect(b.componentCount).toBe(68);
    expect(b.includedCount).toBe(68);
    expect(b.rows.reduce((n, r) => n + r.quantity, 0)).toBe(68);
    // Some PCB-only components share Value+Footprint with schematic-matched ones and are grouped
    // together; the mapping gap is preserved per reference and flagged with no-schematic.
    const noSch = b.rows.filter((r) => r.missing.includes('no-schematic'));
    expect(noSch.length).toBeGreaterThan(0);
    expect(b.rows.flatMap((r) => r.noSchematicRefs)).toHaveLength(29);
    expect(b.rows.flatMap((r) => r.noSchematicRefs)).toContain('C301');
    const c301row = b.rows.find((r) => r.refs.includes('C301'))!;
    expect(c301row.missing).toContain('no-schematic');
    expect(c301row.noSchematicRefs).toContain('C301');
    expect(c301row.sources.pcb).toBe(true);
    expect(b.rows.flatMap((r) => r.refs)).toHaveLength(68);
    expect(new Set(b.rows.flatMap((r) => r.refs)).size).toBe(68);
    expect(parseCsv(bomToCsv(b.rows))).toHaveLength(b.rows.length + 1);
  });
});

describe.skipIf(!hasKnown)('P1 known-issues fixture BOM', () => {
  it('surfaces missing PCB mapping (C2) and value mismatch (C1) without inventing data', async () => {
    const { analysis: a } = await loadFixture('known-issues');
    const b = buildBom(a.mapping);
    const c2 = b.rows.find((r) => r.refs.includes('C2'));
    expect(c2).toBeTruthy();
    expect(c2!.missing).toContain('no-pcb');
    expect(c2!.sources.sch).toBe(true);
    expect(c2!.sources.pcb).toBe(false);
    // value comes from the PCB value for C1 (22uF) although the schematic says 10uF; checks flag the mismatch.
    const c1 = b.rows.find((r) => r.refs.includes('C1'));
    expect(c1!.value).toBe('22uF');
    expect(a.checks.findings.some((f) => f.ruleId === 'OP-MAP-VALUE-MISMATCH')).toBe(true);
  });
});
