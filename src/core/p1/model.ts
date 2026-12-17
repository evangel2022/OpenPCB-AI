// SPDX-License-Identifier: Apache-2.0
// Real KiCad data model + parsers for P1-001 (pure, framework-free).
// Parses .kicad_pcb and .kicad_sch into structured data used by:
//   - netlist / component mapping (netlist.ts),
//   - BOM generation (bom.ts),
//   - OpenPCB Static Checks (checks.ts),
//   - Gerber / Excellon export (gerber.ts),
//   - transaction operations (structured rules in src-tauri/src/p1_tx.rs mirror these fields).
// IMPORTANT: this is OpenPCB's own parser of the saved KiCad files. It is NOT KiCad's
// official netlist/DRC/ERC engine. All results derived from it are labelled "OpenPCB 解析".
import { atom, atoms, boolAtom, child, children, head, num, parseSexpr, propertyMap, readAt, rotatePoint, type SExpr } from './sexpr';

/* ------------------------------- PCB model -------------------------------- */

export interface PcbNet {
  id: number;
  name: string;
}

export interface PcbPad {
  number: string;
  type: string; // smd | thru_hole | np_thru_hole | connect
  shape: string; // circle | rect | roundrect | oval | trapezoid | custom…
  x: number;
  y: number;
  /** absolute pad rotation (footprint rotation + pad local rotation), degrees */
  rot: number;
  w: number;
  h: number;
  drill: number | null;
  /** P1-002: KiCad `(drill ... (offset x y))` resolved to board coordinates (rotated with the pad).
   *  Optional so older cached/synthetic pad objects remain valid; exporter adds it to pad centre. */
  drillOffsetX?: number;
  drillOffsetY?: number;
  layers: string[];
  netId: number | null;
  netName: string;
  roundrectRratio: number | null;
  uuid: string;
}

export type PcbGraphic =
  | { kind: 'line'; layer: string; width: number; points: Array<[number, number]> }
  | { kind: 'polyline'; layer: string; width: number; closed: boolean; points: Array<[number, number]> }
  | { kind: 'polygon'; layer: string; width: number; filled: boolean; points: Array<[number, number]> }
  | { kind: 'circle'; layer: string; width: number; filled: boolean; center: [number, number]; radius: number }
  | { kind: 'arc'; layer: string; width: number; points: Array<[number, number]> } // start, mid, end
  | { kind: 'text'; layer: string; text: string; x: number; y: number; size: number };

export interface PcbFootprint {
  ref: string;
  value: string;
  libId: string;
  layer: string;
  x: number;
  y: number;
  rot: number;
  properties: Record<string, string>;
  attrs: string[];
  uuid: string;
  descr: string;
  tags: string;
  pads: PcbPad[];
  models: string[];
  graphics: PcbGraphic[];
}

export interface PcbTrack {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  layer: string;
  netId: number | null;
  netName: string;
  uuid: string;
}

export interface PcbArcTrack {
  start: [number, number];
  mid: [number, number];
  end: [number, number];
  width: number;
  layer: string;
  netId: number | null;
  netName: string;
  uuid: string;
}

export interface PcbVia {
  x: number;
  y: number;
  size: number;
  drill: number;
  layers: string[];
  netId: number | null;
  netName: string;
  uuid: string;
}

export interface PcbZoneFill {
  layer: string;
  points: Array<[number, number]>;
}

export interface PcbZone {
  netId: number | null;
  netName: string;
  layer: string;
  fills: PcbZoneFill[];
}

export interface PcbData {
  version: string | null;
  generator: string | null;
  layerNames: string[];
  copperLayers: string[];
  nets: PcbNet[];
  footprints: PcbFootprint[];
  tracks: PcbTrack[];
  arcTracks: PcbArcTrack[];
  vias: PcbVia[];
  zones: PcbZone[];
  graphics: PcbGraphic[];
  edgeCuts: PcbGraphic[];
  boardBBox: { x1: number; y1: number; x2: number; y2: number } | null;
}

function xfPoint(x: number, y: number, at: { x: number; y: number; rot: number }): [number, number] {
  const [dx, dy] = rotatePoint(x, y, at.rot);
  return [at.x + dx, at.y + dy];
}

