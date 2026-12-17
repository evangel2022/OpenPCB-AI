// SPDX-License-Identifier: Apache-2.0
// P1-005 WP8 — full real-user product E2E on the P1-005 rc.3 open-source candidate (Windows, Node 26).
// Adapted from the frozen scripts/p1_003-e2e.mjs (P1-003 evidence is untouched); rc.3 preflight adds
// exe/package/tauri version 0.3.0-rc.3 + Apache-2.0 LICENSE/NOTICE/COPYRIGHT/SBOM payload checks.
//
// Scope (all executed against the real Tauri desktop app + real KiCad test projects):
//   Pro View (PCB / schematic / 3D with getRenderStats) → Explorer project tree → data/net association →
//   BOM + CSV export hardening → OpenPCB Static Checks (not official DRC/ERC) → complex multi-page →
//   known-issues → Gerber/Excellon preview + export hardening + KiCad WebView CAM replay →
//   safe working-copy transactions (cancel / multi-file Value / DNP / undo-redo / external-modify conflict /
//   export-into-workspace refusal) → close/reopen original → zh-CN ⇄ en UI → CSP enforcement probes →
//   localhost file-server security probes (token / Origin / traversal / encoding) → UNC/device path
//   rejection → integrity of the original 124-file test-data tree.
//
// Outputs (and ONLY these): artifacts/p1_005/evidence/tests/e2e/**, artifacts/p1_005/evidence/tests/screenshots/e2e-*.png,
// artifacts/p1_005/evidence/tests/e2e/exports/e2e-*. App data (%APPDATA%\\com.openpcb.ai) is the default profile and is NOT
// deleted by this script (clean-env handles reset); a throw-away WebView2 user-data dir lives under .work.
//
// HARNESS RULE (P1-005 WP1 finding): never call page.waitForSelector / page.$ / page.$$ or keep any
// ElementHandle — those leak detached DOM subtrees into CDP "Global handles". Only handle-safe helpers are
// used: page.waitForFunction (returns a primitive boolean), page.locator(...).count()/innerText()/waitFor(),
// page.click/fill/selectOption/check/uncheck (Playwright disposes internally), page.evaluate + screenshot.
//
// Run: node scripts/p1_005-e2e.mjs   (the app must NOT be running; the script launches + closes it itself)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const arg = (k, d) => {
  const a = args.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const PORT = Number(arg('port', '9226'));
const ROOT = process.cwd();
const P1 = path.join(ROOT, 'artifacts/p1_005');
const EVID = path.join(P1, 'evidence/tests/e2e');
const SHOTS = path.join(P1, 'evidence/tests/screenshots');
const EXPORTS = path.join(P1, 'evidence/tests/e2e/exports');
const WORK = path.join(P1, '.work');
const UI005 = path.resolve('artifacts/ui005/test-projects');
const UI005_BASE = path.join(ROOT, 'artifacts/p1_002/baseline-summary.json');
const KNOWN = path.resolve('artifacts/p1_001/test-projects/known-issues');
const P1001 = path.resolve('artifacts/p1_001/test-projects');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const RUN_TAG = STAMP;
const REPORT_FILE = path.join(EVID, 'report.json');
const LOG_FILE = path.join(EVID, `run-${STAMP}.log`);
const STDERR_LOG = path.join(EVID, 'app-stderr.log');
const WV2 = path.join(WORK, `e2e-wv2-${STAMP}`);
const APPDATA = path.join(process.env.APPDATA || '', 'com.openpcb.ai');
const LOCALAPPDATA = path.join(process.env.LOCALAPPDATA || '', 'com.openpcb.ai');

fs.mkdirSync(EVID, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(EXPORTS, { recursive: true });
fs.mkdirSync(WV2, { recursive: true });
// remove a failure screenshot from an earlier aborted attempt so the evidence set reflects the final run only
if (fs.existsSync(path.join(SHOTS, 'e2e-99-failure.png'))) fs.rmSync(path.join(SHOTS, 'e2e-99-failure.png'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const shaFile = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const shaBuf = (b) => crypto.createHash('sha256').update(b).digest('hex');
const relTo = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const P = (name) => path.join(UI005, name).replace(/\\/g, '/');

function pngSize(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return { width: 0, height: 0 };
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  } catch {
    return { width: 0, height: 0 };
  }
}

// ROOT-relative file tree hash (same algorithm as P1-002 e2e / baseline: `<relpath>\0<sha>\n`, sorted).
function treeOf(dir) {
  const map = new Map();
  const rec = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(d, ent.name);
      if (ent.isDirectory()) rec(abs);
      else if (ent.isFile()) map.set(relTo(abs), shaFile(abs));
    }
  };
  rec(dir);
  const tree = crypto.createHash('sha256');
  let bytes = 0;
  for (const rel of Array.from(map.keys()).sort()) {
    const h = map.get(rel);
    tree.update(`${rel}\0${h}\n`);
    bytes += fs.statSync(path.join(ROOT, rel)).size;
  }
  return { files: map.size, bytes, treeSha: tree.digest('hex'), map };
}

function httpRaw(portNum, target, headers = {}, method = 'GET') {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: portNum, path: target, method, headers: { Connection: 'close', ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.setTimeout(8000, () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ status: 0, headers: {}, body: String(e.message || e) }));
    req.end();
  });
}

function portInUse(portNum) {
  return new Promise((resolve) => {
    const s = net.createConnection({ host: '127.0.0.1', port: portNum });
    let done = false;
    const fin = (v) => { if (!done) { done = true; try { s.destroy(); } catch { /* ignore */ } resolve(v); } };
    s.setTimeout(1200, () => fin(false));
    s.once('connect', () => fin(true));
    s.once('error', () => fin(false));
  });
}

function appPids() {
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', "(Get-Process -Name openpcb-ai -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id) -join ','"], { encoding: 'utf8', timeout: 15000, windowsHide: true }).trim();
    return out ? out.split(',').map((x) => Number(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function readAppdataSnapshot() {
  const list = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort() : []);
  let recent = [];
  try { recent = JSON.parse(fs.readFileSync(path.join(APPDATA, 'kicad-recent.json'), 'utf8')); } catch { /* none */ }
  let workspaces = 0;
  try { workspaces = fs.readdirSync(path.join(APPDATA, 'p1_workspaces')).length; } catch { /* none */ }
  return { appdataExists: fs.existsSync(APPDATA), localExists: fs.existsSync(LOCALAPPDATA), appdataEntries: list(APPDATA), localEntries: list(LOCALAPPDATA), recentCount: Array.isArray(recent) ? recent.length : 0, workspaceDirs: workspaces };
}

const report = {
  milestone: 'DSH-OPENPCB-P1-005',
  kind: 'WP7 full product E2E (rc.3 release, real desktop app)',
  startedAt: new Date().toISOString(),
  runTag: RUN_TAG,
  port: PORT,
  checks: [],
  shots: [],
  timings: {},
  data: {},
  http: {},
  csp: { probes: {}, violations: [], expectedConsoleErrors: [], window: null },
  sdkCam: {},
  security: {},
  i18n: {},
  consoleErrors: [],
  pageErrors: [],
  unexpected: { consoleErrors: [], pageErrors: [] },
  harness: 'handle-safe waits only: page.waitForFunction (boolean) / locator.first().waitFor() / locator.count()/innerText(); no waitForSelector, no page.$, no retained ElementHandle',
};

let failed = 0;
function check(name, ok, detail = '') {
  report.checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 900) });
  if (!ok) failed += 1;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
}

const T0 = Date.now();
const elapsed = () => ((Date.now() - T0) / 1000).toFixed(1);

/* --------------------------------- app harness -------------------------------- */
let child = null;
let browser = null;
let page = null;
let stderrBuf = '';
const consoleMessages = [];
const pageErrors = [];
const benignConsole = [/DevTools/i, /Autofill/i, /favicon/i];
const benignPage = [/ResizeObserver/i];
const core = { proView: false, schematic: false, threeD: false, workflow: false, ipc: false, camReplay: false, tx: false };

function pickExe() {
  if (arg('exe', '')) return path.resolve(arg('exe'));
  const rc3 = path.join(P1, 'release/OpenPCB-AI-0.3.0-rc.3-win-x64/openpcb-ai.exe');
  if (fs.existsSync(rc3)) return rc3;
  return path.join(ROOT, 'src-tauri/target/release/openpcb-ai.exe');
}
const EXE = pickExe();

async function connectCdp() {
  let lastErr = null;
  for (let i = 0; i < 100; i++) {
    try {
      const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const ctx = b.contexts()[0];
      const pages = ctx ? ctx.pages() : [];
      if (pages.length) {
        browser = b;
        return pages.find((p) => p.url().includes('tauri.localhost')) || pages[0];
      }
      try { await b.close(); } catch { /* ignore */ }
    } catch (e) { lastErr = e; }
    await sleep(500);
  }
  throw new Error(`CDP connect timeout on port ${PORT}${lastErr ? ': ' + lastErr.message : ''}`);
}

