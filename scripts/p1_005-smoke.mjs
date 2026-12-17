// SPDX-License-Identifier: Apache-2.0
// P1-005 WP8 — web + Tauri UI smoke on rc.3, using the existing scripts/screenshots.mjs harness.
//
//   web  : `vite preview` of dist/ (production build) + headless Edge via Playwright; no app-data involved.
//   tauri: launches the rc.3 release exe with CDP 9222 + a throw-away WebView2 profile, runs the harness
//          against the live Tauri WebView, then closes the app. Default-profile app data is backed up,
//          reset for a fresh profile and restored byte-for-byte afterwards.
//
// Outputs ONLY under artifacts/p1_005/evidence/tests/{smoke-web,smoke-web-shots,smoke-tauri,smoke-tauri-shots}
// plus artifacts/p1_005/.work/** (and appdata backups under .work/appdata-backups).
//
// Run: node scripts/p1_005-smoke.mjs [--mode=both|web|tauri] [--exe=<path>]
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { APPDATA, LOCALAPPDATA, ROOT, backupAppdata, restoreAppdata, resetAppdata, appPids, killAppPids, sleep } from './p1_004/appdata.mjs';

const args = process.argv.slice(2);
const arg = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const MODE = arg('mode', 'both');
const REL_EXE = path.join(ROOT, 'artifacts/p1_005/release/OpenPCB-AI-0.3.0-rc.3-win-x64/openpcb-ai.exe');
const EXE = path.resolve(arg('exe', fs.existsSync(REL_EXE) ? REL_EXE : path.join(ROOT, 'src-tauri/target/release/openpcb-ai.exe')));
const TESTS = path.join(ROOT, 'artifacts/p1_005/evidence/tests');
const WORK = path.join(ROOT, 'artifacts/p1_005/.work');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const WEB_OUT = path.join(TESTS, 'smoke-web-shots');
const WEB_REP = path.join(TESTS, 'smoke-web');
const TAURI_OUT = path.join(TESTS, 'smoke-tauri-shots');
const TAURI_REP = path.join(TESTS, 'smoke-tauri');
const WV2 = path.join(WORK, `smoke-wv2-${STAMP}`);
for (const d of [WEB_OUT, WEB_REP, TAURI_OUT, TAURI_REP, WV2]) fs.mkdirSync(d, { recursive: true });

