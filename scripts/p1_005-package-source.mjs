// SPDX-License-Identifier: Apache-2.0
// P1-005 WP9: assemble the refreshed **Source Candidate** (P1-005 presentation refresh).
// New output: artifacts/p1_005/source/OpenPCB-AI-0.3.0-rc.3-source.zip (P1-004 stays frozen).
// Includes own source/configs/tests, bilingual READMEs, real screenshots of the self-authored Demo,
// public docs + README/exclusion audits, MPL SDK + licences, P1-005 compliance; excludes artifacts,
// internal engineering reports/docs, GPL/KERO/inverter data, 3D models, tools, secrets.
// Usage: node scripts/p1_005-package-source.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const VERSION = '0.3.0-rc.3';
const TOP = `OpenPCB-AI-${VERSION}-source`;
const SRC = path.join(ROOT, 'artifacts/p1_005/source');
const OUT = path.join(SRC, TOP);
const ZIP = path.join(SRC, `${TOP}.zip`);
const P1 = path.join(ROOT, 'artifacts/p1_005');
const shaFile = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const copied = []; const missing = [];
const PUBLIC_DOCS = ['LICENSING.md', 'THIRD_PARTY_NOTICES.md', 'DISTRIBUTION_POLICY.md', 'P1_005_KNOWN_LIMITATIONS.md', 'README_CONTENT_AUDIT.md', 'PUBLICATION_EXCLUSION_AUDIT.md', 'KICAD_MANIFEST_SPEC.md', 'KICAD_PROJECT_IMPORT.md', 'NETLIST_AND_COMPONENT_MAPPING.md', 'BOM_EXPORT.md', 'DRC_ERC_CAPABILITIES.md', 'GERBER_EXPORT.md', 'PROJECT_TRANSACTION_SAFETY.md', 'GRAPHICS_STANDARD.md', 'TEST_FIXTURES.md'];
const REQUIRED_SCREENSHOTS = ['dashboard.png', 'schematic-editor.png', 'pcb-layout-editor.png', 'pcb-3d-viewer.png', 'ai-assistant.png', 'design-check.png'];
function cp(src, dstRel, optional = false) { if (!fs.existsSync(src) || !fs.statSync(src).isFile()) { if (!optional) missing.push(rel(src)); return false; } const dst = path.join(OUT, dstRel); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); copied.push(dstRel.replace(/\\/g, '/')); return true; }
const TEXT_EXT = /\.(md|txt|ts|tsx|js|mjs|cjs|json|toml|rs|css|html|py|ps1|yml|yaml|svg|gitignore)$/i;
function sanitize(s) { return s.replace(/[A-Za-z]:\\AI-Lab\\OpenPCB-AI/g, '<repo>').replace(/[A-Za-z]:\/AI-Lab\/OpenPCB-AI/g, '<repo>').replace(/[A-Za-z]:\\\\AI-Lab\\\\OpenPCB-AI/g, '<repo>').replace(/[A-Za-z]:\\Users\\[^\\\s"'`<>]+/g, '<user-home>').replace(/[A-Za-z]:\/Users\/[^/\s"'`<>]+/g, '<user-home>'); }
function cpSan(src, dstRel, optional = false, repl = []) { if (!fs.existsSync(src) || !fs.statSync(src).isFile()) { if (!optional) missing.push(rel(src)); return false; } const dst = path.join(OUT, dstRel); fs.mkdirSync(path.dirname(dst), { recursive: true }); if (TEXT_EXT.test(src)) { let t = sanitize(fs.readFileSync(src, 'utf8')); for (const [a, b] of repl) t = t.split(a).join(b); fs.writeFileSync(dst, t, 'utf8'); } else fs.copyFileSync(src, dst); copied.push(dstRel.replace(/\\/g, '/')); return true; }
function copyDir(srcDir, dstDir, filter = () => true) { if (!fs.existsSync(srcDir)) { missing.push(rel(srcDir)); return; } for (const e of fs.readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const abs = path.join(srcDir, e.name); const r = path.join(dstDir, e.name).replace(/\\/g, '/'); if (!filter(r, abs, e)) continue; if (e.isDirectory()) copyDir(abs, r, filter); else cpSan(abs, r); } }

if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
if (fs.existsSync(ZIP)) fs.rmSync(ZIP);

// root
for (const f of ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'vite.config.ts', 'eslint.config.js', 'index.html', '.gitignore']) cp(path.join(ROOT, f), f);
if (shaFile(path.join(ROOT, 'LICENSE')) !== 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30') { console.error('root LICENSE is not official Apache-2.0 text'); process.exit(1); }
// source & tests
copyDir(path.join(ROOT, 'src'), 'src');
for (const f of ['Cargo.toml', 'Cargo.lock', 'build.rs', 'tauri.conf.json']) cp(path.join(ROOT, 'src-tauri', f), `src-tauri/${f}`);
copyDir(path.join(ROOT, 'src-tauri/src'), 'src-tauri/src'); copyDir(path.join(ROOT, 'src-tauri/icons'), 'src-tauri/icons'); copyDir(path.join(ROOT, 'src-tauri/capabilities'), 'src-tauri/capabilities');
// public (MPL SDK + self-authored demo + logo)
copyDir(path.join(ROOT, 'public'), 'public');
// real screenshots + captions
for (const f of REQUIRED_SCREENSHOTS) cp(path.join(ROOT, 'assets/screenshots', f), `assets/screenshots/${f}`);
for (const e of fs.readdirSync(path.join(ROOT, 'assets/screenshots')).sort()) { const abs = path.join(ROOT, 'assets/screenshots', e); if (fs.statSync(abs).isFile() && !REQUIRED_SCREENSHOTS.includes(e)) cp(abs, `assets/screenshots/${e}`); }
// curated project scripts
const scriptFiles = ['gen-icons.mjs', 'gen-kicad-demo.mjs', 'gen-p1-fixtures.mjs', 'gen-store.mjs', 'screenshots.mjs', 'fetch-test-fixtures.mjs', 'p1_002/gen_bom_fixtures.py', 'p1_003/scale_gen.py', 'p1_004-build-release.ps1', 'p1_004/FIXTURES.md', 'p1_004/appdata.mjs', 'p1_005-baseline.mjs', 'p1_005-build-rc.mjs', 'p1_005-package-source.mjs', 'p1_005-final-checksums.mjs', 'p1_005-verify.mjs', 'p1_005-e2e.mjs', 'p1_005-clean-env.mjs', 'p1_005-smoke.mjs', 'p1_005-source-verify.mjs'];
for (const f of scriptFiles) cp(path.join(ROOT, 'scripts', f), `scripts/${f}`);
copyDir(path.join(ROOT, 'scripts/p1_004'), 'scripts/p1_004', (r) => !/FIXTURES\.md$|appdata\.mjs$/.test(r) && !/__pycache__|\.pyc$/.test(r));
if (fs.existsSync(path.join(ROOT, 'scripts/p1_005'))) copyDir(path.join(ROOT, 'scripts/p1_005'), 'scripts/p1_005', (r) => !/__pycache__|\.pyc$|\.log$/.test(r));
// public docs (allowlist)
for (const d of PUBLIC_DOCS) cpSan(path.join(ROOT, 'docs', d), `docs/${d}`, false, d === 'KICAD_PROJECT_IMPORT.md' ? [["$env:OPENPCB_KICAD_TEST_ROOTS='<repo>\\artifacts\\ui005\\test-projects'", "$env:OPENPCB_KICAD_TEST_ROOTS='<repo>\\artifacts\\ui005\\test-projects'  # local-only GPL-3.0 fixtures; not shipped"]] : []);
cp(path.join(ROOT, 'scripts/p1_004/FIXTURES.md'), 'docs/TEST_FIXTURES.md', true);
// compliance (P1-005)
copyDir(path.join(P1, 'compliance'), 'compliance', (r) => !/audits\//.test(r));
if (missing.length) { console.error('MISSING source-candidate inputs:\n  ' + missing.join('\n  ')); process.exit(1); }

// scan staged source
const all = []; const rec = (d, base) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const abs = path.join(d, e.name); const r = path.join(base, e.name).replace(/\\/g, '/'); if (e.isDirectory()) rec(abs, r); else all.push(r); } }; rec(OUT, '');
const violations = [];
for (const f of all) {
  if (/(^|\/)(artifacts|node_modules|dist|target|\.work|\.tools|__pycache__)\//.test(f)) violations.push('forbidden dir: ' + f);
  if (/^src-tauri\/gen\//.test(f)) violations.push('generated schema: ' + f);
  if (/\.(wrl|step|stp|glb|gltf|exe|dll|pdb|map|pyc|heapsnapshot|zip)$/i.test(f)) violations.push('forbidden ext: ' + f);
  if (/(^|\/)(inverter|kero-encoder|ui005|p1_001|p1_002|p1_003)\//.test(f) && !/^scripts\/(p1_002\/gen_bom_fixtures\.py|p1_003\/scale_gen\.py)$/.test(f)) violations.push('research/test dir: ' + f);
  if (/^(docs\/)?(P1_001_|P1_002_|P1_003_|P1_004_KNOWN|MVP_|ACCEPTANCE_REPORT|ASSETS_LICENSES|RELEASE_MANIFEST\.sha256)/.test(f)) violations.push('internal doc: ' + f);
  if (/(^|\/)(OWNERSHIP_AUDIT|RESOURCE_DISTRIBUTION_AUDIT|SECURITY_REAUDIT|BUILD_TEST_REPORT|RELEASE_GATE|P1_004_FINAL_REPORT|P1_005_FINAL_REPORT|GIT_REMOTE_REPORT|THIRD_PARTY_AND_LICENSE_CHECK)\.md$/.test(f)) violations.push('internal report: ' + f);
  if (/\/audits\//.test(f)) violations.push('audits dir: ' + f);
  if (TEXT_EXT.test(f)) {
    const t = fs.readFileSync(path.join(OUT, f), 'utf8');
    if (!f.startsWith('scripts/') && /[A-Za-z]:\\AI-Lab\\OpenPCB-AI|[A-Za-z]:\\Users\\[^\\\s]+/i.test(t)) violations.push('local path in content: ' + f);
    // Maintainer scripts legitimately contain username/path regex literals and author-email allowlists;
    // scan content for unauthorized handles in public docs/README/notices/assets, not in scripts.
    if (!f.startsWith('scripts/') && /evangel(?!(?:2022@163\.com|2022\/OpenPCB-AI))/i.test(t)) violations.push('unauthorized username in content: ' + f);
    if (!/email|mailto/i.test(t) && /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(t) && /\.(md|txt)$/.test(f) && !/^README|NOTICE|COPYRIGHT|docs\/LICENSING|docs\/PUBLICATION/.test(f)) { /* third-party URLs/emails in notices allowed */ }
    if (/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-[A-Za-z0-9]{20,}\b|\bghp_[A-Za-z0-9]{20,}\b/.test(t)) violations.push('secret-like content: ' + f);
    // Only flag stale licence-claim phrasings (old licence notice / metadata), not historical/explanatory
    // mentions in CHANGELOG, policy or compliance docs, nor scanner regex literals in scripts.
    if (!f.startsWith('scripts/') && /Proprietary Internal Evaluation License Notice|"license"\s*:\s*"UNLICENSED"|project-owned code[^\n]{0,80}\bUNLICENSED\b/i.test(t)) violations.push('old proprietary claim: ' + f);
  }
}
for (const req of ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'CHANGELOG.md', 'assets/screenshots/README.md', 'assets/screenshots/dashboard.png', 'docs/LICENSING.md', 'docs/THIRD_PARTY_NOTICES.md', 'docs/DISTRIBUTION_POLICY.md', 'docs/P1_005_KNOWN_LIMITATIONS.md', 'docs/README_CONTENT_AUDIT.md', 'docs/PUBLICATION_EXCLUSION_AUDIT.md', 'docs/TEST_FIXTURES.md', 'compliance/LICENSE', 'compliance/NOTICE', 'compliance/COPYRIGHT', 'compliance/SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json', 'compliance/SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json', 'compliance/licenses/kicad-webview/SOURCE_INFO.md', 'public/kicad-webview/LICENSE', 'public/kicad-demo/OpenPCB-Demo.kicad_pcb']) if (!fs.existsSync(path.join(OUT, req))) violations.push('required missing: ' + req);
for (const f of ['public/kicad-demo/README.md']) if (!fs.readFileSync(path.join(OUT, f), 'utf8').includes('Apache License, Version 2.0')) violations.push('demo README not Apache-2.0');
if (violations.length) { console.error('SOURCE CANDIDATE SCAN FAILED:\n  ' + violations.join('\n  ')); process.exit(1); }

// manifest + sums
const manifestFiles = all.map((f) => ({ path: f, bytes: fs.statSync(path.join(OUT, f)).size, sha256: shaFile(path.join(OUT, f)) }));
const manifest = {
  name: TOP, version: VERSION, milestone: 'DSH-OPENPCB-P1-005 (presentation refresh)', kind: 'Source Candidate (Apache-2.0 open-source candidate; local, not publicly released)',
  generatedAtUtc: new Date().toISOString(), author: 'Lei Meng <evangel2022@163.com>', copyright: 'Copyright (c) 2026 Lei Meng',
  license: 'Apache-2.0 for project-owned code/docs/self-authored demo/screenshots of the demo; third-party components retain their own licenses (KiCad WebView 2.0.5 MPL-2.0 bundled; npm/Rust dependencies fetched from lockfiles at install time)',
  publicReleaseApproved: false, git: { branch: 'main', commits: 0, origin: 'https://github.com/evangel2022/OpenPCB-AI.git', pushed: false },
  bundledThirdParty: ['KiCad WebView 2.0.5 (MPL-2.0, unmodified, public/kicad-webview/**)', 'npm/Rust dependencies fetched from lockfiles at install time; license texts/SBOM included in compliance/'],
  excluded: ['artifacts/** (all evidence, local GPL-3.0 KiCad demo fixtures, derived fixtures, KERO/inverter research data, third-party 3D models, local tools, heap/E2E evidence)', 'historical internal docs (P1_001/2/3, P1_004_KNOWN_LIMITATIONS, MVP, acceptance, legacy ASSETS_LICENSES/manifest)', 'internal engineering reports (ownership/resource/license/security/build-test/release-gate/final reports)', 'node_modules/**', 'dist/**', 'src-tauri/target/** and src-tauri/gen/**', 'internal historical scripts (scripts/p1_002/** except gen_bom_fixtures.py, scripts/p1_003/** except scale_gen.py)', 'local dotenv/keys/secrets'],
  fixtures: 'Not included. Real KiCad demo fixtures are GPL-3.0 local-only; fetch via scripts/fetch-test-fixtures.mjs into artifacts/. See docs/TEST_FIXTURES.md.',
  publicDocs: PUBLIC_DOCS.map((d) => `docs/${d}`),
  screenshots: fs.readdirSync(path.join(OUT, 'assets/screenshots')).sort().map((f) => `assets/screenshots/${f}`),
  contents: manifestFiles, contentsCount: manifestFiles.length + 2, checksumFiles: ['SOURCE_MANIFEST.json', 'SOURCE_SHA256SUMS.txt'],
};
fs.writeFileSync(path.join(OUT, 'SOURCE_MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
const sums = [...manifestFiles, { path: 'SOURCE_MANIFEST.json' }].map((f) => `${shaFile(path.join(OUT, f.path))}  ${f.path}`).sort().join('\n') + '\n';
fs.writeFileSync(path.join(OUT, 'SOURCE_SHA256SUMS.txt'), sums, 'utf8');
// zip
execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -LiteralPath '${OUT}' -DestinationPath '${ZIP}' -CompressionLevel Optimal -Force`], { stdio: 'inherit' });
const zipBytes = fs.statSync(ZIP).size; const zipSha = shaFile(ZIP);
console.log(`P1-005 SOURCE CANDIDATE: ${rel(OUT)} — ${all.length + 2} files, ${manifestFiles.reduce((n, f) => n + f.bytes, 0)} bytes payload`);
console.log(`  zip: ${rel(ZIP)} (${zipBytes} bytes, sha256 ${zipSha})`);
fs.writeFileSync(path.join(SRC, 'SOURCE_BUILD_OUTPUT.json'), JSON.stringify({ name: TOP, milestone: 'P1-005 presentation refresh', dir: rel(OUT), zip: rel(ZIP), zipBytes, zipSha256: zipSha, files: all.length + 2, payloadBytes: manifestFiles.reduce((n, f) => n + f.bytes, 0), sourceManifestSha256: shaFile(path.join(OUT, 'SOURCE_MANIFEST.json')), assembledAtUtc: new Date().toISOString() }, null, 2), 'utf8');