function numOr(v: string | null | undefined, dflt: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}

function parseGraphic(node: SExpr[], transform?: { x: number; y: number; rot: number }): PcbGraphic | null {
  const h = head(node);
  if (!h) return null;
  const layer = atom(child(node, 'layer'), 1) ?? '';
  const stroke = child(node, 'stroke');
  const width = numOr(atom(child(stroke, 'width'), 1) ?? atom(child(node, 'width'), 1), 0.1);
  const tx = (p: [number, number]): [number, number] => (transform ? xfPoint(p[0], p[1], transform) : p);
  const readPts = (ptsNode: SExpr[] | null): Array<[number, number]> => {
    if (!ptsNode) return [];
    return children(ptsNode, 'xy').map((xy) => tx([num(xy, 1) ?? 0, num(xy, 2) ?? 0]));
  };
  const startNode = child(node, 'start');
  const endNode = child(node, 'end');
  const start: [number, number] | null = startNode ? tx([num(startNode, 1) ?? 0, num(startNode, 2) ?? 0]) : null;
  const end: [number, number] | null = endNode ? tx([num(endNode, 1) ?? 0, num(endNode, 2) ?? 0]) : null;
  switch (h) {
    case 'gr_line':
    case 'fp_line':
      if (start && end) return { kind: 'line', layer, width, points: [start, end] };
      return null;
    case 'gr_rect':
    case 'fp_rect': {
      if (!start || !end) return null;
      return { kind: 'polyline', layer, width, closed: true, points: [start, [end[0], start[1]], end, [start[0], end[1]]] };
    }
    case 'gr_circle':
    case 'fp_circle': {
      const centerNode = child(node, 'center');
      if (!centerNode || !end) return null;
      const cx = num(centerNode, 1) ?? 0;
      const cy = num(centerNode, 2) ?? 0;
      const c = tx([cx, cy]);
      const r = Math.hypot(end[0] - c[0], end[1] - c[1]);
      const fill = atom(child(node, 'fill'), 1);
      return { kind: 'circle', layer, width, filled: !!fill && fill !== 'none' && fill !== 'no', center: c, radius: r };
    }
    case 'gr_arc':
    case 'fp_arc': {
      const midNode = child(node, 'mid');
      if (!start || !midNode || !end) return null;
      return { kind: 'arc', layer, width, points: [start, tx([num(midNode, 1) ?? 0, num(midNode, 2) ?? 0]), end] };
    }
    case 'gr_poly':
    case 'fp_poly': {
      const pts = readPts(child(node, 'pts'));
      if (pts.length < 2) return null;
      const fill = atom(child(node, 'fill'), 1);
      const filled = !!fill && fill !== 'none' && fill !== 'no';
      return filled
        ? { kind: 'polygon', layer, width, filled: true, points: pts }
        : { kind: 'polyline', layer, width, closed: true, points: pts };
    }
    case 'gr_text':
    case 'fp_text': {
      const text = h === 'fp_text' ? atom(node, 2) ?? '' : atom(node, 1) ?? '';
      const at = readAt(node);
      if (!at) return null;
      const pos = transform ? xfPoint(at.x, at.y, transform) : ([at.x, at.y] as [number, number]);
      const sizeNode = child(child(child(node, 'effects'), 'font'), 'size');
      const size = num(sizeNode, 1) ?? 1;
      return { kind: 'text', layer, text, x: pos[0], y: pos[1], size };
    }
    default:
      return null;
  }
}

function bboxOfGraphics(graphics: PcbGraphic[]): PcbData['boardBBox'] {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x);
    y2 = Math.max(y2, y);
  };
  for (const g of graphics) {
    if (g.kind === 'circle') {
      add(g.center[0] - g.radius, g.center[1] - g.radius);
      add(g.center[0] + g.radius, g.center[1] + g.radius);
    } else if (g.kind === 'text') {
      add(g.x, g.y);
    } else {
      for (const p of g.points) add(p[0], p[1]);
    }
  }
  if (!Number.isFinite(x1)) return null;
  return { x1, y1, x2, y2 };
}

