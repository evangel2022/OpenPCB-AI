// SPDX-License-Identifier: Apache-2.0
// Real-project BOM generation + CSV export (P1-001) — OpenPCB analysis of saved KiCad data.
// Rules: data comes only from parsed project data; no manufacturer/MPN/price/stock is invented;
// missing fields stay empty and are flagged; nothing is written into the project directory.
import { naturalCompareRef } from './model';
import type { MappingResult } from './netlist';

export type BomColumnKey = 'value' | 'footprint' | 'quantity' | 'dnp' | 'excluded' | 'description' | 'datasheet' | 'category' | 'source';

export const BOM_COLUMNS: Array<{ key: BomColumnKey; label: string }> = [
  { key: 'value', label: 'Value' },
  { key: 'footprint', label: 'Footprint' },
  { key: 'quantity', label: 'Quantity' },
  { key: 'dnp', label: 'DNP' },
  { key: 'excluded', label: 'ExcludeFromBOM' },
  { key: 'description', label: 'Description' },
  { key: 'datasheet', label: 'Datasheet' },
  { key: 'category', label: 'Category' },
  { key: 'source', label: 'Source' },
];

export interface BomRow {
  key: string;
  refs: string[];
  refsLabel: string;
  value: string;
  footprint: string;
  quantity: number;
  dnp: boolean;
  excluded: boolean;
  description: string;
  datasheet: string;
  category: string;
  missing: string[];
  sources: { pcb: boolean; sch: boolean };
  /** refs in this group that have no schematic symbol / no PCB footprint (mapping gaps) */
  noSchematicRefs: string[];
  noPcbRefs: string[];
}

export interface BomBuildOptions {
  includeDnp?: boolean;
  includeExcluded?: boolean;
}

export interface BomBuild {
  /** groups after applying the include/exclude options (used for preview + export) */
  rows: BomRow[];
  /** every group regardless of options */
  allRows: BomRow[];
  componentCount: number;
  includedCount: number;
  excludedCount: number;
  dnpCount: number;
  groupCount: number;
  missingFieldCount: number;
  categories: string[];
  warnings: string[];
  source: string;
  options: Required<BomBuildOptions>;
}

const CATEGORY_BY_PREFIX: Record<string, string> = {
  R: 'Resistor',
  C: 'Capacitor',
  L: 'Inductor',
  D: 'Diode',
  LED: 'LED',
  Q: 'Transistor',
  M: 'Transistor',
  T: 'Transistor',
  U: 'IC',
  IC: 'IC',
  J: 'Connector',
  P: 'Connector',
  CN: 'Connector',
  XS: 'Connector',
  XP: 'Connector',
  Y: 'Crystal',
  X: 'Crystal',
  SW: 'Switch',
  K: 'Switch',
  TP: 'TestPoint',
  F: 'Fuse',
  H: 'Mounting',
  MH: 'Mounting',
};

/** Derived category from the reference prefix (documented as derived, not project data). */
export function deriveCategory(ref: string): { category: string; derived: true } {
  const m = /^([A-Za-z]+)/.exec(ref);
  const prefix = (m ? m[1] : '').toUpperCase();
  if (CATEGORY_BY_PREFIX[prefix]) return { category: CATEGORY_BY_PREFIX[prefix], derived: true };
  // longest-prefix fallback (e.g. "LED1" → LED)
  for (const k of Object.keys(CATEGORY_BY_PREFIX).sort((a, b) => b.length - a.length)) {
    if (prefix.startsWith(k)) return { category: CATEGORY_BY_PREFIX[k], derived: true };
  }
  return { category: 'Other', derived: true };
}

const normDesc = (s: string): string => (s ?? '').replace(/\s+/g, ' ').trim();

