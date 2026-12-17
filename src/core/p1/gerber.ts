// SPDX-License-Identifier: Apache-2.0
// OpenPCB Preview — Gerber (RS-274X) + Excellon drill exporter for P1-001.
//
// PURE module: reads only the PcbData produced by model.ts parsePcb(); no filesystem, no Tauri, no DOM.
//
// IMPORTANT LABELLING: this is "OpenPCB Preview" output written by OpenPCB's own exporter. It is NOT
// KiCad's official Gerber/Excellon output and it is NOT manufacturing-certified; it has not been
// verified by an independent CAM sign-off tool. Every file and the manifest.json say so. The built-in
// validator (gerberVerify.ts) is an independent structural parser of the emitted text, not a CAM sign-off.
//
// Coordinate convention: Gerber/Excellon Y = -pcbY (KiCad plotting convention: board top = small pcb Y
// becomes high Gerber Y). Gerber uses FSLAX46Y46 + MOMM (integer units of 1e-6 mm, leading zeros
// omitted, absolute); Excellon uses decimal millimetres with METRIC,TZ. All units are millimetres.
//
// Layer/file naming: <jobName>-<layer with dots/punctuation replaced by '_'>.gbr, e.g.
//   openpcb-preview-F_Cu.gbr, openpcb-preview-In1_Cu.gbr, openpcb-preview-F_Mask.gbr,
//   openpcb-preview-F_SilkS.gbr, openpcb-preview-Edge_Cuts.gbr;
// drill: <jobName>-PTH.drl and <jobName>-NPTH.drl; manifest: manifest.json.
//
// Emission summary:
//   Copper layer : tracks -> G01 draws with C apertures; arc tracks -> G75/G02/G03 arcs (collinear arcs
//                  fall back to a straight draw, degenerate/full-circle arcs are skipped with warnings);
//                  vias -> circle flash on every spanned copper layer; pads on the layer:
//                    circle -> C flash; rect at 0/90/180/270 -> R flash (w/h swapped for odd quarter turns);
//                    rect at arbitrary rotation, roundrect, oval (obround) -> G36/G37 polygon region;
//                    trapezoid/custom/unknown -> bounding-box region + warning; saved zone fills -> regions.
//   Mask layer   : pad openings only, shape expanded by maskExpansionMm (default 0.05); TH/NPTH pads both
//                  sides, SMD pads on their side; vias are tented (no openings); same shape logic.
//   Silk layer   : lines/polylines/arcs stroked with C apertures (width min 0.12 mm), filled circles as C
//                  flashes, unfilled circles as two 180-degree arcs, filled polygons as regions.
//                  Silkscreen TEXT IS NOT EXPORTED (no font is fabricated) and is counted in warnings.
//   Edge.Cuts    : outline graphics with fixed 0.1 mm stroke; region/flash for filled shapes.
//   Drill        : PTH = vias + thru_hole pads; NPTH = np_thru_hole pads; tool diameters sorted ascending,
//                  hits grouped by tool, decimal mm coordinates, Y = -pcbY. Empty files are still valid.
//   manifest.json: preview notice, layers, drills, stats, warnings, limitations, generatedAt.
//
// `PcbData.copperLayers` is used when populated. NOTE: model.ts currently parses KiCad 9 layer table
// entries (`(0 "F.Cu" signal "top_cu")`) incorrectly, yielding copperLayers=[] for the UI-005 demo
// fixtures; this exporter therefore falls back to inferring the copper stack from objects present in
// the board (tracks, arc tracks, vias, zones/fills, pads' *.Cu, graphics, footprint sides), ordered
// F.Cu, In1.Cu..InN.Cu, B.Cu. Inner layers with no objects at all cannot be recovered from PcbData.
//
// Known limitations (also written into manifest.limitations):
//   - Preview only, not manufacturing-certified, no CAM sign-off, no DRC/DFM.
//   - Silk text omitted; KiCad 9 Reference/Value footprint property texts are not in PcbData.graphics at
//     all, so they are neither exported nor counted as omitted silk text.
//   - Vias tented; mask expansion is an explicit assumption; pads without *.Mask/side-mask layers are
//     not opened.
//   - Zones use saved filled polygons only (no refill); emitted as dark LPD regions, no hole/polarity
//     reconstruction; a fill polygon is emitted as-is.
//   - Trapezoid/custom pads fall back to their bounding rectangle (w/h); oval drills are a single max
//     round diameter (model limitation).
//   - Copper text is omitted by default; copperText:true renders it with a built-in approximate
//     single-stroke font (not KiCad's font). includeSilkscreenText is accepted but silk text is never
//     exported (the option only changes the warning text).
//   - Arc tracks/silk arcs are native G75/G02/G03 arcs (no polyline approximation).
//
// Performance: linear single pass over the model; ~2.9k tracks / 50k zone-fill points export in well
// under 2 s. No O(n^2) loops.

import type { PcbData, PcbGraphic, PcbPad, PcbVia } from './model';
import { rotatePoint } from './sexpr';
import { analyzeExcellon, validateGerber } from './gerberVerify';
import type { GerberBounds, ExcellonAnalysis } from './gerberVerify';

/* --------------------------------- public API -------------------------------- */

export interface GerberExportOptions {
  /**
   * Layers to export, in any order (output follows the canonical layer order).
   * Default: all available: every copper layer (F.Cu, In*.Cu, B.Cu), F.Mask, B.Mask, F.SilkS,
   * B.SilkS, Edge.Cuts and drill. 'drill' selects both PTH and NPTH files; 'drill PTH' / 'drill NPTH'
   * select a single drill file. Unknown names are ignored with a warning.
   */
  layers?: string[];
  /** File prefix; default 'openpcb-preview'. Sanitised to [A-Za-z0-9._-]. */
  jobName?: string;
  /**
   * Accepted for API compatibility. OpenPCB Preview never exports silkscreen text (no font is
   * fabricated); setting this true only changes the omission warning to say it was requested.
   */
  includeSilkscreenText?: boolean;
  /** Solder-mask opening expansion around pad shapes in mm; default 0.05. Vias remain tented. */
  maskExpansionMm?: number;
  /** Optional copper-layer text export using OpenPCB's built-in approximate stroke font (default false). */
  copperText?: boolean;
  /** Fixed manifest generatedAt (ISO-8601) for deterministic output; default new Date().toISOString(). */
  generatedAt?: string;
}

export interface GerberLayerInfo {
  layer: string;
  file: string;
  kind: 'copper' | 'mask' | 'silk' | 'outline' | 'drill';
  description: string;
  itemCount: number;
}

export interface GerberFile {
  name: string;
  content: string;
  kind: 'gerber' | 'excellon' | 'manifest';
  layer: string | null;
  bytes: number;
}

export interface GerberExportResult {
  jobName: string;
  files: GerberFile[];
  layers: GerberLayerInfo[];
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
  warnings: string[];
  certified: false;
  notice: string;
  validation: ExportValidation;
}

export interface ExportValidation {
  ok: boolean;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
  issues: string[];
}

/** The mandatory preview labelling. Used verbatim in manifest.json and (ASCII form) in Gerber comments. */
export const PREVIEW_NOTICE =
  'OpenPCB Preview Gerber — not manufacturing-certified, not verified by a CAM sign-off tool.';
export const PREVIEW_LAYER_DESCRIPTION = 'OpenPCB Preview Gerber/Excellon';
export const DEFAULT_JOB_NAME = 'openpcb-preview';
export const DEFAULT_MASK_EXPANSION_MM = 0.05;
export const OUTLINE_STROKE_MM = 0.1;
export const MIN_SILK_STROKE_MM = 0.12;

/** Mantissa/exponent precision of the Gerber coordinate format FSLAX46Y46 (1e-6 mm units). */
const SCALE = 1e6;

const LIMITATIONS: string[] = [
  'OpenPCB Preview output only: not manufacturing-certified and not verified by an independent CAM sign-off tool.',
  'Silkscreen text is not exported (no font is fabricated); text graphics present in PcbData on selected silk layers are counted in warnings.',
  'KiCad 9 footprint Reference/Value texts are stored as footprint properties and are not part of PcbData.graphics, so they are neither exported nor counted as omitted silkscreen text.',
  'Vias are solder-mask tented: no solder-mask openings are generated for vias.',
  'Mask openings expand pad shapes by maskExpansionMm (default 0.05 mm); only pads whose layers include *.Mask or the side mask layer are opened.',
  'Zone copper uses saved filled polygons only (no refill) and is emitted as dark LPD regions without hole/polarity reconstruction.',
  'Arcs are native G75/G02/G03 arcs; collinear arcs fall back to straight line segments and degenerate/full-circle arcs are skipped (warnings).',
  'Trapezoid/custom/unknown pad shapes are approximated by their bounding rectangle (warnings).',
  'Drill holes use the drill diameter stored by model.ts; oval drills are represented by a single (max) round diameter.',
  'Copper-layer text is omitted by default; copperText:true uses a built-in approximate single-stroke font, not KiCad\'s font.',
  'includeSilkscreenText is accepted but silkscreen text is never exported; the option only changes the warning wording.',
  'When PcbData.copperLayers is empty (KiCad 9 files, model.ts layer-table parse gap), the copper stack is inferred from objects present; empty inner layers cannot be recovered.',
  'Outline bounds are reported for the plotted Edge.Cuts centreline; stroke width is not included. No DRC, connectivity, impedance or manufacturability checks are performed.',
];

/* --------------------------------- geometry types ---------------------------- */

type Point = [number, number];
type TextGraphic = Extract<PcbGraphic, { kind: 'text' }>;
type PadGeometry =
  | { kind: 'circle'; diameter: number }
  | { kind: 'rect'; w: number; h: number }
  | { kind: 'region'; points: Point[] }
  | { kind: 'skip' };

interface PrimitiveCounts {
  draws: number;
  flashes: number;
  regions: number;
}

interface PlannedLayer {
  key: string;
  layer: string;
  file: string;
  kind: 'copper' | 'mask' | 'silk' | 'outline' | 'drill';
  drillKind?: 'PTH' | 'NPTH';
  selectToken: string;
  info: GerberLayerInfo;
}

interface DrillHit {
  x: number;
  y: number;
  diameter: number;
}

interface DrillGroup {
  diameter: number;
  hits: DrillHit[];
}

interface DrillPlan {
  pth: DrillHit[];
  npth: DrillHit[];
  pthVias: number;
  pthPads: number;
  npthPads: number;
  missingThroughDrill: number;
  missingNpthDrill: number;
}

interface Diagnostics {
  badTracks: number;
  badArcTracks: number;
  badVias: number;
  arcSkipped: number;
  arcAsLine: number;
  badFills: number;
  badPolygons: number;
  badCircles: number;
  zeroSegments: number;
  textItems: number;
  textSegments: number;
  textFallbackChars: number;
}

/* --------------------------------- small utils -------------------------------- */

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function r4(v: number): number {
  return Math.round(v * 1e4) / 1e4;
}

function toG(p: Point): Point {
  return [p[0], -p[1]];
}