export function parsePcb(text: string): PcbData {
  const root = parseSexpr(text);
  if (head(root) !== 'kicad_pcb') throw new Error('不是有效的 .kicad_pcb 文件（缺少 kicad_pcb 根节点）');
  const version = atom(child(root, 'version'), 1);
  const generator = atom(child(root, 'generator'), 1);
  const layerNames: string[] = [];
  const copper: Array<{ id: number; name: string }> = [];
  // KiCad 9 layer entries look like `(0 "F.Cu" signal "top_cu")` — the layer number is the
  // first atom (index 0), the name is index 1, the type index 2 (no keyword head).
  for (const l of children(child(root, 'layers'))) {
    const id = Number(l[0]);
    const name = atom(l, 1);
    if (!name || !Number.isFinite(id)) continue;
    layerNames.push(name);
    if (/\.Cu$/i.test(name)) copper.push({ id, name });
  }
  // KiCad 9 layer numbers are not stack order (e.g. kit: F.Cu=0, In1=4, In2=6, B.Cu=2), so
  // order copper layers by physical stack: F.Cu, In1..InN, B.Cu.
  const stackRank = (name: string): number => {
    if (name === 'F.Cu') return 0;
    if (name === 'B.Cu') return 1_000_000;
    const m = /^In(\d+)\.Cu$/.exec(name);
    return m ? Number(m[1]) : 500_000;
  };
  copper.sort((a, b) => stackRank(a.name) - stackRank(b.name) || a.id - b.id);
  const nets: PcbNet[] = children(root, 'net').map((n) => ({ id: num(n, 1) ?? 0, name: atom(n, 2) ?? '' }));
  const netNameById = new Map<number, string>();
  for (const n of nets) netNameById.set(n.id, n.name);
  const netName = (id: number | null, fallback?: string | null): string => {
    if (id !== null && netNameById.has(id)) return netNameById.get(id)!;
    return fallback ?? '';
  };

  const footprints: PcbFootprint[] = [];
  for (const fp of children(root, 'footprint')) {
    const libId = atom(fp, 1) ?? '';
    const at = readAt(fp) ?? { x: 0, y: 0, rot: 0 };
    const props = propertyMap(fp);
    const attrs: string[] = [];
    for (const a of children(fp, 'attr')) attrs.push(...atoms(a, 1));
    const pads: PcbPad[] = [];
    for (const p of children(fp, 'pad')) {
      const number = atom(p, 1) ?? '';
      const type = atom(p, 2) ?? '';
      const shape = atom(p, 3) ?? '';
      const pat = readAt(p) ?? { x: 0, y: 0, rot: 0 };
      const [dx, dy] = rotatePoint(pat.x, pat.y, at.rot);
      const sizeNode = child(p, 'size');
      const drillNode = child(p, 'drill');
      const drillNums = drillNode ? atoms(drillNode, 1).map(Number).filter((v) => Number.isFinite(v)) : [];
      const offsetNode = drillNode ? child(drillNode, 'offset') : null;
      const padRot = (((at.rot + pat.rot) % 360) + 360) % 360;
      let drillOffsetX = 0;
      let drillOffsetY = 0;
      if (offsetNode) {
        const [ox, oy] = rotatePoint(num(offsetNode, 1) ?? 0, num(offsetNode, 2) ?? 0, padRot);
        drillOffsetX = ox;
        drillOffsetY = oy;
      }
      const netNode = child(p, 'net');
      const netId = netNode ? num(netNode, 1) : null;
      pads.push({
        number,
        type,
        shape,
        x: at.x + dx,
        y: at.y + dy,
        rot: padRot,
        w: num(sizeNode, 1) ?? 0,
        h: num(sizeNode, 2) ?? 0,
        drill: drillNums.length ? Math.max(...drillNums) : null,
        drillOffsetX,
        drillOffsetY,
        layers: atoms(child(p, 'layers') ?? [], 1),
        netId,
        netName: netName(netId, atom(netNode, 2)),
        roundrectRratio: num(child(p, 'roundrect_rratio'), 1),
        uuid: atom(child(p, 'uuid'), 1) ?? '',
      });
    }
    const graphics: PcbGraphic[] = [];
    for (const g of fp) {
      if (!Array.isArray(g)) continue;
      const gh = head(g);
      if (gh && gh.startsWith('fp_')) {
        const parsed = parseGraphic(g, at);
        if (parsed) graphics.push(parsed);
      }
    }
    footprints.push({
      ref: props.Reference ?? '',
      value: props.Value ?? '',
      libId,
      layer: atom(child(fp, 'layer'), 1) ?? 'F.Cu',
      x: at.x,
      y: at.y,
      rot: at.rot,
      properties: props,
      attrs,
      uuid: atom(child(fp, 'uuid'), 1) ?? '',
      descr: atom(child(fp, 'descr'), 1) ?? '',
      tags: atom(child(fp, 'tags'), 1) ?? '',
      pads,
      models: children(fp, 'model').map((m) => atom(m, 1) ?? '').filter(Boolean),
      graphics,
    });
  }

  const tracks: PcbTrack[] = [];
  const xyOf = (node: SExpr[] | null | undefined): [number, number] | null => {
    if (!node) return null;
    const x = num(node, 1);
    const y = num(node, 2);
    return x === null || y === null ? null : [x, y];
  };
  for (const s of children(root, 'segment')) {
    const a = xyOf(child(s, 'start'));
    const b = xyOf(child(s, 'end'));
    if (!a || !b) continue;
    const netNode = child(s, 'net');
    const netId = netNode ? num(netNode, 1) : null;
    tracks.push({
      x1: a[0],
      y1: a[1],
      x2: b[0],
      y2: b[1],
      width: num(child(s, 'width'), 1) ?? 0,
      layer: atom(child(s, 'layer'), 1) ?? '',
      netId,
      netName: netName(netId),
      uuid: atom(child(s, 'uuid'), 1) ?? '',
    });
  }
  const arcTracks: PcbArcTrack[] = [];
  for (const s of children(root, 'arc')) {
    const a = xyOf(child(s, 'start'));
    const m = xyOf(child(s, 'mid'));
    const b = xyOf(child(s, 'end'));
    if (!a || !m || !b) continue;
    const netNode = child(s, 'net');
    const netId = netNode ? num(netNode, 1) : null;
    arcTracks.push({
      start: a,
      mid: m,
      end: b,
      width: num(child(s, 'width'), 1) ?? 0,
      layer: atom(child(s, 'layer'), 1) ?? '',
      netId,
      netName: netName(netId),
      uuid: atom(child(s, 'uuid'), 1) ?? '',
    });
  }
  const vias: PcbVia[] = [];
  for (const v of children(root, 'via')) {
    const at = readAt(v);
    if (!at) continue;
    const netNode = child(v, 'net');
    const netId = netNode ? num(netNode, 1) : null;
    vias.push({
      x: at.x,
      y: at.y,
      size: num(child(v, 'size'), 1) ?? 0,
      drill: num(child(v, 'drill'), 1) ?? 0,
      layers: atoms(child(v, 'layers') ?? [], 1),
      netId,
      netName: netName(netId),
      uuid: atom(child(v, 'uuid'), 1) ?? '',
    });
  }
  const zones: PcbZone[] = [];
  for (const z of children(root, 'zone')) {
    const netNode = child(z, 'net');
    const netId = netNode ? num(netNode, 1) : null;
    const fills: PcbZoneFill[] = [];
    for (const f of children(z, 'filled_polygon')) {
      const layer = atom(child(f, 'layer'), 1) ?? '';
      const pts = children(child(f, 'pts'), 'xy').map((xy) => [num(xy, 1) ?? 0, num(xy, 2) ?? 0] as [number, number]);
      if (pts.length >= 3) fills.push({ layer, points: pts });
    }
    zones.push({
      netId,
      netName: netName(netId, atom(child(z, 'net_name'), 1)),
      layer: atom(child(z, 'layer'), 1) ?? '',
      fills,
    });
  }
  const graphics: PcbGraphic[] = [];
  for (const g of root) {
    if (!Array.isArray(g)) continue;
    const gh = head(g);
    if (gh && ['gr_line', 'gr_rect', 'gr_circle', 'gr_arc', 'gr_poly', 'gr_text'].includes(gh)) {
      const parsed = parseGraphic(g);
      if (parsed) graphics.push(parsed);
    }
  }
  const edgeCuts = graphics.filter((g) => g.layer === 'Edge.Cuts');
  return {
    version,
    generator,
    layerNames,
    copperLayers: copper.map((c) => c.name),
    nets,
    footprints,
    tracks,
    arcTracks,
    vias,
    zones,
    graphics,
    edgeCuts,
    boardBBox: bboxOfGraphics(edgeCuts),
  };
}

