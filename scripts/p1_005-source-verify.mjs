// SPDX-License-Identifier: Apache-2.0
// P1-005 WP8 — verify the extracted SOURCE CANDIDATE (rc.3): contents whitelist, no GPL/3D/tools/
// artifacts/local paths/secrets, offline npm install, tsc, eslint, vite build, vitest (fixture-less
// skip behaviour), cargo test --lib + cargo build --release offline.
//
// The source zip is never modified; it is extracted to artifacts/p1_005/.work/src-extract-<stamp>/.
// Outputs: artifacts/p1_005/evidence/tests/source-candidate/source-verify-report.json,
//          artifacts/p1_005/test-results/source-candidate/*.log,
//          artifacts/p1_005/.work/source-extract-<stamp>/ (extracted copy + node_modules + build outputs).
//
// Run: node scripts/p1_005-source-verify.mjs [--zip=<path>] [--skip-build] [--keep]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const arg = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const hasFlag = (f) => args.includes(`--${f}`);
const SKIP_BUILD = hasFlag('skip-build');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const SRC_DIR = path.join(ROOT, 'artifacts/p1_005/source');
const DEFAULT_ZIP = path.join(SRC_DIR, 'OpenPCB-AI-0.3.0-rc.3-source.zip');
const EVID = path.join(ROOT, 'artifacts/p1_005/evidence/tests/source-candidate');
const LOGS = path.join(ROOT, 'artifacts/p1_005/test-results/source-candidate');
const WORK = path.join(ROOT, 'artifacts/p1_005/.work');
const EXTRACT = path.join(WORK, `src-extract-${STAMP}`);
fs.mkdirSync(EVID, { recursive: true });
fs.mkdirSync(LOGS, { recursive: true });
fs.mkdirSync(EXTRACT, { recursive: true });