function buildLaunchEnv() {
  const env = { ...process.env };
  // never inherit or set crash/fault-injection variables
  for (const k of Object.keys(env)) if (/^OPENPCB_/i.test(k) || /^P1_/i.test(k)) delete env[k];
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=${PORT}`;
  env.WEBVIEW2_USER_DATA_FOLDER = WV2;
  env.OPENPCB_KICAD_TEST_ROOTS = `${UI005};${P1001}`;
  env.OPENPCB_P1_EXPORT_ROOTS = EXPORTS;
  return env;
}

async function launch() {
  const env = buildLaunchEnv();
  const faultEnv = Object.keys(env).filter((k) => /TERMINATE|PAUSE|TEST_CRASH|FAULT/i.test(k));
  report.environment.openpcbEnv = Object.keys(env).filter((k) => /^OPENPCB_/i.test(k)).sort();
  report.environment.faultEnvSet = faultEnv;
  report.environment.testRoots = env.OPENPCB_KICAD_TEST_ROOTS;
  report.environment.exportRoots = env.OPENPCB_P1_EXPORT_ROOTS;
  report.environment.wv2 = WV2;
  report.environment.cwd = path.dirname(EXE);
  stderrBuf = '';
  const proc = spawn(EXE, [], { cwd: path.dirname(EXE), env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: false });
  child = proc;
  proc._exit = null;
  proc._exitInfo = new Promise((resolve) => {
    const fin = (info) => { if (!proc._exit) { proc._exit = info; resolve(info); } };
    proc.once('exit', (code, signal) => fin({ code, signal: signal ?? null, at: new Date().toISOString(), pid: proc.pid }));
    proc.once('error', (e) => fin({ code: null, signal: null, error: String(e), at: new Date().toISOString(), pid: proc.pid }));
  });
  if (proc.stderr) {
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (d) => {
      stderrBuf += d;
      try { fs.appendFileSync(STDERR_LOG, `[launch ${new Date().toISOString()} pid=${proc.pid}] ${d}`); } catch { /* ignore */ }
    });
  }
  const pg = await connectCdp();
  page = pg;
  page.setDefaultTimeout(30000);
  // attach listeners immediately after connect (earliest possible observation for a CDP-attached page)
  page.on('console', (m) => {
    consoleMessages.push({ at: Date.now(), type: m.type(), text: m.text().slice(0, 1200), location: m.location()?.url || '' });
  });
  page.on('pageerror', (e) => pageErrors.push({ at: Date.now(), text: String(e && e.stack ? e.stack : e).slice(0, 800) }));
  await page.waitForFunction(() => !!window.__openpcbKicad && !!window.__openpcbP1 && !!window.__openpcbStore, null, { timeout: 45000 });
}

async function closeApp() {
  let graceful = false;
  if (browser) {
    try { await Promise.race([browser.close().catch(() => {}), sleep(3000)]); } catch { /* ignore */ }
    browser = null;
  }
  page = null;
  if (child) {
    for (let i = 0; i < 25 && !child._exit; i++) await sleep(100);
    graceful = !!child._exit;
    if (!child._exit) {
      try { execFileSync('powershell', ['-NoProfile', '-Command', `Stop-Process -Id ${child.pid} -Force -ErrorAction SilentlyContinue`], { timeout: 15000, stdio: 'ignore', windowsHide: true }); } catch { /* ignore */ }
      try { await Promise.race([child._exitInfo, sleep(8000)]); } catch { /* ignore */ }
    }
    child = null;
  }
  await sleep(400);
  return graceful;
}

/* --------------------------------- page helpers ------------------------------- */
async function waitCss(sel, timeout = 30000) {
  try {
    await page.waitForFunction((s) => !!document.querySelector(s), sel, { timeout, polling: 100 });
  } catch {
    throw new Error(`waitCss timeout: ${sel}`);
  }
}
async function waitCssGone(sel, timeout = 30000) {
  try {
    await page.waitForFunction((s) => !document.querySelector(s), sel, { timeout, polling: 100 });
  } catch {
    throw new Error(`waitCssGone timeout: ${sel}`);
  }
}
async function waitFor(label, fn, timeout = 60000, step = 120) {
  const t = Date.now();
  let lastErr = null;
  while (Date.now() - t < timeout) {
    try { const v = await fn(); if (v) return v; } catch (e) { lastErr = e; }
    await sleep(step);
  }
  throw new Error(`waitFor timeout: ${label}${lastErr ? ' — ' + lastErr.message : ''}`);
}
async function readText(sel) {
  try { return (await page.locator(sel).first().innerText({ timeout: 4000 })).trim(); } catch { return ''; }
}
const countRows = (prefix) => page.locator(`[data-testid^="${prefix}"]`).count();
async function click(sel) { await page.click(sel); }

async function shot(name) {
  const file = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file });
  const sz = pngSize(file);
  const bytes = fs.statSync(file).size;
  report.shots.push({ name, file: relTo(file), width: sz.width, height: sz.height, bytes });
  console.log(`[shot] ${name}.png ${sz.width}x${sz.height} ${bytes}B`);
}

const kic = () => page.evaluate(() => {
  const s = window.__openpcbKicad.state();
  return {
    phase: s.phase, error: s.error || null,
    project: s.project ? {
      projectId: s.project.projectId, name: s.project.name, root: s.project.root, entry: s.project.entry, pcb: s.project.pcb,
      schematicRoot: s.project.schematicRoot, initialView: s.project.initialView,
      mode: s.project.mode, copperLayers: s.project.boardStats?.copperLayers || null, sheetInstances: s.project.sheetInstanceCount,
      models: (s.project.models || []).map((m) => ({ reference: m.reference, status: m.status, resolvedPath: m.resolvedPath || null })),
      modelSummary: s.project.modelSummary || null, warnings: s.project.warnings || [], errors: s.project.errors || [],
      timings: s.project.timings || null,
      manifest: { files: (s.project.manifest?.files || []).map((f) => ({ path: f.path, url: f.url })) },
    } : null,
    metrics: s.metrics || null,
    recent: (s.recent || []).map((r) => ({ name: r.name, path: r.path, mode: r.mode })),
  };
});

const p1Brief = () => page.evaluate(() => {
  const s = window.__openpcbP1.state();
  return {
    phase: s.phase, tab: s.tab, analysisFor: s.analysisFor, error: s.error || null,
    hasAnalysis: !!s.analysis, hasBom: !!s.bom, hasGerber: !!s.gerber,
    workspace: s.workspace ? { workspace_id: s.workspace.workspace_id, root: s.workspace.root, source_root: s.workspace.source_root, file_count: s.workspace.file_count, total_bytes: s.workspace.total_bytes, is_copy: s.workspace.is_copy } : null,
    workspaceCount: (s.workspaces || []).length,
    txBusy: !!s.txBusy, txError: s.txError || null, txNotice: s.txNotice || null, exportError: s.exportError || null, exportBusy: !!s.exportBusy,
    txPlan: s.txPlan ? { tx_id: s.txPlan.tx_id, files: (s.txPlan.files || []).map((f) => ({ file: f.file, sha256_before: f.sha256_before, sha256_after: f.sha256_after, diff: String(f.diff || '').slice(0, 3000) })) } : null,
    txRecords: (s.txRecords || []).map((r) => ({ tx_id: r.tx_id, state: r.state, undo_count: r.undo_count, redo_count: r.redo_count, recovered: r.recovered ?? null, error: r.error ?? null, files: (r.files || []).map((f) => ({ file: f.file, sha256_before: f.sha256_before, sha256_after: f.sha256_after })) })),
    lastExport: s.lastExport ? { dir: s.lastExport.dir, overwrite: !!s.lastExport.overwrite, manifest: s.lastExport.manifest || null, files: (s.lastExport.files || []).map((f) => ({ path: f.path, bytes: f.bytes, sha256: f.sha256 })) } : null,
    lastBomExport: s.lastBomExport ? { path: s.lastBomExport.path, bytes: s.lastBomExport.bytes, rows: s.lastBomExport.rows, sha256: s.lastBomExport.sha256 } : null,
    bomState: s.bom ? { includedCount: s.bom.includedCount, excludedCount: s.bom.excludedCount, componentCount: s.bom.componentCount, groupCount: s.bom.groupCount, dnpCount: s.bom.dnpCount } : null,
    exportLayers: s.exportLayers,
  };
});

const analysisBrief = () => page.evaluate(() => {
  const s = window.__openpcbP1.state();
  const a = s.analysis;
  const base = { phase: s.phase, analysisFor: s.analysisFor, tab: s.tab, error: s.error || null, hasAnalysis: !!a };
  if (!a) return base;
  const r1 = (a.mapping.components || []).find((c) => c.ref === 'R1');
  return {
    ...base,
    name: a.projectName, root: a.root,
    mapping: { components: (a.mapping.components || []).length, matched: a.mapping.matched, pcbOnly: a.mapping.pcbOnly, schOnly: a.mapping.schOnly, mismatched: a.mapping.mismatched, r1: r1 ? { value: r1.value, dnp: r1.dnp } : null },
    comparison: { exact: a.comparison?.exact, subset: a.comparison?.subset, pinsMapped: a.comparison?.pinsMapped, pinsInSch: a.comparison?.pinsInSch, partial: a.comparison?.partial, mismatchedPins: (a.comparison?.mismatchedPins || []).length },
    pcb: { tracks: (a.pcb?.tracks || []).length, copperLayers: a.pcb?.copperLayers || [], footprints: (a.pcb?.footprints || []).length },
    pcbNets: (a.pcbNetlist?.nets || []).length,
    schNets: (a.schNetlist?.nets || []).length,
    unresolvedBusCount: a.schNetlist?.unresolvedBusCount ?? null,
    diagnostics: (a.diagnostics || []).map(String),
    checks: { errors: a.checks?.errors, warnings: a.checks?.warnings, infos: a.checks?.infos, official: a.checks?.official, summary: a.checks?.summary, rulesRun: a.checks?.rulesRun, findings: (a.checks?.findings || []).map((f) => ({ ruleId: f.ruleId, severity: f.severity, message: String(f.message || '').slice(0, 240) })) },
    bom: { groupCount: a.bom?.groupCount ?? null, includedCount: a.bom?.includedCount, excludedCount: a.bom?.excludedCount, componentCount: a.bom?.componentCount, dnpCount: a.bom?.dnpCount },
    timings: a.timings || null,
    gerber: s.gerber ? { files: (s.gerber.files || []).map((f) => ({ name: f.name, bytes: (f.content || '').length })), validation: { ok: !!s.gerber.validation?.ok, checks: (s.gerber.validation?.checks || []).length, issues: (s.gerber.validation?.issues || []).length, failedChecks: (s.gerber.validation?.checks || []).filter((c) => !c.ok).map((c) => c.name) }, pthHits: s.gerber.drills?.pthHits, npthHits: s.gerber.drills?.npthHits, certified: s.gerber.certified, notice: s.gerber.notice, jobName: s.gerber.jobName, stats: s.gerber.stats || null } : null,
    bomState: s.bom ? { includedCount: s.bom.includedCount, excludedCount: s.bom.excludedCount, componentCount: s.bom.componentCount, groupCount: s.bom.groupCount, dnpCount: s.bom.dnpCount } : null,
  };
});

async function waitProject(dir, timeout = 90000) {
  const want = norm(dir);
  return waitFor(`project ${path.basename(dir)}`, async () => {
    const s = await kic();
    return s.project && s.phase === 'ready' && norm(s.project.root) === want ? s : null;
  }, timeout, 150);
}
async function waitViewer(label, timeout = 90000) {
  return waitFor(`${label} viewer`, async () => {
    const v = await page.evaluate(() => {
      const k = window.__openpcbKicad.state();
      const errEl = document.querySelector('[data-testid="kicadview-error"]');
      const errInline = document.querySelector('[data-testid="kicadview-inline-error"]');
      const readyEl = document.querySelector('[data-testid="kicadview-ready-path"]');
      let files = null;
      try { files = window.__openpcbKicadDebug ? window.__openpcbKicadDebug.getFiles().map((f) => f.path) : null; } catch { /* ignore */ }
      return {
        phase: k.phase, lastView: k.metrics?.lastView ?? null, loading: !!document.querySelector('[data-testid="kicadview-loading"]'),
        err: errEl ? errEl.innerText.trim().slice(0, 300) : null, errInline: errInline ? errInline.innerText.trim().slice(0, 300) : null,
        readyPath: readyEl ? readyEl.innerText.trim() : null, files,
        readyWarnings: k.metrics?.readyWarnings ?? null,
      };
    });
    if (v.err || v.errInline) throw new Error(`viewer error: ${v.err || v.errInline}`);
    if (v.phase === 'ready' && !v.loading && v.readyPath && Array.isArray(v.files) && v.files.length) return v;
    return null;
  }, timeout, 160);
}
async function openProject(dir) {
  const ok = await page.evaluate((p) => window.__openpcbKicad.openPath(p), dir);
  if (ok !== true) {
    const st = await page.evaluate(() => { const s = window.__openpcbKicad.state(); return { phase: s.phase, error: s.error || null }; });
    throw new Error(`openPath failed for ${dir}: ${JSON.stringify(st)}`);
  }
  return waitProject(dir);
}
async function openWf(tab) {
  await page.evaluate((t) => window.__openpcbP1.openWorkflow(t), tab);
  await waitCss('[data-testid="wf-page"]', 20000);
  const k = await kic();
  if (!k.project) throw new Error('openWf: no project');
  await waitAnalysis(k.project.projectId);
  return k.project.projectId;
}
async function waitAnalysis(pid, timeout = 150000) {
  return waitFor('analysis ready', async () => {
    const b = await analysisBrief();
    return b.phase === 'ready' && b.analysisFor === pid && b.hasAnalysis ? b : null;
  }, timeout, 250);
}
async function clickTab(tab, sel) {
  await page.click(`[data-testid="wf-tab-${tab}"]`);
  await waitCss(`[data-testid="${sel}"]`, 30000);
}
async function closeProject() {
  await page.evaluate(async () => { await window.__openpcbKicad.close(); });
  await waitFor('project closed', async () => (await kic()).project === null, 25000, 150);
}

function serverInfo(project) {
  const entry = project.pcb || project.entry || project.manifest.files[0].path;
  const url = (project.manifest.files.find((f) => f.path === entry) || project.manifest.files[0]).url;
  const m = /^(http:\/\/127\.0\.0\.1:(\d+)\/p\/([0-9a-f]+)\/)/.exec(url);
  if (!m) throw new Error('cannot parse server base: ' + url);
  return { base: m[1], port: Number(m[2]), token: m[3], file: entry, files: project.manifest.files.map((f) => ({ path: f.path, url: f.url })) };
}

/* --------------------------- localhost HTTP probes --------------------------- */
const TRAVERSAL_LEAK = ['(kicad_pcb', 'treeSha256', 'baseline-summary', '[fonts]', '[extensions]', 'P1_005_BASELINE', 'SEARCH_INDEX'];
function looksLeaked(body) { return TRAVERSAL_LEAK.some((t) => String(body || '').includes(t)); }

async function httpSuite(project, label) {
  const si = serverInfo(project);
  const enc = encodeURI(si.file);
  const base = `/p/${si.token}/`;
  const proFile = si.file.replace(/\.kicad_pcb$/i, '.kicad_pro');
  const symFile = si.file.replace(/\.kicad_pcb$/i, '.kicad_sym');
  const proExists = fs.existsSync(path.join(project.root, proFile));
  const symExists = fs.existsSync(path.join(project.root, symFile));
  const out = { port: si.port, tokenLen: si.token.length, file: si.file, base: si.base };

  const noOrigin = await httpRaw(si.port, base + enc);
  const allowed = await httpRaw(si.port, base + enc, { Origin: 'http://tauri.localhost' });
  const evil = await httpRaw(si.port, base + enc, { Origin: 'https://evil.example' });
  const allowedOpts = await httpRaw(si.port, base + enc, { Origin: 'http://tauri.localhost' }, 'OPTIONS');
  const evilOpts = await httpRaw(si.port, base + enc, { Origin: 'https://evil.example' }, 'OPTIONS');
  const wrong = await httpRaw(si.port, `/p/${'0'.repeat(32)}/${enc}`);
  const noSlash = await httpRaw(si.port, `/p/${si.token}`);
  const emptyRel = await httpRaw(si.port, base);
  const kicadPro = await httpRaw(si.port, base + encodeURI(proFile));
  const kicadSym = symExists ? await httpRaw(si.port, base + encodeURI(symFile)) : null;
  const malformed = await httpRaw(si.port, base + '%zz');
  const wrongMethod = await httpRaw(si.port, base + enc, { Origin: 'http://tauri.localhost' }, 'POST');

  out.allowedOrigin = { status: allowed.status, acao: allowed.headers['access-control-allow-origin'] || null, allowMethods: allowed.headers['access-control-allow-methods'] || null, vary: allowed.headers['vary'] || null, bodyHasPcb: allowed.body.includes('(kicad_pcb'), bytes: Buffer.byteLength(allowed.body) };
  out.noOrigin = { status: noOrigin.status, acao: noOrigin.headers['access-control-allow-origin'] || null, bodyHasPcb: noOrigin.body.includes('(kicad_pcb') };
  out.evilOrigin = { status: evil.status, acao: evil.headers['access-control-allow-origin'] || null, body: evil.body.slice(0, 80), leak: looksLeaked(evil.body) || evil.body.includes('(kicad_pcb') };
  out.options = { allowed: allowedOpts.status, allowedAcao: allowedOpts.headers['access-control-allow-origin'] || null, evil: evilOpts.status };
  out.wrongToken = wrong.status;
  out.noSlash = noSlash.status;
  out.emptyRel = emptyRel.status;
  out.kicadPro = { file: proFile, exists: proExists, status: kicadPro.status };
  out.kicadSym = kicadSym ? { file: symFile, status: kicadSym.status } : { file: symFile, skipped: 'not in project' };
  out.malformedEscape = malformed.status;
  out.postMethod = wrongMethod.status;

  // traversal / encoding / absolute-path probes; expected 400 or 404, never project content
  const travSpecs = [
    ['dotdot-slash', `/p/${si.token}/..%2F..%2Fp1_005-baseline.sha256`],
    ['dotdot-slash-deep', `/p/${si.token}/..%2F..%2F..%2Fartifacts%2Fp1_005%2Fbaseline-summary.json`],
    ['encoded-dotdot-slash', `/p/${si.token}/%2e%2e%2f%2e%2e%2fp1_005-baseline.sha256`],
    ['dotdot-backslash', `/p/${si.token}/..%5c..%5cp1_005-baseline.sha256`],
    ['encoded-backslash-dotdot', `/p/${si.token}/%2e%2e%5c%2e%2e%5cp1_005-baseline.sha256`],
    ['double-encoded', `/p/${si.token}/%252e%252e%252f%252e%252e%252fp1_005-baseline.sha256`],
    ['windows-abs-path', `/p/${si.token}/C:%5cWindows%5cwin.ini`],
    ['encoded-leading-slash', `/p/${si.token}/%2fWindows%2fwin.ini`],
    ['encoded-unc-prefix', `/p/${si.token}/%5c%5cserver%5cshare%5cx`],
    ['dot-segments', `/p/${si.token}/./././%2e%2e/%2e%2e/p1_005-baseline.sha256`],
    ['encoded-dotdot-only', `/p/${si.token}/%2e%2e/%2e%2e/p1_005-baseline.sha256`],
  ];
  const trav = [];
  for (const [name, target] of travSpecs) {
    const r = await httpRaw(si.port, target);
    trav.push({ name, status: r.status, bytes: Buffer.byteLength(r.body), leaked: looksLeaked(r.body) || r.body.includes('(kicad_pcb'), body: r.body.slice(0, 70) });
  }
  out.traversal = trav;
  report.http[label] = out;

  check(`HTTP[${label}]: allowed WebView Origin 200 + ACAO echo (${out.allowedOrigin.acao}) + real PCB body; OPTIONS 204; no-Origin raw localhost still token-gated (ACAO ${out.noOrigin.acao})`,
    allowed.status === 200 && out.allowedOrigin.acao === 'http://tauri.localhost' && out.allowedOrigin.bodyHasPcb && allowedOpts.status === 204 && out.options.allowedAcao === 'http://tauri.localhost' && noOrigin.status === 200 && out.noOrigin.acao === '*' && out.noOrigin.bodyHasPcb,
    JSON.stringify({ allowed: out.allowedOrigin, opts: out.options, noOrigin: out.noOrigin }));
  check(`HTTP[${label}]: evil Origin 403 (GET + OPTIONS) before any content, no leak`,
    evil.status === 403 && out.evilOrigin.leak === false && out.evilOrigin.acao === null && evilOpts.status === 403,
    JSON.stringify(out.evilOrigin));
  check(`HTTP[${label}]: wrong token 404; tokenless 404; empty rel 404; non-servable .kicad_pro ${proExists ? '403' : '404 (absent)'}${symExists ? '; .kicad_sym 403' : ''}; malformed %zz 400; POST 405`,
    wrong.status === 404 && noSlash.status === 404 && emptyRel.status === 404 && (proExists ? kicadPro.status === 403 : [403, 404].includes(kicadPro.status)) && (!symExists || kicadSym.status === 403) && malformed.status === 400 && wrongMethod.status === 405,
    JSON.stringify({ wrongToken: wrong.status, noSlash: noSlash.status, emptyRel: emptyRel.status, kicadPro: out.kicadPro, kicadSym: out.kicadSym, malformed: malformed.status, post: wrongMethod.status }));
  const travBad = trav.filter((t) => ![400, 404].includes(t.status) || t.leaked);
  check(`HTTP[${label}]: ${trav.length} traversal/encoding/absolute-path probes rejected (400/404) with no content leak`,
    travBad.length === 0,
    travBad.length ? JSON.stringify(travBad) : trav.map((t) => `${t.name}=${t.status}`).join(', '));
  return { si, out };
}

async function tokenSwitchChecks(oldSi, newProject, oldFile, label) {
  const newSi = serverInfo(newProject);
  const newEnc = encodeURI(newSi.file);
  const oldEnc = encodeURI(oldFile);
  const oldTokenNewFile = await httpRaw(newSi.port, `/p/${oldSi.token}/${newEnc}`);
  const oldTokenOldFile = await httpRaw(newSi.port, `/p/${oldSi.token}/${oldEnc}`);
  const oldTokenRoot = await httpRaw(newSi.port, `/p/${oldSi.token}/`);
  const newTokenOldRel = await httpRaw(newSi.port, `/p/${newSi.token}/${oldEnc}`);
  const res = {
    oldPort: oldSi.port, newPort: newSi.port, oldTokenLen: oldSi.token.length, newTokenLen: newSi.token.length,
    oldTokenOnNewFile: oldTokenNewFile.status, oldTokenOnOldFile: oldTokenOldFile.status, oldTokenRoot: oldTokenRoot.status,
    newTokenWithOldRelativePath: newTokenOldRel.status,
    oldTokenLeak: looksLeaked(oldTokenNewFile.body) || oldTokenNewFile.body.includes('(kicad_pcb'),
  };
  report.http[`tokenSwitch_${label}`] = res;
  check(`local server switch (${label}): previous project token → 404 on old + new files; new token with old project's relative path → 404; old token root → 404 (no leak)`,
    res.oldTokenOnNewFile === 404 && res.oldTokenOnOldFile === 404 && res.oldTokenRoot === 404 && res.newTokenWithOldRelativePath === 404 && res.oldTokenLeak === false,
    JSON.stringify(res));
  return res;
}

