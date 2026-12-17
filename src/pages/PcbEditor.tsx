// SPDX-License-Identifier: Apache-2.0
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { designSnapshot, useStore, type PcbTool, type SelectionFilter } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { layerColor } from '../core/state/design';
import { makeTransform, renderPcb, hitTest, fitZoom, PX_PER_MM, type BoardTransform, type HitInfo } from './pcb/pcbDraw';
import { toMm, mm } from '../core/model/geometry';
import type { BoardLayer, Footprint, LayerId } from '../core/model/entities';

interface ContextMenuState {
  x: number;
  y: number;
  mmX: number;
  mmY: number;
  hit: HitInfo;
}

const FILTER_KEYS: Array<{ key: keyof SelectionFilter; labelKey: string }> = [
  { key: 'footprints', labelKey: 'pcb.filter.footprints' },
  { key: 'pads', labelKey: 'pcb.filter.pads' },
  { key: 'tracks', labelKey: 'pcb.filter.tracks' },
  { key: 'vias', labelKey: 'pcb.filter.vias' },
  { key: 'zones', labelKey: 'pcb.filter.zones' },
  { key: 'text', labelKey: 'pcb.filter.text' },
  { key: 'outline', labelKey: 'pcb.filter.outline' },
];

const TOOLS: Array<{ tool: PcbTool; labelKey: string; icon: string; key: string }> = [
  { tool: 'select', labelKey: 'pcb.toolbar.select', icon: 'MousePointer2', key: 'V' },
  { tool: 'move', labelKey: 'pcb.toolbar.move', icon: 'Move', key: 'M' },
  { tool: 'rotate', labelKey: 'pcb.toolbar.rotate', icon: 'RotateCw', key: 'R' },
  { tool: 'drag', labelKey: 'pcb.toolbar.drag', icon: 'Crosshair', key: '' },
  { tool: 'route', labelKey: 'pcb.toolbar.route', icon: 'PenLine', key: 'W' },
  { tool: 'via', labelKey: 'pcb.toolbar.via', icon: 'CircleDot', key: '' },
  { tool: 'zone', labelKey: 'pcb.toolbar.zone', icon: 'Square', key: '' },
  { tool: 'measure', labelKey: 'pcb.toolbar.measure', icon: 'Ruler', key: '' },
  { tool: 'highlight', labelKey: 'pcb.toolbar.highlight', icon: 'Zap', key: 'H' },
  { tool: 'inspect', labelKey: 'pcb.toolbar.inspect', icon: 'Search', key: 'I' },
  { tool: 'delete', labelKey: 'pcb.toolbar.delete', icon: 'Trash2', key: '' },
];

interface DragState {
  mode: 'pan' | 'move' | 'none';
  startX: number;
  startY: number;
  startPanX: number;
  startPanY: number;
  footprintId?: string;
  grabDxMm?: number;
  grabDyMm?: number;
  moved: boolean;
  /** Board footprints snapshot taken before a live move (used to build a correct undo entry). */
  preSnapshot?: Footprint[];
}

