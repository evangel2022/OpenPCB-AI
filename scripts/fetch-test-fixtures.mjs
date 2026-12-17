// SPDX-License-Identifier: Apache-2.0
// P1-004 — fetch / regenerate the LOCAL-ONLY test fixtures used by the regression suite.
//
// IMPORTANT: the KiCad official demo projects are GPL-3.0 third-party data. They are NOT part of
// OpenPCB AI and are NOT shipped in the source or binary candidates. This script places them under
// `artifacts/` (ignored by the source packaging), only for local testing; do not redistribute them
// and do not copy them into `public/`, `dist/`, an installer or any release artifact.
//
// What it prepares (all under artifacts/, local only):
//   1. upstream-original GPL-3.0 KiCad demos (pinned commit, KiCad/kicad-source-mirror):
//        artifacts/ui005/test-projects/{ecc83,complex_hierarchy,kit-dev-coldfire-xilinx_5213}/
//        artifacts/ui005/test-projects/LICENSE-KiCad-GPL-3.0.txt
//   2. locally derived test variants (from those demos, GPL-3.0):
//        zh-中文 路径 工程/ (renamed complex_hierarchy), missing-files/ (child sheet absent),
//        standalone-pcb/ (ecc83 PCB + WRL only), standalone-sch/ (complex schematics only)
//   3. a derived negative fixture: artifacts/p1_001/test-projects/known-issues (gen-p1-fixtures.mjs)
//   4. self-authored synthetic fixtures (no third-party content):
//        artifacts/p1_002/test-projects/{bom-special,bom-large}  (scripts/p1_002/gen_bom_fixtures.py)
//        artifacts/p1_003/test-projects/scale-*                   (scripts/p1_003/scale_gen.py)
//
// Usage:
//   node scripts/fetch-test-fixtures.mjs             fetch what is missing, build variants + generators
//   node scripts/fetch-test-fixtures.mjs --verify    read-only verification of existing fixtures/provenance
//   node scripts/fetch-test-fixtures.mjs --no-generators
//   node scripts/fetch-test-fixtures.mjs --force     re-download upstream demo dirs (overwrites them)
//
// In a checkout that already has the fixtures (e.g. the maintainer tree), the default run is a
// no-op apart from a read-only verification: existing upstream directories are never overwritten.
// See scripts/p1_004/FIXTURES.md for provenance, licences and expected counts.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(`--${f}`);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const VERIFY_ONLY = hasFlag('verify');
const FORCE = hasFlag('force');
const NO_GENERATORS = hasFlag('no-generators');

const REPO = 'KiCad/kicad-source-mirror';
const COMMIT = '56535244d71ed1dddb33a67337bdd61e3c05a169'; // provenance snapshot, 2026-12-16T06:40:06Z
const UI = path.join(ROOT, 'artifacts/ui005/test-projects');
const PROJECTS = ['ecc83', 'complex_hierarchy', 'kit-dev-coldfire-xilinx_5213'];
// Intentionally NOT downloaded (see artifacts/ui005/test-projects/PROVENANCE.md "Omitted upstream files").
const OMITTED = new Set([
  'demos/ecc83/ecc83-pp_v2.kicad_pcb', 'demos/ecc83/ecc83-pp_v2.kicad_pro', 'demos/ecc83/ecc83-pp_v2.kicad_sch',
  'demos/kit-dev-coldfire-xilinx_5213/prj.3dshapes/Device.switch_toggle_horizontal_right_angle_PC_terminal.wings',
  'demos/kit-dev-coldfire-xilinx_5213/prj.3dshapes/Jack.wings',
  'demos/kit-dev-coldfire-xilinx_5213/prj.3dshapes/push_butt_4pads.wings',
]);
const PROVENANCE_OUT = path.join(ROOT, 'artifacts/ui005/FETCH_PROVENANCE.json');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const gitBlobSha1 = (buf) => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[fixtures]', ...a);

async function fetchBuf(url, { tries = 4, timeoutMs = 90000, headers = {} } = {}) {
  let lastErr = null;
  for (let i = 0; i < tries; i++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'openpcb-ai-fetch-test-fixtures/1.0', ...headers } });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      if (i < tries - 1) await sleep(1200 * (i + 1));
    } finally { clearTimeout(timer); }
  }
  throw new Error(`fetch failed: ${url} (${lastErr?.message || lastErr})`);
}
async function fetchJson(url, opts) { return JSON.parse((await fetchBuf(url, opts)).toString('utf8')); }

