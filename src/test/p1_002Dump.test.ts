// SPDX-License-Identifier: Apache-2.0
// P1-002 independent-validation dump helper (WP1 netlist / WP2 BOM).
// GATED: does nothing unless P1_002_DUMP=1, so the default `npx vitest run` stays fast/green.
// It only READS fixtures and WRITES JSON under artifacts/p1_002/independent/app-dumps/.
// App outputs are dumped here and compared, in a separate Python process, against an
// independent parser (scripts/p1_002/netlist_independent.py) — never used as ground truth there.
//
// Usage (PowerShell):
//   $env:P1_002_DUMP='1'; npx vitest run src/test/p1_002Dump.test.ts
// Optional: P1_002_DUMP_FILTER=ecc83,kit  (comma separated slugs)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { bomToCsv, buildBom, type BomBuild, type BomBuildOptions } from '../core/p1/bom';
import { loadFixture } from './p1Fixtures';

const DUMP = process.env.P1_002_DUMP === '1';
const FILTER = (process.env.P1_002_DUMP_FILTER ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const OUT_DIR = path.resolve(process.cwd(), 'artifacts/p1_002/independent/app-dumps');
const P1_002_FIXTURES = path.resolve(process.cwd(), 'artifacts/p1_002/test-projects');

interface FixtureSpec {
  slug: string;
  name: string;
  root?: string;
}

const FIXTURES: FixtureSpec[] = [
  { slug: 'ecc83', name: 'ecc83' },
  { slug: 'complex_hierarchy', name: 'complex_hierarchy' },
  { slug: 'kit-dev-coldfire-xilinx_5213', name: 'kit-dev-coldfire-xilinx_5213' },
  { slug: 'zh-cn-path', name: 'zh-中文 路径 工程' },
  { slug: 'standalone-pcb', name: 'standalone-pcb' },
  { slug: 'standalone-sch', name: 'standalone-sch' },
  { slug: 'known-issues', name: 'known-issues' },
  { slug: 'bom-special', name: 'bom-special', root: P1_002_FIXTURES },
  { slug: 'bom-large', name: 'bom-large', root: P1_002_FIXTURES },
];

const sha256 = (s: string | Buffer): string => crypto.createHash('sha256').update(s).digest('hex');

function stableNormalize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stableNormalize);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) out[k] = stableNormalize((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

function compactBom(b: BomBuild) {
  return {
    componentCount: b.componentCount,
    includedCount: b.includedCount,
    excludedCount: b.excludedCount,
    dnpCount: b.dnpCount,
    groupCount: b.groupCount,
    missingFieldCount: b.missingFieldCount,
    categories: b.categories,
    warnings: b.warnings,
    source: b.source,
    options: b.options,
    rows: b.rows,
    allRows: b.allRows,
  };
}

function bomCsvBundle(b: BomBuild) {
  const defaults = bomToCsv(b.rows);
  const all = bomToCsv(b.allRows);
  const noDnp = bomToCsv(buildBomOptionsRows(b, { includeDnp: false }).rows);
  const minimalCols = bomToCsv(b.rows, ['quantity', 'dnp']);
  const allCols = bomToCsv(b.rows, ['value', 'footprint', 'quantity', 'dnp', 'excluded', 'description', 'datasheet', 'category', 'source']);
  return {
    defaults: { csv: defaults, sha256: sha256(Buffer.from(defaults, 'utf8')), utf8Bom: defaults.charCodeAt(0) === 0xfeff, crlfCount: (defaults.match(/\r\n/g) ?? []).length, bytes: Buffer.byteLength(defaults, 'utf8') },
    allRows: { csv: all, sha256: sha256(Buffer.from(all, 'utf8')) },
    noDnp: { csv: noDnp, sha256: sha256(Buffer.from(noDnp, 'utf8')) },
    minimalCols: { csv: minimalCols, sha256: sha256(Buffer.from(minimalCols, 'utf8')) },
    allCols: { csv: allCols, sha256: sha256(Buffer.from(allCols, 'utf8')) },
  };
}

function buildBomOptionsRows(b: BomBuild, opts: BomBuildOptions): BomBuild {
  // Helper so the row set matches the option variant. `b` only carries the rows for its options.
  // We rebuild by filtering allRows with the same inclusion rules (app logic: dnp/excluded flags).
  const includeDnp = opts.includeDnp ?? true;
  const includeExcluded = opts.includeExcluded ?? false;
  const rows = b.allRows.filter((r) => (r.dnp ? includeDnp : true) && (r.excluded ? includeExcluded : true));
  return { ...b, rows };
}

/** Keep only deterministic, JSON-serialisable analysis outputs (no timings/timestamps). */
function dumpAnalysis(a: Awaited<ReturnType<typeof loadFixture>>['analysis']) {
  const pcb = a.pcb;
  return {
    projectName: a.projectName,
    pcbFile: a.pcbFile,
    proFile: a.proFile,
    schematicRoot: a.schematicRoot,
    sheetFiles: a.sheetFiles,
    pcbSummary: pcb
      ? {
          footprintCount: pcb.footprints.length,
          padCount: pcb.footprints.reduce((n, f) => n + f.pads.length, 0),
          netTableCount: pcb.nets.length,
          segmentCount: pcb.tracks.length,
          arcTrackCount: pcb.arcTracks.length,
          viaCount: pcb.vias.length,
          zoneCount: pcb.zones.length,
          zoneFillCount: pcb.zones.reduce((n, z) => n + z.fills.length, 0),
        }
      : null,
    pcbFootprints: pcb
      ? pcb.footprints.map((f) => ({
          ref: f.ref,
          value: f.value,
          libId: f.libId,
          attrs: f.attrs,
          pads: f.pads.map((p) => ({ number: p.number, type: p.type, netId: p.netId, netName: p.netName })),
        }))
      : [],
    pcbNetlist: a.pcbNetlist,
    schNetlist: a.schNetlist,
    comparison: a.comparison,
    comparisonCounts: a.comparison
      ? {
          schNets: a.comparison.schNets,
          pcbNets: a.comparison.pcbNets,
          exact: a.comparison.exact,
          subset: a.comparison.subset,
          overlap: a.comparison.overlap,
          split: a.comparison.split,
          unmatched: a.comparison.unmatched,
          pcbOnlyNets: a.comparison.pcbOnlyNets.length,
          pairs: a.comparison.pairs.length,
          mismatchedPins: a.comparison.mismatchedPins.length,
          pinsInSch: a.comparison.pinsInSch,
          pinsInPcb: a.comparison.pinsInPcb,
          pinsMapped: a.comparison.pinsMapped,
          partial: a.comparison.partial,
          partialReasons: a.comparison.partialReasons,
        }
      : null,
    mapping: {
      matched: a.mapping.matched,
      pcbOnly: a.mapping.pcbOnly,
      schOnly: a.mapping.schOnly,
      mismatched: a.mapping.mismatched,
      duplicates: a.mapping.duplicates,
      issues: a.mapping.issues,
      summary: a.mapping.summary,
      components: a.mapping.components,
    },
    bom: compactBom(a.bom),
    checks: {
      source: a.checks.source,
      official: a.checks.official,
      errors: a.checks.errors,
      warnings: a.checks.warnings,
      infos: a.checks.infos,
      rulesRun: a.checks.rulesRun,
      skipped: a.checks.skipped,
      summary: a.checks.summary,
      findings: a.checks.findings,
      countsByRule: a.checks.findings.reduce<Record<string, number>>((m, f) => {
        m[f.ruleId] = (m[f.ruleId] ?? 0) + 1;
        return m;
      }, {}),
    },
    diagnostics: a.diagnostics,
    schematics: Array.from(a.schematics.entries()).map(([file, s]) => ({
      file,
      symbolCount: s.symbols.length,
      wireCount: s.wires.length,
      busCount: s.buses.length,
      busEntryCount: s.busEntryCount,
      labelCount: s.labels.length,
      junctionCount: s.junctions.length,
      noConnectCount: s.noConnects.length,
      sheetCount: s.sheets.length,
    })),
  };
}

async function buildDump(spec: FixtureSpec) {
  const root = spec.root ?? undefined;
  const run1 = await loadFixture(spec.name, root ? { root: path.join(root, spec.name) } : {});
  const run2 = await loadFixture(spec.name, root ? { root: path.join(root, spec.name) } : {});
  const d1 = dumpAnalysis(run1.analysis);
  const d2 = dumpAnalysis(run2.analysis);
  const h1 = sha256(JSON.stringify(stableNormalize(d1)));
  const h2 = sha256(JSON.stringify(stableNormalize(d2)));
  const bomOpts = {
    includeExcluded: buildBom(run1.analysis.mapping, { includeExcluded: true }),
    excludeDnp: buildBom(run1.analysis.mapping, { includeDnp: false }),
    both: buildBom(run1.analysis.mapping, { includeDnp: false, includeExcluded: true }),
  };
  const csv = bomCsvBundle(run1.analysis.bom);
  const csvSecond = bomCsvBundle(run2.analysis.bom);
  const csvDeterminism = {
    equal: csv.defaults.sha256 === csvSecond.defaults.sha256 && csv.allRows.sha256 === csvSecond.allRows.sha256,
    defaultsSha: [csv.defaults.sha256, csvSecond.defaults.sha256],
    allRowsSha: [csv.allRows.sha256, csvSecond.allRows.sha256],
  };
  const times = [run1.analysis.timings, run2.analysis.timings];
  return {
    fixture: { slug: spec.slug, name: spec.name, root: path.join(root ?? root ?? '', ''), resolvedRoot: run1.project.root },
    generatedBy: 'src/test/p1_002Dump.test.ts (P1_002_DUMP=1)',
    determinism: {
      runCount: 2,
      equal: h1 === h2,
      hashRun1: h1,
      hashRun2: h2,
      ignoredFields: ['timings', 'analyzedAt', 'checks.checkedAt', 'checks.durationMs'],
    },
    timings: times,
    analysis: d1,
    bomVariants: {
      includeExcluded: compactBom(bomOpts.includeExcluded),
      excludeDnp: compactBom(bomOpts.excludeDnp),
      both: compactBom(bomOpts.both),
    },
    csv,
    csvDeterminism,
    csvHashes: {
      default: csv.defaults.sha256,
      allRows: csv.allRows.sha256,
      noDnp: csv.noDnp.sha256,
      allColsDefault: csv.allCols.sha256,
    },
  };
}

describe.skipIf(!DUMP)('P1-002 gated app dumps (only with P1_002_DUMP=1)', () => {
  it('dumps app analysis for real + synthetic fixtures and checks repeat consistency', async () => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const selected = FIXTURES.filter((f) => !FILTER.length || FILTER.includes(f.slug));
    const written: string[] = [];
    for (const spec of selected) {
      const fixRoot = spec.root ? path.join(spec.root, spec.name) : null;
      if (fixRoot && !fs.existsSync(fixRoot)) {
        // synthetic fixture not generated yet — skip (generated by scripts/p1_002/gen_bom_fixtures.py)
        continue;
      }
      const dump = await buildDump(spec);
      const file = path.join(OUT_DIR, `${spec.slug}.json`);
      fs.writeFileSync(file, JSON.stringify(dump, null, 1), 'utf8');
      written.push(`${spec.slug}:${dump.determinism.equal ? 'deterministic' : 'NON-DETERMINISTIC'}:${dump.determinism.hashRun1.slice(0, 12)}`);
      expect(dump.determinism.equal, `${spec.slug} repeat analysis must be deterministic (ignoring timings)`).toBe(true);
    }
    // eslint-disable-next-line no-console
    console.log(`[p1_002 dump] wrote ${written.length} dumps -> ${OUT_DIR}\n` + written.join('\n'));
    expect(written.length).toBeGreaterThan(0);
  }, 300000);
});
