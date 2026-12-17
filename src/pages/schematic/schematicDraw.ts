// SPDX-License-Identifier: Apache-2.0
// Schematic 2D canvas renderer (Canvas 2D) — separate drawing model from the PCB renderer.
// Draws electrical wires, graphic lines, net labels, power symbols, symbol bodies and pins
// with clearly distinct visual treatment. Demo data only.
import type { SchematicPage, Symbol, SymbolInstance, SymbolShape } from '../../core/model/entities';

const NM = 1_000_000;
const toMm = (nm: number) => nm / NM;

export interface SchView {
  zoom: number;
  panX: number;
  panY: number;
}

export interface SchRenderState {
  page: SchematicPage;
  symbols: Map<string, Symbol>;
  netColors: Map<string, string>;
  netNames: Map<string, string>;
  selectedIds: string[];
  highlightedNetId: string | null;
  highlightedComponentId: string | null;
  hoverId: string | null;
  gridVisible: boolean;
  tool: string;
  cursorMm: { x: number; y: number } | null;
}

export interface SchTransform {
  originX: number;
  originY: number;
  scale: number;
  toMm: (sx: number, sy: number) => { x: number; y: number };
  toScreen: (xmm: number, ymm: number) => { x: number; y: number };
}

export const PX_PER_MM_SCH = 14;

/** Fit-the-sheet scale: px per mm such that the whole sheet frame fits the canvas (with margin). */
export function fitScaleSch(canvasW: number, canvasH: number, frameWmm: number, frameHmm: number): number {
  const availW = Math.max(140, canvasW - 48);
  const availH = Math.max(140, canvasH - 48);
  return Math.min(availW / frameWmm, availH / frameHmm);
}

export function makeSchTransform(canvasW: number, canvasH: number, frameWmm: number, frameHmm: number, view: SchView, baseScale?: number, frameXmm = 0, frameYmm = 0): SchTransform {
  // `view.zoom` is a multiplier on the fit-to-canvas base scale (zoom = 1 → sheet fits the canvas).
  // The sheet frame is centred in the canvas: screen origin corresponds to (frameXmm, frameYmm).
  const fitScale = baseScale ?? fitScaleSch(canvasW, canvasH, frameWmm, frameHmm);
  const scale = fitScale * view.zoom;
  const fw = frameWmm * scale;
  const fh = frameHmm * scale;
  const originX = canvasW / 2 - fw / 2 - frameXmm * scale + view.panX;
  const originY = canvasH / 2 - fh / 2 - frameYmm * scale + view.panY;
  return {
    originX,
    originY,
    scale,
    toMm: (sx, sy) => ({ x: (sx - originX) / scale, y: (sy - originY) / scale }),
    toScreen: (xmm, ymm) => ({ x: originX + xmm * scale, y: originY + ymm * scale }),
  };
}

export interface SchHit {
  type: 'instance' | 'wire' | 'label' | 'power' | 'none';
  id: string;
  netId?: string;
  ref?: string;
}

export function hitTestSch(mmX: number, mmY: number, page: SchematicPage, symbols: Map<string, Symbol>, tolMm = 0.5): SchHit {
  // instances: test symbol body bounding boxes
  for (let i = page.instances.length - 1; i >= 0; i--) {
    const inst = page.instances[i];
    const b = symbolBounds(inst, symbols.get(inst.symbolId));
    if (mmX >= b.x - tolMm && mmX <= b.x + b.w + tolMm && mmY >= b.y - tolMm && mmY <= b.y + b.h + tolMm) {
      return { type: 'instance', id: inst.id, ref: inst.reference };
    }
  }
  // labels
  for (const l of page.labels) {
    const lx = toMm(l.x);
    const ly = toMm(l.y);
    if (Math.abs(mmX - lx) < 4 && Math.abs(mmY - ly) < 1.6) return { type: 'label', id: l.id, netId: l.netId };
  }
  // power symbols
  for (const p of page.powerSymbols) {
    if (Math.hypot(mmX - toMm(p.x), mmY - toMm(p.y)) < 1.2) return { type: 'power', id: p.id, netId: p.netId };
  }
  // wires
  for (let i = page.wires.length - 1; i >= 0; i--) {
    const w = page.wires[i];
    for (let s = 0; s < w.points.length - 1; s++) {
      const a = w.points[s];
      const b = w.points[s + 1];
      if (distToSeg(mmX, mmY, toMm(a.x), toMm(a.y), toMm(b.x), toMm(b.y)) <= tolMm) {
        return { type: 'wire', id: w.id, netId: w.netId };
      }
    }
  }
  return { type: 'none', id: '' };
}