/** List upstream files for the three demo dirs: git tree API first, then jsDelivr flat listing fallback. */
async function listUpstream() {
  const out = new Map(); // path (repo-relative) -> { size, sha? }
  const add = (p, size, sha) => { if (PROJECTS.some((n) => p.startsWith(`demos/${n}/`)) && !OMITTED.has(p)) out.set(p, { size: size ?? null, sha: sha ?? null }); };
  try {
    const tree = await fetchJson(`https://api.github.com/repos/${REPO}/git/trees/${COMMIT}?recursive=1`, { headers: { Accept: 'application/vnd.github+json' } });
    if (tree.truncated) log('warning: GitHub tree listing truncated; using what was returned');
    for (const e of tree.tree || []) if (e.type === 'blob') add(e.path, e.size, e.sha);
    if (out.size >= 81) return { files: out, source: 'github-git-tree' };
    log(`git tree listed only ${out.size} demo files; trying jsDelivr listing`);
  } catch (e) { log('GitHub tree listing failed:', e.message); }
  try {
    const flat = await fetchJson(`https://data.jsdelivr.com/v1/package/gh/${REPO}@${COMMIT}/flat`);
    for (const e of flat.files || []) add(String(e.name || '').replace(/^\/+/, ''), e.size ?? null, null);
    if (out.size >= 81) return { files: out, source: 'jsdelivr-flat' };
  } catch (e) { log('jsDelivr flat listing failed:', e.message); }
  if (out.size === 0) throw new Error('could not list upstream demo files (GitHub API + jsDelivr both failed). Check network access and retry.');
  return { files: out, source: 'partial-listing' };
}

async function downloadFile(repoPath, meta) {
  const enc = repoPath.split('/').map(encodeURIComponent).join('/');
  const urls = [
    `https://fastly.jsdelivr.net/gh/${REPO}@${COMMIT}/${enc}`,
    `https://cdn.jsdelivr.net/gh/${REPO}@${COMMIT}/${enc}`,
    `https://raw.githubusercontent.com/${REPO}/${COMMIT}/${enc}`,
    `https://api.github.com/repos/${REPO}/contents/${enc}?ref=${COMMIT}`,
  ];
  let lastErr = null;
  for (const u of urls) {
    try {
      const buf = await fetchBuf(u, { headers: u.includes('api.github.com') ? { Accept: 'application/vnd.github.raw' } : {}, tries: 2 });
      if (buf.length === 0 && (meta.size ?? 0) > 0) throw new Error('empty body');
      if (meta.size != null && buf.length !== meta.size) throw new Error(`size ${buf.length} != expected ${meta.size}`);
      if (meta.sha && gitBlobSha1(buf) !== meta.sha) throw new Error(`git blob sha1 mismatch (${gitBlobSha1(buf)} != ${meta.sha})`);
      return buf;
    } catch (e) { lastErr = e; }
  }
  throw new Error(`download failed for ${repoPath}: ${lastErr?.message || lastErr}`);
}

function existsAll() {
  return PROJECTS.every((p) => fs.existsSync(path.join(UI, p)) && fs.readdirSync(path.join(UI, p)).length > 0)
    && ['zh-中文 路径 工程', 'missing-files', 'standalone-pcb', 'standalone-sch'].every((p) => fs.existsSync(path.join(UI, p)))
    && fs.existsSync(path.join(ROOT, 'artifacts/p1_001/test-projects/known-issues'))
    && fs.existsSync(path.join(ROOT, 'artifacts/p1_002/test-projects/bom-special'))
    && fs.existsSync(path.join(ROOT, 'artifacts/p1_002/test-projects/bom-large'))
    && fs.existsSync(path.join(ROOT, 'artifacts/p1_003/test-projects/scale-160'));
}