function sanitizeJobName(name: string | undefined): string {
  const s = String(name ?? '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._-]+/, '')
    .replace(/[._-]+$/, '');
  return s || DEFAULT_JOB_NAME;
}

function fileToken(layer: string): string {
  return layer.replace(/[^A-Za-z0-9]+/g, '_') || 'layer';
}

function trimZeros(s: string): string {
  if (!s.includes('.')) return s;
  const t = s.replace(/0+$/, '');
  return t.endsWith('.') ? t.slice(0, -1) : t;
}

/** Aperture parameter format: up to 6 decimals, trailing zeros trimmed, at least 3 decimals (0.250). */
function fmtAperture(v: number): string {
  let s = trimZeros(v.toFixed(6));
  if (s === '' || s === '-0') s = '0';
  if (!s.includes('.')) {
    s += '.000';
  } else {
    const frac = s.split('.')[1] ?? '';
    if (frac.length < 3) s += '0'.repeat(3 - frac.length);
  }
  return s;
}

/** Excellon decimal millimetre format (up to 4 decimals, trailing zeros trimmed, no negative zero). */
function fmtMm(v: number, digits = 4): string {
  const f = 10 ** digits;
  let n = Math.round(v * f) / f;
  if (Object.is(n, -0)) n = 0;
  const s = trimZeros(n.toFixed(digits));
  return s === '' || s === '-0' ? '0' : s;
}

/**
 * Excellon tool diameters are decimal numbers and must carry an explicit decimal point (`T2C1.0`,
 * not `T2C1`). Some independent Excellon parsers — gerbonara 1.6.3 among them — key their number
 * format off the KiCad-style `;FORMAT={-:-/.../decimal}` comment, leaving `number_format=(None,None)`;
 * their tool-definition path then fails on an integer-valued diameter without a '.' (P1-002 WP3 bug).
 * Keep 4 fractional digits (the exporter's 1e-4 mm resolution) so no diameter precision is lost.
 */
function fmtToolDiameter(v: number): string {
  const s = fmtMm(v, 4);
  return s.includes('.') ? s : `${s}.0`;
}

/**
 * Excellon coordinates use decimal notation (`;FORMAT={-:-/.../decimal}`), so an integer-valued
 * millimetre coordinate must still carry a decimal point (`X103.0`, not `X103`). gerbonara 1.6.3
 * rejects a bare integer in a decimal-formatted file with number_format=(None,None) (P1-002 WP3 bug:
 * kit-PTH hits at X103Y-95, X127Y-76, X95Y-77). 4 fractional digits match the exporter's resolution.
 */
function fmtExcellonCoord(v: number): string {
  const s = fmtMm(v, 4);
  return s.includes('.') ? s : `${s}.0`;
}

function utf8Bytes(s: string): number {
  let bytes = 0;
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

/* ------------------------------ layer resolution ------------------------------ */

function copperRank(layer: string): number {
  if (layer === 'F.Cu') return 0;
  if (layer === 'B.Cu') return 1_000_000;
  const m = /^In(\d+)\.Cu$/.exec(layer);
  if (m) return Number(m[1]);
  return 500_000;
}

/**
 * Resolve the copper stack. Uses pcb.copperLayers when it is populated and valid; otherwise (or in
 * addition) infers layers from every object that references a *.Cu layer. Ordered F.Cu, In1..InN, B.Cu.
 */
export function resolveCopperLayers(pcb: PcbData): string[] {
  const found = new Set<string>();
  const add = (l: string | null | undefined): void => {
    if (l && /\.Cu$/.test(l)) found.add(l);
  };
  for (const l of pcb.copperLayers ?? []) add(l);
  for (const t of pcb.tracks) add(t.layer);
  for (const a of pcb.arcTracks) add(a.layer);
  for (const v of pcb.vias) for (const l of v.layers) add(l);
  for (const z of pcb.zones) {
    add(z.layer);
    for (const f of z.fills) add(f.layer);
  }
  for (const g of pcb.graphics) add(g.layer);
  for (const fp of pcb.footprints) {
    add(fp.layer);
    for (const g of fp.graphics) add(g.layer);
    for (const p of fp.pads) {
      for (const l of p.layers) {
        if (l === '*.Cu') {
          add('F.Cu');
          add('B.Cu');
        } else {
          add(l);
        }
      }
    }
  }
  return [...found].sort((a, b) => copperRank(a) - copperRank(b) || a.localeCompare(b));
}

/** Copper layers a via is drawn on: every copper layer between its outermost listed layers. */
function viaCopperLayers(via: PcbVia, copper: string[]): string[] {
  if (copper.length === 0) return [];
  const idx: number[] = [];
  for (const l of via.layers ?? []) {
    const i = copper.indexOf(l);
    if (i >= 0) idx.push(i);
  }
  if (idx.length === 0) {
    // Empty / unknown layer span: F.Cu and B.Cu only (not inner layers).
    if (copper.length === 1) return [copper[0]];
    return [copper[0], copper[copper.length - 1]];
  }
  const a = Math.min(...idx);
  const b = Math.max(...idx);
  return copper.slice(a, b + 1);
}

function footprintSide(fpLayer: string): 'F' | 'B' {
  return /^B\./i.test(fpLayer) ? 'B' : 'F';
}

function padOnCopperLayer(pad: PcbPad, layer: string, fpLayer: string): boolean {
  // NPTH pads are holes, not copper.
  if (pad.type === 'np_thru_hole') return false;
  const layers = pad.layers ?? [];
  if (layers.length === 0) {
    if (pad.type === 'smd') return layer === `${footprintSide(fpLayer)}.Cu`;
    return true; // thru_hole / connect without layer hints: all copper
  }
  if (layers.includes('*.Cu')) return true;
  return layers.includes(layer);
}

function padOnMaskLayer(pad: PcbPad, side: 'F' | 'B', fpLayer: string): boolean {
  const maskLayer = `${side}.Mask`;
  const layers = pad.layers ?? [];
  if (layers.length === 0) {
    if (pad.type === 'smd') return side === footprintSide(fpLayer);
    return true; // thru_hole / np_thru_hole / connect on both sides
  }
  return layers.includes('*.Mask') || layers.includes(maskLayer);
}

/* -------------------------------- pad geometry -------------------------------- */

const SUPPORTED_PAD_SHAPES = new Set(['circle', 'rect', 'roundrect', 'oval', 'obround']);

function nearestQuarterTurn(rot: number): number | null {
  const norm = ((rot % 360) + 360) % 360;
  const q = Math.round(norm / 90);
  if (Math.abs(norm - q * 90) < 1e-6) return q % 4;
  return null;
}

function transformPolygon(local: Point[], cx: number, cy: number, rotDeg: number): Point[] {
  return local.map(([x, y]) => {
    const [rx, ry] = rotatePoint(x, y, rotDeg);
    return [cx + rx, cy + ry] as Point;
  });
}

function roundedRectPolygon(cx: number, cy: number, rot: number, w: number, h: number, radius: number, steps: number): Point[] {
  const hw = w / 2;
  const hh = h / 2;
  const r = clamp(radius, 0, Math.min(hw, hh));
  if (!(r > 1e-9)) {
    return transformPolygon(
      [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ],
      cx,
      cy,
      rot,
    );
  }
  const local: Point[] = [];
  const corners: Array<[number, number, number]> = [
    [hw - r, hh - r, 0],
    [-hw + r, hh - r, 90],
    [-hw + r, -hh + r, 180],
    [hw - r, -hh + r, 270],
  ];
  for (const [ox, oy, a0] of corners) {
    for (let k = 0; k <= steps; k += 1) {
      const a = ((a0 + (90 * k) / steps) * Math.PI) / 180;
      local.push([ox + r * Math.cos(a), oy + r * Math.sin(a)]);
    }
  }
  return transformPolygon(local, cx, cy, rot);
}

function obroundPolygon(cx: number, cy: number, rot: number, w: number, h: number, steps: number): Point[] {
  const r = Math.min(w, h) / 2;
  const local: Point[] = [];
  if (w > h) {
    const d = w / 2 - r;
    for (let k = 0; k <= steps; k += 1) {
      const a = -Math.PI / 2 + (Math.PI * k) / steps;
      local.push([d + r * Math.cos(a), r * Math.sin(a)]);
    }
    for (let k = 0; k <= steps; k += 1) {
      const a = Math.PI / 2 + (Math.PI * k) / steps;
      local.push([-d + r * Math.cos(a), r * Math.sin(a)]);
    }
  } else {
    const d = h / 2 - r;
    for (let k = 0; k <= steps; k += 1) {
      const a = (Math.PI * k) / steps;
      local.push([r * Math.cos(a), d + r * Math.sin(a)]);
    }
    for (let k = 0; k <= steps; k += 1) {
      const a = Math.PI + (Math.PI * k) / steps;
      local.push([r * Math.cos(a), -d + r * Math.sin(a)]);
    }
  }
  return transformPolygon(local, cx, cy, rot);
}

/**
 * Build the copper/mask geometry of one pad. `expansion` grows the shape outwards by that many mm
 * (mask expansion; 0 for copper). Returns circle/rect flash geometry or a polygon region.
 */
function padGeometry(pad: PcbPad, expansion: number): PadGeometry {
  const shape = (pad.shape || '').toLowerCase();
  const W = pad.w + 2 * expansion;
  const H = pad.h + 2 * expansion;
  if (!Number.isFinite(W) || !Number.isFinite(H) || !(W > 0) || !(H > 0)) return { kind: 'skip' };
  const rot = Number.isFinite(pad.rot) ? pad.rot : 0;

  if (shape === 'circle') {
    const d = Math.min(pad.w, pad.h) + 2 * expansion;
    if (!(d > 0)) return { kind: 'skip' };
    return { kind: 'circle', diameter: d };
  }
  if (shape === 'rect') {
    const q = nearestQuarterTurn(rot);
    if (q !== null) {
      const odd = q % 2 === 1;
      return { kind: 'rect', w: odd ? H : W, h: odd ? W : H };
    }
    const local: Point[] = [
      [-W / 2, -H / 2],
      [W / 2, -H / 2],
      [W / 2, H / 2],
      [-W / 2, H / 2],
    ];
    return { kind: 'region', points: transformPolygon(local, pad.x, pad.y, rot) };
  }
  if (shape === 'roundrect') {
    const rratio = clamp(pad.roundrectRratio ?? 0.25, 0, 0.5);
    const radius = clamp(rratio * Math.min(pad.w, pad.h) + expansion, 0, Math.min(W, H) / 2);
    return { kind: 'region', points: roundedRectPolygon(pad.x, pad.y, rot, W, H, radius, 4) };
  }
  if (shape === 'oval' || shape === 'obround') {
    if (Math.abs(W - H) < 1e-9) return { kind: 'circle', diameter: W };
    return { kind: 'region', points: obroundPolygon(pad.x, pad.y, rot, W, H, 8) };
  }
  // trapezoid / custom / chamfered / anything else: bounding rectangle fallback (+ warning).
  const local: Point[] = [
    [-W / 2, -H / 2],
    [W / 2, -H / 2],
    [W / 2, H / 2],
    [-W / 2, H / 2],
  ];
  return { kind: 'region', points: transformPolygon(local, pad.x, pad.y, rot) };
}

/* ------------------------------ graphics helpers ------------------------------ */

function dedupeConsecutive(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - p[0]) < 1e-9 && Math.abs(last[1] - p[1]) < 1e-9) continue;
    out.push([p[0], p[1]]);
  }
  return out;
}

/** Region contour: remove consecutive duplicates and a repeated closing point; needs >= 3 points. */
function polygonPoints(points: Point[]): Point[] {
  const out = dedupeConsecutive(points);
  while (out.length > 1) {
    const a = out[0];
    const b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) out.pop();
    else break;
  }
  return out.length >= 3 ? out : [];
}

/** Stroke segments of an open/closed polyline (after removing consecutive duplicates). */
function strokeSegments(points: Point[], closed: boolean): Array<[Point, Point]> {
  const pts = dedupeConsecutive(points);
  const segs: Array<[Point, Point]> = [];
  for (let i = 0; i + 1 < pts.length; i += 1) {
    if (dist(pts[i], pts[i + 1]) > 1e-9) segs.push([pts[i], pts[i + 1]]);
  }
  if (closed && pts.length >= 2 && dist(pts[pts.length - 1], pts[0]) > 1e-9) {
    segs.push([pts[pts.length - 1], pts[0]]);
  }
  return segs;
}

