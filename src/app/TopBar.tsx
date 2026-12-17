// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';
import { FileMenu } from './FileMenu';
import { useKicadState } from '../core/kicad/projectStore';
import { openWorkflow } from '../core/p1/p1Store';

export function TopBar() {
  const { t, locale } = useT();
  const localProject = useKicadState().project;
  const localOpening = useKicadState().phase === 'opening';
  const project = useStore((s) => s.data.project);
  const dirty = useStore((s) => s.ui.dirty);
  const saving = useStore((s) => s.ui.saving);
  const undoStack = useStore((s) => s.ui.undoStack);
  const redoStack = useStore((s) => s.ui.redoStack);
  const issues = useStore((s) => s.data.issues);
  const pendingProposals = useStore((s) => s.data.proposals.filter((p) => p.state === 'pending').length);
const aiOpen = useStore((s) => s.ui.aiOpen);

  const store = useStore.getState;
  const openErrors = issues.filter((i) => i.severity === 'error' && i.status === 'open').length;

  return (
    <header className="topbar" role="banner">
      <div className="brand">
        <span className="brand-logo">
          <Icon name="CircuitBoard" size={14} />
        </span>
        <span className="brand-name">
          OpenPCB <span>AI</span>
        </span>
        <span className="demo-chip" data-testid="demo-chip">
          {t('app.demoBadge')}
        </span>
      </div>

      <FileMenu />

      <button className="project-context" title={project.demoNotice} onClick={() => store().openDocument('dashboard')}>
        <Icon name="FolderOpen" size={13} />
        <span className="proj-name">{project.name}</span>
        <span className="proj-meta mono">{project.revision}</span>
      </button>

      {localProject && (
        <button
          className="local-chip"
          data-testid="local-project-chip"
          title={`${localProject.root}\n${t('local.localBadge')}`}
          onClick={() => store().openDocument('kicadview')}
        >
          {localOpening ? <span className="spinner" /> : <Icon name="Scan" size={13} />}
          <span className="nowrap">{localProject.name}</span>
          <span className="badge demo">{t('local.localBadge')}</span>
        </button>
      )}

      <div className="toolbar-sep" />

      <div className="toolbar-group">
        <button className="tb-btn" data-testid="toolbar-save" onClick={() => void store().saveDemoState()} title={t('toolbar.saveDemo')}>
          {saving ? <span className="spinner" /> : <Icon name="Save" size={14} />}
          <span className="tb-label">{t('toolbar.save')}</span>
        </button>
        <span className="save-indicator" data-testid="save-indicator">
          <span className={`save-dot ${dirty ? 'dirty' : 'saved'}`} />
          {saving ? t('toolbar.saving') : dirty ? t('toolbar.unsaved') : t('toolbar.saved')}
        </span>
      </div>

      <div className="toolbar-sep" />

      <div className="toolbar-group">
        <button className="tb-btn icon-only" data-testid="toolbar-undo" disabled={undoStack.length === 0} onClick={() => store().undo()} title={`${t('toolbar.undo')} (Ctrl+Z)`} aria-label={t('toolbar.undo')}>
          <Icon name="Undo2" size={15} />
        </button>
        <button className="tb-btn icon-only" data-testid="toolbar-redo" disabled={redoStack.length === 0} onClick={() => store().redo()} title={`${t('toolbar.redo')} (Ctrl+Shift+Z)`} aria-label={t('toolbar.redo')}>
          <Icon name="Redo2" size={15} />
        </button>
      </div>

      <div className="toolbar-sep" />

      <div className="toolbar-group">
        <button
          className="tb-btn"
          data-testid="toolbar-workflow"
          onClick={() => openWorkflow()}
          title={t('wf.entryHint')}
        >
          <Icon name="Workflow" size={14} />
          <span className="tb-label">{t('wf.entry')}</span>
        </button>
        <button
          className="tb-btn"
          data-testid="toolbar-check"
          onClick={() => {
            store().openDocument('drc');
            store().setBottomTab('drc');
          }}
          title={t('toolbar.check')}
        >
          <Icon name="ShieldAlert" size={14} />
          <span className="tb-label">{t('toolbar.check')}</span>
          {openErrors > 0 && <span className="badge error">{openErrors}</span>}
        </button>
        <button className={`tb-btn ai ${aiOpen ? 'active' : ''}`} data-testid="toolbar-ai" onClick={() => store().toggleAiPanel()} title={t('toolbar.ai')} aria-pressed={aiOpen}>
          <Icon name="Sparkles" size={14} />
          <span className="tb-label">{t('toolbar.ai')}</span>
          {pendingProposals > 0 && <span className="badge purple">{pendingProposals}</span>}
        </button>
      </div>

      <div className="topbar-spacer" />

      <div className="toolbar-group">
        <button className="tb-btn icon-only" onClick={() => store().setShortcutsOpen(true)} title={t('shortcuts.title')} aria-label={t('shortcuts.title')}>
          <Icon name="Settings2" size={15} />
        </button>
        <button
          className="tb-btn"
          data-testid="lang-toggle"
          onClick={() => store().toggleLocale()}
          title={t('lang.switch')}
          aria-label={t('lang.switch')}
        >
          <Icon name="Languages" size={14} />
          <span className="tb-label">{locale === 'zh-CN' ? '中文' : 'EN'}</span>
        </button>
      </div>
    </header>
  );
}
