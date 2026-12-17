// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import type { WorkspaceKind } from '../core/model/entities';
import { useT } from './i18n';
import { Icon } from './icons';

const WORKSPACES: Array<{ id: WorkspaceKind; titleKey: string; icon: string }> = [
  { id: 'project', titleKey: 'ws.project', icon: 'LayoutDashboard' },
  { id: 'schematic', titleKey: 'ws.schematic', icon: 'CircuitBoard' },
  { id: 'pcb', titleKey: 'ws.pcb', icon: 'PenTool' },
  { id: 'library', titleKey: 'ws.library', icon: 'Library' },
  { id: 'constraints', titleKey: 'ws.constraints', icon: 'ListChecks' },
  { id: 'verification', titleKey: 'ws.verification', icon: 'ShieldCheck' },
  { id: 'workflow', titleKey: 'ws.workflow', icon: 'Workflow' },
];

export function WorkspaceBar() {
  const { t } = useT();
  const activeTabId = useStore((s) => s.ui.activeTabId);
  const tabs = useStore((s) => s.ui.tabs);
  const activeTab = tabs.find((x) => x.id === activeTabId);

  const isActive = (ws: WorkspaceKind) => {
    if (!activeTab) return ws === 'project';
    switch (ws) {
      case 'project':
        return activeTab.kind === 'dashboard' || activeTab.kind === 'project';
      case 'schematic':
        return activeTab.kind === 'schematic';
      case 'pcb':
        return activeTab.kind === 'pcb' || activeTab.kind === 'viewer3d' || activeTab.kind === 'kicadview' || activeTab.kind === 'layerstack' || activeTab.kind === 'netclasses';
      case 'library':
        return activeTab.kind === 'library';
      case 'constraints':
        return activeTab.kind === 'rules' || activeTab.kind === 'layerstack' || activeTab.kind === 'netclasses' || activeTab.kind === 'standards';
      case 'verification':
        return activeTab.kind === 'drc' || activeTab.kind === 'eco' || activeTab.kind === 'reports' || activeTab.kind === 'manifest';
      case 'workflow':
        return activeTab.kind === 'workflow';
    }
  };

  return (
    <nav className="wsbar" aria-label="Workspaces">
      {WORKSPACES.map((ws) => (
        <button
          key={ws.id}
          className={`ws-tab ${isActive(ws.id) ? 'active' : ''}`}
          data-testid={`ws-${ws.id}`}
          onClick={() => useStore.getState().switchWorkspace(ws.id)}
        >
          <Icon name={ws.icon} size={14} />
          {t(ws.titleKey)}
        </button>
      ))}
      <div className="wsbar-spacer" />
      <div className="wsbar-meta">
        <span title={t('app.illustrative')}>
          <Icon name="AlertTriangle" size={11} /> {t('app.illustrative')}
        </span>
      </div>
    </nav>
  );
}
