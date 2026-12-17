// SPDX-License-Identifier: Apache-2.0
// PCB 2D canvas renderer (Canvas 2D). Draws the demo board from the unified model with
// professional, CAD-style vector detail. The renderer only reads model state + UI state;
// it performs no EDA computation.
//
// Visual conventions (see docs/GRAPHICS_STANDARD.md):
//  - Board outline Edge.Cuts: rounded rectangle, yellow #e8c547 with subtle inner glow.
//  - F.Cu: red #e04848, B.Cu: blue #3b82f6; active layer drawn at full strength, others dimmed.
//  - Tracks: stroked with round caps + a bright center sheen line; width is true to the model.
//  - Pads: true pad shape (rect / roundrect / circle / oval), copper fill with a fine bright
//    edge; SMD pads sit on the top side, through-hole pads show a dark drill hole + annular ring.
//  - Vias: copper annular ring + dark drill hole; selected/highlighted ring glowing.
//  - Silkscreen: thin white/light strokes clipped to the board; reference designators in a
//    small "chip" so they stay legible; pin-1 dots are drawn from the footprint silkscreen data.
//  - Copper pours: translucent net-tinted fill with a hatched edge, clipped to the board.
import type { Board, BoardLayer, Footprint, LayerId, Net, NetClass, Pad } from '../../core/model/entities';

export const PX_PER_MM = 12; // base scale: 12 px per mm at zoom = 1
export const BOARD_MARGIN_MM = 3.2;

export interface PcbView {
  zoom: number;
  panX: number; // screen px offset
  panY: number;
}

export interface PcbRenderState {
  board: Board;
  nets: Net[];
  netClasses: NetClass[];
  activeLayer: LayerId;
  activeNetId: string | null;
  hoverId: string | null;
  selectionIds: string[];
  selectionType: string | null;
  ratsnestVisible: boolean;
  gridVisible: boolean;
  tool: string;
  routePoints: Array<{ x: number; y: number }>;
  routeNetId: string | null;
  routeLayer: LayerId;
  routeWidthMm: number;
  measureStart: { x: number; y: number } | null;
  measureEnd: { x: number; y: number } | null;
  cursorMm: { x: number; y: number } | null;
}

export interface BoardTransform {
  originX: number; // screen X of board origin (0,0)
  originY: number;
  scale: number; // px per mm
  toMm: (sx: number, sy: number) => { x: number; y: number };
  toScreen: (xmm: number, ymm: number) => { x: number; y: number };
}

/**
 * Compute the px-per-mm scale that makes the whole board (plus margin) fit inside the canvas.
 * Used to derive a responsive "fit zoom": a wide canvas can show the board larger than the
 * default 12 px/mm; a narrow canvas shrinks it so the board is never clipped.
 */
export function fitScale(canvasW: number, canvasH: number, board: Board): number {
  // Reserve a comfortable margin on every side so the board outline, reference designators and
  // the cursor HUD never touch the canvas edges.
  const availW = Math.max(120, canvasW - 96);
  const availH = Math.max(120, canvasH - 104);
  return Math.min(availW / board.widthMm, availH / board.heightMm, 40);
}

/** The zoom value (relative to PX_PER_MM) that fits the board in the canvas. */
export function fitZoom(canvasW: number, canvasH: number, board: Board): number {
  return Math.max(0.35, Math.min(7, fitScale(canvasW, canvasH, board) / PX_PER_MM));
}

export function makeTransform(canvasW: number, canvasH: number, board: Board, view: PcbView, baseScale?: number): BoardTransform {
  const scale = (baseScale ?? PX_PER_MM) * view.zoom;
  const boardW = board.widthMm * scale;
  const boardH = board.heightMm * scale;
  const originX = canvasW / 2 - boardW / 2 + view.panX;
  const originY = canvasH / 2 - boardH / 2 + view.panY;
  return {
    originX,
    originY,
    scale,
    toMm: (sx, sy) => ({ x: (sx - originX) / scale, y: (sy - originY) / scale }),
    toScreen: (xmm, ymm) => ({ x: originX + xmm * scale, y: originY + ymm * scale }),
  };
}

const NM = 1_000_000;
const toMm = (nm: number) => nm / NM;

