// SPDX-License-Identifier: Apache-2.0
import { useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, NumberField, SectionCard } from '../app/ui';
import type { NetClass } from '../core/model/entities';

export function NetClassesPage() {
  const { t } = useT();
  const netClasses = useStore((s) => s.data.netClasses);
  const nets = useStore((s) => s.data.nets);
  const updateNetClass = useStore((s) => s.updateNetClass);
  const openDoc = useStore((s) => s.openDocument);
  const [selectedId, setSelectedId] = useState<string>(netClasses[0]?.id ?? '');
  const selected = netClasses.find((n) => n.id === selectedId) ?? netClasses[0];

  const netName = (id: string) => nets.find((n) => n.id === id)?.name ?? id;

  return (
    <div className="doc-scroll" data-testid="netclasses-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('netclass.title')}</h1>
            <div className="ph-sub">{t('netclass.subtitle')}</div>
          </div>
          <div className="ph-actions">
            <button className="btn" onClick={() => openDoc('layerstack')}>
              <Icon name="Layers" size={13} /> {t('doc.layerstack')}
            </button>
            <button className="btn" onClick={() => openDoc('rules')}>
              <Icon name="ListChecks" size={13} /> {t('doc.rules')}
            </button>
          </div>
        </div>

        <DemoBanner text={t('layerstack.demoConfig')} testId="netclasses-demo-banner" />

        <div className="two-col" style={{ marginTop: 12 }}>
          <SectionCard
            title={t('netclass.title')}
            icon="Cable"
            actions={<span className="badge demo">Demo Configuration</span>}
            flush
            testId="netclass-table-card"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('netclass.name')}</th>
                  <th style={{ width: 110 }}>{t('netclass.trackWidth')}</th>
                  <th style={{ width: 100 }}>{t('netclass.clearance')}</th>
                  <th style={{ width: 110 }}>{t('netclass.viaSize')}</th>
                  <th style={{ width: 100 }}>{t('netclass.viaDrill')}</th>
                  <th style={{ width: 80 }}>{t('netclass.assignedNets')}</th>
                </tr>
              </thead>
              <tbody>
                {netClasses.map((nc) => (
                  <tr key={nc.id} className={`clickable ${selected?.id === nc.id ? 'selected' : ''}`} data-testid={`netclass-row-${nc.id}`} onClick={() => setSelectedId(nc.id)}>
                    <td>
                      <span className="row gap-6">
                        <span style={{ width: 10, height: 10, borderRadius: 2, background: nc.color, display: 'inline-block' }} />
                        <span style={{ fontWeight: 600 }}>{nc.name}</span>
                      </span>
                    </td>
                    <td className="mono">{nc.trackWidthMm.toFixed(2)} mm</td>
                    <td className="mono">{nc.clearanceMm.toFixed(2)} mm</td>
                    <td className="mono">{nc.viaDiameterMm.toFixed(2)} mm</td>
                    <td className="mono">{nc.viaDrillMm.toFixed(2)} mm</td>
                    <td className="mono">{nc.netIds.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SectionCard>

          {selected && (
            <div>
              <SectionCard
                title={`${t('netclass.edit')} — ${selected.name}`}
                icon="Settings2"
                actions={<span className="badge demo">Demo Configuration</span>}
                testId="netclass-editor"
              >
                <div className="prop-row">
                  <span className="k">{t('netclass.description')}</span>
                  <span className="v">{selected.description}</span>
                </div>
                <div className="divider" />
                <div className="field inline">
                  <label>{t('netclass.trackWidth')}</label>
                  <NumberField
                    value={selected.trackWidthMm}
                    min={0.05}
                    max={5}
                    step={0.05}
                    suffix="mm"
                    testId="nc-track-width"
                    onCommit={(v) => updateNetClass(selected.id, { trackWidthMm: v })}
                  />
                </div>
                <div className="field inline">
                  <label>{t('netclass.clearance')}</label>
                  <NumberField
                    value={selected.clearanceMm}
                    min={0.05}
                    max={5}
                    step={0.05}
                    suffix="mm"
                    testId="nc-clearance"
                    onCommit={(v) => updateNetClass(selected.id, { clearanceMm: v })}
                  />
                </div>
                <div className="field inline">
                  <label>{t('netclass.viaSize')}</label>
                  <NumberField
                    value={selected.viaDiameterMm}
                    min={0.2}
                    max={3}
                    step={0.05}
                    suffix="mm"
                    testId="nc-via-size"
                    onCommit={(v) => updateNetClass(selected.id, { viaDiameterMm: v })}
                  />
                </div>
                <div className="field inline">
                  <label>{t('netclass.viaDrill')}</label>
                  <NumberField
                    value={selected.viaDrillMm}
                    min={0.1}
                    max={2}
                    step={0.05}
                    suffix="mm"
                    testId="nc-via-drill"
                    onCommit={(v) => updateNetClass(selected.id, { viaDrillMm: v })}
                  />
                </div>
                <div className="divider" />
                <div className="insp-title">
                  <span className="ico"><Icon name="Cable" size={12} /></span> {t('netclass.assignedNets')} ({selected.netIds.length})
                </div>
                <div className="chip-row" data-testid="nc-nets">
                  {selected.netIds.length === 0 && <span className="dim" style={{ fontSize: 'var(--fs-sm)' }}>{t('netclass.noNets')}</span>}
                  {selected.netIds.map((id) => (
                    <span key={id} className="chip">
                      {netName(id)}
                    </span>
                  ))}
                </div>
                <div className="divider" />
                <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>
                  {t('netclass.demoConfig')} — 修改不会执行真实规则计算；仅演示 UI 状态。
                </div>
              </SectionCard>

              <SectionCard title={t('netclass.assignedNets')} icon="ListFilter" testId="netclass-netlist">
                <div className="list-rows">
                  {nets.map((n) => (
                    <div key={n.id} className="list-row">
                      <span style={{ width: 10, height: 10, borderRadius: 2, background: n.color, display: 'inline-block' }} />
                      <span className="grow mono">{n.name}</span>
                      <span className="badge">{netClasses.find((c) => c.id === n.classId)?.name ?? '—'}</span>
                      {!n.routed && <span className="badge warning">{t('pcb.nets.filterUnrouted')}</span>}
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export type { NetClass };
