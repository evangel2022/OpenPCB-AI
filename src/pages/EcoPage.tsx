// SPDX-License-Identifier: Apache-2.0
import { Fragment, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, EmptyState, SectionCard } from '../app/ui';
import type { ComponentMapping, EcoChangeKind, EcoDocument } from '../core/model/entities';

const STEPS = ['sch', 'compare', 'eco', 'review', 'sync'] as const;

function stepState(eco: EcoDocument, step: (typeof STEPS)[number]): 'done' | 'active' | 'pending' {
  const status = eco.status;
  const compareDone = eco.history.some((h) => h.event.includes('Compare Design'));
  const genDone = status === 'pending' || status === 'approved' || status === 'applied' || status === 'rejected';
  const reviewDone = status === 'approved' || status === 'applied';
  const syncDone = status === 'applied';
  switch (step) {
    case 'sch':
      return 'done';
    case 'compare':
      return compareDone ? 'done' : status === 'draft' ? 'active' : 'done';
    case 'eco':
      return genDone ? 'done' : 'pending';
    case 'review':
      return reviewDone ? 'done' : status === 'pending' ? 'active' : 'pending';
    case 'sync':
      return syncDone ? 'done' : status === 'approved' ? 'active' : 'pending';
  }
}

export function EcoPage() {
  const { t } = useT();
  const eco = useStore((s) => s.data.eco);
  const ecoTab = useStore((s) => s.ui.ecoTab);
  const ecoBusy = useStore((s) => s.ui.ecoBusy);
  const compareDesign = useStore((s) => s.compareDesign);
  const generateEco = useStore((s) => s.generateEco);
  const approveEco = useStore((s) => s.approveEco);
  const rejectEco = useStore((s) => s.rejectEco);
  const applyEco = useStore((s) => s.applyEco);
  const setEcoTab = useStore((s) => s.setEcoTab);

  const [selectedChangeId, setSelectedChangeId] = useState<string | null>(eco.changes[0]?.id ?? null);
  const [expandedMapId, setExpandedMapId] = useState<string | null>(null);

  const selectedChange = eco.changes.find((c) => c.id === selectedChangeId) ?? eco.changes[0];
  const statusTone: Record<string, string> = { draft: '', pending: 'warning', approved: 'accent', rejected: 'error', applied: 'success' };

  const changeKindLabel = (kind: EcoChangeKind): string => {
    switch (kind) {
      case 'component-added':
        return '+ component';
      case 'component-removed':
        return '− component';
      case 'component-value-changed':
        return '~ value';
      case 'net-added':
        return '+ net';
      case 'net-removed':
        return '− net';
      case 'net-changed':
        return '~ net';
      case 'missing-footprint':
      case 'footprint-missing':
        return '! footprint';
      case 'unmatched-component':
        return '! unmatched';
      case 'pin-pad-mismatch':
        return '! pin/pad';
    }
  };

  const locateComponent = (m: ComponentMapping) => {
    const s = useStore.getState();
    if (m.footprintId) {
      s.openDocument('pcb');
      s.select({ type: 'footprint', ids: [m.footprintId] });
      s.focusObject('footprint', m.footprintId);
      const fp = s.data.board.footprints.find((f) => f.id === m.footprintId);
      if (fp) {
        const zoom = Math.max(1.8, s.ui.pcb.zoom);
        const board = s.data.board;
        useStore.setState((st) => ({ ui: { ...st.ui, pcb: { ...st.ui.pcb, zoom, panX: (board.widthMm / 2 - fp.x / 1_000_000) * 12 * zoom, panY: (board.heightMm / 2 - fp.y / 1_000_000) * 12 * zoom } } }));
      }
      s.toast('info', 'eco.located', { ref: m.reference });
    } else {
      // schematic page lookup: find the instance by id
      const page = s.data.pages.find((p) => p.instances.some((i) => i.id === m.componentId));
      if (page) {
        s.openDocument('schematic', { contextId: page.sheet.id });
        s.setSchematicPage(page.sheet.id);
        useStore.setState((st) => ({ ui: { ...st.ui, selection: { type: 'schematic-symbol', ids: [m.componentId] }, schematic: { ...st.ui.schematic, highlightedComponentId: m.componentId } } }));
      }
      s.toast('info', 'eco.located', { ref: m.reference });
    }
  };

  const locateChange = (kind: EcoChangeKind, componentId?: string, netId?: string) => {
    const s = useStore.getState();
    if (componentId) {
      const m = eco.mappings.find((x) => x.componentId === componentId);
      if (m) {
        locateComponent(m);
        return;
      }
    }
    if (netId) {
      s.openDocument('pcb');
      s.setActiveNet(netId);
    }
    if (kind === 'missing-footprint' || kind === 'component-added') {
      s.openDocument('schematic', { contextId: 'sheet:buck-converter' });
    }
  };

  const mismatchCount = eco.mappings.filter((m) => !m.matched).length;
  const netDiffs = eco.netDiff.filter((n) => n.schematicOnly || n.pcbOnly || n.change);

  return (
    <div className="doc-scroll" data-testid="eco-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('eco.title')}</h1>
            <div className="ph-sub">{t('eco.subtitle')}</div>
          </div>
          <div className="ph-actions">
            <button className="btn sm" data-testid="eco-compare" disabled={ecoBusy} onClick={() => void compareDesign()}>
              {ecoBusy ? <span className="spinner" /> : <Icon name="RefreshCw" size={13} />}
              {ecoBusy ? t('eco.comparing') : t('eco.compare')}
            </button>
            <button className="btn sm primary" data-testid="eco-generate" onClick={generateEco}>
              <Icon name="GitCompareArrows" size={13} /> {t('eco.generateEco')}
            </button>
          </div>
        </div>

        <DemoBanner text={t('eco.demoNotice')} testId="eco-demo-banner" />

        {/* workflow stepper */}
        <div className="eco-stepper" data-testid="eco-stepper">
          {STEPS.map((st, i) => {
            const state = stepState(eco, st);
            return (
              <div key={st} className={`eco-step ${state}`}>
                <span className="eco-dot">{state === 'done' ? <Icon name="Check" size={11} /> : i + 1}</span>
                <span className="eco-label">{t(`eco.step.${st}`)}</span>
                {i < STEPS.length - 1 && <span className="eco-line" />}
              </div>
            );
          })}
          <span style={{ flex: 1 }} />
          <span className={`badge ${statusTone[eco.status]}`} data-testid="eco-status">
            {t('eco.ecoStatus')}: {t(`eco.status.${eco.status}`)}
          </span>
        </div>

        <div className="stat-grid" style={{ marginTop: 10 }}>
          <div className="stat-card"><div className="sv">{eco.changes.length}</div><div className="sl">{t('eco.changes')}</div></div>
          <div className="stat-card"><div className="sv">{eco.summary.added}</div><div className="sl">{t('eco.summary.added')}</div></div>
          <div className="stat-card"><div className="sv">{eco.summary.changed}</div><div className="sl">{t('eco.summary.changed')}</div></div>
          <div className="stat-card"><div className="sv tone-warning">{eco.summary.missingFootprint}</div><div className="sl">{t('eco.summary.missingFootprint')}</div></div>
          <div className="stat-card"><div className="sv tone-error">{mismatchCount}</div><div className="sl">{t('eco.summary.unmatched')}</div></div>
          <div className="stat-card"><div className="sv">{netDiffs.length}</div><div className="sl">{t('eco.netMapping.diff')}</div></div>
        </div>

        {/* action bar */}
        <div className="row gap-8" style={{ margin: '10px 0', flexWrap: 'wrap' }}>
          {eco.status === 'pending' && (
            <>
              <button className="btn success" data-testid="eco-approve" onClick={approveEco}>
                <Icon name="Check" size={13} /> {t('eco.approveEco')}
              </button>
              <button className="btn danger" data-testid="eco-reject" onClick={rejectEco}>
                <Icon name="X" size={13} /> {t('eco.rejectEco')}
              </button>
            </>
          )}
          {eco.status === 'approved' && (
            <button className="btn primary" data-testid="eco-apply" onClick={applyEco}>
              <Icon name="Play" size={13} /> {t('eco.applyEco')}
            </button>
          )}
          {eco.status === 'applied' && (
            <span className="badge success" data-testid="eco-applied-badge">
              <Icon name="Check" size={11} /> {t('eco.status.applied')} ({eco.executedAt?.slice(11, 19)})
            </span>
          )}
          {eco.status === 'rejected' && (
            <span className="badge error"><Icon name="X" size={11} /> {t('eco.status.rejected')}</span>
          )}
          {eco.status === 'draft' && <span className="dim" style={{ fontSize: 'var(--fs-sm)' }}>{t('eco.approveFirst')}</span>}
        </div>

        <div className="tabs" style={{ border: '1px solid var(--border)', borderRadius: 6, marginBottom: 10 }}>
          {(
            [
              ['changes', 'eco.tabChanges', 'GitCompareArrows'],
              ['mapping', 'eco.tabMapping', 'Boxes'],
              ['nets', 'eco.tabNetMapping', 'Cable'],
              ['history', 'eco.tabHistory', 'History'],
            ] as const
          ).map(([id, key, icon]) => (
            <button key={id} className={`tab ${ecoTab === id ? 'active' : ''}`} data-testid={`eco-tab-${id}`} onClick={() => setEcoTab(id)}>
              <Icon name={icon} size={12} /> {t(key)}
            </button>
          ))}
        </div>

        {ecoTab === 'changes' && (
          <div className="two-col">
            <SectionCard title={`${t('eco.changes')} (${eco.changes.length})`} icon="GitCompareArrows" flush testId="eco-changes-card">
              {eco.changes.length === 0 ? (
                <EmptyState icon="GitCompareArrows" text={t('eco.noChanges')} />
              ) : (
                <div className="list-rows">
                  {eco.changes.map((c) => (
                    <div
                      key={c.id}
                      className={`list-row clickable ${selectedChange?.id === c.id ? 'selected' : ''}`}
                      data-testid={`eco-change-${c.id}`}
                      onClick={() => setSelectedChangeId(c.id)}
                    >
                      <span className={`badge ${c.severity === 'warning' ? 'warning' : c.severity === 'error' ? 'error' : 'info'}`}>{changeKindLabel(c.kind)}</span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="nowrap" style={{ fontWeight: 550 }}>{c.title}</div>
                        <div className="dim nowrap" style={{ fontSize: 'var(--fs-xs)' }}>{c.description}</div>
                      </div>
                      <span className={`badge ${c.resolved ? 'success' : ''}`}>{c.resolved ? t('common.done') : t('drc.status.open')}</span>
                      <span className="badge" title={t('eco.side')}>{c.side === 'schematic' ? 'SCH' : c.side === 'pcb' ? 'PCB' : 'SCH↔PCB'}</span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            <div>
              {selectedChange && (
                <SectionCard title={t('eco.changeDetails')} icon="Search" testId="eco-change-detail">
                  <div style={{ fontWeight: 650, fontSize: 'var(--fs-lg)', marginBottom: 4 }}>{selectedChange.title}</div>
                  <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginBottom: 8 }}><span className="insp-id">{selectedChange.id}</span></div>
                  <p style={{ fontSize: 'var(--fs-md)', marginBottom: 8 }}>{selectedChange.description}</p>
                  <div className="prop-row"><span className="k">{t('eco.kind')}</span><span className="v"><span className="badge info">{selectedChange.kind}</span></span></div>
                  <div className="prop-row"><span className="k">{t('eco.side')}</span><span className="v">{selectedChange.side}</span></div>
                  <div className="prop-row"><span className="k">{t('eco.severity')}</span><span className="v"><span className={`badge ${selectedChange.severity}`}>{selectedChange.severity}</span></span></div>
                  {selectedChange.from !== undefined && <div className="prop-row"><span className="k">{t('eco.from')}</span><span className="v mono">{selectedChange.from}</span></div>}
                  {selectedChange.to !== undefined && <div className="prop-row"><span className="k">{t('eco.to')}</span><span className="v mono">{selectedChange.to}</span></div>}
                  {selectedChange.componentId && <div className="prop-row"><span className="k">{t('inspector.component')}</span><span className="v mono">{eco.mappings.find((m) => m.componentId === selectedChange.componentId)?.reference ?? selectedChange.componentId}</span></div>}
                  {selectedChange.netId && <div className="prop-row"><span className="k">{t('drc.net')}</span><span className="v mono">{selectedChange.netId}</span></div>}
                  <div className="row gap-6" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                    <button className="btn sm" data-testid="eco-locate" onClick={() => locateChange(selectedChange.kind, selectedChange.componentId, selectedChange.netId)}>
                      <Icon name="Crosshair" size={12} /> {t('eco.locate')}
                    </button>
                    <button
                      className="btn sm ghost"
                      onClick={() => {
                        const s = useStore.getState();
                        s.addMessage('info', `ECO 变更已记录：${selectedChange.title}（演示）`);
                        s.toast('info', 'toast.noAction');
                      }}
                    >
                      <Icon name="FileText" size={12} /> {t('reports.ecoHistory')}
                    </button>
                  </div>
                </SectionCard>
              )}
              <SectionCard title={t('eco.workflow')} icon="Activity">
                <div className="dim" style={{ fontSize: 'var(--fs-sm)', lineHeight: 1.7 }}>
                  1. {t('eco.step.sch')} → 2. {t('eco.step.compare')} → 3. {t('eco.step.eco')} → 4. {t('eco.step.review')} → 5. {t('eco.step.sync')}
                </div>
                <div className="divider" />
                <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{t('eco.demoNotice')}</div>
              </SectionCard>
            </div>
          </div>
        )}

        {ecoTab === 'mapping' && (
          <SectionCard title={t('eco.mapping')} icon="Boxes" flush testId="eco-mapping-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }} />
                  <th>{t('eco.mapping.component')}</th>
                  <th style={{ width: 150 }}>{t('eco.mapping.footprint')}</th>
                  <th style={{ width: 130 }}>{t('eco.mapping.status')}</th>
                  <th>{t('eco.mapping.issue')}</th>
                  <th style={{ width: 160 }} />
                </tr>
              </thead>
              <tbody>
                {eco.mappings.map((m) => (
                  <Fragment key={m.componentId}>
                    <tr className="clickable" data-testid={`eco-map-${m.componentId}`} onClick={() => setExpandedMapId((cur) => (cur === m.componentId ? null : m.componentId))}>
                      <td>
                        <Icon name={expandedMapId === m.componentId ? 'ChevronDown' : 'ChevronRight'} size={12} />
                      </td>
                      <td>
                        <span className="mono" style={{ fontWeight: 600 }}>{m.reference}</span> <span className="dim">· {m.value}</span>
                      </td>
                      <td className="mono">{m.footprintRef ?? '—'}</td>
                      <td>
                        {m.matched ? (
                          <span className="badge success"><Icon name="Check" size={10} /> {t('eco.mapping.matched')}</span>
                        ) : m.footprintId === undefined ? (
                          <span className="badge error"><Icon name="AlertTriangle" size={10} /> {t('eco.mapping.missingFootprint')}</span>
                        ) : (
                          <span className="badge warning"><Icon name="AlertTriangle" size={10} /> {t('eco.mapping.unmatched')}</span>
                        )}
                      </td>
                      <td className="dim">{m.issue ?? '—'}</td>
                      <td>
                        <button
                          className="btn xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            locateComponent(m);
                          }}
                        >
                          <Icon name="Crosshair" size={11} /> {t('eco.locate')}
                        </button>
                      </td>
                    </tr>
                    {expandedMapId === m.componentId && m.pinPad && (
                      <tr>
                        <td />
                        <td colSpan={5} style={{ padding: '6px 10px', background: 'var(--bg-1)' }}>
                          <div className="insp-title" style={{ marginBottom: 4 }}>
                            <span className="ico"><Icon name="ListChecks" size={11} /></span> {t('eco.mapping.pinPad')}
                          </div>
                          <div className="chip-row">
                            {m.pinPad.map((pp) => (
                              <span key={pp.pinNumber} className={`chip ${pp.matched ? '' : 'active'}`}>
                                <span className="mono">{pp.pinNumber}</span> {pp.pinName} → <span className="mono">{pp.padNumber}</span>
                                {!pp.matched && <Icon name="AlertTriangle" size={10} style={{ color: 'var(--warning-bright)' }} />}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </SectionCard>
        )}

        {ecoTab === 'nets' && (
          <SectionCard title={t('eco.netMapping')} icon="Cable" flush testId="eco-net-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('eco.netMapping.net')}</th>
                  <th style={{ width: 140 }}>{t('eco.netMapping.schOnly')}</th>
                  <th style={{ width: 140 }}>{t('eco.netMapping.pcbOnly')}</th>
                  <th style={{ width: 260 }}>{t('eco.netMapping.diff')}</th>
                </tr>
              </thead>
              <tbody>
                {eco.netDiff.map((n) => (
                  <tr key={n.netName} className={n.schematicOnly || n.pcbOnly || n.change ? '' : 'dimmed'}>
                    <td className="mono" style={{ fontWeight: 600 }}>{n.netName}</td>
                    <td>{n.schematicOnly ? <span className="badge warning"><Icon name="Check" size={10} /></span> : <span className="dim">—</span>}</td>
                    <td>{n.pcbOnly ? <span className="badge warning"><Icon name="Check" size={10} /></span> : <span className="dim">—</span>}</td>
                    <td>{n.change ?? <span className="badge success"><Icon name="Check" size={10} /> {t('eco.mapping.matched')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SectionCard>
        )}

        {ecoTab === 'history' && (
          <SectionCard title={t('eco.historyTitle')} icon="History" testId="eco-history-card">
            <div className="list-rows">
              {eco.history.map((h, i) => (
                <div key={i} className="list-row">
                  <span className="mono dim" style={{ fontSize: 'var(--fs-xs)', width: 140 }}>{h.at.replace('T', ' ').slice(0, 19)}</span>
                  <span className="badge info">{h.by}</span>
                  <span className="grow" style={{ whiteSpace: 'normal' }}>{h.event}</span>
                  <span className="badge demo">{t('common.demo')}</span>
                </div>
              ))}
            </div>
          </SectionCard>
        )}
      </div>
    </div>
  );
}