export interface HitInfo {
  type: 'footprint' | 'pad' | 'track' | 'via' | 'zone' | 'outline' | 'none';
  id: string;
  parentId?: string;
  label: string;
}

/** Hit-test in mm coordinates against the board model (top-most first). */
export function hitTest(mmX: number, mmY: number, board: Board, toleranceMm = 0.35): HitInfo {
  // vias
  for (let i = board.vias.length - 1; i >= 0; i--) {
    const v = board.vias[i];
    const r = Math.max(toMm(v.diameter) / 2, 0.25) + toleranceMm * 0.6;
    if (Math.hypot(mmX - toMm(v.x), mmY - toMm(v.y)) <= r) return { type: 'via', id: v.id, label: `Via (${toMm(v.x).toFixed(2)}, ${toMm(v.y).toFixed(2)})` };
  }
  // pads (within footprints)
  for (let i = board.footprints.length - 1; i >= 0; i--) {
    const fp = board.footprints[i];
    for (const p of fp.pads) {
      const px = toMm(p.x);
      const py = toMm(p.y);
      const hw = toMm(p.width) / 2;
      const hh = toMm(p.height) / 2;
      if (Math.abs(mmX - px) <= hw + toleranceMm * 0.25 && Math.abs(mmY - py) <= hh + toleranceMm * 0.25) {
        return { type: 'pad', id: p.id, parentId: fp.id, label: `Pad ${p.number} · ${fp.reference}` };
      }
    }
  }
  // tracks
  for (let i = board.tracks.length - 1; i >= 0; i--) {
    const t = board.tracks[i];
    const d = pointSegDist(mmX, mmY, toMm(t.x1), toMm(t.y1), toMm(t.x2), toMm(t.y2));
    if (d <= Math.max(toMm(t.width) / 2, 0.08) + toleranceMm * 0.5) {
      return { type: 'track', id: t.id, label: `Track ${t.name}` };
    }
  }
  // footprint body (courtyard)
  for (let i = board.footprints.length - 1; i >= 0; i--) {
    const fp = board.footprints[i];
    if (mmX >= toMm(fp.x) - toMm(fp.courtyard.w) / 2 && mmX <= toMm(fp.x) + toMm(fp.courtyard.w) / 2 && mmY >= toMm(fp.y) - toMm(fp.courtyard.h) / 2 && mmY <= toMm(fp.y) + toMm(fp.courtyard.h) / 2) {
      return { type: 'footprint', id: fp.id, label: `Footprint ${fp.reference}` };
    }
  }
  // zones
  for (let i = board.zones.length - 1; i >= 0; i--) {
    const z = board.zones[i];
    if (pointInPolygon(mmX, mmY, z.outline.map((p) => ({ x: toMm(p.x), y: toMm(p.y) })))) {
      return { type: 'zone', id: z.id, label: `Zone ${z.name}` };
    }
  }
  return { type: 'none', id: '', label: '' };
}

