// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, SectionCard } from '../app/ui';

export function ManifestPage() {
  const { t } = useT();
  const standards = useStore((s) => s.data.standards);
  const rules = useStore((s) => s.data.rules);
  const openDoc = useStore((s) => s.openDocument);

  const statusTone = (status: string): string => (status === 'pending-review' ? 'warning' : status === 'not-adopted' ? 'error' : 'info');

  return (
    <div className="doc-scroll" data-testid="manifest-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('manifest.title')}</h1>
            <div className="ph-sub">{t('manifest.subtitle')} · {t('manifest.count', { n: standards.length })}</div>
          </div>
          <div className="ph-actions">
            <button className="btn" onClick={() => openDoc('rules')}>
              <Icon name="ListChecks" size={13} /> {t('doc.rules')}
            </button>
            <button className="btn" onClick={() => openDoc('reports')}>
              <Icon name="FileText" size={13} /> {t('doc.reports')}
            </button>
          </div>
        </div>

        <DemoBanner text={t('manifest.disclaimer')} testId="manifest-disclaimer" />

        <div style={{ marginTop: 12 }}>
          <SectionCard title={t('manifest.standards')} icon="BookOpen" actions={<span className="badge demo">Placeholder</span>} flush testId="manifest-table-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 92 }}>{t('manifest.code')}</th>
                  <th>{t('manifest.standard')}</th>
                  <th style={{ width: 210 }}>{t('manifest.domain')}</th>
                  <th style={{ width: 130 }}>{t('manifest.status')}</th>
                  <th style={{ width: 260 }}>{t('manifest.relatedRules')}</th>
                  <th style={{ width: 60 }}>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {standards.map((s) => (
                  <tr key={s.id} data-testid={`standard-row-${s.id}`}>
                    <td>
                      <span className="badge accent mono">{s.code}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.name}</div>
                      <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{s.note}</div>
                    </td>
                    <td>{s.domain}</td>
                    <td>
                      <span className={`badge ${statusTone(s.status)}`}>{t(`manifest.status.${s.status}`)}</span>
                    </td>
                    <td>
                      <div className="chip-row">
                        {s.relatedRules.length === 0 && <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>—</span>}
                        {s.relatedRules.map((r, i) => (
                          <span key={i} className="chip" title={rules.find((x) => x.name === r)?.description ?? ''}>
                            {r}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <button className="icon-btn" title={t('manifest.noUrl')} disabled>
                        <Icon name="Info" size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SectionCard>

          <div className="two-col" style={{ marginTop: 12, gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr)' }}>
            <SectionCard title={t('manifest.guidelines')} icon="Info">
              <p className="dim" style={{ fontSize: 'var(--fs-md)', lineHeight: 1.6 }}>
                {t('manifest.disclaimer')}
              </p>
              <div className="divider" />
              <div className="prop-row"><span className="k">{t('app.illustrative')}</span><span className="v">{t('app.illustrative')}</span></div>
              <div className="prop-row"><span className="k">IPC-2152</span><span className="v">{t('manifest.status.pending-review')}</span></div>
              <div className="prop-row"><span className="k">IPC-2581</span><span className="v">{t('manifest.status.not-adopted')}</span></div>
            </SectionCard>
            <SectionCard title={t('manifest.status')} icon="ShieldCheck">
              <div className="prop-row"><span className="k">{t('manifest.status')}</span><span className="v"><span className="badge warning">Pending Review</span></span></div>
              <div className="prop-row"><span className="k">Standards</span><span className="v">{standards.length}</span></div>
              <div className="prop-row"><span className="k">Pending review</span><span className="v">{standards.filter((s) => s.status === 'pending-review').length}</span></div>
              <div className="prop-row"><span className="k">Not adopted</span><span className="v">{standards.filter((s) => s.status === 'not-adopted').length}</span></div>
              <div className="divider" />
              <div className="dim" style={{ fontSize: 'var(--fs-sm)' }}>
                IPC-2221 / IPC-2222 / IPC-2152 / IPC-7351 / IPC-2612 / IPC-2581 仅作为关联标签与数据结构预留；未复制标准正文、未声明认证或符合性验证。
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}
