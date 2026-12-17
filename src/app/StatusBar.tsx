// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { isTauriRuntime } from '../core/services/storageBridge';
import { useT } from './i18n';
import { Icon } from './icons';

export function StatusBar() {
  const { t } = useT();
  const tabs = useStore((s) => s.ui.tabs);
  const dirty = useStore((s) => s.ui.dirty);
  const lastSavedAt = useStore((s) => s.ui.lastSavedAt);
  const selection = useStore((s) => s.ui.selection);
  const issues = useStore((s) => s.data.issues);
  const persisted = useStore((s) => s.ui.persisted);
  const pending = useStore((s) => s.data.proposals.filter((p) => p.state === 'pending').length);
  const activeTabId = useStore((s) => s.ui.activeTabId);
  const activeKind = tabs.find((x) => x.id === activeTabId)?.kind;

  const desktop = isTauriRuntime();
  const openErrors = issues.filter((i) => i.severity === 'error' && i.status === 'open').length;
  const openWarnings = issues.filter((i) => i.severity === 'warning' && i.status === 'open').length;

  const selectionLabel = selection && selection.ids.length ? `${selection.type} · ${selection.ids.join(', ')}` : t('status.noSelection');

  const savedLabel = () => {
    if (dirty) return t('status.unsaved');
    if (lastSavedAt) return `${t('status.saved')} ${lastSavedAt.slice(11, 19)}`;
    if (persisted) return t('status.saved');
    return t('status.ready');
  };

  return (
    <footer className="statusbar" role="contentinfo" data-testid="statusbar">
      <span className="sb-item sb-ok">
        <Icon name="CircleDot" size={10} /> {t('status.demoMode')}
      </span>
      <span className="sb-item">
        <Icon name={desktop ? 'Laptop' : 'Activity'} size={11} /> {desktop ? t('status.desktop') : t('status.browser')}
      </span>
      <span className="sb-item">
        <Icon name="FileText" size={11} /> {t('status.docCount', { n: tabs.length })}
      </span>
      <span className="sb-item" data-testid="status-selection" title={selectionLabel}>
        <Icon name="MousePointer2" size={11} /> <span className="nowrap" style={{ maxWidth: 260 }}>{selectionLabel}</span>
      </span>

      <span className="sb-spacer" />

      {activeKind === 'pcb' && (
        <span className="sb-item">
          <Icon name="Grid3x3" size={11} /> mm · 0.5 mm
        </span>
      )}
      {openErrors > 0 && (
        <button className="sb-btn sb-err" onClick={() => useStore.getState().openDocument('drc')} title={t('drc.title')}>
          <Icon name="ShieldAlert" size={11} /> {openErrors} error
        </button>
      )}
      {openWarnings > 0 && (
        <button className="sb-btn sb-warn" onClick={() => useStore.getState().openDocument('drc')} title={t('drc.title')}>
          <Icon name="AlertTriangle" size={11} /> {openWarnings} warning
        </button>
      )}
      {pending > 0 && (
        <button className="sb-btn" onClick={() => useStore.getState().openAiPanel()} title={t('ai.title')}>
          <Icon name="Sparkles" size={11} /> {t('ai.proposal.pendingN', { n: pending })}
        </button>
      )}
      <span className={`sb-item ${dirty ? 'sb-warn' : 'sb-ok'}`} data-testid="status-save">
        <Icon name="Save" size={11} /> {savedLabel()}
      </span>
    </footer>
  );
}
