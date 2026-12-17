// SPDX-License-Identifier: Apache-2.0
import { useMemo } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, EmptyState, SectionCard } from '../app/ui';
import { DesignCheckService } from '../core/services/mockServices';
import type { DesignRuleIssue, DrcSeverity } from '../core/model/entities';

const ISSUE_TYPES: DesignRuleIssue['type'][] = [
  'unconnected-net',
  'clearance',
  'track-width',
  'board-outline',
  'component-overlap',
  'missing-footprint',
  'annular-ring',
  'copper-to-edge',
  'diff-pair',
];

export function DrcPage() {
  const { t } = useT();
  const issues = useStore((s) => s.data.issues);
  const runs = useStore((s) => s.data.drcRuns);
  const fSeverity = useStore((s) => s.ui.drcFilterSeverity);
  const fType = useStore((s) => s.ui.drcFilterType);
  const fStatus = useStore((s) => s.ui.drcFilterStatus);
  const search = useStore((s) => s.ui.drcSearch);
  const selectedId = useStore((s) => s.ui.drcSelectedIssueId);
  const running = useStore((s) => s.ui.drcRunning);
  const setDrcFilter = useStore((s) => s.setDrcFilter);
  const selectIssue = useStore((s) => s.selectIssue);
  const locateIssue = useStore((s) => s.locateIssue);
  const setIssueStatus = useStore((s) => s.setIssueStatus);
  const runDrc = useStore((s) => s.runDrcSimulation);

  const summary = DesignCheckService.summarize(issues);
  const filtered = useMemo(
    () => DesignCheckService.filterIssues(issues, { severity: fSeverity, type: fType, status: fStatus, q: search }),
    [issues, fSeverity, fType, fStatus, search],
  );
  const selected = issues.find((i) => i.id === selectedId) ?? filtered[0];

  const byType = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of issues) m.set(i.type, (m.get(i.type) ?? 0) + 1);
    return m;
  }, [issues]);

  return (
    <div className="doc-scroll" data-testid="drc-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('drc.title')}</h1>
            <div className="ph-sub">{t('drc.subtitle')}</div>
          </div>
          <div className="ph-actions">
            <button
              className="btn sm"
              onClick={() => {
                useStore.getState().addMessage('info', `演示 DRC 报告（Demo Results — Not a Real DRC Validation）：${summary.total} 个问题（${summary.error}E / ${summary.warning}W / ${summary.info}I）`);
                useStore.getState().toast('success', 'drc.reportExported');
                useStore.getState().setBottomTab('messages');
              }}
            >
              <Icon name="FileText" size={13} /> {t('drc.exportReport')}
            </button>
            <button className="btn primary" data-testid="drc-run" disabled={running} onClick={() => void runDrc()}>
              {running ? <span className="spinner" /> : <Icon name="Play" size={13} />}
              {running ? t('drc.running') : t('drc.runCheck')}
            </button>
          </div>
        </div>

        <DemoBanner text={t('common.demoResults')} testId="drc-demo-banner" />

        <div style={{ marginTop: 12 }} className="stat-grid">
          <div className="stat-card" data-testid="drc-stat-total">
            <div className="sv">{summary.total}</div>
            <div className="sl">{t('drc.total')}</div>
          </div>
          <div className="stat-card" data-testid="drc-stat-error">
            <div className="sv tone-error">{summary.error}</div>
            <div className="sl">{t('drc.errors')}</div>
          </div>
          <div className="stat-card" data-testid="drc-stat-warning">
            <div className="sv tone-warning">{summary.warning}</div>
            <div className="sl">{t('drc.warnings')}</div>
          </div>
          <div className="stat-card" data-testid="drc-stat-info">
            <div className="sv tone-info">{summary.info}</div>
            <div className="sl">{t('drc.infos')}</div>
          </div>
          <div className="stat-card">
            <div className="sv">{issues.filter((i) => i.status === 'open').length}</div>
            <div className="sl">{t('drc.status.open')}</div>
          </div>
          <div className="stat-card">
            <div className="sv">{runs.length}</div>
            <div className="sl">{t('drc.history')}</div>
          </div>
        </div>

        <div className="two-col" style={{ marginTop: 12 }}>
          <div>
            <div className="row gap-8" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
              <div className="search-input" style={{ flex: 1, minWidth: 170 }}>
                <span className="ico"><Icon name="Search" size={13} /></span>
                <input value={search} data-testid="drc-search" onChange={(e) => setDrcFilter({ drcSearch: e.target.value })} placeholder={t('drc.search')} />
              </div>
              <select value={fSeverity} data-testid="drc-filter-severity" onChange={(e) => setDrcFilter({ drcFilterSeverity: e.target.value as DrcSeverity | 'all' })} style={{ height: 26 }}>
                <option value="all">{t('drc.allSeverities')}</option>
                <option value="error">error</option>
                <option value="warning">warning</option>
                <option value="info">info</option>
              </select>
              <select value={fType} data-testid="drc-filter-type" onChange={(e) => setDrcFilter({ drcFilterType: e.target.value as DesignRuleIssue['type'] | 'all' })} style={{ height: 26 }}>
                <option value="all">{t('drc.allTypes')}</option>
                {ISSUE_TYPES.map((ty) => (
                  <option key={ty} value={ty}>
                    {t(`drc.type.${ty}`)} ({byType.get(ty) ?? 0})
                  </option>
                ))}
              </select>
              <select value={fStatus} data-testid="drc-filter-status" onChange={(e) => setDrcFilter({ drcFilterStatus: e.target.value as DesignRuleIssue['status'] | 'all' })} style={{ height: 26 }}>
                <option value="all">{t('drc.allStatuses')}</option>
                <option value="open">{t('drc.status.open')}</option>
                <option value="acknowledged">{t('drc.status.acknowledged')}</option>
                <option value="fixed">{t('drc.status.fixed')}</option>
                <option value="waived">{t('drc.status.waived')}</option>
              </select>
            </div>

            <SectionCard title={`${t('drc.issueList')} (${filtered.length}/${issues.length})`} icon="ShieldAlert" flush testId="drc-table-card">
              {filtered.length === 0 ? (
                <EmptyState icon="ShieldCheck" text={t('drc.noMatch')} />
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 24 }} />
                      <th style={{ width: 72 }}>{t('drc.severity')}</th>
                      <th>{t('drc.issueList')}</th>
                      <th style={{ width: 130 }}>{t('drc.type')}</th>
                      <th style={{ width: 84 }}>{t('drc.net')}</th>
                      <th style={{ width: 78 }}>{t('drc.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((issue) => (
                      <tr
                        key={issue.id}
                        className={`clickable ${selected?.id === issue.id ? 'selected' : ''}`}
                        data-testid={`drc-row-${issue.id}`}
                        onClick={() => selectIssue(issue.id)}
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
                        <td>{t(`drc.type.${issue.type}`)}</td>
                        <td className="mono">{issue.netName ?? '—'}</td>
                        <td className="mono" style={{ fontSize: 'var(--fs-sm)' }}>{t(`drc.status.${issue.status}`)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </SectionCard>

            <SectionCard title={t('drc.history')} icon="History" testId="drc-history" flush>
              <div className="list-rows">
                {runs.map((r) => (
                  <div key={r.id} className="list-row">
                    <span className="badge success"><Icon name="Check" size={10} /> {r.state}</span>
                    <span className="mono" style={{ fontSize: 'var(--fs-xs)' }}>{r.startedAt.replace('T', ' ').slice(0, 19)}</span>
                    <span className="grow" style={{ fontSize: 'var(--fs-sm)' }}>
                      {r.summary.error}E / {r.summary.warning}W / {r.summary.info}I
                    </span>
                    <span className="mono dim" style={{ fontSize: 'var(--fs-xs)' }}>{r.durationMs} ms</span>
                    <span className="badge demo">{t('common.demo')}</span>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>

          <div>
            {selected ? (
              <SectionCard
                title={t('drc.issueDetail')}
                icon="Search"
                actions={<span className={`badge ${selected.severity}`}>{selected.severity}</span>}
                testId="drc-detail"
              >
                <div style={{ fontWeight: 650, fontSize: 'var(--fs-lg)', marginBottom: 2 }}>{selected.title}</div>
                <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginBottom: 8 }}><span className="insp-id">{selected.id}</span></div>
                <p style={{ fontSize: 'var(--fs-md)', marginBottom: 8 }}>{selected.description}</p>
                <table className="data-table" style={{ marginBottom: 8 }}>
                  <tbody>
                    <tr><td style={{ width: 96, color: 'var(--text-dim)' }}>{t('drc.type')}</td><td>{t(`drc.type.${selected.type}`)}</td></tr>
                    <tr><td style={{ color: 'var(--text-dim)' }}>{t('drc.rule')}</td><td>{selected.ruleName ?? '—'} {selected.ruleId ? <span className="mono dim" style={{ fontSize: 'var(--fs-xs)' }}>({selected.ruleId})</span> : null}</td></tr>
                    <tr><td style={{ color: 'var(--text-dim)' }}>{t('drc.net')}</td><td className="mono">{selected.netName ?? '—'}</td></tr>
                    <tr><td style={{ color: 'var(--text-dim)' }}>{t('drc.layer')}</td><td className="mono">{selected.layerId ?? '—'}</td></tr>
                    <tr><td style={{ color: 'var(--text-dim)' }}>{t('drc.object')}</td><td className="mono" style={{ fontSize: 'var(--fs-xs)' }}>{selected.objectIds.join(', ') || '—'}</td></tr>
                    <tr><td style={{ color: 'var(--text-dim)' }}>{t('drc.status')}</td><td>{t(`drc.status.${selected.status}`)}</td></tr>
                    <tr><td style={{ color: 'var(--text-dim)' }}>{t('drc.detectedAt')}</td><td className="mono">{selected.detectedAt.replace('T', ' ').slice(0, 19)}</td></tr>
                    <tr><td style={{ color: 'var(--text-dim)' }}>{t('drc.runId')}</td><td className="mono">{selected.runId}</td></tr>
                  </tbody>
                </table>
                <div className="insp-title"><span className="ico"><Icon name="Info" size={12} /></span> {t('drc.suggestion')}</div>
                <div style={{ fontSize: 'var(--fs-md)', marginBottom: 10 }}>{selected.suggestion ?? '—'}</div>

                <div className="row gap-6" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
                  <button className="btn sm primary" data-testid="drc-locate" onClick={() => locateIssue(selected.id)}>
                    <Icon name="Crosshair" size={13} /> {t('drc.locate')}
                  </button>
                  {selected.netId && (
                    <button
                      className="btn sm"
                      data-testid="drc-locate-net"
                      onClick={() => {
                        useStore.getState().openDocument('pcb');
                        useStore.getState().setActiveNet(selected.netId!);
                        useStore.getState().toast('info', 'drc.locatedNet', { name: selected.netName ?? '' });
                      }}
                    >
                      <Icon name="Cable" size={13} /> {t('drc.locateNet')}
                    </button>
                  )}
                  {selected.layerId && (
                    <button
                      className="btn sm"
                      data-testid="drc-locate-layer"
                      onClick={() => {
                        useStore.getState().openDocument('pcb');
                        useStore.getState().setActiveLayer(selected.layerId!);
                        useStore.getState().toast('info', 'drc.locatedLayer', { name: selected.layerId! });
                      }}
                    >
                      <Icon name="Layers" size={13} /> {t('drc.locateLayer')}
                    </button>
                  )}
                </div>
                <div className="row gap-6" style={{ flexWrap: 'wrap' }}>
                  <button className="btn sm ghost" onClick={() => setIssueStatus(selected.id, 'acknowledged')} disabled={selected.status === 'acknowledged' || selected.status === 'waived'}>
                    <Icon name="Check" size={12} /> {t('drc.ack')}
                  </button>
                  <button className="btn sm ghost" onClick={() => setIssueStatus(selected.id, 'waived')} disabled={selected.status === 'waived'}>
                    <Icon name="CircleSlash" size={12} /> {t('drc.waive')}
                  </button>
                  {selected.status !== 'open' && (
                    <button className="btn sm ghost" onClick={() => setIssueStatus(selected.id, 'open')}>
                      <Icon name="RefreshCw" size={12} /> {t('common.reset')}
                    </button>
                  )}
                </div>
                <div className="divider" />
                <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>
                  {t('drc.demoOnly')} — DRC 通过不等于设计满足全部电气、热学与制造要求。
                </div>
              </SectionCard>
            ) : (
              <SectionCard title={t('drc.issueDetail')} icon="Search">
                <EmptyState icon="ShieldCheck" text={t('drc.noMatch')} />
              </SectionCard>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
