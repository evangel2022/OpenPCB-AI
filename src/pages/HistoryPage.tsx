// SPDX-License-Identifier: Apache-2.0
import { useMemo, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, EmptyState, SectionCard } from '../app/ui';

const CATEGORIES = ['all', 'project', 'pcb', 'schematic', 'rule', 'ai', 'drc', 'eco', 'system'] as const;

export function HistoryPage() {
  const { t } = useT();
  const history = useStore((s) => s.data.history);
  const undoStack = useStore((s) => s.ui.undoStack);
  const redoStack = useStore((s) => s.ui.redoStack);
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>('all');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return history.filter((h) => {
      if (cat !== 'all' && h.category !== cat) return false;
      if (!needle) return true;
      return [h.summary, h.by, h.name, h.kind, h.category].some((s) => s.toLowerCase().includes(needle));
    });
  }, [history, cat, q]);

  return (
    <div className="doc-scroll" data-testid="history-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('history.title')}</h1>
            <div className="ph-sub">{t('history.subtitle')} · {history.length}</div>
          </div>
          <div className="ph-actions">
            <button className="btn sm" onClick={() => useStore.getState().undo()} disabled={undoStack.length === 0} title={`${t('common.undo')} (${undoStack.length})`}>
              <Icon name="Undo2" size={13} /> {t('common.undo')} ({undoStack.length})
            </button>
            <button className="btn sm" onClick={() => useStore.getState().redo()} disabled={redoStack.length === 0} title={`${t('common.redo')} (${redoStack.length})`}>
              <Icon name="Redo2" size={13} /> {t('common.redo')} ({redoStack.length})
            </button>
          </div>
        </div>

        <DemoBanner text={t('status.demoMode')} tone="info" icon="Info" testId="history-demo-banner" />

        <div className="row gap-8" style={{ margin: '12px 0 8px', flexWrap: 'wrap' }}>
          <div className="search-input" style={{ flex: 1, minWidth: 180 }}>
            <span className="ico"><Icon name="Search" size={13} /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.search')} />
          </div>
          <div className="chip-row">
            {CATEGORIES.map((c) => (
              <button key={c} className={`chip clickable ${cat === c ? 'active' : ''}`} onClick={() => setCat(c)}>
                {c === 'all' ? t('common.all') : t(`history.categories.${c}`)}
              </button>
            ))}
          </div>
        </div>

        <SectionCard title={`${t('history.title')} (${filtered.length})`} icon="History" flush testId="history-table-card">
          {filtered.length === 0 ? (
            <EmptyState icon="History" text={q || cat !== 'all' ? t('history.filterEmpty') : t('history.empty')} />
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 70 }}>{t('history.time')}</th>
                  <th style={{ width: 84 }}>{t('history.category')}</th>
                  <th style={{ width: 76 }}>{t('history.kind')}</th>
                  <th>{t('history.summary')}</th>
                  <th style={{ width: 120 }}>{t('history.by')}</th>
                  <th style={{ width: 70 }}>{t('history.undoable')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((h) => (
                  <tr key={h.id} data-testid={`history-row-${h.id}`}>
                    <td className="mono">{h.at.slice(11, 19)}</td>
                    <td><span className="badge">{t(`history.categories.${h.category}`)}</span></td>
                    <td><span className="badge info">{t(`history.kinds.${h.kind}`)}</span></td>
                    <td>{h.summary}</td>
                    <td className="dim">{h.by}</td>
                    <td>{h.undoable ? <span className="badge success">{t('common.yes')}</span> : <span className="dim">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