const shaFile = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const relTo = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const report = {
  milestone: 'DSH-OPENPCB-P1-005', kind: 'WP8 source-candidate verification (rc.3, extracted source zip)', startedAt: new Date().toISOString(), runTag: STAMP,
  checks: [], logs: [], commands: [], summary: {}, inventory: {}, unitTests: {}, rust: {}, limitations: [],
};
let failed = 0;
function check(name, ok, detail = '') {
  report.checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 1200) });
  if (!ok) failed += 1;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' — ' + String(detail).slice(0, 240) : ''}`);
}

function runLog(label, cmd, argv, opts = {}) {
  const t0 = Date.now();
  console.log(`[run] ${label}: ${cmd} ${argv.join(' ')}`);
  const r = spawnSync(cmd, argv, { cwd: opts.cwd || ROOT, env: { ...process.env, ...(opts.env || {}) }, encoding: 'utf8', timeout: opts.timeoutMs || 900000, windowsHide: true, maxBuffer: 256 * 1024 * 1024, shell: !!opts.shell });
  const out = `[${label}] cmd=${cmd} ${argv.join(' ')}\ncwd=${opts.cwd || ROOT}\nexit=${r.status} signal=${r.signal || ''} ms=${Date.now() - t0}\n--- stdout ---\n${r.stdout || ''}\n--- stderr ---\n${r.stderr || ''}\n${r.error ? '--- error ---\n' + r.error.message + '\n' : ''}`;
  const logFile = path.join(LOGS, `${label}.log`);
  fs.writeFileSync(logFile, out, 'utf8');
  report.logs.push({ label, file: relTo(logFile), exit: r.status, ms: Date.now() - t0, cmd: `${cmd} ${argv.join(' ')}`, cwd: relTo(opts.cwd || ROOT) });
  report.commands.push({ label, cmd: `${cmd} ${argv.join(' ')}`, cwd: relTo(opts.cwd || ROOT), exit: r.status, ms: Date.now() - t0 });
  return { ...r, stdout: r.stdout || '', stderr: r.stderr || '', label };
}

/** Find a usable Python 3 interpreter (only used to report availability; not needed here). */
function pythonOk() {
  for (const c of ['python', 'py']) { try { const r = spawnSync(c, c === 'py' ? ['-3', '--version'] : ['--version'], { encoding: 'utf8', windowsHide: true }); if (r.status === 0) return `${c}: ${(r.stdout || r.stderr || '').trim()}`; } catch { /* next */ } }
  return null;
}

async function main() {
  report.environment = { node: process.version, npm: (spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), '--version'], { encoding: 'utf8', windowsHide: true }).stdout || '').trim(), platform: process.platform, arch: os.arch(), os: `${os.type()} ${os.release()}`, cwd: ROOT, python: pythonOk() };

  // ---------- locate source zip + metadata ----------
  let ZIP = arg('zip', '');
  if (ZIP) ZIP = path.resolve(ZIP);
  else if (fs.existsSync(DEFAULT_ZIP)) ZIP = DEFAULT_ZIP;
  else {
    const cands = fs.existsSync(SRC_DIR) ? fs.readdirSync(SRC_DIR).filter((f) => /source.*\.zip$|rc\.3.*source.*\.zip$/i.test(f)) : [];
    if (cands.length) ZIP = path.join(SRC_DIR, cands[0]);
  }
  if (!ZIP || !fs.existsSync(ZIP)) throw new Error('source candidate zip not found under artifacts/p1_005/source/ (pass --zip=...)');
  const zipStat = fs.statSync(ZIP); const zipSha = shaFile(ZIP);
  let meta = null; try { meta = JSON.parse(fs.readFileSync(path.join(SRC_DIR, 'SOURCE_BUILD_OUTPUT.json'), 'utf8')); } catch { /* optional */ }
  report.zip = { path: relTo(ZIP), bytes: zipStat.size, sha256: zipSha, metaZipSha: meta?.zipSha256 ?? null, metaMatch: meta ? meta.zipSha256 === zipSha : null };
  check('source candidate zip found; SHA-256 computed and matches SOURCE_BUILD_OUTPUT.json', zipStat.size > 100000 && (!meta || report.zip.metaMatch === true), `sha=${zipSha.slice(0, 20)}… bytes=${zipStat.size} metaMatch=${report.zip.metaMatch}`);

  // ---------- extract (tar.exe handles the zip; extract dir is our own .work copy) ----------
  let ex = spawnSync('tar.exe', ['-xf', ZIP, '-C', EXTRACT], { encoding: 'utf8', timeout: 300000, windowsHide: true });
  if (ex.status !== 0) {
    ex = spawnSync('powershell', ['-NoProfile', '-Command', `$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath '${ZIP.replace(/'/g, "''")}' -DestinationPath '${EXTRACT.replace(/'/g, "''")}' -Force`], { encoding: 'utf8', timeout: 300000, windowsHide: true });
    if (ex.status !== 0) throw new Error('source zip extraction failed: ' + (ex.stderr || ex.stdout || '').slice(0, 500));
  }
  let top = null;
  for (const e of fs.readdirSync(EXTRACT, { withFileTypes: true })) if (e.isDirectory() && fs.existsSync(path.join(EXTRACT, e.name, 'package.json'))) top = path.join(EXTRACT, e.name);
  if (!top) { if (fs.existsSync(path.join(EXTRACT, 'package.json'))) top = EXTRACT; else throw new Error('extracted source has no package.json'); }
  const SRC = top;
  report.extraction = { dir: relTo(SRC), zipUnchanged: shaFile(ZIP) === zipSha };
  const files = [];
  const rec = (d, base) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const abs = path.join(d, e.name); const r = path.relative(base, abs).replace(/\\/g, '/'); if (e.isDirectory()) rec(abs, base); else if (e.isFile()) files.push(r); } };
  rec(SRC, SRC);
  check('source zip extracted to a private .work dir; top-level project dir with package.json + src-tauri present; source zip bytes unchanged', fs.existsSync(path.join(SRC, 'package.json')) && fs.existsSync(path.join(SRC, 'src-tauri/Cargo.toml')) && report.extraction.zipUnchanged, `dir=${report.extraction.dir} files=${files.length}`);

  // ---------- inventory / whitelist scan ----------
  const dirsForbidden = files.filter((f) => /^(artifacts|node_modules|dist|target|\.work|\.tools|\.git|src-tauri\/target|src-tauri\/gen|research|tools)\//.test(f));
  const extForbidden = files.filter((f) => /\.(wrl|step|stp|glb|gltf|exe|dll|pdb|map|pyc|heapsnapshot|zip|7z|tar|gz)$/i.test(f));
  const nameForbidden = files.filter((f) => {
    if (/^scripts\/(p1_002\/gen_bom_fixtures\.py|p1_003\/scale_gen\.py)$/.test(f)) return false;
    if (/^scripts\/p1_005\//.test(f) || /^scripts\/p1_005-/.test(f)) return false;
    if (/^scripts\/p1_003\/heap-analyze\.mjs$/.test(f)) return false; // maintainer heap tool: allowed if present (not required)
    return /(^|\/)(ecc83|complex_hierarchy|kit-dev-coldfire[^/]*|ui005|p1_001|p1_002|p1_003|inverter|kero-encoder|KERO)(\/|$)/i.test(f);
  });
  const kicadFiles = files.filter((f) => /\.kicad_(pcb|sch|pro|sym)$/i.test(f));
  const nonDemoKicad = kicadFiles.filter((f) => !/^public\/kicad-demo\//.test(f));
  const envFiles = files.filter((f) => /(^|\/)(\.env(\.[^/]*)?|id_rsa|id_ed25519|[^/]+\.pem|[^/]*\.key)$/i.test(f));
  const secrets = [];
  const localPaths = [];
  const TEXT_EXT = /\.(md|txt|ts|tsx|js|mjs|cjs|json|toml|rs|css|html|py|ps1|yml|yaml|svg|gitignore)$/i;
  const SECRET_RE = /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-[A-Za-z0-9]{20,}\b|\bghp_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b|\bAKIA[0-9A-Z]{16}\b/;
  // P1-005: local-path / username scan. The only permitted occurrences of the author identity are the
  // Owner-provided email evangel2022@163.com (README/NOTICE/COPYRIGHT/docs/BUILD metadata) and the explicitly
  // documented target repository URL github.com/evangel2022/OpenPCB-AI (local remote config, not published).
  // Local-path leak patterns deliberately require a drive-qualified Windows user path (C:\Users\<name> /
  // C:/Users/<name>) or the build tree path E:\AI-Lab\OpenPCB-AI. Bare "/Users/" or "/home/" tokens in docs/test
  // examples (e.g. `/Users/`, `'C:' + '/Users/<user>/models/x.wrl'`) are NOT leaks. The four audit/packaging
  // scripts necessarily hold the forbidden-username scanner regex literals, so they are excluded from both the
  // local-path and "evangel" username scans (same rule as scripts/p1_005-verify.mjs); they are tooling, not content.
  const LOCAL_RE = /[A-Za-z]:\\AI-Lab\\OpenPCB-AI|[A-Za-z]:\\Users\\[^\\\s"'`<>]+|[A-Za-z]:\/Users\/[^/\s"'`<>]+/i;
  const SCANNER_SCRIPTS = /^scripts\/p1_005-(?:verify|source-verify|package-source|build-rc)\.mjs$/;
  const UNAUTH_USER_RE = /evangel/i;
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const emailsSeen = new Map();
  const unauthorizedUsers = [];
  for (const f of files) {
    if (!TEXT_EXT.test(f)) continue;
    let t = ''; try { t = fs.readFileSync(path.join(SRC, f), 'utf8'); } catch { continue; }
    const isScanner = SCANNER_SCRIPTS.test(f);
    if (SECRET_RE.test(t)) secrets.push(f);
    if (!isScanner && LOCAL_RE.test(t)) localPaths.push(f);
    const stripped = t.replace(/github\.com\/evangel2022\/OpenPCB-AI(?:\.git)?/g, '').replace(/evangel2022@163\.com/g, '');
    if (!isScanner && UNAUTH_USER_RE.test(stripped)) unauthorizedUsers.push(f);
    for (const m of t.match(EMAIL_RE) || []) emailsSeen.set(m, (emailsSeen.get(m) || 0) + 1);
  }
  const emailList = [...emailsSeen.keys()].sort();
  // docs allowlist = the explicit PUBLIC_DOCS list agreed by the lead (see docs/PUBLICATION_EXCLUSION_AUDIT.md §1.2)
  const PUBLIC_DOCS = ['LICENSING.md', 'THIRD_PARTY_NOTICES.md', 'DISTRIBUTION_POLICY.md', 'P1_005_KNOWN_LIMITATIONS.md', 'README_CONTENT_AUDIT.md', 'PUBLICATION_EXCLUSION_AUDIT.md', 'KICAD_MANIFEST_SPEC.md', 'KICAD_PROJECT_IMPORT.md', 'NETLIST_AND_COMPONENT_MAPPING.md', 'BOM_EXPORT.md', 'DRC_ERC_CAPABILITIES.md', 'GERBER_EXPORT.md', 'PROJECT_TRANSACTION_SAFETY.md', 'GRAPHICS_STANDARD.md', 'TEST_FIXTURES.md'];
  const docsFiles = files.filter((f) => f.startsWith('docs/'));
  const docsNotAllowlisted = docsFiles.filter((f) => !PUBLIC_DOCS.includes(f.slice('docs/'.length)));
  const docsMissing = PUBLIC_DOCS.filter((d) => !files.includes(`docs/${d}`));
  const internalDocs = files.filter((f) => /^docs\/(P1_001_|P1_002_|P1_003_|P1_004_KNOWN|MVP_|ACCEPTANCE_REPORT|ASSETS_LICENSES|RELEASE_MANIFEST\.sha256)/.test(f));
  const internalReports = files.filter((f) => {
    if (/^compliance\/(LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT)\.md$/.test(f)) return false; // public compliance docs (also shipped under docs/ in the binary candidate)
    return /(^|\/)(OWNERSHIP_AUDIT|LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT|RESOURCE_DISTRIBUTION_AUDIT|SECURITY_REAUDIT|BUILD_TEST_REPORT|RELEASE_GATE|P1_004_FINAL_REPORT|P1_005_FINAL_REPORT|GIT_REMOTE_REPORT|THIRD_PARTY_AND_LICENSE_CHECK)\.md$/.test(f);
  });
  report.inventory = {
    files: files.length, bytes: files.reduce((n, f) => n + fs.statSync(path.join(SRC, f)).size, 0), topLevel: fs.readdirSync(SRC).sort(),
    dirsForbidden, extForbidden, nameForbidden, kicadFiles, nonDemoKicad, envFiles, secrets, localPaths, unauthorizedUsers, emails: emailList,
    docsFiles, docsNotAllowlisted, docsMissing, internalDocs, internalReports,
    kicadWebview: files.filter((f) => f.startsWith('public/kicad-webview/')).length,
    docs: docsFiles.length,
    screenshots: files.filter((f) => f.startsWith('assets/screenshots/')).sort(),
    scripts: files.filter((f) => f.startsWith('scripts/')).length,
    tests: files.filter((f) => f.startsWith('src/test/')).length,
    sbom: files.filter((f) => /SBOM.*\.cdx\.json$|SPDX.*\.spdx\.json$/i.test(f)),
  };
  check('source candidate contains NO artifacts/, node_modules/, dist/, target/, src-tauri/gen/, tools/, research/, .git/ (no historical evidence/test data)', dirsForbidden.length === 0, dirsForbidden.slice(0, 8).join(', ') || `files=${files.length}`);
  check('source candidate contains NO 3D model/binary/archive files (.wrl/.step/.stp/.glb/.exe/.dll/.pdb/.map/.pyc/.heapsnapshot/.zip)', extForbidden.length === 0, extForbidden.slice(0, 8).join(', ') || 'none');
  check('source candidate contains NO GPL demo/derived fixture dirs, ui005/p1_001/p1_002/p1_003 data, KERO/inverter research (only scripts/p1_002/gen_bom_fixtures.py + scripts/p1_003/scale_gen.py exempt generators)', nameForbidden.length === 0, nameForbidden.slice(0, 8).join(', ') || 'none');
  check('source candidate ships only the self-authored demo KiCad files under public/kicad-demo/ (no other .kicad_pcb/sch/pro/sym)', kicadFiles.length >= 2 && nonDemoKicad.length === 0, `kicad=${kicadFiles.join(',')} nonDemo=${nonDemoKicad.join(',') || 'none'}`);
  check('no secret/credential files (.env/id_rsa/*.pem/*.key) and no secret-like content (private key blocks, sk-/ghp_/github_pat_/AKIA tokens) in text files', envFiles.length === 0 && secrets.length === 0, `files=${envFiles.join(',') || 'none'} secrets=${secrets.slice(0, 6).join(',') || 'none'}`);
  check('no machine-specific local paths in source text files (build tree E:\\AI-Lab\\OpenPCB-AI, drive-qualified C:\\Users\\<name> / C:/Users/<name>; bare /Users//home/ doc examples are not leaks; scanner scripts excluded)', localPaths.length === 0, localPaths.slice(0, 8).join(', ') || 'none');
  check('no unauthorized username in source text: "evangel" appears only as evangel2022@163.com or the documented github.com/evangel2022/OpenPCB-AI target URL (audit/packaging scripts p1_005-{verify,source-verify,package-source,build-rc}.mjs excluded: they hold the scanner regex literals)', unauthorizedUsers.length === 0, unauthorizedUsers.slice(0, 8).join(', ') || 'none');
  check('source candidate docs/ contains ONLY the agreed public allowlist (no P1_001/2/3, P1_004_KNOWN, MVP, acceptance, ASSETS_LICENSES, old RELEASE_MANIFEST); all 15 allowlisted public docs present', docsNotAllowlisted.length === 0 && docsMissing.length === 0, `extra=${docsNotAllowlisted.join(',') || 'none'} missing=${docsMissing.join(',') || 'none'} docs=${docsFiles.length}`);
  check('source candidate contains no internal historical docs (docs/P1_00x, MVP, acceptance, ASSETS_LICENSES) and no internal report files (OWNERSHIP_AUDIT, RESOURCE_DISTRIBUTION_AUDIT, SECURITY_REAUDIT, BUILD_TEST_REPORT, RELEASE_GATE, P1_00x_FINAL_REPORT, GIT_REMOTE_REPORT, THIRD_PARTY_AND_LICENSE_CHECK; LICENSE_AUDIT/DEPENDENCY_LICENSE_AUDIT allowed only under compliance/)', internalDocs.length === 0 && internalReports.length === 0, `docs=${internalDocs.join(',') || 'none'} reports=${internalReports.join(',') || 'none'}`);
  const required = ['LICENSE', 'NOTICE', 'COPYRIGHT', 'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'docs/LICENSING.md', 'docs/THIRD_PARTY_NOTICES.md', 'docs/DISTRIBUTION_POLICY.md', 'docs/P1_005_KNOWN_LIMITATIONS.md', 'docs/README_CONTENT_AUDIT.md', 'docs/PUBLICATION_EXCLUSION_AUDIT.md', 'docs/TEST_FIXTURES.md', 'assets/screenshots/README.md', 'assets/screenshots/provenance.json', 'assets/screenshots/dashboard.png', 'assets/screenshots/schematic-editor.png', 'assets/screenshots/pcb-layout-editor.png', 'assets/screenshots/pcb-3d-viewer.png', 'assets/screenshots/ai-assistant.png', 'assets/screenshots/design-check.png', 'scripts/fetch-test-fixtures.mjs', 'scripts/p1_004/FIXTURES.md', 'scripts/p1_005-source-verify.mjs', 'scripts/p1_005-e2e.mjs', 'scripts/p1_005-clean-env.mjs', 'scripts/p1_005-smoke.mjs', 'scripts/p1_005-build-rc.mjs', 'scripts/p1_005-package-source.mjs', 'scripts/p1_005-verify.mjs', 'scripts/p1_005-baseline.mjs', 'public/kicad-webview/LICENSE', 'public/kicad-webview/SOURCE_INFO.md', 'public/kicad-demo/OpenPCB-Demo.kicad_pcb', 'public/kicad-demo/OpenPCB-Demo.kicad_sch', 'public/kicad-demo/project.json', 'public/kicad-demo/README.md', 'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json', 'src-tauri/icons/icon.ico', 'package.json', 'package-lock.json', 'compliance/LICENSE', 'compliance/NOTICE', 'compliance/COPYRIGHT', 'compliance/SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json', 'compliance/SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json', 'compliance/licenses/kicad-webview/SOURCE_INFO.md', 'SOURCE_MANIFEST.json', 'SOURCE_SHA256SUMS.txt'];
  const missingReq = required.filter((f) => !fs.existsSync(path.join(SRC, f)));
  report.inventory.requiredMissing = missingReq;
  check(`source candidate includes required open-source docs/licences/compliance/SDK/demo/scripts/tests (${required.length} required paths)`, missingReq.length === 0, missingReq.join(', ') || `docs=${report.inventory.docs} tests=${report.inventory.tests} scripts=${report.inventory.scripts} sbom=${report.inventory.sbom.length}`);
  // specific content checks
  const licTxt = fs.readFileSync(path.join(SRC, 'LICENSE'), 'utf8');
  const demoReadme = fs.existsSync(path.join(SRC, 'public/kicad-demo/README.md')) ? fs.readFileSync(path.join(SRC, 'public/kicad-demo/README.md'), 'utf8') : '';
  const pkg = JSON.parse(fs.readFileSync(path.join(SRC, 'package.json'), 'utf8'));
  const tauri = JSON.parse(fs.readFileSync(path.join(SRC, 'src-tauri/tauri.conf.json'), 'utf8'));
  const webviewLic = fs.existsSync(path.join(SRC, 'public/kicad-webview/LICENSE')) ? fs.readFileSync(path.join(SRC, 'public/kicad-webview/LICENSE'), 'utf8') : '';
  check('root LICENSE is Apache-2.0 (official text hash cfc7749b…), NOTICE/COPYRIGHT present, demo README updated to Apache-2.0 (8be54240…), bundled KiCad WebView LICENSE is MPL-2.0', shaFile(path.join(SRC, 'LICENSE')) === 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30' && /Apache License/.test(licTxt) && /Version 2\.0/.test(licTxt) && /Apache License, Version 2\.0/.test(demoReadme) && shaFile(path.join(SRC, 'public/kicad-demo/README.md')) === '8be54240a5ac8416129d252d76b7b18b46aea8aa975f3c4711b2f84c00fd25f5' && /Mozilla Public License/.test(webviewLic) && /2\.0/.test(webviewLic), `license=${shaFile(path.join(SRC, 'LICENSE')).slice(0, 12)}… demoReadme=${shaFile(path.join(SRC, 'public/kicad-demo/README.md')).slice(0, 12)}…`);
  check('source package metadata: version 0.3.0-rc.3 (package.json + tauri.conf.json), test:fixtures → scripts/fetch-test-fixtures.mjs, test:e2e/test:clean-env → scripts/p1_005-*', pkg.version === '0.3.0-rc.3' && tauri.version === '0.3.0-rc.3' && /fetch-test-fixtures\.mjs/.test(pkg.scripts?.['test:fixtures'] || '') && /p1_005-e2e\.mjs/.test(pkg.scripts?.['test:e2e'] || '') && /p1_005-clean-env\.mjs/.test(pkg.scripts?.['test:clean-env'] || ''), `version=${pkg.version}/${tauri.version} test:fixtures=${pkg.scripts?.['test:fixtures']}`);
  // SOURCE_SHA256SUMS verification
  let sumsOk = true, sumsN = 0; const badSums = [];
  try {
    const lines = fs.readFileSync(path.join(SRC, 'SOURCE_SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/);
    for (const line of lines) { const m = /^([0-9a-f]{64})  (.+)$/.exec(line); if (!m) { sumsOk = false; badSums.push('bad-line'); continue; } const p = path.join(SRC, m[2]); if (!fs.existsSync(p) || shaFile(p) !== m[1]) { sumsOk = false; badSums.push(m[2]); } sumsN += 1; }
  } catch { sumsOk = false; }
  check(`SOURCE_SHA256SUMS.txt verifies against extracted files (${sumsN} entries, all match)`, sumsOk && sumsN > 100 && badSums.length === 0, `entries=${sumsN} bad=${badSums.slice(0, 5).join(',') || 'none'}`);

  // ---------- npm ci --offline (fallback: reuse node_modules from main tree, documented) ----------
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  const npmCache = path.join(os.homedir(), 'AppData/Local/npm-cache');
  let depsMode = 'npm-ci-offline';
  let npmr = runLog('npm-ci-offline', process.execPath, [npmCli, 'ci', '--offline', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: SRC, env: { npm_config_cache: npmCache }, timeoutMs: 600000 });
  if (npmr.status !== 0 || !fs.existsSync(path.join(SRC, 'node_modules/vitest'))) {
    report.limitations.push('npm ci --offline failed in extracted source; fell back to reusing main-tree node_modules (copy/junction) for typecheck/build/vitest.');
    const nm = path.join(SRC, 'node_modules');
    fs.rmSync(nm, { recursive: true, force: true });
    let ok = false;
    try { const j = spawnSync('cmd.exe', ['/d', '/s', '/c', `mklink /J "${nm}" "${path.join(ROOT, 'node_modules')}"`], { encoding: 'utf8', windowsHide: true, timeout: 30000 }); ok = j.status === 0 && fs.existsSync(path.join(nm, 'vitest')); } catch { /* fallthrough */ }
    if (!ok) { try { fs.cpSync(path.join(ROOT, 'node_modules'), nm, { recursive: true, force: true }); ok = fs.existsSync(path.join(nm, 'vitest')); } catch { /* ignore */ } }
    depsMode = ok ? 'fallback-main-node_modules' : 'failed';
    report.logs.push({ label: 'npm-ci-fallback', note: 'junction/copy of main-tree node_modules into extracted source (documented fallback)', ok, file: relTo(path.join(LOGS, 'npm-ci-offline.log')) });
  }
  report.deps = { mode: depsMode, npmCiExit: npmr.status, nodeModulesExists: fs.existsSync(path.join(SRC, 'node_modules/vitest')) };
  check(`dependencies available offline for source-candidate build/test (${depsMode}; npm ci --offline exit=${npmr.status})`, depsMode !== 'failed' && fs.existsSync(path.join(SRC, 'node_modules/vitest')), `mode=${depsMode}`);
  const TSC = path.join(SRC, 'node_modules/typescript/bin/tsc');
  const ESLINT = path.join(SRC, 'node_modules/eslint/bin/eslint.js');
  const VITE = path.join(SRC, 'node_modules/vite/bin/vite.js');
  const VITEST = path.join(SRC, 'node_modules/vitest/vitest.mjs');

  // ---------- tsc --noEmit ----------
  let r = runLog('tsc', process.execPath, [TSC, '-b', '--noEmit'], { cwd: SRC, timeoutMs: 300000 });
  check('source candidate: npx tsc -b --noEmit exit 0 (no type errors)', r.status === 0, `exit=${r.status} ${(r.stdout + r.stderr).slice(-300)}`);

  // ---------- eslint ----------
  r = runLog('eslint', process.execPath, [ESLINT, '.'], { cwd: SRC, timeoutMs: 300000 });
  const eslintTail = (r.stdout + r.stderr).trim().split(/\r?\n/).slice(-4).join(' | ');
  const eslintWarn = /(\d+) warnings?/.exec(eslintTail); const eslintErr = /(\d+) errors?/.exec(eslintTail);
  report.eslint = { exit: r.status, warnings: eslintWarn ? Number(eslintWarn[1]) : null, errors: eslintErr ? Number(eslintErr[1]) : null, tail: eslintTail.slice(0, 300) };
  check('source candidate: npx eslint . exit 0 (0 errors; warnings reported, not hidden)', r.status === 0, `exit=${r.status} ${eslintTail}`);

  // ---------- vite build (tsc -b + vite build, same as `npm run build`) ----------
  let buildOk = false;
  if (!SKIP_BUILD) {
    const tb = runLog('build-tsc', process.execPath, [TSC, '-b'], { cwd: SRC, timeoutMs: 300000 });
    const vb = runLog('build-vite', process.execPath, [VITE, 'build'], { cwd: SRC, timeoutMs: 600000 });
    buildOk = tb.status === 0 && vb.status === 0 && fs.existsSync(path.join(SRC, 'dist/index.html'));
    report.build = { tscExit: tb.status, viteExit: vb.status, distIndex: fs.existsSync(path.join(SRC, 'dist/index.html')), distFiles: fs.existsSync(path.join(SRC, 'dist')) ? fs.readdirSync(path.join(SRC, 'dist'), { recursive: true }).filter((f) => !String(f).endsWith(path.sep) && fs.statSync(path.join(SRC, 'dist', String(f))).isFile()).length : 0 };
    check(`source candidate: npm run build equivalent (tsc -b + vite build) exit 0; dist/index.html + dist/kicad-webview built (${report.build.distFiles} dist files)`, buildOk && report.build.distFiles >= 10 && fs.existsSync(path.join(SRC, 'dist/kicad-webview/kicad-webview.min.js')), JSON.stringify(report.build));
  } else { report.build = { skipped: true }; }

  // ---------- vitest (fixtures absent → real-fixture suites skip; no failures) ----------
  r = runLog('vitest', process.execPath, [VITEST, 'run', '--reporter=verbose'], { cwd: SRC, timeoutMs: 600000, env: { CI: '1' } });
  const vtOut = r.stdout + '\n' + r.stderr;
  const filesLine = /Test Files\s+(?:(\d+) failed \| )?(\d+) passed(?:\s+\|\s+(\d+) skipped)?\s+\((\d+)\)/.exec(vtOut.replace(/\x1b\[[0-9;]*m/g, ''));
  const testsLine = /Tests\s+(?:(\d+) failed \| )?(\d+) passed(?:\s+\|\s+(\d+) skipped)?\s+\((\d+)\)/.exec(vtOut.replace(/\x1b\[[0-9;]*m/g, ''));
  const vtParsed = {
    filesFailed: filesLine && filesLine[1] ? Number(filesLine[1]) : 0, filesPassed: filesLine ? Number(filesLine[2]) : null, filesSkipped: filesLine && filesLine[3] ? Number(filesLine[3]) : 0, filesTotal: filesLine ? Number(filesLine[4]) : null,
    testsFailed: testsLine && testsLine[1] ? Number(testsLine[1]) : 0, testsPassed: testsLine ? Number(testsLine[2]) : null, testsSkipped: testsLine && testsLine[3] ? Number(testsLine[3]) : 0, testsTotal: testsLine ? Number(testsLine[4]) : null,
    exit: r.status,
    skippedSuites: (vtOut.match(/↓\s+src\/test\/[^\n]+/g) || []).map((s) => s.replace(/\x1b\[[0-9;]*m/g, '').trim()).slice(0, 40),
    skippedFileLines: (vtOut.match(/↓\s+src\/test\/[^\n]*\.ts[^\n]*/g) || []).map((s) => s.trim()),
    fixtureSkipReasonLogged: /local GPL-3\.0 KiCad demo fixtures absent/.test(vtOut),
  };
  report.unitTests = vtParsed;
  const vtOk = r.status === 0 && vtParsed.testsFailed === 0 && vtParsed.filesFailed === 0 && vtParsed.testsPassed >= 150 && vtParsed.testsSkipped >= 30 && vtParsed.filesPassed === 12 && vtParsed.filesSkipped === 2 && vtParsed.testsTotal === 208;
  check(`source candidate: vitest run exit 0 with fixtures absent — ${vtParsed.filesPassed} passed / ${vtParsed.filesSkipped} skipped files; ${vtParsed.testsPassed} passed / ${vtParsed.testsSkipped} skipped of ${vtParsed.testsTotal} tests, 0 failed; real-fixture suites skip with explanatory reason (expected 168 passed / 40 skipped with the 3 real-fixture Gerber exports + maintainer heap-harness assertion skipped)`, vtOk, JSON.stringify({ ...vtParsed, skippedSuites: undefined, skippedFileLines: undefined }).slice(0, 700));
  if (vtParsed.testsPassed !== 168 || vtParsed.testsSkipped !== 40) report.limitations.push(`vitest counts differ from the expected 168 passed / 40 skipped: got ${vtParsed.testsPassed}/${vtParsed.testsSkipped}`);

  // ---------- cargo test --lib + cargo build --release offline ----------
  // Optional --reuse-target=<dir>: reuse a cargo target directory from an earlier extract of the same sources
  // (warm dependency cache; documented in the report). Default: cold build inside the fresh extract.
  const reuseTarget = arg('reuse-target', '');
  let cargoTargetDir = null;
  if (reuseTarget) { cargoTargetDir = path.resolve(reuseTarget); fs.mkdirSync(cargoTargetDir, { recursive: true }); report.reuseTarget = { dir: relTo(cargoTargetDir), warm: true }; }
  const cargoEnv = { CARGO_NET_OFFLINE: 'true', ...(cargoTargetDir ? { CARGO_TARGET_DIR: cargoTargetDir } : {}) };
  r = runLog('cargo-test-lib', 'cargo', ['test', '--lib'], { cwd: path.join(SRC, 'src-tauri'), env: cargoEnv, timeoutMs: 1200000 });
  const ctOut = r.stdout + '\n' + r.stderr;
  const ctLine = /test result: ok\. (\d+) passed; (\d+) failed; (\d+) ignored/.exec(ctOut);
  report.rust.test = { exit: r.status, parsed: ctLine ? { passed: Number(ctLine[1]), failed: Number(ctLine[2]), ignored: Number(ctLine[3]) } : null };
  check(`source candidate: cargo test --lib offline exit 0 — ${ctLine ? `${ctLine[1]} passed, ${ctLine[2]} failed, ${ctLine[3]} ignored` : 'no result line'} (expected 64 passed)`, r.status === 0 && !!ctLine && Number(ctLine[2]) === 0 && Number(ctLine[1]) >= 64, `exit=${r.status} ${ctLine ? ctLine[0] : (ctOut.slice(-300))}`);

  if (!SKIP_BUILD) {
    r = runLog('cargo-build-release', 'cargo', ['build', '--release', '--offline'], { cwd: path.join(SRC, 'src-tauri'), env: cargoEnv, timeoutMs: 1800000 });
    const builtExe = path.join(cargoTargetDir || path.join(SRC, 'src-tauri/target'), 'release/openpcb-ai.exe');
    let exeInfo = null;
    if (fs.existsSync(builtExe)) { const b = fs.readFileSync(builtExe); exeInfo = { bytes: b.length, sha256: shaFile(builtExe), hasVersion: b.includes(Buffer.from('0.3.0-rc.3')), hasOldVersion: b.includes(Buffer.from('0.3.0-rc.2')), hasHooks: b.includes(Buffer.from('OPENPCB_P1_TERMINATE_AT')) && b.includes(Buffer.from('OPENPCB_P1_PAUSE_AT')) }; }
    report.rust.build = { exit: r.status, exe: exeInfo };
    check(`source candidate: cargo build --release --offline exit 0 and produces src-tauri/target/release/openpcb-ai.exe embedding 0.3.0-rc.3 + test hooks (independent rebuild from the source candidate)`, r.status === 0 && !!exeInfo && exeInfo.hasVersion && !exeInfo.hasOldVersion && exeInfo.hasHooks, exeInfo ? `bytes=${exeInfo.bytes} sha=${exeInfo.sha256.slice(0, 16)}… version=${exeInfo.hasVersion} hooks=${exeInfo.hasHooks}` : `exit=${r.status} ${(r.stdout + r.stderr).slice(-300)}`);
  } else report.rust.build = { skipped: true };

  report.limitations.push('Source-candidate verification runs on the same Windows machine/user with the local npm cache and Cargo registry cache; no network install was used for build/test (npm ci --offline / cargo --offline). It does not prove a clean OS without caches can install dependencies.');
  if (cargoTargetDir) report.limitations.push('The cargo target directory was reused from the preceding extract of the same Rust sources (--reuse-target warm dependency cache; only the local crate is recompiled/linked against the extracted source). A fully cold cargo release build was exercised in the preceding run (840 s total; cargo build --release 579 s) on the same Rust sources; see RUN1 history in .work/source-verify-run1/.');
  report.limitations.push('The source candidate ships no GPL-3.0 KiCad demo fixtures: real-fixture suites skip (expected 40 skipped) and desktop E2E/clean-env are not run against the extracted source candidate. Those were verified separately on the binary candidate/maintainer tree.');
}

let fatal = null;
const T0 = Date.now();
try { await main(); } catch (e) { fatal = String((e && e.stack) || e); report.fatal = fatal; failed += 1; console.error('[FATAL]', e); }
report.finishedAt = new Date().toISOString();
report.durationSeconds = Number(((Date.now() - T0) / 1000).toFixed(1));
report.total = report.checks.length; report.passed = report.checks.filter((c) => c.ok).length; report.failed = failed; report.fatal = fatal || null;
report.verdict = failed === 0 && !fatal ? 'PASS' : 'FAIL';
fs.writeFileSync(path.join(EVID, 'source-verify-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(`\nP1-005 source-candidate verify: ${report.passed}/${report.total} checks passed, failed=${failed}, fatal=${!!fatal}, verdict=${report.verdict}`);
console.log(`report: ${relTo(path.join(EVID, 'source-verify-report.json'))}`);
process.exit(failed ? 1 : 0);