/* ---------------------------- Schematic model ----------------------------- */

export interface LibPin {
  number: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  unit: number;
}

export interface LibSymbol {
  libId: string;
  pins: LibPin[];
}

export interface SchPin {
  number: string;
  name: string;
  x: number;
  y: number;
}

export interface SchSymbol {
  ref: string;
  value: string;
  footprint: string;
  libId: string;
  x: number;
  y: number;
  rot: number;
  mirror: 'x' | 'y' | null;
  unit: number;
  dnp: boolean;
  inBom: boolean;
  onBoard: boolean;
  excludeFromSim: boolean;
  uuid: string;
  properties: Record<string, string>;
  pins: SchPin[];
}

export interface SchWire {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type SchLabelKind = 'label' | 'global_label' | 'hierarchical_label';
export interface SchLabel {
  kind: SchLabelKind;
  name: string;
  x: number;
  y: number;
}

export interface SchSheet {
  name: string;
  file: string;
  uuid: string;
  pins: Array<{ name: string; type: string; x: number; y: number }>;
}

export interface SchData {
  version: string | null;
  libSymbols: Map<string, LibSymbol>;
  symbols: SchSymbol[];
  wires: SchWire[];
  buses: SchWire[];
  labels: SchLabel[];
  junctions: Array<[number, number]>;
  noConnects: Array<[number, number]>;
  sheets: SchSheet[];
  busEntryCount: number;
}

function symbolPinAbs(libPin: LibPin, sym: { x: number; y: number; rot: number; mirror: 'x' | 'y' | null }): [number, number] {
  let px = libPin.x;
  let py = libPin.y;
  if (sym.mirror === 'x') py = -py;
  if (sym.mirror === 'y') px = -px;
  const th = (sym.rot * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);
  // symbol space is y-up; schematic space is y-down
  const x = sym.x + px * c - py * s;
  const y = sym.y - px * s - py * c;
  return [x, y];
}

export function parseSch(text: string): SchData {
  const root = parseSexpr(text);
  if (head(root) !== 'kicad_sch') throw new Error('不是有效的 .kicad_sch 文件（缺少 kicad_sch 根节点）');
  const version = atom(child(root, 'version'), 1);

  const libSymbols = new Map<string, LibSymbol>();
  const libNode = child(root, 'lib_symbols');
  if (libNode) {
    for (const ls of children(libNode, 'symbol')) {
      const libId = atom(ls, 1) ?? '';
      const pins: LibPin[] = [];
      const walk = (node: SExpr[], unit: number) => {
        for (const c of children(node)) {
          const h = head(c);
          if (h === 'pin') {
            const at = readAt(c);
            const number = atom(child(c, 'number'), 1) ?? '';
            const name = atom(child(c, 'name'), 1) ?? '';
            if (number) pins.push({ number, name, x: at?.x ?? 0, y: at?.y ?? 0, angle: at?.rot ?? 0, unit });
          } else if (h === 'symbol') {
            const sub = atom(c, 1) ?? '';
            const m = /_(\d+)_(\d+)$/.exec(sub);
            walk(c, m ? Number(m[1]) : unit);
          }
        }
      };
      walk(ls, 0);
      libSymbols.set(libId, { libId, pins });
    }
  }

  const symbols: SchSymbol[] = [];
  for (const s of children(root, 'symbol')) {
    const libId = atom(child(s, 'lib_id'), 1) ?? '';
    const at = readAt(s) ?? { x: 0, y: 0, rot: 0 };
    const mirrorAtom = atom(child(s, 'mirror'), 1);
    const mirror: 'x' | 'y' | null = mirrorAtom === 'x' || mirrorAtom === 'y' ? mirrorAtom : null;
    const unit = num(child(s, 'unit'), 1) ?? 1;
    const props = propertyMap(s);
    const lib = libSymbols.get(libId);
    const pinMap = new Map<string, LibPin>();
    if (lib) {
      for (const p of lib.pins) {
        if (p.unit !== 0 && p.unit !== unit) continue;
        const prev = pinMap.get(p.number);
        if (!prev || (prev.unit === 0 && p.unit === unit)) pinMap.set(p.number, p);
      }
    }
    const pins: SchPin[] = [];
    for (const p of pinMap.values()) {
      const [x, y] = symbolPinAbs(p, { x: at.x, y: at.y, rot: at.rot, mirror });
      pins.push({ number: p.number, name: p.name, x, y });
    }
    symbols.push({
      ref: props.Reference ?? '',
      value: props.Value ?? '',
      footprint: props.Footprint ?? '',
      libId,
      x: at.x,
      y: at.y,
      rot: at.rot,
      mirror,
      unit,
      dnp: boolAtom(atom(child(s, 'dnp'), 1), false),
      inBom: boolAtom(atom(child(s, 'in_bom'), 1), true),
      onBoard: boolAtom(atom(child(s, 'on_board'), 1), true),
      excludeFromSim: boolAtom(atom(child(s, 'exclude_from_sim'), 1), false),
      uuid: atom(child(s, 'uuid'), 1) ?? '',
      properties: props,
      pins,
    });
  }

  const wires: SchWire[] = [];
  for (const w of children(root, 'wire')) {
    const pts = children(child(w, 'pts'), 'xy').map((xy) => [num(xy, 1) ?? 0, num(xy, 2) ?? 0] as [number, number]);
    for (let i = 0; i + 1 < pts.length; i++) {
      wires.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1] });
    }
  }
  const buses: SchWire[] = [];
  for (const w of children(root, 'bus')) {
    const pts = children(child(w, 'pts'), 'xy').map((xy) => [num(xy, 1) ?? 0, num(xy, 2) ?? 0] as [number, number]);
    for (let i = 0; i + 1 < pts.length; i++) buses.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1] });
  }
  const labels: SchLabel[] = [];
  for (const kind of ['label', 'global_label', 'hierarchical_label'] as const) {
    for (const l of children(root, kind)) {
      const at = readAt(l);
      const name = atom(l, 1) ?? '';
      if (at && name) labels.push({ kind, name, x: at.x, y: at.y });
    }
  }
  const junctions: Array<[number, number]> = [];
  for (const j of children(root, 'junction')) {
    const at = readAt(j);
    if (at) junctions.push([at.x, at.y]);
  }
  const noConnects: Array<[number, number]> = [];
  for (const j of children(root, 'no_connect')) {
    const at = readAt(j);
    if (at) noConnects.push([at.x, at.y]);
  }
  const sheets: SchSheet[] = [];
  for (const sh of children(root, 'sheet')) {
    const props = propertyMap(sh);
    const pins = children(sh, 'pin')
      .map((p) => {
        const at = readAt(p);
        return { name: atom(p, 1) ?? '', type: atom(p, 2) ?? '', x: at?.x ?? 0, y: at?.y ?? 0 };
      })
      .filter((p) => p.name);
    sheets.push({
      name: props.Sheetname ?? '',
      file: props.Sheetfile ?? '',
      uuid: atom(child(sh, 'uuid'), 1) ?? '',
      pins,
    });
  }
  return {
    version,
    libSymbols,
    symbols,
    wires,
    buses,
    labels,
    junctions,
    noConnects,
    sheets,
    busEntryCount: children(root, 'bus_entry').length,
  };
}