export function symbolBounds(inst: SymbolInstance, sym: Symbol | undefined): { x: number; y: number; w: number; h: number } {
  // Compute the symbol's actual bounding box from shapes + pins (in mm, in the instance's
  // rotated frame), then fall back to a small default box when no geometry exists.
  const cx = toMm(inst.x);
  const cy = toMm(inst.y);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  if (sym) {
    for (const sh of sym.shapes) {
      if (sh.kind === 'rect') {
        grow(toMm(sh.x), toMm(sh.y));
        grow(toMm(sh.x + sh.w), toMm(sh.y + sh.h));
      } else if (sh.kind === 'polyline') {
        for (const p of sh.points) grow(toMm(p.x), toMm(p.y));
      } else if (sh.kind === 'circle') {
        grow(toMm(sh.x) - toMm(sh.r), toMm(sh.y) - toMm(sh.r));
        grow(toMm(sh.x) + toMm(sh.r), toMm(sh.y) + toMm(sh.r));
      } else if (sh.kind === 'arc') {
        grow(toMm(sh.x) - toMm(sh.r), toMm(sh.y) - toMm(sh.r));
        grow(toMm(sh.x) + toMm(sh.r), toMm(sh.y) + toMm(sh.r));
      }
    }
    for (const pin of sym.pins) {
      // pin stub end = connection point + direction * length
      const len = toMm(pin.length);
      const px = toMm(pin.x);
      const py = toMm(pin.y);
      let dx = 0;
      let dy = 0;
      if (pin.orientation === 'left') dx = -len;
      else if (pin.orientation === 'right') dx = len;
      else if (pin.orientation === 'top') dy = -len;
      else dy = len;
      grow(px, py);
      grow(px + dx, py + dy);
    }
  }
  if (!isFinite(minX) || maxX < minX) {
    minX = -3.5;
    maxX = 3.5;
    minY = -3.5;
    maxY = 3.5;
  }
  // rotation is 0 in the demo schematic; still apply it for correctness
  const rot = inst.rotation;
  const cos = rot === 0 ? 1 : rot === 180 ? -1 : 0;
  const sin = rot === 90 ? 1 : rot === 270 ? -1 : 0;
  const corners = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ].map(([x, y]) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
  minX = Math.min(...corners.map((p) => p.x));
  maxX = Math.max(...corners.map((p) => p.x));
  minY = Math.min(...corners.map((p) => p.y));
  maxY = Math.max(...corners.map((p) => p.y));
  return { x: cx + minX, y: cy + minY, w: maxX - minX, h: maxY - minY };
}

function distToSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function renderSchematic(ctx: CanvasRenderingContext2D, w: number, h: number, tr: SchTransform, s: SchRenderState): void {
  const { page } = s;
  const frameX = toMm(page.frame.x);
  const frameY = toMm(page.frame.y);
  const frameW = toMm(page.frame.w);
  const frameH = toMm(page.frame.h);

  ctx.fillStyle = '#0f141a';
  ctx.fillRect(0, 0, w, h);

  // Sheet frame (honours the frame origin; the editor transform centres the frame in the canvas)
  const f0 = tr.toScreen(frameX, frameY);
  ctx.save();
  ctx.fillStyle = '#10161d';
  ctx.fillRect(f0.x, f0.y, frameW * tr.scale, frameH * tr.scale);
  ctx.strokeStyle = '#33414f';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(f0.x, f0.y, frameW * tr.scale, frameH * tr.scale);
  ctx.strokeStyle = 'rgba(51,65,79,0.6)';
  ctx.lineWidth = 1;
  ctx.strokeRect(f0.x + 5, f0.y + 5, frameW * tr.scale - 10, frameH * tr.scale - 10);
  // title block (bottom-right of the sheet, demo content)
  const tbW = Math.min(frameW * tr.scale * 0.34, 200);
  const tbH = 46;
  const tbX = f0.x + frameW * tr.scale - tbW - 6;
  const tbY = f0.y + frameH * tr.scale - tbH - 6;
  ctx.strokeStyle = 'rgba(120, 150, 175, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(tbX, tbY, tbW, tbH);
  ctx.beginPath();
  ctx.moveTo(tbX, tbY + 16);
  ctx.lineTo(tbX + tbW, tbY + 16);
  ctx.moveTo(tbX, tbY + 31);
  ctx.lineTo(tbX + tbW, tbY + 31);
  ctx.stroke();
  ctx.fillStyle = 'rgba(160, 180, 200, 0.85)';
  ctx.font = '600 9px "Cascadia Code", Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(page.sheet.title, tbX + 5, tbY + 8);
  ctx.fillStyle = 'rgba(120, 140, 160, 0.8)';
  ctx.fillText('Sheet  ' + page.sheet.index + ' / 2', tbX + 5, tbY + 23);
  ctx.fillText('24V-to-5V-3A-Demo', tbX + 5, tbY + 38);
  ctx.restore();

  // Grid (inside the sheet frame)
  if (s.gridVisible) {
    const stepMm = 2.54;
    ctx.save();
    ctx.lineWidth = 1;
    for (let x = frameX; x <= frameX + frameW + 1e-6; x += stepMm) {
      const sx = tr.toScreen(x, 0).x;
      const major = Math.abs((x - frameX) / (stepMm * 5) - Math.round((x - frameX) / (stepMm * 5))) < 1e-6;
      ctx.strokeStyle = major ? 'rgba(120,140,160,0.13)' : 'rgba(120,140,160,0.05)';
      ctx.beginPath();
      ctx.moveTo(Math.round(sx) + 0.5, f0.y);
      ctx.lineTo(Math.round(sx) + 0.5, f0.y + frameH * tr.scale);
      ctx.stroke();
    }
    for (let y = frameY; y <= frameY + frameH + 1e-6; y += stepMm) {
      const sy = tr.toScreen(0, y).y;
      const major = Math.abs((y - frameY) / (stepMm * 5) - Math.round((y - frameY) / (stepMm * 5))) < 1e-6;
      ctx.strokeStyle = major ? 'rgba(120,140,160,0.13)' : 'rgba(120,140,160,0.05)';
      ctx.beginPath();
      ctx.moveTo(f0.x, Math.round(sy) + 0.5);
      ctx.lineTo(f0.x + frameW * tr.scale, Math.round(sy) + 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Wires: graphic first (gray, dashed), then electrical
  for (const w of page.wires) {
    if (w.kind !== 'graphic') continue;
    drawPolyline(ctx, tr, w.points, '#8b98a8', 1.4, [5, 4], 0.85);
  }
  // Junction detection: a point where 3+ electrical wire endpoints meet, or an endpoint lying
  // on an interior of another wire of the same net → solid junction dot.
  const junctionPoints = computeJunctions(page.wires);
  for (const w of page.wires) {
    if (w.kind !== 'electrical') continue;
    const netColor = w.netId ? s.netColors.get(w.netId) : undefined;
    const isHighlighted = !!s.highlightedNetId && s.highlightedNetId === w.netId;
    const dimmed = !!s.highlightedNetId && s.highlightedNetId !== w.netId;
    const color = isHighlighted ? '#ffd166' : netColor ?? '#3fb950';
    ctx.save();
    if (isHighlighted) {
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 10;
    }
    ctx.globalAlpha = dimmed ? 0.25 : 1;
    drawPolyline(ctx, tr, w.points, color, isHighlighted ? 2.6 : 2.0, [], 1);
    ctx.restore();
  }
  // Draw junction dots after all wires so they sit on top.
  for (const j of junctionPoints) {
    const netColor = j.netId ? s.netColors.get(j.netId) : undefined;
    const isHighlighted = !!s.highlightedNetId && s.highlightedNetId === j.netId;
    const dimmed = !!s.highlightedNetId && s.highlightedNetId !== j.netId;
    const color = isHighlighted ? '#ffd166' : netColor ?? '#3fb950';
    const p = tr.toScreen(j.x, j.y);
    ctx.save();
    ctx.globalAlpha = dimmed ? 0.25 : 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Power symbols
  for (const pw of page.powerSymbols) {
    const p = tr.toScreen(toMm(pw.x), toMm(pw.y));
    const col = pw.kind === 'gnd' ? '#9aa7b8' : pw.kind === 'vcc' ? '#e05252' : '#f0b429';
    ctx.save();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (pw.kind === 'gnd') {
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y + 8);
      ctx.moveTo(p.x - 6, p.y + 8);
      ctx.lineTo(p.x + 6, p.y + 8);
      ctx.moveTo(p.x - 4, p.y + 11);
      ctx.lineTo(p.x + 4, p.y + 11);
      ctx.moveTo(p.x - 2, p.y + 14);
      ctx.lineTo(p.x + 2, p.y + 14);
      ctx.stroke();
    } else {
      // vcc: T bar
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - 8);
      ctx.moveTo(p.x - 6, p.y - 8);
      ctx.lineTo(p.x + 6, p.y - 8);
      ctx.stroke();
    }
    ctx.font = '600 10px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.fillText(pw.label, p.x, p.y + 23);
    ctx.restore();
  }

  // Symbol instances
  for (const inst of page.instances) {
    renderInstance(ctx, tr, inst, s);
  }

  // Net labels
  for (const l of page.labels) {
    const p = tr.toScreen(toMm(l.x), toMm(l.y));
    const netColor = s.netColors.get(l.netId) ?? '#f2b84b';
    const isHighlighted = s.highlightedNetId === l.netId;
    ctx.save();
    ctx.font = '600 11px "Cascadia Code", Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const name = s.netNames.get(l.netId) ?? l.name;
    const tw = ctx.measureText(name).width;
    const isGlobal = l.kind === 'global';
    ctx.fillStyle = 'rgba(15,20,26,0.88)';
    if (isGlobal) {
      roundRect(ctx, p.x - 5, p.y - 9, tw + 14, 18, 9);
      ctx.fill();
      ctx.strokeStyle = netColor;
      ctx.lineWidth = 1.3;
      roundRect(ctx, p.x - 5, p.y - 9, tw + 14, 18, 9);
      ctx.stroke();
      // arrow tips
      ctx.beginPath();
      ctx.moveTo(p.x - 5, p.y);
      ctx.lineTo(p.x - 9, p.y - 4);
      ctx.moveTo(p.x - 5, p.y);
      ctx.lineTo(p.x - 9, p.y + 4);
      ctx.moveTo(p.x + tw + 9, p.y);
      ctx.lineTo(p.x + tw + 13, p.y - 4);
      ctx.moveTo(p.x + tw + 9, p.y);
      ctx.lineTo(p.x + tw + 13, p.y + 4);
      ctx.stroke();
    } else if (l.kind === 'hierarchical') {
      roundRect(ctx, p.x - 4, p.y - 8, tw + 12, 16, 2);
      ctx.fill();
      ctx.strokeStyle = netColor;
      ctx.lineWidth = 1.2;
      roundRect(ctx, p.x - 4, p.y - 8, tw + 12, 16, 2);
      ctx.stroke();
    } else {
      roundRect(ctx, p.x - 3, p.y - 8, tw + 8, 16, 2);
      ctx.fill();
    }
    ctx.fillStyle = isHighlighted ? '#ffd166' : netColor;
    ctx.fillText(name, p.x, p.y + 0.5);
    ctx.restore();
  }

  // Cursor
  if (s.cursorMm) {
    const cp = tr.toScreen(s.cursorMm.x, s.cursorMm.y);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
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

  // Annotation markers (e.g. missing footprint for TP1)
  for (const inst of page.instances) {
    if (!inst.annotations?.length) continue;
    const p = tr.toScreen(toMm(inst.x), toMm(inst.y));
    ctx.save();
    ctx.fillStyle = '#f0b429';
    ctx.beginPath();
    ctx.moveTo(p.x + 22, p.y - 26);
    ctx.lineTo(p.x + 28, p.y - 16);
    ctx.lineTo(p.x + 16, p.y - 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0b0e12';
    ctx.font = '700 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('!', p.x + 22, p.y - 18);
    ctx.restore();
  }
}

interface Junction {
  x: number;
  y: number;
  netId?: string;
}

/**
 * Find electrical-wire junctions: points where 2+ wire endpoints coincide, or an endpoint lies
 * on the interior of another wire of the same net (T-connection). Coordinates are in mm.
 */
function computeJunctions(wires: SchematicPage['wires']): Junction[] {
  const EPS = 0.02; // mm
  const out: Junction[] = [];
  const push = (x: number, y: number, netId?: string) => {
    if (out.some((j) => Math.abs(j.x - x) < EPS && Math.abs(j.y - y) < EPS && j.netId === netId)) return;
    out.push({ x, y, netId });
  };
  const len = (w: SchematicPage['wires'][number]) => {
    const pts = w.points.map((p) => ({ x: toMm(p.x), y: toMm(p.y) }));
    return pts;
  };
  // collect endpoints per net
  const endpoints: Array<{ x: number; y: number; netId?: string }> = [];
  const allWires = wires.filter((w) => w.kind === 'electrical');
  for (const w of allWires) {
    const pts = len(w);
    endpoints.push({ x: pts[0].x, y: pts[0].y, netId: w.netId });
    endpoints.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, netId: w.netId });
  }
  // endpoint coincidences (same net or either net-less)
  for (let i = 0; i < endpoints.length; i++) {
    for (let k = i + 1; k < endpoints.length; k++) {
      const a = endpoints[i];
      const b = endpoints[k];
      if (Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS) {
        // only junctions if a third wire also meets here, or it's a T
        push(a.x, a.y, a.netId ?? b.netId);
      }
    }
  }
  // endpoint on interior of another wire segment
  for (const ep of endpoints) {
    for (const w of allWires) {
      const pts = len(w);
      for (let s = 0; s < pts.length - 1; s++) {
        const a = pts[s];
        const b = pts[s + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const l2 = dx * dx + dy * dy;
        if (l2 === 0) continue;
        let t = ((ep.x - a.x) * dx + (ep.y - a.y) * dy) / l2;
        if (t <= 0.01 || t >= 0.99) continue; // interior only
        t = Math.max(0, Math.min(1, t));
        const px = a.x + t * dx;
        const py = a.y + t * dy;
        if (Math.hypot(ep.x - px, ep.y - py) < EPS) {
          push(px, py, ep.netId ?? w.netId);
        }
      }
    }
  }
  return out;
}

function drawPolyline(ctx: CanvasRenderingContext2D, tr: SchTransform, points: Array<{ x: number; y: number }>, color: string, width: number, dash: number[], alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash);
  ctx.beginPath();
  points.forEach((pt, i) => {
    const sp = tr.toScreen(toMm(pt.x), toMm(pt.y));
    if (i === 0) ctx.moveTo(sp.x, sp.y);
    else ctx.lineTo(sp.x, sp.y);
  });
  ctx.stroke();
  ctx.restore();
}

function renderInstance(ctx: CanvasRenderingContext2D, tr: SchTransform, inst: SymbolInstance, s: SchRenderState) {
  const sym = s.symbols.get(inst.symbolId);
  const ox = toMm(inst.x);
  const oy = toMm(inst.y);
  const selected = s.selectedIds.includes(inst.id);
  const isHighlighted = s.highlightedComponentId === inst.id;
  const isHover = s.hoverId === inst.id;
  const hasWarning = inst.annotations?.some((a) => a.kind === 'warning');

  const rot = inst.rotation;
  const cos = rot === 0 ? 1 : rot === 180 ? -1 : 0;
  const sin = rot === 90 ? 1 : rot === 270 ? -1 : 0;
  const xf = (lx: number, ly: number) => {
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    return tr.toScreen(ox + rx, oy + ry);
  };

  // selection / highlight box
  const box = symbolBounds(inst, sym);
  const b0 = tr.toScreen(box.x, box.y);
  const bw = box.w * tr.scale;
  const bh = box.h * tr.scale;
  if (selected || isHighlighted || isHover || hasWarning) {
    ctx.save();
    const stroke = selected ? '#ffd166' : isHighlighted ? '#62b6ff' : isHover ? 'rgba(255,255,255,0.65)' : 'rgba(240,180,41,0.8)';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = selected ? 1.8 : 1.2;
    ctx.setLineDash(selected ? [] : [4, 3]);
    ctx.strokeRect(b0.x, b0.y, bw, bh);
    ctx.restore();
  }

  // shapes
  if (sym) {
    const bodyScale = tr.scale;
    for (const sh of sym.shapes) {
      ctx.save();
      ctx.strokeStyle = selected ? '#ffd166' : '#f2d27a';
      // solid shapes (diode triangle, op-amp triangle etc.) get a subtle amber fill so the
      // symbol direction is readable; open strokes stay hatched-free.
      ctx.fillStyle = selected ? 'rgba(255,209,102,0.18)' : 'rgba(242,210,122,0.16)';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      drawSymbolShape(ctx, sh, xf, bodyScale);
      ctx.restore();
    }

    // pins: distinct pin color + pin number + name
    ctx.save();
    ctx.font = '500 9px "Cascadia Code", Consolas, monospace';
    ctx.textBaseline = 'middle';
    // For small 2-pin passives (R/C/L/D), pin numbers/names add noise — draw the stub + junction
    // dot only, and rely on the ref/value text. For multi-pin symbols (IC / connector / MOSFET /
    // op-amp) show pin numbers on the stub and pin names inside the body.
    const isSmallPassive = sym.pins.length <= 2 && (sym.referencePrefix === 'R' || sym.referencePrefix === 'C' || sym.referencePrefix === 'L' || sym.referencePrefix === 'D');
    for (const pin of sym.pins) {
      // pin line starts at the CONNECTION POINT (pin.x, pin.y) and runs toward the body in
      // the `orientation` direction by pin.length.
      const len = toMm(pin.length);
      const px = toMm(pin.x);
      const py = toMm(pin.y);
      let dx = 0;
      let dy = 0;
      if (pin.orientation === 'left') dx = -len;
      else if (pin.orientation === 'right') dx = len;
      else if (pin.orientation === 'top') dy = -len;
      else dy = len;
      const start = xf(px, py);
      const end = xf(px + dx, py + dy);
      ctx.strokeStyle = '#d6b25e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      // small hollow circle marks the connection point (standard schematic practice)
      ctx.fillStyle = '#0f141a';
      ctx.strokeStyle = '#d6b25e';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(start.x, start.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (isSmallPassive) continue;
      // pin number near the stub midpoint
      ctx.fillStyle = '#d6b25e';
      const mx = (start.x + end.x) / 2;
      const my = (start.y + end.y) / 2;
      ctx.textAlign = 'center';
      ctx.fillText(pin.number, mx + (dx !== 0 ? 0 : 8), my + (dy !== 0 ? 0 : 0) - (dy !== 0 ? 7 : 0));
      // pin name inside the body (skip generic Pin_n names)
      if (pin.name !== '~' && !/^Pin_\d+$/.test(pin.name)) {
        const namePos = xf(px + (pin.orientation === 'left' ? 0.9 : pin.orientation === 'right' ? -0.9 : 0), py - (pin.orientation === 'top' ? 0.8 : pin.orientation === 'bottom' ? -0.8 : 0));
        ctx.fillStyle = '#9fb0c3';
        ctx.textAlign = pin.orientation === 'left' ? 'left' : pin.orientation === 'right' ? 'right' : 'center';
        ctx.fillText(pin.name, namePos.x, namePos.y);
      }
    }
    ctx.restore();
  }

  // reference designator & value: placed above the symbol's top edge (ref) and below its bottom
  // edge (value) with a subtle dark backing chip so they stay legible over wires.
  const box2 = symbolBounds(inst, sym);
  const bTop = tr.toScreen(0, box2.y).y;
  const bBottom = tr.toScreen(0, box2.y + box2.h).y;
  const cx2 = tr.toScreen(ox, 0).x;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const drawChip = (text: string, x: number, y: number, font: string, color: string) => {
    ctx.font = font;
    const tw = ctx.measureText(text).width + 6;
    ctx.fillStyle = 'rgba(13, 18, 24, 0.72)';
    roundRect(ctx, x - tw / 2, y - 7.5, tw, 15, 3);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 0.5);
  };
  const isLargeBody = box2.h * tr.scale > 60 || box2.w * tr.scale > 80;
  if (isLargeBody) {
    // Big symbols (controller IC, op-amp, connectors): stack ref + value above the body so the
    // bottom edge stays clear for wires.
    drawChip(inst.reference, cx2, bTop - 22, '600 11px "Cascadia Code", Consolas, monospace', selected ? '#ffd166' : '#e6edf5');
    drawChip(inst.value, cx2, bTop - 8, '500 10px "Cascadia Code", Consolas, monospace', '#8fa3b8');
  } else {
    drawChip(inst.reference, cx2, bTop - 10, '600 11px "Cascadia Code", Consolas, monospace', selected ? '#ffd166' : '#e6edf5');
    drawChip(inst.value, cx2, bBottom + 11, '500 10px "Cascadia Code", Consolas, monospace', '#8fa3b8');
  }
  ctx.restore();
}

function drawSymbolShape(ctx: CanvasRenderingContext2D, sh: SymbolShape, xf: (lx: number, ly: number) => { x: number; y: number }, scalePxPerMm: number) {
  if (sh.kind === 'rect') {
    const a = xf(toMm(sh.x), toMm(sh.y));
    const b = xf(toMm(sh.x + sh.w), toMm(sh.y));
    const c = xf(toMm(sh.x + sh.w), toMm(sh.y + sh.h));
    const d = xf(toMm(sh.x), toMm(sh.y + sh.h));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    if (sh.fill) ctx.fill();
    ctx.stroke();
  } else if (sh.kind === 'polyline') {
    ctx.beginPath();
    sh.points.forEach((pt, i) => {
      const p = xf(toMm(pt.x), toMm(pt.y));
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    if (sh.close) ctx.closePath();
    if (sh.fill) ctx.fill();
    ctx.stroke();
  } else if (sh.kind === 'circle') {
    const c = xf(toMm(sh.x), toMm(sh.y));
    ctx.beginPath();
    ctx.arc(c.x, c.y, toMm(sh.r) * scalePxPerMm, 0, Math.PI * 2);
    if (sh.fill) ctx.fill();
    ctx.stroke();
  } else if (sh.kind === 'arc') {
    const c = xf(toMm(sh.x), toMm(sh.y));
    const r = toMm(sh.r) * scalePxPerMm;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, sh.start, sh.end);
    ctx.stroke();
  }
}
