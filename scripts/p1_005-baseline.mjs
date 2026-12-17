// SPDX-License-Identifier: Apache-2.0
// P1-005 baseline snapshot (before any P1-005 change): freeze P1-004 deliverables/rc.3 candidates,
// P1-003/P1-002/P1-001/UI-005/UI-003 evidence, and historical docs.
// P1-005 outputs live in artifacts/p1_005/**; new/updated public docs: README.md, README.zh-CN.md,
// assets/**, docs/README_CONTENT_AUDIT.md, docs/PUBLICATION_EXCLUSION_AUDIT.md, docs/LICENSING.md,
// NOTICE, COPYRIGHT, CHANGELOG.md, .gitignore. Usage: node scripts/p1_005-baseline.mjs snapshot|verify
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const ROOT = process.cwd();
const OUT = path.join(ROOT, 'artifacts/p1_005');
const MANIFEST = path.join(OUT, 'baseline.sha256');
const SUMMARY = path.join(OUT, 'baseline-summary.json');
function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) { if (['node_modules', '.git'].includes(ent.name)) continue; walk(abs, base, out); }
    else if (ent.isFile()) out.push(path.relative(base, abs).replace(/\\/g, '/'));
  }
  return out;
}
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const groups = [
  { key: 'p1_004_deliverables', immutable: true, paths: ['artifacts/p1_004'], exclude: ['artifacts/p1_004/.work', 'artifacts/p1_004/source/OpenPCB-AI-0.3.0-rc.3-source', 'artifacts/p1_004/exports'] },
  { key: 'p1_003_deliverables', immutable: true, paths: ['artifacts/p1_003'], exclude: ['artifacts/p1_003/.work', 'artifacts/p1_003/exports'] },
  { key: 'p1_002_evidence', immutable: true, paths: ['artifacts/p1_002'] },
  { key: 'p1_002_release', immutable: true, paths: ['artifacts/release/p1-002'] },
  { key: 'ui005_p1_001_ui003', immutable: true, paths: ['artifacts/p1_001', 'artifacts/ui005', 'artifacts/ui003', 'artifacts/screenshots', 'artifacts/smoke-report-web.json', 'artifacts/smoke-report-tauri.json'] },
  { key: 'docs_frozen_history', immutable: true, files: ['docs/P1_001_BASELINE_AUDIT.md', 'docs/P1_001_LIMITATIONS.md', 'docs/P1_001_PERF_REPORT.md', 'docs/P1_002_BASELINE_AUDIT.md', 'docs/P1_002_BOM_VALIDATION.md', 'docs/P1_002_GERBER_INDEPENDENT_VALIDATION.md', 'docs/P1_002_LOCAL_SECURITY_AUDIT.md', 'docs/P1_002_NETLIST_INDEPENDENT_VALIDATION.md', 'docs/P1_002_STABILITY_REPORT.md', 'docs/P1_002_THIRD_PARTY_LICENSE_AUDIT.md', 'docs/P1_002_TRANSACTION_RELIABILITY.md', 'docs/P1_003_CHANGELOG.md', 'docs/P1_003_KNOWN_LIMITATIONS.md', 'docs/P1_003_README.md', 'docs/P1_003_RELEASE_GUIDE.md', 'docs/P1_003_RELEASE_NOTES.md', 'docs/P1_004_KNOWN_LIMITATIONS.md', 'docs/ACCEPTANCE_REPORT.md', 'docs/ACCEPTANCE_REPORT_P1_001.md', 'docs/ACCEPTANCE_REPORT_P1_002.md', 'docs/ACCEPTANCE_REPORT_UI002.md', 'docs/ACCEPTANCE_REPORT_UI004.md', 'docs/ACCEPTANCE_REPORT_UI005.md', 'docs/ASSETS_LICENSES.md', 'docs/MVP_DEMO_SCRIPT.md', 'docs/MVP_KNOWN_LIMITATIONS.md', 'docs/MVP_RC_README.md', 'docs/MVP_RELEASE_GUIDE.md', 'docs/RELEASE_MANIFEST.sha256'] },
  { key: 'source_before_p1_005', paths: ['src', 'src-tauri/src', 'scripts', 'public', 'src-tauri/icons'], exclude: ['scripts/p1_005', 'scripts/p1_005-baseline.mjs', 'scripts/p1_005-*.mjs'] },
  { key: 'config_before_p1_005', files: ['package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'vite.config.ts', 'eslint.config.js', 'index.html', 'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json', 'README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', '.gitignore', 'docs/LICENSING.md', 'docs/THIRD_PARTY_NOTICES.md', 'docs/DISTRIBUTION_POLICY.md'] },
  { key: 'dist_exe_before_p1_005', paths: ['dist'], files: ['src-tauri/target/release/openpcb-ai.exe'] },
];
function collect(g) {
  const set = new Set();
  for (const p of g.paths ?? []) {
    const abs = path.join(ROOT, p);
    if (!fs.existsSync(abs)) continue;
    if (fs.statSync(abs).isDirectory()) for (const r of walk(abs)) { const full = rel(path.join(abs, r)); if (g.exclude?.some((x) => full === x || full.startsWith(x + '/'))) continue; set.add(rel(path.join(abs, r))); }
    else set.add(rel(abs));
  }
  for (const f of g.files ?? []) if (fs.existsSync(path.join(ROOT, f))) set.add(f);
  return Array.from(set).filter((x) => !(g.exclude?.some((e) => x === e || x.startsWith(e + '/')))).sort();
}
function snapshot() {
  fs.mkdirSync(OUT, { recursive: true });
  const all = []; const summary = { createdAt: new Date().toISOString(), root: ROOT, groups: {}, files: 0, bytes: 0 };
  for (const g of groups) {
    const files = collect(g); const tree = crypto.createHash('sha256'); let bytes = 0;
    for (const f of files) { const abs = path.join(ROOT, f); bytes += fs.statSync(abs).size; const h = sha(abs); all.push(`${h}  ${f}`); tree.update(`${f}\0${h}\n`); }
    summary.groups[g.key] = { files: files.length, bytes, treeSha256: tree.digest('hex'), immutable: !!g.immutable };
    summary.files += files.length; summary.bytes += bytes;
  }
  all.sort((a, b) => a.slice(66).localeCompare(b.slice(66)));
  fs.writeFileSync(MANIFEST, all.join('\n') + '\n', 'utf8');
  fs.writeFileSync(SUMMARY, JSON.stringify(summary, null, 2), 'utf8');
  console.log(`P1-005 baseline: ${summary.files} files, ${summary.bytes} bytes`);
  for (const [k, v] of Object.entries(summary.groups)) console.log(`  ${k}: files=${v.files} bytes=${v.bytes} tree=${v.treeSha256.slice(0, 16)}… immutable=${v.immutable}`);
}
function verify() {
  const summary = JSON.parse(fs.readFileSync(SUMMARY, 'utf8')); let bad = 0;
  for (const g of groups) {
    if (!g.immutable) continue;
    const exp = summary.groups[g.key]; const files = collect(g);
    const tree = crypto.createHash('sha256'); let bytes = 0;
    for (const f of files) { const abs = path.join(ROOT, f); const h = sha(abs); bytes += fs.statSync(abs).size; tree.update(`${f}\0${h}\n`); }
    const ok = tree.digest('hex') === exp.treeSha256 && files.length === exp.files;
    if (!ok) bad += 1;
    console.log(`[${ok ? 'OK' : 'FAIL'}] ${g.key}: files=${files.length}/${exp.files} bytes=${bytes} treeMatch=${ok}`);
  }
  console.log(bad ? 'P1_005_BASELINE=FAIL' : 'P1_005_BASELINE=OK');
  if (bad) process.exit(1);
}
if (process.argv[2] === 'verify') verify(); else snapshot();
