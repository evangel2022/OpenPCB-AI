// SPDX-License-Identifier: Apache-2.0
// P1-005 final deliverable manifest -> artifacts/p1_005/release/RELEASE_MANIFEST.sha256
// (also artifacts/p1_005/final-artifacts.sha256). Covers P1-005 reports/compliance/evidence/candidates/
// test-results/baseline + root public docs/assets/source/scripts. Excludes .work, extracted staging
// dirs, node_modules/dist/target and frozen P1-003/P1-002 evidence (covered by baseline).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const ROOT = process.cwd();
const P1 = path.join(ROOT, 'artifacts/p1_005');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
const out = new Set();
const add = (f) => { if (fs.existsSync(f) && fs.statSync(f).isFile()) out.add(f); };
const skip = (r) => r.startsWith('artifacts/p1_005/.work/') || r.startsWith('artifacts/p1_005/source/OpenPCB-AI-0.3.0-rc.3-source/') || /RELEASE_MANIFEST\.sha256$|final-artifacts\.sha256$/.test(r) || r === 'artifacts/p1_005/release/SHA256SUMS';
const addDir = (dir, sk = skip) => { if (!fs.existsSync(dir)) return; const rec = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const abs = path.join(d, e.name); const r = rel(abs); if (sk(r)) continue; if (e.isDirectory()) rec(abs); else if (e.isFile()) out.add(abs); } }; rec(dir); };
addDir(P1);
for (const f of ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', '.gitignore', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'vite.config.ts', 'eslint.config.js', 'index.html', 'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/build.rs', 'src-tauri/tauri.conf.json']) add(path.join(ROOT, f));
for (const d of ['assets', 'src', 'src-tauri/src', 'src-tauri/icons', 'src-tauri/capabilities', 'scripts', 'public', 'docs']) addDir(path.join(ROOT, d), (r) => r.startsWith('scripts/p1_002/__pycache__/') || r.includes('/__pycache__/') || r.startsWith('scripts/p1_005/.work/'));
const files = Array.from(out).filter((f) => !skip(rel(f))).sort((a, b) => rel(a).localeCompare(rel(b)));
const content = files.map((f) => `${sha(f)}  ${rel(f)}`).join('\n') + '\n';
fs.writeFileSync(path.join(P1, 'release/RELEASE_MANIFEST.sha256'), content, 'utf8');
fs.writeFileSync(path.join(P1, 'final-artifacts.sha256'), content, 'utf8');
const bDir = path.join(P1, 'release/OpenPCB-AI-0.3.0-rc.3-win-x64');
const bZip = path.join(P1, 'release/OpenPCB-AI-0.3.0-rc.3-win-x64.zip');
const sZip = path.join(P1, 'source/OpenPCB-AI-0.3.0-rc.3-source.zip');
const exe = path.join(bDir, 'openpcb-ai.exe');
const lines = [];
if (fs.existsSync(bZip)) { lines.push(`${sha(bZip)}  ${path.basename(bZip)}`); lines.push(`${sha(exe)}  ${path.relative(path.join(P1, 'release'), exe).replace(/\\/g, '/')}`); for (const f of ['SHA256SUMS.txt', 'RELEASE_MANIFEST.json']) if (fs.existsSync(path.join(bDir, f))) lines.push(`${sha(path.join(bDir, f))}  ${path.relative(path.join(P1, 'release'), path.join(bDir, f)).replace(/\\/g, '/')}`); }
if (fs.existsSync(sZip)) { lines.push(`${sha(sZip)}  source/${path.basename(sZip)}`); if (fs.existsSync(path.join(P1, 'source/SOURCE_BUILD_OUTPUT.json'))) lines.push(`${sha(path.join(P1, 'source/SOURCE_BUILD_OUTPUT.json'))}  source/SOURCE_BUILD_OUTPUT.json`); }
lines.push(`${sha(path.join(P1, 'release/RELEASE_MANIFEST.sha256'))}  RELEASE_MANIFEST.sha256`);
fs.writeFileSync(path.join(P1, 'release/SHA256SUMS'), lines.join('\n') + '\n', 'utf8');
console.log(`P1-005 final manifest: ${files.length} files, ${content.length} bytes`);
console.log('  manifest sha256:', sha(path.join(P1, 'release/RELEASE_MANIFEST.sha256')));
console.log('  release/SHA256SUMS sha256:', sha(path.join(P1, 'release/SHA256SUMS')));
