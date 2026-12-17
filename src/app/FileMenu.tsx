// SPDX-License-Identifier: Apache-2.0
// Top-bar "File" menu (UI-005): open KiCad project / file, recent projects, reload / close.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';
import {
  clearRecent,
  closeProject,
  openFromPath,
  openViaDialog,
  reloadProject,
  useKicadState,
} from '../core/kicad/projectStore';
import { baseName } from '../core/kicad/manifest';

export function FileMenu() {
  const { t } = useT();
  const st = useKicadState();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };
  const busy = st.phase === 'opening';
  const hasProject = !!st.project;

  return (
    <div className="file-menu-wrap" ref={wrapRef}>
      <button
        className={`tb-btn ${open ? 'active' : ''}`}
        data-testid="file-menu-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('local.fileMenu')}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="FolderOpen" size={14} />
        <span className="tb-label">{t('local.fileMenu')}</span>
        <Icon name="ChevronDown" size={11} />
      </button>
      {open && (
        <div className="ctx-menu file-menu" role="menu" data-testid="file-menu">
          <button
            className="ctx-item"
            role="menuitem"
            data-testid="menu-open-project"
            disabled={!st.desktopAvailable || busy}
            title={st.desktopAvailable ? t('local.openProjectMenu') : t('local.desktopOnly')}
            onClick={() => run(() => void openViaDialog('project'))}
          >
            <span className="ico"><Icon name="FolderPlus" size={13} /></span>
            {t('local.openProjectMenu')}
          </button>
          <button
            className="ctx-item"
            role="menuitem"
            data-testid="menu-open-file"
            disabled={!st.desktopAvailable || busy}
            title={st.desktopAvailable ? t('local.openFileMenu') : t('local.desktopOnly')}
            onClick={() => run(() => void openViaDialog('file'))}
          >
            <span className="ico"><Icon name="FileText" size={13} /></span>
            {t('local.openFileMenu')}
          </button>
          <div className="ctx-sep" />
          <button
            className="ctx-item"
            role="menuitem"
            data-testid="menu-reload"
            disabled={!hasProject || busy}
            onClick={() => run(() => void reloadProject())}
          >
            <span className="ico"><Icon name="RefreshCw" size={13} /></span>
            {t('local.reload')}
          </button>
          <button
            className="ctx-item"
            role="menuitem"
            data-testid="menu-close"
            disabled={!hasProject || busy}
            onClick={() => run(() => void closeProject())}
          >
            <span className="ico"><Icon name="X" size={13} /></span>
            {t('local.close')}
          </button>
          <div className="ctx-sep" />
          <div className="file-menu-head">
            <span><Icon name="Clock" size={11} /> {t('local.recent')}</span>
            {st.recent.length > 0 && (
              <button className="lp-link" data-testid="menu-clear-recent" onClick={() => run(() => void clearRecent())}>
                {t('local.clearRecent')}
              </button>
            )}
          </div>
          {st.recent.length === 0 ? (
            <div className="file-menu-empty dim" data-testid="menu-recent-empty">{t('local.recentEmpty')}</div>
          ) : (
            st.recent.slice(0, 6).map((r, i) => (
              <button
                key={r.path}
                className="ctx-item file-menu-recent"
                role="menuitem"
                data-testid={`menu-recent-${i}`}
                title={r.path}
                disabled={busy}
                onClick={() => run(() => void openFromPath(r.path))}
              >
                <span className="ico"><Icon name="FolderOpen" size={12} /></span>
                <span className="nowrap">{r.name}</span>
                <span className="file-menu-recent-path dim nowrap">{baseName(r.path)}</span>
              </button>
            ))
          )}
          <div className="ctx-sep" />
          <button
            className="ctx-item"
            role="menuitem"
            data-testid="menu-demo"
            onClick={() => run(() => {
              void closeProject();
              useStore.getState().openDocument('kicadview');
            })}
          >
            <span className="ico"><Icon name="Scan" size={13} /></span>
            {t('local.demoBadge')}
          </button>
        </div>
      )}
    </div>
  );
}
