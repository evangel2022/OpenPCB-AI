// SPDX-License-Identifier: Apache-2.0
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { makeSchTransform, renderSchematic, hitTestSch, fitScaleSch, type SchTransform, type SchHit } from './schematic/schematicDraw';
import { schematicSymbolResolver } from '../core/data/mockSchematic';
import { toMm, mm } from '../core/model/geometry';
import type { Symbol } from '../core/model/entities';

interface DragState {
  mode: 'pan' | 'move' | 'none';
  startX: number;
  startY: number;
  startPanX: number;
  startPanY: number;
  instanceId?: string;
  grabDxMm?: number;
  grabDyMm?: number;
  moved: boolean;
}

interface CtxState {
  x: number;
  y: number;
  hit: SchHit;
}

export function SchematicEditor({ sheetId }: { sheetId: string }) {
  const { t } = useT();
  const s = useStore.getState;
  const pages = useStore((st) => st.data.pages);
  const nets = useStore((st) => st.data.nets);
  const ui = useStore((st) => st.ui.schematic);
  const selection = useStore((st) => st.ui.selection);
  const storeSheetId = useStore((st) => st.ui.schematic.pageId);

  const pageId = sheetId;
  const page = pages.find((p) => p.sheet.id === pageId) ?? pages[0];

  const [size, setSize] = useState({ w: 800, h: 500 });
  const [ctxMenu, setCtxMenu] = useState<CtxState | null>(null);
  const [hintMsg, setHintMsg] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trRef = useRef<SchTransform | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const preMoveInstRef = useRef<{ id: string; x: number; y: number } | null>(null);

  // dismiss the context menu on outside click
  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const symbolsMap = useMemo(() => {
    const map = new Map<string, Symbol>();
    const seen = new Set<string>();
    for (const p of pages) {
      for (const i of p.instances) {
        if (seen.has(i.symbolId)) continue;
        seen.add(i.symbolId);
        const sym = schematicSymbolResolver(i.symbolId);
        if (sym) map.set(i.symbolId, sym);
      }
    }
    return map;
  }, [pages]);

  const netColors = useMemo(() => new Map(nets.map((n) => [n.id, n.color])), [nets]);
  const netNames = useMemo(() => new Map(nets.map((n) => [n.id, n.name])), [nets]);

  // keep the store's schematic page in sync when this tab is for a specific sheet
  useEffect(() => {
    if (storeSheetId !== pageId) {
      useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, pageId, zoom: 1, panX: 0, panY: 0 } } }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ro = new ResizeObserver(() => {
      const r = host.getBoundingClientRect();
      setSize({ w: Math.max(100, Math.floor(r.width)), h: Math.max(100, Math.floor(r.height)) });
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !page) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.w * dpr);
    canvas.height = Math.floor(size.h * dpr);
    canvas.style.width = `${size.w}px`;
    canvas.style.height = `${size.h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const tr = makeSchTransform(size.w, size.h, toMm(page.frame.w), toMm(page.frame.h), { zoom: ui.zoom, panX: ui.panX, panY: ui.panY }, undefined, toMm(page.frame.x), toMm(page.frame.y));
    trRef.current = tr;
    renderSchematic(ctx, size.w, size.h, tr, {
      page,
      symbols: symbolsMap,
      netColors,
      netNames,
      selectedIds: selection?.type === 'schematic-symbol' ? selection.ids : [],
      highlightedNetId: ui.highlightedNetId,
      highlightedComponentId: ui.highlightedComponentId,
      hoverId: null,
      gridVisible: ui.gridVisible,
      tool: ui.tool,
      cursorMm: null,
    });
  }, [page, size, ui, selection, symbolsMap, netColors, netNames]);

  useEffect(() => {
    draw();
  }, [draw]);

  if (!page) return <div className="empty-state">{t('common.empty')}</div>;

  const posFromEvent = (e: React.MouseEvent): { x: number; y: number } | null => {
    const tf = trRef.current;
    const canvas = canvasRef.current;
    if (!tf || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const p = tf.toMm(e.clientX - rect.left, e.clientY - rect.top);
    return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
  };

  const showHint = (msg: string) => {
    setHintMsg(msg);
    window.setTimeout(() => setHintMsg((cur) => (cur === msg ? null : cur)), 2200);
  };

  const selectInstance = (id: string, additive: boolean) => {
    const inst = page.instances.find((i) => i.id === id);
    if (!inst) return;
    if (additive) s().toggleSelection('schematic-symbol', id);
    else s().select({ type: 'schematic-symbol', ids: [id] });
    useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, highlightedComponentId: id } } }));
    if (inst.annotations?.length) showHint(`${inst.reference}: ${inst.annotations[0].message}`);
    else showHint(t('sch.componentSelected', { ref: inst.reference }));
  };

  const highlightNet = (netId: string) => {
    useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, highlightedNetId: st.ui.schematic.highlightedNetId === netId ? null : netId } } }));
    const name = netNames.get(netId) ?? netId;
    showHint(t('sch.netHighlighted', { name }));
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      dragRef.current = { mode: 'pan', startX: e.clientX, startY: e.clientY, startPanX: ui.panX, startPanY: ui.panY, moved: false };
      return;
    }
    if (e.button !== 0) return;
    const tf = trRef.current;
    const canvas = canvasRef.current;
    if (!tf || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mmPos = tf.toMm(e.clientX - rect.left, e.clientY - rect.top);
    const hit = hitTestSch(mmPos.x, mmPos.y, page, symbolsMap);

    if (ui.tool === 'move' && hit.type === 'instance') {
      const inst = page.instances.find((i) => i.id === hit.id);
      if (inst) {
        selectInstance(inst.id, false);
        const p = posFromEvent(e)!;
        preMoveInstRef.current = { id: inst.id, x: inst.x, y: inst.y };
        dragRef.current = {
          mode: 'move',
          startX: e.clientX,
          startY: e.clientY,
          startPanX: ui.panX,
          startPanY: ui.panY,
          instanceId: inst.id,
          grabDxMm: p.x - toMm(inst.x),
          grabDyMm: p.y - toMm(inst.y),
          moved: false,
        };
        return;
      }
    }

    // default: select / highlight
    if (hit.type === 'instance') {
      selectInstance(hit.id, e.shiftKey || e.ctrlKey || e.metaKey);
    } else if (hit.type === 'wire' || hit.type === 'label' || hit.type === 'power') {
      if (hit.netId) highlightNet(hit.netId);
      if (hit.type === 'wire') {
        const wire = page.wires.find((w) => w.id === hit.id);
        if (wire) s().select({ type: 'wire', ids: [wire.id] });
      }
    } else {
      s().clearSelection();
      useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, highlightedNetId: null, highlightedComponentId: null } } }));
    }
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const drag = dragRef.current;
    if (drag) {
      if (drag.mode === 'pan') {
        useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, panX: drag.startPanX + (e.clientX - drag.startX), panY: drag.startPanY + (e.clientY - drag.startY) } } }));
        drag.moved = true;
        return;
      }
      if (drag.mode === 'move' && drag.instanceId) {
        const p = posFromEvent(e);
        if (p) {
          if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 3) drag.moved = true;
          const nx = p.x - (drag.grabDxMm ?? 0);
          const ny = p.y - (drag.grabDyMm ?? 0);
          useStore.setState((st) => ({
            data: {
              ...st.data,
              pages: st.data.pages.map((pg) => (pg.sheet.id === page.sheet.id ? { ...pg, instances: pg.instances.map((i) => (i.id === drag.instanceId ? { ...i, x: mm(nx), y: mm(ny) } : i)) } : pg)),
            },
          }));
        }
        return;
      }
    }
  };

  const onMouseUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.mode === 'move' && drag.instanceId && drag.moved) {
      const live = page.instances.find((i) => i.id === drag.instanceId);
      const pre = preMoveInstRef.current;
      if (live && pre) {
        // Revert the live position, then commit one undoable move via the store action.
        useStore.setState((st) => ({
          data: {
            ...st.data,
            pages: st.data.pages.map((pg) => (pg.sheet.id === page.sheet.id ? { ...pg, instances: pg.instances.map((i) => (i.id === drag.instanceId ? { ...i, x: pre.x, y: pre.y } : i)) } : pg)),
          },
        }));
        s().moveSymbolInstance(drag.instanceId, live.x, live.y);
        showHint(t('pcb.move.done', { name: live.reference }));
      }
    }
    preMoveInstRef.current = null;
  };

  const fit = () => {
    s().fitSchematic();
    showHint(t('sch.fit'));
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const tf = trRef.current;
    if (!canvas || !tf) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = tf.toMm(sx, sy);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.min(3.5, Math.max(0.35, ui.zoom * factor));
    const fitS = fitScaleSch(size.w, size.h, toMm(page.frame.w), toMm(page.frame.h));
    const scale = fitS * nextZoom;
    const fw = toMm(page.frame.w) * scale;
    const fh = toMm(page.frame.h) * scale;
    const baseX = size.w / 2 - fw / 2 - toMm(page.frame.x) * scale;
    const baseY = size.h / 2 - fh / 2 - toMm(page.frame.y) * scale;
    useStore.setState((st) => ({
      ui: { ...st.ui, schematic: { ...st.ui.schematic, zoom: nextZoom, panX: sx - baseX - before.x * scale, panY: sy - baseY - before.y * scale } },
    }));
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const tf = trRef.current;
    const canvas = canvasRef.current;
    if (!tf || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mmPos = tf.toMm(e.clientX - rect.left, e.clientY - rect.top);
    const hit = hitTestSch(mmPos.x, mmPos.y, page, symbolsMap);
    if (hit.type === 'instance') selectInstance(hit.id, false);
    setCtxMenu({ x: e.clientX, y: e.clientY, hit });
  };

  const locateInPcb = (instId: string) => {
    const inst = page.instances.find((i) => i.id === instId);
    if (!inst) return;
    // cross-probe: find the footprint linked to this schematic component (by componentId).
    const fp = useStore.getState().data.board.footprints.find((f) => f.componentId === inst.id);
    if (fp) {
      s().openDocument('pcb');
      s().select({ type: 'footprint', ids: [fp.id] });
      s().focusObject('footprint', fp.id);
      const zoom = Math.max(1.8, s().ui.pcb.zoom);
      const board = s().data.board;
      const ax = toMm(fp.x);
      const ay = toMm(fp.y);
      useStore.setState((st) => ({ ui: { ...st.ui, pcb: { ...st.ui.pcb, zoom, panX: (board.widthMm / 2 - ax) * 12 * zoom, panY: (board.heightMm / 2 - ay) * 12 * zoom } } }));
      s().toast('info', 'sch.locatePcb', { ref: inst.reference });
    } else {
      s().toast('warning', 'sch.locatePcbMission', { ref: inst.reference });
    }
  };

  const selectedInst = selection?.type === 'schematic-symbol' ? page.instances.find((i) => selection.ids.includes(i.id)) : undefined;
  const selectedNet = ui.highlightedNetId ? nets.find((n) => n.id === ui.highlightedNetId) : undefined;
  const pageIndex = pages.findIndex((p) => p.sheet.id === pageId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="schematic-page">
      <div className="tool-strip" data-testid="sch-toolbar">
        <button className={`tool-btn ${ui.tool === 'select' ? 'active' : ''}`} data-testid="sch-tool-select" onClick={() => s().setSchematicTool('select')} title={t('sch.toolbar.select')}>
          <Icon name="MousePointer2" size={13} /> {t('sch.select')}
        </button>
        <button className={`tool-btn ${ui.tool === 'move' ? 'active' : ''}`} data-testid="sch-tool-move" onClick={() => s().setSchematicTool('move')} title={t('sch.toolbar.move')}>
          <Icon name="Move" size={13} /> {t('sch.move')}
        </button>
        <button className={`tool-btn ${ui.tool === 'highlight' ? 'active' : ''}`} data-testid="sch-tool-highlight" onClick={() => s().setSchematicTool('highlight')} title={t('sch.toolbar.net')}>
          <Icon name="Zap" size={13} /> {t('sch.netHighlight')}
        </button>
        <span className="sep" />
        <button className="tool-btn" data-testid="sch-add-component" onClick={() => s().setAddComponentOpen(true)} title={t('sch.toolbar.addComponent')}>
          <Icon name="Plus" size={13} /> {t('sch.toolbar.addComponent')}
        </button>
        <span className="sep" />
        <button className="tool-btn" data-testid="sch-zoom-out" onClick={() => useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, zoom: Math.max(0.35, st.ui.schematic.zoom / 1.2) } } }))} title={t('sch.toolbar.zoomOut')}>
          <Icon name="Minus" size={13} />
        </button>
        <span className="badge" data-testid="sch-zoom-label">{Math.round(ui.zoom * 100)}%</span>
        <button className="tool-btn" data-testid="sch-zoom-in" onClick={() => useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, zoom: Math.min(3.5, st.ui.schematic.zoom * 1.2) } } }))} title={t('sch.toolbar.zoomIn')}>
          <Icon name="Plus" size={13} />
        </button>
        <button className="tool-btn" data-testid="sch-fit" onClick={fit} title={`${t('sch.toolbar.fit')}`}>
          <Icon name="Maximize2" size={13} /> {t('sch.fit')}
        </button>
        <button className={`tool-btn ${ui.gridVisible ? 'active' : ''}`} data-testid="sch-grid-toggle" onClick={() => s().setSchematicGrid(!ui.gridVisible)}>
          <Icon name="Grid3x3" size={13} /> {t('sch.grid')}
        </button>
        <span className="sep" />
        <div className="segmented" data-testid="sch-page-tabs">
          {pages.map((p, i) => (
            <button
              key={p.sheet.id}
              className={pageId === p.sheet.id ? 'active' : ''}
              data-testid={`sch-page-${p.sheet.id}`}
              onClick={() => {
                s().setSchematicPage(p.sheet.id);
                s().openDocument('schematic', { contextId: p.sheet.id });
                void i;
              }}
            >
              <Icon name="FileCircuit" size={12} /> {p.sheet.title}
            </button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        {hintMsg && (
          <span className="badge info" data-testid="sch-toast-inline" style={{ flex: 'none' }}>
            <Icon name="Info" size={10} /> {hintMsg}
          </span>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
          <div ref={hostRef} style={{ position: 'absolute', inset: 0 }}>
            <canvas
              ref={canvasRef}
              data-testid="schematic-canvas"
              style={{ display: 'block', cursor: ui.tool === 'move' ? 'move' : 'default', outline: 'none' }}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
              onMouseLeave={() => {
                dragRef.current = null;
              }}
              onWheel={onWheel}
              onDoubleClick={() => fit()}
              onContextMenu={onContextMenu}
              tabIndex={0}
              aria-label={t('sch.title')}
            />
          </div>

          <div style={{ position: 'absolute', left: 10, top: 10, display: 'flex', flexDirection: 'column', gap: 5, pointerEvents: 'none' }}>
            <span className="badge demo" style={{ pointerEvents: 'auto' }} data-testid="sch-demo-badge">
              {t('sch.notElectrical')}
            </span>
            {selectedNet && (
              <span className="badge accent" style={{ pointerEvents: 'auto' }} data-testid="sch-highlight-badge">
                <Icon name="Zap" size={10} /> {t('sch.selectedNet')}: {selectedNet.name}
              </span>
            )}
            {ui.tool === 'move' && (
              <span className="badge" style={{ pointerEvents: 'auto', background: 'var(--bg-3)', border: '1px solid var(--border)' }}>
                <Icon name="Info" size={10} /> {t('sch.moveHint')}
              </span>
            )}
          </div>

          <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 8, alignItems: 'center', pointerEvents: 'none' }}>
            <span className="badge" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>{t('sch.zoomHint')}</span>
          </div>

          <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', gap: 6, alignItems: 'center', fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }} data-testid="sch-legend">
            <span className="row gap-4"><i style={{ width: 14, height: 2, background: '#3fb950', display: 'inline-block' }} /> {t('sch.legend.wire')}</span>
            <span className="row gap-4"><i style={{ width: 14, height: 2, background: '#8b98a8', display: 'inline-block' }} /> {t('sch.legend.graphic')}</span>
            <span className="row gap-4"><i style={{ width: 8, height: 8, background: '#f2b84b', display: 'inline-block', borderRadius: 2 }} /> {t('sch.legend.label')}</span>
            <span className="row gap-4"><i style={{ width: 8, height: 2, background: '#d6b25e', display: 'inline-block' }} /> {t('sch.legend.pin')}</span>
            <span className="row gap-4"><i style={{ width: 8, height: 8, background: '#e05252', display: 'inline-block', borderRadius: 2 }} /> {t('sch.legend.power')}</span>
          </div>

          {ctxMenu && (
            <div className="ctx-menu" style={{ left: Math.min(ctxMenu.x, window.innerWidth - 220), top: Math.min(ctxMenu.y, window.innerHeight - 220) }} data-testid="sch-context-menu" onClick={(e) => e.stopPropagation()}>
              {ctxMenu.hit.type === 'instance' ? (
                <>
                  <div className="ctx-label">{ctxMenu.hit.ref}</div>
                  <button className="ctx-item" onClick={() => { selectInstance(ctxMenu.hit.id, false); setCtxMenu(null); }}>
                    <Icon name="Search" size={13} /> {t('sch.ctx.inspect')}
                  </button>
                  <button className="ctx-item" onClick={() => { locateInPcb(ctxMenu.hit.id); setCtxMenu(null); }}>
                    <Icon name="Crosshair" size={13} /> {t('sch.ctx.locatePcb')}
                  </button>
                  <button className="ctx-item" onClick={() => { useStore.getState().setAddComponentOpen(true); setCtxMenu(null); }}>
                    <Icon name="Plus" size={13} /> {t('sch.toolbar.addComponent')}
                  </button>
                  <div className="ctx-sep" />
                  <button
                    className="ctx-item danger"
                    onClick={() => {
                      const instId = ctxMenu.hit.id;
                      setCtxMenu(null);
                      s().select({ type: 'schematic-symbol', ids: [instId] });
                      s().openConfirm({
                        titleKey: 'confirm.deleteTitle',
                        bodyKey: 'confirm.deleteBody',
                        actionKey: 'confirm.deleteAction',
                        tone: 'danger',
                        onConfirm: () => useStore.getState().deleteSchematicObjects({ type: 'schematic-symbol', ids: [instId] }),
                      });
                    }}
                  >
                    <Icon name="Trash2" size={13} /> {t('sch.ctx.delete')}
                  </button>
                </>
              ) : ctxMenu.hit.type === 'wire' || ctxMenu.hit.type === 'label' || ctxMenu.hit.type === 'power' ? (
                <>
                  <div className="ctx-label">{netNames.get(ctxMenu.hit.netId ?? '') ?? t('sch.legend.unnamed')}</div>
                  <button className="ctx-item" onClick={() => { if (ctxMenu.hit.netId) highlightNet(ctxMenu.hit.netId); setCtxMenu(null); }}>
                    <Icon name="Zap" size={13} /> {t('sch.ctx.highlightNet')}
                  </button>
                  <button className="ctx-item" onClick={() => { s().clearSelection(); useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, highlightedNetId: null } } })); setCtxMenu(null); }}>
                    <Icon name="CircleSlash" size={13} /> {t('sch.ctx.clearSelection')}
                  </button>
                </>
              ) : (
                <>
                  <button className="ctx-item" onClick={() => { fit(); setCtxMenu(null); }}>
                    <Icon name="Maximize2" size={13} /> {t('sch.fit')}
                  </button>
                  <button className="ctx-item" onClick={() => { s().clearSelection(); useStore.setState((st) => ({ ui: { ...st.ui, schematic: { ...st.ui.schematic, highlightedNetId: null, highlightedComponentId: null } } })); setCtxMenu(null); }}>
                    <Icon name="CircleSlash" size={13} /> {t('sch.ctx.clearSelection')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <aside style={{ width: 240, minWidth: 240, borderLeft: '1px solid var(--border)', background: 'var(--bg-2)', display: 'flex', flexDirection: 'column', minHeight: 0 }} data-testid="sch-side">
          <div className="tabs" style={{ height: 32, padding: '0 4px' }}>
            <span className="tab active"><Icon name="FileCircuit" size={12} /> {t('sch.pageNavigator')}</span>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            <div className="insp-section">
              <div className="insp-title">
                <span className="ico"><Icon name="Layers" size={12} /></span> {t('sch.pages')}
              </div>
              <div className="list-rows">
                {pages.map((p, i) => (
                  <button
                    key={p.sheet.id}
                    className={`list-row clickable ${pageId === p.sheet.id ? 'selected' : ''}`}
                    style={{ background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-soft)', textAlign: 'left', borderRadius: 0 }}
                    data-testid={`sch-page-item-${p.sheet.id}`}
                    onClick={() => {
                      s().setSchematicPage(p.sheet.id);
                      s().openDocument('schematic', { contextId: p.sheet.id });
                    }}
                  >
                    <span className="badge accent mono">{i + 1}</span>
                    <span className="grow nowrap" style={{ fontWeight: 500 }}>{p.sheet.title}</span>
                    <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{p.instances.length}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="insp-section">
              <div className="insp-title">
                <span className="ico"><Icon name="Info" size={12} /></span> {t('sch.page')} {pageIndex + 1} — {page.sheet.title}
              </div>
              <div className="prop-row"><span className="k">{t('sch.componentCount')}</span><span className="v mono">{page.instances.length}</span></div>
              <div className="prop-row"><span className="k">{t('sch.wireCount')}</span><span className="v mono">{page.wires.filter((w) => w.kind === 'electrical').length}</span></div>
              <div className="prop-row"><span className="k">{t('sch.legend.graphic')}</span><span className="v mono">{page.wires.filter((w) => w.kind === 'graphic').length}</span></div>
              <div className="prop-row"><span className="k">{t('sch.legend.label')}</span><span className="v mono">{page.labels.length}</span></div>
              <div className="prop-row"><span className="k">{t('sch.legend.power')}</span><span className="v mono">{page.powerSymbols.length}</span></div>
            </div>

            <div className="insp-section">
              <div className="insp-title">
                <span className="ico"><Icon name="Boxes" size={12} /></span> {t('sch.componentCount')}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {page.instances.map((inst) => {
                  const isSel = selection?.type === 'schematic-symbol' && selection.ids.includes(inst.id);
                  return (
                    <div key={inst.id} className={`row gap-6 ${isSel ? 'selected' : ''}`} style={{ height: 24, padding: '0 4px', borderRadius: 4, cursor: 'pointer', background: isSel ? 'var(--accent-soft)' : 'transparent' }} data-testid={`sch-inst-${inst.reference}`} onClick={() => selectInstance(inst.id, false)}>
                      <span className="mono" style={{ width: 34, fontWeight: 600 }}>{inst.reference}</span>
                      <span className="grow dim nowrap" style={{ fontSize: 'var(--fs-xs)' }}>{inst.value}</span>
                      {inst.annotations?.length ? (
                        <span className="tone-warning" title={inst.annotations[0].message}>
                          <Icon name="AlertTriangle" size={11} />
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {selectedInst && (
              <div className="insp-section">
                <div className="insp-title">
                  <span className="ico"><Icon name="Search" size={12} /></span> {t('inspector.component')}
                </div>
                <div className="prop-row"><span className="k">{t('inspector.reference')}</span><span className="v mono">{selectedInst.reference}</span></div>
                <div className="prop-row"><span className="k">{t('inspector.value')}</span><span className="v">{selectedInst.value}</span></div>
                <div className="prop-row"><span className="k">{t('inspector.id')}</span><span className="v mono" style={{ fontSize: 'var(--fs-xs)' }}>{selectedInst.id}</span></div>
                <div className="prop-row"><span className="k">{t('inspector.footprint')}</span><span className="v mono">{selectedInst.footprintId ?? '—'}</span></div>
                <div className="row gap-6" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                  <button className="btn xs" data-testid="sch-locate-pcb" onClick={() => locateInPcb(selectedInst.id)}>
                    <Icon name="Crosshair" size={11} /> {t('sch.ctx.locatePcb')}
                  </button>
                </div>
                {Object.entries(selectedInst.properties).length > 0 && (
                  <>
                    <div className="divider" />
                    {Object.entries(selectedInst.properties).map(([k, v]) => (
                      <div className="prop-row" key={k}><span className="k">{k}</span><span className="v" style={{ whiteSpace: 'normal' }}>{v}</span></div>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