export function PcbEditor() {
  const { t } = useT();
  const board = useStore((s) => s.data.board);
  const nets = useStore((s) => s.data.nets);
  const netClasses = useStore((s) => s.data.netClasses);
  const pcb = useStore((s) => s.ui.pcb);
  const selection = useStore((s) => s.ui.selection);
  const selectedIssueId = useStore((s) => s.ui.drcSelectedIssueId);
  const issues = useStore((s) => s.data.issues);

  const s = useStore.getState;

  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 500 });
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [netFilter, setNetFilter] = useState<'all' | 'unrouted'>('all');
  const [netSearch, setNetSearch] = useState('');
  const [rightTab, setRightTab] = useState<'navigator' | 'nets' | 'layers'>('navigator');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const transformRef = useRef<BoardTransform | null>(null);

  const showToast = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      const text = t(key, params);
      setToastMsg(text);
      window.setTimeout(() => setToastMsg((cur) => (cur === text ? null : cur)), 2200);
    },
    [t],
  );

  // Resize observer → canvas backing store size
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ro = new ResizeObserver(() => {
      const r = host.getBoundingClientRect();
      setCanvasSize({ w: Math.max(100, Math.floor(r.width)), h: Math.max(100, Math.floor(r.height)) });
    });
    ro.observe(host);
    const r = host.getBoundingClientRect();
    setCanvasSize({ w: Math.max(100, Math.floor(r.width)), h: Math.max(100, Math.floor(r.height)) });
    return () => ro.disconnect();
  }, []);

  // Draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvasSize.w * dpr);
    canvas.height = Math.floor(canvasSize.h * dpr);
    canvas.style.width = `${canvasSize.w}px`;
    canvas.style.height = `${canvasSize.h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Responsive fit: the `zoom` multiplier is applied to the fit-to-canvas scale, so the board
    // always fits the visible canvas (zoom = 1 means "fit"), regardless of dock/sidebar widths.
    const baseScale = fitZoom(canvasSize.w, canvasSize.h, board) * PX_PER_MM;
    const tr = makeTransform(canvasSize.w, canvasSize.h, board, { zoom: pcb.zoom, panX: pcb.panX, panY: pcb.panY }, baseScale);
    transformRef.current = tr;
    renderPcb(ctx, canvasSize.w, canvasSize.h, tr, {
      board,
      nets,
      netClasses,
      activeLayer: pcb.activeLayer,
      activeNetId: pcb.activeNetId ?? pcb.routeNetId,
      hoverId: pcb.hoverId,
      selectionIds: selection?.ids ?? [],
      selectionType: selection?.type ?? null,
      ratsnestVisible: pcb.ratsnestVisible,
      gridVisible: pcb.gridVisible,
      tool: pcb.tool,
      routePoints: pcb.routePoints,
      routeNetId: pcb.routeNetId,
      routeLayer: pcb.routeLayer,
      routeWidthMm: pcb.routeWidthMm,
      measureStart: pcb.measureStart,
      measureEnd: pcb.measureEnd,
      cursorMm: pcb.cursorMm,
    });
  }, [board, nets, netClasses, pcb, selection, canvasSize]);


  const toMmPos = (e: React.MouseEvent): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    const tf = transformRef.current;
    if (!canvas || !tf) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const p = tf.toMm(sx, sy);
    return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
  };

  const selectHit = (hit: HitInfo, additive: boolean) => {
    if (hit.type === 'none') {
      if (!additive) s().select(null);
      return;
    }
    const filter = pcb.filter;
    const allowed = (type: HitInfo['type']): boolean => {
      switch (type) {
        case 'footprint':
          return filter.footprints;
        case 'pad':
          return filter.pads;
        case 'track':
          return filter.tracks;
        case 'via':
          return filter.vias;
        case 'zone':
          return filter.zones;
        case 'outline':
          return filter.outline;
        default:
          return true;
      }
    };
    if (!allowed(hit.type)) return;
    const selType = hit.type === 'pad' ? 'pad' : hit.type;
    const id = hit.type === 'pad' ? hit.id : hit.id;
    if (additive) s().toggleSelection(selType, id);
    else s().select({ type: selType, ids: [id] });
    // Update active net for highlighting when selecting a pad/track/via
    if (hit.type === 'pad') {
      const pad = board.footprints.flatMap((f) => f.pads).find((p) => p.id === hit.id);
      if (pad?.netId) s().setActiveNet(pad.netId);
    } else if (hit.type === 'track') {
      const track = board.tracks.find((x) => x.id === hit.id);
      if (track) s().setActiveNet(track.netId);
    } else if (hit.type === 'via') {
      const via = board.vias.find((x) => x.id === hit.id);
      if (via) s().setActiveNet(via.netId);
    } else if (hit.type === 'footprint') {
      const fp = board.footprints.find((f) => f.id === hit.id);
      if (fp) {
        const firstNet = fp.pads.find((p) => p.netId)?.netId;
        if (firstNet) s().setActiveNet(firstNet);
        s().focusObject('footprint', fp.id);
      }
    }
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const drag = dragRef.current;
    const pos = toMmPos(e);
    if (drag) {
      if (drag.mode === 'pan') {
        s().setPcbView({ panX: drag.startPanX + (e.clientX - drag.startX), panY: drag.startPanY + (e.clientY - drag.startY) });
        drag.moved = true;
        return;
      }
      if (drag.mode === 'move' && drag.footprintId && pos) {
        const fp = board.footprints.find((f) => f.id === drag.footprintId);
        if (fp) {
          const nx = pos.x - (drag.grabDxMm ?? 0);
          const ny = pos.y - (drag.grabDyMm ?? 0);
          if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 3) drag.moved = true;
          // live move for responsiveness (commits at mouse up for undo granularity):
          // apply directly but without pushing undo each move
          const dx = mm(nx) - fp.x;
          const dy = mm(ny) - fp.y;
          useStore.setState((u) => ({
            data: {
              ...u.data,
              board: {
                ...u.data.board,
                footprints: u.data.board.footprints.map((f) => (f.id === fp.id ? { ...f, x: mm(nx), y: mm(ny), pads: f.pads.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) } : f)),
              },
            },
          }));
        }
        return;
      }
    }
    if (pos) {
      s().setCursorMm(pos);
      // hover detection
      const tf = transformRef.current;
      if (tf) {
        const rect = canvasRef.current!.getBoundingClientRect();
        const mmPos = tf.toMm(e.clientX - rect.left, e.clientY - rect.top);
        const hit = hitTest(mmPos.x, mmPos.y, board);
        s().setHover(hit.type !== 'none' ? hit.id : null);
      }
    }
  };

  const finishDrag = (e: React.MouseEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (drag.mode === 'move' && drag.footprintId && drag.moved) {
      const fp = board.footprints.find((f) => f.id === drag.footprintId);
      if (fp) {
        // The drag already applied live positions. Push an undo entry whose design snapshot
        // holds the pre-drag board so Undo restores the original placement.
        const liveX = fp.x;
        const liveY = fp.y;
        const preFootprints = drag.preSnapshot;
        useStore.setState((u) => {
          const preData = designSnapshot(u.data);
          preData.board = { ...u.data.board, footprints: preFootprints ?? u.data.board.footprints };
          return {
            ui: {
              ...u.ui,
              undoStack: [
                ...u.ui.undoStack.slice(-49),
                {
                  label: `Move ${fp.reference}`,
                  data: preData,
                  ui: {
                    selection: u.ui.selection,
                    activeTabId: u.ui.activeTabId,
                    drcSelectedIssueId: u.ui.drcSelectedIssueId,
                    selectedProposalId: u.ui.selectedProposalId,
                    ecoTab: u.ui.ecoTab,
                  },
                },
              ],
              redoStack: [],
              dirty: true,
            },
            data: {
              ...u.data,
              history: [
                {
                  id: `hist:${Date.now().toString(36)}`,
                  name: `Move ${fp.reference}`,
                  kind: 'move',
                  category: 'pcb',
                  summary: `Moved ${fp.reference} to (${toMm(liveX).toFixed(1)}, ${toMm(liveY).toFixed(1)}) mm (demo)`,
                  at: new Date().toISOString(),
                  by: 'Designer',
                  undoable: true,
                  demo: 'demo',
                },
                ...u.data.history,
              ],
            },
          };
        });
        s().toast('info', 'pcb.move.done', { name: fp.reference });
      }
    }
    void e;
  };

  const onCanvasMouseDown = (e: React.MouseEvent) => {
    // Pan with middle button or space? Use middle button or alt+left or right-drag when no menu.
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      dragRef.current = { mode: 'pan', startX: e.clientX, startY: e.clientY, startPanX: pcb.panX, startPanY: pcb.panY, moved: false };
      return;
    }
    if (e.button !== 0) return;

    const pos = toMmPos(e);
    const tf = transformRef.current;
    if (!pos || !tf) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const mmPos = tf.toMm(e.clientX - rect.left, e.clientY - rect.top);
    const hit = hitTest(mmPos.x, mmPos.y, board);

    // Tool behaviours
    switch (pcb.tool) {
      case 'select': {
        selectHit(hit, e.shiftKey || e.ctrlKey || e.metaKey);
        return;
      }
      case 'move': {
        if (hit.type === 'footprint' || hit.type === 'pad') {
          const fpId = hit.type === 'footprint' ? hit.id : hit.parentId!;
          const fp = board.footprints.find((f) => f.id === fpId);
          if (fp) {
            s().select({ type: 'footprint', ids: [fp.id] });
            dragRef.current = {
              mode: 'move',
              startX: e.clientX,
              startY: e.clientY,
              startPanX: pcb.panX,
              startPanY: pcb.panY,
              footprintId: fp.id,
              grabDxMm: pos.x - toMm(fp.x),
              grabDyMm: pos.y - toMm(fp.y),
              moved: false,
              preSnapshot: JSON.parse(JSON.stringify(useStore.getState().data.board.footprints)) as Footprint[],
            };
          }
        } else {
          selectHit(hit, false);
        }
        return;
      }
      case 'rotate': {
        if (hit.type === 'footprint' || hit.type === 'pad') {
          const fpId = hit.type === 'footprint' ? hit.id : hit.parentId!;
          const fp = board.footprints.find((f) => f.id === fpId);
          if (fp) {
            s().rotateFootprint(fp.id);
            s().toast('info', 'pcb.rotate.done', { name: fp.reference });
          }
        }
        return;
      }
      case 'route': {
        const netId = pcb.routeNetId ?? pcb.activeNetId;
        if (!netId) {
          s().toast('warning', 'pcb.route.needSelect');
          return;
        }
        const pts = pcb.routePoints;
        if (pts.length === 0) {
          s().setRouteState({ routePoints: [{ x: pos.x, y: pos.y }] });
          showToast('pcb.route.status.routing');
        } else {
          const last = pts[pts.length - 1];
          s().addRouteSegment(last.x, last.y, pos.x, pos.y, pcb.routeLayer, netId, pcb.routeWidthMm);
          s().setRouteState({ routePoints: [...pts, { x: pos.x, y: pos.y }], routeSegmentsPlaced: pcb.routeSegmentsPlaced + 1 });
          s().toast('success', 'pcb.route.status.placed', { n: pcb.routeSegmentsPlaced + 1 });
        }
        return;
      }
      case 'via': {
        const netId = pcb.activeNetId ?? pcb.routeNetId;
        if (!netId) {
          s().toast('warning', 'pcb.route.needSelect');
          return;
        }
        s().addVia(pos.x, pos.y, pcb.activeLayer, netId);
        s().toast('success', 'pcb.route.status.placed', { n: 1 });
        return;
      }
      case 'zone': {
        const netId = pcb.activeNetId ?? 'net:gnd';
        s().addZone(pos.x, pos.y, pcb.activeLayer, netId);
        s().toast('success', 'pcb.route.status.placed', { n: 1 });
        return;
      }
      case 'highlight': {
        if (hit.type === 'track') {
          const trk = board.tracks.find((x) => x.id === hit.id);
          if (trk) {
            s().setActiveNet(trk.netId);
            s().toast('info', 'pcb.nets.highlighted', { name: nets.find((n) => n.id === trk.netId)?.name ?? '' });
          }
        } else if (hit.type === 'pad') {
          const pad = board.footprints.flatMap((f) => f.pads).find((p) => p.id === hit.id);
          if (pad?.netId) {
            s().setActiveNet(pad.netId);
            s().toast('info', 'pcb.nets.highlighted', { name: nets.find((n) => n.id === pad.netId)?.name ?? '' });
          }
        } else if (hit.type === 'via') {
          const via = board.vias.find((v) => v.id === hit.id);
          if (via) {
            s().setActiveNet(via.netId);
            s().toast('info', 'pcb.nets.highlighted', { name: nets.find((n) => n.id === via.netId)?.name ?? '' });
          }
        }
        return;
      }
      case 'measure': {
        if (!pcb.measureStart) {
          s().setRouteState({ measureStart: pos, measureEnd: null });
          showToast('pcb.measure.start');
        } else {
          const start = pcb.measureStart;
          const dist = Math.hypot(pos.x - start.x, pos.y - start.y);
          s().setRouteState({ measureEnd: pos });
          s().toast('success', 'pcb.measure.result', { distance: `${dist.toFixed(2)} mm` });
        }
        return;
      }
      case 'inspect': {
        selectHit(hit, false);
        if (hit.type !== 'none') {
          s().toast('info', 'pcb.inspect.selected', { type: hit.label });
        } else {
          s().toast('info', 'pcb.inspect.empty');
        }
        return;
      }
      case 'delete': {
        if (hit.type === 'footprint') {
          s().deleteObjects([hit.id]);
        } else if (hit.type === 'pad') {
          s().deleteObjects([hit.parentId!]);
        } else if (hit.type === 'track' || hit.type === 'via' || hit.type === 'zone') {
          s().deleteObjects([hit.id]);
        }
        return;
      }
      case 'drag': {
        if (hit.type === 'footprint' || hit.type === 'pad') {
          const fpId = hit.type === 'footprint' ? hit.id : hit.parentId!;
          const fp = board.footprints.find((f) => f.id === fpId);
          if (fp) {
            s().select({ type: 'footprint', ids: [fp.id] });
            dragRef.current = {
              mode: 'move',
              startX: e.clientX,
              startY: e.clientY,
              startPanX: pcb.panX,
              startPanY: pcb.panY,
              footprintId: fp.id,
              grabDxMm: pos.x - toMm(fp.x),
              grabDyMm: pos.y - toMm(fp.y),
              moved: false,
              preSnapshot: JSON.parse(JSON.stringify(useStore.getState().data.board.footprints)) as Footprint[],
            };
          }
        }
        return;
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    // Fit-to-view on double click in empty area
    const pos = toMmPos(e);
    if (!pos) return;
    const tf = transformRef.current;
    if (!tf) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const mmPos = tf.toMm(e.clientX - rect.left, e.clientY - rect.top);
    const hit = hitTest(mmPos.x, mmPos.y, board);
    if (hit.type === 'none') {
      // Only fit when the click is outside the board
      if (pos.x < 0 || pos.y < 0 || pos.x > board.widthMm || pos.y > board.heightMm) s().fitPcb();
    } else if (hit.type === 'footprint') {
      s().select({ type: 'footprint', ids: [hit.id] });
      s().focusObject('footprint', hit.id);
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const pos = toMmPos(e);
    const tf = transformRef.current;
    if (!pos || !tf) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const mmPos = tf.toMm(e.clientX - rect.left, e.clientY - rect.top);
    const hit = hitTest(mmPos.x, mmPos.y, board);
    if (hit.type !== 'none' && pcb.tool !== 'select' && pcb.tool !== 'inspect') {
      selectHit(hit, false);
    }
    setContextMenu({ x: e.clientX, y: e.clientY, mmX: pos.x, mmY: pos.y, hit });
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const tf = transformRef.current;
    if (!canvas || !tf) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = tf.toMm(sx, sy);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.min(7, Math.max(0.35, pcb.zoom * factor));
    // keep the point under cursor fixed: solve pan so that toMm(sx,sy) stays equal to `before`
    const scale = fitZoom(canvasSize.w, canvasSize.h, board) * PX_PER_MM * nextZoom;
    const boardW = board.widthMm * scale;
    const boardH = board.heightMm * scale;
    const baseX = canvasSize.w / 2 - boardW / 2;
    const baseY = canvasSize.h / 2 - boardH / 2;
    const panX = sx - baseX - before.x * scale;
    const panY = sy - baseY - before.y * scale;
    s().setPcbView({ zoom: nextZoom, panX, panY });
    s().setCursorMm(posOnly(e));
  };

  const posOnly = (e: React.MouseEvent): { x: number; y: number } | null => {
    const p = toMmPos(e);
    return p;
  };

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // Escape cancels routing handled globally; also clear local hover
  useEffect(() => {
    if (pcb.tool !== 'measure' && (pcb.measureStart || pcb.measureEnd)) {
      s().setRouteState({ measureStart: null, measureEnd: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pcb.tool]);

  const visibleNets = useMemo(() => {
    const q = netSearch.trim().toLowerCase();
    return nets.filter((n) => {
      if (netFilter === 'unrouted' && n.unconnectedCount === 0) return false;
      if (!q) return true;
      return n.name.toLowerCase().includes(q) || (n.description ?? '').toLowerCase().includes(q);
    });
  }, [nets, netFilter, netSearch]);

  const selectionCount = selection?.ids.length ?? 0;
  const activeNet = nets.find((n) => n.id === (pcb.activeNetId ?? pcb.routeNetId));
  const selectedFilterCount = Object.values(pcb.filter).filter(Boolean).length;
  const activeIssue = issues.find((i) => i.id === selectedIssueId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="pcb-page">
      {/* Toolbar */}
      <div className="tool-strip" data-testid="pcb-toolbar">
        {TOOLS.map((tool) => (
          <button
            key={tool.tool}
            className={`tool-btn ${pcb.tool === tool.tool ? 'active' : ''}`}
            data-testid={`pcb-tool-${tool.tool}`}
            title={`${t(tool.labelKey)}${tool.key ? ` (${tool.key})` : ''}`}
            onClick={() => s().setPcbTool(tool.tool)}
          >
            <Icon name={tool.icon} size={13} />
            {t(tool.labelKey)}
            {tool.key && <span className="kbd-hint">{tool.key}</span>}
          </button>
        ))}
        <span className="sep" />
        <button className="tool-btn" data-testid="pcb-fit" onClick={() => s().fitPcb()} title={`${t('sch.fit')} (F)`}>
          <Icon name="Maximize2" size={13} /> {t('sch.fit')}
        </button>
        <button className={`tool-btn ${pcb.gridVisible ? 'active' : ''}`} data-testid="pcb-grid-toggle" onClick={() => s().setGridVisible(!pcb.gridVisible)}>
          <Icon name="Grid3x3" size={13} /> {t('pcb.grid')}
        </button>
        <button className={`tool-btn ${pcb.ratsnestVisible ? 'active' : ''}`} data-testid="pcb-ratsnest-toggle" onClick={() => { s().setRatsnest(!pcb.ratsnestVisible); s().toast('info', pcb.ratsnestVisible ? 'pcb.ratsnest.off' : 'pcb.ratsnest.on'); }}>
          <Icon name={pcb.ratsnestVisible ? 'Eye' : 'EyeOff'} size={13} /> {t('pcb.ratsnest')}
        </button>
        <span className="sep" />
        <span className="tool-group-label">
          {t('pcb.activeLayer')}: <span className="mono" style={{ color: layerColor(pcb.activeLayer) }}>{pcb.activeLayer}</span>
        </span>
        <span className="tool-group-label">
          {t('pcb.activeNet')}: <span className="mono" style={{ color: activeNet?.color ?? 'var(--text-muted)' }}>{activeNet?.name ?? '—'}</span>
        </span>
        <span className="sep" />
        <button className="tool-btn" data-testid="pcb-open-3d" onClick={() => s().openDocument('viewer3d')} title={t('viewer3d.title')}>
          <Icon name="Box" size={13} /> {t('viewer3d.title')}
        </button>
        <button className="tool-btn" data-testid="pcb-open-proview" onClick={() => s().openDocument('kicadview')} title={t('kicad.title')}>
          <Icon name="Scan" size={13} /> {t('pcb.openProView')}
        </button>
        <button className="tool-btn" data-testid="pcb-open-ecosync" onClick={() => s().openDocument('eco')} title={t('eco.title')}>
          <Icon name="GitCompareArrows" size={13} /> {t('eco.title')}
        </button>
        <span style={{ flex: 1 }} />
        {toastMsg && (
          <span className="badge info" data-testid="pcb-toast-inline" style={{ flex: 'none' }}>
            <Icon name="Info" size={10} /> {toastMsg}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {/* Canvas */}
        <div style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
          <div ref={hostRef} style={{ position: 'absolute', inset: 0 }}>
            <canvas
              ref={canvasRef}
              data-testid="pcb-canvas"
              style={{ display: 'block', cursor: pcb.tool === 'select' ? 'default' : pcb.tool === 'move' || pcb.tool === 'drag' ? 'move' : 'crosshair', outline: 'none' }}
              onMouseDown={onCanvasMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={finishDrag}
              onMouseLeave={() => {
                if (dragRef.current && dragRef.current.mode === 'move' && dragRef.current.moved) {
                  // finish on leave only if still dragging; cancel otherwise
                }
                dragRef.current = null;
                s().setCursorMm(null);
                s().setHover(null);
              }}
              onDoubleClick={onDoubleClick}
              onContextMenu={onContextMenu}
              onWheel={onWheel}
              tabIndex={0}
              aria-label={t('pcb.title')}
            />
          </div>

          {/* HUD overlays */}
          <div style={{ position: 'absolute', left: 10, top: 10, display: 'flex', flexDirection: 'column', gap: 5, pointerEvents: 'none' }}>
            <span className="badge demo" style={{ pointerEvents: 'auto' }} data-testid="pcb-demo-badge">
              Demo Layout · 演示数据
            </span>
            {pcb.tool !== 'select' && (
              <span className="badge accent" style={{ pointerEvents: 'auto' }} data-testid="pcb-tool-hint">
                <Icon name="Info" size={10} /> {t(`pcb.tool.${pcb.tool}Hint`)}
              </span>
            )}
            {pcb.tool === 'route' && (
              <span className="badge" style={{ pointerEvents: 'auto', background: 'var(--bg-3)', border: '1px solid var(--border)' }} data-testid="pcb-route-hud">
                <Icon name="PenLine" size={10} /> {t('pcb.route.active')}: {activeNet?.name ?? t('pcb.route.needSelect')} · {pcb.routeLayer} · {pcb.routeSegmentsPlaced > 0 ? t('pcb.route.status.placed', { n: pcb.routeSegmentsPlaced }) : t('pcb.route.status.routing')}
                <button
                  className="btn xs"
                  style={{ marginLeft: 6 }}
                  onClick={() => {
                    s().setRouteState({ routePoints: [], routeSegmentsPlaced: 0 });
                    s().setPcbTool('select');
                    s().toast('info', 'pcb.route.cancelled');
                  }}
                >
                  {t('pcb.route.finish')}
                </button>
              </span>
            )}
            {activeIssue && (
              <span className="badge error" style={{ pointerEvents: 'auto' }} data-testid="pcb-issue-badge">
                <Icon name="ShieldAlert" size={10} /> {activeIssue.title}
              </span>
            )}
            {selectedFilterCount < 7 && (
              <span className="badge warning" style={{ pointerEvents: 'auto' }}>
                <Icon name="Filter" size={10} /> {t('pcb.scope.filterActive', { n: selectedFilterCount })}
              </span>
            )}
          </div>

          <div style={{ position: 'absolute', right: 10, top: 10, display: 'flex', gap: 4 }}>
            <button className="btn sm icon" title="缩小 (−)" onClick={() => s().setPcbView({ zoom: Math.max(0.35, pcb.zoom / 1.2) })} data-testid="pcb-zoom-out">
              <Icon name="Minus" size={13} />
            </button>
            <span className="badge" style={{ height: 24 }} data-testid="pcb-zoom-label">{Math.round(pcb.zoom * 100)}%</span>
            <button className="btn sm icon" title="放大 (+)" onClick={() => s().setPcbView({ zoom: Math.min(7, pcb.zoom * 1.2) })} data-testid="pcb-zoom-in">
              <Icon name="Plus" size={13} />
            </button>
            <button className="btn sm icon" title={t('sch.fit') + ' (F)'} onClick={() => s().fitPcb()} data-testid="pcb-fit-btn">
              <Icon name="Maximize2" size={13} />
            </button>
          </div>

          <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'none' }}>
            <span className="badge" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
              {t('pcb.zoomHint')}
            </span>
          </div>

          <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', gap: 6, alignItems: 'center', fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }} data-testid="pcb-coords">
            <span>{t('pcb.units')}: mm</span>
            <span className="mono">
              X {pcb.cursorMm ? pcb.cursorMm.x.toFixed(2) : '—'} · Y {pcb.cursorMm ? pcb.cursorMm.y.toFixed(2) : '—'}
            </span>
            <span className="mono">{t('pcb.grid')}: {board.gridMm} mm</span>
            <span className="mono">{t('pcb.origin')}: 0,0</span>
            <span className="mono">{selectionCount > 0 ? t('status.selection', { name: `${selection?.type} (${selectionCount})` }) : t('status.noSelection')}</span>
          </div>

          {/* Context menu */}
          {contextMenu && (
            <div className="ctx-menu" style={{ left: Math.min(contextMenu.x, window.innerWidth - 220), top: Math.min(contextMenu.y, window.innerHeight - 280) }} data-testid="pcb-context-menu" onClick={(e) => e.stopPropagation()}>
              <div className="ctx-label">{contextMenu.hit.type !== 'none' ? contextMenu.hit.label : `${contextMenu.mmX.toFixed(2)}, ${contextMenu.mmY.toFixed(2)} mm`}</div>
              {contextMenu.hit.type !== 'none' && (
                <>
                  <button className="ctx-item" onClick={() => { selectHit(contextMenu.hit, false); setContextMenu(null); }}>
                    <Icon name="Search" size={13} /> {t('pcb.toolbar.inspect')}
                  </button>
                  {(contextMenu.hit.type === 'track' || contextMenu.hit.type === 'pad' || contextMenu.hit.type === 'via') && (
                    <button
                      className="ctx-item"
                      onClick={() => {
                        const h = contextMenu.hit;
                        const net =
                          h.type === 'track' ? board.tracks.find((x) => x.id === h.id)?.netId :
                          h.type === 'via' ? board.vias.find((x) => x.id === h.id)?.netId :
                          board.footprints.flatMap((f) => f.pads).find((p) => p.id === h.id)?.netId;
                        if (net) {
                          s().setActiveNet(net);
                          s().toast('info', 'pcb.nets.highlighted', { name: nets.find((n) => n.id === net)?.name ?? '' });
                        }
                        setContextMenu(null);
                      }}
                    >
                      <Icon name="Zap" size={13} /> {t('pcb.toolbar.highlight')}
                    </button>
                  )}
                  {contextMenu.hit.type === 'footprint' && (
                    <button className="ctx-item" onClick={() => { s().rotateFootprint(contextMenu.hit.id); setContextMenu(null); }}>
                      <Icon name="RotateCw" size={13} /> {t('pcb.toolbar.rotate')}
                    </button>
                  )}
                  {contextMenu.hit.type === 'footprint' && (
                    <button className="ctx-item" onClick={() => { s().openDocument('schematic', { contextId: 'sheet:buck-converter' }); setContextMenu(null); }}>
                      <Icon name="CircuitBoard" size={13} /> {t('eco.locateSch')}
                    </button>
                  )}
                  <div className="ctx-sep" />
                  <button
                    className="ctx-item danger"
                    onClick={() => {
                      const h = contextMenu.hit;
                      const target = h.type === 'pad' ? h.parentId! : h.id;
                      setContextMenu(null);
                      s().openConfirm({
                        titleKey: 'confirm.deleteTitle',
                        bodyKey: 'confirm.deleteBody',
                        actionKey: 'confirm.deleteAction',
                        tone: 'danger',
                        onConfirm: () => s().deleteObjects([target]),
                      });
                    }}
                  >
                    <Icon name="Trash2" size={13} /> {t('pcb.toolbar.delete')}
                  </button>
                </>
              )}
              {contextMenu.hit.type === 'none' && (
                <>
                  <button className="ctx-item" onClick={() => { s().fitPcb(); setContextMenu(null); }}>
                    <Icon name="Maximize2" size={13} /> {t('sch.fit')}
                  </button>
                  <button className="ctx-item" onClick={() => { s().setRatsnest(!pcb.ratsnestVisible); setContextMenu(null); }}>
                    <Icon name={pcb.ratsnestVisible ? 'EyeOff' : 'Eye'} size={13} /> {pcb.ratsnestVisible ? t('pcb.ratsnestHide') : t('pcb.ratsnestShow')}
                  </button>
                  <button className="ctx-item" onClick={() => { s().select(null); s().setActiveNet(null); setContextMenu(null); }}>
                    <Icon name="CircleSlash" size={13} /> {t('sch.ctx.clearSelection')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right-side PCB docks */}
        <aside className="pcb-dock" data-testid="pcb-dock" style={{ width: 292, minWidth: 292, borderLeft: '1px solid var(--border)', background: 'var(--bg-2)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div className="tabs" style={{ height: 32, padding: '0 4px' }}>
            {(
              [
                { id: 'navigator', label: t('pcb.navigator'), icon: 'Scan' },
                { id: 'nets', label: t('pcb.nets'), icon: 'Cable' },
                { id: 'layers', label: t('pcb.layers'), icon: 'Layers' },
              ] as const
            ).map((x) => (
              <button key={x.id} className={`tab ${rightTab === x.id ? 'active' : ''}`} data-testid={`pcb-dock-tab-${x.id}`} onClick={() => setRightTab(x.id)}>
                <Icon name={x.icon} size={12} /> {x.label}
              </button>
            ))}
          </div>

          {rightTab === 'navigator' && (
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
              <div className="insp-section">
                <div className="insp-title">
                  <span className="ico"><Icon name="Scan" size={12} /></span> {t('pcb.minimap')}
                </div>
                <MiniMap board={board} nets={nets} activeNetId={pcb.activeNetId} selectionIds={selection?.ids ?? []} />
                <div className="row gap-8" style={{ marginTop: 6, fontSize: 'var(--fs-xs)', color: 'var(--text-dim)' }}>
                  <span>{t('reports.boardSize')}: {board.widthMm} × {board.heightMm} mm</span>
                </div>
              </div>
              <div className="insp-section">
                <div className="insp-title">
                  <span className="ico"><Icon name="Boxes" size={12} /></span> {t('pcb.navigator.components')} ({board.footprints.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {[...board.footprints]
                    .sort((a, b) => a.reference.localeCompare(b.reference))
                    .map((fp) => {
                      const isSel = selection?.type === 'footprint' && selection.ids.includes(fp.id);
                      return (
                        <button
                          key={fp.id}
                          className={`list-row clickable ${isSel ? 'selected' : ''}`}
                          style={{ padding: '3px 6px', borderRadius: 4, width: '100%', textAlign: 'left', background: 'transparent', border: 'none' }}
                          data-testid={`pcb-nav-comp-${fp.reference}`}
                          onClick={() => {
                            s().select({ type: 'footprint', ids: [fp.id] });
                            s().focusObject('footprint', fp.id);
                            const firstNet = fp.pads.find((p) => p.netId)?.netId;
                            if (firstNet) s().setActiveNet(firstNet);
                            zoomToFootprint(fp.x, fp.y, board, pcb, s().setPcbView, canvasSize.w, canvasSize.h);
                          }}
                        >
                          <span className="mono" style={{ width: 30, fontWeight: 600, color: 'var(--text)' }}>{fp.reference}</span>
                          <span className="dim nowrap" style={{ flex: 1, fontSize: 'var(--fs-xs)' }}>{fp.value}</span>
                          <span className="mono dim" style={{ fontSize: 'var(--fs-xs)' }}>{toMm(fp.x).toFixed(1)}, {toMm(fp.y).toFixed(1)}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
              <div className="insp-section">
                <div className="insp-title">
                  <span className="ico"><Icon name="Filter" size={12} /></span> {t('pcb.inspector.selection')}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: '2px 8px' }}>
                  {FILTER_KEYS.map((f) => (
                    <label key={f.key} className="row gap-6" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', cursor: 'pointer' }}>
                      <input type="checkbox" checked={pcb.filter[f.key]} data-testid={`pcb-filter-${f.key}`} onChange={(e) => s().setPcbFilter(f.key, e.target.checked)} />
                      {t(f.labelKey)}
                    </label>
                  ))}
                </div>
                <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 4 }}>{t('pcb.filter.hint')}</div>
              </div>
              <div className="insp-section">
                <div className="insp-title">
                  <span className="ico"><Icon name="Ruler" size={12} /></span> {t('pcb.prop.pinPad')} / 统计
                </div>
                <div className="prop-row"><span className="k">{t('pcb.via.count')}</span><span className="v mono">{board.vias.length}</span></div>
                <div className="prop-row"><span className="k">{t('pcb.track.count')}</span><span className="v mono">{board.tracks.length}</span></div>
                <div className="prop-row"><span className="k">{t('pcb.filter.zones')}</span><span className="v mono">{board.zones.length}</span></div>
                <div className="prop-row"><span className="k">{t('pcb.nets.unconnected')}</span><span className="v mono tone-warning">{nets.filter((n) => n.unconnectedCount > 0).length} nets</span></div>
              </div>
            </div>
          )}

          {rightTab === 'nets' && (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="search-input">
                  <span className="ico"><Icon name="Search" size={12} /></span>
                  <input value={netSearch} data-testid="pcb-net-search" onChange={(e) => setNetSearch(e.target.value)} placeholder={t('pcb.nets.search')} />
                </div>
                <div className="segmented" style={{ alignSelf: 'flex-start' }}>
                  <button className={netFilter === 'all' ? 'active' : ''} data-testid="pcb-net-filter-all" onClick={() => setNetFilter('all')}>{t('pcb.nets.filterAll')}</button>
                  <button className={netFilter === 'unrouted' ? 'active' : ''} data-testid="pcb-net-filter-unrouted" onClick={() => setNetFilter('unrouted')}>{t('pcb.nets.filterUnrouted')}</button>
                </div>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }} data-testid="pcb-net-list">
                {visibleNets.map((n) => {
                  const nc = netClasses.find((c) => c.id === n.classId);
                  const active = pcb.activeNetId === n.id;
                  return (
                    <button
                      key={n.id}
                      className={`list-row clickable ${active ? 'selected' : ''}`}
                      style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-soft)', textAlign: 'left', borderRadius: 0 }}
                      data-testid={`pcb-net-${n.id}`}
                      title={`${n.name} · ${nc?.name ?? ''} · ${t('pcb.nets.clickToHighlight')}`}
                      onClick={() => {
                        const next = active ? null : n.id;
                        s().setActiveNet(next);
                        if (next) {
                          s().toast('info', 'pcb.nets.highlighted', { name: n.name });
                          setRightTab('nets');
                        } else {
                          s().toast('info', 'sch.netCleared');
                        }
                      }}
                    >
                      <span style={{ width: 10, height: 10, borderRadius: 2, background: n.color, flex: 'none' }} />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="mono nowrap" style={{ fontWeight: 600 }}>{n.name}</div>
                        <div className="dim nowrap" style={{ fontSize: 'var(--fs-xs)' }}>
                          {nc?.name ?? '—'} · {n.lengthMm?.toFixed(1) ?? 0} mm
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                        {n.unconnectedCount > 0 ? (
                          <span className="badge error">{t('pcb.nets.unconnected')} {n.unconnectedCount}</span>
                        ) : (
                          <span className="badge success"><Icon name="Check" size={10} /> {t('pcb.nets.routed')}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
                {visibleNets.length === 0 && <div className="empty-state">{t('explorer.noResults')}</div>}
              </div>
              {activeNet && (
                <div style={{ borderTop: '1px solid var(--border)', padding: '8px 10px', background: 'var(--bg-1)' }}>
                  <div className="row gap-6" style={{ marginBottom: 4 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: activeNet.color }} />
                    <span className="mono" style={{ fontWeight: 600 }}>{activeNet.name}</span>
                    <span className="badge">{netClasses.find((c) => c.id === activeNet.classId)?.name}</span>
                    <span style={{ flex: 1 }} />
                    <button className="btn xs ghost" onClick={() => s().setActiveNet(null)}>{t('pcb.nets.clearHighlight')}</button>
                  </div>
                  <div className="prop-row"><span className="k">{t('pcb.nets.length')}</span><span className="v mono">{activeNet.lengthMm?.toFixed(2) ?? '—'} mm</span></div>
                  <div className="prop-row"><span className="k">{t('inspector.unconnected')}</span><span className="v mono">{activeNet.unconnectedCount}</span></div>
                  <div className="prop-row"><span className="k">{t('common.notes')}</span><span className="v">{activeNet.description ?? '—'}</span></div>
                </div>
              )}
            </div>
          )}

          {rightTab === 'layers' && (
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
              <LayerList layers={board.layers} activeLayer={pcb.activeLayer} />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function zoomToFootprint(x: number, y: number, board: { widthMm: number; heightMm: number }, pcb: { zoom: number }, setView: (p: { zoom?: number; panX?: number; panY?: number }) => void, canvasW?: number, canvasH?: number) {
  const zoom = Math.max(1.6, pcb.zoom);
  const ax = toMm(x);
  const ay = toMm(y);
  const fit = canvasW && canvasH ? fitZoom(canvasW, canvasH, { widthMm: board.widthMm, heightMm: board.heightMm } as never) : 1;
  const scale = fit * PX_PER_MM * zoom;
  setView({ zoom, panX: (board.widthMm / 2 - ax) * scale, panY: (board.heightMm / 2 - ay) * scale });
  void canvasW;
  void canvasH;
}

function LayerList({ layers, activeLayer }: { layers: BoardLayer[]; activeLayer: LayerId }) {
  const { t } = useT();
  const s = useStore.getState;
  return (
    <div>
      <div className="insp-section">
        <div className="insp-title">
          <span className="ico"><Icon name="Layers" size={12} /></span> {t('pcb.layers')}
        </div>
        {layers.map((l) => (
          <div
            key={l.id}
            className="row gap-6"
            style={{
              height: 26,
              padding: '0 4px',
              borderRadius: 4,
              background: activeLayer === l.id ? 'var(--accent-soft)' : 'transparent',
              cursor: 'pointer',
            }}
            data-testid={`pcb-layer-row-${l.id}`}
            onClick={() => s().setActiveLayer(l.id)}
            title={l.description}
          >
            <button
              className="icon-btn"
              style={{ width: 20, height: 20 }}
              data-testid={`pcb-layer-vis-${l.id}`}
              title={t('pcb.layer.visible')}
              onClick={(e) => {
                e.stopPropagation();
                s().togglePcbLayer(l.id);
              }}
            >
              <Icon name={l.visible ? 'Eye' : 'EyeOff'} size={13} style={{ color: l.visible ? 'var(--text-muted)' : 'var(--text-faint)' }} />
            </button>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: layerColor(l.id), border: '1px solid rgba(255,255,255,0.2)', flex: 'none' }} />
            <span className="mono grow nowrap" style={{ fontWeight: activeLayer === l.id ? 600 : 400, color: l.visible ? 'var(--text)' : 'var(--text-faint)' }}>
              {l.id}
            </span>
            {activeLayer === l.id && <span className="badge accent">{t('pcb.layer.active')}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniMap({ board, nets, activeNetId, selectionIds }: { board: ReturnType<typeof useStore.getState>['data']['board']; nets: ReturnType<typeof useStore.getState>['data']['nets']; activeNetId: string | null; selectionIds: string[] }) {
  const W = 100;
  const H = 100 * (board.heightMm / board.widthMm);
  const sx = W / board.widthMm;
  const sy = H / board.heightMm;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', background: '#0a0d11', borderRadius: 5, border: '1px solid var(--border)', display: 'block' }} data-testid="pcb-minimap">
      <rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="rgba(22,30,40,0.8)" stroke="#e8c547" strokeWidth="0.5" rx="1" />
      {board.tracks.map((trk) => {
        const active = activeNetId === trk.netId;
        const net = nets.find((n) => n.id === trk.netId);
        return (
          <line
            key={trk.id}
            x1={toMm(trk.x1) * sx}
            y1={toMm(trk.y1) * sy}
            x2={toMm(trk.x2) * sx}
            y2={toMm(trk.y2) * sy}
            stroke={active ? (net?.color ?? '#ffd166') : trk.layer === 'F.Cu' ? 'rgba(224,72,72,0.55)' : 'rgba(59,130,246,0.55)'}
            strokeWidth={active ? 0.9 : 0.45}
            strokeLinecap="round"
          />
        );
      })}
      {board.footprints.map((fp) => {
        const selected = selectionIds.includes(fp.id);
        const cw = toMm(fp.courtyard.w) * sx;
        const ch = toMm(fp.courtyard.h) * sy;
        return (
          <g key={fp.id}>
            <rect x={toMm(fp.x) * sx - cw / 2} y={toMm(fp.y) * sy - ch / 2} width={cw} height={ch} fill={selected ? 'rgba(255,209,102,0.35)' : 'rgba(224,179,74,0.22)'} stroke={selected ? '#ffd166' : 'rgba(224,179,74,0.7)'} strokeWidth={selected ? 0.5 : 0.25} rx="0.4" />
            <text x={toMm(fp.x) * sx} y={toMm(fp.y) * sy + 0.7} fontSize="1.9" textAnchor="middle" fill="#e6edf5" style={{ pointerEvents: 'none', fontFamily: 'monospace' }}>
              {fp.reference}
            </text>
          </g>
        );
      })}
      {board.vias.map((v) => (
        <circle key={v.id} cx={toMm(v.x) * sx} cy={toMm(v.y) * sy} r="0.55" fill="#c9d1d9" />
      ))}
    </svg>
  );
}


