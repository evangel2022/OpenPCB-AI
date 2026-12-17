// SPDX-License-Identifier: Apache-2.0
// P1-005 WP9: assemble the refreshed **Windows Binary Candidate** (P1-005 presentation refresh).
// New output dirs under artifacts/p1_005 (P1-004 candidates stay frozen). Uses the unchanged P1-004
// rc.3 exe (sha 3f72bcb9…) + new bilingual READMEs, real screenshots, P1-005 public docs + compliance.
// Usage: node scripts/p1_005-build-rc.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const VERSION = '0.3.0-rc.3';
const NAME = `OpenPCB-AI-${VERSION}-win-x64`;
const REL = path.join(ROOT, 'artifacts/p1_005/release');
const OUT = path.join(REL, NAME);
const ZIP = path.join(REL, `${NAME}.zip`);
const EXE_SRC = path.join(ROOT, 'artifacts/p1_004/release', NAME, 'openpcb-ai.exe');
const EXE_EXPECT = '3f72bcb9da0de582d06341b99fdd7cd28f947d41229bc27c005123857556ed43';
const P1 = path.join(ROOT, 'artifacts/p1_005');
const C = path.join(P1, 'compliance');
const P4 = path.join(ROOT, 'artifacts/p1_004');
const shaFile = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', cwd: ROOT, timeout: 30000 }).trim(); } catch { return ''; } };
const runShell = (line) => { try { return execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', line], { encoding: 'utf8', cwd: ROOT, timeout: 30000 }).trim(); } catch { return ''; } };

export const PUBLIC_DOCS = ['LICENSING.md', 'THIRD_PARTY_NOTICES.md', 'DISTRIBUTION_POLICY.md', 'P1_005_KNOWN_LIMITATIONS.md', 'README_CONTENT_AUDIT.md', 'PUBLICATION_EXCLUSION_AUDIT.md', 'KICAD_MANIFEST_SPEC.md', 'KICAD_PROJECT_IMPORT.md', 'NETLIST_AND_COMPONENT_MAPPING.md', 'BOM_EXPORT.md', 'DRC_ERC_CAPABILITIES.md', 'GERBER_EXPORT.md', 'PROJECT_TRANSACTION_SAFETY.md', 'GRAPHICS_STANDARD.md', 'TEST_FIXTURES.md'];
export const REQUIRED_SCREENSHOTS = ['dashboard.png', 'schematic-editor.png', 'pcb-layout-editor.png', 'pcb-3d-viewer.png', 'ai-assistant.png', 'design-check.png'];

if (!fs.existsSync(EXE_SRC)) { console.error('missing P1-004 frozen exe:', EXE_SRC); process.exit(1); }
const exeSha = shaFile(EXE_SRC);
if (exeSha !== EXE_EXPECT) { console.error('P1-004 exe hash mismatch:', exeSha); process.exit(1); }
const exeStat = fs.statSync(EXE_SRC);
const missing = [];
function cp(src, dstRel, optional = false) {
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) { if (!optional) missing.push(rel(src)); return false; }
  const dst = path.join(OUT, dstRel); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst);
  copied.push({ path: dstRel.replace(/\\/g, '/'), bytes: fs.statSync(dst).size, sha256: shaFile(dst) }); return true;
}
function cpAny(src, dstRel) { return cp(src, dstRel, true); }
function cpSan(src, dstRel, repl = []) {
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) { missing.push(rel(src)); return false; }
  const dst = path.join(OUT, dstRel); fs.mkdirSync(path.dirname(dst), { recursive: true });
  let t = fs.readFileSync(src, 'utf8')
    .replace(/[A-Za-z]:\\AI-Lab\\OpenPCB-AI/g, '<repo>').replace(/[A-Za-z]:\/AI-Lab\/OpenPCB-AI/g, '<repo>')
    .replace(/[A-Za-z]:\\Users\\[^\\\s"'`<>]+/g, '<user-home>').replace(/[A-Za-z]:\/Users\/[^/\s"'`<>]+/g, '<user-home>');
  for (const [a, b] of repl) t = t.split(a).join(b);
  fs.writeFileSync(dst, t, 'utf8');
  copied.push({ path: dstRel.replace(/\\/g, '/'), bytes: fs.statSync(dst).size, sha256: shaFile(dst) }); return true;
}
function write(dstRel, content) { const dst = path.join(OUT, dstRel); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, content, 'utf8'); copied.push({ path: dstRel.replace(/\\/g, '/'), bytes: fs.statSync(dst).size, sha256: shaFile(dst) }); }
function treeHashDir(dir) { const files = []; const rec = (d, base) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const abs = path.join(d, e.name); const r = path.join(base, e.name).replace(/\\/g, '/'); if (e.isDirectory()) rec(abs, r); else files.push(r); } }; rec(dir, ''); const h = crypto.createHash('sha256'); for (const f of files) h.update(`${f}\0${shaFile(path.join(dir, f))}\n`); return { files: files.length, treeSha256: h.digest('hex') }; }
const copied = [];

