// SPDX-License-Identifier: Apache-2.0
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom lacks layout/canvas; provide minimal stubs so components mount in tests.
if (typeof window !== 'undefined') {
  // ResizeObserver stub
  if (!('ResizeObserver' in window)) {
    class RO {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    (window as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
    (globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  }
  // matchMedia stub — jsdom has no real media queries. Our responsive CSS uses
  // `(max-width: 1366px)` / `(max-width: 1600px)`; tests treat the viewport as wide.
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
  // Canvas getContext stub (returns null -> components skip drawing gracefully)
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
    if (type === '2d') {
      return null;
    }
    try {
      return (origGetContext as (...a: unknown[]) => unknown).apply(this, [type, ...args]);
    } catch {
      return null;
    }
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

