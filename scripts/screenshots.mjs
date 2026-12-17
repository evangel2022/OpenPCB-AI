// SPDX-License-Identifier: Apache-2.0
// Screenshot + UI smoke harness for the OpenPCB AI UI prototype.
//
// Two capture modes:
//   --mode=web   serve `dist/` with `vite preview` on 127.0.0.1:4173 and capture via Playwright (headless Chromium).
//   --mode=tauri connect to a running Tauri WebView2 via CDP (needs the app launched with WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222).
//
// Usage:
//   node scripts/screenshots.mjs            (web mode, default)
//   node scripts/screenshots.mjs --mode=tauri --port=9222
//
// Screenshots are written to artifacts/screenshots/.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? 'true'] : [a, 'true'];
  }),
);
const MODE = args.mode ?? 'web';
// P1-002: optional --out=<dir> / --report-dir=<dir> so re-runs keep the UI-005/P1-001 evidence untouched.
// Defaults are unchanged (artifacts/screenshots + artifacts/smoke-report-<mode>.json).
const OUT_DIR = path.resolve(args.out ?? 'artifacts/screenshots');
const REPORT_DIR = path.resolve(args['report-dir'] ?? 'artifacts');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(REPORT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1600x900', width: 1600, height: 900 },
  { name: '1366x768', width: 1366, height: 768 },
];

const report = { mode: MODE, startedAt: new Date().toISOString(), consoleErrors: [], pageErrors: [], shots: [], checks: [] };

