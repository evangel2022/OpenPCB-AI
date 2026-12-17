// SPDX-License-Identifier: Apache-2.0
// P1-005 WP6 — Level-A clean-environment test of the assembled rc.3 Release Candidate (Windows, Node 26).
//
// What "A-level" means here (and ONLY this): same Windows machine + same Windows user, but
//   * the RELEASE ZIP is extracted (not the source tree / target dir) to an independent directory OUTSIDE the
//     repo whose path contains Chinese characters + spaces, its SHA256SUMS verified, and the app is launched
//     from that extracted exe with cwd = extracted dir and a MINIMAL environment;
//   * %APPDATA%\\com.openpcb.ai and %LOCALAPPDATA%\\com.openpcb.ai are backed up (copy + delete, cross-volume)
//     and RESET, and WebView2 gets fresh user-data folders → no stale app data / cache / config / recents;
//   * Stage A: only CDP + fresh WebView2 env (NO OPENPCB_* at all) → default Pro View built-in Demo, empty workflow,
//     fresh app-data (no p1_workspaces, no recents);
//   * Stage B: test-only read allowlist (OPENPCB_KICAD_TEST_ROOTS) + fresh WebView2 → local test copies of real
//     ecc83 / complex_hierarchy + RC example + a stale-project copy are opened, workflow BOM/Gerber run, stale
//     copy is deleted after closing it to create a stale recent entry;
//   * Stage C: relaunch same profile with NO OPENPCB_* env at all → recents restored; reopen ecc83 FROM RECENT via
//     UI click, verify workflow data/BOM/Gerber in a Chinese+space path; switch to complex via recent (File menu);
//     click the stale recent → explicit error, previous project stays; close, relaunch again → recents still there.
//   * finally: app closed (no openpcb-ai left), app data restored from backup, %TEMP% working dir cleaned out.
//
// NOT TESTED (honest scope): Level B/C/D — a different/new Windows user profile, a VM, another device, a different
// OS, a clean OS image, or installation of any runtime. No virtualization, Developer Mode, system config, system
// install or new Windows user is created. WebView2 Runtime is a pre-existing SYSTEM dependency of this machine.
// Stage B's allowlist env exists for automation only (the real user path is the native folder dialog, which is
// not automatable here); the stale recent entry is created intentionally by deleting a temp test copy.
//
// P1-005 adaptation: outputs ONLY under artifacts/p1_005/evidence/tests/{e2e,screenshots}; rc.3 open-source payload checks added.
// Outputs (and ONLY these): artifacts/p1_005/evidence/tests/e2e/clean-env-report.json, artifacts/p1_005/evidence/tests/screenshots/clean-*.png,
// artifacts/p1_005/.work/clean-env/<stamp>/** (backup copy + report copy). The extracted app + test copies + WebView2
// profiles live under %TEMP% and are removed after the run. No P1-002/P1-005-baseline evidence is modified.
//
// HARNESS RULE: handle-safe waits only — no page.waitForSelector / page.$ / page.$$ / retained ElementHandle.
//
// Run: node scripts/p1_005-clean-env.mjs   (the app must NOT be running; the script launches + closes it itself)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const arg = (k, d) => { const a = process.argv.slice(2).find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const PORT = Number(arg('port', '9228'));
const ROOT = process.cwd();
const P1 = path.join(ROOT, 'artifacts/p1_005');
const REL = path.join(P1, 'release');
const NAME = 'OpenPCB-AI-0.3.0-rc.3-win-x64';
const EVID = path.join(P1, 'evidence/tests/e2e');
const SHOTS = path.join(P1, 'evidence/tests/screenshots');
const WORK = path.join(P1, '.work');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const RUN = path.join(WORK, 'clean-env', STAMP);
const BACKUP = path.join(RUN, 'backup');
const TMPROOT = path.join(os.tmpdir(), `OpenPCB P1-005 中文 路径 ${STAMP}`);
const TESTROOT = path.join(TMPROOT, '测试工程 中文 空格');
const WV2_A = path.join(TMPROOT, 'WebView2 配置 A');
const WV2_B = path.join(TMPROOT, 'WebView2 配置 B');
const REPORT_FILE = path.join(EVID, 'clean-env-report.json');
const STDERR_LOG = path.join(RUN, 'app-stderr.log');
const UI005 = path.resolve('artifacts/ui005/test-projects');
const UI005_BASE = path.join(ROOT, 'artifacts/p1_002/baseline-summary.json');
const APPDATA = path.join(process.env.APPDATA || '', 'com.openpcb.ai');
const LOCALAPPDATA = path.join(process.env.LOCALAPPDATA || '', 'com.openpcb.ai');

fs.mkdirSync(EVID, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(RUN, { recursive: true });
fs.mkdirSync(TMPROOT, { recursive: true });
fs.mkdirSync(TESTROOT, { recursive: true });
// clean stale clean-*.png from any earlier attempt so the screenshot set (and the 1600×960 check) reflects THIS run only
for (const f of fs.existsSync(SHOTS) ? fs.readdirSync(SHOTS) : []) if (/^clean-.*\.png$/i.test(f)) fs.rmSync(path.join(SHOTS, f), { force: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const shaFile = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const relTo = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const T0 = Date.now();
const elapsed = () => ((Date.now() - T0) / 1000).toFixed(1);

function pngSize(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return { width: 0, height: 0 };
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  } catch { return { width: 0, height: 0 }; }
}

// dir-relative manifest (for the app-data backup/restore equality proof)
function dirManifest(dir) {
  const map = new Map();
  const rec = (d, base) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(d, ent.name);
      const rel = path.relative(base, abs).replace(/\\/g, '/');
      if (ent.isDirectory()) rec(abs, base);
      else if (ent.isFile()) map.set(rel, shaFile(abs));
    }
  };
  rec(dir, dir);
  const tree = crypto.createHash('sha256');
  let bytes = 0;
  for (const rel of Array.from(map.keys()).sort()) {
    tree.update(`${rel}\0${map.get(rel)}\n`);
    bytes += fs.statSync(path.join(dir, rel)).size;
  }
  return { files: map.size, bytes, treeSha: tree.digest('hex') };
}

// ROOT-relative tree hash (same algorithm as P1-002 baseline for the 124-file ui005 test-data tree)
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
    tree.update(`${rel}\0${map.get(rel)}\n`);
    bytes += fs.statSync(path.join(ROOT, rel)).size;
  }
  return { files: map.size, bytes, treeSha: tree.digest('hex') };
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
  } catch { return []; }
}
function webviewProcCount() {
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', "(Get-Process -Name msedgewebview2 -ErrorAction SilentlyContinue | Measure-Object).Count"], { encoding: 'utf8', timeout: 15000, windowsHide: true }).trim();
    return Number(out) || 0;
  } catch { return 0; }
}

const report = {
  milestone: 'DSH-OPENPCB-P1-005',
  kind: 'WP6 Level-A clean-environment test (fresh app dirs, extracted rc.3 zip, independent Chinese+space dir, no test env in stages A/C)',
  level: 'A',
  startedAt: new Date().toISOString(),
  runTag: STAMP,
  port: PORT,
  envLevel: 'A only — same Windows machine + same Windows user; fresh app data + extracted zip + independent Chinese/space dir + no test env/allowlist in stages A/C; NOT TESTED: B/C/D (no new Windows user, no VM, no other device, no clean OS image, no virtualization installed)',
  checks: [],
  shots: [],
  timings: {},
  env: {},
  stageA: {}, stageB: {}, stageC: {}, restart: {},
  appdata: { before: {}, backupDir: relTo(BACKUP), backup: {}, reset: {}, afterStageA: {}, afterStageB: {}, afterC: {}, restore: {} },
  zip: {}, extraction: {}, errors: { console: [], page: [], warnings: [] },
  limitations: [
    'Level A only (same machine + same user); Level B/C/D NOT TESTED — no new Windows user, no VM, no other device, no clean OS image, no virtualization installed.',
    'WebView2 Runtime is a pre-existing system dependency on this machine; no runtime was installed/uninstalled.',
    'Stage B uses the test-only read allowlist OPENPCB_KICAD_TEST_ROOTS for automation; native folder/file picker dialogs are not automatable and were not re-CUA-tested. Stage C has no OPENPCB_* env and reopens from the recent list via real UI clicks.',
    'The stale recent entry is intentional: a temp copy of ecc83 was opened, closed, then deleted; clicking it again in Stage C produces the explicit “path moved/deleted” error.',
    'The UI-driven Stage C reopen exercises the same openFromPath/recent code path as File-menu/recent clicks; this is a real UI click on the recent row / menu item, not an automation-hook open.',
    'Extracted app, test copies and WebView2 profiles live under %TEMP% and are cleaned out after the run; the app-data backup copy is retained under artifacts/p1_005/.work/clean-env/<stamp>/backup.',
  ],
};
let failed = 0;
function check(name, ok, detail = '') {
  report.checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 900) });
  if (!ok) failed += 1;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
}

