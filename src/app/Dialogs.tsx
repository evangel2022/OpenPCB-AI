// SPDX-License-Identifier: Apache-2.0
import { useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';

const SHORTCUTS: Array<{ keys: string[]; key: string }> = [
  { keys: ['Ctrl', 'S'], key: 'shortcuts.save' },
  { keys: ['Ctrl', 'Z'], key: 'shortcuts.undo' },
  { keys: ['Ctrl', 'Shift', 'Z'], key: 'shortcuts.redo' },
  { keys: ['Esc'], key: 'shortcuts.cancel' },
  { keys: ['F'], key: 'shortcuts.fit' },
  { keys: ['+', '−'], key: 'shortcuts.zoom' },
  { keys: ['Delete'], key: 'shortcuts.delete' },
  { keys: ['Ctrl', 'Tab'], key: 'shortcuts.switchDoc' },
];

export function Dialogs() {
  const { t } = useT();
  const confirm = useStore((s) => s.ui.confirm);
  const projectDialogOpen = useStore((s) => s.ui.projectDialogOpen);
  const shortcutsOpen = useStore((s) => s.ui.shortcutsOpen);
  const addComponentOpen = useStore((s) => s.ui.addComponentOpen);
  const closeConfirm = useStore((s) => s.closeConfirm);
  const closeProjectDialog = useStore((s) => s.closeProjectDialog);
  const setShortcutsOpen = useStore((s) => s.setShortcutsOpen);
  const setAddComponentOpen = useStore((s) => s.setAddComponentOpen);
  const createProject = useStore((s) => s.createProject);

  const [projName, setProjName] = useState('');
  const [projType, setProjType] = useState('DC-DC Power Supply');
  const [projError, setProjError] = useState('');

  return (
    <>
      {confirm && (
        <div className="overlay" onClick={closeConfirm} data-testid="confirm-overlay">
          <div className="dialog sm" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="confirm-dialog">
            <div className="dialog-head">
              <Icon name={confirm.tone === 'danger' ? 'AlertTriangle' : 'Info'} size={16} className={confirm.tone === 'danger' ? 'tone-error' : 'tone-info'} />
              <span className="title">{t(confirm.titleKey)}</span>
            </div>
            <div className="dialog-body">{t(confirm.bodyKey)}</div>
            <div className="dialog-foot">
              <button className="btn" onClick={closeConfirm}>
                {t('common.cancel')}
              </button>
              <button
                className={`btn ${confirm.tone === 'danger' ? 'danger' : 'primary'}`}
                data-testid="confirm-action"
                onClick={() => {
                  confirm.onConfirm();
                  closeConfirm();
                }}
              >
                {t(confirm.actionKey)}
              </button>
            </div>
          </div>
        </div>
      )}

      {projectDialogOpen && (
        <div className="overlay" onClick={closeProjectDialog} data-testid="project-dialog-overlay">
          <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="project-dialog">
            <div className="dialog-head">
              <Icon name="FolderPlus" size={16} className="tone-info" />
              <span className="title">{t('project.createTitle')}</span>
              <button className="icon-btn" onClick={closeProjectDialog} aria-label={t('common.close')}>
                <Icon name="X" size={14} />
              </button>
            </div>
            <div className="dialog-body">
              <p className="dim" style={{ marginBottom: 10 }}>
                {t('dashboard.createHint')}
              </p>
              <div className="field">
                <label htmlFor="proj-name">{t('dashboard.nameLabel')} *</label>
                <input
                  id="proj-name"
                  data-testid="project-name-input"
                  autoFocus
                  value={projName}
                  placeholder={t('dashboard.namePlaceholder')}
                  onChange={(e) => {
                    setProjName(e.target.value);
                    setProjError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (!projName.trim()) {
                        setProjError(t('project.nameRequired'));
                        return;
                      }
                      createProject(projName.trim(), projType);
                    }
                    if (e.key === 'Escape') closeProjectDialog();
                  }}
                />
                {projError && (
                  <span className="tone-error" style={{ fontSize: 'var(--fs-sm)' }}>
                    {projError}
                  </span>
                )}
              </div>
              <div className="field">
                <label htmlFor="proj-type">{t('dashboard.typeLabel')}</label>
                <select id="proj-type" data-testid="project-type-select" value={projType} onChange={(e) => setProjType(e.target.value)}>
                  <option value="DC-DC Power Supply">DC-DC Power Supply</option>
                  <option value="MCU Board">MCU Board</option>
                  <option value="Sensor Board">Sensor Board</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="demo-banner info">
                <Icon name="Info" size={12} /> {t('app.illustrative')}
              </div>
            </div>
            <div className="dialog-foot">
              <button className="btn" onClick={closeProjectDialog}>
                {t('common.cancel')}
              </button>
              <button
                className="btn primary"
                data-testid="project-create-btn"
                onClick={() => {
                  if (!projName.trim()) {
                    setProjError(t('project.nameRequired'));
                    return;
                  }
                  createProject(projName.trim(), projType);
                }}
              >
                <Icon name="Check" size={13} /> {t('dashboard.createProject')}
              </button>
            </div>
          </div>
        </div>
      )}

      {shortcutsOpen && (
        <div className="overlay" onClick={() => setShortcutsOpen(false)}>
          <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="shortcuts-dialog">
            <div className="dialog-head">
              <Icon name="Settings2" size={16} className="tone-info" />
              <span className="title">{t('shortcuts.title')}</span>
              <button className="icon-btn" onClick={() => setShortcutsOpen(false)} aria-label={t('common.close')}>
                <Icon name="X" size={14} />
              </button>
            </div>
            <div className="dialog-body">
              {SHORTCUTS.map((s) => (
                <div key={s.key} className="prop-row" style={{ gridTemplateColumns: '150px 1fr', minHeight: 28 }}>
                  <span className="row gap-4">
                    {s.keys.map((k) => (
                      <span key={k} className="kbd">
                        {k}
                      </span>
                    ))}
                  </span>
                  <span>{t(s.key)}</span>
                </div>
              ))}
              <div className="divider" />
              <p className="dim" style={{ fontSize: 'var(--fs-sm)' }}>
                {t('app.illustrative')}
              </p>
            </div>
            <div className="dialog-foot">
              <button className="btn primary" onClick={() => setShortcutsOpen(false)}>
                {t('common.close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {addComponentOpen && <AddComponentDialog onClose={() => setAddComponentOpen(false)} />}
    </>
  );
}

function AddComponentDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const components = useStore((s) => s.data.library.components);
  const pageId = useStore((s) => s.ui.schematic.pageId);
  const pages = useStore((s) => s.data.pages);
  const [q, setQ] = useState('');
  const sheet = pages.find((p) => p.sheet.id === pageId);
  const filtered = components.filter((c) => !q.trim() || `${c.name} ${c.value} ${c.description}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="add-component-dialog">
        <div className="dialog-head">
          <Icon name="Plus" size={16} className="tone-info" />
          <span className="title">{t('sch.addComponentTitle')}</span>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="X" size={14} />
          </button>
        </div>
        <div className="dialog-body">
          <p className="dim" style={{ fontSize: 'var(--fs-sm)', marginBottom: 8 }}>
            {t('sch.addComponentHint')} — {sheet?.sheet.title ?? '—'}
          </p>
          <div className="search-input" style={{ marginBottom: 8 }}>
            <span className="ico"><Icon name="Search" size={13} /></span>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('library.search')} />
          </div>
          <div className="list-rows" style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 6 }}>
            {filtered.map((c) => (
              <div
                key={c.id}
                className="list-row clickable"
                data-testid={`add-comp-${c.id}`}
                onClick={() => {
                  const res = useStore.getState().addSchematicComponent(c.id, pageId);
                  if (res) {
                    useStore.getState().toast('success', 'sch.addedComponent', { ref: res.ref, page: sheet?.sheet.title ?? '' });
                    onClose();
                  }
                }}
              >
                <span className="badge accent">{c.categoryLabel}</span>
                <span className="grow">{c.name}</span>
                <span className="mono dim">{c.value}</span>
                <Icon name="Plus" size={13} />
              </div>
            ))}
            {filtered.length === 0 && <div className="empty-state">{t('library.noResults')}</div>}
          </div>
        </div>
        <div className="dialog-foot">
          <button className="btn" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
