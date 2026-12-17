// SPDX-License-Identifier: Apache-2.0
import { useMemo } from 'react';
import { useStore } from '../core/state/store';
import type { ProjectTreeNode } from '../core/model/entities';
import { useT } from './i18n';
import { Icon } from './icons';
import { LocalProjectExplorer } from './LocalProject';

function filterNodes(nodes: ProjectTreeNode[], q: string, t: (k: string) => string): ProjectTreeNode[] {
  if (!q.trim()) return nodes;
  const needle = q.trim().toLowerCase();
  const out: ProjectTreeNode[] = [];
  for (const n of nodes) {
    const label = (n.label ?? t(n.labelKey)).toLowerCase();
    const childHits = n.children ? filterNodes(n.children, q, t) : [];
    if (label.includes(needle) || childHits.length > 0) {
      out.push({ ...n, children: childHits.length ? childHits : n.children });
    }
  }
  return out;
}

function countVisible(nodes: ProjectTreeNode[]): number {
  let c = 0;
  for (const n of nodes) {
    c += 1;
    if (n.children) c += countVisible(n.children);
  }
  return c;
}

export function Explorer() {
  const { t } = useT();
  const nodes = useStore((s) => s.data.projectTree.nodes);
  const selected = useStore((s) => s.ui.treeSelectedNodeId);
  const expanded = useStore((s) => s.ui.treeExpanded);
  const search = useStore((s) => s.ui.treeSearch);
  const recent = useStore((s) => s.data.recentProjects);
  const selectTreeNode = useStore((s) => s.selectTreeNode);
  const toggleExpanded = useStore((s) => s.toggleTreeExpanded);
  const setTreeSearch = useStore((s) => s.setTreeSearch);
  const openProjectDialog = useStore((s) => s.openProjectDialog);

  const visible = useMemo(() => filterNodes(nodes, search, t), [nodes, search, t]);
  const visibleCount = countVisible(visible);

  const renderNode = (node: ProjectTreeNode, depth: number) => {
    const hasChildren = !!node.children?.length;
    const isExpanded = search.trim() ? true : expanded.includes(node.id);
    const label = node.label ?? t(node.labelKey);
    return (
      <div key={node.id}>
        <div
          className={`tree-node ${selected === node.id ? 'selected' : ''}`}
          style={{ paddingLeft: 4 + depth * 14 }}
          data-testid={`tree-node-${node.id}`}
          role="treeitem"
          aria-expanded={hasChildren ? isExpanded : undefined}
          aria-selected={selected === node.id}
          onClick={() => selectTreeNode(node.id)}
        >
          {hasChildren ? (
            <span
              className="chev"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpanded(node.id);
              }}
            >
              <Icon name={isExpanded ? 'ChevronDown' : 'ChevronRight'} size={12} />
            </span>
          ) : (
            <span className="chev" />
          )}
          <span className="node-icon">
            <Icon name={node.icon} size={13} />
          </span>
          <span className="node-label">{label}</span>
          {node.badge && <span className={`tree-badge ${node.badgeTone ?? 'info'}`}>{node.badge}</span>}
        </div>
        {hasChildren && isExpanded && <div role="group">{node.children!.map((c) => renderNode(c, depth + 1))}</div>}
      </div>
    );
  };

  return (
    <div className="explorer-body" data-testid="explorer">
      <div className="panel-header">
        <span className="title">{t('explorer.title')}</span>
        <button className="icon-btn" title={t('explorer.newProject')} onClick={openProjectDialog}>
          <Icon name="FolderPlus" size={14} />
        </button>
        <button
          className="icon-btn"
          title="折叠"
          onClick={() => useStore.setState((s) => ({ ui: { ...s.ui, leftCollapsed: true } }))}
        >
          <Icon name="PanelLeft" size={14} />
        </button>
      </div>

      <div className="explorer-search">
        <span className="ico" style={{ display: 'inline-flex', color: 'var(--text-dim)' }}>
          <Icon name="Search" size={13} />
        </span>
        <input
          value={search}
          data-testid="explorer-search"
          placeholder={t('explorer.search')}
          onChange={(e) => setTreeSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setTreeSearch('');
          }}
        />
        {search && (
          <button className="icon-btn" style={{ width: 18, height: 18 }} onClick={() => setTreeSearch('')} title={t('common.clearSearch')}>
            <Icon name="X" size={11} />
          </button>
        )}
      </div>

      <div className="explorer-scroll" role="tree" aria-label={t('explorer.tree')}>
        {/* UI-005: local KiCad project (read-only import) — project tree, open buttons, recent */}
        <LocalProjectExplorer />

        <div className="explorer-section-title lp-demo-title">
          <Icon name="FolderOpen" size={11} /> {t('explorer.tree')}
          <span className="badge demo" style={{ marginLeft: 6 }}>Demo</span>
          <span style={{ marginLeft: 'auto', fontWeight: 400 }}>{visibleCount}</span>
        </div>
        {visible.length ? renderNode(visible[0], 0) : <div className="empty-state">{t('explorer.filterEmpty')}</div>}

        <div className="explorer-section-title" style={{ marginTop: 8 }}>
          <Icon name="Clock" size={11} /> {t('explorer.recent')}
        </div>
        <div className="recent-list">
          {recent.map((p) => (
            <div
              key={p.id}
              className="recent-item"
              data-testid={`recent-${p.id}`}
              onClick={() => useStore.getState().openProjectById(p.id)}
              title={p.description}
            >
              <span className="ri-icon">
                <Icon name="FolderOpen" size={13} />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="ri-name nowrap">{p.name}</div>
                <div className="ri-meta nowrap">
                  {p.typeLabel} · {p.status === 'ui-demo' ? 'UI Demo' : p.status}
                </div>
              </div>
              {p.id === 'project:demo' && <span className="badge demo">Demo</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