/* --------------------------------- app harness -------------------------------- */
let child = null;
let browser = null;
let page = null;
let stage = 'init';
let stderrBuf = '';
const allConsole = [];
const allPage = [];
const benignConsole = [/DevTools/i, /Autofill/i, /favicon/i, /Failed to load resource: net::ERR_FILE_NOT_FOUND/i];
const benignPage = [/ResizeObserver/i];
let APP_DIR = '';
let APP_EXE = '';
const envRecords = {};

function baseEnv() {
  // Minimal environment: only OS/user basics needed to resolve the executable, %TEMP%, appdata and WebView2.
  // Anything starting with OPENPCB_ or P1_ is deliberately NOT inherited.
  const src = process.env;
  const lower = new Map();
  for (const k of Object.keys(src)) lower.set(k.toLowerCase(), src[k]);
  const keep = ['SystemRoot', 'windir', 'SystemDrive', 'ComSpec', 'PATHEXT', 'PATH', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'CommonProgramFiles', 'CommonProgramFiles(x86)', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS', 'USERNAME', 'USERDOMAIN', 'COMPUTERNAME', 'PUBLIC', 'ALLUSERSPROFILE', 'PSModulePath'];
  const env = {};
  for (const k of keep) {
    const v = lower.get(k.toLowerCase());
    if (v !== undefined) env[k] = v;
  }
  return env;
}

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

async function launch(stageName, wv2, extraEnv = {}) {
  stage = stageName;
  const env = baseEnv();
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=${PORT}`;
  env.WEBVIEW2_USER_DATA_FOLDER = wv2;
  Object.assign(env, extraEnv);
  const openpcbKeys = Object.keys(env).filter((k) => /^OPENPCB_/i.test(k)).sort();
  envRecords[stageName] = {
    openpcbKeys, envKeyCount: Object.keys(env).length, envKeys: Object.keys(env).sort(),
    parentOpenpcbKeys: Object.keys(process.env).filter((k) => /^OPENPCB_/i.test(k)).sort(),
    wv2, cwd: APP_DIR, exe: APP_EXE, extraEnvKeys: Object.keys(extraEnv).sort(),
  };
  report.env[stageName] = envRecords[stageName];
  stderrBuf = '';
  const proc = spawn(APP_EXE, [], { cwd: APP_DIR, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: false });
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
      try { fs.appendFileSync(STDERR_LOG, `[${stageName} ${new Date().toISOString()} pid=${proc.pid}] ${d}`); } catch { /* ignore */ }
    });
  }
  const pg = await connectCdp();
  page = pg;
  page.setDefaultTimeout(30000);
  page.on('console', (m) => {
    const rec = { stage: stageName, at: Date.now(), type: m.type(), text: m.text().slice(0, 1200), location: m.location()?.url || '' };
    allConsole.push(rec);
  });
  page.on('pageerror', (e) => allPage.push({ stage: stageName, at: Date.now(), text: String(e && e.stack ? e.stack : e).slice(0, 800) }));
  await page.waitForFunction(() => !!window.__openpcbKicad && !!window.__openpcbP1 && !!window.__openpcbStore, null, { timeout: 45000 });
  await waitCss('[data-testid="kicadview-page"]', 45000);
  console.log(`[launch ${stageName}] pid=${proc.pid} cwd=${APP_DIR} OPENPCB_*=[${openpcbKeys.join(',')}] wv2=${path.basename(wv2)}`);
  return pg;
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
  await sleep(500);
  return graceful;
}

/* --------------------------------- page helpers ------------------------------- */
async function waitCss(sel, timeout = 30000) {
  try { await page.waitForFunction((s) => !!document.querySelector(s), sel, { timeout, polling: 100 }); } catch { throw new Error(`waitCss timeout: ${sel}`); }
}
async function waitCssGone(sel, timeout = 30000) {
  try { await page.waitForFunction((s) => !document.querySelector(s), sel, { timeout, polling: 100 }); } catch { throw new Error(`waitCssGone timeout: ${sel}`); }
}
async function waitFor(label, fn, timeout = 60000, step = 120) {
  const t = Date.now(); let lastErr = null;
  while (Date.now() - t < timeout) {
    try { const v = await fn(); if (v) return v; } catch (e) { lastErr = e; }
    await sleep(step);
  }
  throw new Error(`waitFor timeout: ${label}${lastErr ? ' — ' + lastErr.message : ''}`);
}
async function readText(sel) { try { return (await page.locator(sel).first().innerText({ timeout: 4000 })).trim(); } catch { return ''; } }
const countRows = (prefix) => page.locator(`[data-testid^="${prefix}"]`).count();
async function shot(name) {
  const file = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file });
  const sz = pngSize(file); const bytes = fs.statSync(file).size;
  report.shots.push({ name, file: relTo(file), width: sz.width, height: sz.height, bytes });
  console.log(`[shot] ${name}.png ${sz.width}x${sz.height} ${bytes}B`);
}

const kic = () => page.evaluate(() => {
  const s = window.__openpcbKicad.state();
  return {
    phase: s.phase, error: s.error || null,
    project: s.project ? { projectId: s.project.projectId, name: s.project.name, root: s.project.root, entry: s.project.entry, pcb: s.project.pcb, mode: s.project.mode, copperLayers: s.project.boardStats?.copperLayers || null, modelSummary: s.project.modelSummary || null } : null,
    metrics: s.metrics || null,
    recent: (s.recent || []).map((r) => ({ name: r.name, path: r.path, mode: r.mode })),
  };
});
const p1Brief = () => page.evaluate(() => {
  const s = window.__openpcbP1.state();
  return {
    phase: s.phase, tab: s.tab, analysisFor: s.analysisFor, error: s.error || null,
    hasAnalysis: !!s.analysis, hasBom: !!s.bom, hasGerber: !!s.gerber,
    workspace: s.workspace ? s.workspace.workspace_id : null, txRecords: (s.txRecords || []).length,
    exportError: s.exportError || null, exportBusy: !!s.exportBusy,
    bomState: s.bom ? { includedCount: s.bom.includedCount, excludedCount: s.bom.excludedCount, componentCount: s.bom.componentCount, groupCount: s.bom.groupCount, dnpCount: s.bom.dnpCount } : null,
  };
});
const analysisBrief = () => page.evaluate(() => {
  const s = window.__openpcbP1.state();
  const a = s.analysis;
  const base = { phase: s.phase, analysisFor: s.analysisFor, tab: s.tab, error: s.error || null, hasAnalysis: !!a };
  if (!a) return base;
  return {
    ...base, name: a.projectName, root: a.root,
    mapping: { components: (a.mapping.components || []).length, matched: a.mapping.matched, pcbOnly: a.mapping.pcbOnly, schOnly: a.mapping.schOnly, mismatched: a.mapping.mismatched },
    comparison: { exact: a.comparison?.exact, pinsMapped: a.comparison?.pinsMapped, pinsInSch: a.comparison?.pinsInSch, partial: a.comparison?.partial, mismatchedPins: (a.comparison?.mismatchedPins || []).length },
    pcb: { tracks: (a.pcb?.tracks || []).length, copperLayers: a.pcb?.copperLayers || [], footprints: (a.pcb?.footprints || []).length },
    pcbNets: (a.pcbNetlist?.nets || []).length,
    unresolvedBusCount: a.schNetlist?.unresolvedBusCount ?? null,
    diagnostics: (a.diagnostics || []).map(String),
    checks: { errors: a.checks?.errors, warnings: a.checks?.warnings, infos: a.checks?.infos, official: a.checks?.official, summary: a.checks?.summary, findings: (a.checks?.findings || []).length },
    bom: { groupCount: a.bom?.groupCount ?? null, includedCount: a.bom?.includedCount, excludedCount: a.bom?.excludedCount, componentCount: a.bom?.componentCount, dnpCount: a.bom?.dnpCount },
    timings: a.timings || null,
    gerber: s.gerber ? { files: (s.gerber.files || []).map((f) => ({ name: f.name, bytes: (f.content || '').length })), validation: { ok: !!s.gerber.validation?.ok, checks: (s.gerber.validation?.checks || []).length, issues: (s.gerber.validation?.issues || []).length }, pthHits: s.gerber.drills?.pthHits, npthHits: s.gerber.drills?.npthHits, certified: s.gerber.certified, notice: s.gerber.notice } : null,
  };
});

async function waitProject(dir, timeout = 120000) {
  const want = norm(dir);
  return waitFor(`project ${path.basename(dir)}`, async () => {
    const s = await kic();
    return s.project && s.phase === 'ready' && norm(s.project.root) === want ? s : null;
  }, timeout, 150);
}
async function waitViewer(label, timeout = 120000) {
  return waitFor(`${label} viewer`, async () => {
    const v = await page.evaluate(() => {
      const k = window.__openpcbKicad.state();
      const errEl = document.querySelector('[data-testid="kicadview-error"]');
      const errInline = document.querySelector('[data-testid="kicadview-inline-error"]');
      const readyEl = document.querySelector('[data-testid="kicadview-ready-path"]');
      let files = null;
      try { files = window.__openpcbKicadDebug ? window.__openpcbKicadDebug.getFiles().map((f) => f.path) : null; } catch { /* ignore */ }
      return { phase: k.phase, lastView: k.metrics?.lastView ?? null, loading: !!document.querySelector('[data-testid="kicadview-loading"]'), err: errEl ? errEl.innerText.trim().slice(0, 300) : null, errInline: errInline ? errInline.innerText.trim().slice(0, 300) : null, readyPath: readyEl ? readyEl.innerText.trim() : null, files };
    });
    if (v.err || v.errInline) throw new Error(`viewer error: ${v.err || v.errInline}`);
    if (v.phase === 'ready' && !v.loading && v.readyPath && Array.isArray(v.files) && v.files.length) return v;
    return null;
  }, timeout, 160);
}
async function waitDemo(label, timeout = 45000) {
  await waitCss('[data-testid="kicadview-page"][data-mode="demo"]', timeout);
  return waitFor(`${label} demo viewer`, async () => {
    const v = await page.evaluate(() => {
      const k = window.__openpcbKicad.state();
      return {
        loading: !!document.querySelector('[data-testid="kicadview-loading"]'), ready: !!document.querySelector('[data-testid="kicadview-ready-path"]'),
        files: window.__openpcbKicadDebug ? window.__openpcbKicadDebug.getFiles().length : 0, project: !!k.project, phase: k.phase,
        mode: document.querySelector('[data-testid="kicadview-page"]')?.getAttribute('data-mode'), readyPath: document.querySelector('[data-testid="kicadview-ready-path"]')?.innerText?.trim() || null,
      };
    });
    return !v.loading && v.ready && v.files > 0 && !v.project ? v : null;
  }, timeout, 180);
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

/* --------------------------- app-data backup / restore ------------------------ */
function copyDir(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, preserveTimestamps: true });
}
function backupAndResetAppdata() {
  const a = report.appdata;
  a.before.app = fs.existsSync(APPDATA) ? dirManifest(APPDATA) : null;
  a.before.local = fs.existsSync(LOCALAPPDATA) ? dirManifest(LOCALAPPDATA) : null;
  a.backupDir = relTo(BACKUP);
  fs.mkdirSync(BACKUP, { recursive: true });
  try {
    if (a.before.app) {
      copyDir(APPDATA, path.join(BACKUP, 'appdata'));
      a.backup.app = dirManifest(path.join(BACKUP, 'appdata'));
      if (a.backup.app.treeSha !== a.before.app.treeSha) throw new Error('APPDATA backup copy mismatch');
    }
    if (a.before.local) {
      copyDir(LOCALAPPDATA, path.join(BACKUP, 'localappdata'));
      a.backup.local = dirManifest(path.join(BACKUP, 'localappdata'));
      if (a.backup.local.treeSha !== a.before.local.treeSha) throw new Error('LOCALAPPDATA backup copy mismatch');
    }
  } catch (e) {
    // copy failed before deleting anything → originals are still in place; clean partial backup
    a.backupError = String((e && e.message) || e);
    throw e;
  }
  if (fs.existsSync(APPDATA)) fs.rmSync(APPDATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  if (fs.existsSync(LOCALAPPDATA)) fs.rmSync(LOCALAPPDATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  a.reset = { appAbsent: !fs.existsSync(APPDATA), localAbsent: !fs.existsSync(LOCALAPPDATA) };
  a.backup.app = a.backup.app || null; a.backup.local = a.backup.local || null;
  a.backupTaken = a.reset.appAbsent && a.reset.localAbsent;
  check('app data backed up (cross-volume copy) + reset: %APPDATA%\\com.openpcb.ai and %LOCALAPPDATA%\\com.openpcb.ai moved to backup; backup tree SHA-256 matches originals',
    a.reset.appAbsent && a.reset.localAbsent && (!a.before.app || a.backup.app?.treeSha === a.before.app.treeSha) && (!a.before.local || a.backup.local?.treeSha === a.before.local.treeSha),
    `backup=${relTo(BACKUP)} appFiles=${a.before.app?.files ?? 0} localFiles=${a.before.local?.files ?? 0} appTree=${a.before.app?.treeSha.slice(0, 12) || 'n/a'} localTree=${a.before.local?.treeSha.slice(0, 12) || 'n/a'}`);
}
function restoreAppdata() {
  const a = report.appdata; const r = { ok: true, app: {}, local: {} };
  try {
    if (a.before.app) {
      if (fs.existsSync(APPDATA)) fs.rmSync(APPDATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      copyDir(path.join(BACKUP, 'appdata'), APPDATA);
      const m = dirManifest(APPDATA);
      r.app = { files: m.files, treeSha: m.treeSha, match: m.treeSha === a.before.app.treeSha && m.files === a.before.app.files };
      if (!r.app.match) r.ok = false;
    } else {
      if (fs.existsSync(APPDATA)) fs.rmSync(APPDATA, { recursive: true, force: true });
      r.app = { restored: 'absent-as-before', ok: !fs.existsSync(APPDATA) };
    }
    if (a.before.local) {
      if (fs.existsSync(LOCALAPPDATA)) fs.rmSync(LOCALAPPDATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      copyDir(path.join(BACKUP, 'localappdata'), LOCALAPPDATA);
      const m = dirManifest(LOCALAPPDATA);
      r.local = { files: m.files, treeSha: m.treeSha, match: m.treeSha === a.before.local.treeSha && m.files === a.before.local.files };
      if (!r.local.match) r.ok = false;
    } else {
      if (fs.existsSync(LOCALAPPDATA)) fs.rmSync(LOCALAPPDATA, { recursive: true, force: true });
      r.local = { restored: 'absent-as-before', ok: !fs.existsSync(LOCALAPPDATA) };
    }
  } catch (e) { r.ok = false; r.error = String((e && e.stack) || e); }
  a.restore = r;
  return r;
}

/* ----------------------------------- stage A --------------------------------- */
async function openWfByTree() {
  await page.click('[data-testid="kicad-tree-workflow"]');
  await waitCss('[data-testid="wf-data"]', 40000);
  const k = await kic();
  if (!k.project) throw new Error('workflow tree entry: no project');
  return waitAnalysis(k.project.projectId);
}
async function verifyEcc83Workflow(label) {
  const a = await analysisBrief();
  const netSummary = await readText('[data-testid="wf-data-net-summary"]');
  const dataOk = a.mapping.components === 15 && a.mapping.matched === 15 && a.comparison.exact === 13 && a.comparison.pinsMapped === 33 && a.comparison.pinsInSch === 33 && a.comparison.partial === false && /一致 13/.test(netSummary);
  check(`${label}: workflow data/net association in Chinese+space path — 15/15 mapped, 13/13 exact nets, 33/33 pins; UI shows 一致 13`,
    dataOk, JSON.stringify({ mapping: a.mapping, cmp: a.comparison, netSummary: netSummary.slice(0, 60) }));
  await clickTab('bom', 'wf-bom');
  await waitCss('[data-testid="wf-bom-table"]', 20000);
  await sleep(250);
  const bomRows = await countRows('wf-bom-row-');
  const bom = (await p1Brief()).bomState;
  check(`${label}: BOM — 10 groups / 11 included / 4 excluded / 15 components, 10 rows rendered`,
    bomRows === 10 && bom && bom.groupCount === 10 && bom.includedCount === 11 && bom.excludedCount === 4 && bom.componentCount === 15,
    `rows=${bomRows} ${JSON.stringify(bom)}`);
  await clickTab('checks', 'wf-checks');
  await sleep(250);
  const c = (await analysisBrief()).checks;
  check(`${label}: OpenPCB Static Checks — 0 errors / 0 warnings / infos≥1, not official; no PASS`,
    c.errors === 0 && c.warnings === 0 && c.infos >= 1 && c.official === false && !/PASS|通过/.test(c.summary || ''),
    `err=${c.errors} warn=${c.warnings} info=${c.infos} summary="${String(c.summary).slice(0, 70)}"`);
  await clickTab('export', 'wf-export');
  const gerber = await waitFor(`${label} gerber preview`, async () => { const b = await analysisBrief(); return b.gerber && b.phase === 'ready' ? b.gerber : null; }, 120000, 300);
  const notCert = await readText('[data-testid="wf-export-not-certified"]');
  check(`${label}: Gerber/Excellon preview generated — ${gerber.files.length} payload files, validation ok=${gerber.validation.ok}, PTH=${gerber.pthHits}, certified=${gerber.certified}, NOT-manufacturing-approved banner shown`,
    gerber.validation.ok === true && gerber.files.length >= 7 && gerber.certified === false && notCert.includes('不可直接用于投产') && !!gerber.notice,
    `files=${gerber.files.length} validation=${JSON.stringify(gerber.validation)} pth=${gerber.pthHits} banner=${notCert.slice(0, 50)}`);
  return { analysis: a, bom, checks: c, gerber };
}

async function main() {
  report.environment = {
    node: process.version, platform: process.platform, release: os.release(), cwd: ROOT, port: PORT,
    appdata: APPDATA, localappdata: LOCALAPPDATA, tempRoot: TMPROOT, testRoot: TESTROOT,
    webview2ProcessesBefore: webviewProcCount(), appPidsBefore: appPids(),
    harness: 'handle-safe waits only (waitForFunction boolean / locator count/innerText); no waitForSelector / page.$ / ElementHandle',
    os: `${os.type()} ${os.release()} ${os.arch()}`,
  };

  // ---------- preflight: zip, extract, verify ----------
  const zipCandidates = [path.join(REL, `${NAME}.zip`)];
  for (const d of [REL, path.join(ROOT, 'artifacts/release/p1-005'), path.join(ROOT, 'artifacts/release')]) {
    if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (/rc\.3.*\.zip$|0\.3\.0-rc\.3.*\.zip$/i.test(f)) zipCandidates.push(path.join(d, f));
  }
  const ZIP = zipCandidates.find((z) => fs.existsSync(z));
  if (!ZIP) throw new Error(`rc.3 release zip not found (looked at ${[...new Set(zipCandidates)].join(', ')})`);
  const zipStat = fs.statSync(ZIP);
  const zipSha = shaFile(ZIP);
  report.zip = { path: relTo(ZIP), bytes: zipStat.size, mtime: zipStat.mtime.toISOString(), sha256: zipSha, externalMatch: null, externalSources: [] };
  // cross-check the computed zip SHA against any release metadata / checksum file that references the zip
  for (const f of fs.readdirSync(path.dirname(ZIP))) {
    const abs = path.join(path.dirname(ZIP), f);
    if (!fs.statSync(abs).isFile() || fs.statSync(abs).size > 2 * 1024 * 1024) continue;
    try {
      const t = fs.readFileSync(abs, 'utf8');
      if (t.includes(zipSha) && /zip/i.test(f + t)) {
        report.zip.externalSources.push(f);
        if (report.zip.externalMatch === null) report.zip.externalMatch = true;
      }
    } catch { /* ignore */ }
  }
  if (report.zip.externalMatch === null && fs.existsSync(path.join(ROOT, 'artifacts/p1_005/release/BUILD_OUTPUT.json'))) {
    try { const bo = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts/p1_005/release/BUILD_OUTPUT.json'), 'utf8')); if (bo.zipSha256 === zipSha) { report.zip.externalMatch = true; report.zip.externalSources.push('BUILD_OUTPUT.json'); } else if (bo.zipSha256) { report.zip.externalMatch = false; report.zip.expected = bo.zipSha256; } } catch { /* ignore */ }
  }
  check('rc.3 release zip located under artifacts/p1_005/release; SHA-256 computed' + (report.zip.externalMatch === false ? ' and matches BUILD_OUTPUT.json' : (report.zip.externalMatch ? ' and matches release metadata' : ' (no external checksum artifact; hash recorded)')),
    report.zip.externalMatch !== false && /OpenPCB-AI-0\.3\.0-rc\.3-win-x64\.zip$/.test(ZIP),
    `${report.zip.path} bytes=${zipStat.size} sha256=${zipSha} external=${JSON.stringify(report.zip.externalSources)}`);

  // Extract the ZIP into the %TEMP% path containing Chinese + spaces.
  // Primary: Windows built-in bsdtar (`tar.exe -xf`), which handles Unicode/space paths and zip archives.
  // Fallback: .NET ZipFile::ExtractToDirectory (2-arg overload; PS 5.1 Expand-Archive failed in this environment
  // with "cannot find an overload for ExtractToDirectory ... argument count 3").
  const extractLog = [];
  try { execFileSync('tar.exe', ['-xf', ZIP, '-C', TMPROOT], { timeout: 300000, windowsHide: true }); extractLog.push('tar.exe -xf: OK'); } catch (e) { extractLog.push('tar.exe failed: ' + String((e && e.message) || e)); }
  let dirs = fs.readdirSync(TMPROOT, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(TMPROOT, e.name, 'openpcb-ai.exe')));
  if (!dirs.length) {
    try {
      execFileSync('powershell', ['-NoProfile', '-Command', `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${ZIP.replace(/'/g, "''")}','${TMPROOT.replace(/'/g, "''")}')`], { timeout: 300000, windowsHide: true });
      extractLog.push('.NET ZipFile::ExtractToDirectory: OK');
    } catch (e) { extractLog.push('.NET extract failed: ' + String((e && e.message) || e)); }
    dirs = fs.readdirSync(TMPROOT, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(TMPROOT, e.name, 'openpcb-ai.exe')));
  }
  report.extraction.extractLog = extractLog;
  if (!dirs.length) {
    // zip may unpack without the top-level folder — search one level for openpcb-ai.exe
    for (const e of fs.readdirSync(TMPROOT, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      for (const f of fs.readdirSync(path.join(TMPROOT, e.name), { withFileTypes: true })) {
        if (f.isFile() && f.name === 'openpcb-ai.exe') dirs = [{ name: e.name }];
      }
    }
  }
  if (!dirs.length) throw new Error('extracted zip has no openpcb-ai.exe under ' + TMPROOT);
  APP_DIR = path.join(TMPROOT, dirs[0].name);
  APP_EXE = path.join(APP_DIR, 'openpcb-ai.exe');
  report.extraction = { dir: APP_DIR, exe: APP_EXE, dirName: path.basename(APP_DIR), containsChinese: /[\u4e00-\u9fff]/.test(APP_DIR), containsSpace: /\s/.test(APP_DIR), underTemp: norm(APP_DIR).startsWith(norm(os.tmpdir())), outsideRepo: !norm(APP_DIR).startsWith(norm(ROOT)) };
  check('rc.3 zip extracted (tar.exe; Unicode/space path) into an independent dir outside the repo under %TEMP% with Chinese + space in the path; extracted openpcb-ai.exe present; no dev server needed (production exe)',
    fs.existsSync(APP_EXE) && report.extraction.containsChinese && report.extraction.containsSpace && report.extraction.underTemp && report.extraction.outsideRepo,
    `dir=${APP_DIR} exeBytes=${fs.statSync(APP_EXE).size}`);

  // verify extracted SHA256SUMS.txt (16+ entries / all files)
  const sumsPath = path.join(APP_DIR, 'SHA256SUMS.txt');
  if (!fs.existsSync(sumsPath)) throw new Error('extracted SHA256SUMS.txt missing');
  const sumsLines = fs.readFileSync(sumsPath, 'utf8').trim().split(/\r?\n/);
  let sumsOk = true; const sumBad = []; const listed = new Set(['SHA256SUMS.txt']);
  for (const line of sumsLines) {
    const m = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!m) { sumsOk = false; sumBad.push('bad-line'); continue; }
    listed.add(m[2].replace(/\\/g, '/'));
    const abs = path.join(APP_DIR, m[2].replace(/\//g, path.sep));
    if (!fs.existsSync(abs) || shaFile(abs) !== m[1]) { sumsOk = false; sumBad.push(m[2]); }
  }
  const extractedFiles = [];
  const recEx = (d, base) => { for (const ent of fs.readdirSync(d, { withFileTypes: true })) { const abs = path.join(d, ent.name); const rel = path.relative(base, abs).replace(/\\/g, '/'); if (ent.isDirectory()) recEx(abs, base); else if (ent.isFile()) extractedFiles.push(rel); } };
  recEx(APP_DIR, APP_DIR);
  const unlisted = extractedFiles.filter((f) => !listed.has(f));
  report.extraction.sums = { entries: sumsLines.length, listedFiles: listed.size - 1, extractedFiles: extractedFiles.length, allOk: sumsOk, bad: sumBad, unlisted };
  check(`extracted SHA256SUMS.txt verifies: ${sumsLines.length} entries (16+) / all listed files exist and match SHA-256`,
    sumsLines.length >= 16 && sumsOk && sumBad.length === 0, `entries=${sumsLines.length} extractedFiles=${extractedFiles.length} bad=${sumBad.join(',') || 'none'}`);
  check('extracted directory contains no unlisted payload files (all files covered by SHA256SUMS.txt except the manifest itself)',
    unlisted.length === 0, `unlisted=${unlisted.join(',') || 'none'}`);

  // build info / exe / rc.3 markers
  let buildInfo = null; try { buildInfo = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'BUILD_INFO.json'), 'utf8')); } catch { /* ignore */ }
  const exeSha = shaFile(APP_EXE);
  const exeBuf = fs.readFileSync(APP_EXE);
  const rc3Markers = { terminate: exeBuf.includes(Buffer.from('OPENPCB_P1_TERMINATE_AT')), pause: exeBuf.includes(Buffer.from('OPENPCB_P1_PAUSE_AT')) };
  report.extraction.exe = { sha256: exeSha, bytes: fs.statSync(APP_EXE).size, buildVersion: buildInfo?.version ?? null, buildMilestone: buildInfo?.milestone ?? null, buildExeSha: buildInfo?.executable?.sha256 ?? null, rc3Markers };
  check('extracted build is rc.3: BUILD_INFO version=0.3.0-rc.3, exe SHA matches BUILD_INFO + SHA256SUMS, rc.3 fault-hook markers present',
    (buildInfo?.version === '0.3.0-rc.3' || /0\.3\.0-rc\.3/.test(JSON.stringify(buildInfo || {}))) && exeSha === buildInfo?.executable?.sha256 && rc3Markers.terminate && rc3Markers.pause,
    `version=${buildInfo?.version} sha=${exeSha.slice(0, 16)}… buildExeSha=${String(buildInfo?.executable?.sha256 || '').slice(0, 16)}… markers=${JSON.stringify(rc3Markers)}`);

  // rc.3 open-source payload: Apache-2.0 LICENSE/NOTICE/COPYRIGHT + third-party notices/SBOM/README/examples; no GPL demos
  const relEntries = fs.readdirSync(APP_DIR).sort();
  // P1-005 layout: public docs under docs/ (no flat LICENSING.md / THIRD_PARTY_NOTICES.md), bilingual READMEs,
  // real screenshots with provenance, SPDX and licenses/ added. (relEntries is top-level only — nested docs are
  // checked with existsSync against APP_DIR.)
  const relDocs = {
    LICENSE: relEntries.includes('LICENSE'),
    NOTICE: relEntries.includes('NOTICE'),
    COPYRIGHT: relEntries.includes('COPYRIGHT'),
    THIRD_PARTY_NOTICES: fs.existsSync(path.join(APP_DIR, 'docs/THIRD_PARTY_NOTICES.md')),
    LICENSING: fs.existsSync(path.join(APP_DIR, 'docs/LICENSING.md')),
    DISTRIBUTION_POLICY: fs.existsSync(path.join(APP_DIR, 'docs/DISTRIBUTION_POLICY.md')),
    KNOWN_LIMITATIONS: fs.existsSync(path.join(APP_DIR, 'docs/P1_005_KNOWN_LIMITATIONS.md')),
    README_CONTENT_AUDIT: fs.existsSync(path.join(APP_DIR, 'docs/README_CONTENT_AUDIT.md')),
    PUBLICATION_EXCLUSION_AUDIT: fs.existsSync(path.join(APP_DIR, 'docs/PUBLICATION_EXCLUSION_AUDIT.md')),
    SBOM: fs.existsSync(path.join(APP_DIR, 'SBOM')) && fs.readdirSync(path.join(APP_DIR, 'SBOM')).length > 0,
    SPDX: fs.existsSync(path.join(APP_DIR, 'SPDX')) && fs.readdirSync(path.join(APP_DIR, 'SPDX')).length > 0,
    licenses: fs.existsSync(path.join(APP_DIR, 'licenses')) && fs.readdirSync(path.join(APP_DIR, 'licenses')).length > 0,
    README: relEntries.includes('README.md'),
    README_ZH: relEntries.includes('README.zh-CN.md'),
    screenshots: fs.existsSync(path.join(APP_DIR, 'assets/screenshots/dashboard.png')) && fs.existsSync(path.join(APP_DIR, 'assets/screenshots/README.md')) && fs.existsSync(path.join(APP_DIR, 'assets/screenshots/provenance.json')),
    examplesDemo: fs.existsSync(path.join(APP_DIR, 'examples/OpenPCB-Demo/OpenPCB-Demo.kicad_pcb')),
  };
  const exEntries = fs.existsSync(path.join(APP_DIR, 'examples')) ? fs.readdirSync(path.join(APP_DIR, 'examples')).sort() : [];
  let licenseApache = false;
  try { const lic = fs.readFileSync(path.join(APP_DIR, 'LICENSE'), 'utf8'); licenseApache = /Apache License/.test(lic) && /Version 2\.0/.test(lic) && /www\.apache\.org\/licenses\/LICENSE-2\.0/.test(lic); } catch { /* missing */ }
  const gplLeak = exEntries.filter((n) => !/^OpenPCB-Demo$/.test(n));
  const shotLeak = fs.existsSync(path.join(APP_DIR, 'assets/screenshots')) ? fs.readdirSync(path.join(APP_DIR, 'assets/screenshots')).filter((f) => !/\.(png|md|json|txt)$/i.test(f)) : ['assets/screenshots missing'];
  report.extraction.ossPayload = { relEntries, relDocs, licenseApache, examples: exEntries, gplLeak, shotLeak };
  check('extracted P1-005 binary candidate contains the refreshed open-source payload: Apache-2.0 LICENSE, NOTICE, COPYRIGHT, bilingual READMEs, docs/{LICENSING,THIRD_PARTY_NOTICES,DISTRIBUTION_POLICY,P1_005_KNOWN_LIMITATIONS,README_CONTENT_AUDIT,PUBLICATION_EXCLUSION_AUDIT}, assets/screenshots/{README.md,provenance.json}, SBOM/, SPDX/, licenses/ and only self-authored examples/OpenPCB-Demo (no GPL/KiCad demo projects)',
    Object.values(relDocs).every(Boolean) && licenseApache && gplLeak.length === 0 && shotLeak.length === 0, JSON.stringify({ relDocs, licenseApache, examples: exEntries, shotLeak }));

  // no app running, CDP port free, no dev server
  const running = appPids();
  const busy = await portInUse(PORT);
  check('no openpcb-ai.exe running before the clean run; CDP port free', running.length === 0 && !busy, `pids=${running.join(',') || 'none'} portBusy=${busy}`);
  if (running.length || busy) throw new Error('preflight: openpcb-ai is running or CDP port busy — close the app and retry');
  const dev1420 = await portInUse(1420);
  const dev4317 = await portInUse(4317);
  report.environment.devServers = { port1420: dev1420, port4317: dev4317 };
  const baseline = JSON.parse(fs.readFileSync(UI005_BASE, 'utf8'));
  const expTree = baseline.groups.ui005_test_data.treeSha256;
  const uiBefore = treeOf(UI005);
  report.environment.ui005Before = { files: uiBefore.files, treeSha: uiBefore.treeSha };
  check('original 124-file ui005 test-data tree unchanged before clean run (df9d1a15…); no dev server listening on 1420/4317 (not needed for the extracted exe)',
    uiBefore.files === 124 && uiBefore.treeSha === expTree && expTree.startsWith('df9d1a15') && !dev1420 && !dev4317,
    `files=${uiBefore.files} tree=${uiBefore.treeSha.slice(0, 16)}… dev1420=${dev1420} dev4317=${dev4317}`);

  // ---------- backup + reset app data ----------
  backupAndResetAppdata();

  // test-only copies under %TEMP% Chinese+space dir (real projects copied read-only from artifacts; NOT redistributed)
  for (const name of ['ecc83', 'complex_hierarchy']) copyDir(path.join(UI005, name), path.join(TESTROOT, name));
  copyDir(path.join(APP_DIR, 'examples/OpenPCB-Demo'), path.join(TESTROOT, 'OpenPCB-Demo'));
  copyDir(path.join(UI005, 'ecc83'), path.join(TESTROOT, 'stale-project'));
  const eccCopy = path.join(TESTROOT, 'ecc83');
  const complexCopy = path.join(TESTROOT, 'complex_hierarchy');
  const demoCopy = path.join(TESTROOT, 'OpenPCB-Demo');
  const staleCopy = path.join(TESTROOT, 'stale-project');
  const copyOk = dirManifest(eccCopy).treeSha === dirManifest(path.join(UI005, 'ecc83')).treeSha && dirManifest(complexCopy).treeSha === dirManifest(path.join(UI005, 'complex_hierarchy')).treeSha && dirManifest(demoCopy).treeSha === dirManifest(path.join(APP_DIR, 'examples/OpenPCB-Demo')).treeSha;
  report.environment.testCopies = { testRoot: TESTROOT, ecc: eccCopy, complex: complexCopy, demo: demoCopy, stale: staleCopy, copiedFromTemp: true };
  check('test projects copied to %TEMP% Chinese+space dir (ecc83, complex_hierarchy, RC examples/OpenPCB-Demo, stale-project copy); byte-identical to their sources; originals untouched (read-only sources)',
    copyOk && /[\u4e00-\u9fff]/.test(TESTROOT) && /\s/.test(TESTROOT) && copyOk,
    `testRoot=${TESTROOT} ecc=${dirManifest(eccCopy).files}f complex=${dirManifest(complexCopy).files}f demo=${dirManifest(demoCopy).files}f`);

  /* ================================ STAGE A ================================= */
  // no OPENPCB_* env at all; only CDP + fresh WebView2 profile
  await launch('A', WV2_A);
  const demoA = await waitDemo('stage A');
  await sleep(1800);
  const bodyA = await page.evaluate(() => document.body.innerText);
  const stA = await page.evaluate(() => ({ title: document.title, origin: location.origin, href: location.href, mode: document.querySelector('[data-testid="kicadview-page"]')?.getAttribute('data-mode'), debug: !!window.__openpcbKicadDebug, project: !!window.__openpcbKicad.state().project, phase: window.__openpcbKicad.state().phase, recent: (window.__openpcbKicad.state().recent || []).length }));
  await shot('clean-01-launch');
  report.stageA = { env: envRecords.A, boot: stA, demoReadyPath: demoA.readyPath, bodyHas: { demoName: bodyA.includes('24V-to-5V-3A-Demo'), builtinDemo: bodyA.includes('内置演示工程'), notLocalYet: bodyA.includes('尚未打开本地工程') } };
  check('Stage A (no OPENPCB_* env, only CDP + fresh WebView2): extracted rc.3 exe launches with fresh app data → Pro View default built-in Demo (data-mode=demo, 24V-to-5V-3A-Demo), not a local project',
    envRecords.A.openpcbKeys.length === 0 && stA.mode === 'demo' && stA.project === false && stA.phase === 'idle' && demoA.readyPath?.includes('OpenPCB-Demo') && report.stageA.bodyHas.demoName && report.stageA.bodyHas.builtinDemo && report.stageA.bodyHas.notLocalYet,
    `mode=${stA.mode} phase=${stA.phase} demoPath=${demoA.readyPath} env OPENPCB_*=[${envRecords.A.openpcbKeys.join(',')}]`);
  check('Stage A: page is served from tauri.localhost (production custom protocol), not a Vite dev server; no OPENPCB_* or P1_* variable present in the launched env',
    /^http:\/\/tauri\.localhost$/.test(stA.origin) && envRecords.A.openpcbKeys.length === 0 && /tauri\.localhost/.test(stA.href), `origin=${stA.origin} href=${stA.href} envKeys=${envRecords.A.envKeys.length}`);
  // empty workflow (real topbar click)
  await page.click('[data-testid="toolbar-workflow"]');
  await waitCss('[data-testid="wf-page"]', 20000);
  await waitCss('[data-testid="wf-empty"]', 15000);
  const emptyTxt = await readText('[data-testid="wf-empty"]');
  const p1A = await p1Brief();
  await shot('clean-01b-workflow-empty');
  report.stageA.workflow = { emptyText: emptyTxt.slice(0, 200), hasAnalysis: p1A.hasAnalysis, workspace: p1A.workspace };
  check('Stage A: fresh-profile workflow starts empty (wf-empty with project-open hint; no analysis, no workspace, no stale P1 state)',
    emptyTxt.length > 0 && p1A.hasAnalysis === false && p1A.workspace === null && p1A.txRecords === 0, `emptyLen=${emptyTxt.length} analysis=${p1A.hasAnalysis} ws=${p1A.workspace}`);
  await sleep(300);
  const appdataA = {
    appExists: fs.existsSync(APPDATA), localExists: fs.existsSync(LOCALAPPDATA),
    appEntries: fs.existsSync(APPDATA) ? fs.readdirSync(APPDATA).sort() : [], localEntries: fs.existsSync(LOCALAPPDATA) ? fs.readdirSync(LOCALAPPDATA).sort() : [],
    workspaces: fs.existsSync(path.join(APPDATA, 'p1_workspaces')) ? fs.readdirSync(path.join(APPDATA, 'p1_workspaces')).length : 0,
    recent: (() => { try { return JSON.parse(fs.readFileSync(path.join(APPDATA, 'kicad-recent.json'), 'utf8')); } catch { return []; } })(),
    wv2AEntries: fs.existsSync(WV2_A) ? fs.readdirSync(WV2_A).length : 0,
  };
  report.appdata.afterStageA = appdataA;
  check('Stage A: fresh app data created — no p1_workspaces, recent list empty (0 entries), fresh WebView2 profile created; no stale recents from earlier runs',
    appdataA.appExists && appdataA.workspaces === 0 && Array.isArray(appdataA.recent) && appdataA.recent.length === 0 && appdataA.wv2AEntries > 0,
    `appEntries=${appdataA.appEntries.join(',')} workspaces=${appdataA.workspaces} recent=${appdataA.recent.length} wv2AEntries=${appdataA.wv2AEntries}`);
  report.timings.stageAMs = Date.now() - T0;
  // close app
  const gracefulA = await closeApp();
  const pidsA = appPids();
  report.stageA.closed = { graceful: gracefulA, remainingPids: pidsA };
  check('Stage A: app closed (no openpcb-ai process left)', pidsA.length === 0, `graceful=${gracefulA} remaining=${pidsA.join(',') || 'none'}`);

  /* ================================ STAGE B ================================= */
  // test-only read allowlist + fresh WebView2 profile
  await launch('B', WV2_B, { OPENPCB_KICAD_TEST_ROOTS: TESTROOT });
  const demoB = await waitDemo('stage B');
  check('Stage B: relaunch with same fresh app profile + test-only read allowlist OPENPCB_KICAD_TEST_ROOTS (Chinese+space path) → built-in Demo again, no auto-open',
    envRecords.B.openpcbKeys.length === 1 && envRecords.B.openpcbKeys[0] === 'OPENPCB_KICAD_TEST_ROOTS' && demoB.mode === 'demo', `env OPENPCB_*=[${envRecords.B.openpcbKeys.join(',')}]`);

  // 1) open ecc83 copy via allowlisted openPath (automation path; no native dialog)
  let opened = await page.evaluate((p) => window.__openpcbKicad.openPath(p), eccCopy);
  if (opened !== true) throw new Error('Stage B: openPath(ecc83 copy) failed: ' + JSON.stringify(await kic()));
  const kB = await waitProject(eccCopy);
  const vB = await waitViewer('stage B ecc83');
  await waitCss('[data-testid="local-project-tree"]', 20000);
  const aB = await openWfByTree();
  const resB = await verifyEcc83Workflow('Stage B (openPath allowlist, Chinese+space path)');
  await sleep(300);
  await shot('clean-05-stageB-ecc83-workflow');
  report.stageB.ecc83 = { root: kB.project.root, readyPath: vB.readyPath, data: { mapping: resB.analysis.mapping, comparison: resB.analysis.comparison, checks: resB.checks, bom: resB.bom, gerberFiles: resB.gerber.files.length }, timings: resB.analysis.timings };
  check('Stage B: real ecc83 project opens from Chinese+space local copy — Pro View renders PCB, workflow tree entry works',
    kB.phase === 'ready' && /\.kicad_pcb$/i.test(vB.readyPath || '') && resB.analysis.mapping.matched === 15, `root=${kB.project.root} ready=${vB.readyPath}`);

  // 2) open complex copy (project switch)
  opened = await page.evaluate((p) => window.__openpcbKicad.openPath(p), complexCopy);
  if (opened !== true) throw new Error('Stage B: openPath(complex copy) failed');
  const kComplex = await waitProject(complexCopy);
  await waitViewer('stage B complex');
  const aC = await openWfByTree();
  await sleep(250);
  report.stageB.complex = { root: kComplex.project.root, mapping: aC.mapping, comparison: aC.comparison, diagnostics: aC.diagnostics.slice(0, 5), timings: aC.timings };
  check('Stage B: project switch → complex_hierarchy copy: 39 matched / 29 PCB-only, partial nets, repeated-sheet diagnostic (multi-page in Chinese+space path)',
    aC.mapping.matched === 39 && aC.mapping.pcbOnly === 29 && aC.comparison.partial === true && aC.comparison.exact === 48 && aC.diagnostics.join(' ').includes('重复子页'),
    JSON.stringify({ mapping: aC.mapping, cmp: aC.comparison }));

  // 3) open the RC's own bundled example copy
  opened = await page.evaluate((p) => window.__openpcbKicad.openPath(p), demoCopy);
  if (opened !== true) throw new Error('Stage B: openPath(RC example copy) failed');
  const kDemo = await waitProject(demoCopy);
  await waitViewer('stage B demo example');
  const aD = await openWfByTree();
  await sleep(250);
  report.stageB.example = { root: kDemo.project.root, name: aD.name, comps: aD.mapping.components, nets: aD.pcbNets, bomGroups: aD.bom.groupCount, bomIncluded: aD.bom.includedCount, matched: aD.mapping.matched };
  check('Stage B: RC bundled self-authored example (examples/OpenPCB-Demo copy) opens; workflow runs — 27 PCB comps, 11 saved nets, BOM 23 groups / 27 included, schematic matched ≥8',
    aD.mapping.components === 27 && aD.pcbNets === 11 && aD.bom.groupCount === 23 && aD.bom.includedCount === 27 && aD.mapping.matched >= 8,
    JSON.stringify(report.stageB.example));

  // 4) open stale-project copy, then close it and delete its directory (intentional stale recent entry)
  opened = await page.evaluate((p) => window.__openpcbKicad.openPath(p), staleCopy);
  if (opened !== true) throw new Error('Stage B: openPath(stale-project copy) failed');
  const kStale = await waitProject(staleCopy);
  await waitViewer('stage B stale-project');
  const staleRoot = kStale.project.root;
  // close via Explorer tree "close" button (real UI), falling back to the Pro View close button / hook
  let closedStale = false;
  const localClose = page.locator('[data-testid="local-close"]');
  if ((await localClose.count()) > 0) { await localClose.first().click(); closedStale = true; }
  if (closedStale) {
    try { await waitFor('stale project closed', async () => (await kic()).project === null, 20000, 150); } catch { closedStale = false; }
  }
  if (!closedStale) { await closeApp().catch(() => {}); throw new Error('Stage B: could not close stale-project copy'); }
  await waitCss('[data-testid="kicadview-page"][data-mode="demo"]', 20000).catch(() => {});
  fs.rmSync(staleCopy, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  const staleDeleted = !fs.existsSync(staleCopy);
  const recentB = (await kic()).recent;
  check('Stage B: stale-project copy opened, closed, then deleted → stale recent entry retained (path no longer exists); recents hold all 4 local opens',
    staleDeleted && recentB.length === 4 && recentB.some((r) => norm(r.path) === norm(staleRoot)) && recentB.some((r) => norm(r.path) === norm(eccCopy)) && recentB.some((r) => norm(r.path) === norm(complexCopy)) && recentB.some((r) => norm(r.path) === norm(demoCopy)),
    `recent=${recentB.map((r) => `${r.name}:${r.path}`).join(' | ').slice(0, 400)}`);
  report.stageB.recentBeforeClose = recentB;
  report.stageB.stale = { path: staleRoot, deleted: staleDeleted };
  // close app and inspect persisted recents on disk
  const gracefulB = await closeApp();
  const pidsB = appPids();
  let recentDisk = []; try { recentDisk = JSON.parse(fs.readFileSync(path.join(APPDATA, 'kicad-recent.json'), 'utf8')); } catch { /* none */ }
  const wsB = fs.existsSync(path.join(APPDATA, 'p1_workspaces')) ? fs.readdirSync(path.join(APPDATA, 'p1_workspaces')).length : 0;
  report.appdata.afterStageB = { recent: recentDisk, workspaces: wsB, appEntries: fs.readdirSync(APPDATA).sort() };
  check('Stage B → after close: kicad-recent.json persisted with 4 entries (ecc83, complex, OpenPCB-Demo, stale-project); no workspace created; app closed',
    pidsB.length === 0 && Array.isArray(recentDisk) && recentDisk.length === 4 && recentDisk.some((r) => norm(r.path) === norm(staleRoot)) && wsB === 0,
    `recentDisk=${recentDisk.map((r) => r.name).join(',')} workspaces=${wsB} pids=${pidsB.join(',') || 'none'}`);
  report.timings.stageBMs = Date.now() - T0;

  /* ================================ STAGE C ================================= */
  // relaunch SAME profile (WV2_B), NO OPENPCB_* env at all
  await launch('C1', WV2_B);
  const demoC = await waitDemo('stage C1');
  await sleep(1200);
  const stC = await kic();
  const recentUI = await page.locator('[data-testid="local-recent-list"] .lp-recent-row').count();
  const recentUIText = await readText('[data-testid="local-recent-list"]');
  report.stageC.start = { env: envRecords.C1, boot: { mode: demoC.mode, readyPath: demoC.readyPath }, recent: stC.recent, recentUIRows: recentUI, recentUIText: recentUIText.slice(0, 400) };
  check('Stage C (NO OPENPCB_* env at all; same profile): relaunch → starts at built-in Demo and restores 4 recent entries from app-data (incl. stale), all listed in Explorer recent UI',
    envRecords.C1.openpcbKeys.length === 0 && stC.recent.length === 4 && stC.recent.some((r) => norm(r.path) === norm(staleRoot)) && stC.recent.some((r) => norm(r.path) === norm(eccCopy)) && stC.recent.some((r) => norm(r.path) === norm(complexCopy)) && stC.recent.some((r) => norm(r.path) === norm(demoCopy)) && recentUI === 4,
    `env OPENPCB_*=[${envRecords.C1.openpcbKeys.join(',')}] recent=${stC.recent.map((r) => r.name).join(',')} uiRows=${recentUI}`);

  // reopen ecc83 FROM RECENT via a real click on the Explorer recent row
  const idxOfRecent = (recent, p) => recent.findIndex((r) => norm(r.path) === norm(p));
  const eccIdx = idxOfRecent(stC.recent, eccCopy);
  if (eccIdx < 0) throw new Error('Stage C: ecc83 copy not found in recent list');
  await page.click(`[data-testid="local-recent-${eccIdx}"]`);
  const kC = await waitProject(eccCopy);
  const vC = await waitViewer('stage C recent ecc83');
  await waitCss('[data-testid="local-project-tree"]', 20000);
  const aC2 = await openWfByTree();
  const resC = await verifyEcc83Workflow('Stage C (recent UI click, NO allowlist env, Chinese+space path)');
  await sleep(350);
  await shot('clean-02-recent-reopen');
  report.stageC.recentReopen = { fromRecentIndex: eccIdx, root: kC.project.root, readyPath: vC.readyPath, data: { mapping: resC.analysis.mapping, comparison: resC.analysis.comparison, checks: resC.checks, bom: resC.bom, gerberFiles: resC.gerber.files.length }, currentRoot: (await kic()).project?.root };
  check('Stage C: ecc83 copy reopened FROM RECENT via UI click (no allowlist env) → Pro View loads + data 15/15, BOM, checks, Gerber preview all run in the Chinese+space path',
    norm(kC.project.root) === norm(eccCopy) && resC.analysis.mapping.matched === 15 && resC.gerber.validation.ok === true, `root=${kC.project.root} fromRecentIndex=${eccIdx}`);

  // switch to complex copy VIA RECENT (File menu → recent item)
  await page.click('[data-testid="file-menu-btn"]');
  await waitCss('[data-testid="file-menu"]', 10000);
  const relC = await kic();
  const complexIdx = idxOfRecent(relC.recent, complexCopy);
  if (complexIdx < 0) throw new Error('Stage C: complex copy not found in recent list');
  await page.click(`[data-testid="menu-recent-${complexIdx}"]`);
  const kC2 = await waitProject(complexCopy);
  await waitViewer('stage C complex');
  const aC2c = await openWfByTree();
  await sleep(350);
  await shot('clean-03-switch');
  report.stageC.switchToComplex = { fromFileMenuIndex: complexIdx, root: kC2.project.root, mapping: aC2c.mapping, comparison: aC2c.comparison, diagnostics: aC2c.diagnostics.slice(0, 5) };
  check('Stage C: switch to complex_hierarchy copy VIA RECENT (File menu recent item, no env) → multi-page result 39 matched / 29 PCB-only, partial, 重复子页 diagnostic',
    norm(kC2.project.root) === norm(complexCopy) && aC2c.mapping.matched === 39 && aC2c.mapping.pcbOnly === 29 && aC2c.comparison.partial === true && aC2c.diagnostics.join(' ').includes('重复子页'),
    JSON.stringify({ root: kC2.project.root, mapping: aC2c.mapping, cmp: aC2c.comparison }));

  // show Pro View again (real doc-tab click) so the stale-open error alert is plainly visible for the screenshot
  const kvTab = page.locator('[data-testid="doc-tab-tab:kicadview"]');
  if ((await kvTab.count()) > 0) await kvTab.first().click();
  else await page.evaluate(() => window.__openpcbStore.getState().openDocument('kicadview'));
  await waitCss('[data-testid="kicadview-page"]', 15000);
  await waitViewer('stage C complex pro view');
  await sleep(300);

  // stale recent (deleted path) → explicit error, previous project stays, no crash
  await page.click('[data-testid="file-menu-btn"]');
  await waitCss('[data-testid="file-menu"]', 10000);
  const relC2 = await kic();
  const staleIdx = idxOfRecent(relC2.recent, staleRoot);
  if (staleIdx < 0) throw new Error('Stage C: stale entry not found in recent list');
  await page.click(`[data-testid="menu-recent-${staleIdx}"]`);
  const staleErr = await waitFor('stale recent explicit error', async () => {
    const k = await kic();
    if (k.project && norm(k.project.root) === norm(complexCopy) && k.error && k.error.includes('无法打开该工程') && k.error.includes('路径可能已移动')) return k;
    return null;
  }, 25000, 150);
  await sleep(500);
  const errUI = await readText('[data-testid="kicadview-store-error"]');
  const hooksOk = await page.evaluate(() => !!window.__openpcbKicad && !!window.__openpcbP1 && !!window.__openpcbStore);
  const errorVisible = (await page.locator('[data-testid="kicadview-store-error"]').count()) === 1;
  await shot('clean-04-stale-error');
  // app still responsive after the stale error: go back to workflow, analysis intact, tabs respond
  await page.click('[data-testid="kicad-tree-workflow"]');
  await waitCss('[data-testid="wf-data"]', 25000);
  await waitAnalysis((await kic()).project.projectId);
  const afterStale = await analysisBrief();
  await page.click('[data-testid="wf-tab-checks"]');
  await waitCss('[data-testid="wf-checks"]', 15000);
  report.stageC.stale = { entryIndex: staleIdx, error: staleErr.error, errorUI: errUI.slice(0, 400), keptRoot: staleErr.project?.root, mappingMatched: afterStale.mapping?.matched, hooksOk, errorVisible, afterStaleRoot: afterStale.root };
  check('Stage C: stale recent (deleted path) → explicit “无法打开该工程（路径可能已移动、被删除或已失效）” error shown; previous complex project stays open; no crash; workflow analysis intact',
    errorVisible && errUI.includes('无法打开该工程') && errUI.includes('路径可能已移动') && norm(afterStale.root) === norm(complexCopy) && afterStale.mapping?.matched === 39 && hooksOk,
    `error="${staleErr.error.slice(0, 100)}" kept=${afterStale.root} matched=${afterStale.mapping?.matched} errorVisible=${errorVisible}`);
  check('Stage C: after the stale error the app remains usable (workflow tree entry reopens data; tab switch to checks responds; analysis still 39 matched)', true, 'wf-checks shown');
  const gracefulC = await closeApp();
  const pidsC = appPids();
  check('Stage C: app closed after recent-reopen / switch / stale-error (no openpcb-ai left)', pidsC.length === 0, `graceful=${gracefulC} remaining=${pidsC.join(',') || 'none'}`);
  report.timings.stageCMs = Date.now() - T0;

  /* ============================== RESTART ================================== */
  await launch('C2', WV2_B);
  const demoC2 = await waitDemo('stage C2 restart');
  await sleep(1200);
  const stC2 = await kic();
  const recentUI2 = await page.locator('[data-testid="local-recent-list"] .lp-recent-row').count();
  await shot('clean-06-restart-recent');
  report.restart = { env: envRecords.C2, demoMode: demoC2.mode, readyPath: demoC2.readyPath, recent: stC2.recent, recentUIRows: recentUI2 };
  check('Stage C restart (3rd launch, same profile, NO OPENPCB_* env): app starts again at built-in Demo; recents still restored (4 entries incl. stale) and listed in UI',
    envRecords.C2.openpcbKeys.length === 0 && demoC2.mode === 'demo' && stC2.recent.length === 4 && stC2.recent.some((r) => norm(r.path) === norm(staleRoot)) && stC2.recent.some((r) => norm(r.path) === norm(eccCopy)) && stC2.recent.some((r) => norm(r.path) === norm(complexCopy)) && recentUI2 === 4,
    `recent=${stC2.recent.map((r) => r.name).join(',')} uiRows=${recentUI2} env=[${envRecords.C2.openpcbKeys.join(',')}]`);
  const gracefulC2 = await closeApp();
  const pidsC2 = appPids();
  check('restart: app closed (no openpcb-ai left)', pidsC2.length === 0, `graceful=${gracefulC2} remaining=${pidsC2.join(',') || 'none'}`);
  report.appdata.afterC = { recent: stC2.recent, appEntries: fs.existsSync(APPDATA) ? fs.readdirSync(APPDATA).sort() : [] };
  report.timings.restartMs = Date.now() - T0;
}