/** Read-only verification: compare existing fixture files against artifacts/ui005/test-projects/provenance.json when present. */
function verifyExisting() {
  const provPath = path.join(UI, 'provenance.json');
  if (!fs.existsSync(provPath)) { log('no provenance.json present — nothing to compare against (fresh fetch target)'); return { checked: 0, mismatches: [] }; }
  let prov; try { prov = JSON.parse(fs.readFileSync(provPath, 'utf8')); } catch { log('provenance.json unreadable; skipping hash cross-check'); return { checked: 0, mismatches: [] }; }
  // provenance.json (schema openpcb-ui005-testdata-provenance-v1) has projects[].files[] with localPath/sha256.
  // Also accept generic {files:[{path,sha256}]} shapes.
  const rows = [];
  const visit = (v, prefix = '') => {
    if (!v) return;
    if (Array.isArray(v)) { for (const x of v) visit(x, prefix); return; }
    if (typeof v === 'object') {
      if (typeof v.localPath === 'string' && typeof v.sha256 === 'string') rows.push({ rel: prefix ? `${prefix}/${v.localPath}` : v.localPath, sha256: v.sha256 });
      else if (typeof v.relPath === 'string' && typeof v.sha256 === 'string') rows.push({ rel: prefix ? `${prefix}/${v.relPath}` : v.relPath, sha256: v.sha256 });
      else if (typeof v.path === 'string' && typeof v.sha256 === 'string') rows.push({ rel: v.path, sha256: v.sha256 });
      for (const k of Object.keys(v)) if (v[k] && typeof v[k] === 'object') visit(v[k], k === 'files' && Array.isArray(v.files) ? prefix : prefix);
    }
  };
  // top-level projects[]: prefix each project's relative file paths with the project dir
  for (const proj of Array.isArray(prov.projects) ? prov.projects : []) {
    for (const f of Array.isArray(proj.files) ? proj.files : []) {
      const rel = f.localPath || `${proj.localPath || proj.id}/${f.relPath}`;
      if (rel && f.sha256) rows.push({ rel, sha256: f.sha256 });
    }
  }
  if (rows.length === 0) visit(prov);
  const mismatches = []; let checked = 0;
  for (const r of rows) {
    const rel = String(r.rel).replace(/\\/g, '/').replace(/^artifacts\/ui005\/test-projects\//, '');
    const abs = path.join(UI, rel);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) { mismatches.push(`${rel}: listed in provenance but missing on disk`); continue; }
    const h = sha256(fs.readFileSync(abs));
    checked += 1;
    if (r.sha256 && h !== r.sha256) mismatches.push(`${rel}: ${h} != provenance ${r.sha256}`);
  }
  // fallback: checksums-before.sha256 if present
  const sums = path.join(UI, 'checksums-before.sha256');
  if (checked === 0 && fs.existsSync(sums)) {
    for (const line of fs.readFileSync(sums, 'utf8').split(/\r?\n/)) {
      const m = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line.trim()); if (!m) continue;
      const what = m[2].replace(/\\/g, '/'); const rel = what.includes('test-projects/') ? what.split('test-projects/').pop() : what;
      const abs = path.join(UI, rel); if (!fs.existsSync(abs)) continue;
      checked += 1; const h = sha256(fs.readFileSync(abs)); if (h !== m[1].toLowerCase()) mismatches.push(`${rel}: sha256 mismatch`);
    }
  }
  log(`verify: checked ${checked} existing fixture files against provenance/checksums; mismatches=${mismatches.length}`);
  for (const m of mismatches.slice(0, 10)) log('  MISMATCH', m);
  return { checked, mismatches };
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true, errorOnExist: false });
}

