// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { loadState, saveState, clearState, isTauriRuntime } from '../core/services/storageBridge';

// These tests cover the localStorage fallback paths + the envelope-unwrap helper logic
// used by the Tauri desktop bridge (the Rust command wraps the payload in {schema_version, saved_at, payload}).

describe('storageBridge (browser fallback)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it('reports browser runtime when no Tauri internals exist', () => {
    expect(isTauriRuntime()).toBe(false);
  });

  it('saves and loads via localStorage with the persisted shape', async () => {
    const payload = {
      schemaVersion: 1,
      data: { project: { id: 'project:demo' } },
      ui: { locale: 'en', tabs: [], activeTabId: null, workspace: 'project', treeExpanded: [], pcb: { activeLayer: 'B.Cu', showCoords: true }, selectedProposalId: null },
      savedAt: '2026-12-16T20:00:00+08:00',
    };
    const out = await saveState(payload);
    expect(out.mode).toBe('localStorage');
    const loaded = await loadState();
    expect(loaded.found).toBe(true);
    expect(loaded.mode).toBe('localStorage');
    expect((loaded.state as typeof payload).ui.locale).toBe('en');
    expect((loaded.state as typeof payload).schemaVersion).toBe(1);
  });

  it('returns found=false when nothing is stored and after clearState', async () => {
    expect((await loadState()).found).toBe(false);
    await saveState({ schemaVersion: 1, data: {}, ui: {}, savedAt: '' });
    expect((await loadState()).found).toBe(true);
    await clearState();
    expect((await loadState()).found).toBe(false);
  });

  it('isTauriRuntime detects __TAURI_INTERNALS__', () => {
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = { invoke: async () => ({}) };
    expect(isTauriRuntime()).toBe(true);
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });
});

describe('storageBridge (Tauri envelope unwrap)', () => {
  beforeEach(() => {
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {
      invoke: vi.fn(async (cmd: string) => {
        if (cmd === 'demo_load_state') {
          return {
            found: true,
            path: '<user-home>/AppData/Roaming/com.openpcb.ai/demo-state.json',
            state: {
              schema_version: 1,
              saved_at: '2026-12-16T20:34:55Z',
              payload: {
                schemaVersion: 1,
                savedAt: '2026-12-16T20:34:55+08:00',
                data: { project: { id: 'project:demo' } },
                ui: { locale: 'en', tabs: [], activeTabId: 'tab:pcb', workspace: 'pcb', treeExpanded: [], pcb: { activeLayer: 'B.Cu', showCoords: true }, selectedProposalId: null },
              },
            },
          };
        }
        return { ok: true, path: 'x', bytes: 1 };
      }),
    };
  });

  it('unwraps the Rust envelope into the PersistedState shape', async () => {
    const loaded = await loadState();
    expect(loaded.found).toBe(true);
    expect(loaded.mode).toBe('tauri');
    const state = loaded.state as { schemaVersion: number; data: { project: { id: string } }; ui: { activeTabId: string } };
    expect(state.schemaVersion).toBe(1);
    expect(state.data.project.id).toBe('project:demo');
    expect(state.ui.activeTabId).toBe('tab:pcb');
  });
});