export function pointSegDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function pointInPolygon(x: number, y: number, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/* ----------------------------------------------------------------------------
 * Drawing helpers
 * -------------------------------------------------------------------------- */

/** Board outline paths designed per layer; rounded corners for Edge.Cuts. */
function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(Math.max(0, r), w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function boardOutlinePath(ctx: CanvasRenderingContext2D, board: Board, tr: BoardTransform, inset = 0) {
  const r = Math.max(0, board.outline.cornerRadiusMm - inset);
  const x0 = tr.toScreen(inset, inset).x;
  const y0 = tr.toScreen(inset, inset).y;
  const x1 = tr.toScreen(board.widthMm - inset, board.heightMm - inset).x;
  const y1 = tr.toScreen(board.widthMm - inset, board.heightMm - inset).y;
  const rr = Math.max(0, r * tr.scale);
  ctx.beginPath();
  ctx.moveTo(x0 + rr, y0);
  ctx.lineTo(x1 - rr, y0);
  ctx.arcTo(x1, y0, x1, y0 + rr, rr);
  ctx.lineTo(x1, y1 - rr);
  ctx.arcTo(x1, y1, x1 - rr, y1, rr);
  ctx.lineTo(x0 + rr, y1);
  ctx.arcTo(x0, y1, x0, y1 - rr, rr);
  ctx.lineTo(x0, y0 + rr);
  ctx.arcTo(x0, y0, x0 + rr, y0, rr);
  ctx.closePath();
}

/** Subtle background "desk mat" texture so the canvas reads like a CAD editor, not a flat box. */
function drawDeskFloor(ctx: CanvasRenderingContext2D, w: number, h: number, tr: BoardTransform) {
  ctx.fillStyle = '#0c1015';
  ctx.fillRect(0, 0, w, h);
  // soft radial vignette
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.15, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(28, 40, 56, 0.28)');
  g.addColorStop(1, 'rgba(8, 10, 14, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // faint world grid beyond the board
  const marginPx = 0;
  ctx.save();
  ctx.strokeStyle = 'rgba(120, 140, 160, 0.045)';
  ctx.lineWidth = 1;
  const step = 2 * tr.scale;
  if (step > 3) {
    for (let x = tr.originX % step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, h);
      ctx.stroke();
    }
    for (let y = tr.originY % step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(w, Math.round(y) + 0.5);
      ctx.stroke();
    }
  }
  ctx.restore();
  void marginPx;
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, board: Board, tr: BoardTransform, gridMm: number, gridVisible: boolean) {
  drawDeskFloor(ctx, w, h, tr);

  // Board area fill (very dark green-black, slightly lifted from the desk)
  const b0 = tr.toScreen(0, 0);
  const bw = board.widthMm * tr.scale;
  const bh = board.heightMm * tr.scale;
  ctx.save();
  boardOutlinePath(ctx, board, tr, 0);
  ctx.fillStyle = '#0b1a15';
  ctx.fill();
  ctx.restore();

  // Grid over the board (aligned to board origin, extends across the viewport)
  if (gridVisible) {
    const minor = gridMm;
    const major = gridMm * 5;
    const startX = Math.floor((0 - tr.originX) / tr.scale / minor) * minor;
    const endX = Math.ceil((w - tr.originX) / tr.scale / minor) * minor;
    const startY = Math.floor((0 - tr.originY) / tr.scale / minor) * minor;
    const endY = Math.ceil((h - tr.originY) / tr.scale / minor) * minor;
    ctx.save();
    ctx.lineWidth = 1;
    for (let x = startX; x <= endX + 1e-6; x += minor) {
      const sx = tr.toScreen(x, 0).x;
      const isMajor = Math.abs(x / major - Math.round(x / major)) < 1e-6;
      ctx.strokeStyle = isMajor ? 'rgba(120, 150, 175, 0.15)' : 'rgba(120, 150, 175, 0.055)';
      ctx.beginPath();
      ctx.moveTo(Math.round(sx) + 0.5, 0);
      ctx.lineTo(Math.round(sx) + 0.5, h);
      ctx.stroke();
    }
    for (let y = startY; y <= endY + 1e-6; y += minor) {
      const sy = tr.toScreen(0, y).y;
      const isMajor = Math.abs(y / major - Math.round(y / major)) < 1e-6;
      ctx.strokeStyle = isMajor ? 'rgba(120, 150, 175, 0.15)' : 'rgba(120, 150, 175, 0.055)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(sy) + 0.5);
      ctx.lineTo(w, Math.round(sy) + 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Board outline (Edge.Cuts): rounded rect, yellow line + soft glow + corner ticks.
  const outlineVisible = board.layers.find((l) => l.id === 'Edge.Cuts')?.visible ?? true;
  if (outlineVisible) {
    ctx.save();
    boardOutlinePath(ctx, board, tr, 0);
    ctx.shadowColor = 'rgba(232, 197, 71, 0.45)';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#e8c547';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
    // inner dashed line = keep-out marking (Edge.Cuts inner)
    ctx.save();
    boardOutlinePath(ctx, board, tr, 0.15);
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(232, 197, 71, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    // origin corner tick marks
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    const tick = Math.min(14, 0.6 * tr.scale);
    const c0 = tr.toScreen(0, 0);
    ctx.beginPath();
    ctx.moveTo(c0.x - tick, c0.y);
    ctx.lineTo(c0.x, c0.y);
    ctx.lineTo(c0.x, c0.y - tick);
    ctx.stroke();
    ctx.restore();
    void b0;
    void bw;
    void bh;
  }
}

// Layer color mapping for footpads/silkscreen; layer visibility lookup.
function isLayerVisible(layers: BoardLayer[], id: LayerId): boolean {
  return layers.find((l) => l.id === id)?.visible ?? true;
}

/* ----------------------------------------------------------------------------
 * Main render
 * -------------------------------------------------------------------------- */

export function renderPcb(ctx: CanvasRenderingContext2D, w: number, h: number, tr: BoardTransform, s: PcbRenderState): void {
  const { board } = s;
  const layers = board.layers;
  const activeLayer = s.activeLayer;
  const netMap = new Map(s.nets.map((n) => [n.id, n]));

  drawGrid(ctx, w, h, board, tr, board.gridMm, s.gridVisible);

  /* ---------- copper pour (zones): clipped to board, net-tinted, hatched edge ---------- */
  ctx.save();
  boardOutlinePath(ctx, board, tr, board.edgeClearanceMm * 0.25);
  ctx.clip();
  for (const z of board.zones) {
    if (!isLayerVisible(layers, z.layer)) continue;
    const isActive = z.layer === activeLayer;
    const net = netMap.get(z.netId);
    const base = z.layer === 'F.Cu' ? '#c8443c' : '#3b73d8';
    ctx.save();
    ctx.beginPath();
    z.outline.forEach((p, i) => {
      const sp = tr.toScreen(toMm(p.x), toMm(p.y));
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();
    // fill tinted by net colour when known
    ctx.fillStyle = net ? hexA(net.color, isActive ? 0.16 : 0.08) : hexA(base, isActive ? 0.16 : 0.08);
    ctx.fill();
    // hatched boundary (diagonal)
    ctx.strokeStyle = net ? hexA(net.color, isActive ? 0.55 : 0.28) : hexA(base, isActive ? 0.55 : 0.28);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();
    // diagonal hatch lines
    const x0 = tr.toScreen(0, 0).x - tr.scale * 2;
    const y0 = tr.toScreen(0, 0).y - tr.scale * 2;
    const x1 = tr.toScreen(board.widthMm, board.heightMm).x + tr.scale * 2;
    const y1 = tr.toScreen(board.widthMm, board.heightMm).y + tr.scale * 2;
    ctx.strokeStyle = net ? hexA(net.color, isActive ? 0.1 : 0.05) : hexA(base, isActive ? 0.1 : 0.05);
    ctx.lineWidth = 1;
    const hatchStep = Math.max(6, 0.9 * tr.scale);
    for (let d = x0 - (y1 - y0); d < x1 + (y1 - y0); d += hatchStep) {
      ctx.beginPath();
      ctx.moveTo(d, y1);
      ctx.lineTo(d + (y1 - y0), y0);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  /* ---------- footprints: silkscreen + courtyard ---------- */
  ctx.save();
  boardOutlinePath(ctx, board, tr, 0);
  ctx.clip();
  for (const fp of board.footprints) {
    const cx = toMm(fp.x);
    const cy = toMm(fp.y);
    renderFootprintSilk(ctx, fp, tr);
    // courtyard (dim dashed; rotated with footprint)
    const c = fp.courtyard;
    const rot = fp.rotation;
    const cos = rot === 0 ? 1 : rot === 180 ? -1 : 0;
    const sin = rot === 90 ? 1 : rot === 270 ? -1 : 0;
    const local = (lx: number, ly: number) => ({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });
    const corners = [
      local(toMm(c.x), toMm(c.y)),
      local(toMm(c.x) + toMm(c.w), toMm(c.y)),
      local(toMm(c.x) + toMm(c.w), toMm(c.y) + toMm(c.h)),
      local(toMm(c.x), toMm(c.y) + toMm(c.h)),
    ].map((p) => tr.toScreen(p.x, p.y));
    ctx.save();
    ctx.strokeStyle = fp.annotations?.length ? 'rgba(240, 180, 41, 0.5)' : 'rgba(139, 152, 168, 0.32)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  /* ---------- pads ---------- */
  for (const fp of board.footprints) {
    for (const pad of fp.pads) {
      renderPad(ctx, tr, pad, s, activeLayer);
    }
  }

  /* ---------- tracks ---------- */
  const orderedTracks = [...board.tracks].sort((a, b) => {
    const rank = (l: LayerId) => (l === 'B.Cu' ? 0 : l === activeLayer ? 2 : 1);
    return rank(a.layer) - rank(b.layer);
  });
  for (const t of orderedTracks) {
    if (!isLayerVisible(layers, t.layer)) continue;
    renderTrack(ctx, tr, t, s, activeLayer, netMap);
  }

  /* ---------- vias ---------- */
  for (const v of board.vias) {
    renderVia(ctx, tr, v, s, netMap);
  }

  /* ---------- footprints: ref designators ---------- */
  for (const fp of board.footprints) {
    const isSelected = s.selectionType === 'footprint' && s.selectionIds.includes(fp.id);
    const isHover = s.hoverId === fp.id || (s.selectionType === 'pad' && s.selectionIds.some((id) => id.startsWith(`pad:${fp.reference}:`)));
    const isNetHit = !!s.activeNetId && fp.pads.some((p) => p.netId === s.activeNetId);
    const cx = toMm(fp.x);
    const cy = toMm(fp.y);

    if (isSelected || isHover || isNetHit) {
      const c = fp.courtyard;
      const cs = tr.toScreen(cx + toMm(c.x), cy + toMm(c.y));
      ctx.save();
      ctx.strokeStyle = isSelected ? '#ffd166' : isHover ? 'rgba(255, 255, 255, 0.75)' : 'rgba(59, 158, 255, 0.7)';
      ctx.lineWidth = isSelected ? 2.2 : 1.2;
      ctx.setLineDash(isSelected ? [] : [4, 2]);
      ctx.strokeRect(cs.x - 2, cs.y - 2, toMm(c.w) * tr.scale + 4, toMm(c.h) * tr.scale + 4);
      ctx.restore();
    }
    const anchor = refAnchor(fp, tr);
    ctx.save();
    ctx.font = '600 11px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = fp.reference;
    const tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(10, 14, 19, 0.78)';
    roundRectPath(ctx, anchor.x - tw / 2, anchor.y - 8, tw, 16, 3);
    ctx.fill();
    ctx.fillStyle = isSelected ? '#ffd166' : '#e6edf5';
    ctx.fillText(label, anchor.x, anchor.y + 0.5);
    if (isSelected) {
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.8)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, anchor.x - tw / 2, anchor.y - 8, tw, 16, 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- ratsnest / unconnected flylines ---------- */
  if (s.ratsnestVisible) {
    drawRatsnest(ctx, tr, board, s);
  }

  /* ---------- selection overlays ---------- */
  for (const fp of board.footprints) {
    for (const pad of fp.pads) {
      const isSel = s.selectionType === 'pad' && s.selectionIds.includes(pad.id);
      if (!isSel) continue;
      const sp = tr.toScreen(toMm(pad.x), toMm(pad.y));
      const pw = toMm(pad.width) * tr.scale;
      const ph = toMm(pad.height) * tr.scale;
      ctx.save();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(sp.x - pw / 2 - 2.5, sp.y - ph / 2 - 2.5, pw + 5, ph + 5);
      ctx.restore();
    }
  }
  if (s.selectionType === 'outline') {
    ctx.save();
    boardOutlinePath(ctx, board, tr, 0);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  /* ---------- routing preview ---------- */
  if (s.tool === 'route' && s.routePoints.length > 0) {
    const net = netMap.get(s.routeNetId ?? s.activeNetId ?? '');
    const color = net?.color ?? '#62b6ff';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, s.routeWidthMm * tr.scale);
    ctx.lineCap = 'round';
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    s.routePoints.forEach((pt, i) => {
      const sp = tr.toScreen(pt.x, pt.y);
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    if (s.cursorMm) {
      const cp = tr.toScreen(s.cursorMm.x, s.cursorMm.y);
      ctx.lineTo(cp.x, cp.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const pt of s.routePoints) {
      const sp = tr.toScreen(pt.x, pt.y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- measure overlay ---------- */
  if (s.measureStart) {
    const a = tr.toScreen(s.measureStart.x, s.measureStart.y);
    const b = s.measureEnd ? tr.toScreen(s.measureEnd.x, s.measureEnd.y) : s.cursorMm ? tr.toScreen(s.cursorMm.x, s.cursorMm.y) : null;
    ctx.save();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, 4, 0, Math.PI * 2);
    ctx.stroke();
    if (b) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const dx = (b.x - a.x) / tr.scale;
      const dy = (b.y - a.y) / tr.scale;
      const dist = Math.hypot(dx, dy);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const label = `${dist.toFixed(2)} mm`;
      ctx.font = '600 11px "Cascadia Code", Consolas, monospace';
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(12, 16, 21, 0.92)';
      roundRectPath(ctx, mx - tw / 2, my - 20, tw, 18, 4);
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1;
      roundRectPath(ctx, mx - tw / 2, my - 20, tw, 18, 4);
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my - 10.5);
    }
    ctx.restore();
  }

  /* ---------- origin marker ---------- */
  const origin = tr.toScreen(0, 0);
  ctx.save();
  ctx.strokeStyle = 'rgba(120, 200, 255, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(origin.x - 8, origin.y);
  ctx.lineTo(origin.x + 8, origin.y);
  ctx.moveTo(origin.x, origin.y - 8);
  ctx.lineTo(origin.x, origin.y + 8);
  ctx.stroke();
  ctx.fillStyle = 'rgba(120, 200, 255, 0.9)';
  ctx.beginPath();
  ctx.arc(origin.x, origin.y, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  /* ---------- cursor crosshair ---------- */
  if (s.cursorMm && (s.tool === 'route' || s.tool === 'measure' || s.tool === 'via' || s.tool === 'zone' || s.tool === 'highlight' || s.tool === 'inspect' || s.tool === 'delete')) {
    const cp = tr.toScreen(s.cursorMm.x, s.cursorMm.y);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cp.x, 0);
    ctx.lineTo(cp.x, h);
    ctx.moveTo(0, cp.y);
    ctx.lineTo(w, cp.y);
    ctx.stroke();
    ctx.restore();
  }
}

/* ----------------------------------------------------------------------------
 * Element renderers
 * -------------------------------------------------------------------------- */

function hexA(hex: string, alpha: number): string {
  // Accept #rrggbb and fall back to a neutral blue when the color is not hex.
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(120,160,220,${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function renderPad(ctx: CanvasRenderingContext2D, tr: BoardTransform, pad: Pad, s: PcbRenderState, activeLayer: LayerId) {
  const px = toMm(pad.x);
  const py = toMm(pad.y);
  const sp = tr.toScreen(px, py);
  const pw = toMm(pad.width) * tr.scale;
  const ph = toMm(pad.height) * tr.scale;
  if (pw < 0.5 || ph < 0.5) return;
  const isHole = pad.type === 'thru_hole' || pad.type === 'np_thru_hole';
  const onActive = isHole || pad.layers === '*.Cu' || pad.layers === activeLayer || pad.layers === 'F.Cu';
  const net = s.nets.find((n) => n.id === pad.netId);
  const isNetHighlight = !!s.activeNetId && s.activeNetId === pad.netId;
  const isSelected = s.selectionType === 'pad' && s.selectionIds.includes(pad.id);
  const isHoverPad = s.hoverId === pad.id;

  // Copper colour: pads take the net colour on the active copper layer when highlighted,
  // otherwise classic gold (F.Cu / thru-hole) or blue (B.Cu only).
  let fill = pad.layers === 'B.Cu' && activeLayer === 'B.Cu' ? '#d9a63c' : '#e0b34a';
  let edge = 'rgba(255, 227, 156, 0.92)';
  if (pad.layers === 'B.Cu' && activeLayer !== 'B.Cu') {
    fill = '#3b73d8';
    edge = 'rgba(140, 180, 255, 0.85)';
  }
  if (isNetHighlight && net) {
    fill = net.color;
    edge = 'rgba(255, 255, 255, 0.95)';
  }
  const alpha = onActive ? 1 : 0.32;

  ctx.save();
  ctx.globalAlpha = alpha;
  if (isNetHighlight) {
    ctx.shadowColor = net?.color ?? '#fff';
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = fill;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.1;

  if (pad.shape === 'circle') {
    const r = Math.min(pw, ph) / 2;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pad.shape === 'oval') {
    roundRectPath(ctx, sp.x - pw / 2, sp.y - ph / 2, pw, ph, Math.min(pw, ph) / 2);
    ctx.fill();
    ctx.stroke();
  } else if (pad.shape === 'roundrect') {
    const r = Math.min(toMm(pad.shapeRadius ?? 0) * tr.scale, Math.min(pw, ph) / 2 * 0.92);
    roundRectPath(ctx, sp.x - pw / 2, sp.y - ph / 2, pw, ph, r);
    ctx.fill();
    ctx.stroke();
  } else {
    const r = Math.min(2, Math.min(pw, ph) / 6);
    roundRectPath(ctx, sp.x - pw / 2, sp.y - ph / 2, pw, ph, r);
    ctx.fill();
    ctx.stroke();
  }
  // pad number (only when the pad is big enough to be readable)
  if (pw >= 12 && ph >= 9) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(20, 14, 4, 0.82)';
    ctx.font = `700 ${Math.min(10, Math.max(7, Math.min(pw, ph) * 0.42))}px "Cascadia Code", Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pad.number, sp.x, sp.y + 0.5);
  }
  if (isHole) {
    // drill hole: dark hole with a subtle inner ring
    const dr = Math.max(1.6, toMm(pad.drill ?? 0) * tr.scale * 0.5);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#05070a';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, dr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 215, 230, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, dr, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (isSelected || isHoverPad) {
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = isSelected ? '#ffd166' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash(isSelected ? [] : [3, 2]);
    const m = 2.5;
    ctx.strokeRect(sp.x - pw / 2 - m, sp.y - ph / 2 - m, pw + m * 2, ph + m * 2);
  }
  ctx.restore();
}

function renderTrack(ctx: CanvasRenderingContext2D, tr: BoardTransform, t: Board['tracks'][number], s: PcbRenderState, activeLayer: LayerId, netMap: Map<string, Net>) {
  const p1 = tr.toScreen(toMm(t.x1), toMm(t.y1));
  const p2 = tr.toScreen(toMm(t.x2), toMm(t.y2));
  const net = netMap.get(t.netId);
  const isHighlighted = !!s.activeNetId && s.activeNetId === t.netId;
  const isSelected = s.selectionType === 'track' && s.selectionIds.includes(t.id);
  const isHover = s.hoverId === t.id;
  const layerColor = t.layer === 'F.Cu' ? '#e04848' : '#3b82f6';
  const color = net ? net.color : layerColor;
  const dimmed = t.layer !== activeLayer && t.layer !== 'B.Cu';
  const widthPx = Math.max(2, toMm(t.width) * tr.scale);

  ctx.save();
  ctx.globalAlpha = dimmed ? 0.62 : 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // outer body (darker edge for a raised copper look)
  if (isHighlighted) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
  }
  ctx.strokeStyle = tint(color, -0.35);
  ctx.lineWidth = widthPx + 1.6;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
  // copper body
  ctx.shadowBlur = isHighlighted ? 12 : 0;
  ctx.strokeStyle = color;
  ctx.lineWidth = widthPx;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
  // center sheen (very bright thin line, gives the "polished copper" look)
  ctx.shadowBlur = 0;
  ctx.globalAlpha = (dimmed ? 0.62 : 1) * 0.55;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = Math.max(1, widthPx * 0.24);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (isSelected || isHover) {
    ctx.strokeStyle = isSelected ? '#ffd166' : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash(isSelected ? [] : [4, 3]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // endpoint handles for the selected track
    if (isSelected) {
      for (const p of [p1, p2]) {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function renderVia(ctx: CanvasRenderingContext2D, tr: BoardTransform, v: Board['vias'][number], s: PcbRenderState, netMap: Map<string, Net>) {
  const p = tr.toScreen(toMm(v.x), toMm(v.y));
  const r = Math.max(3.2, toMm(v.diameter) * tr.scale * 0.5);
  const dr = Math.max(1.6, toMm(v.drill) * tr.scale * 0.5);
  const net = netMap.get(v.netId);
  const isSelected = s.selectionType === 'via' && s.selectionIds.includes(v.id);
  const isHover = s.hoverId === v.id;
  const isHighlighted = !!s.activeNetId && s.activeNetId === v.netId;
  ctx.save();
  if (isHighlighted) {
    ctx.shadowColor = net?.color ?? '#fff';
    ctx.shadowBlur = 14;
  }
  // copper annular ring
  ctx.fillStyle = net ? tint(net.color, 0.18) : '#d9a63c';
  ctx.strokeStyle = net ? tint(net.color, -0.35) : 'rgba(90, 60, 15, 0.95)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // inner plating ring
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(p.x, p.y, Math.max(r - 1.5, dr + 0.6), 0, Math.PI * 2);
  ctx.stroke();
  // drill hole
  ctx.fillStyle = '#05070a';
  ctx.beginPath();
  ctx.arc(p.x, p.y, dr, 0, Math.PI * 2);
  ctx.fill();
  if (isSelected || isHover) {
    ctx.strokeStyle = isSelected ? '#ffd166' : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash(isSelected ? [] : [3, 2]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function tint(hex: string, amount: number): string {
  // amount > 0 → lighten toward white; amount < 0 → darken toward black.
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const t = amount;
  if (t >= 0) {
    r = Math.round(r + (255 - r) * t);
    g = Math.round(g + (255 - g) * t);
    b = Math.round(b + (255 - b) * t);
  } else {
    r = Math.round(r * (1 + t));
    g = Math.round(g * (1 + t));
    b = Math.round(b * (1 + t));
  }
  return `rgb(${r}, ${g}, ${b})`;
}

function refAnchor(fp: Footprint, tr: BoardTransform): { x: number; y: number } {
  const cx = toMm(fp.x);
  const cy = toMm(fp.y);
  const halfH = toMm(fp.courtyard.h) / 2;
  const isSmall = toMm(fp.courtyard.h) < 2.2;
  const off = isSmall ? halfH + 1.1 : -halfH - 1.2;
  return tr.toScreen(cx, cy + off);
}

function renderFootprintSilk(ctx: CanvasRenderingContext2D, fp: Footprint, tr: BoardTransform) {
  const cx = toMm(fp.x);
  const cy = toMm(fp.y);
  const rot = fp.rotation;
  const cos = rot === 0 ? 1 : rot === 180 ? -1 : 0;
  const sin = rot === 90 ? 1 : rot === 270 ? -1 : 0;
  const toScreenLocal = (lx: number, ly: number) => {
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    return tr.toScreen(cx + rx, cy + ry);
  };
  ctx.save();
  ctx.strokeStyle = 'rgba(236, 241, 247, 0.86)';
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of fp.silkscreen) {
    if (s.kind === 'line') {
      const a = toScreenLocal(toMm(s.x1), toMm(s.y1));
      const b = toScreenLocal(toMm(s.x2), toMm(s.y2));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (s.kind === 'rect') {
      const p1 = toScreenLocal(toMm(s.x), toMm(s.y));
      const p2 = toScreenLocal(toMm(s.x + s.w), toMm(s.y));
      const p3 = toScreenLocal(toMm(s.x + s.w), toMm(s.y + s.h));
      const p4 = toScreenLocal(toMm(s.x), toMm(s.y + s.h));
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.stroke();
    } else if (s.kind === 'circle') {
      const c = toScreenLocal(toMm(s.x), toMm(s.y));
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(1.2, toMm(s.r) * tr.scale), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Ratsnest: draw a flyline for each unconnected net (demo: to first pad of that net from anchor). */
function drawRatsnest(ctx: CanvasRenderingContext2D, tr: BoardTransform, board: Board, s: PcbRenderState) {
  for (const net of s.nets) {
    if (net.unconnectedCount <= 0) continue;
    const pads = board.footprints.flatMap((f) => f.pads.filter((p) => p.netId === net.id));
    if (pads.length < 2) continue;
    const anchor = pads[0];
    const target = pads[pads.length - 1];
    const a = tr.toScreen(toMm(anchor.x), toMm(anchor.y));
    const b = tr.toScreen(toMm(target.x), toMm(target.y));
    const isActive = s.activeNetId === net.id;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = isActive ? net.color : 'rgba(170, 195, 220, 0.5)';
    ctx.lineWidth = isActive ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }
  for (const net of s.nets) {
    if (net.unconnectedCount > 0) continue;
    if (net.id !== s.activeNetId) continue;
    const pads = board.footprints.flatMap((f) => f.pads.filter((p) => p.netId === net.id));
    for (let i = 0; i < pads.length - 1; i++) {
      const a = tr.toScreen(toMm(pads[i].x), toMm(pads[i].y));
      const b = tr.toScreen(toMm(pads[i + 1].x), toMm(pads[i + 1].y));
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.setLineDash([2, 5]);
      ctx.strokeStyle = net.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
  }
}
