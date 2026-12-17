// SPDX-License-Identifier: Apache-2.0
// Local KiCad project UI (UI-005): project explorer section, dashboard panel and recent list.
// All state lives in `core/kicad/projectStore`; this file is presentation + navigation only.
import { useState, type MouseEvent } from 'react';
import { useT } from './i18n';
import { Icon } from './icons';
import {
  clearRecent,
  closeProject,
  dismissError,
  navigateTo,
  openFromPath,
  openViaDialog,
  reloadProject,
  removeRecent,
  useKicadState,
} from '../core/kicad/projectStore';
import { baseName } from '../core/kicad/manifest';
import type { KicadModelInfo, KicadSheetNode } from '../core/kicad/types';
import { openWorkflow } from '../core/p1/p1Store';

function modelStatusBadge(m: KicadModelInfo, t: (k: string) => string): { cls: string; label: string } {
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

export function RecentProjectRows({ compact = false, idPrefix = 'local' }: { compact?: boolean; idPrefix?: string }) {
  const { t } = useT();
  const st = useKicadState();
  if (!st.recent.length) {
    return (
      <div className="lp-empty-line dim" data-testid={`${idPrefix}-recent-empty`}>
        {t('local.recentEmpty')}
      </div>
    );
  }
  return (
    <div className="lp-recent" data-testid={`${idPrefix}-recent-list`}>
      {st.recent.slice(0, compact ? 5 : 8).map((r, i) => (
        <div
          key={r.path}
          className="lp-recent-row"
          data-testid={`${idPrefix}-recent-${i}`}
          title={r.path}
          onClick={() => {
            if (st.phase !== 'opening') void openFromPath(r.path);
          }}
        >
          <span className="lp-ri">
            <Icon name="FolderOpen" size={12} />
          </span>
          <span className="lp-recent-name nowrap">{r.name}</span>
          <span className="lp-recent-path nowrap dim">{r.path}</span>
          <button
            className="lp-x"
            title={t('local.recentRemove')}
            data-testid={`${idPrefix}-recent-remove-${i}`}
            onClick={(e: MouseEvent) => {
              e.stopPropagation();
              void removeRecent(r.path);
            }}
          >
            <Icon name="X" size={10} />
          </button>
        </div>
      ))}
    </div>
  );
}

function SheetRows({ node, depth }: { node: KicadSheetNode; depth: number }) {
  const { t } = useT();
  const [open, setOpen] = useState(true);
  const hasChildren = node.children.length > 0;
  const isRoot = node.id.startsWith('root:') && !node.id.includes('>');
  return (
    <>
      <div
        className={`tree-node lp-node ${node.missing ? 'lp-missing' : ''}`}
        style={{ paddingLeft: 4 + depth * 14 }}
        data-testid={isRoot ? 'kicad-tree-sch-root' : `kicad-tree-sheet-${node.id}`}
        data-file={node.file}
        title={`${node.file}\n${node.missing ? t('local.missing') : t('local.navigateHint')}`}
        onDoubleClick={() => {
          if (!node.missing && !isRoot) navigateTo(node.file, 'schematic');
          else if (!node.missing && isRoot) navigateTo(node.file, 'schematic');
        }}
      >
        {hasChildren ? (
          <span
            className="chev"
            onClick={(e) => {
              e.stopPropagation();
              setOpen((v) => !v);
            }}
          >
            <Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={11} />
          </span>
        ) : (
          <span className="chev" />
        )}
        <span className="node-icon">
          <Icon name={node.missing ? 'AlertTriangle' : isRoot ? 'CircuitBoard' : 'FileText'} size={12} />
        </span>
        <span className="node-label lp-label">{node.title}</span>
        {node.missing ? (
          <span className="badge error lp-badge" data-testid={`kicad-tree-missing-${node.id}`}>
            {t('local.missing')}
          </span>
        ) : (
          <span className="lp-file dim nowrap">{baseName(node.file)}</span>
        )}
      </div>
      {hasChildren &&
        open &&
        node.children.map((c) => <SheetRows key={c.id} node={c} depth={depth + 1} />)}
    </>
  );
}

/** Project tree shown in the left Explorer while a local project is open (or an open card if not). */
export function LocalProjectExplorer() {
  const { t } = useT();
  const st = useKicadState();
  const project = st.project;
  const [resourcesOpen, setResourcesOpen] = useState(false);

  const startOpen = (mode: 'project' | 'file') => {
    if (!st.desktopAvailable) {
      void openViaDialog(mode); // surfaces the desktop-only error message
      return;
    }
    void openViaDialog(mode);
  };

  return (
    <div className="local-proj" data-testid="local-project-section">
      <div className="explorer-section-title lp-section-title">
        <Icon name="Scan" size={11} /> {t('local.title')}
        <span className="lp-title-actions">
          <button className="icon-btn" data-testid="local-open-project" title={t('local.openProjectMenu')} onClick={() => startOpen('project')}>
            <Icon name="FolderPlus" size={13} />
          </button>
          <button className="icon-btn" data-testid="local-open-file" title={t('local.openFileMenu')} onClick={() => startOpen('file')}>
            <Icon name="FileText" size={13} />
          </button>
        </span>
      </div>

      {st.error && (
        <div className="lp-error" data-testid="local-error" role="alert">
          <Icon name="AlertTriangle" size={12} />
          <div className="lp-error-text">
            <div>{st.error}</div>
            <div className="lp-error-hint">{t('local.relocateHint')}</div>
          </div>
          <button className="lp-x" title={t('common.close')} data-testid="local-error-dismiss" onClick={dismissError}>
            <Icon name="X" size={11} />
          </button>
        </div>
      )}

      {st.phase === 'opening' && (
        <div className="lp-opening" data-testid="local-opening">
          <span className="spinner" /> {t('local.opening')}
        </div>
      )}

      {project ? (
        <div className="lp-tree" data-testid="local-project-tree">
          <div
            className="tree-node lp-root"
            data-testid="kicad-tree-project"
            title={`${project.root}\n${t('local.treeHint')}`}
            onDoubleClick={() => navigateTo(project.entry, project.initialView)}
          >
            <span className="node-icon">
              <Icon name="FolderOpen" size={13} />
            </span>
            <span className="node-label lp-label">{project.name}</span>
            <span className="badge demo lp-badge">{t('local.readOnly')}</span>
          </div>
          <div className="lp-root-path dim nowrap" title={project.root} data-testid="kicad-tree-root-path">
            {project.root}
          </div>

          {project.pcb && (
            <div
              className="tree-node lp-node"
              style={{ paddingLeft: 18 }}
              data-testid="kicad-tree-pcb"
              data-file={project.pcb}
              title={`${project.pcb}\n${t('local.navigateHint')}`}
              onDoubleClick={() => navigateTo(project.pcb!, 'pcb')}
            >
              <span className="node-icon">
                <Icon name="Cpu" size={13} />
              </span>
              <span className="node-label lp-label">{baseName(project.pcb)}</span>
              <button
                className="lp-mini-btn"
                data-testid="kicad-tree-pcb3d"
                title={t('local.view3dForPcb')}
                onClick={(e) => {
                  e.stopPropagation();
                  navigateTo(project.pcb!, '3d');
                }}
              >
                <Icon name="Box" size={11} /> 3D
              </button>
            </div>
          )}

          {project.sheetTree ? (
            <SheetRows node={project.sheetTree} depth={1} />
          ) : (
            <div className="lp-note dim" data-testid="kicad-tree-no-sch">
              {t('local.noSch')}
            </div>
          )}

          <div
            className="tree-node lp-node"
            style={{ paddingLeft: 18 }}
            data-testid="kicad-tree-workflow"
            title={t('wf.entryHint')}
            onClick={() => openWorkflow('data')}
          >
            <span className="node-icon">
              <Icon name="Workflow" size={13} />
            </span>
            <span className="node-label lp-label">{t('wf.treeEntry')}</span>
            <span className="lp-mini-btn" style={{ pointerEvents: 'none' }}>
              P1
            </span>
          </div>
          <div
            className="tree-node lp-node"
            style={{ paddingLeft: 18 }}
            data-testid="kicad-tree-tx"
            title={t('wf.tx.treeHint')}
            onClick={() => openWorkflow('tx')}
          >
            <span className="node-icon">
              <Icon name="GitCompareArrows" size={13} />
            </span>
            <span className="node-label lp-label">{t('wf.tx.entry')}</span>
          </div>

          <div
            className="tree-node lp-node"
            style={{ paddingLeft: 18 }}
            data-testid="kicad-tree-resources"
            onClick={() => setResourcesOpen((v) => !v)}
          >
            <span className="chev">
              <Icon name={resourcesOpen ? 'ChevronDown' : 'ChevronRight'} size={11} />
            </span>
            <span className="node-icon">
              <Icon name="Boxes" size={13} />
            </span>
            <span className="node-label lp-label">{t('local.resources')}</span>
            <span className="lp-count mono">
              {project.modelSummary.present}/{project.modelSummary.total} 3D
            </span>
          </div>

          {resourcesOpen && (
            <div className="lp-resources" data-testid="kicad-tree-resources-list">
              {project.models.map((m, i) => {
                const b = modelStatusBadge(m, t);
                return (
                  <div key={i} className="lp-res-row" data-testid={`kicad-tree-model-${i}`} title={m.reason ?? m.rawPath}>
                    <Icon name="Box" size={11} />
                    <span className="lp-res-ref mono">{m.reference}</span>
                    <span className="lp-res-path nowrap">{m.resolvedPath ?? m.rawPath}</span>
                    <span className={`lp-tag lp-tag-${b.cls}`}>{b.label}</span>
                  </div>
                );
              })}
              {project.files
                .filter((f) => ['pro', 'sym', 'wks', 'step', 'glb', 'wrl'].includes(f.kind))
                .map((f) => (
                  <div key={f.path} className="lp-res-row" data-testid={`kicad-tree-file-${f.path}`} title={f.path}>
                    <Icon name={f.kind === 'pro' ? 'Settings2' : f.kind === 'wrl' || f.kind === 'glb' ? 'Box' : 'FileText'} size={11} />
                    <span className="lp-res-path nowrap">{f.path}</span>
                    <span className="lp-tag">{f.kind}</span>
                  </div>
                ))}
            </div>
          )}

          {(project.modelSummary.missing > 0 || project.modelSummary.step > 0) && (
            <div className="lp-note lp-warn" data-testid="kicad-tree-model-note">
              <Icon name="AlertTriangle" size={11} />
              <span>
                {project.modelSummary.missing > 0 && <>{t('local.missingModels')}: {project.modelSummary.missing}. </>}
                {project.modelSummary.step > 0 && <>{t('local.stepModels')}: {project.modelSummary.step}. </>}
              </span>
            </div>
          )}

          <div className="lp-actions">
            <button className="lp-btn" data-testid="local-reload" title={t('local.reload')} onClick={() => void reloadProject()}>
              <Icon name="RefreshCw" size={11} /> {t('local.reload')}
            </button>
            <button className="lp-btn" data-testid="local-close" title={t('local.close')} onClick={() => void closeProject()}>
              <Icon name="X" size={11} /> {t('local.closeShort')}
            </button>
          </div>
          <div className="lp-hint dim">{t('local.treeHint')}</div>
        </div>
      ) : (
        <div className="lp-empty" data-testid="local-project-empty">
          <div className="lp-empty-title">{t('local.empty')}</div>
          <div className="lp-empty-hint dim">{st.desktopAvailable ? t('local.emptyHint') : t('local.desktopOnly')}</div>
          <div className="lp-open-row">
            <button className="lp-btn primary" data-testid="local-empty-open-project" onClick={() => startOpen('project')}>
              <Icon name="FolderOpen" size={12} /> {t('local.openProjectShort')}
            </button>
            <button className="lp-btn" data-testid="local-empty-open-file" onClick={() => startOpen('file')}>
              <Icon name="FileText" size={12} /> {t('local.openFileShort')}
            </button>
          </div>
          <div className="lp-recent-head">
            <span>
              <Icon name="Clock" size={11} /> {t('local.recent')}
            </span>
            {st.recent.length > 0 && (
              <button className="lp-link" data-testid="local-clear-recent" onClick={() => void clearRecent()}>
                {t('local.clearRecent')}
              </button>
            )}
          </div>
          <RecentProjectRows compact />
        </div>
      )}
    </div>
  );
}

/** Dashboard card: current local project summary, open buttons, recent list, clear recent. */
export function LocalProjectPanel() {
  const { t } = useT();
  const st = useKicadState();
  const project = st.project;
  return (
    <div className="lp-panel" data-testid="local-project-panel">
      <div className="lp-panel-actions">
        <button className="btn" data-testid="dashboard-open-kicad" onClick={() => void openViaDialog('project')}>
          <Icon name="FolderOpen" size={14} /> {t('local.openProject')}
        </button>
        <button className="btn" data-testid="dashboard-open-kicad-file" onClick={() => void openViaDialog('file')}>
          <Icon name="FileText" size={14} /> {t('local.openFile')}
        </button>
      </div>
      {st.error && (
        <div className="lp-error" data-testid="local-panel-error" role="alert">
          <Icon name="AlertTriangle" size={12} />
          <div className="lp-error-text">
            <div>{st.error}</div>
            <div className="lp-error-hint">{t('local.relocateHint')}</div>
          </div>
          <button className="lp-x" onClick={dismissError}>
            <Icon name="X" size={11} />
          </button>
        </div>
      )}
      {project ? (
        <div className="lp-summary" data-testid="local-panel-current">
          <div className="prop-row">
            <span className="k">{t('local.name')}</span>
            <span className="v">
              {project.name} <span className="badge demo">{t('local.readOnly')}</span>
            </span>
          </div>
          <div className="prop-row">
            <span className="k">{t('local.root')}</span>
            <span className="v mono lp-ellipsis" title={project.root}>
              {project.root}
            </span>
          </div>
          <div className="prop-row">
            <span className="k">{t('local.mode')}</span>
            <span className="v">{project.mode === 'project' ? t('local.modeProject') : project.mode === 'pro' ? t('local.modePro') : t('local.modeFile')}</span>
          </div>
          <div className="prop-row">
            <span className="k">{t('local.pcbFile')}</span>
            <span className="v mono">{project.pcb ?? '—'}</span>
          </div>
          <div className="prop-row">
            <span className="k">{t('local.schRoot')}</span>
            <span className="v mono">{project.schematicRoot ?? '—'}</span>
          </div>
          <div className="prop-row">
            <span className="k">{t('local.sheetCount')}</span>
            <span className="v mono">{project.sheetInstanceCount}</span>
          </div>
          <div className="prop-row">
            <span className="k">{t('local.modelsFoundOf')}</span>
            <span className="v mono">
              {project.modelSummary.present}/{project.modelSummary.total}
              {project.modelSummary.missing > 0 && <span className="lp-tag lp-tag-err" style={{ marginLeft: 6 }}>{project.modelSummary.missing} {t('local.missing')}</span>}
              {project.modelSummary.step > 0 && <span className="lp-tag lp-tag-warn" style={{ marginLeft: 6 }}>{project.modelSummary.step} STEP</span>}
            </span>
          </div>
          <div className="lp-panel-row">
            <button className="lp-btn" data-testid="dashboard-reload-kicad" onClick={() => void reloadProject()}>
              <Icon name="RefreshCw" size={11} /> {t('local.reload')}
            </button>
            <button className="lp-btn" data-testid="dashboard-close-kicad" onClick={() => void closeProject()}>
              <Icon name="X" size={11} /> {t('local.close')}
            </button>
          </div>
        </div>
      ) : (
        <div className="lp-panel-empty dim">{st.desktopAvailable ? t('local.emptyHint') : t('local.desktopOnly')}</div>
      )}
      <div className="lp-recent-head">
        <span>
          <Icon name="Clock" size={11} /> {t('local.recent')}
        </span>
        {st.recent.length > 0 && (
          <button className="lp-link" data-testid="local-panel-clear-recent" onClick={() => void clearRecent()}>
            {t('local.clearRecent')}
          </button>
        )}
      </div>
      <RecentProjectRows idPrefix="local-panel" />
    </div>
  );
}
