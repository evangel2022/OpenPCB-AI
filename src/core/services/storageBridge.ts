// SPDX-License-Identifier: Apache-2.0
// Persistence bridge.
//
// - Inside the Tauri desktop shell: calls the Rust commands `demo_save_state` / `demo_load_state`
//   / `demo_reset_state` (atomic write into the app-data dir).
// - In a plain browser (vite dev / tests): falls back to `localStorage`.
//
// No EDA logic lives here; it only persists the Demo state payload.
export interface SaveOutcome {
  mode: 'tauri' | 'localStorage';
  path?: string;
  bytes?: number;
}

export interface LoadOutcome {
  found: boolean;
  mode: 'tauri' | 'localStorage';
  state: unknown | null;
}

const LS_KEY = 'openpcb-ai.demo-state.v1';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { __TAURI_INTERNALS__?: unknown; __TAURI__?: unknown };
  return typeof w.__TAURI_INTERNALS__ !== 'undefined' || typeof w.__TAURI__ !== 'undefined';
}

type TauriInvoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  // Dynamic import keeps the browser-only path free from Tauri runtime dependency.
  const mod = await import('@tauri-apps/api/core');
  const fn = mod.invoke as unknown as TauriInvoke;
  return fn<T>(cmd, args);
}

export async function demoPing(): Promise<{ app: string; version: string; mode: string } | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<{ app: string; version: string; mode: string }>('demo_ping');
  } catch {
    return null;
  }
}

export async function saveState(payload: unknown): Promise<SaveOutcome> {
  if (isTauriRuntime()) {
    try {
      const res = await invoke<{ ok: boolean; path: string; bytes: number }>('demo_save_state', { payload });
      return { mode: 'tauri', path: res.path, bytes: res.bytes };
    } catch (e) {
      // Fall through to localStorage so the demo never loses state on a shell command error.
      console.warn('[openpcb] tauri save failed, falling back to localStorage:', e);
    }
  }
  const json = JSON.stringify(payload);
  localStorage.setItem(LS_KEY, json);
  return { mode: 'localStorage', bytes: json.length };
}

export async function loadState(): Promise<LoadOutcome> {
  if (isTauriRuntime()) {
    try {
      const res = await invoke<{ found: boolean; path: string; state: unknown | null }>('demo_load_state');
      if (res.found && res.state) {
        // The Rust command wraps the frontend payload in an envelope:
        //   { schema_version, saved_at, payload: <PersistedState> }
        // Unwrap it so the result has the same shape as the localStorage path.
        const env = res.state as { payload?: unknown; schema_version?: number; saved_at?: string };
        if (env && typeof env === 'object' && 'payload' in env && env.payload && typeof env.payload === 'object') {
          const inner = env.payload as { schemaVersion?: number; savedAt?: string; data?: unknown; ui?: unknown };
          return {
            found: true,
            mode: 'tauri',
            state: { ...inner, schemaVersion: inner.schemaVersion ?? env.schema_version ?? 1, savedAt: inner.savedAt ?? env.saved_at ?? '' },
          };
        }
        return { found: true, mode: 'tauri', state: res.state };
      }
      // If the desktop file is absent, still allow a browser fallback read.
    } catch (e) {
      console.warn('[openpcb] tauri load failed:', e);
    }
  }
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { found: false, mode: 'localStorage', state: null };
    return { found: true, mode: 'localStorage', state: JSON.parse(raw) };
  } catch {
    return { found: false, mode: 'localStorage', state: null };
  }
}

export async function clearState(): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke('demo_reset_state');
    } catch (e) {
      console.warn('[openpcb] tauri reset failed:', e);
    }
  }
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}