/** Derived local variants (all GPL-3.0, derived from complex_hierarchy / ecc83). */
function buildVariants() {
  const srcC = path.join(UI, 'complex_hierarchy');
  const srcE = path.join(UI, 'ecc83');
  const created = [];
  // 1) Chinese path + spaces variant (same transformations as the original UI-005 derivation)
  const zh = path.join(UI, 'zh-中文 路径 工程');
  if (FORCE || !fs.existsSync(zh)) {
    fs.rmSync(zh, { recursive: true, force: true });
    fs.mkdirSync(zh, { recursive: true });
    copyDir(path.join(srcC, 'complex_hierarchy.pretty'), path.join(zh, 'complex_hierarchy.pretty'));
    fs.copyFileSync(path.join(srcC, 'fp-lib-table'), path.join(zh, 'fp-lib-table'));
    fs.copyFileSync(path.join(srcC, 'complex_hierarchy.kicad_pcb'), path.join(zh, '复杂层级 板.kicad_pcb'));
    fs.copyFileSync(path.join(srcC, 'ampli_ht.kicad_sch'), path.join(zh, '功放 子页.kicad_sch'));
    fs.copyFileSync(path.join(srcC, 'complex_hierarchy.kicad_sym'), path.join(zh, '复杂层级 工程.kicad_sym'));
    const rootSch = fs.readFileSync(path.join(srcC, 'complex_hierarchy.kicad_sch'), 'utf8');
    const oldSheet = '(property "Sheetfile" "ampli_ht.kicad_sch"';
    const newSheet = '(property "Sheetfile" "功放 子页.kicad_sch"';
    const n1 = rootSch.split(oldSheet).length - 1;
    if (n1 !== 2) throw new Error(`zh variant: expected 2 Sheetfile properties, found ${n1}`);
    fs.writeFileSync(path.join(zh, '复杂层级 根.kicad_sch'), rootSch.split(oldSheet).join(newSheet), 'utf8');
    const pro = fs.readFileSync(path.join(srcC, 'complex_hierarchy.kicad_pro'), 'utf8');
    const oldMeta = '"filename": "complex_hierarchy.kicad_pro"', newMeta = '"filename": "复杂层级 工程.kicad_pro"';
    if (pro.split(oldMeta).length - 1 !== 1) throw new Error('zh variant: meta.filename occurrence != 1');
    fs.writeFileSync(path.join(zh, '复杂层级 工程.kicad_pro'), pro.replace(oldMeta, newMeta), 'utf8');
    const sym = fs.readFileSync(path.join(srcC, 'sym-lib-table'), 'utf8');
    const oldSym = '${KIPRJMOD}/complex_hierarchy.kicad_sym', newSym = '${KIPRJMOD}/复杂层级 工程.kicad_sym';
    if (sym.split(oldSym).length - 1 !== 1) throw new Error('zh variant: sym-lib-table target occurrence != 1');
    fs.writeFileSync(path.join(zh, 'sym-lib-table'), sym.replace(oldSym, newSym), 'utf8');
    created.push('zh-中文 路径 工程');
  }
  // 2) missing-files: complex_hierarchy without the child schematic ampli_ht.kicad_sch
  const miss = path.join(UI, 'missing-files');
  if (FORCE || !fs.existsSync(miss)) {
    fs.rmSync(miss, { recursive: true, force: true });
    copyDir(srcC, miss);
    fs.rmSync(path.join(miss, 'ampli_ht.kicad_sch'), { force: true });
    created.push('missing-files');
  }
  // 3) standalone-pcb: ecc83 PCB + its local WRL only (no .kicad_pro / no schematic)
  const stPcb = path.join(UI, 'standalone-pcb');
  if (FORCE || !fs.existsSync(stPcb)) {
    fs.rmSync(stPcb, { recursive: true, force: true });
    fs.mkdirSync(path.join(stPcb, '3d_shapes'), { recursive: true });
    fs.copyFileSync(path.join(srcE, 'ecc83-pp.kicad_pcb'), path.join(stPcb, 'ecc83-pp.kicad_pcb'));
    fs.copyFileSync(path.join(srcE, '3d_shapes', 'ecc83.wrl'), path.join(stPcb, '3d_shapes', 'ecc83.wrl'));
    created.push('standalone-pcb');
  }
  // 4) standalone-sch: complex schematics only (root + child)
  const stSch = path.join(UI, 'standalone-sch');
  if (FORCE || !fs.existsSync(stSch)) {
    fs.rmSync(stSch, { recursive: true, force: true });
    fs.mkdirSync(stSch, { recursive: true });
    fs.copyFileSync(path.join(srcC, 'complex_hierarchy.kicad_sch'), path.join(stSch, 'complex_hierarchy.kicad_sch'));
    fs.copyFileSync(path.join(srcC, 'ampli_ht.kicad_sch'), path.join(stSch, 'ampli_ht.kicad_sch'));
    created.push('standalone-sch');
  }
  return created;
}

function run(cmd, argv, label) {
  log(`running: ${cmd} ${argv.join(' ')}  (${label})`);
  const r = spawnSync(cmd, argv, { cwd: ROOT, stdio: 'inherit', windowsHide: true, timeout: 900000 });
  if (r.error) throw new Error(`${label} failed to start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${label} exited with code ${r.status}`);
}
function runGenerators() {
  run(process.execPath, ['scripts/gen-p1-fixtures.mjs'], 'P1-001 known-issues derivation');
  let py = 'python';
  if (spawnSync(py, ['--version'], { cwd: ROOT, stdio: 'ignore', windowsHide: true }).status !== 0) py = 'py';
  run(py, ['scripts/p1_002/gen_bom_fixtures.py'], 'P1-002 synthetic BOM fixtures');
  run(py, ['scripts/p1_003/scale_gen.py'], 'P1-003 synthetic scale fixtures');
}