/* ------------------------------ .kicad_pro -------------------------------- */

export interface P1DesignRules {
  minTrackWidth: number | null;
  minViaAnnularWidth: number | null;
  minViaDiameter: number | null;
  minThroughHoleDiameter: number | null;
  minClearance: number | null;
  minCopperEdgeClearance: number | null;
  trackWidths: number[];
  viaDimensions: Array<{ diameter: number; drill: number }>;
  netClasses: Array<{ name: string; trackWidth: number | null; clearance: number | null; viaDiameter: number | null; viaDrill: number | null }>;
}

export interface ProData {
  metaFilename: string | null;
  metaVersion: string | null;
  sheets: Array<[string, string]>;
  rules: P1DesignRules;
  raw: unknown;
}

export function parsePro(text: string): ProData {
  const empty: P1DesignRules = {
    minTrackWidth: null,
    minViaAnnularWidth: null,
    minViaDiameter: null,
    minThroughHoleDiameter: null,
    minClearance: null,
    minCopperEdgeClearance: null,
    trackWidths: [],
    viaDimensions: [],
    netClasses: [],
  };
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    const meta = (raw.meta ?? {}) as Record<string, unknown>;
    const sheetsRaw = Array.isArray(raw.sheets) ? (raw.sheets as unknown[]) : [];
    const sheets = sheetsRaw
      .filter((s): s is [string, string] => Array.isArray(s) && s.length >= 2 && typeof s[1] === 'string')
      .map((s) => [String(s[0]), String(s[1])] as [string, string]);
    const board = (raw.board ?? {}) as Record<string, unknown>;
    const ds = (board.design_settings ?? {}) as Record<string, unknown>;
    const rulesRaw = (ds.rules ?? {}) as Record<string, unknown>;
    const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const netSettings = (raw.net_settings ?? {}) as Record<string, unknown>;
    const classesRaw = Array.isArray(netSettings.classes) ? (netSettings.classes as Array<Record<string, unknown>>) : [];
    const netClasses = classesRaw.map((c) => ({
      name: String(c.name ?? ''),
      trackWidth: n(c.track_width),
      clearance: n(c.clearance),
      viaDiameter: n(c.via_diameter),
      viaDrill: n(c.via_drill),
    }));
    const trackWidths = Array.isArray(ds.track_widths) ? (ds.track_widths as unknown[]).filter((v): v is number => typeof v === 'number') : [];
    const viaDimensions = Array.isArray(ds.via_dimensions)
      ? (ds.via_dimensions as Array<Record<string, unknown>>)
          .map((v) => ({ diameter: n(v.diameter) ?? 0, drill: n(v.drill) ?? 0 }))
          .filter((v) => v.diameter > 0)
      : [];
    return {
      metaFilename: typeof meta.filename === 'string' ? meta.filename : null,
      metaVersion: meta.version !== undefined ? String(meta.version) : null,
      sheets,
      rules: {
        minTrackWidth: n(rulesRaw.min_track_width),
        minViaAnnularWidth: n(rulesRaw.min_via_annular_width),
        minViaDiameter: n(rulesRaw.min_via_diameter),
        minThroughHoleDiameter: n(rulesRaw.min_through_hole_diameter),
        minClearance: n(rulesRaw.min_clearance),
        minCopperEdgeClearance: n(rulesRaw.min_copper_edge_clearance),
        trackWidths,
        viaDimensions,
        netClasses,
      },
      raw,
    };
  } catch {
    return { metaFilename: null, metaVersion: null, sheets: [], rules: empty, raw: null };
  }
}

/* ------------------------------- utilities -------------------------------- */

/** Natural sort for reference designators (R1, R2, R10…). */
export function naturalCompareRef(a: string, b: string): number {
  const ra = /^([A-Za-z#_]+)(\d*)(.*)$/.exec(a);
  const rb = /^([A-Za-z#_]+)(\d*)(.*)$/.exec(b);
  if (!ra || !rb) return a.localeCompare(b);
  if (ra[1] !== rb[1]) return ra[1].localeCompare(rb[1]);
  const na = Number(ra[2] || 0);
  const nb = Number(rb[2] || 0);
  if (na !== nb) return na - nb;
  return ra[3].localeCompare(rb[3]);
}

export interface PinRef {
  ref: string;
  pin: string;
}
