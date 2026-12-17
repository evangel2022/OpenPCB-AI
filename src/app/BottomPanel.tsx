// SPDX-License-Identifier: Apache-2.0
import { useStore, type BottomTab } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';

export function BottomPanel({ height }: { height: number }) {
  const { t } = useT();
  const tab = useStore((s) => s.ui.bottomTab);
  const collapsed = useStore((s) => s.ui.bottomCollapsed);
  const issues = useStore((s) => s.data.issues);
  const messages = useStore((s) => s.ui.messages);
  const history = useStore((s) => s.data.history);
  const proposals = useStore((s) => s.data.proposals);
  const drcRunning = useStore((s) => s.ui.drcRunning);
  const setBottomTab = useStore((s) => s.setBottomTab);
  const store = useStore.getState;

  const open = issues.filter((i) => i.status === 'open');
  const errors = open.filter((i) => i.severity === 'error').length;
  const warnings = open.filter((i) => i.severity === 'warning').length;
  const running = proposals.filter((p) => p.state === 'executing').length + (drcRunning ? 1 : 0);

  const tabs: Array<{ id: BottomTab; label: string; icon: string; count?: number; tone?: string }> = [
    { id: 'problems', label: t('bottom.problems'), icon: 'AlertTriangle', count: open.length, tone: errors ? 'error' : warnings ? 'warning' : undefined },
    { id: 'drc', label: t('bottom.drc'), icon: 'ShieldAlert' },
    { id: 'messages', label: t('bottom.messages'), icon: 'MessageSquare', count: messages.length },
    { id: 'history', label: t('bottom.history'), icon: 'History', count: history.length },
    { id: 'tasks', label: t('bottom.tasks'), icon: 'Activity', count: running || undefined },
  ];

  return (
    <section className={`bottom-panel ${collapsed ? 'collapsed' : ''}`} style={{ height }} data-testid="bottom-panel">
      <div className="bottom-tabs">
        {tabs.map((x) => (
          <button
            key={x.id}
            className={`bottom-tab ${tab === x.id && !collapsed ? 'active' : ''}`}
            data-testid={`bottom-tab-${x.id}`}
            onClick={() => {
              if (collapsed) {
                useStore.setState((s) => ({ ui: { ...s.ui, bottomCollapsed: false, bottomTab: x.id } }));
              } else {
                setBottomTab(x.id);
              }
            }}
          >
            <Icon name={x.icon} size={12} />
            {x.label}
            {typeof x.count === 'number' && x.count > 0 && <span className={`count-pill ${x.tone ?? ''}`}>{x.count}</span>}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <button
          className="icon-btn"
          title={collapsed ? t('bottom.expand') : t('bottom.collapse')}
          onClick={() => useStore.setState((s) => ({ ui: { ...s.ui, bottomCollapsed: !s.ui.bottomCollapsed } }))}
        >
          <Icon name={collapsed ? 'ChevronUp' : 'ChevronDown'} size={14} />
        </button>
      </div>

      {!collapsed && (
        <div className="bottom-body" data-testid="bottom-body">
          {tab === 'problems' && (
            <>
              {open.length === 0 ? (
                <div className="empty-state">{t('bottom.noProblems')}</div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 24 }} />
                      <th style={{ width: 60 }}>{t('drc.severity')}</th>
                      <th>{t('bottom.problems')}</th>
                      <th style={{ width: 150 }}>{t('drc.type')}</th>
                      <th style={{ width: 110 }}>{t('drc.net')}</th>
                      <th style={{ width: 100 }}>{t('drc.layer')}</th>
                      <th style={{ width: 190 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {open.map((issue) => (
                      <tr
                        key={issue.id}
                        className="clickable"
                        data-testid={`problem-row-${issue.id}`}
                        onClick={() => {
                          store().locateIssue(issue.id);
                        }}
                      >
                        <td>
                          <span className={`tone-${issue.severity}`}>
                            <Icon name={issue.severity === 'error' ? 'X' : issue.severity === 'warning' ? 'AlertTriangle' : 'Info'} size={12} />
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${issue.severity}`}>{issue.severity}</span>
                        </td>
                        <td title={issue.title}>{issue.title}</td>
                        <td>{issue.typeLabel}</td>
                        <td className="mono">{issue.netName ?? '—'}</td>
                        <td className="mono">{issue.layerId ?? '—'}</td>
                        <td>
                          <button
                            className="btn xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              store().locateIssue(issue.id);
                            }}
                          >
                            <Icon name="Crosshair" size={11} /> {t('bottom.clickToLocate')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}

          {tab === 'drc' && (
            <div style={{ padding: '8px 10px' }} data-testid="bottom-drc">
              <div className="row gap-8" style={{ marginBottom: 8 }}>
                <span className="badge error">error {issues.filter((i) => i.severity === 'error').length}</span>
                <span className="badge warning">warning {issues.filter((i) => i.severity === 'warning').length}</span>
                <span className="badge info">info {issues.filter((i) => i.severity === 'info').length}</span>
                <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t('common.demoResults')}</span>
                <span style={{ flex: 1 }} />
                <button className="btn sm primary" onClick={() => void store().runDrcSimulation()} disabled={drcRunning}>
                  {drcRunning ? <span className="spinner" /> : <Icon name="Play" size={12} />}
                  {drcRunning ? t('drc.running') : t('drc.runCheck')}
                </button>
                <button className="btn sm" onClick={() => store().openDocument('drc')}>
                  <Icon name="Maximize2" size={12} /> {t('common.open')}
                </button>
              </div>
              <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                {t('drc.demoOnly')} — {issues.length} {t('bottom.issueCount', { n: issues.length })}
              </div>
            </div>
          )}

          {tab === 'messages' && (
            <>
              {messages.length === 0 ? (
                <div className="empty-state">{t('bottom.noMessages')}</div>
              ) : (
                <div className="list-rows">
                  {messages.map((m) => (
                    <div key={m.id} className="list-row">
                      <span className="mono dim" style={{ fontSize: 'var(--fs-xs)' }}>{m.at}</span>
                      <span className={`tone-${m.tone}`} style={{ display: 'inline-flex' }}>
                        <Icon name={m.tone === 'error' ? 'X' : m.tone === 'warning' ? 'AlertTriangle' : m.tone === 'success' ? 'Check' : 'Info'} size={12} />
                      </span>
                      <span className="grow selectable">{m.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'history' && (
            <>
              {history.length === 0 ? (
                <div className="empty-state">{t('history.empty')}</div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 62 }}>{t('history.time')}</th>
                      <th style={{ width: 90 }}>{t('history.category')}</th>
                      <th>{t('history.summary')}</th>
                      <th style={{ width: 110 }}>{t('history.by')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 40).map((h) => (
                      <tr key={h.id}>
                        <td className="mono">{h.at.slice(11, 19)}</td>
                        <td>
                          <span className="badge">{t(`history.categories.${h.category}`)}</span>
                        </td>
                        <td>{h.summary}</td>
                        <td className="dim">{h.by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}

          {tab === 'tasks' && (
            <div style={{ padding: '8px 10px' }} data-testid="bottom-tasks">
              {running === 0 ? (
                <div className="empty-state">{t('bottom.noTasks')}</div>
              ) : (
                <div className="list-rows">
                  {drcRunning && (
                    <div className="list-row">
                      <span className="spinner" /> {t('drc.running')}
                    </div>
                  )}
                  {proposals
                    .filter((p) => p.state === 'executing')
                    .map((p) => (
                      <div className="list-row" key={p.id}>
                        <span className="spinner" /> {p.title} — {t('ai.proposalState.executing')}
                      </div>
                    ))}
                </div>
              )}
              <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 8 }}>
                {t('common.demo')} · {t('status.demoMode')}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
