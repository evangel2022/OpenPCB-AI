// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';
import { DashboardPage } from '../pages/DashboardPage';
import { SchematicEditor } from '../pages/SchematicEditor';
import { PcbEditor } from '../pages/PcbEditor';
import { LayerStackPage } from '../pages/LayerStackPage';
import { NetClassesPage } from '../pages/NetClassesPage';
import { DesignRulesPage } from '../pages/DesignRulesPage';
import { LibraryPage } from '../pages/LibraryPage';
import { AssistantPage } from '../pages/AssistantPage';
// NOTE: the assistant is now a global floating panel; a legacy 'ai' tab (old persisted state)
// still renders the full-page view so no stored state breaks.
import { DrcPage } from '../pages/DrcPage';
import { EcoPage } from '../pages/EcoPage';
import { ReportsPage } from '../pages/ReportsPage';
import { ManifestPage } from '../pages/ManifestPage';
import { HistoryPage } from '../pages/HistoryPage';
import { Viewer3DPage } from '../pages/Viewer3DPage';
import { KiCadViewPage } from '../pages/KiCadViewPage';
import { WorkflowPage } from '../pages/WorkflowPage';

export function DocHost() {
  const { t } = useT();
  const tabs = useStore((s) => s.ui.tabs);
  const activeTabId = useStore((s) => s.ui.activeTabId);
  const tab = tabs.find((x) => x.id === activeTabId) ?? tabs[0];

  if (!tab) {
    return (
      <div className="empty-state" style={{ height: '100%' }} data-testid="no-doc">
        <span className="ico">
          <Icon name="FileText" size={28} />
        </span>
        <div>{t('doc.noDoc')}</div>
        <div className="hint">{t('doc.noDocHint')}</div>
      </div>
    );
  }

  switch (tab.kind) {
    case 'dashboard':
      return <DashboardPage />;
    case 'project':
      return <DashboardPage />;
    case 'schematic':
      return <SchematicEditor key={tab.id} sheetId={tab.contextId ?? 'sheet:power-input'} />;
    case 'pcb':
      return <PcbEditor />;
    case 'viewer3d':
      return <Viewer3DPage />;
    case 'kicadview':
      return <KiCadViewPage />;
    case 'workflow':
      return <WorkflowPage />;
    case 'layerstack':
      return <LayerStackPage />;
    case 'netclasses':
      return <NetClassesPage />;
    case 'rules':
      return <DesignRulesPage />;
    case 'library':
      return <LibraryPage />;
    case 'ai':
      return <AssistantPage />;
    case 'drc':
      return <DrcPage />;
    case 'eco':
      return <EcoPage />;
    case 'reports':
      return <ReportsPage />;
    case 'manifest':
    case 'standards':
      return <ManifestPage />;
    case 'history':
      return <HistoryPage />;
    default:
      return (
        <div className="empty-state" style={{ height: '100%' }}>
          <span className="ico">
            <Icon name="FileText" size={28} />
          </span>
          <div>{t('doc.noDoc')}</div>
        </div>
      );
  }
}
