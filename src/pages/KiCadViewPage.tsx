// SPDX-License-Identifier: Apache-2.0
// Professional "KiCad WebView" read-only view (UI-004 + UI-005).
//
// Renders EITHER the bundled self-authored Demo project (public/kicad-demo) OR the local KiCad
// project the user imported through the native dialog / recent list (files served read-only from
// the token-scoped localhost file server; see src-tauri/src/kicad.rs).
//
// READ-ONLY: renders real KiCad files; never edits them, never runs ERC/DRC/SPICE, never
// certifies manufacturing readiness, and never sends project data off the machine.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner } from '../app/ui';
import {
  closeProject,
  dismissError,
  openViaDialog,
  reloadProject,
  updateMetrics,
  useKicadState,
  type KicadNavView,
} from '../core/kicad/projectStore';
import type { KicadModelInfo, KicadProject } from '../core/kicad/types';

type ViewKind = 'pcb' | '3d' | 'schematic';

interface KiCadViewerInstance {
  load(src: string | { entry: string; files: Array<{ path: string; url: string }> }): Promise<boolean>;
  setView(view: ViewKind): Promise<boolean>;
  openFile(path: string): Promise<boolean>;
  getFiles(): Array<{ path: string }>;
  getParts(): unknown[];
  getNets(): unknown[];
  getLayers(): unknown[];
  getRenderStats?(): Record<string, unknown> | null;
  fit(): void;
  dispose(): void;
  addEventListener(name: string, cb: (ev: { detail?: unknown }) => void): void;
}

interface KiCadWebViewGlobal {
  Viewer: new (el: Element, options?: Record<string, unknown>) => KiCadViewerInstance;
}

declare global {
  interface Window {
    KiCadWebView?: KiCadWebViewGlobal;
    __openpcbKicadDebug?: {
      getRenderStats: () => Record<string, unknown> | null;
      getFiles: () => Array<{ path: string }>;
    };
  }
}

interface ReadyInfo {
  path: string;
  view: ViewKind;
  warnings: string[];
}

const SDK_URL = 'kicad-webview/kicad-webview.min.js';
const DEMO_PROJECT_URL = 'kicad-demo/project.json';

let sdkPromise: Promise<KiCadWebViewGlobal> | null = null;