export function buildBom(mapping: MappingResult, options: BomBuildOptions = {}): BomBuild {
  const opts: Required<BomBuildOptions> = { includeDnp: options.includeDnp ?? true, includeExcluded: options.includeExcluded ?? false };
  const warnings: string[] = [];
  const comps = mapping.components.filter((c) => !c.ref.startsWith('('));
  const noRef = mapping.components.length - comps.length;
  if (noRef > 0) warnings.push(`有 ${noRef} 个 PCB 封装缺少位号（或无位号对象），未纳入 BOM`);
  const groups = new Map<string, BomRow>();
  const groupDescriptions = new Map<string, string>();
  for (const c of comps) {
    const dnp = !!c.dnp;
    const excluded = !c.inBom;
    const description = normDesc(String(c.properties.Description ?? ''));
    const datasheet = normDesc(String(c.properties.Datasheet ?? ''));
    const value = c.value ?? '';
    const footprint = c.footprint ?? '';
    const sv = String(c.properties.Source ?? '');
    void sv;
    const key = [value, footprint, dnp ? 'dnp' : '', excluded ? 'excl' : ''].join('\u0000');
    const { category } = deriveCategory(c.ref);
    const hasPcb = c.pcbFootprint !== '' || c.pcbValue !== '' || c.padCount > 0;
    const hasSch = c.schFootprint !== '' || c.schValue !== '' || c.pinCount > 0;
    let row = groups.get(key);
    if (!row) {
      row = {
        key,
        refs: [],
        refsLabel: '',
        value,
        footprint,
        quantity: 0,
        dnp,
        excluded,
        description,
        datasheet,
        category,
        missing: [],
        sources: { pcb: hasPcb, sch: hasSch },
        noSchematicRefs: [],
        noPcbRefs: [],
      };
      groups.set(key, row);
      groupDescriptions.set(key, description);
    } else {
      if (description && row.description && description !== row.description) {
        const w = `同组器件 Description 不一致（Value=${value || '—'} / Footprint=${footprint || '—'}）：${row.description} ≠ ${description}`;
        if (!warnings.includes(w)) warnings.push(w);
      }
      if (!row.description && description) row.description = description;
      if (!row.datasheet && datasheet) row.datasheet = datasheet;
    }
    row.refs.push(c.ref);
    row.quantity += 1;
    row.sources.pcb = row.sources.pcb || hasPcb;
    row.sources.sch = row.sources.sch || hasSch;
    if (!hasSch) row.noSchematicRefs.push(c.ref);
    if (!hasPcb) row.noPcbRefs.push(c.ref);
  }
  const allRows: BomRow[] = Array.from(groups.values()).map((r) => {
    const refs = r.refs.slice().sort(naturalCompareRef);
    const missing: string[] = [];
    if (!r.value) missing.push('missing-value');
    if (!r.footprint) missing.push('missing-footprint');
    if (r.noSchematicRefs.length) missing.push('no-schematic');
    if (r.noPcbRefs.length) missing.push('no-pcb');
    return { ...r, refs, refsLabel: refs.join(', '), missing, noSchematicRefs: r.noSchematicRefs.slice().sort(naturalCompareRef), noPcbRefs: r.noPcbRefs.slice().sort(naturalCompareRef) };
  });
  const catOrder = ['Resistor', 'Capacitor', 'Inductor', 'Diode', 'LED', 'Transistor', 'IC', 'Connector', 'Crystal', 'Switch', 'TestPoint', 'Fuse', 'Mounting', 'Other'];
  allRows.sort((a, b) => {
    const ca = catOrder.indexOf(a.category);
    const cb = catOrder.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    return a.value.localeCompare(b.value) || a.footprint.localeCompare(b.footprint) || a.refs[0].localeCompare(b.refs[0]);
  });
  const rows = allRows.filter((r) => (r.dnp ? opts.includeDnp : true) && (r.excluded ? opts.includeExcluded : true));
  const includedCount = rows.reduce((n, r) => n + r.quantity, 0);
  const excludedCount = comps.filter((c) => !c.inBom).length;
  const dnpCount = comps.filter((c) => c.dnp).length;
  const missingFieldCount = allRows.reduce((n, r) => n + r.missing.filter((m) => m === 'missing-value' || m === 'missing-footprint').length, 0);
  const categories = Array.from(new Set(allRows.map((r) => r.category))).sort((a, b) => catOrder.indexOf(a) - catOrder.indexOf(b));
  if (dnpCount > 0) warnings.push(`已识别 DNP 器件 ${dnpCount} 个（BOM 中标记 DNP）`);
  if (excludedCount > 0) warnings.push(`已识别 Exclude from BOM 器件 ${excludedCount} 个${opts.includeExcluded ? '（已包含）' : '（默认不纳入导出）'}`);
  return {
    rows,
    allRows,
    componentCount: comps.length,
    includedCount,
    excludedCount,
    dnpCount,
    groupCount: rows.length,
    missingFieldCount,
    categories,
    warnings,
    source: 'OpenPCB 解析（.kicad_pcb + .kicad_sch；无制造商/料号/价格/库存数据）',
    options: opts,
  };
}

/* --------------------------------- CSV ------------------------------------ */

export function csvEscape(v: string): string {
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function bomColumnsFor(columns?: BomColumnKey[]): BomColumnKey[] {
  const defaults = BOM_COLUMNS.map((c) => c.key);
  if (!columns || !columns.length) return defaults;
  return defaults.filter((k) => columns.includes(k));
}

/** CSV (RFC 4180 style, CRLF line endings, UTF-8 BOM for spreadsheet compatibility). */
export function bomToCsv(rows: BomRow[], columns?: BomColumnKey[]): string {
  const cols = bomColumnsFor(columns);
  const header = ['Reference', ...cols.map((k) => BOM_COLUMNS.find((c) => c.key === k)!.label)];
  const lines: string[] = [header.map(csvEscape).join(',')];
  for (const r of rows) {
    const fields: string[] = [r.refsLabel];
    for (const k of cols) {
      switch (k) {
        case 'value':
          fields.push(r.value);
          break;
        case 'footprint':
          fields.push(r.footprint);
          break;
        case 'quantity':
          fields.push(String(r.quantity));
          break;
        case 'dnp':
          fields.push(r.dnp ? 'yes' : 'no');
          break;
        case 'excluded':
          fields.push(r.excluded ? 'yes' : 'no');
          break;
        case 'description':
          fields.push(r.description);
          break;
        case 'datasheet':
          fields.push(r.datasheet);
          break;
        case 'category':
          fields.push(r.category);
          break;
        case 'source':
          fields.push([r.sources.pcb ? 'PCB' : '', r.sources.sch ? 'SCH' : ''].filter(Boolean).join('+'));
          break;
      }
    }
    lines.push(fields.map(csvEscape).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** Minimal RFC 4180 CSV parser (used by tests and export verification). */
export function parseCsv(text: string): string[][] {
  let t = text;
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    if (inQuotes) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (c === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (c === '\r' || c === '\n') {
      if (c === '\r' && t[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    field += c;
    i += 1;
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}