function recordCheck(name, ok, detail) {
  report.checks.push({ name, ok: !!ok, detail: detail ?? '' });
  console.log(`[check] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function launchBrowser() {
  if (MODE === 'tauri') {
    const port = Number(args.port ?? 9222);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const ctx = browser.contexts()[0];
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    return { browser, page, close: async () => { await browser.close(); } };
  }
  // web mode: use system Chrome/Edge via channel (no browser download needed)
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  }
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await ctx.newPage();
  return { browser, page, ctx, close: async () => { await browser.close(); } };
}

async function startPreviewServer() {
  if (MODE === 'tauri') return null;
  const port = Number(args.port ?? 4317); // dedicated port for this project (4173 is used by another local project)
  // Run vite directly with node (no npx shell wrapper) so killing the child really frees the port.
  const viteBin = path.resolve('node_modules', 'vite', 'bin', 'vite.js');
  const proc = spawn(process.execPath, [viteBin, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
  // wait for OUR server: the page must contain the OpenPCB AI title (a different app may own the port)
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const html = await res.text();
        if (html.includes('OpenPCB AI')) return { proc, url };
      }
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error('vite preview did not start on ' + url);
}

async function openDoc(page, kind, contextId) {
  await page.evaluate(
    ({ kind, contextId }) => {
      const store = window.__openpcbStore;
      if (!store) throw new Error('__openpcbStore not exposed');
      // Close every non-dashboard tab first so the target document always gets a fresh tab within
      // the 8-tab budget (deterministic screenshots; the reuse logic still exists in the app).
      const st = store.getState();
      for (const t of st.ui.tabs) {
        if (t.kind !== 'dashboard') st.closeDocument(t.id);
      }
      const id = store.getState().openDocument(kind, contextId ? { contextId } : undefined);
      store.getState().setActiveTab(id);
      if (kind === 'schematic' && contextId) store.getState().setSchematicPage(contextId);
    },
    { kind, contextId },
  );
  await page.waitForTimeout(350);
}

async function shot(page, name, vpOptional) {
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file });
  const st = fs.statSync(file);
  report.shots.push({ name, file: path.relative(process.cwd(), file), bytes: st.size, viewport: vpOptional });
  console.log(`[shot] ${name}.png (${st.size} bytes)`);
}

/** Open the floating AI assistant panel (global overlay; no document tab is created). */
async function openAi(page) {
  await page.evaluate(() => {
    const store = window.__openpcbStore;
    if (store && !store.getState().ui.aiOpen) store.getState().openAiPanel();
  });
  await page.waitForSelector('[data-testid="ai-floating-panel"]', { timeout: 5000 });
  await page.waitForTimeout(350);
}

async function closeAi(page) {
  await page.evaluate(() => {
    const store = window.__openpcbStore;
    if (store && store.getState().ui.aiOpen) store.getState().closeAiPanel();
  });
  await page.waitForTimeout(200);
}

async function main() {
  let server = null;
  if (MODE === 'web') {
    server = await startPreviewServer();
  } else {
    // tauri mode: assume app already running with remote debugging; skip the server
  }
  const session = await launchBrowser();
  const { page } = session;

  page.on('console', (msg) => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => report.pageErrors.push(String(err)));

  try {
    const url = MODE === 'web' ? server.url : 'about:blank';
    if (MODE === 'web') {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      // UI-004: the app now opens on the Pro View (KiCad WebView), so wait for the shell rather
      // than the dashboard; the harness then resets the demo state and switches to the dashboard.
      await page.waitForSelector('[data-testid="doc-tabs"]', { timeout: 15000 });
    } else {
      // Tauri page is already loaded; reload resets the app state to pristine.
      await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    }
    await page.waitForSelector('[data-testid="app-shell"], [data-testid="statusbar"], [data-testid="doc-tabs"]', { timeout: 15000 });
    await page.waitForTimeout(900);

    // Start every harness run from a clean Demo state (deterministic screenshots/checks).
    // This also clears the desktop demo-state.json so the next run starts fresh.
    await page.evaluate(() => {
      const store = window.__openpcbStore;
      if (store) store.getState().resetDemoState();
    });
    // After a reset the active tab may be the last-opened one; force the dashboard as the hero screen.
    await page.evaluate(() => {
      const store = window.__openpcbStore;
      if (!store) return;
      const st = store.getState();
      const dash = st.ui.tabs.find((t) => t.kind === 'dashboard');
      if (dash) st.setActiveTab(dash.id);
    });
    await page.waitForSelector('[data-testid="dashboard-page"]', { timeout: 15000 });
    await page.waitForTimeout(400);

    recordCheck('dashboard visible', await page.locator('[data-testid="dashboard-page"]').isVisible());
    recordCheck('explorer visible', await page.locator('[data-testid="explorer"]').isVisible());
    recordCheck('runtime marker', (await page.evaluate(() => document.documentElement.dataset.runtime)) !== undefined, await page.evaluate(() => document.documentElement.dataset.runtime));

    // ---------- 1920 x 1080: all major screens ----------
    if (MODE === 'web') {
      await page.setViewportSize(VIEWPORTS[0]);
      await page.waitForTimeout(200);
    } else {
      // Desktop window: report the real inner size (CDP viewport emulation does not resize a native window).
      const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
      console.log(`[info] desktop window inner size: ${vp.w}x${vp.h}`);
      report.desktopViewport = vp;
      // still emulate for the capture width so screenshots are consistent with the design targets
      await page.setViewportSize(VIEWPORTS[0]);
      await page.waitForTimeout(250);
    }

    await shot(page, '01-dashboard');

    // Schematic (page 1) — open via tabs already present
    await page.locator('[data-testid="doc-tab-tab:schematic:sheet:power-input"]').click().catch(() => {});
    await page.waitForTimeout(450);
    await shot(page, '02-schematic-power-input');
    // switch to page 2
    await page.locator('[data-testid="sch-page-sheet:buck-converter"]').click().catch(() => {});
    await page.waitForTimeout(450);
    await shot(page, '03-schematic-buck-converter');

    // PCB editor
    await page.locator('[data-testid="doc-tab-tab:pcb"]').click().catch(() => {});
    await page.waitForTimeout(700);
    await shot(page, '04-pcb-editor');
    // switch dock to nets and highlight a net
    await page.locator('[data-testid="pcb-dock-tab-nets"]').click().catch(() => {});
    await page.locator('[data-testid="pcb-net-net:vout5"]').click().catch(() => {});
    await page.waitForTimeout(350);
    await shot(page, '05-pcb-net-highlight');
    await page.locator('[data-testid="pcb-dock-tab-layers"]').click().catch(() => {});
    await page.waitForTimeout(250);
    await shot(page, '06-pcb-layers');

    // Layer stack
    await openDoc(page, 'layerstack');
    await shot(page, '07-layer-stack');
    // Net classes
    await openDoc(page, 'netclasses');
    await shot(page, '08-net-classes');
    // Design rules
    await openDoc(page, 'rules');
    await shot(page, '09-design-rules');
    // 3D viewer
    await openDoc(page, 'viewer3d');
    await page.waitForTimeout(2200);
    await shot(page, '10-viewer-3d');
    // Professional KiCad WebView read-only view (UI-004): self-hosted SDK + self-authored demo project
    await openDoc(page, 'kicadview');
    await page.waitForSelector('[data-testid="kicadview-view-pcb"]', { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="kicadview-count-parts"]');
      return el && el.textContent && el.textContent.trim() !== '—';
    }, { timeout: 45000 }).catch(() => {});
    await page.waitForTimeout(700);
    const kwParts = (await page.locator('[data-testid="kicadview-count-parts"]').textContent().catch(() => '')).trim();
    recordCheck('pro view (KiCad WebView) parsed demo project', Number(kwParts) > 0, `parts=${kwParts}`);
    await shot(page, '10b-kicad-proview-pcb');
    await page.locator('[data-testid="kicadview-view-3d"]').click().catch(() => {});
    await page.waitForTimeout(2500);
    // the 3D camera settles asynchronously; click Fit so the whole board is framed
    await page.locator('[data-testid="kicadview-fit"]').click().catch(() => {});
    await page.waitForTimeout(3000);
    await shot(page, '10c-kicad-proview-3d');
    await page.locator('[data-testid="kicadview-view-schematic"]').click().catch(() => {});
    await page.waitForTimeout(3500);
    await shot(page, '10d-kicad-proview-sch');
    // Component library
    await openDoc(page, 'library');
    await shot(page, '11-component-library');
    // Footprint showcase (library → footprints tab, QFP-32 selected for a full package view)
    await page.locator('[data-testid="library-tab-footprints"]').click().catch(() => {});
    await page.waitForTimeout(300);
    await page.locator('[data-testid="lib-fp-libfp:fp:qfp32"]').click().catch(() => {});
    await page.waitForTimeout(350);
    await shot(page, '11b-footprints');
    // AI assistant: global floating launcher + panel over the PCB workspace
    await openDoc(page, 'pcb');
    await page.waitForTimeout(500);
    await shot(page, '12a-ai-launcher');
    await openAi(page);
    await shot(page, '12b-ai-assistant');
    await page.locator('[data-testid="ai-float-tab-proposal"]').click().catch(() => {});
    await page.waitForTimeout(300);
    await shot(page, '12c-ai-proposal');
    await closeAi(page);
    // DRC
    await openDoc(page, 'drc');
    await shot(page, '13-drc');
    // ECO
    await openDoc(page, 'eco');
    await shot(page, '14-eco');
    // Reports / BOM
    await openDoc(page, 'reports');
    await shot(page, '15-reports-bom');
    // Standards
    await openDoc(page, 'manifest');
    await shot(page, '16-standards');

    // ---------- responsive viewports ----------
    await openDoc(page, 'pcb');
    for (const vp of VIEWPORTS.slice(1)) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(450);
      await shot(page, `20-pcb-${vp.name}`);
      // dashboard + rules at this size too
      await openDoc(page, 'dashboard');
      await shot(page, `21-dashboard-${vp.name}`);
      await openDoc(page, 'rules');
      await shot(page, `22-rules-${vp.name}`);
    }
    await page.setViewportSize(VIEWPORTS[0]);

    // ---------- behavior smoke checks ----------
    const storeCheck = async (fn) => page.evaluate(fn);
    await openDoc(page, 'pcb');
    // layer toggle
    await page.locator('[data-testid="pcb-dock-tab-layers"]').click();
    const fcuBefore = await storeCheck(() => window.__openpcbStore.getState().data.board.layers.find((l) => l.id === 'F.Cu').visible);
    await page.locator('[data-testid="pcb-layer-vis-F.Cu"]').click();
    const fcuAfter = await storeCheck(() => window.__openpcbStore.getState().data.board.layers.find((l) => l.id === 'F.Cu').visible);
    recordCheck('layer visibility toggle', fcuBefore !== fcuAfter, `${fcuBefore} -> ${fcuAfter}`);

    // zoom buttons
    await page.locator('[data-testid="pcb-zoom-in"]').click();
    const zoom = await storeCheck(() => window.__openpcbStore.getState().ui.pcb.zoom);
    recordCheck('pcb zoom in', zoom > 1, `zoom=${zoom}`);
    await page.locator('[data-testid="pcb-fit-btn"]').click();
    const zoom2 = await storeCheck(() => window.__openpcbStore.getState().ui.pcb.zoom);
    recordCheck('pcb fit resets zoom', zoom2 === 1, `zoom=${zoom2}`);

    // net highlight
    await page.locator('[data-testid="pcb-dock-tab-nets"]').click();
    await page.locator('[data-testid="pcb-net-net:sw"]').click();
    const activeNet = await storeCheck(() => window.__openpcbStore.getState().ui.pcb.activeNetId);
    recordCheck('net highlight', activeNet === 'net:sw', `activeNet=${activeNet}`);

    // undersized viewport: ensure the PCB canvas is still reasonably wide on 1366
    await page.setViewportSize(VIEWPORTS[2]);
    await page.waitForTimeout(500);
    const canvasBox = await page.locator('[data-testid="pcb-canvas"]').boundingBox();
    recordCheck('canvas usable at 1366x768', canvasBox && canvasBox.width >= 600, `width=${canvasBox?.width}`);
    await page.setViewportSize(VIEWPORTS[0]);

    // AI proposal flow (global floating assistant panel, not a document tab)
    await openDoc(page, 'pcb');
    await page.waitForTimeout(300);
    // Floating launcher is present on every workspace
    const launcherVisible = await page.locator('[data-testid="ai-launcher"]').isVisible();
    recordCheck('ai floating launcher visible', launcherVisible);
    // Open the panel via the launcher; no 'ai' document tab should be created
    await page.locator('[data-testid="ai-launcher"]').click();
    await page.waitForSelector('[data-testid="ai-floating-panel"]', { timeout: 4000 });
    const aiTabCount = await storeCheck(() => window.__openpcbStore.getState().ui.tabs.filter((t) => t.kind === 'ai').length);
    recordCheck('ai floating panel opens (no ai doc tab)', (await page.locator('[data-testid="ai-floating-panel"]').isVisible()) && aiTabCount === 0, `aiTabs=${aiTabCount}`);
    await page.locator('[data-testid="ai-float-tab-proposal"]').click();
    await page.waitForTimeout(300);
    const pendingState = await page.locator('[data-testid="ai-proposal-card"]').getAttribute('data-state');
    recordCheck('ai proposal pending shown', pendingState === 'pending', `state=${pendingState}`);
    await page.locator('[data-testid="ai-approve"]').click();
    await page.waitForTimeout(250);
    const afterApprove = await page.locator('[data-testid="ai-proposal-card"]').getAttribute('data-state');
    recordCheck('ai approve → approved', afterApprove === 'approved', `state=${afterApprove}`);
    await page.locator('[data-testid="ai-execute"]').click();
    await page.waitForTimeout(1400);
    const afterExec = await page.locator('[data-testid="ai-proposal-card"]').getAttribute('data-state');
    recordCheck('ai simulated execution → completed', afterExec === 'completed', `state=${afterExec}`);
    // Close button closes the panel; PCB view state is untouched by opening/closing the assistant
    const pcbBeforeClose = await storeCheck(() => ({ layer: window.__openpcbStore.getState().ui.pcb.activeLayer, tab: window.__openpcbStore.getState().ui.activeTabId }));
    await page.locator('[data-testid="ai-float-close"]').click();
    await page.waitForTimeout(200);
    const closed = (await page.locator('[data-testid="ai-floating-panel"]').count()) === 0;
    const pcbAfterClose = await storeCheck(() => ({ layer: window.__openpcbStore.getState().ui.pcb.activeLayer, tab: window.__openpcbStore.getState().ui.activeTabId }));
    recordCheck('ai panel close preserves PCB view', closed && pcbBeforeClose.layer === pcbAfterClose.layer && pcbBeforeClose.tab === pcbAfterClose.tab, `closed=${closed}`);
    // Toggle via launcher twice (open → close); then Escape closes
    await page.locator('[data-testid="ai-launcher"]').click();
    await page.waitForTimeout(200);
    const openedAgain = await page.locator('[data-testid="ai-floating-panel"]').isVisible();
    await page.locator('[data-testid="ai-launcher"]').click();
    await page.waitForTimeout(200);
    const closedAgain = (await page.locator('[data-testid="ai-floating-panel"]').count()) === 0;
    recordCheck('ai launcher toggles panel', openedAgain && closedAgain, `opened=${openedAgain}`);
    await page.locator('[data-testid="ai-launcher"]').click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const closedByEsc = (await page.locator('[data-testid="ai-floating-panel"]').count()) === 0;
    recordCheck('ai Escape closes panel', closedByEsc, `closed=${closedByEsc}`);

    // ECO flow
    await openDoc(page, 'eco');
    await page.locator('[data-testid="eco-generate"]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid="eco-approve"]').click();
    await page.waitForTimeout(250);
    await page.locator('[data-testid="eco-apply"]').click();
    await page.waitForTimeout(350);
    const ecoStatus = await storeCheck(() => window.__openpcbStore.getState().data.eco.status);
    recordCheck('eco workflow applied', ecoStatus === 'applied', `status=${ecoStatus}`);

    // DRC locate flow
    await openDoc(page, 'drc');
    await page.locator('[data-testid="drc-row-drc:7"]').click();
    await page.locator('[data-testid="drc-locate"]').click();
    await page.waitForTimeout(500);
    const activeTab = await storeCheck(() => window.__openpcbStore.getState().ui.activeTabId);
    recordCheck('drc locate switches to PCB', activeTab === 'tab:pcb', `activeTab=${activeTab}`);

    // save state
    await page.locator('[data-testid="toolbar-save"]').click();
    await page.waitForTimeout(800);
    const persisted = await storeCheck(() => window.__openpcbStore.getState().ui.persisted);
    recordCheck('save demo state (persisted)', persisted === true, `persisted=${persisted}`);

    // language toggle
    await page.locator('[data-testid="lang-toggle"]').click();
    await page.waitForTimeout(350);
    const locale = await storeCheck(() => window.__openpcbStore.getState().ui.locale);
    recordCheck('language switch → en', locale === 'en', `locale=${locale}`);
    await page.locator('[data-testid="lang-toggle"]').click();
    await page.waitForTimeout(250);

    // final screenshot: PCB after all interactions
    await openDoc(page, 'pcb');
    await page.waitForTimeout(500);
    await shot(page, '30-final-pcb');

    recordCheck('no console errors', report.consoleErrors.length === 0, report.consoleErrors.slice(0, 3).join(' | '));
    recordCheck('no page errors', report.pageErrors.length === 0, report.pageErrors.slice(0, 3).join(' | '));
  } catch (e) {
    console.error('[fatal]', e);
    report.fatal = String(e && e.stack ? e.stack : e);
    try {
      await shot(page, '99-failure-state');
    } catch {
      /* ignore */
    }
  } finally {
    await session.close();
    if (server) server.proc.kill();
  }

  report.finishedAt = new Date().toISOString();
  report.passedChecks = report.checks.filter((c) => c.ok).length;
  report.failedChecks = report.checks.filter((c) => !c.ok).length;
  fs.writeFileSync(path.join(REPORT_DIR, `smoke-report-${MODE}.json`), JSON.stringify(report, null, 2));
  console.log(`\n[summary] checks passed=${report.passedChecks} failed=${report.failedChecks} shots=${report.shots.length} consoleErrors=${report.consoleErrors.length} pageErrors=${report.pageErrors.length}`);
  if (report.fatal || report.failedChecks > 0) process.exitCode = 1;
}

main();