/** Classification shared by emission and model-based counting: 'skip' if degenerate/full-circle. */
function classifyArcPcb(start: Point, mid: Point, end: Point): 'arc' | 'line' | 'skip' {
  if (dist(start, end) < 1e-6) return 'skip';
  if (dist(start, mid) < 1e-6 || dist(mid, end) < 1e-6) return 'line';
  const cross = (mid[0] - start[0]) * (end[1] - start[1]) - (mid[1] - start[1]) * (end[0] - start[0]);
  if (Math.abs(cross) < 1e-9) return 'line';
  return 'arc';
}

interface ArcSolution {
  cx: number;
  cy: number;
  ccw: boolean;
}

/** Circumcentre and direction for an arc given start, mid, end in Gerber space (Y up). */
function solveArc(start: Point, mid: Point, end: Point): ArcSolution | null {
  const ax = start[0];
  const ay = start[1];
  const bx = mid[0];
  const by = mid[1];
  const cx = end[0];
  const cy = end[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  // Traversal direction: the triangle (start, mid, end) is positively oriented (CCW) exactly when the
  // arc start -> mid -> end runs counter-clockwise. Using (mid-start)x(end-start) is correct for both
  // minor and major arcs (unlike (mid-centre)x(end-centre), which fails when mid->end spans > 180 deg).
  const cross = (mid[0] - start[0]) * (end[1] - start[1]) - (mid[1] - start[1]) * (end[0] - start[0]);
  return { cx: ux, cy: uy, ccw: cross > 0 };
}

/* ------------------------------ copper text font ------------------------------ */

// Compact built-in single-stroke font on a 4x6 grid (x: 0..4, y: 0..6, baseline y=0). Approximate.
const FONT_STROKES: Record<string, string> = {
  A: '0,0 0,4 2,6 4,4 4,0|0,3 4,3',
  B: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|0,3 3,3 4,2 4,1 3,0 0,0',
  C: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1',
  D: '0,0 0,6 2,6 4,4 4,2 2,0 0,0',
  E: '4,6 0,6 0,0 4,0|0,3 3,3',
  F: '4,6 0,6 0,0|0,3 3,3',
  G: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2,3',
  H: '0,0 0,6|4,0 4,6|0,3 4,3',
  I: '1,0 3,0|2,0 2,6|1,6 3,6',
  J: '4,6 4,1 3,0 1,0 0,1',
  K: '0,0 0,6|4,6 0,3|1,4 4,0',
  L: '0,6 0,0 4,0',
  M: '0,0 0,6 2,3 4,6 4,0',
  N: '0,0 0,6 4,0 4,6',
  O: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0',
  P: '0,0 0,6 3,6 4,5 4,4 3,3 0,3',
  Q: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0|2,2 4,0',
  R: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|2,3 4,0',
  S: '4,5 3,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 1,0 0,1',
  T: '0,6 4,6|2,6 2,0',
  U: '0,6 0,1 1,0 3,0 4,1 4,6',
  V: '0,6 2,0 4,6',
  W: '0,6 1,0 2,3 3,0 4,6',
  X: '0,0 4,6|0,6 4,0',
  Y: '0,6 2,3 4,6|2,3 2,0',
  Z: '0,6 4,6 0,0 4,0',
  '0': '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0',
  '1': '1,5 2,6 2,0|1,0 3,0',
  '2': '0,5 1,6 3,6 4,5 4,3 0,0 4,0',
  '3': '0,5 1,6 3,6 4,5 4,4 3,3 2,3|3,3 4,2 4,1 3,0 1,0 0,1',
  '4': '3,0 3,6 0,2 4,2',
  '5': '4,6 0,6 0,3 3,3 4,2 4,1 3,0 1,0 0,1',
  '6': '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2 3,3 0,3',
  '7': '0,6 4,6 1,0',
  '8': '1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3 1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3',
  '9': '0,1 1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,4 1,3 4,3',
  ' ': '',
  '.': '1.8,0.2 2.2,0.2',
  ',': '2.2,0.8 1.8,0',
  '-': '0.8,3 3.2,3',
  _: '0,0 4,0',
  ':': '1.8,1.2 2.2,1.2|1.8,4 2.2,4',
  '/': '0,0 4,6',
  '\\': '0,6 4,0',
  '+': '0.8,3 3.2,3|2,1.8 2,4.2',
  '=': '0.8,2.2 3.2,2.2|0.8,3.8 3.2,3.8',
  '(': '2.8,6 1.6,4.5 1.6,1.5 2.8,0',
  ')': '1.2,6 2.4,4.5 2.4,1.5 1.2,0',
  '#': '1.2,0 1.6,6|2.8,0 3.2,6|0.6,2 3.6,2|0.6,4 3.6,4',
  '!': '2,6 2,2|1.8,0.2 2.2,0.2',
  '?': '0,5 1,6 3,6 4,5 4,4 2,2.5 2,1.5|1.8,0.2 2.2,0.2',
};

const glyphCache = new Map<string, Array<Array<[number, number]>>>();

function glyphStrokes(ch: string): Array<Array<[number, number]>> {
  const cached = glyphCache.get(ch);
  if (cached) return cached;
  const src = FONT_STROKES[ch] ?? FONT_STROKES['?'];
  const strokes = src
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.split(/\s+/).map((pair) => pair.split(',').map(Number) as [number, number]));
  glyphCache.set(ch, strokes);
  return strokes;
}

function textStrokeWidth(size: number): number {
  const s = Number.isFinite(size) && size > 0 ? size : 1;
  return Math.max(MIN_SILK_STROKE_MM, 0.15 * s);
}

interface TextLayout {
  segments: Array<{ a: Point; b: Point }>;
  fallbackChars: number;
}

/**
 * Lay out copper-layer text in Gerber space (Y up) as stroke segments. The anchor is the text block
 * centre (KiCad's default justification); glyphs are uppercase approximations from the built-in font;
 * line spacing is 8/6 of the text size. This is an approximation, never used for silkscreen.
 */
function layoutStrokeText(text: string, x: number, y: number, size: number): TextLayout {
  const segments: Array<{ a: Point; b: Point }> = [];
  let fallbackChars = 0;
  const safeSize = Number.isFinite(size) && size > 0 ? size : 1;
  const s = safeSize / 6;
  const advance = 5.5 * s;
  const lineHeight = 8 * s;
  const lines = String(text ?? '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { segments, fallbackChars };
  const blockH = 6 * s + (lines.length - 1) * lineHeight;
  const cx = x;
  const cy = -y;
  const top = cy + blockH / 2;
  for (let li = 0; li < lines.length; li += 1) {
    const chars = Array.from(lines[li]);
    const lineW = chars.length * advance - 1.5 * s;
    const startX = cx - lineW / 2;
    const baseline = top - 6 * s - li * lineHeight;
    for (let ci = 0; ci < chars.length; ci += 1) {
      let ch = chars[ci].toUpperCase();
      if (ch === ' ') continue;
      if (!(ch in FONT_STROKES)) {
        fallbackChars += 1;
        ch = '?';
      }
      const ox = startX + ci * advance;
      for (const stroke of glyphStrokes(ch)) {
        for (let k = 0; k + 1 < stroke.length; k += 1) {
          const a: Point = [ox + stroke[k][0] * s, baseline + stroke[k][1] * s];
          const b: Point = [ox + stroke[k + 1][0] * s, baseline + stroke[k + 1][1] * s];
          if (dist(a, b) < 1e-9) continue;
          segments.push({ a, b });
        }
      }
    }
  }
  return { segments, fallbackChars };
}

function copperTextGraphics(pcb: PcbData, layer: string): TextGraphic[] {
  const out: TextGraphic[] = [];
  for (const g of pcb.graphics) {
    if (g.kind === 'text' && g.layer === layer) out.push(g);
  }
  for (const fp of pcb.footprints) {
    for (const g of fp.graphics) {
      if (g.kind === 'text' && g.layer === layer) out.push(g);
    }
  }
  return out;
}

/* ------------------------------ model-based counts ---------------------------- */
// These counters independently mirror the documented emission rules from PcbData. They are used for
// layer itemCount values and for the cross-checks against the parsed Gerber statistics.

function copperExpected(pcb: PcbData, copper: string[], layer: string, copperText: boolean): PrimitiveCounts {
  let draws = 0;
  let flashes = 0;
  let regions = 0;
  for (const t of pcb.tracks) {
    if (t.layer !== layer || !(t.width > 0)) continue;
    if (dist([t.x1, t.y1], [t.x2, t.y2]) < 1e-9) flashes += 1; // zero-length track -> round dot flash
    else draws += 1;
  }
  for (const a of pcb.arcTracks) {
    if (a.layer !== layer || !(a.width > 0)) continue;
    if (classifyArcPcb(a.start, a.mid, a.end) !== 'skip') draws += 1;
  }
  for (const v of pcb.vias) {
    if (!viaCopperLayers(v, copper).includes(layer)) continue;
    if (v.size > 0) flashes += 1;
  }
  for (const fp of pcb.footprints) {
    for (const p of fp.pads) {
      if (!padOnCopperLayer(p, layer, fp.layer)) continue;
      const g = padGeometry(p, 0);
      if (g.kind === 'circle' || g.kind === 'rect') flashes += 1;
      else if (g.kind === 'region') regions += 1;
    }
  }
  for (const z of pcb.zones) {
    for (const f of z.fills) {
      if (f.layer === layer && polygonPoints(f.points).length > 0) regions += 1;
    }
  }
  if (copperText) {
    for (const t of copperTextGraphics(pcb, layer)) {
      draws += layoutStrokeText(t.text, t.x, t.y, t.size).segments.length;
    }
  }
  return { draws, flashes, regions };
}

function maskExpected(pcb: PcbData, side: 'F' | 'B', expansion: number): PrimitiveCounts {
  let flashes = 0;
  let regions = 0;
  for (const fp of pcb.footprints) {
    for (const p of fp.pads) {
      if (!padOnMaskLayer(p, side, fp.layer)) continue;
      const g = padGeometry(p, expansion);
      if (g.kind === 'circle' || g.kind === 'rect') flashes += 1;
      else if (g.kind === 'region') regions += 1;
    }
  }
  return { draws: 0, flashes, regions };
}

function silkGraphics(pcb: PcbData, layer: string): PcbGraphic[] {
  const out: PcbGraphic[] = [];
  for (const fp of pcb.footprints) {
    for (const g of fp.graphics) if (g.layer === layer) out.push(g);
  }
  for (const g of pcb.graphics) if (g.layer === layer) out.push(g);
  return out;
}

function graphicsExpected(graphics: PcbGraphic[], isOutline: boolean): PrimitiveCounts & { texts: number } {
  let draws = 0;
  let flashes = 0;
  let regions = 0;
  let texts = 0;
  for (const g of graphics) {
    if (g.kind === 'text') {
      texts += 1;
      continue;
    }
    const width = isOutline ? OUTLINE_STROKE_MM : Math.max(MIN_SILK_STROKE_MM, Number.isFinite(g.width) ? g.width : MIN_SILK_STROKE_MM);
    if (!(width > 0)) continue;
    if (g.kind === 'line') {
      if (g.points.length >= 2 && dist(g.points[0], g.points[1]) > 1e-9) draws += 1;
    } else if (g.kind === 'polyline') {
      draws += strokeSegments(g.points, g.closed).length;
    } else if (g.kind === 'polygon') {
      if (polygonPoints(g.points).length > 0) regions += 1;
    } else if (g.kind === 'circle') {
      if (!(g.radius > 0)) continue;
      if (g.filled) {
        if (isOutline) regions += 1; // 96-gon region
        else flashes += 1;
      } else draws += 2;
    } else if (g.kind === 'arc') {
      if (g.points.length >= 3 && classifyArcPcb(g.points[0], g.points[1], g.points[2]) !== 'skip') draws += 1;
    }
  }
  return { draws, flashes, regions, texts };
}

function silkExpected(pcb: PcbData, layer: string): PrimitiveCounts & { texts: number } {
  return graphicsExpected(silkGraphics(pcb, layer), false);
}

function outlineExpected(pcb: PcbData): PrimitiveCounts & { texts: number } {
  return graphicsExpected(pcb.edgeCuts, true);
}

/** Regular polygon approximation of a circle in Gerber space. 96 segments (divisible by 4) keeps the
 *  cardinal extrema exact, so an outline filled circle's bounds equal centre ± radius after rounding. */
function circlePolygonG(center: Point, radius: number, segments = 96): Point[] {
  const pts: Point[] = [];
  for (let k = 0; k < segments; k += 1) {
    const a = (Math.PI * 2 * k) / segments;
    pts.push([center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)]);
  }
  return pts;
}