if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
if (fs.existsSync(ZIP)) fs.rmSync(ZIP);

// ---- root ----
cp(EXE_SRC, 'openpcb-ai.exe');
for (const f of ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md']) cp(path.join(ROOT, f), f);
for (const f of ['LICENSE', 'NOTICE', 'COPYRIGHT']) { const a = path.join(ROOT, f), b = path.join(C, f); if (fs.existsSync(b) && shaFile(a) !== shaFile(b)) { console.error(`compliance copy ${f} differs from root`); process.exit(1); } }
if (shaFile(path.join(ROOT, 'LICENSE')) !== 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30') { console.error('root LICENSE is not official Apache-2.0 text'); process.exit(1); }
// ---- assets/screenshots ----
for (const f of REQUIRED_SCREENSHOTS) cp(path.join(ROOT, 'assets/screenshots', f), `assets/screenshots/${f}`);
for (const e of fs.readdirSync(path.join(ROOT, 'assets/screenshots')).sort()) { const abs = path.join(ROOT, 'assets/screenshots', e); if (fs.statSync(abs).isFile() && !REQUIRED_SCREENSHOTS.includes(e)) cp(abs, `assets/screenshots/${e}`); }
// ---- public docs (mirror repo docs/ layout so README links resolve inside package) ----
for (const d of PUBLIC_DOCS) cpSan(path.join(ROOT, 'docs', d), `docs/${d}`, d === 'KICAD_PROJECT_IMPORT.md' ? [["$env:OPENPCB_KICAD_TEST_ROOTS='<repo>\\artifacts\\ui005\\test-projects'", "$env:OPENPCB_KICAD_TEST_ROOTS='<repo>\\artifacts\\ui005\\test-projects'  # local-only GPL-3.0 fixtures; not shipped"]] : []);
// ---- compliance: licenses/SBOM/SPDX + audit docs ----
for (const f of ['SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json', 'SBOM/README.md', 'SBOM/SBOM-VALIDATION.json', 'SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json', 'SPDX/README.md', 'licenses/THIRD_PARTY_LICENSES_RUST.txt']) cpAny(path.join(C, f), f);
for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'TRADEMARKS.md', 'SOURCE_INFO.md']) cp(path.join(ROOT, 'public/kicad-webview', f), `licenses/kicad-webview/${f}`);
for (const f of ['LICENSE_AUDIT.md', 'DEPENDENCY_LICENSE_AUDIT.md']) cpAny(path.join(C, f), `docs/${f}`);
// ---- self-authored demo ----
for (const f of ['OpenPCB-Demo.kicad_pcb', 'OpenPCB-Demo.kicad_sch', 'project.json', 'README.md']) cp(path.join(ROOT, 'public/kicad-demo', f), `examples/OpenPCB-Demo/${f}`);
if (missing.length) { console.error('MISSING binary candidate inputs:\n  ' + missing.join('\n  ')); process.exit(1); }