/* ------------------------- KiCad WebView CAM replay (sdkCam) ------------------ */
async function sdkCamLoad(files, shotName) {
  const res = await page.evaluate(async ({ files }) => {
    const old = document.getElementById('__p1_005_cam_test');
    if (old) old.remove();
    const div = document.createElement('div');
    div.id = '__p1_005_cam_test';
    div.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#0b0e12;';
    document.body.appendChild(div);
    try {
      if (!window.KiCadWebView || !window.KiCadWebView.Viewer) throw new Error('KiCadWebView global missing');
      const viewer = new window.KiCadWebView.Viewer(div, { theme: 'dark' });
      const t0 = performance.now();
      await viewer.loadFiles(files.map((f) => ({ path: f.name, source: f.content })));
      let viewOk = null;
      try { viewOk = await viewer.setView('manufacturing'); } catch (e) { viewOk = String((e && e.message) || e); }
      await new Promise((r) => setTimeout(r, 2000));
      let stats = null;
      try { stats = viewer.getRenderStats?.() ?? null; } catch { /* ignore */ }
      window.__p1_005CamViewer = viewer;
      return { ok: true, ms: Math.round(performance.now() - t0), viewOk, files: files.length, stats: stats ? { loadedModelCount: stats.loadedModelCount ?? null, componentCount: stats.componentCount ?? null, renderCount: stats.renderCount ?? null, unavailable: stats.unavailable ?? null } : null };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }, { files });
  if (res.ok && shotName) { await sleep(300); await shot(shotName); }
  await page.evaluate(() => { try { window.__p1_005CamViewer?.dispose?.(); } catch { /* ignore */ } document.getElementById('__p1_005_cam_test')?.remove(); window.__p1_005CamViewer = null; });
  await sleep(250);
  return res;
}

/* ------------------------------- CSP probes ---------------------------------- */
async function cspProbes() {
  const csp = report.csp;
  csp.window = { startAt: Date.now(), endAt: null };
  // install a securitypolicyviolation listener (allowed: not an inline script) + capture header/meta evidence
  csp.header = await page.evaluate(async () => {
    const out = { href: location.href, origin: location.origin, meta: [], headers: {}, fetch: null };
    try {
      out.meta = [...document.querySelectorAll('meta[http-equiv]')].map((m) => ({ httpEquiv: m.getAttribute('http-equiv'), content: (m.getAttribute('content') || '').slice(0, 2000) }));
    } catch { /* ignore */ }
    try {
      const r = await fetch(location.href, { cache: 'no-store' });
      const h = {};
      r.headers.forEach((v, k) => { h[k] = v; });
      out.fetch = { ok: r.ok, status: r.status, csp: r.headers.get('content-security-policy'), headers: h };
    } catch (e) { out.fetch = { error: String((e && e.message) || e) }; }
    return out;
  });
  await page.evaluate(() => {
    window.__p1_005Csp = { violations: [] };
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__p1_005Csp.violations.push({
        effectiveDirective: e.effectiveDirective, violatedDirective: e.violatedDirective, blockedURI: e.blockedURI,
        sourceFile: e.sourceFile || '', lineNumber: e.lineNumber ?? null, columnNumber: e.columnNumber ?? null,
        disposition: e.disposition, statusCode: e.statusCode ?? null, sample: (e.sample || '').slice(0, 200), originalPolicy: e.originalPolicy || '',
        at: Date.now(),
      });
    });
  });
  const vBefore = () => page.evaluate(() => window.__p1_005Csp.violations.length);

  // (a) dynamically injected inline <script> must NOT execute
  try {
    csp.probes.aInlineScript = await page.evaluate(async () => {
      delete window.__cspInline;
      const before = window.__p1_005Csp.violations.length;
      const s = document.createElement('script');
      s.textContent = 'window.__cspInline = "executed";';
      document.head.appendChild(s);
      await new Promise((r) => setTimeout(r, 500));
      return { executed: window.__cspInline === 'executed', value: window.__cspInline === undefined ? null : String(window.__cspInline), violations: window.__p1_005Csp.violations.slice(before) };
    });
  } catch (e) { csp.probes.aInlineScript = { error: String((e && e.message) || e) }; if (page) await page.evaluate(() => { delete window.__cspInline; }).catch(() => {}); }

  // (b) eval / new Function must be blocked by CSP (no 'unsafe-eval').
  // HARNESS NOTE: calling `new Function`/eval INLINE inside a CDP Runtime.evaluate is exempt from the page's
  // CSP (DevTools privilege) — so the authoritative probe schedules them in a page setTimeout callback, and we
  // also record the inline-CDP result for transparency. Only the page-event-loop result is judged.
  try {
    await page.evaluate(() => {
      window.__p1_005EvalStart = window.__p1_005Csp.violations.length;
      const direct = {};
      try { direct.newFunction = new Function('return 1')(); } catch (e) { direct.newFunctionErr = String(e); }
      try { direct.eval = (0, eval)('1+1'); } catch (e) { direct.evalErr = String(e); }
      window.__p1_005EvalProbe = { done: false, direct, note: 'inline CDP Runtime.evaluate is DevTools-exempt for eval; authoritative probe runs in page setTimeout' };
      setTimeout(() => {
        const o = { done: true, at: Date.now(), direct };
        try { const f = new Function('return 1'); o.newFunction = { threw: false, value: f() }; } catch (e) { o.newFunction = { threw: true, name: e.name || '', message: String((e && e.message) || e) }; }
        try { o.eval = { threw: false, value: (0, eval)('1+1') }; } catch (e) { o.eval = { threw: true, name: e.name || '', message: String((e && e.message) || e) }; }
        window.__p1_005EvalProbe = o;
      }, 80);
    });
    await sleep(800);
    // CSP violation events are dispatched asynchronously after the EvalError is thrown → collect them after the wait.
    const bp = await page.evaluate(() => ({ probe: window.__p1_005EvalProbe, violations: window.__p1_005Csp.violations.slice(window.__p1_005EvalStart || 0) }));
    csp.probes.bEval = bp.probe ? { ...bp.probe, violations: bp.violations } : { error: 'probe did not complete', violations: bp.violations };
  } catch (e) { csp.probes.bEval = { error: String((e && e.message) || e) }; }

  // (c) external fetch must be blocked by connect-src
  try {
    csp.probes.cExternalFetch = await page.evaluate(async () => {
      const before = window.__p1_005Csp.violations.length;
      const out = { url: 'https://example.com/', threw: false, error: null, status: null, ok: null, timedOut: false };
      try {
        const r = await Promise.race([
          fetch('https://example.com/', { mode: 'cors', cache: 'no-store' }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('__probe_timeout__')), 8000)),
        ]);
        out.status = r.status; out.ok = r.ok;
      } catch (e) { out.threw = true; out.error = String((e && e.message) || e); out.timedOut = /__probe_timeout__/.test(out.error); }
      await new Promise((r) => setTimeout(r, 400));
      out.violations = window.__p1_005Csp.violations.slice(before);
      return out;
    });
  } catch (e) { csp.probes.cExternalFetch = { error: String((e && e.message) || e) }; }

  // (d) local project file server fetch must succeed under CSP
  try {
    csp.probes.dLocalFetch = await page.evaluate(async () => {
      const s = window.__openpcbKicad.state();
      const files = s.project?.manifest?.files || [];
      const first = files[0] ? { path: files[0].path, url: files[0].url } : null;
      const pcb = s.project?.pcb ? (files.find((f) => f.path === s.project.pcb) || null) : null;
      const before = window.__p1_005Csp.violations.length;
      const out = { first: null, pcb: null };
      const doFetch = async (f) => {
        try {
          const r = await fetch(f.url, { cache: 'no-store' });
          const buf = await r.arrayBuffer();
          return { path: f.path, url: f.url, status: r.status, ok: r.ok, bytes: buf.byteLength, ctype: r.headers.get('content-type') || null };
        } catch (e) { return { path: f.path, url: f.url, threw: true, error: String((e && e.message) || e) }; }
      };
      if (first) out.first = await doFetch(first);
      if (pcb) out.pcb = await doFetch({ path: pcb.path, url: pcb.url });
      await new Promise((r) => setTimeout(r, 300));
      out.violations = window.__p1_005Csp.violations.slice(before);
      return out;
    });
  } catch (e) { csp.probes.dLocalFetch = { error: String((e && e.message) || e) }; }

  await sleep(1200);
  csp.window.endAt = Date.now();
  csp.violations = await page.evaluate(() => window.__p1_005Csp.violations.map((v) => ({ ...v, originalPolicy: undefined }))).catch(() => []);
  const policies = await page.evaluate(() => window.__p1_005Csp.violations.map((v) => v.originalPolicy).filter(Boolean)).catch(() => []);
  csp.violationPolicies = Array.from(new Set(policies));
  csp.actualPolicy = csp.header?.fetch?.csp || csp.header?.meta?.find((m) => /content-security-policy/i.test(m.httpEquiv || ''))?.content || csp.violationPolicies[0] || null;
  csp.policySource = csp.header?.fetch?.csp ? 'fetch(location.href) response header' : (csp.header?.meta?.find((m) => /content-security-policy/i.test(m.httpEquiv || '')) ? 'meta[http-equiv]' : (csp.violationPolicies[0] ? 'securitypolicyviolation.originalPolicy' : 'none'));
  console.log(`[csp] policy source=${csp.policySource}; violations=${csp.violations.length}; policy=${(csp.actualPolicy || '').slice(0, 140)}…`);

  // checks
  const pol = String(csp.actualPolicy || '');
  const dirs = {};
  for (const part of pol.split(';')) {
    const m = /^\s*([a-z-]+)\s+(.*)$/i.exec(part);
    if (m) dirs[m[1].toLowerCase()] = m[2].trim();
  }
  csp.directives = dirs;
  const scriptSrc = (dirs['script-src'] || '').toLowerCase();
  const styleSrc = (dirs['style-src'] || '').toLowerCase();
  const connectSrc = (dirs['connect-src'] || '').toLowerCase();
  const imgSrc = (dirs['img-src'] || '').toLowerCase();
  const workerSrc = (dirs['worker-src'] || '').toLowerCase();
  csp.policyChecks = {
    present: !!pol,
    defaultSelf: (dirs['default-src'] || '').toLowerCase().includes("'self'"),
    scriptSelf: scriptSrc.includes("'self'"),
    scriptNoUnsafeEval: scriptSrc.length > 0 && !scriptSrc.includes("'unsafe-eval'"),
    styleSelfUnsafeInline: styleSrc.includes("'self'") && styleSrc.includes("'unsafe-inline'"),
    connectLocal: connectSrc.includes('127.0.0.1') && connectSrc.includes('ipc:'),
    imgLocal: imgSrc.includes('127.0.0.1'),
    workerBlob: workerSrc.includes('blob:'),
    frameNone: (dirs['frame-src'] || '').toLowerCase() === "'none'",
  };
  const a = csp.probes.aInlineScript || {};
  const b = csp.probes.bEval || {};
  const c = csp.probes.cExternalFetch || {};
  const d = csp.probes.dLocalFetch || {};
  // Chromium reports DOM-inserted inline scripts under script-src-elem (script-src is the fallback directive).
  const aV = (a.violations || []).some((v) => v.effectiveDirective === 'script-src' || v.effectiveDirective === 'script-src-elem');
  const bNFBlocked = b.newFunction && b.newFunction.threw === true;
  const bEvalBlocked = b.eval && b.eval.threw === true;
  const bMsgOk = [b.newFunction?.message, b.eval?.message].filter(Boolean).every((m) => /Content Security Policy|unsafe-eval|Refused to evaluate|EvalError/i.test(m));
  const bV = (b.violations || []).some((v) => v.effectiveDirective === 'script-src' || /eval/i.test(v.blockedURI || ''));
  const cV = (c.violations || []).some((v) => v.effectiveDirective === 'connect-src' && /example\.com/i.test(v.blockedURI || ''));
  const dFirstOk = d.first && d.first.status === 200 && d.first.bytes > 0;
  const dPcbOk = d.pcb && d.pcb.status === 200 && d.pcb.bytes > 0;
  const dNoViolation = (d.violations || []).length === 0;

  check('CSP evidence: enforced policy obtained (header / meta / securitypolicyviolation originalPolicy); policy recorded',
    !!pol && csp.policySource !== 'none', `source=${csp.policySource}; len=${pol.length}; preview=${pol.slice(0, 120)}`);
  check("CSP policy directives: default-src 'self'; script-src 'self' without 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src local 127.0.0.1 + ipc:; img-src 127.0.0.1; worker-src blob:; frame-src 'none'",
    csp.policyChecks.present && csp.policyChecks.defaultSelf && csp.policyChecks.scriptSelf && csp.policyChecks.scriptNoUnsafeEval && csp.policyChecks.styleSelfUnsafeInline && csp.policyChecks.connectLocal && csp.policyChecks.imgLocal && csp.policyChecks.workerBlob && csp.policyChecks.frameNone,
    JSON.stringify(csp.policyChecks));
  check('CSP (a): DOM-injected inline <script> does NOT execute (window.__cspInline undefined) + script-src-elem/script-src violation reported',
    a.executed === false && a.value === null && aV,
    JSON.stringify({ executed: a.executed, violations: (a.violations || []).map((v) => `${v.effectiveDirective}:${v.blockedURI}`) }));
  check("CSP (b): eval / new Function blocked when run from page context (page setTimeout, not inline CDP call): EvalError mentioning unsafe-eval/Content Security Policy + script-src/eval violations",
    bNFBlocked && bEvalBlocked && bMsgOk && bV,
    JSON.stringify({ newFunction: b.newFunction, eval: b.eval, directInCdpEvaluate: b.direct, violations: (b.violations || []).map((v) => `${v.effectiveDirective}:${v.blockedURI}`) }));
  check('CSP (c): fetch https://example.com is blocked by connect-src (no response, timedOut=false) + connect-src violation',
    c.threw === true && c.status == null && c.timedOut === false && cV,
    JSON.stringify({ threw: c.threw, error: c.error, status: c.status, violations: (c.violations || []).map((v) => `${v.effectiveDirective}:${v.blockedURI}`) }));
  check('CSP (d): fetch of local project file server URL (manifest.files[0].url) and PCB URL succeeds 200 under CSP; no CSP violation',
    !!(dFirstOk && dPcbOk && dNoViolation),
    JSON.stringify({ first: d.first && { path: d.first.path, status: d.first.status, bytes: d.first.bytes }, pcb: d.pcb && { path: d.pcb.path, status: d.pcb.status, bytes: d.pcb.bytes }, violations: (d.violations || []).length }));
  return csp;
}

