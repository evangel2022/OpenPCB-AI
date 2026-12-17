// SPDX-License-Identifier: Apache-2.0
// P1-004 shared helper: backup / reset / restore the OpenPCB app-data directories and inspect processes.
// Used by the smoke / missing-resource wrappers so that default-profile runs leave the user's app data
// exactly as they found it (P1-003 E2E only tolerated the persisted profile; P1-004 backs it up).
//
// CLI:
//   node scripts/p1_004/appdata.mjs backup --tag=<name>
//   node scripts/p1_004/appdata.mjs restore --tag=<name>
//   node scripts/p1_004/appdata.mjs status
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = process.cwd();
export const APPDATA = path.join(process.env.APPDATA || '', 'com.openpcb.ai');
export const LOCALAPPDATA = path.join(process.env.LOCALAPPDATA || '', 'com.openpcb.ai');
export const BACKUP_ROOT = path.join(ROOT, 'artifacts/p1_004/.work/appdata-backups');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const shaFile = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

export function dirManifest(dir) {
  if (!fs.existsSync(dir)) return { exists: false, files: 0, bytes: 0, treeSha: null };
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
  const h = crypto.createHash('sha256');
  let bytes = 0;
  for (const rel of Array.from(map.keys()).sort()) {
    h.update(`${rel}\0${map.get(rel)}\n`);
    bytes += fs.statSync(path.join(dir, rel)).size;
  }
  return { exists: true, files: map.size, bytes, treeSha: h.digest('hex') };
}

export function appPids() {
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', "(Get-Process -Name openpcb-ai -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id) -join ','"], { encoding: 'utf8', timeout: 15000, windowsHide: true }).trim();
    return out ? out.split(',').map((x) => Number(x)).filter(Boolean) : [];
  } catch { return []; }
}

/** Copy a directory tree with retries; used instead of robocopy to stay dependency-free. */
export function copyDir(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true, errorOnExist: false, maxRetries: 5, retryDelay: 300 });
}

export function backupAppdata(tag) {
  const dir = path.join(BACKUP_ROOT, tag);
  fs.mkdirSync(dir, { recursive: true });
  const before = { app: dirManifest(APPDATA), local: dirManifest(LOCALAPPDATA) };
  if (before.app.exists) copyDir(APPDATA, path.join(dir, 'roaming'));
  if (before.local.exists) copyDir(LOCALAPPDATA, path.join(dir, 'local'));
  const snapshot = { tag, takenAt: new Date().toISOString(), appdata: APPDATA, localappdata: LOCALAPPDATA, dir, before };
  fs.writeFileSync(path.join(dir, 'backup.json'), JSON.stringify(snapshot, null, 2), 'utf8');
  return snapshot;
}

/** Remove the current app-data dirs (fresh-profile simulation); user data is restored from backup afterwards. */
export function resetAppdata() {
  for (const d of [APPDATA, LOCALAPPDATA]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 });
  return { appExists: fs.existsSync(APPDATA), localExists: fs.existsSync(LOCALAPPDATA) };
}

export function restoreAppdata(tag) {
  const dir = path.join(BACKUP_ROOT, tag);
  const snap = JSON.parse(fs.readFileSync(path.join(dir, 'backup.json'), 'utf8'));
  for (const d of [APPDATA, LOCALAPPDATA]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 });
  if (snap.before.app.exists) copyDir(path.join(dir, 'roaming'), APPDATA);
  if (snap.before.local.exists) copyDir(path.join(dir, 'local'), LOCALAPPDATA);
  const after = { app: dirManifest(APPDATA), local: dirManifest(LOCALAPPDATA) };
  const ok = (!snap.before.app.exists || after.app.treeSha === snap.before.app.treeSha) && (!snap.before.local.exists || after.local.treeSha === snap.before.local.treeSha);
  const res = { ok, tag, app: { before: snap.before.app, after: after.app, match: !snap.before.app.exists || after.app.treeSha === snap.before.app.treeSha }, local: { before: snap.before.local, after: after.local, match: !snap.before.local.exists || after.local.treeSha === snap.before.local.treeSha } };
  fs.writeFileSync(path.join(dir, 'restore.json'), JSON.stringify(res, null, 2), 'utf8');
  return res;
}

/** Kill any openpcb-ai process (only used after the app we spawned failed to exit gracefully). */
export function killAppPids() {
  const pids = appPids();
  for (const pid of pids) {
    try { execFileSync('powershell', ['-NoProfile', '-Command', `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`], { timeout: 15000, stdio: 'ignore', windowsHide: true }); } catch { /* ignore */ }
  }
  return appPids();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2] || 'status';
  const tag = (process.argv.find((x) => x.startsWith('--tag=')) || '--tag=manual').slice(6);
  if (cmd === 'backup') { const s = backupAppdata(tag); console.log(JSON.stringify(s.before)); }
  else if (cmd === 'reset') { console.log(JSON.stringify({ reset: resetAppdata() })); }
  else if (cmd === 'restore') { const r = restoreAppdata(tag); console.log(JSON.stringify({ ok: r.ok, app: r.app.match, local: r.local.match })); process.exitCode = r.ok ? 0 : 1; }
  else { console.log(JSON.stringify({ appdata: APPDATA, app: dirManifest(APPDATA), local: dirManifest(LOCALAPPDATA), pids: appPids() }, null, 2)); }
}