// ---- BUILD_INFO ----
const buildInfo = {
  product: 'OpenPCB AI', version: VERSION, milestone: 'DSH-OPENPCB-P1-005 (presentation refresh)',
  platform: 'win-x64', releaseKind: 'local open-source candidate — Windows Binary Candidate (P1-005 presentation refresh; not publicly released)',
  author: 'Lei Meng <evangel2022@163.com>', copyright: 'Copyright (c) 2026 Lei Meng',
  license: 'Apache-2.0 (project-owned code/docs/self-authored demo/screenshots of the demo; third-party components retain their own licenses)',
  licenseSource: { name: 'Apache License 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0.txt', sha256: shaFile(path.join(ROOT, 'LICENSE')), bytes: fs.statSync(path.join(ROOT, 'LICENSE')).size, storedByteIdentical: true },
  builtAtUtc: new Date(exeStat.mtimeMs).toISOString(), assembledAtUtc: new Date().toISOString(),
  buildCommand: 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/p1_004-build-release.ps1  [RUSTFLAGS remap; unchanged P1-004 rc.3 exe reused for P1-005 — exe SHA-256 verified before packaging; no rebuild in P1-005]',
  exeProvenance: { from: 'artifacts/p1_004/release/OpenPCB-AI-0.3.0-rc.3-win-x64/openpcb-ai.exe (P1-004 frozen candidate)', reusedUnchanged: true, sha256: exeSha, bytes: exeStat.size },
  git: { isGitRepo: true, branch: 'main', head: null, commits: 0, origin: 'https://github.com/evangel2022/OpenPCB-AI.git', pushed: false, note: 'local Git repo initialized for P1-005; no commit/push/tag/Release; remote configured only' },
  toolchain: { node: process.version, npm: runShell('npm --version') || run('npm', ['--version']), rustc: run('rustc', ['--version']), cargo: run('cargo', ['--version']), tauriCli: runShell('npx tauri --version') || '', os: 'Windows x64' },
  executable: { file: 'openpcb-ai.exe', bytes: exeStat.size, sha256: exeSha },
  sourceSnapshot: {
    packageJson: shaFile(path.join(ROOT, 'package.json')), packageLock: shaFile(path.join(ROOT, 'package-lock.json')),
    cargoToml: shaFile(path.join(ROOT, 'src-tauri/Cargo.toml')), cargoLock: shaFile(path.join(ROOT, 'src-tauri/Cargo.lock')), tauriConf: shaFile(path.join(ROOT, 'src-tauri/tauri.conf.json')),
    distIndex: shaFile(path.join(ROOT, 'dist/index.html')), dist: treeHashDir(path.join(ROOT, 'dist')), kicadWebviewDist: treeHashDir(path.join(ROOT, 'dist/kicad-webview')),
    readmeEn: shaFile(path.join(ROOT, 'README.md')), readmeZh: shaFile(path.join(ROOT, 'README.zh-CN.md')), changelog: shaFile(path.join(ROOT, 'CHANGELOG.md')),
    notice: shaFile(path.join(ROOT, 'NOTICE')), copyright: shaFile(path.join(ROOT, 'COPYRIGHT')), assetsScreenshots: treeHashDir(path.join(ROOT, 'assets/screenshots')),
    publicDocs: PUBLIC_DOCS.map((d) => ({ file: `docs/${d}`, sha256: shaFile(path.join(ROOT, 'docs', d)) })),
    kicadWebviewLicenses: { license: shaFile(path.join(ROOT, 'public/kicad-webview/LICENSE')), thirdPartyNotices: shaFile(path.join(ROOT, 'public/kicad-webview/THIRD-PARTY-NOTICES.md')), trademarks: shaFile(path.join(ROOT, 'public/kicad-webview/TRADEMARKS.md')), sourceInfo: shaFile(path.join(ROOT, 'public/kicad-webview/SOURCE_INFO.md')) },
    kicadDemo: { pcb: shaFile(path.join(ROOT, 'public/kicad-demo/OpenPCB-Demo.kicad_pcb')), sch: shaFile(path.join(ROOT, 'public/kicad-demo/OpenPCB-Demo.kicad_sch')), projectJson: shaFile(path.join(ROOT, 'public/kicad-demo/project.json')), readme: shaFile(path.join(ROOT, 'public/kicad-demo/README.md')) },
  },
  verificationSummary: {
    tests: 'see artifacts/p1_005/reports/BUILD_TEST_REPORT.md (gates, smoke, desktop E2E, clean env, source verify; P1-005 reruns)',
    presentation: 'see artifacts/p1_005/reports/README_CONTENT_AUDIT (docs/), PUBLICATION_EXCLUSION_AUDIT (docs/), scripts/p1_005-verify.mjs; bilingual README + 6 real screenshots',
    licenses: 'see docs/LICENSE_AUDIT.md / docs/DEPENDENCY_LICENSE_AUDIT.md / artifacts/p1_005/reports/THIRD_PARTY_AND_LICENSE_CHECK.md',
    releaseGate: 'OPEN_SOURCE_PRESENTATION_READY (candidate); PUBLIC_RELEASE_GO not granted — requires Owner approval & final legal/security confirmation',
  },
  licensePosture: {
    projectCode: 'Apache-2.0 (SPDX headers on project-owned source; official apache.org text unmodified)',
    author: 'Lei Meng', email: 'evangel2022@163.com', copyright: 'Copyright (c) 2026 Lei Meng (Owner-provided author/copyright identity for P1-005)',
    externalDistributionAllowed: true, publicReleaseApproved: false,
    publicReleaseStatus: 'OPEN_SOURCE_PRESENTATION_READY — local candidate; public release still requires explicit Owner approval, final legal/security confirmation and recommended hardening',
    gplTestDataIncluded: false, verificationToolsIncluded: false, thirdPartyModelsIncluded: false,
    kicadWebviewSdk: 'MPL-2.0 (unmodified; licenses + notices + source info included)', thirdParty: 'retain their own licenses; see docs/THIRD_PARTY_NOTICES.md, licenses/, SBOM/, SPDX/',
  },
  excludedCategories: ['internal engineering reports/audits/logs/evidence (P1-001..P1-005)', 'historical internal docs (P1_001/2/3, MVP, acceptance, legacy ASSETS_LICENSES/manifest)', 'KiCad official demo projects (GPL-3.0) and derived fixtures', 'KERO / 3-phase-inverter research data', 'third-party 3D models (WRL/STEP/GLB/GLTF)', 'local verification tools (gerbonara/pygerber/kiutils)', 'source code', 'node_modules', 'build intermediates', 'credentials/keys', 'local test data'],
  sourceCandidate: `OpenPCB-AI-${VERSION}-source.zip (artifacts/p1_005/source/)`,
};
write('BUILD_INFO.json', JSON.stringify(buildInfo, null, 2) + '\n');
const contents = copied.map((f) => ({ ...f })).sort((a, b) => a.path.localeCompare(b.path));
const manifest = { name: NAME, version: VERSION, milestone: 'DSH-OPENPCB-P1-005 (presentation refresh)', kind: 'Windows Binary Candidate (open-source, local; P1-005 refresh; not publicly released)', generatedAtUtc: new Date().toISOString(), author: 'Lei Meng <evangel2022@163.com>', copyright: 'Copyright (c) 2026 Lei Meng', license: 'Apache-2.0 (project-owned code); third-party components retain their own licenses', licensePosture: buildInfo.licensePosture, contents, contentsCount: contents.length + 2, whitelistRule: 'default-deny P1-005 binary whitelist; see artifacts/p1_005/evidence/package/**', exclusions: buildInfo.excludedCategories, checksumFiles: ['RELEASE_MANIFEST.json', 'SHA256SUMS.txt'] };
write('RELEASE_MANIFEST.json', JSON.stringify(manifest, null, 2) + '\n');
write('SHA256SUMS.txt', copied.map((f) => `${f.sha256}  ${f.path}`).sort().join('\n') + '\n');

