// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, SectionCard } from '../app/ui';
import { ProjectService } from '../core/services/mockServices';
import { LocalProjectPanel } from '../app/LocalProject';
import { openViaDialog, useKicadState } from '../core/kicad/projectStore';

export function DashboardPage() {
  const { t } = useT();
  const project = useStore((s) => s.data.project);
  const recent = useStore((s) => s.data.recentProjects);
  const history = useStore((s) => s.data.history);
  const issues = useStore((s) => s.data.issues);
  const openProjectDialog = useStore((s) => s.openProjectDialog);
  const openDoc = useStore((s) => s.openDocument);
  const localAvailable = useKicadState().desktopAvailable;

  const activity = ProjectService.recentActivity();
  const stats = project.statistics;
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;

  const quickActions: Array<{ doc: Parameters<typeof openDoc>[0]; key: string; icon: string; contextId?: string }> = [
    { doc: 'schematic', key: 'ws.schematic', icon: 'CircuitBoard', contextId: 'sheet:power-input' },
    { doc: 'pcb', key: 'ws.pcb', icon: 'PenTool' },
    { doc: 'layerstack', key: 'doc.layerstack', icon: 'Layers' },
    { doc: 'viewer3d', key: 'doc.viewer3d', icon: 'Box' },
  { doc: 'kicadview', key: 'doc.kicadview', icon: 'Scan' },
    { doc: 'rules', key: 'doc.rules', icon: 'ListChecks' },
    { doc: 'library', key: 'doc.library', icon: 'Library' },
    { doc: 'drc', key: 'doc.drc', icon: 'ShieldAlert' },
    { doc: 'ai', key: 'doc.ai', icon: 'Sparkles' },
    { doc: 'eco', key: 'doc.eco', icon: 'GitCompareArrows' },
    { doc: 'reports', key: 'doc.reports', icon: 'FileText' },
  ];

  return (
    <div className="doc-scroll" data-testid="dashboard-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('dashboard.title')}</h1>
            <div className="ph-sub">{t('dashboard.subtitle')}</div>
          </div>
          <div className="ph-actions">
            <button
              className="btn"
              data-testid="dashboard-open-kicad-hero"
              disabled={!localAvailable}
              title={localAvailable ? t('local.openProjectMenu') : t('local.desktopOnly')}
              onClick={() => void openViaDialog('project')}
            >
              <Icon name="Scan" size={14} /> {t('local.openProject')}
            </button>
            <button className="btn" data-testid="dashboard-new-project" onClick={openProjectDialog}>
              <Icon name="FolderPlus" size={14} /> {t('dashboard.newProject')}
            </button>
            <button
              className="btn primary"
              data-testid="dashboard-open-demo"
              onClick={() => {
                useStore.getState().openProjectById('project:demo');
              }}
            >
              <Icon name="FolderOpen" size={14} /> {t('dashboard.openDemo')}
            </button>
          </div>
        </div>

        <DemoBanner text={project.demoNotice} testId="dashboard-demo-banner" />

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.55fr) minmax(0, 1fr)', gap: 12, marginTop: 12 }} className="dash-grid">
          <div>
            <SectionCard
              title={`${project.name} — ${project.typeLabel}`}
              icon="FolderOpen"
              actions={
                <>
                  <span className="badge demo">UI Demo</span>
                  <span className="badge info mono">{project.revision}</span>
                </>
              }
              testId="dashboard-project-card"
            >
              <div className="two-col" style={{ gap: 14 }}>
                <div>
                  <div className="insp-title">
                    <span className="ico"><Icon name="Info" size={12} /></span> {t('dashboard.projectInfo')}
                  </div>
                  <div className="prop-row"><span className="k">{t('dashboard.status')}</span><span className="v"><span className="badge demo">UI Demo</span></span></div>
                  <div className="prop-row"><span className="k">{t('dashboard.projectType')}</span><span className="v">{project.typeLabel}</span></div>
                  <div className="prop-row"><span className="k">Code</span><span className="v mono">{project.code}</span></div>
                  <div className="prop-row"><span className="k">{t('dashboard.topology')}</span><span className="v">{project.requirements.topology}</span></div>
                  <div className="prop-row"><span className="k">{t('dashboard.lastOpened')}</span><span className="v mono">{project.lastOpenedAt.replace('T', ' ').slice(0, 16)}</span></div>
                  <div className="prop-row"><span className="k">{t('common.updated')}</span><span className="v mono">{project.updatedAt.replace('T', ' ').slice(0, 16)}</span></div>
                  <p className="dim" style={{ fontSize: 'var(--fs-sm)', marginTop: 8 }}>{project.description}</p>
                </div>
                <div>
                  <div className="insp-title">
                    <span className="ico"><Icon name="Zap" size={12} /></span> {t('dashboard.requirements')}
                  </div>
                  <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
                    <div className="stat-card" data-testid="req-input">
                      <div className="sv" style={{ fontSize: 18 }}>{project.requirements.inputVoltage}</div>
                      <div className="sl">{t('dashboard.inputVoltage')}</div>
                    </div>
                    <div className="stat-card" data-testid="req-output">
                      <div className="sv" style={{ fontSize: 18 }}>{project.requirements.outputVoltage}</div>
                      <div className="sl">{t('dashboard.outputVoltage')}</div>
                    </div>
                    <div className="stat-card" data-testid="req-current">
                      <div className="sv" style={{ fontSize: 18 }}>{project.requirements.targetCurrent}</div>
                      <div className="sl">{t('dashboard.targetCurrent')}</div>
                    </div>
                    <div className="stat-card" data-testid="req-type">
                      <div className="sv" style={{ fontSize: 13, lineHeight: '22px' }}>{project.requirements.projectType}</div>
                      <div className="sl">{t('dashboard.projectType')}</div>
                    </div>
                  </div>
                  <p className="dim" style={{ fontSize: 'var(--fs-sm)', marginTop: 8 }}>{project.requirements.notes}</p>
                </div>
              </div>
            </SectionCard>

            <SectionCard title={t('dashboard.statistics')} icon="Activity" testId="dashboard-stats">
              <div className="stat-grid">
                {[
                  { k: t('dashboard.components'), v: stats.components, icon: 'Package' },
                  { k: t('dashboard.nets'), v: stats.nets, icon: 'Cable' },
                  { k: t('dashboard.footprints'), v: stats.footprints, icon: 'Boxes' },
                  { k: t('dashboard.tracks'), v: stats.tracks, icon: 'PenLine' },
                  { k: t('dashboard.vias'), v: stats.vias, icon: 'CircleDot' },
                  { k: t('dashboard.pages'), v: stats.pages, icon: 'FileCircuit' },
                  { k: t('dashboard.layers'), v: stats.layers, icon: 'Layers' },
                  { k: 'DRC', v: `${errors}E / ${warnings}W`, icon: 'ShieldAlert' },
                ].map((s) => (
                  <div className="stat-card" key={s.k}>
                    <div className="sv">{s.v}</div>
                    <div className="sl">{s.k}</div>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard title={t('dashboard.quickActions')} icon="LayoutGrid" testId="dashboard-quick">
              <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
                {quickActions.map((a) => (
                  <button
                    key={a.key}
                    className="btn"
                    style={{ justifyContent: 'flex-start', height: 32 }}
                    data-testid={`quick-${a.doc}`}
                    onClick={() => {
                      useStore.getState().openDocument(a.doc, a.contextId ? { contextId: a.contextId } : undefined);
                      if (a.contextId) useStore.getState().setSchematicPage(a.contextId);
                    }}
                  >
                    <Icon name={a.icon} size={14} /> {t(a.key)}
                  </button>
                ))}
              </div>
            </SectionCard>
          </div>

          <div>
            <SectionCard title={t('local.title')} icon="Scan" testId="dashboard-local-project">
              <LocalProjectPanel />
            </SectionCard>

            <SectionCard title={t('dashboard.projectCards')} icon="LayoutGrid" testId="dashboard-projects">
              <div className="list-rows">
                {recent.map((p) => (
                  <div
                    key={p.id}
                    className="list-row clickable"
                    data-testid={`project-card-${p.id}`}
                    onClick={() => useStore.getState().openProjectById(p.id)}
                  >
                    <span className="ri-icon" style={{ width: 26, height: 26, borderRadius: 5, background: 'var(--bg-3)', display: 'grid', placeItems: 'center' }}>
                      <Icon name={p.id === 'project:demo' ? 'Cpu' : 'FolderOpen'} size={14} />
                    </span>
                    <div className="grow">
                      <div className="nowrap" style={{ fontWeight: 600 }}>
                        {p.name}
                      </div>
                      <div className="dim nowrap" style={{ fontSize: 'var(--fs-xs)' }}>
                        {p.typeLabel} · {p.code}
                      </div>
                    </div>
                    <span className={`badge ${p.status === 'ui-demo' ? 'demo' : p.status === 'concept' ? 'info' : ''}`}>{p.status === 'ui-demo' ? 'UI Demo' : p.status}</span>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard
              title={t('dashboard.recentActivity')}
              icon="Clock"
              actions={
                <button className="btn xs ghost" onClick={() => openDoc('history')}>
                  {t('dashboard.viewAll')}
                </button>
              }
              testId="dashboard-recent"
            >
              <div className="list-rows">
                {activity.map((a, i) => (
                  <div key={i} className="list-row">
                    <span className="mono dim" style={{ fontSize: 'var(--fs-xs)', width: 38 }}>{a.at}</span>
                    <span className="grow" style={{ whiteSpace: 'normal' }}>{a.text}</span>
                  </div>
                ))}
                {history.slice(0, 3).map((h) => (
                  <div key={h.id} className="list-row">
                    <span className="mono dim" style={{ fontSize: 'var(--fs-xs)', width: 38 }}>{h.at.slice(11, 16)}</span>
                    <span className="grow" style={{ whiteSpace: 'normal' }}>{h.summary}</span>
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