async function main() {
  log(`root=${ROOT}  upstream=${REPO}@${COMMIT.slice(0, 12)}  verifyOnly=${VERIFY_ONLY}`);
  log('GPL-3.0 local test data only — these fixtures are NOT part of OpenPCB AI and are NOT redistributed.');
  fs.mkdirSync(UI, { recursive: true });

  if (VERIFY_ONLY) {
    const v = verifyExisting();
    process.exit(v.mismatches.length ? 1 : 0);
  }

  // upstream demos: skip directories that already exist (never overwrite the maintainer's frozen copies unless --force)
  const needFetch = FORCE || PROJECTS.some((p) => !fs.existsSync(path.join(UI, p)) || fs.readdirSync(path.join(UI, p)).length === 0);
  let listing = null;
  if (needFetch) {
    listing = await listUpstream();
    log(`upstream listing: ${listing.files.size} files from ${listing.source}`);
    if (listing.files.size < 75) log('warning: fewer files than the expected 81 upstream demo files; fetching what was listed');
    const fetched = [];
    for (const proj of PROJECTS) {
      const dstRoot = path.join(UI, proj);
      if (FORCE) fs.rmSync(dstRoot, { recursive: true, force: true });
      const paths = Array.from(listing.files.keys()).filter((p) => p.startsWith(`demos/${proj}/`)).sort();
      if (!paths.length) { log(`warning: no upstream files listed for ${proj}; leaving it absent`); continue; }
      let done = 0;
      const workers = Array.from({ length: 6 }, async () => {
        while (paths.length) {
          const p = paths.shift();
          const meta = listing.files.get(p);
          const buf = await downloadFile(p, meta);
          const rel = p.slice(`demos/${proj}/`.length);
          const abs = path.join(dstRoot, rel);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, buf);
          fetched.push({ path: p, local: `artifacts/ui005/test-projects/${proj}/${rel}`, bytes: buf.length, sha256: sha256(buf), gitBlobSha1: gitBlobSha1(buf), expectedBlobSha1: meta?.sha || null });
          done += 1;
          if (done % 20 === 0) log(`  ${proj}: ${done}/${paths.length + done} files`);
        }
      });
      await Promise.all(workers);
      log(`  ${proj}: ${done} upstream files fetched`);
    }
    // upstream GPL-3.0 LICENSE text (needed for provenance when present; local-only)
    const licDst = path.join(UI, 'LICENSE-KiCad-GPL-3.0.txt');
    if (FORCE || !fs.existsSync(licDst)) {
      try {
        const buf = await downloadFile('LICENSE', { size: null, sha: null });
        fs.writeFileSync(licDst, buf);
        fetched.push({ path: 'LICENSE', local: 'artifacts/ui005/test-projects/LICENSE-KiCad-GPL-3.0.txt', bytes: buf.length, sha256: sha256(buf) });
      } catch (e) { log('warning: could not fetch upstream LICENSE:', e.message); }
    }
    const prov = { generatedAt: new Date().toISOString(), upstreamRepo: `https://github.com/${REPO}`, pinnedCommit: COMMIT, upstreamLicense: 'GPL-3.0', localOnly: true, note: 'Third-party GPL-3.0 KiCad demo data for local tests only — never shipped/redistributed. See scripts/p1_004/FIXTURES.md.', listingSource: listing.source, omittedUpstreamFiles: Array.from(OMITTED), fetched };
    fs.mkdirSync(path.dirname(PROVENANCE_OUT), { recursive: true });
    fs.writeFileSync(PROVENANCE_OUT, JSON.stringify(prov, null, 2), 'utf8');
    log(`provenance written: ${path.relative(ROOT, PROVENANCE_OUT)} (${fetched.length} files)`);
  } else {
    log('upstream demo directories already present — skipping download (read-only; use --force to refetch)');
  }

  // derived variants (only create missing ones; never rewrite existing local copies unless --force)
  const created = buildVariants();
  log(created.length ? `derived variants created: ${created.join(', ')}` : 'derived variants already present — skipped');

  // generators (idempotent, self-authored fixtures; skip existing derived directories only via -force rules inside the generators)
  if (!NO_GENERATORS) {
    if (!fs.existsSync(path.join(UI, 'ecc83'))) throw new Error('cannot run generators: upstream ecc83 missing');
    runGenerators();
  } else log('--no-generators: skipping p1_001/p1_002/p1_003 generators');

  const v = verifyExisting();
  const ok = existsAll();
  log(`fixtures complete: ${ok}; provenance mismatches: ${v.mismatches.length}`);
  if (!ok) process.exitCode = 1;
  if (v.mismatches.length) process.exitCode = 1;
}

main().catch((e) => { console.error('[fixtures] ERROR:', e?.stack || e); process.exit(1); });