// verify
const finalFiles = []; const rec = (d, base) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const abs = path.join(d, e.name); const r = path.join(base, e.name).replace(/\\/g, '/'); if (e.isDirectory()) rec(abs, r); else finalFiles.push(r); } }; rec(OUT, '');
const sumMap = new Map(); for (const line of fs.readFileSync(path.join(OUT, 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/)) { const m = /^([0-9a-f]{64})  (.+)$/.exec(line); if (m) sumMap.set(m[2], m[1]); }
let ok = sumMap.size === finalFiles.length - 1; for (const f of finalFiles) { if (f === 'SHA256SUMS.txt') continue; if (!sumMap.has(f) || sumMap.get(f) !== shaFile(path.join(OUT, f))) { ok = false; console.error('SHA mismatch/missing:', f); } }
if (!ok) { console.error('checksum verification FAILED'); process.exit(1); }
// content sanity: no internal docs/artifacts/GPL/3D/old-pending
const bad = [];
for (const f of finalFiles) {
  if (/^(artifacts|node_modules|dist|src-tauri|src)\//.test(f)) bad.push('unexpected dir: ' + f);
  if (/(OWNERSHIP_AUDIT|RESOURCE_DISTRIBUTION_AUDIT|SECURITY_REAUDIT|BUILD_TEST_REPORT|RELEASE_GATE|P1_004_FINAL_REPORT|P1_001_|P1_002_|P1_003_|P1_004_KNOWN|MVP_|ACCEPTANCE_REPORT|ASSETS_LICENSES|RELEASE_MANIFEST\.sha256)/.test(f)) bad.push('internal doc in package: ' + f);
  if (/\.(wrl|step|stp|glb|gltf|map|pyc|heapsnapshot)$/i.test(f)) bad.push('forbidden ext: ' + f);
  if (/\.(md|txt|json|toml|rs|ts|tsx|js|mjs|css|html|py|ps1|yml|yaml|svg)$/i.test(f)) { const t = fs.readFileSync(path.join(OUT, f), 'utf8'); if (/[A-Za-z]:\\AI-Lab\\OpenPCB-AI|[A-Za-z]:\\Users\\[^\\\s]+/i.test(t) || /evangel(?!2022@163\.com|2022\/OpenPCB-AI)/i.test(t)) bad.push('local path/username: ' + f); if (/KERO|inverter|samples\/inverter/i.test(t) && /\.(kicad_pcb|kicad_sch)$/.test(f)) bad.push('research project data: ' + f); }
}
if (bad.length) { console.error('BINARY CANDIDATE CONTENT CHECK FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -LiteralPath '${OUT}' -DestinationPath '${ZIP}' -CompressionLevel Optimal -Force`], { stdio: 'inherit' });
console.log(`P1-005 BINARY CANDIDATE: ${rel(OUT)} — ${finalFiles.length} files, ${finalFiles.reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0)} bytes`);
console.log(`  exe sha256: ${exeSha}`);
console.log(`  zip: ${rel(ZIP)} (${fs.statSync(ZIP).size} bytes, sha256 ${shaFile(ZIP)})`);
fs.writeFileSync(path.join(REL, 'BUILD_OUTPUT.json'), JSON.stringify({ name: NAME, milestone: 'P1-005 presentation refresh', dir: rel(OUT), zip: rel(ZIP), zipBytes: fs.statSync(ZIP).size, zipSha256: shaFile(ZIP), exeSha256: exeSha, files: finalFiles, assembledAtUtc: new Date().toISOString() }, null, 2), 'utf8');