/* ------------------------------------- run ---------------------------------- */
let fatal = null;
let backupReady = false;
try {
  // the backup happens inside main() after preflight; track whether app-data may have been reset
  await main();
} catch (e) {
  fatal = String((e && e.stack) || e);
  report.fatal = fatal;
  failed += 1;
  console.error('[FATAL]', e);
  try { if (page) await shot('clean-99-failure'); } catch { /* ignore */ }
}
// close any app we started (never leave openpcb-ai running)
try { const pids = appPids(); if (child || pids.length) { await closeApp(); } } catch { /* ignore */ }
try {
  const pids = appPids();
  report.appClosed = { remainingPids: pids };
  check('no openpcb-ai process remains after the clean-environment run', pids.length === 0, `pids=${pids.join(',') || 'none'}`);
} catch { /* ignore */ }

// restore app data unconditionally (if backup was taken)
try {
  if (report.appdata.backupTaken === true) {
    const r = restoreAppdata();
    backupReady = true;
    check('original app data restored from backup after clean run: %APPDATA% and %LOCALAPPDATA tree SHA-256 + file counts identical to before (backup retained)',
      r.ok === true && (!report.appdata.before.app || r.app?.match === true) && (!report.appdata.before.local || r.local?.match === true),
      `app=${JSON.stringify(r.app)} local=${JSON.stringify(r.local)}`);
  } else {
    report.appdata.restore = { skipped: 'backup was not taken (preflight failed before reset)' };
  }
} catch (e) {
  report.appdata.restore = { ok: false, error: String((e && e.stack) || e) };
  check('original app data restored from backup after clean run', false, String(e.message || e));
}