/** Cardinal extrema crossed by an arc, in Gerber space (same criteria as the validator's arc bounds). */
function arcExtremaG(start: Point, mid: Point, end: Point): Point[] {
  const sol = solveArc(start, mid, end);
  if (!sol) return [];
  const r = Math.hypot(start[0] - sol.cx, start[1] - sol.cy);
  if (!(r > 0)) return [];
  const a0 = Math.atan2(start[1] - sol.cy, start[0] - sol.cx);
  const a1 = Math.atan2(end[1] - sol.cy, end[0] - sol.cx);
  let sweep: number;
  if (sol.ccw) {
    sweep = (a1 - a0) % (Math.PI * 2);
    if (sweep < 0) sweep += Math.PI * 2;
  } else {
    sweep = (a0 - a1) % (Math.PI * 2);
    if (sweep < 0) sweep += Math.PI * 2;
  }
  if (sweep < 1e-9) sweep = Math.PI * 2;
  const out: Point[] = [];
  for (const th of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const d = sol.ccw
      ? ((((th - a0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2))
      : ((((a0 - th) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    if (d <= sweep + 1e-9) out.push([sol.cx + r * Math.cos(th), sol.cy + r * Math.sin(th)]);
  }
  return out;
}

/**
 * Geometric outline bounds implied by PcbData.edgeCuts (Gerber space, Y=-pcbY), including full arc
 * extrema and circle extents. This is the independent expectation for the validator's bounds.
 * NOTE: model.ts boardBBox only uses the three defining points of an arc (start/mid/end), so for
 * arcs that bulge past those points the source boardBBox can be smaller than the true outline extent.
 */
function outlineGeometryBounds(pcb: PcbData): GerberBounds | null {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  let any = false;
  const add = (x: number, y: number): void => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < x1) x1 = x;
    if (y < y1) y1 = y;
    if (x > x2) x2 = x;
    if (y > y2) y2 = y;
    any = true;
  };
  for (const g of pcb.edgeCuts) {
    if (g.kind === 'text') continue;
    if (g.kind === 'line') {
      if (g.points.length >= 2 && dist(g.points[0], g.points[1]) > 1e-9) {
        for (const p of g.points.slice(0, 2)) add(p[0], -p[1]);
      }
    } else if (g.kind === 'polyline') {
      if (strokeSegments(g.points, g.closed).length > 0) {
        for (const p of g.points) add(p[0], -p[1]);
      }
    } else if (g.kind === 'polygon') {
      const pts = polygonPoints(g.points);
      if (pts.length > 0) for (const p of pts) add(p[0], -p[1]);
    } else if (g.kind === 'circle') {
      if (g.radius > 0) {
        add(g.center[0] - g.radius, -g.center[1] - g.radius);
        add(g.center[0] + g.radius, -g.center[1] + g.radius);
      }
    } else if (g.kind === 'arc') {
      if (g.points.length < 3) continue;
      const cls = classifyArcPcb(g.points[0], g.points[1], g.points[2]);
      if (cls === 'skip') continue;
      const s = toG(g.points[0]);
      const m = toG(g.points[1]);
      const e = toG(g.points[2]);
      add(s[0], s[1]);
      add(e[0], e[1]);
      if (cls === 'arc') for (const p of arcExtremaG(s, m, e)) add(p[0], p[1]);
    }
  }
  if (!any) return null;
  const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
  return { x1: r6(x1), y1: r6(y1), x2: r6(x2), y2: r6(y2) };
}

/* ---------------------------------- drill plan -------------------------------- */

function collectDrillHits(pcb: PcbData): DrillPlan {
  const pth: DrillHit[] = [];
  const npth: DrillHit[] = [];
  let pthVias = 0;
  let pthPads = 0;
  let npthPads = 0;
  let missingThroughDrill = 0;
  let missingNpthDrill = 0;
  for (const v of pcb.vias) {
    const d = r4(v.drill);
    if (d > 0) {
      pth.push({ x: v.x, y: v.y, diameter: d });
      pthVias += 1;
    }
  }
  for (const fp of pcb.footprints) {
    for (const p of fp.pads) {
      const d = p.drill === null || p.drill === undefined ? NaN : r4(p.drill);
      if (p.type === 'thru_hole') {
        if (d > 0) {
          // P1-002 WP3 fix: KiCad pads may carry `(drill ... (offset x y))`; the hole is at the
          // rotated offset from the pad centre (complex_hierarchy has 27 such PTH pads, off by 0.4 mm).
          pth.push({ x: p.x + (p.drillOffsetX ?? 0), y: p.y + (p.drillOffsetY ?? 0), diameter: d });
          pthPads += 1;
        } else {
          missingThroughDrill += 1;
        }
      } else if (p.type === 'np_thru_hole') {
        if (d > 0) {
          npth.push({ x: p.x + (p.drillOffsetX ?? 0), y: p.y + (p.drillOffsetY ?? 0), diameter: d });
          npthPads += 1;
        } else {
          missingNpthDrill += 1;
        }
      }
    }
  }
  return { pth, npth, pthVias, pthPads, npthPads, missingThroughDrill, missingNpthDrill };
}

function buildToolGroups(hits: DrillHit[]): DrillGroup[] {
  const map = new Map<number, DrillHit[]>();
  for (const h of hits) {
    const list = map.get(h.diameter);
    if (list) list.push(h);
    else map.set(h.diameter, [h]);
  }
  return [...map.keys()]
    .sort((a, b) => a - b)
    .map((diameter) => ({
      diameter,
      hits: (map.get(diameter) ?? []).slice().sort((a, b) => r4(a.x) - r4(b.x) || r4(a.y) - r4(b.y)),
    }));
}

/* ------------------------------- Gerber emitter ------------------------------- */

class GerberLayerWriter {
  private lines: string[] = [];
  private apertureCodes = new Map<string, number>();
  private nextCode = 10;
  private currentAperture: number | null = null;

  constructor(layer: string, description: string) {
    this.lines.push('G04 OpenPCB Preview Gerber - not manufacturing-certified; not verified by a CAM sign-off tool*');
    this.lines.push(`G04 Layer: ${layer} | ${description} | OpenPCB Preview | units mm | Y = -pcbY | FSLAX46Y46*`);
    this.lines.push('%FSLAX46Y46*%');
    this.lines.push('%MOMM*%');
    this.lines.push('%LPD*%');
    this.lines.push('G01*');
    this.lines.push('G75*');
  }

  private defineAperture(key: string, body: string): number {
    let code = this.apertureCodes.get(key);
    if (code === undefined) {
      code = this.nextCode;
      this.nextCode += 1;
      this.apertureCodes.set(key, code);
      this.lines.push(`%ADD${code}${body}*%`);
    }
    if (this.currentAperture !== code) {
      this.lines.push(`D${code}*`);
      this.currentAperture = code;
    }
    return code;
  }

  private circleAperture(diameter: number): number {
    const d = Math.max(diameter, 1e-4);
    return this.defineAperture(`C:${d.toFixed(6)}`, `C,${fmtAperture(d)}`);
  }

  private rectAperture(w: number, h: number): number {
    const ww = Math.max(w, 1e-4);
    const hh = Math.max(h, 1e-4);
    return this.defineAperture(`R:${ww.toFixed(6)}X${hh.toFixed(6)}`, `R,${fmtAperture(ww)}X${fmtAperture(hh)}`);
  }

  private moveTo(p: Point): void {
    this.lines.push(`X${Math.round(p[0] * SCALE)}Y${Math.round(p[1] * SCALE)}D02*`);
  }

  drawLine(a: Point, b: Point, width: number): void {
    this.circleAperture(width);
    this.moveTo(a);
    this.lines.push(`X${Math.round(b[0] * SCALE)}Y${Math.round(b[1] * SCALE)}D01*`);
  }

  /** Emit an arc through start -> mid -> end in Gerber space (Y up). Returns how it was emitted. */
  drawArc(start: Point, mid: Point, end: Point, width: number): 'arc' | 'line' | 'skip' {
    const cls = classifyArcPcb(start, mid, end);
    if (cls === 'skip') return 'skip';
    if (cls === 'line') {
      this.drawLine(start, end, width);
      return 'line';
    }
    const sol = solveArc(start, mid, end);
    if (!sol) {
      this.drawLine(start, end, width);
      return 'line';
    }
    const sx = Math.round(start[0] * SCALE);
    const sy = Math.round(start[1] * SCALE);
    const ex = Math.round(end[0] * SCALE);
    const ey = Math.round(end[1] * SCALE);
    const cxi = Math.round(sol.cx * SCALE);
    const cyi = Math.round(sol.cy * SCALE);
    const i = cxi - sx;
    const j = cyi - sy;
    this.circleAperture(width);
    this.lines.push(`X${sx}Y${sy}D02*`);
    this.lines.push(sol.ccw ? 'G03*' : 'G02*');
    this.lines.push(`X${ex}Y${ey}I${i}J${j}D01*`);
    this.lines.push('G01*');
    return 'arc';
  }

  flashCircle(center: Point, diameter: number): void {
    this.circleAperture(diameter);
    this.lines.push(`X${Math.round(center[0] * SCALE)}Y${Math.round(center[1] * SCALE)}D03*`);
  }

  flashRect(center: Point, w: number, h: number): void {
    this.rectAperture(w, h);
    this.lines.push(`X${Math.round(center[0] * SCALE)}Y${Math.round(center[1] * SCALE)}D03*`);
  }

  /**
   * Emit a G36/G37 filled region. Points are in Gerber space (Y = -pcbY). The contour is closed
   * EXPLICITLY (last D01 returns to the first point) — some independent Gerber parsers (including
   * the KiCad WebView 2.0.5 manufacturing parser) reject implicitly-closed regions.
   */
  region(points: Point[]): boolean {
    const ints: Array<[number, number]> = [];
    for (const p of points) {
      const x = Math.round(p[0] * SCALE);
      const y = Math.round(p[1] * SCALE);
      const last = ints[ints.length - 1];
      if (last && last[0] === x && last[1] === y) continue;
      ints.push([x, y]);
    }
    while (ints.length > 1) {
      const a = ints[0];
      const b = ints[ints.length - 1];
      if (a[0] === b[0] && a[1] === b[1]) ints.pop();
      else break;
    }
    if (ints.length < 3) return false;
    this.lines.push('G36*');
    this.lines.push('G01*');
    this.lines.push(`X${ints[0][0]}Y${ints[0][1]}D02*`);
    for (let k = 1; k < ints.length; k += 1) this.lines.push(`X${ints[k][0]}Y${ints[k][1]}D01*`);
    // Explicitly close the contour back to the first vertex (no duplicate consecutive point can
    // occur here because the closing vertex was removed from `ints` above).
    this.lines.push(`X${ints[0][0]}Y${ints[0][1]}D01*`);
    this.lines.push('G37*');
    return true;
  }

  finish(): string {
    this.lines.push('M02*');
    return `${this.lines.join('\n')}\n`;
  }
}

interface EmitResult {
  content: string;
  counts: PrimitiveCounts;
}

/** Emit one copper layer. Copper text is only drawn when copperText === true. */
function emitCopperLayer(
  pcb: PcbData,
  copper: string[],
  layer: string,
  copperText: boolean,
  diag: Diagnostics,
): EmitResult {
  const w = new GerberLayerWriter(layer, 'copper: tracks, arc tracks, pads, vias, saved zone fills');
  let draws = 0;
  let flashes = 0;
  let regions = 0;

  for (const t of pcb.tracks) {
    if (t.layer !== layer) continue;
    if (!Number.isFinite(t.width) || !(t.width > 0)) {
      diag.badTracks += 1;
      continue;
    }
    const a = toG([t.x1, t.y1]);
    const b = toG([t.x2, t.y2]);
    if (dist(a, b) < 1e-9) {
      w.flashCircle(a, t.width); // zero-length track -> round dot
      flashes += 1;
    } else {
      w.drawLine(a, b, t.width);
      draws += 1;
    }
  }

  for (const a of pcb.arcTracks) {
    if (a.layer !== layer) continue;
    if (!Number.isFinite(a.width) || !(a.width > 0)) {
      diag.badArcTracks += 1;
      continue;
    }
    const res = w.drawArc(toG(a.start), toG(a.mid), toG(a.end), a.width);
    if (res === 'skip') diag.arcSkipped += 1;
    else {
      draws += 1;
      if (res === 'line') diag.arcAsLine += 1;
    }
  }

  for (const v of pcb.vias) {
    if (!viaCopperLayers(v, copper).includes(layer)) continue;
    if (!Number.isFinite(v.size) || !(v.size > 0)) {
      diag.badVias += 1;
      continue;
    }
    w.flashCircle(toG([v.x, v.y]), v.size);
    flashes += 1;
  }

  for (const fp of pcb.footprints) {
    for (const p of fp.pads) {
      if (!padOnCopperLayer(p, layer, fp.layer)) continue;
      const g = padGeometry(p, 0);
      if (g.kind === 'circle') {
        w.flashCircle(toG([p.x, p.y]), g.diameter);
        flashes += 1;
      } else if (g.kind === 'rect') {
        w.flashRect(toG([p.x, p.y]), g.w, g.h);
        flashes += 1;
      } else if (g.kind === 'region') {
        if (w.region(g.points.map(toG))) regions += 1;
      }
    }
  }

  for (const z of pcb.zones) {
    for (const f of z.fills) {
      if (f.layer !== layer) continue;
      const pts = polygonPoints(f.points);
      if (pts.length === 0) {
        diag.badFills += 1;
        continue;
      }
      if (w.region(pts.map(toG))) regions += 1;
    }
  }

  if (copperText) {
    for (const t of copperTextGraphics(pcb, layer)) {
      const layout = layoutStrokeText(t.text, t.x, t.y, t.size);
      if (layout.segments.length === 0) continue;
      const width = textStrokeWidth(t.size);
      for (const seg of layout.segments) {
        w.drawLine(seg.a, seg.b, width);
        draws += 1;
      }
      diag.textItems += 1;
      diag.textSegments += layout.segments.length;
      diag.textFallbackChars += layout.fallbackChars;
    }
  }

  return { content: w.finish(), counts: { draws, flashes, regions } };
}

/** Emit one solder-mask layer: pad openings expanded by `expansion`; vias are tented (never opened). */
function emitMaskLayer(pcb: PcbData, side: 'F' | 'B', layer: string, expansion: number): EmitResult {
  const w = new GerberLayerWriter(
    layer,
    `${side === 'F' ? 'top' : 'bottom'} solder-mask openings; pads expanded by ${fmtMm(expansion)} mm; vias tented`,
  );
  let flashes = 0;
  let regions = 0;
  for (const fp of pcb.footprints) {
    for (const p of fp.pads) {
      if (!padOnMaskLayer(p, side, fp.layer)) continue;
      const g = padGeometry(p, expansion);
      if (g.kind === 'circle') {
        w.flashCircle(toG([p.x, p.y]), g.diameter);
        flashes += 1;
      } else if (g.kind === 'rect') {
        w.flashRect(toG([p.x, p.y]), g.w, g.h);
        flashes += 1;
      } else if (g.kind === 'region') {
        if (w.region(g.points.map(toG))) regions += 1;
      }
    }
  }
  return { content: w.finish(), counts: { draws: 0, flashes, regions } };
}

/** Emit graphics (silk or outline) as strokes/flashes/regions. Text is skipped here and handled by the caller. */
function emitGraphics(
  w: GerberLayerWriter,
  graphics: PcbGraphic[],
  isOutline: boolean,
  diag: Diagnostics,
): PrimitiveCounts {
  let draws = 0;
  let flashes = 0;
  let regions = 0;

  for (const g of graphics) {
    if (g.kind === 'text') continue;
    const width = isOutline ? OUTLINE_STROKE_MM : Math.max(MIN_SILK_STROKE_MM, Number.isFinite(g.width) ? g.width : MIN_SILK_STROKE_MM);

    if (g.kind === 'line') {
      if (g.points.length < 2) {
        diag.zeroSegments += 1;
        continue;
      }
      const a = toG(g.points[0]);
      const b = toG(g.points[1]);
      if (dist(a, b) < 1e-9) {
        diag.zeroSegments += 1;
        continue;
      }
      w.drawLine(a, b, width);
      draws += 1;
    } else if (g.kind === 'polyline') {
      const segs = strokeSegments(g.points, g.closed);
      if (segs.length === 0) {
        diag.zeroSegments += 1;
        continue;
      }
      for (const [aPcb, bPcb] of segs) {
        w.drawLine(toG(aPcb), toG(bPcb), width);
        draws += 1;
      }
    } else if (g.kind === 'polygon') {
      const pts = polygonPoints(g.points);
      if (pts.length === 0) {
        diag.badPolygons += 1;
        continue;
      }
      if (w.region(pts.map(toG))) regions += 1;
    } else if (g.kind === 'circle') {
      if (!(g.radius > 0)) {
        diag.badCircles += 1;
        continue;
      }
      const c = toG(g.center);
      if (g.filled) {
        if (isOutline) {
          // Filled outline circle: 96-gon region (cardinal extrema exact) so the outline bbox still
          // matches the true circle extent; on silk a filled circle is a plain C flash.
          if (w.region(circlePolygonG(c, g.radius, 96))) regions += 1;
        } else {
          w.flashCircle(c, 2 * g.radius);
          flashes += 1;
        }
      } else {
        // Two 180-degree arcs (counter-clockwise in Gerber space, Y up).
        const r = g.radius;
        w.drawArc([c[0] + r, c[1]], [c[0], c[1] + r], [c[0] - r, c[1]], width);
        w.drawArc([c[0] - r, c[1]], [c[0], c[1] - r], [c[0] + r, c[1]], width);
        draws += 2;
      }
    } else if (g.kind === 'arc') {
      if (g.points.length < 3) {
        diag.arcSkipped += 1;
        continue;
      }
      const res = w.drawArc(toG(g.points[0]), toG(g.points[1]), toG(g.points[2]), width);
      if (res === 'skip') diag.arcSkipped += 1;
      else {
        draws += 1;
        if (res === 'line') diag.arcAsLine += 1;
      }
    } else {
      diag.zeroSegments += 1;
      continue;
    }
  }
  return { draws, flashes, regions };
}

function emitSilkLayer(pcb: PcbData, layer: string, diag: Diagnostics): EmitResult {
  const w = new GerberLayerWriter(
    layer,
    `${layer === 'F.SilkS' ? 'front' : 'back'} silkscreen: lines, arcs, circles, filled polygons; text omitted`,
  );
  const counts = emitGraphics(w, silkGraphics(pcb, layer), false, diag);
  return { content: w.finish(), counts };
}

function emitOutlineLayer(pcb: PcbData, diag: Diagnostics): EmitResult {
  const w = new GerberLayerWriter('Edge.Cuts', `board outline; ${OUTLINE_STROKE_MM} mm stroke`);
  const counts = emitGraphics(w, pcb.edgeCuts, true, diag);
  return { content: w.finish(), counts };
}

/* ------------------------------- Excellon emitter ----------------------------- */

function buildExcellon(kind: 'PTH' | 'NPTH', groups: DrillGroup[], jobName: string): string {
  const lines: string[] = [];
  lines.push('M48');
  lines.push(
    `;OpenPCB Preview Excellon drill - ${kind === 'PTH' ? 'PTH (plated through holes)' : 'NPTH (non-plated through holes)'} - not manufacturing-certified; not verified by a CAM sign-off tool`,
  );
  lines.push(`;Job: ${jobName} | OpenPCB Preview | units mm | Y = -pcbY | decimal coordinates | tools: ${groups.length}`);
  // KiCad-style declared decimal format (the KiCad WebView Excellon parser — and common CAM
  // tools — require an explicit declaration before accepting coordinates without trailing zeros,
  // e.g. an integer-valued hit "X100" in an otherwise decimal file).
  lines.push(';FORMAT={-:-/ absolute / metric / decimal}');
  lines.push('FMAT,2');
  lines.push('METRIC,TZ');
  lines.push(kind === 'PTH' ? ';TYPE=PLATED' : ';TYPE=NON_PLATED');
  for (let i = 0; i < groups.length; i += 1) lines.push(`T${i + 1}C${fmtToolDiameter(groups[i].diameter)}`);
  lines.push('%');
  lines.push('G90');
  lines.push('G05');
  for (let i = 0; i < groups.length; i += 1) {
    lines.push(`T${i + 1}`);
    for (const h of groups[i].hits) lines.push(`X${fmtExcellonCoord(h.x)}Y${fmtExcellonCoord(-h.y)}`);
  }
  lines.push('T0');
  lines.push('M30');
  return `${lines.join('\n')}\n`;
}

/* ---------------------------------- planning ---------------------------------- */

interface PlanContext {
  copper: string[];
  prefix: string;
  maskExpansionMm: number;
  copperText: boolean;
}

function buildPlan(pcb: PcbData, ctx: PlanContext): PlannedLayer[] {
  const { copper, prefix, maskExpansionMm, copperText } = ctx;
  const out: PlannedLayer[] = [];
  const add = (
    key: string,
    layer: string,
    file: string,
    kind: PlannedLayer['kind'],
    selectToken: string,
    description: string,
    itemCount: number,
    drillKind?: 'PTH' | 'NPTH',
  ): void => {
    const info: GerberLayerInfo = { layer, file, kind, description, itemCount };
    out.push({ key, layer, file, kind, selectToken, info, ...(drillKind ? { drillKind } : {}) });
  };

  for (const l of copper) {
    const c = copperExpected(pcb, copper, l, copperText);
    add(
      `cu:${l}`,
      l,
      `${prefix}-${fileToken(l)}.gbr`,
      'copper',
      l,
      `${l} copper: tracks, arc tracks, pads, vias, saved zone fills${copperText ? ' and approximate copper text' : ''}`,
      c.draws + c.flashes + c.regions,
    );
  }

  const fMask = maskExpected(pcb, 'F', maskExpansionMm);
  add(
    'mask:F.Mask',
    'F.Mask',
    `${prefix}-F_Mask.gbr`,
    'mask',
    'F.Mask',
    `Top solder-mask openings: SMD pads on F, TH/NPTH pads on both sides, expanded by ${fmtMm(maskExpansionMm)} mm; vias tented`,
    fMask.draws + fMask.flashes + fMask.regions,
  );
  const bMask = maskExpected(pcb, 'B', maskExpansionMm);
  add(
    'mask:B.Mask',
    'B.Mask',
    `${prefix}-B_Mask.gbr`,
    'mask',
    'B.Mask',
    `Bottom solder-mask openings: SMD pads on B, TH/NPTH pads on both sides, expanded by ${fmtMm(maskExpansionMm)} mm; vias tented`,
    bMask.draws + bMask.flashes + bMask.regions,
  );

  for (const l of ['F.SilkS', 'B.SilkS'] as const) {
    const s = silkExpected(pcb, l);
    add(
      `silk:${l}`,
      l,
      `${prefix}-${fileToken(l)}.gbr`,
      'silk',
      l,
      `${l === 'F.SilkS' ? 'Front' : 'Back'} silkscreen: footprint/board lines, arcs, circles and filled polygons (width min ${MIN_SILK_STROKE_MM} mm; text omitted)`,
      s.draws + s.flashes + s.regions,
    );
  }

  const outline = outlineExpected(pcb);
  add(
    'outline',
    'Edge.Cuts',
    `${prefix}-Edge_Cuts.gbr`,
    'outline',
    'Edge.Cuts',
    `Board outline (Edge.Cuts) with fixed ${OUTLINE_STROKE_MM} mm stroke`,
    outline.draws + outline.flashes + outline.regions,
  );

  const drills = collectDrillHits(pcb);
  add(
    'drill:PTH',
    'drill',
    `${prefix}-PTH.drl`,
    'drill',
    'drill PTH',
    'Excellon drill, plated through holes: vias + thru_hole pads',
    drills.pth.length,
    'PTH',
  );
  add(
    'drill:NPTH',
    'drill',
    `${prefix}-NPTH.drl`,
    'drill',
    'drill NPTH',
    'Excellon drill, non-plated through holes: np_thru_hole pads',
    drills.npth.length,
    'NPTH',
  );
  return out;
}

const DRILL_ALIASES: Record<string, Array<'PTH' | 'NPTH'>> = {
  drill: ['PTH', 'NPTH'],
  'drill PTH': ['PTH'],
  'drill NPTH': ['NPTH'],
  'drill:PTH': ['PTH'],
  'drill:NPTH': ['NPTH'],
  PTH: ['PTH'],
  NPTH: ['NPTH'],
};

/** Resolve requested layer tokens to a set of planned-layer keys. Unknown tokens become warnings. */
function selectPlannedLayers(requested: string[] | undefined, planned: PlannedLayer[], warnings: string[]): Set<string> {
  if (requested === undefined) return new Set(planned.map((p) => p.key));
  const wanted = new Set<string>();
  const keys = new Set(planned.map((p) => p.key));
  for (const raw of requested) {
    if (typeof raw !== 'string') continue;
    const token = raw.trim();
    if (!token) continue;
    let matched = false;
    // canonical layer names (copper, mask, silk, Edge.Cuts)
    for (const p of planned) {
      if (p.kind !== 'drill' && (p.selectToken === token || p.layer === token)) {
        wanted.add(p.key);
        matched = true;
      }
    }
    const alias = DRILL_ALIASES[token];
    if (alias) {
      for (const kind of alias) {
        // case-insensitive match on 'pth'/'npth' aliases: normalise below
        const k = [...keys].find((key) => key.toLowerCase() === `drill:${kind}`.toLowerCase());
        if (k) {
          wanted.add(k);
          matched = true;
        }
      }
    }
    if (!matched) warnings.push(`Requested layer "${token}" is not available for this board and was ignored.`);
  }
  return wanted;
}

/**
 * List all layers this exporter can produce for the board, in canonical output order, with expected
 * item counts (primitives = draws + flashes + regions for Gerber files; hits for drill files).
 * Counts assume default options (no copper text; mask expansion does not change opening counts).
 * Drill appears twice: one entry for the PTH file and one for the NPTH file (both `layer: 'drill'`).
 * `jobName` only affects file names (default 'openpcb-preview').
 */
export function availableLayers(pcb: PcbData, jobName: string = DEFAULT_JOB_NAME): GerberLayerInfo[] {
  const prefix = sanitizeJobName(jobName);
  return buildPlan(pcb, {
    copper: resolveCopperLayers(pcb),
    prefix,
    maskExpansionMm: DEFAULT_MASK_EXPANSION_MM,
    copperText: false,
  }).map((p) => p.info);
}

/* ---------------------------------- manifest ---------------------------------- */

interface ManifestShape {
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
  layers: GerberLayerInfo[];
  drills: GerberExportResult['drills'];
  stats: GerberExportResult['stats'];
  outline: { sourceBBox: GerberExportResult['stats']['outlineBBox']; gerberBBox: GerberBounds | null };
  warnings: string[];
  limitations: string[];
}

/* ------------------------------------ export ---------------------------------- */

/**
 * Export an OpenPCB Preview Gerber/Excellon set from PcbData. Every selected layer gets a file; the
 * result always ends with manifest.json. Structural validation and cross-checks against PcbData run
 * automatically; `validation.ok` is true only when every check passed and there are no issues.
 * Warnings (omitted text, approximated arcs/pads, ...) are NOT failures.
 */
export function exportGerberSet(pcb: PcbData, options: GerberExportOptions = {}): GerberExportResult {
  const warnings: string[] = [];
  const prefix = sanitizeJobName(options.jobName);
  const copper = resolveCopperLayers(pcb);
  const declaredCopper = (pcb.copperLayers ?? []).filter((l) => /\.Cu$/.test(l));
  if (declaredCopper.length === 0) {
    warnings.push(
      `PcbData.copperLayers is empty (model.ts does not parse KiCad 9 layer-table names); copper stack inferred from board objects: ${copper.join(', ') || '(none)'}. Inner copper layers containing no objects cannot be recovered.`,
    );
  }
  warnings.push(
    'KiCad 9 footprint Reference/Value property texts are not represented in PcbData.graphics; any such silkscreen text in the source file is neither exported nor counted as omitted silkscreen text. Only PcbData text graphics are counted.',
  );
  const maskExpansionMm =
    options.maskExpansionMm !== undefined && Number.isFinite(options.maskExpansionMm)
      ? options.maskExpansionMm
      : DEFAULT_MASK_EXPANSION_MM;
  const copperText = options.copperText === true;
  const includeSilkscreenText = options.includeSilkscreenText === true;
  const generatedAt = typeof options.generatedAt === 'string' && options.generatedAt ? options.generatedAt : new Date().toISOString();

  if (maskExpansionMm < 0) {
    warnings.push(`maskExpansionMm is negative (${fmtMm(maskExpansionMm)} mm); solder-mask openings are shrunk relative to the pad shapes.`);
  }

  // Source-level pad warnings (approximations / skipped pads).
  const fallbackShapes = new Map<string, number>();
  let invalidPads = 0;
  let padCount = 0;
  for (const fp of pcb.footprints) {
    for (const p of fp.pads) {
      padCount += 1;
      const shape = (p.shape || '').toLowerCase();
      if (!SUPPORTED_PAD_SHAPES.has(shape)) fallbackShapes.set(shape || '(empty)', (fallbackShapes.get(shape || '(empty)') ?? 0) + 1);
      if (!(p.w > 0) || !(p.h > 0)) invalidPads += 1;
    }
  }
  for (const [shape, count] of [...fallbackShapes.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    warnings.push(`Pad shape "${shape}" on ${count} pad(s) is not modelled in PcbData; exported as its bounding-box region (approximation).`);
  }
  if (invalidPads > 0) warnings.push(`${invalidPads} pad(s) with non-positive w/h were skipped in copper and mask output.`);

  const emptyZones = pcb.zones.filter((z) => z.fills.length === 0).length;
  if (emptyZones > 0) warnings.push(`${emptyZones} zone(s) have no saved fill polygons and were not exported.`);

  const plan = buildPlan(pcb, { copper, prefix, maskExpansionMm, copperText });
  const selected = selectPlannedLayers(options.layers, plan, warnings);
  const selectedOrdered = plan.filter((p) => selected.has(p.key));

  const drillPlan = collectDrillHits(pcb);
  const pthGroups = buildToolGroups(drillPlan.pth);
  const npthGroups = buildToolGroups(drillPlan.npth);
  const drills: GerberExportResult['drills'] = {
    pthTools: pthGroups.map((g) => ({ diameter: g.diameter, hits: g.hits.length })),
    npthTools: npthGroups.map((g) => ({ diameter: g.diameter, hits: g.hits.length })),
    pthHits: drillPlan.pth.length,
    npthHits: drillPlan.npth.length,
  };
  if (drillPlan.missingThroughDrill > 0) {
    warnings.push(`${drillPlan.missingThroughDrill} thru_hole pad(s) without a positive drill value were excluded from the PTH drill file (their copper pad is still exported).`);
  }
  if (drillPlan.missingNpthDrill > 0) {
    warnings.push(`${drillPlan.missingNpthDrill} np_thru_hole pad(s) without a positive drill value were excluded from the NPTH drill file.`);
  }

  const diag: Diagnostics = {
    badTracks: 0,
    badArcTracks: 0,
    badVias: 0,
    arcSkipped: 0,
    arcAsLine: 0,
    badFills: 0,
    badPolygons: 0,
    badCircles: 0,
    zeroSegments: 0,
    textItems: 0,
    textSegments: 0,
    textFallbackChars: 0,
  };

  const files: GerberFile[] = [];
  const layers: GerberLayerInfo[] = [];
  const gerberResults = new Map<string, ReturnType<typeof validateGerber>>();
  const excellonResults = new Map<'PTH' | 'NPTH', ExcellonAnalysis>();

  for (const p of selectedOrdered) {
    if (p.kind === 'drill') {
      const kind = p.drillKind ?? 'PTH';
      const content = buildExcellon(kind, kind === 'PTH' ? pthGroups : npthGroups, prefix);
      files.push({ name: p.file, content, kind: 'excellon', layer: null, bytes: utf8Bytes(content) });
      layers.push({ ...p.info });
      excellonResults.set(kind, analyzeExcellon(content));
      continue;
    }
    let emitted: EmitResult;
    if (p.kind === 'copper') emitted = emitCopperLayer(pcb, copper, p.layer, copperText, diag);
    else if (p.kind === 'mask') emitted = emitMaskLayer(pcb, p.layer.startsWith('F.') ? 'F' : 'B', p.layer, maskExpansionMm);
    else if (p.kind === 'silk') emitted = emitSilkLayer(pcb, p.layer, diag);
    else emitted = emitOutlineLayer(pcb, diag);
    files.push({ name: p.file, content: emitted.content, kind: 'gerber', layer: p.layer, bytes: utf8Bytes(emitted.content) });
    layers.push({ ...p.info, itemCount: emitted.counts.draws + emitted.counts.flashes + emitted.counts.regions });
    gerberResults.set(p.layer, validateGerber(emitted.content));
  }

  // Diagnostics from emission (aggregated).
  if (diag.badTracks > 0) warnings.push(`${diag.badTracks} track(s) with non-positive width were skipped.`);
  if (diag.badArcTracks > 0) warnings.push(`${diag.badArcTracks} arc track(s) with non-positive width were skipped.`);
  if (diag.badVias > 0) warnings.push(`${diag.badVias} via(s) with non-positive size were skipped on copper layers (the drill hit is still exported when the drill value is positive).`);
  if (diag.arcSkipped > 0) warnings.push(`${diag.arcSkipped} arc(s) with coincident/degenerate start/mid/end points (including full-circle arcs) were skipped; no arc approximation was fabricated.`);
  if (diag.arcAsLine > 0) warnings.push(`${diag.arcAsLine} arc(s) with collinear start/mid/end points were emitted as straight line segments.`);
  if (diag.badFills > 0) warnings.push(`${diag.badFills} zone fill polygon(s) with fewer than 3 distinct points were skipped.`);
  if (diag.badPolygons > 0) warnings.push(`${diag.badPolygons} filled polygon graphic(s) with fewer than 3 distinct points were skipped.`);
  if (diag.badCircles > 0) warnings.push(`${diag.badCircles} circle graphic(s) with non-positive radius were skipped.`);
  if (diag.zeroSegments > 0) warnings.push(`${diag.zeroSegments} zero-length line/polyline graphic(s) were skipped.`);

  // Omitted / exported text accounting for the selected layers.
  const selectedCopper = selectedOrdered.filter((p) => p.kind === 'copper').map((p) => p.layer);
  const selectedSilk = selectedOrdered.filter((p) => p.kind === 'silk').map((p) => p.layer);

  const copperTextCounts: Array<[string, number]> = [];
  if (!copperText) {
    for (const layer of selectedCopper) {
      const n = copperTextGraphics(pcb, layer).filter((t) => t.text.trim().length > 0).length;
      if (n > 0) copperTextCounts.push([layer, n]);
    }
    const total = copperTextCounts.reduce((a, [, n]) => a + n, 0);
    if (total > 0) {
      warnings.push(
        `Copper-layer text omitted: ${total} text item(s) (${copperTextCounts.map(([l, n]) => `${l}: ${n}`).join(', ')}); set copperText: true to export with OpenPCB's built-in approximate single-stroke font (not KiCad's font).`,
      );
    }
  } else if (diag.textItems > 0) {
    warnings.push(
      `Copper-layer text exported with OpenPCB's built-in approximate single-stroke font: ${diag.textItems} item(s), ${diag.textSegments} stroke segment(s). Glyph shapes, stroke thickness and alignment are approximations, not KiCad's font.`,
    );
  }
  if (copperText && diag.textFallbackChars > 0) {
    warnings.push(`${diag.textFallbackChars} unsupported character(s) in copper text were rendered as '?'.`);
  }

  const silkTextCounts: Array<[string, number]> = [];
  for (const layer of selectedSilk) {
    const n = silkExpected(pcb, layer).texts;
    if (n > 0) silkTextCounts.push([layer, n]);
  }
  const totalSilkText = silkTextCounts.reduce((a, [, n]) => a + n, 0);
  if (includeSilkscreenText) {
    warnings.push(
      `includeSilkscreenText=true was requested, but OpenPCB Preview does not export silkscreen text (no font is fabricated); ${totalSilkText} text item(s) on selected silk layer(s) remain omitted.`,
    );
  } else if (totalSilkText > 0) {
    warnings.push(
      `Silkscreen text omitted: ${totalSilkText} text item(s) (${silkTextCounts.map(([l, n]) => `${l}: ${n}`).join(', ')}). Stroke text is not exported and no font is fabricated.`,
    );
  }

  if (selected.has('outline') && pcb.edgeCuts.length === 0) {
    warnings.push('No Edge.Cuts graphics were found in PcbData; the outline layer is empty and a Gerber outline bbox is unavailable.');
  }

  const stats: GerberExportResult['stats'] = {
    copperLayers: copper.length,
    footprints: pcb.footprints.length,
    pads: padCount,
    tracks: pcb.tracks.length,
    vias: pcb.vias.length,
    zones: pcb.zones.length,
    outlineBBox: pcb.boardBBox ? { ...pcb.boardBBox } : null,
    warnings: warnings.length,
  };

  // Emitted outline bounds (Gerber space) for the manifest; independent of whether Edge.Cuts was selected.
  const outlineV = gerberResults.get('Edge.Cuts');
  const outlineBBoxGerber = outlineV ? outlineV.stats.bounds : null;

  const manifestBase: Omit<ManifestShape, 'warnings'> & { warnings: string[] } = {
    tool: PREVIEW_LAYER_DESCRIPTION,
    certified: false,
    notice: PREVIEW_NOTICE,
    generatedAt,
    jobName: prefix,
    coordinateConvention: 'Y = -pcbY (mm)',
    source: 'OpenPCB parse of .kicad_pcb',
    gerberFormat: 'RS-274X | FSLAX46Y46 (4 integer, 6 decimal digits; integer units of 1e-6 mm, leading zeros omitted, absolute) | MOMM | LPD | G75/G02/G03 arcs | G36/G37 regions | M02',
    excellonFormat: 'Excellon 2 | M48 | ;FORMAT={-:-/ absolute / metric / decimal} | FMAT,2 | METRIC,TZ | decimal mm coordinates | T1..Tn tools sorted by diameter | T0 | M30',
    options: { maskExpansionMm, includeSilkscreenText, copperText },
    layers,
    drills,
    stats,
    outline: { sourceBBox: stats.outlineBBox, gerberBBox: outlineBBoxGerber },
    warnings: warnings.slice(),
    limitations: LIMITATIONS.slice(),
  };
  const manifestContent = `${JSON.stringify(manifestBase, null, 2)}\n`;
  files.push({ name: 'manifest.json', content: manifestContent, kind: 'manifest', layer: null, bytes: utf8Bytes(manifestContent) });

  /* ----------------------------- validation build ----------------------------- */
  const checks: ExportValidation['checks'] = [];
  const issues: string[] = [];
  const addCheck = (name: string, ok: boolean, detail: string, checkIssues: string[] = []): void => {
    checks.push({ name, ok, detail });
    for (const msg of checkIssues) issues.push(`[${name}] ${msg}`);
  };
  const fmtBounds = (b: GerberBounds | null): string =>
    b ? `[x ${b.x1}, y ${b.y1}]..[x ${b.x2}, y ${b.y2}]` : 'none';

  // 1. manifest.json parses and is internally consistent with the files.
  {
    const mIssues: string[] = [];
    let ok = true;
    try {
      const m = JSON.parse(manifestContent) as Partial<ManifestShape>;
      if (m.tool !== PREVIEW_LAYER_DESCRIPTION) mIssues.push(`manifest.tool is "${String(m.tool)}"`);
      if (m.certified !== false) mIssues.push('manifest.certified must be false');
      if (typeof m.notice !== 'string' || !m.notice.includes('not manufacturing-certified') || !m.notice.includes('not verified by a CAM sign-off tool')) {
        mIssues.push('manifest.notice is missing the preview/non-certified labelling');
      }
      if (typeof m.jobName !== 'string' || m.jobName !== prefix) mIssues.push(`manifest.jobName "${String(m.jobName)}" != "${prefix}"`);
      if (m.coordinateConvention !== 'Y = -pcbY (mm)') mIssues.push('manifest.coordinateConvention mismatch');
      if (!Array.isArray(m.layers) || m.layers.length !== layers.length) mIssues.push('manifest.layers count differs from exporter layers');
      else {
        for (const l of m.layers) {
          if (!files.some((f) => f.name === l.file && (f.kind === 'gerber' || f.kind === 'excellon'))) {
            mIssues.push(`manifest layer file "${String(l.file)}" is not among the exported files`);
          }
        }
      }
      if (!Array.isArray(m.warnings) || m.warnings.length !== warnings.length) mIssues.push('manifest.warnings count differs from result.warnings');
      if (!m.drills || m.drills.pthHits !== drills.pthHits || m.drills.npthHits !== drills.npthHits) mIssues.push('manifest.drills differs from exporter drills');
      if (!m.stats || m.stats.warnings !== warnings.length) mIssues.push('manifest.stats.warnings differs from warnings count');
    } catch (err) {
      mIssues.push(`manifest.json is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (mIssues.length > 0) ok = false;
    addCheck('manifest-json', ok, `manifest.json: tool="${PREVIEW_LAYER_DESCRIPTION}", certified=false, layers=${layers.length}, warnings=${warnings.length}; files=${files.length}`, mIssues);
  }

  // 2. Certification / notice labelling.
  {
    const ok =
      PREVIEW_NOTICE.includes('not manufacturing-certified') &&
      PREVIEW_NOTICE.includes('not verified by a CAM sign-off tool') &&
      PREVIEW_NOTICE.includes('OpenPCB Preview');
    addCheck('certification-label', ok, `certified=false; notice="${PREVIEW_NOTICE}"`);
  }

  // 3. Per-file structural validation.
  for (const p of selectedOrdered) {
    if (p.kind === 'drill') {
      const kind = p.drillKind ?? 'PTH';
      const v = excellonResults.get(kind);
      if (!v) continue;
      addCheck(
        `excellon:${kind}`,
        v.ok,
        `Excellon 2, METRIC,TZ decimal mm: tools=[${v.stats.tools.map((t) => `${t.code}=${t.diameter}`).join(', ')}], hits=${v.stats.hits}, bounds=${fmtBounds(v.stats.bounds)}`,
        v.issues,
      );
    } else {
      const v = gerberResults.get(p.layer);
      if (!v) continue;
      addCheck(
        `gerber:${p.layer}`,
        v.ok,
        `RS-274X, units=${v.stats.units}: apertures=${v.stats.apertures}, draws=${v.stats.draws}, flashes=${v.stats.flashes}, regions=${v.stats.regions}, bounds=${fmtBounds(v.stats.bounds)}`,
        v.issues,
      );
    }
  }

  // 4. Cross-checks against PcbData.
  // 4a. Every gerber layer: parsed primitive total == model-expected item count.
  for (const p of selectedOrdered) {
    if (p.kind === 'drill') continue;
    const v = gerberResults.get(p.layer);
    if (!v) continue;
    const actual = v.stats.draws + v.stats.flashes + v.stats.regions;
    const expected = p.info.itemCount;
    const cIssues: string[] = [];
    if (actual !== expected) cIssues.push(`parsed primitives=${actual} but model-expected=${expected}`);
    addCheck(
      `items:${p.layer}`,
      actual === expected,
      `parsed primitives=${actual}; model-expected=${expected} (draws ${v.stats.draws} + flashes ${v.stats.flashes} + regions ${v.stats.regions})`,
      cIssues,
    );
    if (p.layer === 'Edge.Cuts') {
      const ex = outlineExpected(pcb);
      const ok = v.stats.draws === ex.draws && v.stats.flashes === ex.flashes && v.stats.regions === ex.regions;
      addCheck(
        'outline-counts',
        ok,
        `Edge.Cuts expected draws=${ex.draws}, flashes=${ex.flashes}, regions=${ex.regions}; parsed draws=${v.stats.draws}, flashes=${v.stats.flashes}, regions=${v.stats.regions}`,
        ok ? [] : ['parsed Edge.Cuts primitive mix differs from PcbData edgeCuts'],
      );
    }
  }
  // 4b. Copper layer breakdown: draws (tracks + arc tracks + copper-text strokes; zero-length track dots
  //     are flashes), flashes (vias + circle/orthogonal-rect pads; zero-length track dots), regions
  //     (rotated rect / roundrect / oval / fallback pads + saved zone fills).
  for (const p of selectedOrdered) {
    if (p.kind !== 'copper') continue;
    const v = gerberResults.get(p.layer);
    if (!v) continue;
    const ex = copperExpected(pcb, copper, p.layer, copperText);
    const cIssues: string[] = [];
    if (v.stats.draws !== ex.draws) cIssues.push(`draws parsed=${v.stats.draws} expected=${ex.draws}`);
    if (v.stats.flashes !== ex.flashes) cIssues.push(`flashes parsed=${v.stats.flashes} expected=${ex.flashes}`);
    if (v.stats.regions !== ex.regions) cIssues.push(`regions parsed=${v.stats.regions} expected=${ex.regions}`);
    addCheck(
      `copper-counts:${p.layer}`,
      cIssues.length === 0,
      `${p.layer}: tracks/arcs/text draws=${ex.draws}, vias+pad flashes=${ex.flashes}, pad/zone regions=${ex.regions}; parsed draws=${v.stats.draws}, flashes=${v.stats.flashes}, regions=${v.stats.regions}`,
      cIssues,
    );
  }
  // 4c. Mask openings: parsed flashes + regions == model-expected openings (pads only, no vias).
  for (const p of selectedOrdered) {
    if (p.kind !== 'mask') continue;
    const v = gerberResults.get(p.layer);
    if (!v) continue;
    const side: 'F' | 'B' = p.layer.startsWith('F.') ? 'F' : 'B';
    const ex = maskExpected(pcb, side, maskExpansionMm);
    const cIssues: string[] = [];
    if (v.stats.draws !== 0) cIssues.push(`mask layer unexpectedly has ${v.stats.draws} draw(s)`);
    if (v.stats.flashes !== ex.flashes) cIssues.push(`flashes parsed=${v.stats.flashes} expected=${ex.flashes}`);
    if (v.stats.regions !== ex.regions) cIssues.push(`regions parsed=${v.stats.regions} expected=${ex.regions}`);
    addCheck(
      `mask-counts:${p.layer}`,
      cIssues.length === 0,
      `${p.layer}: ${side}-side pad openings (expansion ${fmtMm(maskExpansionMm)} mm; vias tented) -> flashes=${ex.flashes}, regions=${ex.regions}; parsed flashes=${v.stats.flashes}, regions=${v.stats.regions}`,
      cIssues,
    );
  }
  // 4d. Silk: stroke/arc/circle/filled-polygon counts (text excluded; text is accounted in warnings).
  for (const p of selectedOrdered) {
    if (p.kind !== 'silk') continue;
    const v = gerberResults.get(p.layer);
    if (!v) continue;
    const ex = silkExpected(pcb, p.layer);
    const cIssues: string[] = [];
    if (v.stats.draws !== ex.draws) cIssues.push(`draws parsed=${v.stats.draws} expected=${ex.draws}`);
    if (v.stats.flashes !== ex.flashes) cIssues.push(`flashes parsed=${v.stats.flashes} expected=${ex.flashes}`);
    if (v.stats.regions !== ex.regions) cIssues.push(`regions parsed=${v.stats.regions} expected=${ex.regions}`);
    addCheck(
      `silk-counts:${p.layer}`,
      cIssues.length === 0,
      `${p.layer}: source graphics (text omitted: ${ex.texts}) -> draws=${ex.draws}, flashes=${ex.flashes}, regions=${ex.regions}; parsed draws=${v.stats.draws}, flashes=${v.stats.flashes}, regions=${v.stats.regions}`,
      cIssues,
    );
  }
  // 4e. Outline bbox: emitted Edge.Cuts centreline bounds == Y-flipped pcb.boardBBox within 0.01 mm.
  //     If the source outline contains arcs, model.ts boardBBox only covers the arc start/mid/end
  //     points (it ignores arc extrema), so we also compare against the full-geometry expectation
  //     (arc extrema + circle extents). Line/polygon/circle outlines must match boardBBox exactly.
  {
    if (!selected.has('outline')) {
      addCheck('outline-bbox', true, 'skipped: Edge.Cuts was not selected');
    } else {
      const v = gerberResults.get('Edge.Cuts');
      const got = v?.stats.bounds ?? null;
      const bb = pcb.boardBBox;
      const geom = outlineGeometryBounds(pcb);
      const tol = 0.01;
      const maxDelta = (a: GerberBounds, b: GerberBounds): number =>
        Math.max(Math.abs(a.x1 - b.x1), Math.abs(a.y1 - b.y1), Math.abs(a.x2 - b.x2), Math.abs(a.y2 - b.y2));
      if (!bb) {
        const ok = got === null && geom === null;
        addCheck(
          'outline-bbox',
          ok,
          `source boardBBox is null (no Edge.Cuts); emitted outline bounds=${fmtBounds(got)}; full-geometry expectation=${fmtBounds(geom)}`,
          ok ? [] : ['outline bounds exist without a source Edge.Cuts outline'],
        );
      } else if (!got || !geom) {
        addCheck('outline-bbox', false, `source boardBBox=${JSON.stringify(bb)} but emitted outline has no bounds`, ['outline Gerber has no geometry']);
      } else {
        const fromBBox: GerberBounds = { x1: bb.x1, y1: -bb.y2, x2: bb.x2, y2: -bb.y1 };
        const bboxDelta = maxDelta(got, fromBBox);
        const geomDelta = maxDelta(got, geom);
        const outArcCount = pcb.edgeCuts.filter(
          (g) => g.kind === 'arc' && g.points.length >= 3 && classifyArcPcb(g.points[0], g.points[1], g.points[2]) === 'arc',
        ).length;
        if (bboxDelta <= tol) {
          addCheck(
            'outline-bbox',
            true,
            `emitted Edge.Cuts bounds (Gerber Y=-pcbY) ${fmtBounds(got)} vs expected ${fmtBounds(fromBBox)} (source bbox x ${bb.x1}..${bb.x2}, y ${bb.y1}..${bb.y2}); max delta ${bboxDelta.toFixed(6)} mm (tolerance ${tol} mm)`,
          );
        } else if (geomDelta <= tol) {
          addCheck(
            'outline-bbox',
            true,
            `emitted Edge.Cuts bounds ${fmtBounds(got)} match full outline geometry ${fmtBounds(geom)} (delta ${geomDelta.toFixed(6)} mm). pcb.boardBBox ${fmtBounds(fromBBox)} differs by ${bboxDelta.toFixed(6)} mm because model.ts only uses arc start/mid/end points${outArcCount > 0 ? ` (${outArcCount} arc(s) on Edge.Cuts)` : ''}; this is a model bbox limitation, not a Gerber error.`,
          );
        } else {
          addCheck(
            'outline-bbox',
            false,
            `emitted Edge.Cuts bounds ${fmtBounds(got)} vs source bbox ${fmtBounds(fromBBox)} (delta ${bboxDelta.toFixed(6)} mm) and vs full geometry ${fmtBounds(geom)} (delta ${geomDelta.toFixed(6)} mm); tolerance ${tol} mm`,
            [`outline bbox mismatch: delta ${Math.min(bboxDelta, geomDelta).toFixed(6)} mm > ${tol} mm`],
          );
        }
      }
    }
  }
  // 4f. Drill hits == vias (positive drill) + thru_hole pads (positive drill); NPTH == np_thru_hole pads.
  {
    const pthSelected = selected.has('drill:PTH');
    const npthSelected = selected.has('drill:NPTH');
    if (!pthSelected && !npthSelected) {
      addCheck('drill-counts', true, 'skipped: drill was not selected');
      addCheck('drill-tools', true, 'skipped: drill was not selected');
    } else {
      const dIssues: string[] = [];
      const expPth = drillPlan.pth.length;
      const expNpth = drillPlan.npth.length;
      let ok = true;
      const parts: string[] = [];
      if (pthSelected) {
        const got = excellonResults.get('PTH')?.stats.hits ?? -1;
        if (got !== expPth) {
          ok = false;
          dIssues.push(`PTH hits parsed=${got} expected=${expPth}`);
        }
        parts.push(`PTH parsed=${got}, expected=${expPth} (${drillPlan.pthVias} vias + ${drillPlan.pthPads} thru_hole pads; drill>0)`);
      } else parts.push('PTH not selected');
      if (npthSelected) {
        const got = excellonResults.get('NPTH')?.stats.hits ?? -1;
        if (got !== expNpth) {
          ok = false;
          dIssues.push(`NPTH hits parsed=${got} expected=${expNpth}`);
        }
        parts.push(`NPTH parsed=${got}, expected=${expNpth} (${drillPlan.npthPads} np_thru_hole pads; drill>0)`);
      } else parts.push('NPTH not selected');
      addCheck('drill-counts', ok, parts.join('; '), dIssues);

      // Tool diameters and per-tool hit grouping vs model; validator already proves defined==used.
      const tIssues: string[] = [];
      let tok = true;
      const tParts: string[] = [];
      const checkTools = (kind: 'PTH' | 'NPTH', groups: DrillGroup[]): void => {
        if (kind === 'PTH' ? !pthSelected : !npthSelected) return;
        const v = excellonResults.get(kind);
        if (!v) {
          tok = false;
          tIssues.push(`${kind}: validator result missing`);
          return;
        }
        const gotD = v.stats.tools.map((t) => t.diameter);
        const expD = groups.map((g) => g.diameter);
        const same = gotD.length === expD.length && gotD.every((d, i) => Math.abs(d - expD[i]) < 1e-4);
        const ascending = gotD.every((d, i) => i === 0 || d >= gotD[i - 1]);
        if (!same) {
          tok = false;
          tIssues.push(`${kind}: tool diameters parsed=[${gotD.join(', ')}] expected=[${expD.join(', ')}]`);
        }
        const expHits = groups.map((g) => g.hits.length);
        const gotHits = v.toolHits.map((t) => t.hits);
        if (gotHits.length !== expHits.length || gotHits.some((h, i) => h !== expHits[i])) {
          tok = false;
          tIssues.push(`${kind}: per-tool hit counts parsed=[${gotHits.join(', ')}] expected=[${expHits.join(', ')}]`);
        }
        if (!ascending) {
          tok = false;
          tIssues.push(`${kind}: tool diameters are not sorted ascending`);
        }
        tParts.push(
          `${kind}: ${groups.length} tool(s) [${groups.map((g, i) => `T${i + 1} d=${g.diameter}mm x${g.hits.length}`).join(', ')}]; parsed tools=[${v.stats.tools.map((t) => `${t.code}=${t.diameter}`).join(', ')}]; total hits=${v.stats.hits}`,
        );
      };
      checkTools('PTH', pthGroups);
      checkTools('NPTH', npthGroups);
      addCheck('drill-tools', tok, tParts.join(' | '), tIssues);
    }
  }

  // 5. All selected layer files exist, are non-empty and have unique names.
  {
    const seen = new Set<string>();
    const fIssues: string[] = [];
    for (const f of files) {
      if (seen.has(f.name)) fIssues.push(`duplicate output file name ${f.name}`);
      seen.add(f.name);
      if (!f.content || f.content.length === 0) fIssues.push(`file ${f.name} is empty`);
      if (f.bytes !== utf8Bytes(f.content)) fIssues.push(`file ${f.name} byte count mismatch`);
    }
    if (!files.some((f) => f.name === 'manifest.json')) fIssues.push('manifest.json is missing from files');
    if (files.length !== layers.filter((l) => l.kind !== 'drill').length + plan.filter((p) => p.kind === 'drill' && selected.has(p.key)).length + 1) {
      fIssues.push('files count does not match selected layers + manifest');
    }
    addCheck('files', fIssues.length === 0, `${files.length} file(s): ${files.map((f) => f.name).join(', ')}`, fIssues);
  }

  const validationOk = checks.every((c) => c.ok) && issues.length === 0;
  return {
    jobName: prefix,
    files,
    layers,
    drills,
    stats,
    warnings,
    certified: false,
    notice: PREVIEW_NOTICE,
    validation: { ok: validationOk, checks, issues },
  };
}
