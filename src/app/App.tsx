// SPDX-License-Identifier: Apache-2.0
import { useEffect } from 'react';
import { useStore } from '../core/state/store';
import { TopBar } from './TopBar';
import { WorkspaceBar } from './WorkspaceBar';
import { Explorer } from './Explorer';
import { DocumentTabs } from './DocumentTabs';
import { Inspector } from './Inspector';
import { BottomPanel } from './BottomPanel';
import { StatusBar } from './StatusBar';
import { DocHost } from './DocHost';
import { Toasts } from './Toasts';
import { Dialogs } from './Dialogs';
import { FloatingAssistant } from './FloatingAssistant';
import { Icon } from './icons';
import { useGlobalShortcuts } from './useGlobalShortcuts';
import { isTauriRuntime } from '../core/services/storageBridge';
import { initKicadState } from '../core/kicad/projectStore';
import { initP1 } from '../core/p1/p1Store';

export function App() {
  const leftCollapsed = useStore((s) => s.ui.leftCollapsed);
  const rightCollapsed = useStore((s) => s.ui.rightCollapsed);
  const bottomCollapsed = useStore((s) => s.ui.bottomCollapsed);
  const bottomHeight = useStore((s) => s.ui.bottomHeight);
  const loadDemoState = useStore((s) => s.loadDemoState);

  useGlobalShortcuts();

  useEffect(() => {
    void loadDemoState();
  }, [loadDemoState]);

  useEffect(() => {
    // UI-005: load the recent local-project list and expose the automation hook.
    void initKicadState();
    // P1-001: capability probe, existing transaction workspaces and automation hook.
    void initP1();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.runtime = isTauriRuntime() ? 'tauri' : 'browser';
  }, []);

  // Auto-collapse the right inspector on narrow viewports (≤1366px) so the canvas stays usable.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1366px)');
    const apply = () => {
      if (mq.matches) {
        useStore.setState((s) => ({ ui: { ...s.ui, rightCollapsed: true } }));
      }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  const togglePanel = (key: 'leftCollapsed' | 'rightCollapsed' | 'bottomCollapsed') => {
    const st = useStore.getState();
    useStore.setState((s) => ({ ui: { ...s.ui, [key]: !st.ui[key] } }));
  };

  return (
    <div className="app-shell">
      <TopBar />
      <WorkspaceBar />
      <div className="main-area">
        <aside className={`left-panel ${leftCollapsed ? 'collapsed' : ''}`} aria-label="Project Explorer">
          {leftCollapsed ? (
            <div className="rail">
              <button className="rail-btn" title="展开工程资源管理器" onClick={() => togglePanel('leftCollapsed')}>
                <Icon name="PanelLeft" size={15} />
              </button>
              <button className="rail-btn" title="工程" onClick={() => useStore.getState().openDocument('dashboard')}>
                <Icon name="LayoutDashboard" size={15} />
              </button>
              <button className="rail-btn" title="原理图" onClick={() => useStore.getState().openDocument('schematic', { contextId: 'sheet:power-input' })}>
                <Icon name="CircuitBoard" size={15} />
              </button>
              <button className="rail-btn" title="PCB" onClick={() => useStore.getState().openDocument('pcb')}>
                <Icon name="PenTool" size={15} />
              </button>
              <button className="rail-btn" title="器件库" onClick={() => useStore.getState().openDocument('library')}>
                <Icon name="Library" size={15} />
              </button>
            </div>
          ) : (
            <Explorer />
          )}
        </aside>

        <section className="center-col">
          <DocumentTabs />
          <div className="canvas-host">
            <DocHost />
          </div>
          <div
            className="resizer-h"
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize bottom panel"
            onMouseDown={(e) => {
              e.preventDefault();
              const startY = e.clientY;
              const startH = useStore.getState().ui.bottomHeight;
              const onMove = (ev: MouseEvent) => {
                const next = Math.min(520, Math.max(90, startH - (ev.clientY - startY)));
                useStore.setState((s) => ({ ui: { ...s.ui, bottomHeight: next, bottomCollapsed: false } }));
              };
              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
              };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
          />
          <BottomPanel height={bottomCollapsed ? 30 : bottomHeight} />
        </section>

        <aside className={`right-panel ${rightCollapsed ? 'collapsed' : ''}`} aria-label="Properties Inspector">
          {rightCollapsed ? (
            <div className="rail">
              <button className="rail-btn" title="展开属性检查器" onClick={() => togglePanel('rightCollapsed')}>
                <Icon name="PanelRight" size={15} />
              </button>
            </div>
          ) : (
            <Inspector />
          )}
        </aside>
      </div>
      <StatusBar />
      <Toasts />
      <Dialogs />
      <FloatingAssistant />
    </div>
  );
}
