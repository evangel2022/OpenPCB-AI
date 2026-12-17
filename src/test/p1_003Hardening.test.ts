// SPDX-License-Identifier: Apache-2.0
// P1-003 regression guards (fast, static/config-level):
//  - CSP is configured with a restrictive policy (no unsafe-eval; no unsafe-inline for scripts) while
//    keeping the directives required by the local KiCad WebView (blob workers, 127.0.0.1 fetch, IPC);
//  - project close drops derived P1 analysis/BOM/Gerber state (renderer idle-retention hygiene);
//  - KiCad viewer disposal stays wired in its effect cleanup;
//  - the heap benchmark harness must use handle-safe DOM waits (P1-002 heap growth was caused by
//    undisposed Playwright ElementHandles pinning detached DOM through CDP Global handles).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

describe('P1-003 CSP configuration', () => {
  const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
  const csp: string = conf.app?.security?.csp ?? '';
  const directives = Object.fromEntries(
    csp.split(';').map((s) => s.trim()).filter(Boolean).map((s) => {
      const [name, ...vals] = s.split(/\s+/);
      return [name, vals.join(' ')];
    }),
  ) as Record<string, string>;
  it('has an explicit CSP (not null/empty) with a default-src self baseline', () => {
    expect(typeof conf.app.security.csp).toBe('string');
    expect(directives['default-src']).toBe("'self'");
  });
  it('forbids eval and inline scripts (no unsafe-eval / no unsafe-inline in script-src)', () => {
    expect(directives['script-src']).toBe("'self'");
    expect(csp).not.toContain('unsafe-eval');
    expect(directives['script-src']).not.toContain('unsafe-inline');
  });
  it('keeps style unsafe-inline only as the documented React/SDK inline-style requirement', () => {
    expect(directives['style-src']).toBe("'self' 'unsafe-inline'");
    expect(directives['style-src']).toContain('unsafe-inline');
  });
  it('allows only local resources + IPC + blob workers for the KiCad WebView', () => {
    expect(directives['connect-src']).toContain("'self'");
    expect(directives['connect-src']).toContain('ipc:');
    expect(directives['connect-src']).toContain('http://ipc.localhost');
    expect(directives['connect-src']).toContain('http://127.0.0.1:*');
    expect(directives['connect-src'].split(/\s+/)).not.toContain('*');
    expect(directives['connect-src']).not.toContain('https:');
    expect(directives['worker-src']).toBe("'self' blob:");
    expect(directives['img-src']).toContain('http://127.0.0.1:*');
    expect(directives['object-src']).toBe("'none'");
    expect(directives['frame-ancestors']).toBe("'none'");
    expect(directives['base-uri']).toBe("'self'");
  });
});

// P1-004 source-candidate testability: the P1-003 heap-capture/analysis scripts are maintainer-only
// audit tooling (not shipped in the source candidate; see scripts/p1_004/FIXTURES.md). Skip ONLY the
// harness-source assertion when they are absent; the wiring assertions on shipped source still run.
const HAS_HEAP_HARNESS = fs.existsSync(path.join(ROOT, 'scripts/p1_003-heap-capture.mjs')) && fs.existsSync(path.join(ROOT, 'scripts/p1_003/heap-analyze.mjs'));

describe('P1-003 renderer memory hygiene wiring', () => {
  const store = read('src/core/p1/p1Store.ts');
  it('clears derived analysis / BOM / Gerber state when the local project is closed', () => {
    expect(store).toContain('export function clearP1ProjectData');
    expect(store).toContain('subscribeKicad');
    expect(store).toMatch(/if \(!pid\) clearP1ProjectData\(\)/);
    const fn = store.slice(store.indexOf('export function clearP1ProjectData'), store.indexOf('/** Subscribe once to local-project lifecycle'));
    for (const key of ['analysis: null', 'analysisFor: null', 'bom: null', 'gerber: null', 'lastExport: null', 'lastBomExport: null']) {
      expect(fn).toContain(key);
    }
    // must not clear the transaction workspace / records (independent of an open project)
    expect(fn).not.toContain('workspace: null');
    expect(fn).not.toContain('txRecords: []');
  });
  it('KiCad viewer effect cleanup disposes the viewer, deletes the debug hook and empties the host', () => {
    const page = read('src/pages/KiCadViewPage.tsx');
    expect(page).toMatch(/viewer\?\.dispose\(\)/);
    expect(page).toMatch(/delete window\.__openpcbKicadDebug/);
    expect(page).toMatch(/host\.innerHTML = ''/);
    expect(page).toMatch(/\}, \[project, reloadTick, refreshCounts\]\);/);
  });
  it.skipIf(!HAS_HEAP_HARNESS)('P1-003 heap harness is handle-safe (no waitForSelector / page.$ ElementHandle leak) [SKIPPED when maintainer heap harness scripts/p1_003-heap-capture.mjs + scripts/p1_003/heap-analyze.mjs are absent — see scripts/p1_004/FIXTURES.md]', () => {
    const heap = read('scripts/p1_003-heap-capture.mjs').replace(/\/\/.*$/gm, '');
    expect(heap).not.toMatch(/\.waitForSelector\s*\(/);
    expect(heap).not.toMatch(/page\.\$\s*\(/);
    expect(heap).not.toMatch(/page\.\$\$\s*\(/);
    expect(heap).toContain('waitForFunction');
    expect(heap).toContain('waitDom');
    expect(heap).toContain('attachedEls');
    // detach-aware snapshot analysis + GC evidence must remain available
    expect(fs.existsSync(path.join(ROOT, 'scripts/p1_003/heap-analyze.mjs'))).toBe(true);
  });
});
