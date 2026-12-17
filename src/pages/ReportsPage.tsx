// SPDX-License-Identifier: Apache-2.0
import { useMemo } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, SectionCard } from '../app/ui';
import { ReportService } from '../core/services/mockServices';
import type { ReadinessState, ReportSection } from '../core/model/entities';

const READINESS_ORDER: ReadinessState[] = ['not-started', 'in-progress', 'needs-review', 'ready-for-review', 'not-validated'];

function readinessTone(s: ReadinessState): string {
  switch (s) {
    case 'ready-for-review':
      return 'success';
    case 'needs-review':
      return 'warning';
    case 'in-progress':
      return 'accent';
    case 'not-validated':
      return 'error';
    default:
      return '';
  }
}

export function ReportsPage() {
  const { t } = useT();
  const data = useStore((s) => s.data);
  const regenerateReport = useStore((s) => s.regenerateReport);
  const openDoc = useStore((s) => s.openDocument);
  const setBottomTab = useStore((s) => s.setBottomTab);

  const report = useMemo(
    () => ReportService.buildReport(data.bom, data.nets, data.rules, data.issues, data.board, data.layerStack, data.project, data.eco, data.readiness),
    [data.bom, data.nets, data.rules, data.issues, data.board, data.layerStack, data.project, data.eco, data.readiness],
  );

  const readiness = data.readiness;
  const totalQty = data.bom.reduce((s, b) => s + b.quantity, 0);

  const section = (id: string): ReportSection | undefined => report.sections.find((s) => s.id === id);
  const boardSec = section('rs:board');
  const stackSec = section('rs:stack');
  const drcSec = section('rs:drc');

  const exportMessage = () => {
    useStore.getState().addMessage('info', `演示报告已生成：${report.sections.length} 个章节，BOM ${data.bom.length} 行（非正式制造文件）`);
    useStore.getState().toast('success', 'reports.generated');
    setBottomTab('messages');
  };

  return (
    <div className="doc-scroll" data-testid="reports-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('reports.title')}</h1>
            <div className="ph-sub">{t('reports.subtitle')}</div>
          </div>
          <div className="ph-actions">
            <button className="btn sm" onClick={exportMessage}>
              <Icon name="FileText" size={13} /> {t('common.export')}
            </button>
            <button className="btn sm primary" data-testid="reports-generate" onClick={regenerateReport}>
              <Icon name="RefreshCw" size={13} /> {t('reports.generate')}
            </button>
          </div>
        </div>

        <DemoBanner text={t('reports.demoOnly')} testId="reports-demo-banner" />

        {/* Manufacturing Readiness Dashboard */}
        <SectionCard
          title={t('reports.manufacturingReadiness')}
          icon="ShieldCheck"
          actions={
            <span className={`badge ${readinessTone(readiness.overall)}`} data-testid="readiness-overall">
              {t('reports.overall')}: {t(`reports.readiness.${readiness.overall}`)}
            </span>
          }
          testId="reports-readiness"
        >
          <div className="readiness-legend">
            {READINESS_ORDER.map((st) => (
              <span key={st} className={`badge ${readinessTone(st)}`}>{t(`reports.readiness.${st}`)}</span>
            ))}
          </div>
          <div className="readiness-grid" style={{ marginTop: 8 }}>
            {readiness.items.map((item) => (
              <div key={item.id} className="readiness-item" data-testid={`readiness-${item.key}`}>
                <div className="row gap-6">
                  <span className={`badge ${readinessTone(item.state)}`}>{t(`reports.readiness.${item.state}`)}</span>
                  <span style={{ fontWeight: 600, fontSize: 'var(--fs-md)' }}>{item.label}</span>
                  <span style={{ flex: 1 }} />
                  {item.linkedDoc && (
                    <button className="btn xs ghost" onClick={() => openDoc(item.linkedDoc!)}>
                      {t('reports.openDoc')} <Icon name="ChevronRight" size={10} />
                    </button>
                  )}
                </div>
                <div className="dim" style={{ fontSize: 'var(--fs-sm)', marginTop: 4 }}>{item.detail}</div>
              </div>
            ))}
          </div>
          <div className="divider" />
          <div className="dim" style={{ fontSize: 'var(--fs-sm)', display: 'flex', gap: 6, alignItems: 'center' }}>
            <Icon name="AlertTriangle" size={12} className="tone-warning" /> {t('reports.noFormalOutput')}
          </div>
        </SectionCard>

        {/* BOM Preview */}
        <SectionCard
          title={`${t('reports.bomPreview')} (${data.bom.length})`}
          icon="FileSpreadsheet"
          actions={
            <>
              <span className="badge demo">Demo BOM</span>
              <span className="badge info">{t('reports.quantityTotal')}: {totalQty}</span>
            </>
          }
          flush
          testId="reports-bom"
        >
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 70 }}>{t('reports.reference')}</th>
                <th>{t('common.name')}</th>
                <th style={{ width: 110 }}>{t('common.value')}</th>
                <th style={{ width: 150 }}>{t('reports.footprint')}</th>
                <th style={{ width: 130 }}>{t('reports.mpn')}</th>
                <th style={{ width: 110 }}>{t('reports.manufacturer')}</th>
                <th style={{ width: 90 }}>{t('reports.category')}</th>
                <th style={{ width: 56 }} className="num">{t('reports.qty')}</th>
              </tr>
            </thead>
            <tbody>
              {data.bom.map((b) => (
                <tr key={b.id} data-testid={`bom-row-${b.reference}`}>
                  <td className="mono" style={{ fontWeight: 600 }}>{b.reference}</td>
                  <td title={b.description}>
                    {b.name}
                    {b.ratingNote && <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}> · {b.ratingNote}</span>}
                  </td>
                  <td className="mono">{b.value}</td>
                  <td className="mono" style={{ fontSize: 'var(--fs-xs)' }}>{b.footprint}</td>
                  <td className="mono" style={{ fontSize: 'var(--fs-xs)' }}>{b.mpn}</td>
                  <td>{b.manufacturer}</td>
                  <td><span className="badge">{b.categoryLabel}</span></td>
                  <td className="num mono">{b.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>

        <div className="two-col" style={{ marginTop: 12, gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)' }}>
          <div>
            <SectionCard title={t('reports.netSummary')} icon="Cable" flush testId="reports-nets">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('reports.net')}</th>
                    <th style={{ width: 110 }}>{t('reports.netClass')}</th>
                    <th style={{ width: 80 }} className="num">{t('reports.length')}</th>
                    <th style={{ width: 86 }}>{t('reports.routed')}</th>
                    <th style={{ width: 90 }}>{t('reports.unconnected')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.netSummary.map((n) => (
                    <tr key={n.net}>
                      <td className="mono" style={{ fontWeight: 600 }}>{n.net}</td>
                      <td>{n.netClass}</td>
                      <td className="num mono">{n.lengthMm.toFixed(1)} mm</td>
                      <td>{n.routed ? <span className="badge success"><Icon name="Check" size={10} /></span> : <span className="badge warning"><Icon name="AlertTriangle" size={10} /></span>}</td>
                      <td className="mono">{n.unconnected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </SectionCard>

            <SectionCard title={t('reports.componentSummary')} icon="Boxes" testId="reports-component-summary">
              <div className="stat-grid">
                <div className="stat-card">
                  <div className="sv">{report.componentSummary.total}</div>
                  <div className="sl">{t('reports.quantityTotal')}</div>
                </div>
                {Object.entries(report.componentSummary.byCategory).map(([cat, count]) => (
                  <div className="stat-card" key={cat}>
                    <div className="sv">{count}</div>
                    <div className="sl">{cat}</div>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard title={t('reports.designChangeReport')} icon="GitCompareArrows" testId="reports-eco">
              <table className="data-table">
                <tbody>
                  <tr><td style={{ width: 130, color: 'var(--text-dim)' }}>{t('eco.ecoStatus')}</td><td><span className={`badge ${data.eco.status === 'applied' ? 'success' : data.eco.status === 'rejected' ? 'error' : data.eco.status === 'pending' ? 'warning' : ''}`}>{t(`eco.status.${data.eco.status}`)}</span></td></tr>
                  {data.eco.changes.map((c) => (
                    <tr key={c.id}>
                      <td className="mono" style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-xs)' }}>{c.kind}</td>
                      <td>{c.title}</td>
                    </tr>
                  ))}
                  {data.eco.changes.length === 0 && <tr><td colSpan={2} className="dim">{t('reports.noEco')}</td></tr>}
                </tbody>
              </table>
            </SectionCard>
          </div>

          <div>
            <SectionCard title={t('reports.boardSummary')} icon="Cpu" flush testId="reports-board">
              <table className="data-table">
                <tbody>
                  {(boardSec?.rows ?? []).map((r) => (
                    <tr key={r.label}><td style={{ width: 130, color: 'var(--text-dim)' }}>{r.label}</td><td>{r.value}</td></tr>
                  ))}
                </tbody>
              </table>
            </SectionCard>

            <SectionCard title={t('reports.layerStackSummary')} icon="Layers" flush testId="reports-stack">
              <table className="data-table">
                <tbody>
                  {(stackSec?.rows ?? []).map((r) => (
                    <tr key={r.label}><td style={{ width: 130, color: 'var(--text-dim)' }}>{r.label}</td><td>{r.value}</td></tr>
                  ))}
                </tbody>
              </table>
            </SectionCard>

            <SectionCard
              title={t('reports.drcSummary')}
              icon="ShieldAlert"
              actions={
                <button className="btn xs ghost" onClick={() => openDoc('drc')}>
                  {t('doc.drc')} <Icon name="ChevronRight" size={10} />
                </button>
              }
              flush
              testId="reports-drc"
            >
              <table className="data-table">
                <tbody>
                  {(drcSec?.rows ?? []).map((r) => (
                    <tr key={r.label}><td style={{ width: 130, color: 'var(--text-dim)' }}>{r.label}</td><td>{r.value}</td></tr>
                  ))}
                </tbody>
              </table>
            </SectionCard>

            <SectionCard title={t('reports.standards')} icon="BookOpen" testId="reports-standards">
              <div className="chip-row">
                {data.standards.map((s) => (
                  <button key={s.id} className="chip clickable" onClick={() => openDoc('manifest')} title={s.note}>
                    <Icon name="BookOpen" size={11} /> {s.code}
                  </button>
                ))}
              </div>
              <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>
                {t('manifest.disclaimer')}
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}