const report = { milestone: 'DSH-OPENPCB-P1-005', kind: 'WP8 web + Tauri UI smoke (rc.3)', startedAt: new Date().toISOString(), mode: MODE, exe: EXE, checks: [], modes: {}, shots: [], logs: [] };
let failed = 0;
function check(name, ok, detail = '') {
  report.checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 900) });
  if (!ok) failed += 1;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' — ' + String(detail).slice(0, 240) : ''}`);
}
function portInUse(port) {
  return new Promise((resolve) => {
    const s = net.createConnection({ host: '127.0.0.1', port });
    let done = false;
    const fin = (v) => { if (!done) { done = true; try { s.destroy(); } catch { /* ignore */ } resolve(v); } };
    s.setTimeout(1000, () => fin(false));
    s.once('connect', () => fin(true));
    s.once('error', () => fin(false));
  });
}
function runHarness(mode, out, rep, port, logFile, timeoutMs = 420000) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ['scripts/screenshots.mjs', `--mode=${mode}`, `--port=${port}`, `--out=${path.relative(ROOT, out)}`, `--report-dir=${path.relative(ROOT, rep)}`], { cwd: ROOT, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const log = `[p1_005-smoke] mode=${mode} exit=${r.status} signal=${r.signal} ms=${Date.now() - t0}\n--- stdout ---\n${r.stdout || ''}\n--- stderr ---\n${r.stderr || ''}\n`;
  fs.writeFileSync(logFile, log, 'utf8');
  report.logs.push({ mode, file: path.relative(ROOT, logFile).replace(/\\/g, '/'), exit: r.status, ms: Date.now() - t0 });
  let smoke = null;
  try { smoke = JSON.parse(fs.readFileSync(path.join(rep, `smoke-report-${mode}.json`), 'utf8')); } catch { /* missing */ }
  return { status: r.status, smoke, logFile };
}
function verifySmoke(mode, res, minShots) {
  const sm = res.smoke;
  const passed = sm ? sm.checks.filter((c) => c.ok).length : 0;
  const total = sm ? sm.checks.length : 0;
  const shotsOk = sm ? sm.shots.every((s) => fs.existsSync(path.join(ROOT, s.file)) && s.bytes > 10000) : false;
  const bad = sm ? sm.checks.filter((c) => !c.ok).map((c) => `${c.name}:${c.detail}`).slice(0, 4).join(' | ') : 'no smoke report';
  report.modes[mode] = { exit: res.status, passed, total, failed: sm ? sm.failedChecks : null, shots: sm ? sm.shots.length : 0, consoleErrors: sm ? sm.consoleErrors.length : null, pageErrors: sm ? sm.pageErrors.length : null, bad, log: path.relative(ROOT, res.logFile).replace(/\\/g, '/') };
  check(`${mode} smoke: harness exit 0 and ${passed}/${total} checks passed, 0 failed (${bad || 'none'})`, res.status === 0 && !!sm && sm.failedChecks === 0 && passed === total && total >= 20, bad);
  check(`${mode} smoke: ${sm ? sm.shots.length : 0} screenshots exist (>=${minShots}) and are non-trivial (>10 KB)`, !!sm && sm.shots.length >= minShots && shotsOk, sm ? sm.shots.map((s) => `${s.name}:${s.bytes}B`).join(' ').slice(0, 300) : 'no shots');
  check(`${mode} smoke: 0 unexpected console errors and 0 page errors`, !!sm && sm.consoleErrors.length === 0 && sm.pageErrors.length === 0, sm ? `console=${sm.consoleErrors.slice(0, 2).join(' | ')} page=${sm.pageErrors.slice(0, 2).join(' | ')}` : '');
  return passed === total && res.status === 0;
}

async function main() {
  console.log(`[smoke] mode=${MODE} exe=${EXE}`);
  // sanity: no other app instance should be running
  const pids0 = appPids();
  check('preflight: no openpcb-ai.exe running before smoke', pids0.length === 0, `pids=${pids0.join(',') || 'none'}`);
  if (pids0.length) throw new Error('openpcb-ai is already running — coordinate the app slot with the lead first');

  if (MODE === 'web' || MODE === 'both') {
    const busy = await portInUse(4317);
    check('web smoke preflight: port 4317 free for vite preview; dist/index.html present', !busy && fs.existsSync(path.join(ROOT, 'dist/index.html')), `portBusy=${busy}`);
    if (busy) throw new Error('port 4317 busy — cannot start vite preview');
    const res = runHarness('web', WEB_OUT, WEB_REP, 4317, path.join(WEB_REP, 'run-web.log'));
    verifySmoke('web', res, 15);
  }

  if (MODE === 'tauri' || MODE === 'both') {
    if (!fs.existsSync(EXE)) throw new Error('rc.3 release exe missing: ' + EXE);
    const exeBuf = fs.readFileSync(EXE);
    const verOk = exeBuf.includes(Buffer.from('0.3.0-rc.3')) && !exeBuf.includes(Buffer.from('0.3.0-rc.2'));
    check('tauri smoke preflight: rc.3 exe exists and embeds 0.3.0-rc.3 (no 0.3.0-rc.2)', verOk, `size=${fs.statSync(EXE).size}`);
    if (!verOk) throw new Error('exe is not the rc.3 build');
    const busy = await portInUse(9222);
    check('tauri smoke preflight: CDP port 9222 free', !busy, `portBusy=${busy}`);
    if (busy) throw new Error('port 9222 busy — cannot launch tauri smoke');

    const tag = `smoke-tauri-${STAMP}`;
    const backup = backupAppdata(tag);
    check('app-data backup taken before tauri smoke (roaming+local manifests recorded)', backup.before.app.exists && backup.before.local.exists, `app=${backup.before.app.files}f/${backup.before.app.bytes}B local=${backup.before.local.files}f/${backup.before.local.bytes}B tag=${tag}`);
    resetAppdata();
    check('app-data reset for a fresh default-profile smoke run (files removed; restored after)', !fs.existsSync(APPDATA) && !fs.existsSync(LOCALAPPDATA), `appExists=${fs.existsSync(APPDATA)} localExists=${fs.existsSync(LOCALAPPDATA)}`);

    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^OPENPCB_/i.test(k) || /^P1_/i.test(k)) delete env[k];
    env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222';
    env.WEBVIEW2_USER_DATA_FOLDER = WV2;
    const stderrLog = path.join(TAURI_REP, 'app-stderr.log');
    try { fs.rmSync(stderrLog, { force: true }); } catch { /* ignore */ }
    let child = null;
    let res = null;
    try {
      const tLaunch = Date.now();
      child = spawn(EXE, [], { cwd: path.dirname(EXE), env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: false });
      child._exit = null;
      child._exitInfo = new Promise((resolve) => {
        const fin = (info) => { if (!child._exit) { child._exit = info; resolve(info); } };
        child.once('exit', (code, signal) => fin({ code, signal: signal ?? null, at: new Date().toISOString() }));
        child.once('error', (e) => fin({ code: null, signal: null, error: String(e) }));
      });
      if (child.stderr) {
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (d) => { try { fs.appendFileSync(stderrLog, `[launch ${new Date().toISOString()}] ${d}`); } catch { /* ignore */ } });
      }
      let cdpOk = false;
      for (let i = 0; i < 120; i++) {
        try {
          const r = await fetch('http://127.0.0.1:9222/json/version');
          if (r.ok) { cdpOk = true; break; }
        } catch { /* retry */ }
        await sleep(500);
      }
      report.modes.tauri = { launchMs: Date.now() - tLaunch, cdpOk };
      check('tauri smoke: rc.3 app launched with CDP 9222 + throw-away WebView2 profile (no OPENPCB_* env), CDP endpoint reachable', cdpOk && !child._exit, `launchMs=${Date.now() - tLaunch} cdp=${cdpOk} earlyExit=${!!child._exit}`);
      if (!cdpOk) throw new Error('CDP 9222 did not become reachable');
      // The harness reloads the page and resets demo state; allow a short settle for the app shell.
      await sleep(1500);
      res = runHarness('tauri', TAURI_OUT, TAURI_REP, 9222, path.join(TAURI_REP, 'run-tauri.log'));
    } finally {
      // close the app: harness's browser.close() normally ends the WebView; wait, then force-stop if needed
      let graceful = false;
      if (child) {
        for (let i = 0; i < 40 && !child._exit; i++) await sleep(100);
        graceful = !!child._exit;
        if (!child._exit) {
          try { killAppPids(); } catch { /* ignore */ }
          try { await Promise.race([child._exitInfo, sleep(8000)]); } catch { /* ignore */ }
        }
      }
      await sleep(500);
      const left = appPids();
      report.appClosed = { graceful, remainingPids: left };
      check('tauri smoke: app closed after harness (no openpcb-ai process left)', left.length === 0, `graceful=${graceful} remaining=${left.join(',') || 'none'}`);
      if (left.length) { killAppPids(); }
      // restore app data byte-for-byte
      let restored = null;
      try { restored = restoreAppdata(tag); } catch (e) { report.restoreError = String((e && e.stack) || e); }
      report.appdataRestore = restored ? { ok: restored.ok, appMatch: restored.app.match, localMatch: restored.local.match, tag } : { ok: false, error: report.restoreError };
      check('tauri smoke: original app data restored from backup (roaming + local tree SHA-256 identical to before)', !!restored && restored.ok === true, JSON.stringify(report.appdataRestore).slice(0, 400));
      try { fs.rmSync(WV2, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* best effort */ }
    }
    if (res) verifySmoke('tauri', res, 15);
  }
}

let fatal = null;
try { await main(); } catch (e) { fatal = String((e && e.stack) || e); report.fatal = fatal; failed += 1; console.error('[FATAL]', e); }
try { const p = appPids(); if (p.length) killAppPids(); report.finalPids = appPids(); check('no openpcb-ai process remains after smoke run', report.finalPids.length === 0, `pids=${report.finalPids.join(',') || 'none'}`); } catch { /* ignore */ }
report.finishedAt = new Date().toISOString();
report.total = report.checks.length; report.passed = report.checks.filter((c) => c.ok).length; report.failed = failed; report.fatal = fatal || null;
report.verdict = failed === 0 && !fatal ? 'PASS' : 'FAIL';
fs.writeFileSync(path.join(TESTS, 'smoke-summary.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(`\nP1-005 smoke (${MODE}): ${report.passed}/${report.total} checks passed, failed=${failed}, fatal=${!!fatal}, verdict=${report.verdict}`);
process.exit(failed ? 1 : 0);