/* ----------------------------------- main ------------------------------------ */
async function main() {
  // ---------- preflight ----------
  report.environment = {
    node: process.version, platform: process.platform, release: os.release(), cwd: ROOT, port: PORT,
    exe: EXE, exeBytes: fs.existsSync(EXE) ? fs.statSync(EXE).size : null, exeMtime: fs.existsSync(EXE) ? fs.statSync(EXE).mtime.toISOString() : null,
    exeSha256: fs.existsSync(EXE) ? shaFile(EXE) : null,
    appdata: APPDATA, localappdata: LOCALAPPDATA,
    harness: report.harness,
  };
  report.environment.appdataBefore = readAppdataSnapshot();

  const baseline = JSON.parse(fs.readFileSync(UI005_BASE, 'utf8'));
  const expTree = baseline.groups.ui005_test_data.treeSha256;
  const origBefore = treeOf(UI005);
  const p1001Before = treeOf(P1001);
  report.data.originals = { before: origBefore.treeSha, files: origBefore.files, bytes: origBefore.bytes, expected: expTree, p1_001TestProjectsBefore: p1001Before.treeSha, p1_001TestProjectsFiles: p1001Before.files };
  check('original test data before E2E: 124 files, tree SHA-256 df9d1a15… matches P1-002 baseline', origBefore.files === 124 && origBefore.treeSha === expTree && expTree.startsWith('df9d1a15'), `files=${origBefore.files} tree=${origBefore.treeSha.slice(0, 16)}…`);

  if (!fs.existsSync(EXE)) throw new Error('release exe missing: ' + EXE);
  const exeBuf = fs.readFileSync(EXE);
  const rc3Markers = { terminate: exeBuf.includes(Buffer.from('OPENPCB_P1_TERMINATE_AT')), pause: exeBuf.includes(Buffer.from('OPENPCB_P1_PAUSE_AT')), pauseMs: exeBuf.includes(Buffer.from('OPENPCB_P1_PAUSE_MS')) };
  report.environment.rc3Markers = rc3Markers;
  const exeHasVersion = exeBuf.includes(Buffer.from('0.3.0-rc.3'));
  const exeHasOldVersion = exeBuf.includes(Buffer.from('0.3.0-rc.2'));
  const pkgVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const tauriVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8')).version;
  const RELDIR = path.dirname(EXE);
  // P1-005 layout: public docs live under docs/ (no flat LICENSING.md / THIRD_PARTY_NOTICES.md at the root);
  // bilingual READMEs, real screenshots, SPDX and licenses/ are new in this candidate.
  const relDocs = {
    LICENSE: fs.existsSync(path.join(RELDIR, 'LICENSE')),
    NOTICE: fs.existsSync(path.join(RELDIR, 'NOTICE')),
    COPYRIGHT: fs.existsSync(path.join(RELDIR, 'COPYRIGHT')),
    THIRD_PARTY_NOTICES: fs.existsSync(path.join(RELDIR, 'docs/THIRD_PARTY_NOTICES.md')),
    LICENSING: fs.existsSync(path.join(RELDIR, 'docs/LICENSING.md')),
    DISTRIBUTION_POLICY: fs.existsSync(path.join(RELDIR, 'docs/DISTRIBUTION_POLICY.md')),
    KNOWN_LIMITATIONS: fs.existsSync(path.join(RELDIR, 'docs/P1_005_KNOWN_LIMITATIONS.md')),
    README_CONTENT_AUDIT: fs.existsSync(path.join(RELDIR, 'docs/README_CONTENT_AUDIT.md')),
    PUBLICATION_EXCLUSION_AUDIT: fs.existsSync(path.join(RELDIR, 'docs/PUBLICATION_EXCLUSION_AUDIT.md')),
    SBOM: fs.existsSync(path.join(RELDIR, 'SBOM')) && fs.readdirSync(path.join(RELDIR, 'SBOM')).length > 0,
    SPDX: fs.existsSync(path.join(RELDIR, 'SPDX')) && fs.readdirSync(path.join(RELDIR, 'SPDX')).length > 0,
    licenses: fs.existsSync(path.join(RELDIR, 'licenses')),
    README: fs.existsSync(path.join(RELDIR, 'README.md')),
    README_ZH: fs.existsSync(path.join(RELDIR, 'README.zh-CN.md')),
    screenshots: fs.existsSync(path.join(RELDIR, 'assets/screenshots/dashboard.png')) && fs.existsSync(path.join(RELDIR, 'assets/screenshots/README.md')),
    examplesDemo: fs.existsSync(path.join(RELDIR, 'examples/OpenPCB-Demo/OpenPCB-Demo.kicad_pcb')),
  };
  let licenseApache = false;
  try { const lic = fs.readFileSync(path.join(RELDIR, 'LICENSE'), 'utf8'); licenseApache = /Apache License/.test(lic) && /Version 2\.0/.test(lic) && /http:\/\/www\.apache\.org\/licenses\/LICENSE-2\.0/.test(lic); } catch { /* missing */ }
  report.environment.rc3 = { exeHasVersion, exeHasOldVersion, pkgVersion, tauriVersion, relDocs, licenseApache };
  const isRc3 = rc3Markers.terminate && rc3Markers.pause && exeHasVersion && !exeHasOldVersion && pkgVersion === '0.3.0-rc.3' && tauriVersion === '0.3.0-rc.3';
  check('release exe is the P1-005 rc.3 build: exe embeds 0.3.0-rc.3 (no 0.3.0-rc.2), package/tauri version 0.3.0-rc.3, fault hooks OPENPCB_P1_TERMINATE_AT / OPENPCB_P1_PAUSE_AT present', isRc3, `sha256=${report.environment.exeSha256.slice(0, 16)}… size=${report.environment.exeBytes} mtime=${report.environment.exeMtime} exeVer=${exeHasVersion} oldVer=${exeHasOldVersion} pkg=${pkgVersion} tauri=${tauriVersion}`);
  if (!isRc3) throw new Error('refusing to run P1-005 E2E against a non-rc.3 executable (version/fault-hook markers absent): ' + EXE);
  const relDocsOk = Object.values(relDocs).every(Boolean) && licenseApache;
  check('P1-005 binary candidate release dir has the refreshed open-source payload: Apache-2.0 LICENSE, NOTICE, COPYRIGHT, bilingual READMEs, real screenshots, docs/{LICENSING,THIRD_PARTY_NOTICES,DISTRIBUTION_POLICY,P1_005_KNOWN_LIMITATIONS,README_CONTENT_AUDIT,PUBLICATION_EXCLUSION_AUDIT}, SBOM/, SPDX/, licenses/, examples/OpenPCB-Demo; no GPL demo projects in examples/', relDocsOk && fs.readdirSync(path.join(RELDIR, 'examples')).every((n) => /^OpenPCB-Demo$/.test(n)), JSON.stringify({ relDocs, licenseApache, examples: fs.readdirSync(path.join(RELDIR, 'examples')) }));

  let cspConfigured = null;
  try { cspConfigured = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'))?.app?.security?.csp || null; } catch { /* ignore */ }
  report.environment.cspConfigured = cspConfigured;
  report.csp.configured = cspConfigured;
  check("CSP configured in tauri.conf.json app.security.csp: script-src 'self' (no 'unsafe-eval'), style-src 'self' 'unsafe-inline', local 127.0.0.1 connect/img, worker-src blob, ipc:",
    !!cspConfigured && /script-src 'self'/.test(cspConfigured) && !/unsafe-eval/.test(cspConfigured) && /style-src 'self' 'unsafe-inline'/.test(cspConfigured) && /connect-src[^;]*127\.0\.0\.1/.test(cspConfigured) && /connect-src[^;]*ipc:/.test(cspConfigured) && /worker-src[^;]*blob:/.test(cspConfigured),
    String(cspConfigured || '').slice(0, 180));

  const runningBefore = appPids();
  const portBusy = await portInUse(PORT);
  check(`no other openpcb-ai.exe running and CDP port ${PORT} free before launch`, runningBefore.length === 0 && !portBusy, `pids=${runningBefore.join(',') || 'none'} portBusy=${portBusy}`);
  if (runningBefore.length || portBusy) throw new Error('preflight: openpcb-ai is running or CDP port is busy — close the app and retry');

  // ---------- launch ----------
  const tLaunch = Date.now();
  await launch();
  report.timings.launchMs = Date.now() - tLaunch;
  console.log(`[launch] exe=${EXE} pid=${child.pid} cdp=${PORT} env OPENPCB_*=${report.environment.openpcbEnv.join(',')} t=${elapsed()}s`);
  check('app launched by E2E from rc.3 exe with OPENPCB_KICAD_TEST_ROOTS (ui005;p1_001) + OPENPCB_P1_EXPORT_ROOTS (artifacts/p1_005/evidence/tests/e2e/exports), CDP 9226; no crash/fault env; hooks exposed',
    report.environment.faultEnvSet.length === 0 && report.environment.openpcbEnv.includes('OPENPCB_KICAD_TEST_ROOTS') && report.environment.openpcbEnv.includes('OPENPCB_P1_EXPORT_ROOTS') && !!page,
    `env=${report.environment.openpcbEnv.join(',')} faultEnv=${report.environment.faultEnvSet.join(',') || 'none'}`);

  // Default launch state: this E2E uses the DEFAULT app-data profile (not reset), so the app may restore the
  // previously active demo document (e.g. PCB editor) and/or a persisted UI locale. No local project is auto-opened.
  const bootStart = await page.evaluate(() => ({
    title: document.title, origin: location.origin, href: location.href,
    activeTab: window.__openpcbStore.getState().ui.activeTabId, tabs: window.__openpcbStore.getState().ui.tabs.map((t) => t.id),
    locale: window.__openpcbStore.getState().ui.locale, project: !!window.__openpcbKicad.state().project,
  }));
  // Open Pro View (built-in Demo) through the real Explorer demo-tree entry if it is not already the active document.
  if ((await page.locator('[data-testid="kicadview-page"]').count()) === 0) {
    const demoKv = page.locator('[data-testid="tree-node-tree:kicadview"]');
    if ((await demoKv.count()) > 0) await demoKv.first().click();
    else await page.evaluate(() => window.__openpcbStore.getState().openDocument('kicadview'));
  }
  await waitCss('[data-testid="kicadview-page"]', 45000);
  await waitFor('demo viewer ready', async () => {
    const v = await page.evaluate(() => ({ loading: !!document.querySelector('[data-testid="kicadview-loading"]'), ready: !!document.querySelector('[data-testid="kicadview-ready-path"]'), files: window.__openpcbKicadDebug ? window.__openpcbKicadDebug.getFiles().length : 0, project: !!window.__openpcbKicad.state().project, mode: document.querySelector('[data-testid="kicadview-page"]')?.getAttribute('data-mode') }));
    return !v.loading && v.ready && v.files > 0 && !v.project && v.mode === 'demo';
  }, 45000, 150);
  // UI language is a persisted user preference: normalise to zh-CN through the real toggle for the zh-first checks
  // (the en ⇄ zh switch itself is tested explicitly later with screenshots).
  if ((await page.evaluate(() => window.__openpcbStore.getState().ui.locale)) !== 'zh-CN') {
    await page.click('[data-testid="lang-toggle"]');
    await waitFor('persisted locale normalised to zh-CN', async () => (await page.evaluate(() => window.__openpcbStore.getState().ui.locale)) === 'zh-CN', 8000);
  }
  const boot = await page.evaluate(() => ({ title: document.title, origin: location.origin, href: location.href, mode: document.querySelector('[data-testid="kicadview-page"]')?.getAttribute('data-mode'), dbg: !!window.__openpcbKicadDebug, locale: window.__openpcbStore.getState().ui.locale }));
  report.environment.boot = { ...boot, startedOn: { activeTab: bootStart.activeTab, locale: bootStart.locale, project: bootStart.project }, navigatedToProView: (await page.locator('[data-testid="kicadview-page"]').count()) === 1 };
  check('launch (default app-data profile, persisted active tab/locale tolerated — no local project auto-opened) → built-in Demo shown in Pro View (data-mode=demo, OpenPCB-Demo.kicad_pcb); origin is tauri.localhost with hooks',
    boot.mode === 'demo' && /tauri\.localhost$/.test(boot.origin) && boot.dbg && bootStart.project === false && boot.locale === 'zh-CN',
    `origin=${boot.origin} mode=${boot.mode} startedOn=${bootStart.activeTab}/${bootStart.locale} projectAtBoot=${bootStart.project}`);

  // ---------- open real ecc83 ----------
  const tEcc = Date.now();
  await openProject(P('ecc83'));
  const vEcc = await waitViewer('ecc83');
  const kEcc = await kic();
  const eccProj = kEcc.project;
  const partsTxt = await readText('[data-testid="kicadview-count-parts"]');
  const netsTxt = await readText('[data-testid="kicadview-count-nets"]');
  const chip = await readText('[data-testid="local-project-chip"]');
  await waitCss('[data-testid="local-project-tree"]', 20000);
  await sleep(500);
  const tree = {
    workflow: (await page.locator('[data-testid="kicad-tree-workflow"]').count()) === 1,
    tx: (await page.locator('[data-testid="kicad-tree-tx"]').count()) === 1,
    pcb: (await page.locator('[data-testid="kicad-tree-pcb"]').count()) === 1,
    pcb3d: (await page.locator('[data-testid="kicad-tree-pcb3d"]').count()) === 1,
    schRoot: (await page.locator('[data-testid="kicad-tree-sch-root"]').count()) >= 1,
    rootPath: await readText('[data-testid="kicad-tree-root-path"]'),
    project: (await page.locator('[data-testid="kicad-tree-project"]').count()) === 1,
  };
  await shot('e2e-01-open-real-project');
  report.data.ecc83 = { path: P('ecc83'), projectId: eccProj.projectId, root: eccProj.root, viewerFiles: vEcc.files, readyPath: vEcc.readyPath, partsTxt, netsTxt, readyWarnings: vEcc.readyWarnings, timings: eccProj.timings };
  check('Pro View opens real ecc83 project: local mode, project tree + PCB rendered by KiCad WebView, 15 parts / 13 nets',
    kEcc.phase === 'ready' && chip.toLowerCase().includes('ecc83') && /\.kicad_pcb$/i.test(vEcc.readyPath || '') && partsTxt === '15' && netsTxt === '13' && tree.pcb && tree.project,
    `chip="${chip}" readyPath=${vEcc.readyPath} parts=${partsTxt} nets=${netsTxt} viewerFiles=${vEcc.files.length}`);
  check('Explorer project tree: ecc83 root, PCB + 3D button, schematic root, workflow entry and transaction entry present',
    tree.project && tree.pcb && tree.pcb3d && tree.schRoot && tree.workflow && tree.tx && norm(tree.rootPath) === norm(P('ecc83')),
    `root=${tree.rootPath} workflow=${tree.workflow} tx=${tree.tx} pcb3d=${tree.pcb3d} schRoot=${tree.schRoot}`);
  core.proView = true;

  // ---------- HTTP security probes on ecc83 ----------
  const eccHttp = await httpSuite(eccProj, 'ecc83');

  // ---------- schematic ----------
  const tSch = Date.now();
  await page.evaluate((f) => window.__openpcbKicad.go(f, 'schematic'), 'ecc83-pp.kicad_sch');
  const vSch = await waitFor('schematic ready', async () => {
    const v = await waitViewer('schematic', 25000).catch(() => null);
    if (!v) return null;
    return /\.kicad_sch$/i.test(v.readyPath || '') && v.lastView === 'schematic' ? v : null;
  }, 30000, 200);
  await sleep(500);
  await shot('e2e-02-pro-view-schematic');
  report.timings.schematicSwitchMs = Date.now() - tSch;
  report.data.schematic = { readyPath: vSch.readyPath, lastView: vSch.lastView, files: vSch.files.length, warnings: vSch.readyWarnings };
  check('Pro View schematic: ecc83-pp.kicad_sch rendered (ready path + view=schematic, no error)',
    /\.kicad_sch$/i.test(vSch.readyPath) && vSch.lastView === 'schematic', `readyPath=${vSch.readyPath} view=${vSch.lastView}`);
  core.schematic = true;

  // ---------- 3D view ----------
  const t3d = Date.now();
  const threeD = { ok: false, error: null, stats: null, readyPath: null, warnings: [], ui: {} };
  try {
    await page.evaluate((f) => window.__openpcbKicad.go(f, '3d'), 'ecc83-pp.kicad_pcb');
    const v3 = await waitFor('3D render stats + ready', async () => {
      const v = await page.evaluate(() => {
        const k = window.__openpcbKicad.state();
        const err = (document.querySelector('[data-testid="kicadview-error"]')?.innerText || document.querySelector('[data-testid="kicadview-inline-error"]')?.innerText || '').trim();
        let stats = null;
        try { stats = window.__openpcbKicadDebug?.getRenderStats?.() ?? null; } catch (e) { stats = { error: String((e && e.message) || e) }; }
        return { loading: !!document.querySelector('[data-testid="kicadview-loading"]'), err, lastView: k.metrics?.lastView ?? null, stats, readyPath: document.querySelector('[data-testid="kicadview-ready-path"]')?.innerText?.trim() || null };
      });
      if (v.err) throw new Error('3D viewer error: ' + v.err);
      if (v.loading || v.lastView !== '3d') return null;
      if (v.stats && typeof v.stats.loadedModelCount === 'number' && v.stats.componentCount > 0) return v;
      return null;
    }, 45000, 250);
    // The sidebar "3D models loaded" row is filled by a 600 ms poll after the ready/viewchange event — give it a
    // moment so the screenshot/evidence shows it when it appears (the render stats below are authoritative either way).
    await waitFor('kicadview-model-loaded UI row', async () => ((await readText('[data-testid="kicadview-model-loaded"]')) || '').length > 0, 6000, 200).catch(() => {});
    await sleep(700);
    const detail = await page.evaluate(() => {
      const k = window.__openpcbKicad.state();
      let stats = null;
      try { stats = window.__openpcbKicadDebug?.getRenderStats?.() ?? null; } catch { /* ignore */ }
      const sel = (s) => { const e = document.querySelector(s); return e ? e.innerText.trim() : null; };
      return {
        stats: stats ? {
          loadedModelCount: stats.loadedModelCount, componentCount: stats.componentCount, renderCount: stats.renderCount, unavailable: stats.unavailable ?? false,
          contextLost: stats.contextLost ?? null, graphicsTier: stats.graphicsTier ?? null, gpuTextures: stats.gpuTextures ?? null,
          retainedResources: stats.retainedResources ?? null, retainedGeometryBytes: stats.retainedGeometryBytes ?? null,
          loadedModels: Array.isArray(stats.loadedModels) ? stats.loadedModels.slice(0, 20) : (stats.loadedModels ?? null),
        } : null,
        metrics: k.metrics || null,
        project: k.project ? { modelSummary: k.project.modelSummary, models: (k.project.models || []).map((m) => ({ reference: m.reference, status: m.status, resolvedPath: m.resolvedPath || null })), warnings: k.project.warnings || [] } : null,
        ui: { loaded: sel('[data-testid="kicadview-model-loaded"]'), summary: sel('[data-testid="kicadview-model-summary"]'), missingNote: sel('[data-testid="kicadview-missing-model-note"]'), readyPath: sel('[data-testid="kicadview-ready-path"]'), inlineError: sel('[data-testid="kicadview-inline-error"]'), errorOverlay: sel('[data-testid="kicadview-error"]') },
      };
    });
    threeD.stats = detail.stats; threeD.readyPath = detail.ui.readyPath; threeD.ui = detail.ui; threeD.metrics = detail.metrics;
    threeD.project = detail.project;
    threeD.warnings = Array.from(new Set([...(detail.project?.warnings || []), ...((detail.metrics?.readyWarnings) || [])]));
    threeD.ok = !!detail.stats && detail.stats.loadedModelCount === 1 && detail.stats.componentCount >= 1 && !detail.ui.inlineError && !detail.ui.errorOverlay;
    await shot('e2e-03-pro-view-3d');
  } catch (e) {
    threeD.error = String((e && e.message) || e);
    try { await shot('e2e-03-pro-view-3d'); } catch { /* ignore */ }
  }
  report.timings.threeDMs = Date.now() - t3d;
  report.data.threeD = threeD;
  report.data.threeD.expected = { loadedModelCount: 1, componentCount: '>=1', modelSummary: 'present 1 / total 11, missing 10', note: 'ecc83 has 1 bundled WRL (3d_shapes/ecc83.wrl) + 10 references to the external KiCad 3D library (not bundled, reported missing; viewer shows placeholders)' };
  check(`3D view: getRenderStats loadedModelCount=${threeD.stats?.loadedModelCount ?? 'n/a'}, componentCount=${threeD.stats?.componentCount ?? 'n/a'} (expected loaded=1 for bundled ecc83.wrl); ready path=${threeD.readyPath || 'n/a'}; no viewer error`,
    threeD.ok === true,
    threeD.error ? threeD.error : JSON.stringify({ stats: threeD.stats, ui: threeD.ui }));
  const missWarn = threeD.warnings.some((w) => /10|missing|未找到|占位/.test(String(w)));
  // UI evidence: the "loaded" row (1 / 15 components) when the poll has filled it, otherwise the model summary 1/11 + 10 missing.
  const loadedUiText = String(threeD.ui?.loaded || '');
  const summaryUiText = String(threeD.ui?.summary || '').replace(/\s+/g, '');
  const loadedUiOk = loadedUiText ? /^1\b/.test(loadedUiText) : /^1\/11/.test(summaryUiText);
  threeD.uiLoadedOk = loadedUiOk;
  check('3D view: warnings recorded for the 10 missing external 3D models (not hidden); sidebar shows loaded/models (1/11, 10 missing; loaded row when polled) matching loadedModelCount=1; no crash',
    missWarn && (threeD.project?.modelSummary?.present === 1) && (threeD.project?.modelSummary?.missing === 10) && loadedUiOk && !threeD.error,
    `modelSummary=${JSON.stringify(threeD.project?.modelSummary || null)} loadedUI="${loadedUiText}" summaryUI="${summaryUiText}" warnings=${JSON.stringify(threeD.warnings).slice(0, 240)}`);
  core.threeD = threeD.ok;

  // switch back to PCB (real UI view button in the Pro View toolbar)
  let backPcb = false;
  try {
    await page.click('[data-testid="kicadview-view-pcb"]');
    const vB = await waitFor('3D → PCB', async () => {
      const v = await page.evaluate(() => ({ loading: !!document.querySelector('[data-testid="kicadview-loading"]'), lastView: window.__openpcbKicad.state().metrics?.lastView ?? null, readyPath: document.querySelector('[data-testid="kicadview-ready-path"]')?.innerText?.trim() || null, err: document.querySelector('[data-testid="kicadview-inline-error"]')?.innerText || document.querySelector('[data-testid="kicadview-error"]')?.innerText || null }));
      return !v.loading && !v.err && v.lastView === 'pcb' && /\.kicad_pcb$/i.test(v.readyPath || '') ? v : null;
    }, 30000, 200);
    backPcb = true;
    report.data.threeD.backToPcb = vB;
  } catch (e) {
    report.data.threeD.backToPcbError = String((e && e.message) || e);
    try { await openProject(P('ecc83')); await waitViewer('ecc83-recover'); backPcb = true; report.data.threeD.recoveredByReopen = true; } catch { /* ignore */ }
  }
  check('switch back from 3D to PCB via Pro View toolbar (kicadview-view-pcb): PCB rendered again', backPcb, `recoveredByReopen=${!!report.data.threeD.recoveredByReopen}`);

  // ---------- CSP enforcement probes (ecc83 open) ----------
  const tCsp = Date.now();
  await cspProbes();
  report.timings.cspMs = Date.now() - tCsp;
  // CSP console errors emitted during the probe window are classified (expected) at finalisation; anything
  // outside the probe window would be an unexpected app CSP error and is counted as such there.
  report.csp.cspConsoleErrorsSoFar = consoleMessages.filter((m) => m.type === 'error' && /Content Security Policy|Refused to (execute|evaluate|load|connect)/i.test(m.text)).length;
  await sleep(300);

  // ---------- workflow via Explorer entry ----------
  const tWf = Date.now();
  await page.click('[data-testid="kicad-tree-workflow"]');
  await waitCss('[data-testid="wf-page"]', 30000);
  await waitCss('[data-testid="wf-data"]', 30000);
  const eccPid = (await kic()).project.projectId;
  const aEcc = await waitAnalysis(eccPid);
  await sleep(400);
  report.timings.ecc83AnalysisMs = Date.now() - tWf;
  const sourceLine = await readText('[data-testid="wf-source-line"]');
  const netSummary = await readText('[data-testid="wf-data-net-summary"]');
  await shot('e2e-04-data-net-association');
  report.data.ecc83.analysis = aEcc;
  check('Explorer project-tree workflow entry opens the Workflow data tab for ecc83 (real UI path, analysis ready, project chip)',
    aEcc.root === undefined || norm(aEcc.root) === norm(P('ecc83')) || aEcc.name?.includes('ecc83'),
    `project=${aEcc.name} root=${aEcc.root} phase=${aEcc.phase}`);
  check('ecc83 data/net association: 15/15 components matched, 13/13 exact nets, 33/33 pins, 59 tracks, no partial',
    aEcc.mapping.components === 15 && aEcc.mapping.matched === 15 && aEcc.comparison.exact === 13 && aEcc.comparison.pinsMapped === 33 && aEcc.comparison.pinsInSch === 33 && aEcc.pcb.tracks === 59 && aEcc.comparison.partial === false,
    JSON.stringify({ mapping: aEcc.mapping, comparison: aEcc.comparison, tracks: aEcc.pcb.tracks }));
  check('data tab shows source badges (OpenPCB parsed/derived/Static Checks + “非官方 / KiCad 官方工具不可用”) + R1 mapping row + 中文 “一致 13” net summary',
    /OpenPCB Static Checks/.test(sourceLine) && /OpenPCB 派生（非官方网表）/.test(sourceLine) && /KiCad 官方工具不可用/.test(sourceLine) && (await page.locator('[data-testid="wf-map-row-R1"]').count()) === 1 && /一致 13/.test(netSummary),
    `sourceLine="${sourceLine.slice(0, 120)}" netSummary="${netSummary.slice(0, 50)}"`);
  core.workflow = true; core.ipc = true;

  // ---------- BOM + CSV export ----------
  const tBom = Date.now();
  await clickTab('bom', 'wf-bom');
  await waitCss('[data-testid="wf-bom-table"]', 20000);
  await sleep(300);
  const bomRows0 = await countRows('wf-bom-row-');
  const bom0 = (await p1Brief()).bomState;
  await shot('e2e-05-bom-preview');
  check('BOM default (ecc83): 10 groups / 11 included / 4 excluded / 15 components; 10 rows rendered',
    bomRows0 === 10 && bom0 && bom0.groupCount === 10 && bom0.includedCount === 11 && bom0.excludedCount === 4 && bom0.componentCount === 15,
    `rows=${bomRows0} ${JSON.stringify(bom0)}`);
  await page.check('[data-testid="wf-bom-include-excluded"]');
  await waitFor('BOM include excluded → 11 groups / 15 components', async () => {
    const b = (await p1Brief()).bomState;
    return b && b.groupCount === 11 && b.includedCount === 15 && (await countRows('wf-bom-row-')) === 11;
  }, 15000);
  check('BOM toggle “include excluded” → 11 groups / 15 components', true, 'rows=11 included=15');
  await page.uncheck('[data-testid="wf-bom-include-excluded"]');
  await waitFor('BOM back to 10 groups', async () => (await countRows('wf-bom-row-')) === 10 && (await p1Brief()).bomState?.groupCount === 10, 15000);
  await page.selectOption('[data-testid="wf-bom-category"]', 'Capacitor');
  await waitFor('BOM category filter Capacitor → 2 rows', async () => (await countRows('wf-bom-row-')) === 2, 10000);
  check('BOM category filter Capacitor → C1,C2 (2 rows)', true, 'rows=2');
  await page.selectOption('[data-testid="wf-bom-category"]', '');
  await waitFor('BOM filter reset → 10 rows', async () => (await countRows('wf-bom-row-')) === 10, 10000);

  const bomDir = path.join(EXPORTS, 'e2e-bom');
  fs.mkdirSync(bomDir, { recursive: true });
  const bomPath = path.join(bomDir, 'BOM-ecc83.csv');
  if (fs.existsSync(bomPath)) fs.rmSync(bomPath);
  const bomExp1 = await page.evaluate((p) => window.__openpcbP1.exportBomTo(p, false), bomPath);
  const bomBuf = fs.readFileSync(bomPath);
  const bomText = bomBuf.toString('utf8');
  const bomLines = bomText.replace(/^\uFEFF/, '').trim().split('\r\n');
  check('BOM CSV export (outside project, artifacts/p1_005/evidence/tests/e2e/exports/e2e-bom): UTF-8 BOM + CRLF + header + 10 rows (11 refs); returned SHA-256 = file SHA-256',
    bomBuf[0] === 0xef && bomBuf[1] === 0xbb && bomBuf[2] === 0xbf && bomText.includes('\r\n') && bomLines.length === 11 && bomExp1.sha256 === shaBuf(bomBuf) && bomExp1.rows === 10 && bomExp1.bytes === bomBuf.length,
    `bytes=${bomBuf.length} rows=${bomExp1.rows} sha=${bomExp1.sha256.slice(0, 16)}… header="${bomLines[0].slice(0, 80)}"`);
  const bomShadow = Buffer.from(bomBuf);
  await page.evaluate((p) => window.__openpcbP1.exportBomTo(p, false), bomPath).catch(() => {});
  const bomErr = await waitFor('BOM conflict error', async () => { const s = await p1Brief(); return s.exportError && s.exportError.includes('冲突') ? s.exportError : null; }, 15000);
  const bomErrUI = await readText('[data-testid="wf-bom-error"]');
  check('BOM re-export without overwrite refused (冲突): existing file unchanged, UI error shown',
    bomErr.includes('冲突') && shaFile(bomPath) === shaBuf(bomShadow) && bomErrUI.includes('冲突'),
    `error="${bomErr.slice(0, 70)}" UI="${bomErrUI.slice(0, 50)}"`);
  const bomExp2 = await page.evaluate((p) => window.__openpcbP1.exportBomTo(p, true), bomPath);
  check('BOM re-export with explicit overwrite succeeds deterministically (same SHA-256)',
    bomExp2.sha256 === bomExp1.sha256 && shaFile(bomPath) === bomExp1.sha256, `sha=${bomExp2.sha256.slice(0, 16)}…`);
  const bomResultUI = await readText('[data-testid="wf-bom-export-result"]');
  const bomShaUI = await readText('[data-testid="wf-bom-export-sha"]');
  check('BOM export result UI shows path + SHA-256 (64 hex)',
    bomResultUI.includes('BOM-ecc83.csv') && bomShaUI.length === 64 && /^[0-9a-f]{64}$/.test(bomShaUI),
    `pathUI="${bomResultUI.slice(0, 90)}" shaUI=${bomShaUI.slice(0, 16)}…`);
  await shot('e2e-06-bom-csv-export');
  report.timings.bomMs = Date.now() - tBom;
  report.data.bom = { dir: relTo(bomDir), path: relTo(bomPath), bytes: bomBuf.length, rows: bomExp1.rows, sha256: bomExp1.sha256, firstLine: bomLines[0], conflictRefused: true, overwriteOk: true };

  // ---------- OpenPCB Static Checks (ecc83) ----------
  await clickTab('checks', 'wf-checks');
  await sleep(500);
  const cEcc = (await analysisBrief()).checks;
  const notOfficialUI = await readText('[data-testid="wf-checks-not-official"]');
  const checksTabText = await readText('[data-testid="wf-checks"]');
  await shot('e2e-07-static-checks-ecc83');
  check('ecc83 OpenPCB checks: 0 errors / 0 warnings / ≥1 info; official=false; summary has no PASS/通过; not-official disclaimer shown',
    cEcc.errors === 0 && cEcc.warnings === 0 && cEcc.infos >= 1 && cEcc.official === false && !/PASS|通过/i.test(cEcc.summary || '') && notOfficialUI.includes('非 KiCad 官方') && notOfficialUI.includes('不构成'),
    `errors=${cEcc.errors} warnings=${cEcc.warnings} infos=${cEcc.infos} summary="${String(cEcc.summary).slice(0, 80)}"`);
  const officialClaimRe = /(official|官方)\s*(DRC|ERC)[^。\n]{0,24}(passed|pass|通过|clean|sign[- ]?off)|(DRC|ERC)[^。\n]{0,16}(official|官方)[^。\n]{0,12}(通过|passed)/i;
  check('checks wording makes no official-DRC/ERC claim: disclaimer says OpenPCB static checks only, no official sign-off/PASS wording in checks UI or summary',
    !officialClaimRe.test(checksTabText) && !officialClaimRe.test(String(cEcc.summary || '')) && !/\bPASS\b/.test(checksTabText) && !/已通过|签核通过|官方检查通过/.test(checksTabText) && cEcc.official === false,
    `summary="${String(cEcc.summary).slice(0, 100)}"; findings=${cEcc.findings.length}`);
  report.data.checksEcc = cEcc;

  // ---------- complex multi-page + switch token checks ----------
  const complexPath = P('complex_hierarchy');
  await openProject(complexPath);
  const complexProj = (await kic()).project;
  const complexHttp = await httpSuite(complexProj, 'complex');
  await tokenSwitchChecks(eccHttp.si, complexProj, 'ecc83-pp.kicad_pcb', 'ecc83→complex');
  await page.click('[data-testid="kicad-tree-workflow"]');
  await waitCss('[data-testid="wf-data"]', 30000);
  const aComplex = await waitAnalysis(complexProj.projectId);
  await sleep(400);
  await shot('e2e-08-data-complex-multi-page');
  check('complex multi-page: 39 matched / 29 PCB-only, partial nets, 48 exact, repeated-sheet diagnostic “重复子页”',
    aComplex.mapping.matched === 39 && aComplex.mapping.pcbOnly === 29 && aComplex.comparison.partial === true && aComplex.comparison.exact === 48 && aComplex.diagnostics.join(' ').includes('重复子页'),
    JSON.stringify({ mapping: aComplex.mapping, cmp: aComplex.comparison, diag: aComplex.diagnostics.slice(0, 3) }));
  await clickTab('checks', 'wf-checks');
  await sleep(300);
  const cComplex = (await analysisBrief()).checks;
  check('complex checks: 29 warnings (PCB-only), 0 errors; no invented footprint mismatch (OP-MAP-FOOTPRINT-MISMATCH absent)',
    cComplex.errors === 0 && cComplex.warnings === 29 && cComplex.findings.every((f) => f.ruleId !== 'OP-MAP-FOOTPRINT-MISMATCH'),
    `errors=${cComplex.errors} warnings=${cComplex.warnings} findings=${cComplex.findings.length}`);
  report.data.complex = { mapping: aComplex.mapping, comparison: aComplex.comparison, diagnostics: aComplex.diagnostics.slice(0, 6), checks: { errors: cComplex.errors, warnings: cComplex.warnings }, timings: aComplex.timings };

  // ---------- known-issues ----------
  await openProject(KNOWN);
  const knownProj = (await kic()).project;
  const knownHttp = await httpSuite(knownProj, 'known-issues');
  await page.click('[data-testid="kicad-tree-workflow"]');
  await waitCss('[data-testid="wf-data"]', 30000);
  const aKnown = await waitAnalysis(knownProj.projectId);
  await page.click('[data-testid="wf-data-filter-issues"]');
  await sleep(350);
  await shot('e2e-09-data-known-issues');
  await clickTab('checks', 'wf-checks');
  await sleep(350);
  const kText = await readText('[data-testid="wf-checks-findings"]');
  const cKnown = (await analysisBrief()).checks;
  await shot('e2e-10-static-checks-known-issues');
  check('known-issues (OpenPCB static checks): 2 errors / 7 warnings; covers 22uF mismatch, OP-PCB-DUP-REF, Net-(U1B-K) unrouted, missing footprint',
    cKnown.errors === 2 && cKnown.warnings === 7 && kText.includes('22uF') && kText.includes('OP-PCB-DUP-REF') && kText.includes('Net-(U1B-K)'),
    `errors=${cKnown.errors} warnings=${cKnown.warnings} rules=${[...new Set(cKnown.findings.map((f) => f.ruleId))].join(',')}`);
  report.data.known = { errors: cKnown.errors, warnings: cKnown.warnings, rules: [...new Set(cKnown.findings.map((f) => f.ruleId))], messages: cKnown.findings.map((f) => `${f.severity}:${f.ruleId}:${f.message}`).slice(0, 12) };

  // ---------- kit: 4-layer data, Gerber export hardening, CAM replay ----------
  const kitPath = P('kit-dev-coldfire-xilinx_5213');
  await openProject(kitPath);
  const kitProj = (await kic()).project;
  const kitHttp = await httpSuite(kitProj, 'kit');
  await page.click('[data-testid="kicad-tree-workflow"]');
  await waitCss('[data-testid="wf-data"]', 30000);
  const aKit = await waitAnalysis(kitProj.projectId);
  check('kit: 4-layer stack, 160/160 mapped, 6 netlist mismatches, 17 unresolved bus items, partial nets',
    JSON.stringify(aKit.pcb.copperLayers) === JSON.stringify(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']) && aKit.mapping.matched === 160 && aKit.comparison.mismatchedPins === 6 && aKit.comparison.partial === true && aKit.unresolvedBusCount === 17,
    JSON.stringify({ layers: aKit.pcb.copperLayers, mapping: aKit.mapping, mismatchedPins: aKit.comparison.mismatchedPins, partial: aKit.comparison.partial, bus: aKit.unresolvedBusCount }));

  await clickTab('export', 'wf-export');
  const gerber = await waitFor('kit Gerber preview', async () => { const b = await analysisBrief(); return b.gerber && b.phase === 'ready' ? b.gerber : null; }, 120000, 300);
  const notCertifiedUI = await readText('[data-testid="wf-export-not-certified"]');
  const valStateUI = await readText('[data-testid="wf-export-validation-state"]');
  await sleep(400);
  await shot('e2e-11-gerber-drill-preview');
  check('kit Gerber/Excellon preview: 12 payload files, structural validation ok, PTH=526, certified=false',
    gerber.validation.ok === true && gerber.files.length === 12 && gerber.pthHits === 526 && gerber.certified === false && valStateUI.includes('通过'),
    `files=${gerber.files.length} ok=${gerber.validation.ok} pth=${gerber.pthHits} certified=${gerber.certified} validation="${valStateUI}"`);
  check('export wording: NOT manufacturing-approved label present (“不可直接用于投产”, not KiCad official, not CAM-signed-off); no fabrication-approval claim',
    notCertifiedUI.includes('不可直接用于投产') && notCertifiedUI.includes('不是 KiCad 官方输出') && /not manufacturing-certified/i.test(gerber.notice || '') && !/可直接投产|manufacturing approved|manufacturing-ready/i.test(notCertifiedUI),
    `banner="${notCertifiedUI.slice(0, 120)}" notice="${String(gerber.notice || '').slice(0, 80)}"`);
  report.data.kit = { analysis: { mapping: aKit.mapping, comparison: aKit.comparison, copperLayers: aKit.pcb.copperLayers, unresolvedBusCount: aKit.unresolvedBusCount, timings: aKit.timings }, gerber: { files: gerber.files.length, pthHits: gerber.pthHits, npthHits: gerber.npthHits, validationOk: gerber.validation.ok, certified: gerber.certified, notice: gerber.notice } };

  // export inside the original project root must be refused (Gerber bundle + BOM file, nothing written)
  const badDir = path.join(aKit.root, 'evil-export');
  const badBom = path.join(aKit.root, 'evil.csv');
  const badExport = await page.evaluate(({ d }) => window.__openpcbP1.exportTo(d, 'x').then(() => 'OK').catch((e) => String((e && e.message) || e)), { d: aKit.root });
  const badBomRes = await page.evaluate(({ p }) => window.__openpcbP1.exportBomTo(p, true).then(() => 'OK').catch((e) => String((e && e.message) || e)), { p: badBom });
  check('export inside the original project directory is refused (Gerber bundle & BOM file); nothing written, explicit error',
    badExport !== 'OK' && badBomRes !== 'OK' && !fs.existsSync(badDir) && !fs.existsSync(badBom),
    `${String(badExport).slice(0, 60)} | ${String(badBomRes).slice(0, 60)}`);
  report.security.exportIntoProject = { badExport: String(badExport).slice(0, 300), badBom: String(badBomRes).slice(0, 300), badDirExists: fs.existsSync(badDir), badBomExists: fs.existsSync(badBom) };

  // UNC / device export destinations must be refused with the explicit UNC/device message
  const uncExp = {};
  const leBeforeUnc = (await p1Brief()).lastExport;
  uncExp.gerberUnc = await page.evaluate(() => window.__openpcbP1.exportTo('\\\\localhost\\c$\\temp', 'e2e-unc').then(() => 'OK').catch((e) => String((e && e.message) || e)));
  uncExp.bomUnc = await page.evaluate(() => window.__openpcbP1.exportBomTo('\\\\?\\C:\\temp\\e2e-unc-bom.csv', true).then(() => 'OK').catch((e) => String((e && e.message) || e)));
  uncExp.gerberDevice = await page.evaluate(() => window.__openpcbP1.exportTo('\\\\.\\PhysicalDrive0', 'e2e-dev').then(() => 'OK').catch((e) => String((e && e.message) || e)));
  const leAfterUnc = (await p1Brief()).lastExport;
  uncExp.lastExportUnchanged = JSON.stringify(leBeforeUnc) === JSON.stringify(leAfterUnc) && leAfterUnc === null;
  check('UNC/device export destinations refused with explicit UNC/设备路径 message (Gerber dir + BOM file + device path); no export recorded/written',
    /UNC\/设备路径/.test(uncExp.gerberUnc) && /UNC\/设备路径/.test(uncExp.bomUnc) && uncExp.gerberDevice !== 'OK' && /UNC\/设备路径/.test(uncExp.gerberDevice) && uncExp.lastExportUnchanged === true && !fs.existsSync(path.join(EXPORTS, 'e2e-unc')),
    JSON.stringify(uncExp).slice(0, 360));
  report.security.uncExport = uncExp;

  // UNC/device import paths through the automation hook: rejected, previous project kept, error surfaced
  const uncOpen = [];
  for (const p of ['\\\\localhost\\c$\\Windows', '//localhost/share', '\\\\?\\C:\\Windows', '\\\\.\\PhysicalDrive0']) {
    const before = await kic();
    let res;
    try { res = await page.evaluate(async (pp) => { try { const ok = await window.__openpcbKicad.openPath(pp); return { ok: !!ok }; } catch (e) { return { threw: true, error: String((e && e.message) || e) }; } }, p); } catch (e) { res = { threw: true, error: String((e && e.message) || e) }; }
    await sleep(450);
    const st = await page.evaluate(() => { const s = window.__openpcbKicad.state(); const e = document.querySelector('[data-testid="kicadview-store-error"]'); return { phase: s.phase, root: s.project ? s.project.root : null, error: s.error || null, errorUI: e ? e.innerText.trim().slice(0, 320) : null }; });
    uncOpen.push({ path: p, result: res, phase: st.phase, error: st.error, errorUI: st.errorUI, kept: !!before.project && norm(before.project.root) === norm(st.root), root: st.root });
    const dismiss = page.locator('[data-testid="kicadview-store-error-dismiss"]');
    if ((await dismiss.count()) > 0) { try { await dismiss.first().click({ timeout: 3000 }); } catch { /* ignore */ } await sleep(250); }
  }
  report.security.uncImport = uncOpen;
  check('UNC/device import paths via openPath rejected (4 forms); previous kit project stays open; explicit error surfaced; no crash',
    uncOpen.every((u) => u.result.ok === false && u.kept === true && !!u.phase && !!u.error && u.result.threw !== true),
    uncOpen.map((u) => `${u.path} → ${String(u.error || '').slice(0, 28)}… kept=${u.kept}`).join(' | '));

  // kit export → artifacts/p1_005/evidence/tests/e2e/exports/e2e-kit
  const kitDir = path.join(EXPORTS, 'e2e-kit');
  if (fs.existsSync(kitDir)) fs.rmSync(kitDir, { recursive: true, force: true });
  const kitRes1 = await page.evaluate((d) => window.__openpcbP1.exportTo(d, 'e2e-kit', false), EXPORTS);
  const kitFiles1 = fs.readdirSync(kitDir).sort();
  const kitSums = fs.readFileSync(path.join(kitDir, 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/);
  let sumsOk = true;
  const sumMismatch = [];
  for (const line of kitSums) {
    const m = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!m || !fs.existsSync(path.join(kitDir, m[2])) || shaFile(path.join(kitDir, m[2])) !== m[1]) { sumsOk = false; sumMismatch.push(line.slice(0, 80)); }
  }
  const resultShaOk = (kitRes1.files || []).every((f) => fs.existsSync(f.path) && f.sha256 === shaFile(f.path));
  check('kit export (exports/e2e-kit): 13 files on disk (12 payload + SHA256SUMS.txt); SHA256SUMS verifies every file; result sha256 matches disk',
    kitFiles1.length === 13 && kitSums.length === 12 && sumsOk && resultShaOk && kitRes1.files.length === 13,
    `files=${kitFiles1.length} sums=${kitSums.length} sumsOk=${sumsOk} resultShaOk=${resultShaOk}${sumMismatch.length ? ' mismatch=' + sumMismatch.join(';') : ''}`);
  const exportResultUI = await readText('[data-testid="wf-export-result"]');
  const checksumRows = await page.locator('[data-testid="wf-export-checksums"] tbody tr').count();
  check('export result UI shows destination + SHA256SUMS manifest + 13 checksum rows',
    exportResultUI.includes('SHA256SUMS.txt') && checksumRows === 13, `checksumRows=${checksumRows} ui="${exportResultUI.slice(0, 100)}"`);
  await shot('e2e-12-export-checksums');

  // conflict on existing dir
  const beforeConflict = treeOf(kitDir);
  await page.evaluate((d) => window.__openpcbP1.exportTo(d, 'e2e-kit', false), EXPORTS).catch(() => {});
  const conflictErr = await waitFor('Gerber conflict error', async () => { const s = await p1Brief(); return s.exportError && s.exportError.includes('冲突') ? s.exportError : null; }, 15000);
  const afterConflict = treeOf(kitDir);
  const exportErrUI = await readText('[data-testid="wf-export-error"]');
  await shot('e2e-13-export-conflict');
  check('re-export into existing e2e-kit dir without overwrite refused (冲突): directory tree unchanged, UI error shown',
    conflictErr.includes('冲突') && afterConflict.treeSha === beforeConflict.treeSha && exportErrUI.includes('冲突'),
    `error="${conflictErr.slice(0, 80)}" treeSame=${afterConflict.treeSha === beforeConflict.treeSha}`);

  // explicit overwrite cleans stale file + fresh checksums
  fs.writeFileSync(path.join(kitDir, 'stale-file.txt'), 'stale\n');
  const kitRes2 = await page.evaluate((d) => window.__openpcbP1.exportTo(d, 'e2e-kit', true), EXPORTS);
  const kitFiles2 = fs.readdirSync(kitDir).sort();
  const kitSums2 = fs.readFileSync(path.join(kitDir, 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/);
  let sums2Ok = true;
  for (const line of kitSums2) { const m = /^([0-9a-f]{64})  (.+)$/.exec(line); if (!m || shaFile(path.join(kitDir, m[2])) !== m[1]) sums2Ok = false; }
  check('explicit overwrite replaces e2e-kit cleanly: stale file removed, 13 files, SHA256SUMS consistent, overwrite=true',
    kitFiles2.length === 13 && !kitFiles2.includes('stale-file.txt') && kitSums2.length === 12 && sums2Ok && kitRes2.overwrite === true,
    `files=${kitFiles2.length} sums=${kitSums2.length} sumsOk=${sums2Ok}`);

  // KiCad WebView CAM replay with the final exported files (under enforced CSP)
  const sdkFiles = kitFiles2.filter((f) => /\.(gbr|drl)$/i.test(f)).map((name) => ({ name, content: fs.readFileSync(path.join(kitDir, name), 'utf8') }));
  const cam = await sdkCamLoad(sdkFiles, 'e2e-14-export-kicad-webview-cam');
  report.sdkCam.kit = { ...cam, fileCount: sdkFiles.length };
  core.camReplay = cam.ok === true;
  check('KiCad WebView 2.0.5 (sdkCam) independent parser loads the final kit Gerber/Excellon files (9 .gbr + 2 .drl = 11; manifest.json is not CAM input) and renders manufacturing view under CSP',
    cam.ok === true && sdkFiles.length === 11, cam.ok ? `ms=${cam.ms} files=${sdkFiles.length} view=${JSON.stringify(cam.viewOk)} stats=${JSON.stringify(cam.stats)}` : String(cam.error));
  report.data.kit.export = { dir: relTo(kitDir), files: kitFiles2.length, bytes: kitRes1.files.reduce((n, f) => n + f.bytes, 0), sha256sums: kitSums2.length, conflictRefused: true, overwriteOk: true, filesList: kitFiles2 };

  // ---------- transactions on an ecc83 working copy ----------
  const tTx = Date.now();
  await openProject(P('ecc83'));
  await page.click('[data-testid="kicad-tree-tx"]');
  await waitCss('[data-testid="wf-tx"]', 30000);
  await waitAnalysis((await kic()).project.projectId);
  await sleep(350);
  // clear any previously selected workspace (P1-002/P1-005 runs leave workspaces in app-data) so this run creates its own copy
  let pb = await p1Brief();
  if (pb.workspace) {
    await page.click('[data-testid="wf-tx-clear"]');
    await waitFor('workspace selection cleared', async () => (await p1Brief()).workspace === null, 20000);
  }
  const origPcb = P('ecc83/ecc83-pp.kicad_pcb');
  const origSch = P('ecc83/ecc83-pp.kicad_sch');
  const origHashes = { pcb: shaFile(origPcb), sch: shaFile(origSch) };
  const origEccTree = treeOf(P('ecc83'));
  await page.click('[data-testid="wf-tx-create"]');
  const wsState = await waitFor('workspace + copy opened + analysis reloaded', async () => {
    const s = await p1Brief(); const k = await kic();
    return s.workspace && k.project && norm(k.project.root) === norm(s.workspace.root) && s.phase === 'ready' && s.analysisFor === k.project.projectId ? { s, k } : null;
  }, 150000, 300);
  const ws = wsState.s.workspace;
  const wsPcbPath = path.join(ws.root, 'ecc83-pp.kicad_pcb');
  const wsSchPath = path.join(ws.root, 'ecc83-pp.kicad_sch');
  await waitCss('[data-testid="wf-tx-workspace"]', 15000);
  await sleep(500);
  await shot('e2e-15-tx-workspace');
  check('working copy created under app-data p1_workspaces with its own id; source = ecc83 original; copy opened with analysis ready',
    /p1_workspaces/i.test(ws.root) && norm(ws.source_root) === norm(P('ecc83')) && ws.file_count >= 10 && norm(wsState.k.project.root) === norm(ws.root) && /^ecc83-/.test(ws.workspace_id),
    `id=${ws.workspace_id} root=${ws.root} files=${ws.file_count} bytes=${ws.total_bytes}`);
  report.data.tx = { workspace: ws, originalHashes: origHashes, originalTree: origEccTree.treeSha };

  // cancel path
  await page.selectOption('[data-testid="wf-tx-kind"]', 'pcb_set_property');
  await page.selectOption('[data-testid="wf-tx-ref"]', 'R1');
  await page.fill('[data-testid="wf-tx-value"]', '9.9K');
  await page.click('[data-testid="wf-tx-plan-btn"]');
  await waitCss('[data-testid="wf-tx-plan"]', 20000);
  const planUnchanged = shaFile(wsPcbPath) === origHashes.pcb;
  await page.click('[data-testid="wf-tx-cancel"]');
  const cancelled = await waitFor('planned tx cancelled', async () => { const s = await p1Brief(); return s.txRecords.length === 1 && s.txRecords[0].state === 'cancelled' && s.txPlan === null ? s : null; }, 20000);
  check('cancel path: plan preview does not write; cancel records state=cancelled, workspace file unchanged, no incomplete banner',
    planUnchanged && shaFile(wsPcbPath) === origHashes.pcb && (await page.locator('[data-testid="wf-tx-incomplete"]').count()) === 0,
    `tx=${cancelled.txRecords[0].tx_id} state=${cancelled.txRecords[0].state}`);

  // tx1: multi-file sync Value 1.5K → 2.2K
  await page.selectOption('[data-testid="wf-tx-kind"]', 'sync_value');
  await page.selectOption('[data-testid="wf-tx-ref"]', 'R1');
  await page.fill('[data-testid="wf-tx-value"]', '2.2K');
  await page.click('[data-testid="wf-tx-plan-btn"]');
  await waitCss('[data-testid="wf-tx-plan"]', 20000);
  await sleep(300);
  const diffPcb = await readText('[data-testid="wf-tx-diff-ecc83-pp_kicad_pcb"]');
  const diffSch = await readText('[data-testid="wf-tx-diff-ecc83-pp_kicad_sch"]');
  const planFiles = await page.locator('[data-testid^="wf-tx-plan-file-"]').count();
  const shaAfterCount = await page.locator('[data-testid^="wf-tx-sha-after-"]').count();
  const planPreviewOk = (diffPcb + diffSch).includes('1.5K') && (diffPcb + diffSch).includes('2.2K') && planFiles === 2 && shaAfterCount === 2 && shaFile(wsPcbPath) === origHashes.pcb;
  await shot('e2e-16-tx-diff-preview');
  check('tx1 plan: multi-file diff preview (PCB + schematic) with before/after SHA-256, plan files=2; no file written yet',
    planPreviewOk, `files=${planFiles} shaAfter=${shaAfterCount} pcbDiff=${diffPcb.length}ch schDiff=${diffSch.length}ch`);
  await page.click('[data-testid="wf-tx-commit"]');
  const afterC1 = await waitFor('tx1 committed + analysis reloaded (R1=2.2K)', async () => {
    const s = await p1Brief(); const a = await analysisBrief(); const k = await kic();
    return s.txRecords.filter((r) => r.state === 'committed').length === 1 && s.phase === 'ready' && s.analysisFor === k.project.projectId && s.txPlan === null && a.mapping?.r1?.value === '2.2K' ? { s, a } : null;
  }, 150000, 300);
  const tx1Id = afterC1.s.txRecords.find((r) => r.state === 'committed').tx_id;
  check('tx1 commit: R1 Value 1.5K→2.2K in BOTH PCB + schematic (analysis reloaded); original ecc83 byte-identical',
    fs.readFileSync(wsPcbPath, 'utf8').includes('2.2K') && fs.readFileSync(wsSchPath, 'utf8').includes('2.2K') && shaFile(origPcb) === origHashes.pcb && shaFile(origSch) === origHashes.sch && afterC1.a.mapping.r1.value === '2.2K',
    `tx=${tx1Id} R1=${afterC1.a.mapping.r1.value} pcbHas=${fs.readFileSync(wsPcbPath, 'utf8').includes('2.2K')}`);

  // tx2: DNP yes
  await page.selectOption('[data-testid="wf-tx-kind"]', 'sch_set_dnp');
  await page.selectOption('[data-testid="wf-tx-ref"]', 'R1');
  await page.selectOption('[data-testid="wf-tx-value"]', 'yes');
  await page.click('[data-testid="wf-tx-plan-btn"]');
  await waitCss('[data-testid="wf-tx-plan"]', 20000);
  await page.click('[data-testid="wf-tx-commit"]');
  const afterC2 = await waitFor('tx2 committed + analysis reloaded (R1 DNP=true)', async () => {
    const s = await p1Brief(); const a = await analysisBrief(); const k = await kic();
    return s.txRecords.filter((r) => r.state === 'committed').length === 2 && s.phase === 'ready' && s.analysisFor === k.project.projectId && a.mapping?.r1?.dnp === true ? { s, a } : null;
  }, 150000, 300);
  const tx2Id = afterC2.s.txRecords.find((r) => r.state === 'committed' && r.tx_id !== tx1Id).tx_id;
  check('tx2 commit (sch_set_dnp): R1 DNP=true; BOM dnpCount reflects it; original still untouched',
    afterC2.a.mapping.r1.dnp === true && (afterC2.a.bomState?.dnpCount ?? 0) >= 1 && shaFile(origPcb) === origHashes.pcb && shaFile(origSch) === origHashes.sch,
    `tx=${tx2Id} dnp=${afterC2.a.mapping.r1.dnp} bomDnp=${afterC2.a.bomState?.dnpCount}`);

  // undo tx2, undo tx1, redo tx1, redo tx2 (real UI buttons)
  const idxOf = (s, id) => s.txRecords.findIndex((r) => r.tx_id === id);
  let st = await p1Brief();
  await page.click(`[data-testid="wf-tx-undo-${idxOf(st, tx2Id)}"]`);
  await waitFor('tx2 undone (DNP=false)', async () => { const s = await p1Brief(); const a = await analysisBrief(); const k = await kic(); return s.txRecords.find((r) => r.tx_id === tx2Id)?.state === 'undone' && s.phase === 'ready' && s.analysisFor === k.project.projectId && a.mapping?.r1?.dnp === false ? s : null; }, 150000, 300);
  st = await p1Brief();
  await page.click(`[data-testid="wf-tx-undo-${idxOf(st, tx1Id)}"]`);
  await waitFor('tx1 undone (R1=1.5K)', async () => { const s = await p1Brief(); const a = await analysisBrief(); const k = await kic(); return s.txRecords.find((r) => r.tx_id === tx1Id)?.state === 'undone' && s.phase === 'ready' && s.analysisFor === k.project.projectId && a.mapping?.r1?.value === '1.5K' ? s : null; }, 150000, 300);
  check('undo tx2 then tx1 → R1 back to 1.5K, DNP false; workspace PCB + schematic bytes equal the original files',
    shaFile(wsPcbPath) === origHashes.pcb && shaFile(wsSchPath) === origHashes.sch, `pcbSame=${shaFile(wsPcbPath) === origHashes.pcb} schSame=${shaFile(wsSchPath) === origHashes.sch}`);
  st = await p1Brief();
  await page.click(`[data-testid="wf-tx-redo-${idxOf(st, tx1Id)}"]`);
  await waitFor('tx1 redone (R1=2.2K)', async () => { const s = await p1Brief(); const a = await analysisBrief(); return s.txRecords.find((r) => r.tx_id === tx1Id)?.state === 'committed' && a.mapping?.r1?.value === '2.2K' ? s : null; }, 150000, 300);
  st = await p1Brief();
  await page.click(`[data-testid="wf-tx-redo-${idxOf(st, tx2Id)}"]`);
  const afterRedo = await waitFor('tx2 redone (R1 DNP=true)', async () => { const s = await p1Brief(); const a = await analysisBrief(); return s.txRecords.find((r) => r.tx_id === tx2Id)?.state === 'committed' && a.mapping?.r1?.dnp === true && a.mapping?.r1?.value === '2.2K' ? { s, a } : null; }, 150000, 300);
  await sleep(350);
  await shot('e2e-17-tx-records-undo-redo');
  check('redo tx1 + tx2 → R1 2.2K + DNP yes; undo/redo counts recorded; original ecc83 byte-identical; workspace holds both changes',
    afterRedo.a.mapping.r1.value === '2.2K' && afterRedo.s.txRecords.filter((r) => [tx1Id, tx2Id].includes(r.tx_id)).every((r) => r.undo_count >= 1 && r.redo_count >= 1) && shaFile(origPcb) === origHashes.pcb && shaFile(origSch) === origHashes.sch && fs.readFileSync(wsSchPath, 'utf8').includes('(dnp yes)'),
    `records=${afterRedo.s.txRecords.map((r) => `${r.state}:u${r.undo_count}/r${r.redo_count}`).join(',')}`);

  // external modification conflict at plan time
  const preConflict = fs.readFileSync(wsPcbPath);
  fs.appendFileSync(wsPcbPath, '\n; external edit by P1-005 E2E conflict test\n', 'utf8');
  await page.selectOption('[data-testid="wf-tx-kind"]', 'pcb_set_property');
  await page.selectOption('[data-testid="wf-tx-ref"]', 'R1');
  await page.fill('[data-testid="wf-tx-value"]', '3.3K');
  await page.click('[data-testid="wf-tx-plan-btn"]');
  const conflict = await waitFor('external-modification conflict error', async () => { const s = await p1Brief(); return s.txError && s.txError.includes('冲突') ? s.txError : null; }, 25000);
  const conflictState = await p1Brief();
  const conflictPlanFiles = await page.locator('[data-testid^="wf-tx-plan-file-"]').count();
  check('conflict: externally modified workspace PCB detected at plan time (冲突); no plan created, file not overwritten',
    conflict.includes('冲突') && conflictState.txPlan === null && conflictPlanFiles === 0 && shaFile(wsPcbPath) !== origHashes.pcb,
    `error="${conflict.slice(0, 90)}" planFiles=${conflictPlanFiles}`);
  fs.writeFileSync(wsPcbPath, preConflict);
  await page.evaluate(() => window.__openpcbP1.refreshTx());
  await sleep(300);

  // export into the working-copy directory is refused (Gerber + BOM), nothing written
  const wsEvilDir = path.join(ws.root, 'evil-ws-export');
  const wsEvilBom = path.join(ws.root, 'evil-ws-bom.csv');
  const wsEvil = await page.evaluate(({ d }) => window.__openpcbP1.exportTo(d, 'evil-ws-export').then(() => 'OK').catch((e) => String((e && e.message) || e)), { d: ws.root });
  const wsEvilBomRes = await page.evaluate(({ p }) => window.__openpcbP1.exportBomTo(p, true).then(() => 'OK').catch((e) => String((e && e.message) || e)), { p: wsEvilBom });
  check('export inside working-copy directory refused (Gerber bundle & BOM file); nothing written, explicit error',
    wsEvil !== 'OK' && wsEvilBomRes !== 'OK' && !fs.existsSync(wsEvilDir) && !fs.existsSync(wsEvilBom),
    `${String(wsEvil).slice(0, 60)} | ${String(wsEvilBomRes).slice(0, 60)}`);
  report.security.exportIntoWorkspace = { wsEvil: String(wsEvil).slice(0, 300), wsEvilBom: String(wsEvilBomRes).slice(0, 300), wsEvilDirExists: fs.existsSync(wsEvilDir), wsEvilBomExists: fs.existsSync(wsEvilBom) };

  report.data.tx.records = (await p1Brief()).txRecords;
  check('after normal tx phase: original ecc83 byte-identical; workspace still has tx1+tx2 changes (2.2K + DNP yes)',
    shaFile(origPcb) === origHashes.pcb && shaFile(origSch) === origHashes.sch && fs.readFileSync(wsPcbPath, 'utf8').includes('2.2K') && fs.readFileSync(wsSchPath, 'utf8').includes('(dnp yes)'));
  const wsProj = (await kic()).project;
  const wsSi = serverInfo(wsProj);

  // close working-copy project → idle retention fix + token invalidation
  await closeProject();
  const idle = await page.evaluate(() => {
    const s = window.__openpcbP1.state(); const k = window.__openpcbKicad.state();
    return { analysis: !!s.analysis, bom: !!s.bom, gerber: !!s.gerber, analysisFor: s.analysisFor ?? null, phase: s.phase, error: s.error ?? null, workspace: s.workspace ? s.workspace.workspace_id : null, txRecords: (s.txRecords || []).length, kicadProject: !!k.project, kicadPhase: k.phase };
  });
  const afterClose = await httpRaw(wsSi.port, `/p/${wsSi.token}/${encodeURI(wsSi.file)}`);
  const afterCloseRoot = await httpRaw(wsSi.port, `/p/${wsSi.token}/`);
  report.http.tokenAfterClose = { status: afterClose.status, root: afterCloseRoot.status, port: wsSi.port, leak: looksLeaked(afterClose.body) || afterClose.body.includes('(kicad_pcb') };
  check('P1-005 idle-retention fix: closing the project clears analysis/BOM/Gerber (analysisFor=null, phase=idle) while workspace selection + tx records persist',
    idle.analysis === false && idle.bom === false && idle.gerber === false && idle.analysisFor === null && idle.phase === 'idle' && idle.workspace === ws.workspace_id && idle.txRecords >= 3 && idle.kicadProject === false,
    JSON.stringify(idle));
  check('local server: token invalidated when the project is closed (old URL → 404, no leak); kicad state returns to idle',
    afterClose.status === 404 && afterCloseRoot.status === 404 && report.http.tokenAfterClose.leak === false && idle.kicadPhase === 'idle',
    JSON.stringify(report.http.tokenAfterClose));

  // close → reopen original ecc83: original values untouched by copy transactions
  await openProject(P('ecc83'));
  await waitViewer('ecc83-reopen');
  await openWf('data');
  const aRe = await waitAnalysis((await kic()).project.projectId);
  await sleep(500);
  await shot('e2e-18-original-reopen');
  check('close → reopen original ecc83: R1 Value 1.5K / DNP false (copy transactions did not leak); original tree unchanged',
    aRe.mapping.r1?.value === '1.5K' && aRe.mapping.r1?.dnp === false && shaFile(origPcb) === origHashes.pcb && shaFile(origSch) === origHashes.sch && treeOf(P('ecc83')).treeSha === origEccTree.treeSha,
    `R1=${JSON.stringify(aRe.mapping.r1)} pcbSame=${shaFile(origPcb) === origHashes.pcb} schSame=${shaFile(origSch) === origHashes.sch}`);
  report.data.tx.afterReopen = aRe.mapping.r1;
  core.tx = true;
  report.timings.txMs = Date.now() - tTx;

  // ---------- zh-CN ⇄ English UI ----------
  const tI18n = Date.now();
  await clickTab('data', 'wf-data');
  const uiSnap = () => page.evaluate(() => {
    const txt = (sel) => { const e = document.querySelector(sel); return e ? e.innerText.trim().replace(/\s+/g, ' ') : null; };
    const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const tabs = [...document.querySelectorAll('[data-testid^="wf-tab-"]')].map((e) => { const r = e.getBoundingClientRect(); return { testid: e.getAttribute('data-testid'), text: e.innerText.trim().replace(/\s+/g, ' '), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), visible: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth + 1 }; });
    const lt = document.querySelector('[data-testid="lang-toggle"]');
    const langToggle = lt ? { innerText: lt.innerText.trim(), textContent: (lt.textContent || '').trim(), label: (lt.querySelector('.tb-label')?.textContent || '').trim(), title: lt.getAttribute('title'), ariaLabel: lt.getAttribute('aria-label'), w: Math.round(lt.getBoundingClientRect().width), h: Math.round(lt.getBoundingClientRect().height) } : null;
    return {
      locale: window.__openpcbStore.getState().ui.locale, langToggle,
      title: txt('[data-testid="wf-page"] h2'), subtitle: txt('.wf-subtitle'), tabs,
      sourceLine: txt('[data-testid="wf-source-line"]'), netSummary: txt('[data-testid="wf-data-net-summary"]'),
      dataH3: [...document.querySelectorAll('[data-testid="wf-data"] .wf-h3')].map((e) => e.innerText.trim().replace(/\s+/g, ' ')),
      overflow: { docScrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, bodyScrollW: document.body.scrollWidth, docScrollH: document.documentElement.scrollHeight, innerH: window.innerHeight },
      wfPage: rect('[data-testid="wf-page"]'), topbar: rect('header'), leftPanel: rect('aside.left-panel'),
      vw: window.innerWidth, vh: window.innerHeight,
    };
  });
  // collect localized labels across the five tabs for a locale
  const collectLocaleTexts = async () => {
    const out = {};
    await clickTab('bom', 'wf-bom'); await waitCss('[data-testid="wf-bom-table"]', 15000); await sleep(200);
    out.bom = { source: await readText('[data-testid="wf-bom-source"]'), summary: await readText('[data-testid="wf-bom-summary"]'), rows: await countRows('wf-bom-row-') };
    await clickTab('checks', 'wf-checks'); await sleep(250);
    out.checks = { notOfficial: await readText('[data-testid="wf-checks-not-official"]'), summary: await readText('[data-testid="wf-checks-summary"]') };
    await clickTab('export', 'wf-export');
    await waitFor('export tab preview (locale sweep)', async () => { const a = await analysisBrief(); return a.gerber && a.phase === 'ready' ? a.gerber : null; }, 90000, 300);
    await sleep(200);
    out.export = { notCertified: await readText('[data-testid="wf-export-not-certified"]'), validationState: await readText('[data-testid="wf-export-validation-state"]') };
    await clickTab('tx', 'wf-tx'); await sleep(200);
    out.tx = { policy: await readText('[data-testid="wf-tx-policy"]'), workspaceLoaded: (await page.locator('[data-testid="wf-tx-workspace"]').count()) > 0 };
    await clickTab('data', 'wf-data'); await sleep(250);
    out.data = { netSummary: await readText('[data-testid="wf-data-net-summary"]'), h3: [...(await page.locator('[data-testid="wf-data"] .wf-h3').allInnerTexts())].map((s) => s.replace(/\s+/g, ' ').trim()) };
    return out;
  };
  let localeNow = await page.evaluate(() => window.__openpcbStore.getState().ui.locale);
  if (localeNow !== 'zh-CN') {
    await page.click('[data-testid="lang-toggle"]');
    await waitFor('locale zh-CN', async () => (await page.evaluate(() => window.__openpcbStore.getState().ui.locale)) === 'zh-CN', 8000);
  }
  const zh = await uiSnap();
  const zhTexts = await collectLocaleTexts();
  await sleep(300);
  await shot('e2e-19-ui-zh');
  // switch to English via topbar lang-toggle
  await page.click('[data-testid="lang-toggle"]');
  await waitFor('locale en', async () => (await page.evaluate(() => window.__openpcbStore.getState().ui.locale)) === 'en', 8000);
  await waitFor('English title', async () => ((await readText('[data-testid="wf-page"] h2')) || '').includes('Real-project engineering workflow'), 8000);
  await sleep(350);
  const en = await uiSnap();
  const enTexts = await collectLocaleTexts();
  await sleep(350);
  await shot('e2e-20-ui-en');
  // switch back to Chinese
  await page.click('[data-testid="lang-toggle"]');
  await waitFor('locale back to zh-CN', async () => (await page.evaluate(() => window.__openpcbStore.getState().ui.locale)) === 'zh-CN', 8000);
  await waitFor('Chinese title restored', async () => ((await readText('[data-testid="wf-page"] h2')) || '').includes('真实工程工作流'), 8000);
  await sleep(300);
  const zh2 = await uiSnap();
  const zh2Analysis = await analysisBrief();
  const allTabsVisible = (s) => s.tabs.length === 5 && s.tabs.every((t) => t.visible && t.w > 0 && t.h > 0);
  const tabText = (s, id) => s.tabs.find((t) => t.testid === id)?.text || '';
  check('i18n: topbar lang-toggle (data-testid=lang-toggle) switches zh-CN → en: heading, subtitle and all 5 workflow tabs/labels change to English',
    zh.locale === 'zh-CN' && en.locale === 'en' && zh.title.includes('真实工程工作流') && en.title === 'Real-project engineering workflow' &&
      zh.langToggle?.label === '中文' && en.langToggle?.label === 'EN' && zh.langToggle?.title === '切换语言' && en.langToggle?.title === 'Switch language' &&
      tabText(zh, 'wf-tab-data') === '工程数据 / 网络关联' && tabText(en, 'wf-tab-data') === 'Data / net association' &&
      tabText(zh, 'wf-tab-checks') === '检查' && tabText(en, 'wf-tab-checks') === 'Checks' &&
      tabText(zh, 'wf-tab-export') === 'Gerber / 钻孔' && tabText(en, 'wf-tab-export') === 'Gerber / drill' &&
      tabText(zh, 'wf-tab-tx') === '修改事务' && tabText(en, 'wf-tab-tx') === 'Transactions' &&
      en.netSummary.includes('Exact 13') && /OpenPCB parsed/.test(en.sourceLine) && /OpenPCB derived \(not official netlist\)/.test(en.sourceLine) && /KiCad official tools unavailable/.test(en.sourceLine) &&
      zh.subtitle.startsWith('基于真实 KiCad') && en.subtitle.startsWith('OpenPCB parsing'),
    `zh="${zh.title}" en="${en.title}" langLabel=${zh.langToggle?.label}→${en.langToggle?.label} langTitle=${zh.langToggle?.title}→${en.langToggle?.title} tabsEn=${en.tabs.map((t) => t.text).join(' | ')}`);
  check('i18n: English labels for BOM / checks disclaimer / export NOT-certified banner / tx policy are localized (not left in Chinese)',
    enTexts.checks.notOfficial.includes('NOT KiCad official DRC/ERC') && enTexts.checks.notOfficial.toLowerCase().includes('not electrical validation') && !/非 KiCad 官方/.test(enTexts.checks.notOfficial) &&
      enTexts.export.notCertified.includes('OpenPCB Preview Gerber: not KiCad official output') && enTexts.export.notCertified.includes('not for fabrication') && !/不可直接用于投产/.test(enTexts.export.notCertified) &&
      /OpenPCB|BOM/.test(enTexts.bom.source) && !/数据来源|器件|分组/.test(enTexts.bom.source) &&
      enTexts.tx.policy.length > 0 && enTexts.tx.policy !== zhTexts.tx.policy && !/原始工程只读|修改事务/.test(enTexts.tx.policy) &&
      enTexts.checks.notOfficial !== zhTexts.checks.notOfficial && enTexts.export.notCertified !== zhTexts.export.notCertified && enTexts.bom.source !== zhTexts.bom.source &&
      JSON.stringify(enTexts.data.h3) !== JSON.stringify(zhTexts.data.h3) && enTexts.data.netSummary.includes('Exact 13'),
    `checksEn="${enTexts.checks.notOfficial.slice(0, 70)}…" exportEn="${enTexts.export.notCertified.slice(0, 60)}…"`);
  check('i18n: under English the workflow logic still works (ecc83 data 15/15 + 13 exact, BOM 10 rows, checks summary localized, export preview valid, tx workspace card present)',
    enTexts.bom.rows === 10 && enTexts.checks.summary !== zhTexts.checks.summary && enTexts.export.validationState.length > 0 && enTexts.tx.workspaceLoaded === true && enTexts.data.netSummary.includes('Exact 13'),
    JSON.stringify({ bomRows: enTexts.bom.rows, exportState: enTexts.export.validationState, txWorkspace: enTexts.tx.workspaceLoaded, data: enTexts.data.netSummary }));
  check('i18n: switching to English does not break layout — all 5 tabs visible within the 1600px viewport, no horizontal overflow, workflow page width / topbar height stable',
    allTabsVisible(zh) && allTabsVisible(en) && en.overflow.docScrollW <= en.overflow.innerW + 1 && zh.overflow.docScrollW <= zh.overflow.innerW + 1 &&
      Math.abs(en.wfPage.w - zh.wfPage.w) <= 2 && Math.abs(en.topbar.h - zh.topbar.h) <= 2 && en.vw === 1600 && en.vh === 960,
    JSON.stringify({ zhOverflow: zh.overflow, enOverflow: en.overflow, wfPage: [zh.wfPage, en.wfPage], topbar: [zh.topbar, en.topbar], tabsEn: en.tabs.length }));
  check('i18n: switch back en → zh-CN restores the Chinese heading/tabs/toggle label; analysis intact (15/15, R1 1.5K) and locale persisted in store',
    zh2.locale === 'zh-CN' && zh2.title === zh.title && tabText(zh2, 'wf-tab-data') === '工程数据 / 网络关联' && tabText(zh2, 'wf-tab-checks') === '检查' && zh2.langToggle?.label === '中文' && zh2.langToggle?.title === '切换语言' &&
      zh2Analysis.mapping.matched === 15 && zh2Analysis.mapping.r1?.value === '1.5K',
    `title="${zh2.title}" headerTabs=${tabText(zh2, 'wf-tab-data')} | ${tabText(zh2, 'wf-tab-checks')} lang=${zh2.langToggle?.label}/${zh2.langToggle?.title} matched=${zh2Analysis.mapping?.matched} R1=${zh2Analysis.mapping?.r1?.value}`);
  report.i18n = {
    selectors: ['[data-testid="lang-toggle"] (TopBar button; toggles ui.locale zh-CN ⇄ en; title 切换语言/Switch language)', '[data-testid="lang-toggle"] .tb-label (textContent 中文/EN — CSS hides the label span at 1600px, so button innerText is empty)', '[data-testid="wf-page"] h2', '[data-testid="wf-tab-data"]', '[data-testid="wf-tab-bom"]', '[data-testid="wf-tab-checks"]', '[data-testid="wf-tab-export"]', '[data-testid="wf-tab-tx"]', '[data-testid="wf-source-line"]', '[data-testid="wf-data-net-summary"]', '[data-testid="wf-checks-not-official"]', '[data-testid="wf-export-not-certified"]', '[data-testid="wf-tx-policy"]', '[data-testid="wf-bom-source"]'],
    zh, en, zhRestored: zh2, zhTexts, enTexts,
  };
  report.timings.i18nMs = Date.now() - tI18n;
  check('language restored to zh-CN before remainder/final checks (default UI locale)', (await page.evaluate(() => window.__openpcbStore.getState().ui.locale)) === 'zh-CN');

  // CSP (e): app core under enforced CSP (flags collected from the real steps above)
  check('CSP (e): app core works under the enforced CSP — Pro View PCB + schematic + 3D (getRenderStats), workflow analysis + IPC, CAM replay, safe transactions commit/undo/redo + reopen',
    core.proView && core.schematic && core.threeD && core.workflow && core.ipc && core.camReplay && core.tx,
    JSON.stringify(core));
  report.csp.core = core;

  console.log(`[main] done at t=${elapsed()}s; checks=${report.checks.length}; failed=${failed}`);
}

/* --------------------------------- finalize ---------------------------------- */
let fatal = null;
try {
  await main();
} catch (e) {
  fatal = String((e && e.stack) || e);
  report.fatal = fatal;
  failed += 1;
  console.error('[FATAL]', e);
  try { if (page) await shot('e2e-99-failure'); } catch { /* ignore */ }
}
report.appClosed = false;
try {
  const graceful = await closeApp();
  const pids = appPids();
  report.appClosed = { graceful, remainingPids: pids };
  check('app closed by E2E after run and no openpcb-ai process remains', pids.length === 0, `graceful=${graceful} remaining=${pids.join(',') || 'none'}`);
} catch (e) {
  report.appClosed = { error: String((e && e.message) || e) };
  check('app closed by E2E after run and no openpcb-ai process remains', false, String(e.message || e));
}

// integrity (always)
try {
  const origAfter = treeOf(UI005);
  const p1001After = treeOf(P1001);
  report.data.originals.after = origAfter.treeSha;
  report.data.originals.p1_001TestProjectsAfter = p1001After.treeSha;
  check('original 124-file test-data tree unchanged after E2E (df9d1a15…); all paths+bytes identical',
    origAfter.files === 124 && origAfter.treeSha === report.data.originals.expected && origAfter.treeSha === report.data.originals.before,
    `files=${origAfter.files} tree=${origAfter.treeSha.slice(0, 16)}…`);
  check('P1-001 test-projects (known-issues fixture) tree unchanged after E2E',
    p1001After.treeSha === report.data.originals.p1_001TestProjectsBefore && p1001After.files === report.data.originals.p1_001TestProjectsFiles,
    `files=${p1001After.files} tree=${p1001After.treeSha.slice(0, 16)}…`);
  const eccPcbNow = shaFile(P('ecc83/ecc83-pp.kicad_pcb'));
  const eccSchNow = shaFile(P('ecc83/ecc83-pp.kicad_sch'));
  if (report.data.tx?.originalHashes) {
    check('original ecc83 PCB + schematic hashes unchanged; workspace working copy left only under app-data (original never written)',
      eccPcbNow === report.data.tx.originalHashes.pcb && eccSchNow === report.data.tx.originalHashes.sch,
      `pcb=${eccPcbNow.slice(0, 16)}… sch=${eccSchNow.slice(0, 16)}…`);
  } else {
    report.skippedChecks = [...(report.skippedChecks || []), 'original ecc83 PCB+schematic hash comparison skipped: run aborted before the tx phase (pre-tx hashes were not captured)'];
    console.log('[skip] original ecc83 hash comparison (run aborted before tx phase)');
  }
} catch (e) {
  report.integrityError = String((e && e.message) || e);
  check('original test-data tree unchanged after E2E', false, String(e.message || e));
}

// console / page error classification (expected CSP-blocked probe errors are listed, not hidden)
try {
  const benign = consoleMessages.filter((m) => m.type === 'error' && benignConsole.some((r) => r.test(m.text)));
  const rawErrors = consoleMessages.filter((m) => m.type === 'error' && !benignConsole.some((r) => r.test(m.text)));
  const cspRe = /Content Security Policy|Refused to (execute|evaluate|load|connect|frame)|unsafe-eval|EvalError: Refused/i;
  const win = report.csp.window;
  const cspErrors = rawErrors.filter((m) => cspRe.test(m.text) && win && m.at >= win.startAt - 100 && m.at <= win.endAt + 600);
  const unexpectedConsole = rawErrors.filter((m) => !cspErrors.includes(m));
  const pageTxt = pageErrors.map((e) => e.text);
  const benignPg = pageTxt.filter((t) => benignPage.some((r) => r.test(t)));
  const unexpectedPage = pageTxt.filter((t) => !benignPage.some((r) => r.test(t)));
  report.consoleErrors = rawErrors.map((m) => ({ at: m.at, type: m.type, text: m.text.slice(0, 500), classification: cspErrors.includes(m) ? 'expected-csp-probe' : 'unexpected' }));
  report.csp.expectedConsoleErrors = cspErrors.map((m) => ({ at: m.at, text: m.text.slice(0, 400) }));
  report.csp.consoleErrorCount = cspErrors.length;
  report.pageErrors = pageTxt.map((t) => t.slice(0, 500));
  report.unexpected = { consoleErrors: unexpectedConsole.map((m) => ({ at: m.at, text: m.text.slice(0, 500) })), pageErrors: unexpectedPage.map((t) => t.slice(0, 500)), benignConsole: benign.length, benignPage: benignPg.length };
  report.csp.preProbeViolationsInConsole = rawErrors.filter((m) => cspRe.test(m.text) && !(win && m.at >= win.startAt - 100)).map((m) => m.text.slice(0, 300));
  check(`0 unexpected page errors (expected CSP violations excluded; pageErrors=${unexpectedPage.length}, benign filtered=${benignPg.length})`,
    unexpectedPage.length === 0, unexpectedPage.slice(0, 3).join(' | '));
  check('0 unexpected console errors (only expected CSP-blocked probe errors excluded & listed; expected CSP console errors=' + cspErrors.length + ')',
    unexpectedConsole.length === 0, unexpectedConsole.slice(0, 3).map((m) => m.text.slice(0, 140)).join(' | '));
  if (report.csp.window) {
    check('expected CSP console violations were captured and listed separately (inline script / eval / external connect), no pre-probe CSP console error',
      cspErrors.length >= 3 && report.csp.preProbeViolationsInConsole.length === 0,
      `count=${cspErrors.length} samples=${cspErrors.map((m) => m.text.slice(0, 48)).join(' || ')}`);
  } else {
    report.skippedChecks = [...(report.skippedChecks || []), 'CSP console-violation classification skipped: CSP probe phase was not reached (run aborted earlier)'];
    console.log('[skip] CSP console-violation classification (probes not reached)');
  }
  report.csp.violationsCount = (report.csp.violations || []).length;
  report.csp.expectedByDirective = (report.csp.violations || []).reduce((acc, v) => { const k = v.effectiveDirective || '?'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
} catch (e) {
  report.consoleClassificationError = String((e && e.message) || e);
  check('console/page error classification', false, String(e.message || e));
}

// screenshot dimensions / existence (a failure screenshot e2e-99-failure.png may exist only for an aborted run)
try {
  const bad = [];
  const realShots = report.shots.filter((s) => !/99-failure/.test(s.name));
  for (const s of realShots) {
    const abs = path.join(ROOT, s.file);
    if (!fs.existsSync(abs) || s.width !== 1600 || s.height !== 960 || s.bytes < 15000) bad.push(`${s.name}:${s.width}x${s.height}/${s.bytes}B`);
  }
  const need = fatal ? 0 : 18;
  check(`all ${realShots.length} E2E screenshots are real 1600×960 PNGs (non-trivial size) under artifacts/p1_005/evidence/tests/screenshots/e2e-*.png`,
    realShots.length >= need && bad.length === 0, bad.length ? bad.join(', ') : realShots.map((s) => `${s.name}:${s.bytes}B`).join(' ').slice(0, 500));
} catch (e) {
  check('screenshot verification', false, String(e.message || e));
}

// always-insurance checks present in report
try {
  const stderrTxt = fs.existsSync(STDERR_LOG) ? fs.readFileSync(STDERR_LOG, 'utf8') : '';
  report.appStderr = { bytes: Buffer.byteLength(stderrTxt), tail: stderrTxt.slice(-1500) };
  report.environment.appdataAfter = readAppdataSnapshot();
  // cleanup throw-away WebView2 profile (best effort, app is closed)
  try { fs.rmSync(WV2, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* keep if locked; it lives under .work */ }
  report.environment.wv2Removed = !fs.existsSync(WV2);
} catch (e) { report.cleanupError = String((e && e.message) || e); }

report.finishedAt = new Date().toISOString();
report.durationSeconds = Number(((Date.now() - T0) / 1000).toFixed(1));
report.failedChecks = report.checks.filter((c) => !c.ok).map((c) => ({ name: c.name, detail: c.detail }));
report.total = report.checks.length;
report.passed = report.checks.filter((c) => c.ok).length;
report.failed = failed;
report.fatal = fatal || null;
fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');
fs.writeFileSync(path.join(EVID, 'e2e-report.json'), JSON.stringify(report, null, 2), 'utf8');
fs.writeFileSync(path.join(EVID, 'latest.json'), JSON.stringify({ runTag: RUN_TAG, finishedAt: report.finishedAt, report: relTo(REPORT_FILE), total: report.total, passed: report.passed, failed: report.failed, fatal: !!fatal, shots: report.shots.length, csp: { actualPolicy: report.csp.actualPolicy ? 'captured' : null, expectedConsoleErrors: report.csp.consoleErrorCount, unexpectedConsoleErrors: report.unexpected?.consoleErrors?.length ?? null }, threeD: report.data.threeD ? { ok: report.data.threeD.ok, stats: report.data.threeD.stats } : null }, null, 2), 'utf8');
console.log(`\nP1-005 E2E: ${report.passed}/${report.total} checks passed, failed=${failed}, shots=${report.shots.length}, duration=${report.durationSeconds}s, fatal=${!!fatal}`);
console.log(`report: ${relTo(REPORT_FILE)}`);
process.exit(failed ? 1 : 0);
