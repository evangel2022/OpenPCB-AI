// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, NumberField, SectionCard, TextField } from '../app/ui';
import { layerColor } from '../core/state/design';

export function LayerStackPage() {
  const { t } = useT();
  const stack = useStore((s) => s.data.layerStack);
  const board = useStore((s) => s.data.board);
  const updateStackLayer = useStore((s) => s.updateStackLayer);
  const openDoc = useStore((s) => s.openDocument);

  const copperCount = stack.layers.filter((l) => l.type === 'copper').length;

  return (
    <div className="doc-scroll" data-testid="layerstack-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('layerstack.title')}</h1>
            <div className="ph-sub">{t('layerstack.subtitle')}</div>
          </div>
          <div className="ph-actions">
            <button className="btn" onClick={() => openDoc('netclasses')}>
              <Icon name="Cable" size={13} /> {t('doc.netclasses')}
            </button>
            <button className="btn" onClick={() => openDoc('rules')}>
              <Icon name="ListChecks" size={13} /> {t('doc.rules')}
            </button>
          </div>
        </div>

        <DemoBanner text={t('layerstack.demoConfig')} testId="layerstack-demo-banner" />

        <div className="two-col" style={{ marginTop: 12 }}>
          <SectionCard
            title={t('layerstack.profile')}
            icon="Layers"
            actions={<span className="badge demo">Demo Configuration</span>}
            flush
            testId="layerstack-table-card"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}>{t('layerstack.stackOrder')}</th>
                  <th>{t('layerstack.layerName')}</th>
                  <th>{t('layerstack.layerType')}</th>
                  <th style={{ width: 130 }}>{t('layerstack.copperThickness')}</th>
                  <th style={{ width: 150 }}>{t('layerstack.dielectricThickness')}</th>
                  <th style={{ width: 185 }}>{t('layerstack.material')}</th>
                </tr>
              </thead>
              <tbody>
                {stack.layers.map((l) => (
                  <tr key={l.id} data-testid={`stack-row-${l.id}`}>
                    <td className="mono dim">{l.order}</td>
                    <td>
                      <span className="row gap-6">
                        <span style={{ width: 10, height: 10, borderRadius: 2, background: l.color, display: 'inline-block', flex: 'none' }} />
                        <span style={{ fontWeight: 600 }}>{l.name}</span>
                        {l.type === 'copper' && <span className="badge accent">{t('layerstack.copper')}</span>}
                        {l.type === 'dielectric' && <span className="badge">{t('layerstack.dielectric')}</span>}
                      </span>
                    </td>
                    <td>{l.typeLabel}</td>
                    <td>
                      {l.type === 'copper' ? (
                        <NumberField
                          value={l.copperThicknessUm ?? 35}
                          min={5}
                          max={210}
                          step={5}
                          suffix="µm"
                          testId={`stack-copper-${l.id}`}
                          onCommit={(v) => updateStackLayer(l.id, { copperThicknessUm: v })}
                        />
                      ) : (
                        <span className="dim">—</span>
                      )}
                    </td>
                    <td>
                      {l.type === 'dielectric' ? (
                        <NumberField
                          value={l.dielectricThicknessUm ?? 1500}
                          min={50}
                          max={3000}
                          step={50}
                          suffix="µm"
                          testId={`stack-dielectric-${l.id}`}
                          onCommit={(v) => updateStackLayer(l.id, { dielectricThicknessUm: v })}
                        />
                      ) : (
                        <span className="dim">—</span>
                      )}
                    </td>
                    <td>
                      <TextField value={l.material ?? ''} testId={`stack-material-${l.id}`} onCommit={(v) => updateStackLayer(l.id, { material: v })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row gap-8" style={{ padding: '8px 10px', borderTop: '1px solid var(--border)', fontSize: 'var(--fs-sm)' }}>
              <Icon name="Info" size={12} className="tone-info" />
              <span className="dim">{t('layerstack.thicknessAuto')}</span>
            </div>
          </SectionCard>

          <div>
            <SectionCard title={t('layerstack.totalThickness')} icon="Ruler" testId="layerstack-summary">
              <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
                <div className="stat-card">
                  <div className="sv" data-testid="stack-total">
                    {stack.totalThicknessMm.toFixed(3)} <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>mm</span>
                  </div>
                  <div className="sl">{t('layerstack.totalThickness')}</div>
                  <div className="sx">{t('layerstack.thicknessAuto')}</div>
                </div>
                <div className="stat-card">
                  <div className="sv">{copperCount}</div>
                  <div className="sl">{t('reports.copperLayers')}</div>
                  <div className="sx">{stack.layers.length} {t('common.layers')}</div>
                </div>
                <div className="stat-card">
                  <div className="sv" style={{ fontSize: 15 }}>{stack.boardThicknessMm} mm</div>
                  <div className="sl">{t('reports.thickness')}</div>
                  <div className="sx">Target (demo)</div>
                </div>
                <div className="stat-card">
                  <div className="sv" style={{ fontSize: 14 }}>{stack.surfaceFinish}</div>
                  <div className="sl">{t('layerstack.surfaceFinish')}</div>
                  <div className="sx">Placeholder</div>
                </div>
              </div>
              <div className="divider" />
              <div className="prop-row"><span className="k">{t('reports.boardSize')}</span><span className="v mono">{board.widthMm} × {board.heightMm} mm</span></div>
              <div className="prop-row"><span className="k">{t('layerstack.totalThickness')}</span><span className="v mono">{stack.totalThicknessMm.toFixed(3)} mm</span></div>
              <div className="prop-row"><span className="k">{t('status.saved')}</span><span className="v"><span className="badge demo">Demo Configuration</span></span></div>
            </SectionCard>

            <SectionCard title={t('layerstack.layerType')} icon="Layers" testId="layerstack-visual">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {stack.layers.map((l) => (
                  <div key={l.id} className="row gap-8" style={{ fontSize: 'var(--fs-sm)' }}>
                    <span style={{ width: 96, color: 'var(--text-muted)' }}>{l.name}</span>
                    <span style={{ flex: 1, height: 8, borderRadius: 3, background: l.color, opacity: l.type === 'copper' ? 0.85 : 0.45 }} />
                    <span className="mono dim" style={{ width: 64, textAlign: 'right' }}>
                      {l.copperThicknessUm ? `${l.copperThicknessUm} µm` : l.dielectricThicknessUm ? `${l.dielectricThicknessUm} µm` : '—'}
                    </span>
                  </div>
                ))}
              </div>
              <div className="divider" />
              <div className="dim" style={{ fontSize: 'var(--fs-sm)' }}>
                {t('layerstack.demoConfig')}
              </div>
            </SectionCard>

            <SectionCard title={t('pcb.layers')} icon="Layers" testId="layerstack-board-layers">
              <div className="list-rows">
                {board.layers.map((l) => (
                  <div key={l.id} className="list-row">
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: layerColor(l.id), display: 'inline-block' }} />
                    <span className="grow mono">{l.id}</span>
                    <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{l.description}</span>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}