/** Load the classic SDK script once (resolves with the global `KiCadWebView`). */
function loadSdk(): Promise<KiCadWebViewGlobal> {
  if (typeof window !== 'undefined' && window.KiCadWebView) return Promise.resolve(window.KiCadWebView);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<KiCadWebViewGlobal>((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('KiCad WebView requires a browser environment'));
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[data-kicad-sdk="1"]`);
    const done = () => {
      if (window.KiCadWebView) resolve(window.KiCadWebView);
      else reject(new Error('KiCad WebView SDK loaded but global KiCadWebView is missing'));
    };
    if (existing) {
      if (window.KiCadWebView) resolve(window.KiCadWebView);
      else {
        existing.addEventListener('load', done, { once: true });
        existing.addEventListener('error', () => reject(new Error('KiCad WebView SDK failed to load')), { once: true });
      }
      return;
    }
    const script = document.createElement('script');
    script.src = new URL(SDK_URL, document.baseURI).href;
    script.async = true;
    script.dataset.kicadSdk = '1';
    script.onload = done;
    script.onerror = () => reject(new Error('KiCad WebView SDK failed to load'));
    document.head.appendChild(script);
  });
  sdkPromise = sdkPromise.catch((err) => {
    sdkPromise = null;
    throw err;
  });
  return sdkPromise;
}

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function modelBadge(m: KicadModelInfo, t: (k: string) => string): { cls: string; label: string } {
  switch (m.status) {
    case 'present':
      return { cls: 'ok', label: t('local.modelStatusPresent') };
    case 'unsupported-step':
      return { cls: 'warn', label: t('local.modelStatusStep') };
    case 'unsupported':
      return { cls: 'warn', label: t('local.modelStatusUnsupported') };
    default:
      return { cls: 'err', label: t('local.modelStatusMissing') };
  }
}

function modeLabel(p: KicadProject, t: (k: string) => string): string {
  return p.mode === 'project' ? t('local.modeProject') : p.mode === 'pro' ? t('local.modePro') : t('local.modeFile');
}

export function KiCadViewPage() {
  const { t } = useT();
  const kicad = useKicadState();
  const project = kicad.project;
  const isLocal = !!project;

  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<KiCadViewerInstance | null>(null);
  const currentViewRef = useRef<ViewKind>('pcb');
  const currentFileRef = useRef<string>('');
  const busyRef = useRef(false);
  const phaseRef = useRef<'loading' | 'ready' | 'error'>('loading');
  const demoPcbRef = useRef<string | null>(null);
  const demoSchRef = useRef<string | null>(null);
  const handledNavRef = useRef<number | null>(null);
  const loadStartRef = useRef<number>(0);

  const [phase, setPhaseState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<ReadyInfo | null>(null);
  const [counts, setCounts] = useState<{ parts: number; nets: number; layers: number } | null>(null);
  const [view, setView] = useState<ViewKind>('pcb');
  const [busy, setBusyState] = useState(false);
  const [loadMs, setLoadMs] = useState<number | null>(null);
  const [switchMs, setSwitchMs] = useState<number | null>(null);
  const [modelStats, setModelStats] = useState<{ loaded: number | null; components: number | null } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const setPhase = (p: 'loading' | 'ready' | 'error') => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const setBusy = (b: boolean) => {
    busyRef.current = b;
    setBusyState(b);
  };

  const refreshCounts = useCallback(() => {
    const v = viewerRef.current;
    if (!v) return;
    try {
      setCounts({ parts: v.getParts().length, nets: v.getNets().length, layers: v.getLayers().length });
    } catch {
      /* ignore */
    }
  }, []);

  /* ------------------------------ viewer lifecycle ----------------------------- */
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let viewer: KiCadViewerInstance | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    const p = project;

    const poll3d = (v: KiCadViewerInstance) => {
      let tries = 0;
      const tick = () => {
        if (cancelled) return;
        tries += 1;
        try {
          const stats = v.getRenderStats?.() as { loadedModelCount?: number; componentCount?: number } | null;
          if (stats && typeof stats.loadedModelCount === 'number') {
            const next = {
              loaded: stats.loadedModelCount,
              components: typeof stats.componentCount === 'number' ? stats.componentCount : null,
            };
            setModelStats(next);
            updateMetrics({ last3dModels: next, last3dStatsAt: new Date().toISOString() });
            if (tries >= 3 && next.loaded > 0) return;
          }
        } catch {
          /* ignore */
        }
        if (tries < 16) pollTimer = setTimeout(tick, 600);
      };
      pollTimer = setTimeout(tick, 650);
    };

    (async () => {
      setPhase('loading');
      setError(null);
      setCounts(null);
      setInfo(null);
      setModelStats(null);
      setLoadMs(null);
      setSwitchMs(null);
      handledNavRef.current = null;
      try {
        if (p && !p.entry) {
          setPhase('error');
          setError(p.errors.join('；') || '未找到可渲染的 KiCad 图纸');
          return;
        }
        const sdk = await loadSdk();
        if (cancelled) return;
        host.innerHTML = '';
        viewer = new sdk.Viewer(host, { theme: 'dark' });
        viewerRef.current = viewer;
        window.__openpcbKicadDebug = {
          getRenderStats: () => viewer?.getRenderStats?.() ?? null,
          getFiles: () => viewer?.getFiles?.() ?? [],
        };
        currentViewRef.current = p?.initialView ?? 'pcb';
        currentFileRef.current = p?.entry ?? '';
        setView(currentViewRef.current);

        viewer.addEventListener('ready', (ev) => {
          if (cancelled) return;
          const d = (ev.detail ?? {}) as Partial<ReadyInfo>;
          const v = (d.view as ViewKind) ?? currentViewRef.current;
          currentViewRef.current = v;
          currentFileRef.current = d.path ?? '';
          setView(v);
          const warnings = Array.isArray(d.warnings) ? d.warnings : [];
          setInfo({ path: d.path ?? '', view: v, warnings });
          setPhase('ready');
          refreshCounts();
          const elapsed = loadStartRef.current ? nowMs() - loadStartRef.current : 0;
          if (elapsed > 0) {
            setLoadMs(elapsed);
            updateMetrics({ lastLoadMs: Math.round(elapsed), lastView: v, readyWarnings: warnings, readyPath: d.path ?? null });
          }
          if (v === '3d') poll3d(viewer!);
        });
        viewer.addEventListener('viewchange', (ev) => {
          if (cancelled) return;
          const d = (ev.detail ?? {}) as { view?: ViewKind };
          if (d.view) {
            currentViewRef.current = d.view;
            setView(d.view);
            if (d.view === '3d') poll3d(viewer!);
          }
        });
        viewer.addEventListener('error', (ev) => {
          if (cancelled) return;
          const d = (ev.detail ?? {}) as { message?: string };
          setError(d.message ?? 'Viewer error');
        });

        loadStartRef.current = nowMs();
        if (p) {
          await viewer.load(p.manifest);
        } else {
          await viewer.load(new URL(DEMO_PROJECT_URL, document.baseURI).href);
        }
        if (cancelled) return;
        refreshCounts();
        try {
          const files = viewer.getFiles();
          demoPcbRef.current = files.find((f) => /\.kicad_pcb$/i.test(f.path))?.path ?? null;
          demoSchRef.current = files.find((f) => /\.kicad_sch$/i.test(f.path))?.path ?? null;
        } catch {
          /* ignore */
        }
      } catch (e) {
        if (cancelled) return;
        setPhase('error');
        setError((e as Error).message || String(e));
      }
    })();

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
      try {
        viewer?.dispose();
      } catch {
        /* ignore */
      }
      viewerRef.current = null;
      busyRef.current = false;
      if (window.__openpcbKicadDebug) delete window.__openpcbKicadDebug;
      if (host) host.innerHTML = '';
    };
    // Re-create the viewer for a new imported project (new token) or an explicit Demo reload.
  }, [project, reloadTick, refreshCounts]);

  /* --------------------------------- navigation ------------------------------- */
  const openDrawing = async (file: string | null, targetView: ViewKind) => {
    const v = viewerRef.current;
    if (!v || busyRef.current || phaseRef.current !== 'ready') return;
    const target = file || currentFileRef.current;
    if (!target) return;
    if (target === currentFileRef.current && targetView === currentViewRef.current) return;
    setBusy(true);
    const started = nowMs();
    // Measure this view switch from the moment the operation starts (used by the "view load" metric).
    loadStartRef.current = started;
    try {
      if (target !== currentFileRef.current) {
        await v.openFile(target);
        currentFileRef.current = target;
      }
      await v.setView(targetView);
      currentViewRef.current = targetView;
      setView(targetView);
      refreshCounts();
      const ms = nowMs() - started;
      setSwitchMs(ms);
      updateMetrics({ lastViewSwitchMs: Math.round(ms) });
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(false);
    }
  };

  const openDrawingRef = useRef(openDrawing);

  // Keep the navigation callback ref in sync after each render (not during render).
  useEffect(() => {
    openDrawingRef.current = openDrawing;
  });

  // Project-tree / link navigation requests (set by the Explorer / project tree / menu).
  useEffect(() => {
    const nav = kicad.nav;
    if (!nav || phase !== 'ready') return;
    if (handledNavRef.current === nav.nonce) return;
    if (currentFileRef.current === nav.file && currentViewRef.current === nav.view) {
      handledNavRef.current = nav.nonce;
      return;
    }
    handledNavRef.current = nav.nonce;
    void openDrawingRef.current(nav.file, nav.view as KicadNavView);
  }, [kicad.nav, phase]);

  const pcbTarget = () => project?.pcb ?? demoPcbRef.current;
  const schTarget = () => project?.schematicRoot ?? demoSchRef.current;

  const switchTo = (target: ViewKind) => {
    if (target === 'schematic') void openDrawing(schTarget(), 'schematic');
    else void openDrawing(pcbTarget(), target);
  };

  const reload = () => {
    if (isLocal) void reloadProject();
    else setReloadTick((v) => v + 1);
  };

  /* ---------------------------------- derived --------------------------------- */
  const warningsAll = [...(project?.warnings ?? []), ...(info?.warnings ?? [])];
  const errorsAll = [...(project?.errors ?? []), ...(error ? [error] : [])];
  const modelLoadedShown = modelStats?.loaded ?? null;
  const openMsShown = project?.timings.totalMs ?? kicad.lastOpenMs ?? null;
  const localNotice = project
    ? `${t('local.localBadge')}: ${project.name} — ${t('local.readonlyNote')}`
    : t('kicad.demoNotice');

  return (
    <div className="kicadview-root" data-testid="kicadview-page" data-mode={isLocal ? 'local' : 'demo'}>
      <div className="tool-strip" data-testid="kicadview-toolbar">
        <span className="tool-group-label">
          <Icon name="Scan" size={13} /> {t('kicad.title')}
        </span>
        {isLocal ? (
          <span className="badge info" data-testid="kicadview-local-badge">
            {t('local.localBadge')}
          </span>
        ) : (
          <span className="badge demo" data-testid="kicadview-demo-badge">
            {t('local.demoBadge')}
          </span>
        )}
        <span className="sep" />
        {(
          [
            ['pcb', 'kicad.viewPcb', 'PenTool'],
            ['3d', 'kicad.view3d', 'Box'],
            ['schematic', 'kicad.viewSchematic', 'CircuitBoard'],
          ] as const
        ).map(([k, key, icon]) => (
          <button
            key={k}
            className={`tool-btn ${view === k ? 'active' : ''}`}
            data-testid={`kicadview-view-${k}`}
            disabled={phase !== 'ready' || busy}
            onClick={() => switchTo(k)}
          >
            <Icon name={icon} size={13} /> {t(key)}
          </button>
        ))}
        <span className="sep" />
        <button className="tool-btn" data-testid="kicadview-fit" disabled={phase !== 'ready'} onClick={() => viewerRef.current?.fit()}>
          <Icon name="Maximize2" size={13} /> {t('kicad.fit')}
        </button>
        {isLocal && (
          <>
            <button
              className="tool-btn"
              data-testid="kicadview-reload"
              disabled={kicad.phase === 'opening' || phase === 'loading'}
              title={t('local.reload')}
              onClick={reload}
            >
              <Icon name="RefreshCw" size={13} /> {t('local.reload')}
            </button>
            <button className="tool-btn" data-testid="kicadview-close" disabled={kicad.phase === 'opening'} title={t('local.close')} onClick={() => void closeProject()}>
              <Icon name="X" size={13} /> {t('local.closeShort')}
            </button>
          </>
        )}
        <span className="sep" />
        <button
          className="tool-btn"
          data-testid="kicadview-open-project"
          disabled={!kicad.desktopAvailable || kicad.phase === 'opening'}
          title={kicad.desktopAvailable ? t('local.openProjectMenu') : t('local.desktopOnly')}
          onClick={() => void openViaDialog('project')}
        >
          <Icon name="FolderOpen" size={13} /> {t('local.openProjectShort')}
        </button>
        <button
          className="tool-btn"
          data-testid="kicadview-open-file"
          disabled={!kicad.desktopAvailable || kicad.phase === 'opening'}
          title={kicad.desktopAvailable ? t('local.openFileMenu') : t('local.desktopOnly')}
          onClick={() => void openViaDialog('file')}
        >
          <Icon name="FileText" size={13} /> {t('local.openFileShort')}
        </button>
        <button
          className="tool-btn"
          data-testid="kicadview-open-editor"
          title={t('kicad.openSelfDrawn')}
          onClick={() => {
            try {
              useStore.getState().openDocument('pcb');
            } catch {
              /* ignore */
            }
          }}
        >
          <Icon name="PenTool" size={13} /> {t('kicad.openSelfDrawn')}
        </button>
        <span style={{ flex: 1 }} />
        <span className="badge demo" data-testid="kicadview-readonly">
          {t('kicad.readOnly')}
        </span>
      </div>

      <DemoBanner text={localNotice} tone="info" icon={isLocal ? 'Lock' : 'Info'} testId="kicadview-banner" />

      {kicad.error && (
        <div className="lp-error kicad-store-error" data-testid="kicadview-store-error" role="alert">
          <Icon name="AlertTriangle" size={12} />
          <div className="lp-error-text">
            <div>{kicad.error}</div>
            <div className="lp-error-hint">{t('local.relocateHint')}</div>
          </div>
          <button className="lp-x" title={t('common.close')} data-testid="kicadview-store-error-dismiss" onClick={dismissError}>
            <Icon name="X" size={11} />
          </button>
        </div>
      )}

      <div className="kicadview-body">
        <div className="kicadview-canvas">
          <div ref={hostRef} data-testid="kicadview-host" className="kicadview-host" />
          {phase === 'loading' && (
            <div className="empty-state kicadview-overlay" data-testid="kicadview-loading">
              <span className="spinner" />
              <div>{isLocal ? `${t('local.opening')} ${project?.name ?? ''}` : t('kicad.loading')}</div>
            </div>
          )}
          {phase === 'error' && (
            <div className="empty-state kicadview-overlay" data-testid="kicadview-error">
              <Icon name="AlertTriangle" size={22} />
              <div>{t('kicad.error')}</div>
              <div className="hint kicad-error-text">{error}</div>
              {isLocal && (
                <div className="lp-open-row" style={{ marginTop: 8 }}>
                  <button className="lp-btn primary" onClick={() => void openViaDialog('project')}>
                    <Icon name="FolderOpen" size={12} /> {t('local.openProject')}
                  </button>
                  <button className="lp-btn" onClick={() => void closeProject()}>
                    <Icon name="X" size={12} /> {t('local.close')}
                  </button>
                </div>
              )}
            </div>
          )}
          {phase === 'ready' && error && (
            <div className="badge error kicadview-inline-error" data-testid="kicadview-inline-error">
              {error}
            </div>
          )}
          {phase === 'ready' && isLocal && (
            <div className="kicadview-chip" data-testid="kicadview-file-chip" title={project?.root}>
              <Icon name="Lock" size={10} /> {t('local.readOnly')} · {project?.name}
            </div>
          )}
        </div>

        <aside className="kicadview-side" data-testid="kicadview-side">
          {isLocal && project && (
            <div className="insp-section" data-testid="kicadview-project-panel">
              <div className="insp-title">
                <span className="ico">
                  <Icon name="FolderOpen" size={12} />
                </span>
                {t('local.projectInfo')}
              </div>
              <div className="prop-row">
                <span className="k">{t('local.name')}</span>
                <span className="v" data-testid="kicadview-project-name">{project.name}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.root')}</span>
                <span className="v mono lp-ellipsis" title={project.root} data-testid="kicadview-project-root">{project.root}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.mode')}</span>
                <span className="v">{modeLabel(project, t)}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.pcbFile')}</span>
                <span className="v mono lp-ellipsis" title={project.pcb ?? ''} data-testid="kicadview-project-pcb">{project.pcb ?? '—'}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.schRoot')}</span>
                <span className="v mono lp-ellipsis" title={project.schematicRoot ?? ''}>{project.schematicRoot ?? '—'}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.sheetCount')}</span>
                <span className="v mono" data-testid="kicadview-sheet-count">{project.sheetInstanceCount}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.copperLayers')}</span>
                <span className="v mono" data-testid="kicadview-copper-layers">{project.boardStats.copperLayers || '—'}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.versions')}</span>
                <span className="v mono">
                  PCB {project.boardStats.pcbVersion ?? '—'} / SCH {project.boardStats.schVersion ?? '—'}
                </span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.openMs')}</span>
                <span className="v mono" data-testid="kicadview-open-ms">{openMsShown !== null ? `${Math.round(openMsShown)} ms` : '—'}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.loadMs')}</span>
                <span className="v mono" data-testid="kicadview-load-ms">{loadMs !== null ? `${Math.round(loadMs)} ms` : '—'}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.switchMs')}</span>
                <span className="v mono" data-testid="kicadview-switch-ms">{switchMs !== null ? `${Math.round(switchMs)} ms` : '—'}</span>
              </div>
              <div className="prop-row">
                <span className="k">{t('local.diagnostics')}</span>
                <span className="v mono">
                  <span data-testid="kicadview-warn-count">{warningsAll.length}</span> W /{' '}
                  <span data-testid="kicadview-err-count">{errorsAll.length}</span> E
                </span>
              </div>
            </div>
          )}

          <div className="insp-section">
            <div className="insp-title">
              <span className="ico">
                <Icon name="Info" size={12} />
              </span>
              {t('kicad.engine')}
            </div>
            <div className="prop-row"><span className="k">{t('kicad.engineName')}</span><span className="v">{t('kicad.engineNameVal')}</span></div>
            <div className="prop-row"><span className="k">{t('kicad.license')}</span><span className="v mono">MPL-2.0</span></div>
            <div className="prop-row"><span className="k">{t('kicad.source')}</span><span className="v">{t('kicad.sourceVal')}</span></div>
            <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>{t('kicad.positionNote')}</div>
          </div>

          {phase === 'ready' && (
            <div className="insp-section">
              <div className="insp-title">
                <span className="ico">
                  <Icon name="Boxes" size={12} />
                </span>
                {t('kicad.parsed')}
              </div>
              <div className="prop-row">
                <span className="k">{t('kicad.file')}</span>
                <span className="v mono lp-ellipsis" style={{ fontSize: 'var(--fs-xs)' }} data-testid="kicadview-ready-path" title={info?.path ?? ''}>
                  {info?.path ?? '—'}
                </span>
              </div>
              <div className="prop-row"><span className="k">{t('kicad.parts')}</span><span className="v mono" data-testid="kicadview-count-parts">{counts?.parts ?? '—'}</span></div>
              <div className="prop-row"><span className="k">{t('kicad.nets')}</span><span className="v mono" data-testid="kicadview-count-nets">{counts?.nets ?? '—'}</span></div>
              <div className="prop-row"><span className="k">{t('kicad.layers')}</span><span className="v mono" data-testid="kicadview-count-layers">{counts?.layers ?? '—'}</span></div>
              <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>{isLocal ? t('local.parsedCountsNote') : t('kicad.parsedNote')}</div>
            </div>
          )}

          {isLocal && project && (
            <div className="insp-section" data-testid="kicadview-model-section">
              <div className="insp-title">
                <span className="ico">
                  <Icon name="Box" size={12} />
                </span>
                {t('local.models')}
              </div>
              <div className="prop-row">
                <span className="k">{t('local.modelsFoundOf')}</span>
                <span className="v mono" data-testid="kicadview-model-summary">
                  {project.modelSummary.present}/{project.modelSummary.total}
                  {project.modelSummary.missing > 0 && <span className="lp-tag lp-tag-err" style={{ marginLeft: 6 }}>{project.modelSummary.missing} {t('local.missing')}</span>}
                  {project.modelSummary.step > 0 && <span className="lp-tag lp-tag-warn" style={{ marginLeft: 6 }}>{project.modelSummary.step} STEP</span>}
                </span>
              </div>
              {modelLoadedShown !== null && (
                <div className="prop-row">
                  <span className="k">{t('local.modelsLoaded')}</span>
                  <span className="v mono" data-testid="kicadview-model-loaded">
                    {modelLoadedShown}
                    {modelStats?.components !== null && modelStats?.components !== undefined ? ` / ${modelStats.components} ${t('local.components')}` : ''}
                  </span>
                </div>
              )}
              {project.models.length === 0 ? (
                <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>—</div>
              ) : (
                <div className="kv-model-list" data-testid="kicadview-model-list">
                  {project.models.map((m, i) => {
                    const b = modelBadge(m, t);
                    return (
                      <div key={i} className="kv-model-row" data-testid={`kicadview-model-${i}`} data-status={m.status} title={m.reason ?? m.rawPath}>
                        <span className="kv-model-ref mono">{m.reference}</span>
                        <span className="kv-model-path nowrap">{m.resolvedPath ?? m.rawPath}</span>
                        <span className={`lp-tag lp-tag-${b.cls}`}>{b.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {project.modelSummary.missing > 0 && (
                <div className="kv-note dim" data-testid="kicadview-missing-model-note">
                  {t('local.missingModelNote')}
                </div>
              )}
              {project.modelSummary.step > 0 && (
                <div className="kv-note dim" data-testid="kicadview-step-note">
                  {t('local.stepNote')}
                </div>
              )}
            </div>
          )}

          {(warningsAll.length > 0 || errorsAll.length > 0 || (isLocal && project)) && (
            <div className="insp-section" data-testid="kicadview-diagnostics">
              <div className="insp-title">
                <span className="ico">
                  <Icon name="AlertTriangle" size={12} />
                </span>
                {t('local.diagnostics')}
              </div>
              {errorsAll.length > 0 && (
                <div className="kv-diag-list" data-testid="kicadview-diagnostic-errors">
                  {errorsAll.map((e, i) => (
                    <div key={`e${i}`} className="kv-diag kv-diag-err">
                      <span className="lp-tag lp-tag-err">E</span> {e}
                    </div>
                  ))}
                </div>
              )}
              {warningsAll.length > 0 && (
                <div className="kv-diag-list" data-testid="kicadview-warnings">
                  {warningsAll.map((w, i) => (
                    <div key={`w${i}`} className="kv-diag kv-diag-warn">
                      <span className="lp-tag lp-tag-warn">W</span> {w}
                    </div>
                  ))}
                </div>
              )}
              {warningsAll.length === 0 && errorsAll.length === 0 && (
                <div className="dim" style={{ fontSize: 'var(--fs-xs)' }} data-testid="kicadview-diagnostics-empty">
                  {t('local.ready')} — 0 W / 0 E
                </div>
              )}
            </div>
          )}

          <div className="insp-section">
            <div className="insp-title">
              <span className="ico">
                <Icon name="ShieldCheck" size={12} />
              </span>
              {t('kicad.limits')}
            </div>
            <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{t('kicad.limitsText')}</div>
          </div>
        </aside>
      </div>
    </div>
  );
}