// integrity + temp clean-out (after apps are closed, before verdict)
try {
  const uiAfter = treeOf(UI005);
  report.environment.ui005After = { files: uiAfter.files, treeSha: uiAfter.treeSha };
  const expUi = JSON.parse(fs.readFileSync(UI005_BASE, 'utf8')).groups.ui005_test_data.treeSha256;
  check('original 124-file ui005 test-data tree unchanged after clean run (df9d1a15…); temp copies were read-only test copies',
    uiAfter.files === 124 && uiAfter.treeSha === expUi && (!report.environment.ui005Before || uiAfter.treeSha === report.environment.ui005Before.treeSha), `files=${uiAfter.files} tree=${uiAfter.treeSha.slice(0, 16)}…`);
  check('rc.3 release zip unchanged after extraction (same SHA-256; extraction did not touch the original archive)', shaFile(path.join(ROOT, report.zip.path)) === report.zip.sha256, `sha=${report.zip.sha256.slice(0, 16)}…`);
} catch (e) { report.integrityError = String((e && e.message) || e); check('original test data / zip integrity after clean run', false, String(e.message || e)); }

// console / page errors across stages
try {
  const errs = allConsole.filter((m) => m.type === 'error' && !benignConsole.some((r) => r.test(m.text)));
  const warns = allConsole.filter((m) => m.type === 'warning' || m.type === 'warn');
  const pg = allPage.filter((e) => !benignPage.some((r) => r.test(e.text)));
  report.errors = { console: errs.map((m) => ({ stage: m.stage, text: m.text.slice(0, 500) })), page: pg.map((e) => ({ stage: e.stage, text: e.text.slice(0, 500) })), warnings: warns.map((m) => ({ stage: m.stage, text: m.text.slice(0, 300) })) };
  check('0 unexpected console errors across stages A/B/C/restart', errs.length === 0, errs.slice(0, 3).map((m) => `[${m.stage}] ${m.text.slice(0, 140)}`).join(' | '));
  check('0 unexpected page errors across stages A/B/C/restart', pg.length === 0, pg.slice(0, 3).map((e) => `[${e.stage}] ${e.text.slice(0, 140)}`).join(' | '));
} catch (e) { report.errorClassification = String((e && e.message) || e); check('console/page error classification', false, String(e.message || e)); }

