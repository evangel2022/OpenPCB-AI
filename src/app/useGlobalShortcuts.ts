// SPDX-License-Identifier: Apache-2.0
import { useEffect } from 'react';
import { useStore } from '../core/state/store';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

/**
 * Global shortcuts (spec §7):
 * Ctrl+S save · Ctrl+Z undo · Ctrl+Shift+Z / Ctrl+Y redo · Esc cancel · F fit ·
 * + / - zoom · Delete delete selection · Ctrl+Tab switch document.
 * All shortcuts are suppressed while an input/textarea/select is focused.
 */
export function useGlobalShortcuts() {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const store = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;

      // Esc should also dismiss dialogs even when focus is inside an input.
      if (key === 'Escape') {
        const s = store.ui;
        if (s.confirm || s.projectDialogOpen || s.shortcutsOpen || s.addComponentOpen) {
          useStore.setState((u) => ({ ui: { ...u.ui, confirm: null, projectDialogOpen: false, shortcutsOpen: false, addComponentOpen: false } }));
          return;
        }
        if (isEditableTarget(e.target)) return;
        // Cancel current canvas operation (routing/measure/tool) + clear transient selection state.
        const pcb = s.pcb;
        const hadTool = pcb.tool !== 'select';
        const hadMeasure = pcb.measureStart || pcb.measureEnd || pcb.routePoints.length || pcb.routeSegmentsPlaced;
        useStore.setState((u) => ({
          ui: {
            ...u.ui,
            pcb: { ...u.ui.pcb, tool: 'select', routePoints: [], routeSegmentsPlaced: 0, measureStart: null, measureEnd: null, hoverId: null },
            schematic: { ...u.ui.schematic, tool: 'select' },
            selection: null,
          },
        }));
        if (hadTool || hadMeasure) store.toast('info', 'pcb.route.cancelled');
        return;
      }

      if (isEditableTarget(e.target)) return;

      // Ctrl+S
      if (mod && key.toLowerCase() === 's') {
        e.preventDefault();
        void store.saveDemoState();
        return;
      }
      // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y
      if (mod && key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
        return;
      }
      // Ctrl+Tab switch document
      if (mod && key === 'Tab') {
        e.preventDefault();
        const tabs = store.ui.tabs;
        if (tabs.length < 2) return;
        const idx = tabs.findIndex((t) => t.id === store.ui.activeTabId);
        const next = tabs[(idx + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length];
        store.setActiveTab(next.id);
        return;
      }

      const activeTab = store.ui.tabs.find((t) => t.id === store.ui.activeTabId);
      const kind = activeTab?.kind;

      // Fit view (F) on canvas documents
      if (key.toLowerCase() === 'f' && !mod && !e.altKey) {
        if (kind === 'pcb') {
          e.preventDefault();
          store.fitPcb();
          store.toast('info', 'sch.fit');
        } else if (kind === 'schematic') {
          e.preventDefault();
          store.fitSchematic();
          store.toast('info', 'sch.fit');
        } else if (kind === 'viewer3d') {
          window.dispatchEvent(new CustomEvent('openpcb:viewer3d-reset'));
        }
        return;
      }

      // Zoom + / -
      if ((key === '+' || key === '=' || key === '-') && !mod) {
        if (kind === 'pcb') {
          e.preventDefault();
          const z = store.ui.pcb.zoom;
          store.setPcbView({ zoom: clamp(z * (key === '-' ? 0.85 : 1.18), 0.35, 6) });
        } else if (kind === 'schematic') {
          e.preventDefault();
          const z = store.ui.schematic.zoom;
          store.setSchematicView({ zoom: clamp(z * (key === '-' ? 0.85 : 1.18), 0.35, 4) });
        }
        return;
      }

      // Delete selected demo objects
      if (key === 'Delete' || key === 'Backspace') {
        if (kind === 'pcb') {
          const sel = store.ui.selection;
          if (!sel || sel.ids.length === 0) return;
          // Only board-object selection types can be deleted
          if (['footprint', 'track', 'via', 'zone'].includes(sel.type)) {
            e.preventDefault();
            store.openConfirm({
              titleKey: 'confirm.deleteTitle',
              bodyKey: 'confirm.deleteBody',
              actionKey: 'confirm.deleteAction',
              tone: 'danger',
              onConfirm: () => useStore.getState().deleteObjects(sel.ids),
            });
          }
        } else if (kind === 'schematic') {
          const sel = store.ui.selection;
          if (sel && sel.type === 'schematic-symbol' && sel.ids.length > 0) {
            e.preventDefault();
            store.openConfirm({
              titleKey: 'confirm.deleteTitle',
              bodyKey: 'confirm.deleteBody',
              actionKey: 'confirm.deleteAction',
              tone: 'danger',
              onConfirm: () => useStore.getState().deleteSchematicObjects(sel),
            });
          }
        }
        return;
      }

      // Single-key tool shortcuts on PCB/schematic
      if (kind === 'pcb') {
        const map: Record<string, 'select' | 'move' | 'rotate' | 'route' | 'measure' | 'highlight' | 'inspect'> = {
          v: 'select',
          m: 'move',
          r: 'rotate',
          w: 'route',
          h: 'highlight',
          i: 'inspect',
        };
        const tool = map[key.toLowerCase()];
        if (tool && !mod && !e.altKey) {
          e.preventDefault();
          store.setPcbTool(tool);
        }
      } else if (kind === 'schematic') {
        if (key.toLowerCase() === 'v' && !mod) {
          e.preventDefault();
          store.setSchematicTool('select');
        } else if (key.toLowerCase() === 'm' && !mod) {
          e.preventDefault();
          store.setSchematicTool('move');
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