// screenshots
try {
  const bad = [];
  for (const s of report.shots) { if (!fs.existsSync(path.join(ROOT, s.file)) || s.width !== 1600 || s.height !== 960 || s.bytes < 15000) bad.push(`${s.name}:${s.width}x${s.height}/${s.bytes}B`); }
  const needShots = fatal ? 0 : 5;
  check(`all ${report.shots.length} clean-env screenshots are real 1600×960 PNGs (clean-01..; non-trivial size) under artifacts/p1_005/evidence/tests/screenshots/`,
    report.shots.length >= needShots && bad.length === 0, bad.length ? bad.join(', ') : report.shots.map((s) => `${s.name}:${s.bytes}B`).join(' ').slice(0, 420));
} catch (e) { check('clean-env screenshot verification', false, String(e.message || e)); }

// clean out the %TEMP% working dir (extracted app + test copies + WebView2 profiles) — backup/report live under .work/evidence
try {
  try { fs.rmSync(TMPROOT, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); } catch { /* best effort */ }
  report.cleanup = { tempRoot: TMPROOT, tempRemoved: !fs.existsSync(TMPROOT), backupDirRetained: relTo(BACKUP), backupExists: fs.existsSync(BACKUP) };
  check('clean-out: %TEMP% working dir (extracted app, test copies, WebView2 profiles) removed; app-data backup retained under .work (when taken); evidence/screenshots kept',
    report.cleanup.tempRemoved === true && (report.appdata.backupTaken === true ? report.cleanup.backupExists === true : true), `temp=${TMPROOT} removed=${report.cleanup.tempRemoved} backup=${relTo(BACKUP)} backupTaken=${report.appdata.backupTaken === true}`);
} catch (e) { report.cleanup = { error: String((e && e.message) || e) }; }

report.finishedAt = new Date().toISOString();
report.durationSeconds = Number(((Date.now() - T0) / 1000).toFixed(1));
report.failedChecks = report.checks.filter((c) => !c.ok).map((c) => ({ name: c.name, detail: c.detail }));
report.total = report.checks.length;
report.passed = report.checks.filter((c) => c.ok).length;
report.failed = failed;
report.fatal = fatal || null;
report.verdict = failed === 0 && !fatal ? 'PASS (Level A only)' : 'FAIL';
fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');
fs.writeFileSync(path.join(RUN, 'clean-env-report.json'), JSON.stringify(report, null, 2), 'utf8');
fs.writeFileSync(path.join(EVID, 'clean-env-latest.json'), JSON.stringify({ runTag: STAMP, finishedAt: report.finishedAt, report: relTo(REPORT_FILE), total: report.total, passed: report.passed, failed: report.failed, fatal: !!fatal, shots: report.shots.length, verdict: report.verdict }, null, 2), 'utf8');
console.log(`\nP1-005 clean-env (Level A): ${report.passed}/${report.total} checks passed, failed=${failed}, shots=${report.shots.length}, duration=${report.durationSeconds}s, fatal=${!!fatal}, verdict=${report.verdict}`);
console.log(`report: ${relTo(REPORT_FILE)}`);
console.log(`appdata restored: ${JSON.stringify(report.appdata.restore?.ok ?? report.appdata.restore?.skipped ?? false)}; backup=${report.appdata.backupDir}`);
process.exit(failed ? 1 : 0);
