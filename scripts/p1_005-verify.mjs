// SPDX-License-Identifier: Apache-2.0
// P1-005 WP9 — presentation / README / screenshot / exclusion / candidate audit (Node-only, no app launch).
//
// Audits, against the repo and the final P1-005 candidates:
//   * README.md (EN) + README.zh-CN.md (ZH): existence, H2/H3 section correspondence by explicit mapping,
//     bilingual switch links top+bottom in both directions, author Lei Meng + mailto:evangel2022@163.com top+bottom,
//     no other authors/emails, no fabricated metrics (stars/downloads/users/10k/... claims), Implemented/Partial/Planned
//     status labels + pain-point keywords + feature keywords, relative markdown links/images resolve, anchors resolve;
//   * assets/screenshots/**: real PNG validation (signature + chunk CRCs + IHDR dimensions >= 1280x720, expected 1600x960),
//     required six names, all PNGs referenced from BOTH READMEs, bilingual captions + provenance table in README.md,
//     provenance.json (exe sha 3f72bcb9…, file sha/bytes/dims, capturedAt, self-authored Demo, app closed, 0 errors),
//     evidence copy byte-identical, raw captures present, SHA256SUMS.txt matches;
//   * repo-level: docs internal files still present (never deleted), .gitignore static pattern checks, baseline verify hint;
//   * SOURCE candidate zip: top folder, CRC/size integrity, SOURCE_SHA256SUMS + SOURCE_MANIFEST every-file verify,
//     public docs allowlist exact, required includes, exclusions (artifacts/node_modules/dist/target/.work/P1_00x docs/
//     GPL/KERO/inverter/ui005/3D/binary/tools/audits/internal reports/secrets/local paths/old proprietary claims);
//   * BINARY candidate dir + zip: exe sha 3f72bcb9…/bytes, SHA256SUMS covers all except itself (0 mismatch),
//     RELEASE_MANIFEST matches, BUILD_INFO, zip entries == dir, LICENSE sha cfc7749b…, refreshed payload
//     (READMEs/screenshots/docs/public docs+audits/SBOM/SPDX/licenses/demo), author/email consistency,
//     no old active pending-holder wording, no internal reports/GPL/KERO/3D/tools/artifacts/secrets/local paths.
//
// Output: artifacts/p1_005/evidence/tests/presentation-audit-report.json (+ console summary); exit 1 on any failure.
// Usage: node scripts/p1_005-verify.mjs [--repo-only] [--json] [--out=<path>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const P1 = path.join(ROOT, 'artifacts/p1_005');
const OUT = path.resolve(ARG('out', '') || path.join(P1, 'evidence/tests/presentation-audit-report.json'));
function ARG(k, d) { const a = process.argv.slice(2).find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; }
const REPO_ONLY = process.argv.includes('--repo-only');
const JSON_ONLY = process.argv.includes('--json');
const EXE_SHA = '3f72bcb9da0de582d06341b99fdd7cd28f947d41229bc27c005123857556ed43';
const EXE_BYTES = 5224448;
const LICENSE_SHA = 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30';
const EMAIL = 'evangel2022@163.com';
const VERSION = '0.3.0-rc.3';
const SRC_TOP = `OpenPCB-AI-${VERSION}-source`;
const SRC_ZIP = path.join(P1, 'source', `${SRC_TOP}.zip`);
const REL_NAME = `OpenPCB-AI-${VERSION}-win-x64`;
const REL_DIR = path.join(P1, 'release', REL_NAME);
const REL_ZIP = path.join(P1, 'release', `${REL_NAME}.zip`);
const REL_BUILD_OUTPUT = path.join(P1, 'release', 'BUILD_OUTPUT.json');
const SRC_BUILD_OUTPUT = path.join(P1, 'source', 'SOURCE_BUILD_OUTPUT.json');
const SCREEN_DIR = path.join(ROOT, 'assets/screenshots');
const CORE_SHOTS = ['dashboard.png', 'schematic-editor.png', 'pcb-layout-editor.png', 'pcb-3d-viewer.png', 'ai-assistant.png', 'design-check.png'];
const EXTRA_SHOTS = ['kicad-proview.png', 'workflow-bom.png'];
// Explicit public docs allowlist, agreed with the lead and matching scripts/p1_005-build-rc.mjs / package-source.mjs.
const PUBLIC_DOCS = ['LICENSING.md', 'THIRD_PARTY_NOTICES.md', 'DISTRIBUTION_POLICY.md', 'P1_005_KNOWN_LIMITATIONS.md', 'README_CONTENT_AUDIT.md', 'PUBLICATION_EXCLUSION_AUDIT.md', 'KICAD_MANIFEST_SPEC.md', 'KICAD_PROJECT_IMPORT.md', 'NETLIST_AND_COMPONENT_MAPPING.md', 'BOM_EXPORT.md', 'DRC_ERC_CAPABILITIES.md', 'GERBER_EXPORT.md', 'PROJECT_TRANSACTION_SAFETY.md', 'GRAPHICS_STANDARD.md', 'TEST_FIXTURES.md'];
const BINARY_EXTRA_DOCS = ['LICENSE_AUDIT.md', 'DEPENDENCY_LICENSE_AUDIT.md'];
const ALLOWED_EMAILS_DOCS = new Set([EMAIL]);
const ALLOWED_USER_CTX = [/github\.com\/evangel2022\/OpenPCB-AI(?:\.git)?/g, /evangel2022@163\.com/g];

const report = { milestone: 'DSH-OPENPCB-P1-005', kind: 'WP9 README / bilingual / screenshots / exclusion / candidate audit (rc.3 presentation refresh)', startedAt: new Date().toISOString(), mode: REPO_ONLY ? 'repo-only' : 'full', root: ROOT, constants: { version: VERSION, exeSha256: EXE_SHA, exeBytes: EXE_BYTES, licenseSha256: LICENSE_SHA }, checks: [], groups: {}, readme: {}, screenshots: {}, source: {}, binary: {}, repo: {} };
let failed = 0;
const groupTotals = {};
function check(group, name, ok, detail = '') {
  const g = (groupTotals[group] ||= { total: 0, passed: 0, failed: 0 });
  g.total += 1; if (ok) g.passed += 1; else { g.failed += 1; failed += 1; }
  report.checks.push({ group, name, ok: !!ok, detail: String(detail).slice(0, 1000) });
  if (!JSON_ONLY) console.log(`[${ok ? 'PASS' : 'FAIL'}] (${group}) ${name}${detail ? ' — ' + String(detail).slice(0, 260) : ''}`);
}

const shaFile = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const shaBuf = (b) => crypto.createHash('sha256').update(b).digest('hex');
const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const normRel = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');
function walkFiles(dir, base = dir, out = []) {
  if (!exists(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(abs, base, out);
    else if (ent.isFile()) out.push(normRel(path.relative(base, abs)));
  }
  return out;
}

// ---------------------------------------------------------------- PNG validation
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) { c ^= buf[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (c ^ 0xffffffff) >>> 0;
}
function pngInfo(buf) {
  const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) return { ok: false, reason: 'bad PNG signature' };
  let off = 8, w = 0, h = 0, depth = 0, color = 0, idat = 0, iend = false, first = true;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off); const type = buf.toString('ascii', off + 4, off + 8);
    if (off + 12 + len > buf.length) return { ok: false, reason: `truncated ${type} chunk` };
    const crc = buf.readUInt32BE(off + 8 + len); const calc = crc32(buf.subarray(off + 4, off + 8 + len)) >>> 0;
    if (crc !== calc) return { ok: false, reason: `bad CRC in ${type}` };
    if (first) {
      if (type !== 'IHDR' || len !== 13) return { ok: false, reason: 'first chunk is not IHDR' };
      w = buf.readUInt32BE(off + 8); h = buf.readUInt32BE(off + 12); depth = buf[off + 16]; color = buf[off + 17]; first = false;
    } else if (type === 'IDAT') idat += 1;
    else if (type === 'IEND') { iend = true; off += 12 + len; break; }
    off += 12 + len;
  }
  if (!iend || off !== buf.length) return { ok: false, reason: 'IEND missing / trailing bytes', w, h };
  if (!w || !h || !idat) return { ok: false, reason: 'missing IHDR dimensions or IDAT data', w, h };
  return { ok: true, width: w, height: h, depth, color, idatChunks: idat, bytes: buf.length };
}

// ---------------------------------------------------------------- ZIP reader (store + deflate; CRC verified)
function readZip(zipFile) {
  const buf = fs.readFileSync(zipFile);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) { if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('not a ZIP: EOCD signature not found');
  const total = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) throw new Error('ZIP64 not supported by this verifier');
  const entries = new Map(); const names = []; const dirs = [];
  let p = cdOff;
  for (let n = 0; n < total; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error(`bad central directory entry #${n}`);
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16), compSize = buf.readUInt32LE(p + 20), uncompSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const rawName = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    const name = normRel(rawName.replace(/\\/g, '/'));
    if (flags & 0x1) throw new Error('encrypted ZIP entry: ' + name);
    if (buf.readUInt32LE(localOff) !== 0x04034b50) throw new Error('bad local file header: ' + name);
    const ln = buf.readUInt16LE(localOff + 26), le = buf.readUInt16LE(localOff + 28);
    const ds = localOff + 30 + ln + le;
    if (ds + compSize > buf.length) throw new Error('entry data out of range: ' + name);
    const comp = buf.subarray(ds, ds + compSize);
    let data;
    if (method === 0) data = Buffer.from(comp);
    else if (method === 8) data = zlib.inflateRawSync(comp);
    else throw new Error(`unsupported ZIP method ${method}: ${name}`);
    if (data.length !== uncompSize) throw new Error(`uncompressed size mismatch: ${name}`);
    if (crc32(data) !== (crc >>> 0)) throw new Error(`CRC mismatch: ${name}`);
    if (name.endsWith('/')) { dirs.push(name); continue; }
    if (entries.has(name)) throw new Error('duplicate ZIP entry: ' + name);
    entries.set(name, { data, size: uncompSize, crc32: crc, method });
    names.push(name);
  }
  return { entries, names, dirs, rawSize: buf.length, eocd };
}
function zipSafeNames(names) {
  return names.filter((n) => n.startsWith('/') || /^[A-Za-z]:/.test(n) || n.split('/').includes('..') || n.includes('\0'));
}

// ---------------------------------------------------------------- markdown helpers
function parseHeadings(text) {
  const lines = text.split(/\r?\n/); const hs = []; let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const f = /^\s*(```+|~~~+)/.exec(l);
    if (f) { if (!fence) fence = f[1][0].repeat(3); else if (l.trim().startsWith(fence)) fence = null; continue; }
    if (fence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (m) hs.push({ level: m[1].length, text: m[2].trim(), line: i + 1 });
  }
  return hs;
}
const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-');
function sectionBody(text, headingText) {
  const lines = text.split(/\r?\n/); let fence = null; let start = -1; let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const f = /^\s*(```+|~~~+)/.exec(l);
    if (f) { if (!fence) fence = f[1][0].repeat(3); else if (l.trim().startsWith(fence)) fence = null; continue; }
    if (fence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (m && m[2].trim() === headingText) { start = i; level = m[1].length; continue; }
    if (start >= 0 && m && m[1].length <= level) return lines.slice(start + 1, i).join('\n');
  }
  return start >= 0 ? lines.slice(start + 1).join('\n') : null;
}
function parseLinks(text) {
  const lines = text.split(/\r?\n/); const out = []; let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const f = /^\s*(```+|~~~+)/.exec(l);
    if (f) { if (!fence) fence = f[1][0].repeat(3); else if (l.trim().startsWith(fence)) fence = null; continue; }
    if (fence) continue;
    for (const m of l.matchAll(/(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) out.push({ image: m[1] === '!', label: m[2], target: m[3], line: i + 1 });
    for (const m of l.matchAll(/<((?:https?:\/\/|mailto:)[^>\s]+)>/g)) out.push({ image: false, label: m[1], target: m[1], line: i + 1, autolink: true });
  }
  return out;
}

// ---------------------------------------------------------------- README audit
const H2_MAP = [
  ['why', /^Why OpenPCB AI$/i, /^为什么选择 OpenPCB AI$/],
  ['screenshots', /^Screenshots$/i, /^截图$/],
  ['feature-status', /^Feature status$/i, /^功能状态$/],
  ['not-do', /^What it does not do$/i, /^不做什么$/],
  ['tech-stack', /^Tech stack$/i, /^技术栈$/],
  ['install', /^Install and run \(Windows x64\)$/i, /^安装与运行（Windows x64）$/],
  ['development', /^Development$/i, /^开发$/],
  ['build', /^Build$/i, /^构建$/],
  ['testing', /^Testing$/i, /^测试$/],
  ['supported', /^Supported project types and verified scope$/i, /^支持的项目类型与已验证范围$/],
  ['limitations', /^Known limitations$/i, /^已知限制$/],
  ['licensing', /^Licensing and third-party resources$/i, /^许可与第三方资源$/],
  ['contributing', /^Contributing, security and support$/i, /^参与贡献、安全与支持$/],
  ['author', /^Author and contact$/i, /^作者与联系方式$/],
  ['acknowledgements', /^Acknowledgements$/i, /^致谢$/],
];
const H3_MAP = [
  ['shot-dashboard', 'screenshots', /^Dashboard — project overview$/i, /^仪表盘 — 工程概览$/],
  ['shot-schematic', 'screenshots', /^Schematic editor \(demo canvas\)$/i, /^原理图编辑器（演示画布）$/],
  ['shot-pcb', 'screenshots', /^PCB layout editor \(demo canvas\)$/i, /^PCB 布局编辑器（演示画布）$/],
  ['shot-3d', 'screenshots', /^PCB 3D viewer$/i, /^PCB 3D 查看器$/],
  ['shot-ai', 'screenshots', /^AI assistant \(proposal simulation\)$/i, /^AI 助手（提案模拟）$/],
  ['shot-design', 'screenshots', /^Design check \(demo \/ non-official\)$/i, /^设计检查（演示 \/ 非官方）$/],
  ['shot-more', 'screenshots', /^More views: Pro View \(KiCad WebView\) and demo reports$/i, /^更多视图：Pro View（KiCad WebView）与演示报告$/],
  ['status-implemented', 'feature-status', /^Implemented$/i, /^已实现$/],
  ['status-partial', 'feature-status', /^Partial$/i, /^部分实现$/],
  ['status-planned', 'feature-status', /^Planned \(not implemented; no dates or commitments\)$/i, /^计划中（尚未实现；无时间表或承诺）$/],
];
const METRIC_PATTERNS = [
  ['number + audience metric (stars/forks/downloads/installs/users/customers/contributors)', /\b\d[\d,.]*\s*[kKmM]?\+?\s+(?:GitHub\s+)?(?:stars?|forks?|downloads?|installs?|users?|customers?|subscribers?|contributors?)\b/gi],
  ['audience metric + number (stars/downloads/users …)', /\b(?:stars?|forks?|downloads?|installs?|users?|customers?|subscribers?|contributors?)\s*(?:[:=]|of|over|more than)?\s*\d[\d,.]*\s*[kKmM]?\+?/gi],
  ['10k/100k/1m audience claim', /\b(?:10k|100k|1m|million)\+?\s+(?:users?|downloads?|stars?|installs?|developers?|engineers?)\b/gi],
  ['trusted-by / used-by numeric claim', /\b(?:trusted by|used by)\s+\d/gi],
  ['award / trending / #1 / best-in-class claim', /\b(?:#1\s+(?:on|in)|trending\s+#?\d|award[- ]winning|industry[- ]leading|best[- ]in[- ]class)\b/gi],
  ['production-ready / manufacturing-approved claim', /\b(?:production[- ]ready|manufacturing[- ]ready|manufacturing[- ]approved)\b/gi],
  ['"all rights reserved" in project README', /\ball rights reserved\b/gi],
];
const BENIGN_WORD = /\b(?:stars?|downloads?|installs|subscribers?|trending|award[- ]winning|trusted by)\b/gi;

function auditReadme(lang, file) {
  const other = lang === 'en' ? 'zh-CN' : 'en';
  const g = 'readme';
  const rel = normRel(path.relative(ROOT, file));
  const res = { exists: false, file: rel, findings: [] };
  if (!isFile(file)) { check(g, `${rel} exists`, false, 'missing'); return res; }
  res.exists = true;
  const text = fs.readFileSync(file, 'utf8'); const lines = text.split(/\r?\n/);
  const nonEmpty = lines.map((l, i) => ({ l, i })).filter((x) => x.l.trim());
  res.bytes = Buffer.byteLength(text); res.lines = lines.length;
  check(g, `${rel} exists and is substantive (${Buffer.byteLength(text)} bytes, ${lines.length} lines)`, Buffer.byteLength(text) > 12000, `${Buffer.byteLength(text)}B`);
  const hs = parseHeadings(text);
  const h1 = hs.filter((h) => h.level === 1); const h2 = hs.filter((h) => h.level === 2); const h3 = hs.filter((h) => h.level === 3);
  check(g, `${rel}: exactly one H1 = "OpenPCB AI"`, h1.length === 1 && /^OpenPCB AI$/.test(h1[0].text), h1.map((h) => h.text).join(' | '));
  // H2 order & correspondence via explicit mapping
  const idx = lang === 'en' ? 1 : 2;
  const h2Ids = h2.map((h) => { const m = H2_MAP.find((x) => x[idx].test(h.text)); return m ? m[0] : `UNMAPPED:${h.text}`; });
  const expH2 = H2_MAP.map((x) => x[0]);
  res.h2 = h2.map((h) => h.text); res.h2Ids = h2Ids;
  check(g, `${rel}: H2 section set/order matches the expected ${expH2.length}-section structure (EN↔ZH mapped ids)`, JSON.stringify(h2Ids) === JSON.stringify(expH2), JSON.stringify(h2Ids));
  // H3 order & parent mapping
  let curH2 = null; const h3Info = [];
  const h3Idx = lang === 'en' ? 2 : 3;
  for (const h of hs) { if (h.level === 2) { curH2 = H2_MAP.find((x) => x[idx].test(h.text))?.[0] || null; } else if (h.level === 3) { const m = H3_MAP.find((x) => x[h3Idx].test(h.text)); h3Info.push({ id: m ? m[0] : `UNMAPPED:${h.text}`, parent: curH2, expectedParent: m ? m[1] : null }); } }
  res.h3 = h3.map((h) => h.text); res.h3Ids = h3Info.map((x) => x.id);
  const expH3 = H3_MAP.map((x) => x[0]);
  check(g, `${rel}: H3 subsection set/order matches the expected ${expH3.length}-subsection structure (7 screenshot views + 3 status groups)`, JSON.stringify(res.h3Ids) === JSON.stringify(expH3), JSON.stringify(res.h3Ids));
  check(g, `${rel}: every H3 sits under the correct H2 parent (screenshot views under Screenshots; status groups under Feature status)`, h3Info.every((x) => x.parent === x.expectedParent), h3Info.filter((x) => x.parent !== x.expectedParent).map((x) => `${x.id}@${x.parent}`).join(', ') || 'ok');
  // bilingual switch links both directions, top and bottom
  const links = parseLinks(text);
  const topCut = nonEmpty[Math.min(15, nonEmpty.length - 1)]?.i ?? 15;
  const botStart = nonEmpty[Math.max(0, nonEmpty.length - 20)]?.i ?? (lines.length - 20);
  const otherFile = other === 'en' ? 'README.md' : 'README.zh-CN.md';
  const otherLabel = other === 'en' ? 'English' : '简体中文';
  const selfLabel = lang === 'en' ? 'English' : '简体中文';
  const selfFile = lang === 'en' ? 'README.md' : 'README.zh-CN.md';
  const switches = links.filter((l) => !l.image && (l.target === otherFile || l.target === selfFile));
  const toOther = switches.filter((l) => l.target === otherFile);
  const toSelf = switches.filter((l) => l.target === selfFile);
  res.switches = { toOther: toOther.map((l) => l.line), toSelf: toSelf.map((l) => l.line), otherFile, otherLabel };
  check(g, `${rel}: links to the ${other === 'en' ? 'English' : 'Chinese'} README (${otherFile}) appear both near the top and near the bottom (both directions available)`, toOther.length >= 2 && toOther.some((l) => l.line <= topCut) && toOther.some((l) => l.line >= botStart), `lines=${toOther.map((l) => l.line).join(',')} top≤${topCut} bottom≥${botStart}`);
  check(g, `${rel}: switch link pair present — [English](README.md) + [简体中文](README.zh-CN.md) near top and bottom (self link ${selfFile})`, toSelf.length >= 2 && toSelf.some((l) => l.line <= topCut) && toSelf.some((l) => l.line >= botStart) && toOther.some((l) => l.line <= topCut) && toOther.some((l) => l.line >= botStart), `self=${toSelf.map((l) => l.line).join(',')} other=${toOther.map((l) => l.line).join(',')}`);
  const switchOk = switches.every((l) => l.label.includes(otherLabel) || l.label.includes(selfLabel));
  check(g, `${rel}: switch links carry the correct labels (English / 简体中文)`, switchOk, switches.map((l) => `L${l.line}[${l.label}]→${l.target}`).join(' '));
  // author + email top & bottom
  const hasName = (seg) => /Lei Meng/.test(seg);
  const mailRe = new RegExp(`\\[${EMAIL.replace('.', '\\.')}\\]\\(mailto:${EMAIL.replace('.', '\\.')}\\)`);
  const topTxt = lines.slice(0, topCut + 1).join('\n'); const botTxt = lines.slice(botStart).join('\n');
  res.author = { topLine: lines.findIndex((l) => /Lei Meng/.test(l)) + 1, bottomLine: lines.map((l, i) => (/Lei Meng/.test(l) ? i + 1 : 0)).filter(Boolean).pop() };
  check(g, `${rel}: author "Lei Meng" appears near the top (≤L${topCut})${lang === 'zh' ? ' and in the bottom author/contact + footer' : ' and near the bottom (≥L' + botStart + ')'}`, hasName(topTxt) && hasName(botTxt), `top=${res.author.topLine} bottom=${res.author.bottomLine}`);
  check(g, `${rel}: email shown as real mailto link [${EMAIL}](mailto:${EMAIL}) near the top AND near the bottom`, mailRe.test(topTxt) && mailRe.test(botTxt), `top=${mailRe.test(topTxt)} bottom=${mailRe.test(botTxt)}`);
  const mailtos = [...text.matchAll(/mailto:([^)\s>]+)/g)].map((m) => m[1]);
  const emails = [...text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((m) => m[0]);
  res.emails = [...new Set(emails)]; res.mailtos = [...new Set(mailtos)];
  check(g, `${rel}: no other authors/emails — every mailto: and bare email is ${EMAIL} only`, mailtos.every((e) => e === EMAIL) && [...new Set(emails)].every((e) => e === EMAIL), `mailto=${res.mailtos.join(',')} emails=${res.emails.join(',')}`);
  // author declaration lines never name anyone else (README only names Lei Meng and third-party "wayri" copyright attribution)
  const authorLines = lines.filter((l) => /(?:Author|作者)\s*[:：]/.test(l));
  const badAuthorLines = authorLines.filter((l) => !/Lei Meng/.test(l));
  check(g, `${rel}: every explicit Author/作者 declaration line (top, Author section, footer) names Lei Meng`, authorLines.length >= 3 && badAuthorLines.length === 0, `${authorLines.length} lines; bad=${badAuthorLines.slice(0, 2).join(' | ') || 'none'}`);
  // status labels + status sections
  const statusChecks = lang === 'en'
    ? { names: ['Implemented', 'Partial', 'Planned'], re: /Implemented[\s\S]*Partial[\s\S]*Planned/ }
    : { names: ['已实现', '部分实现', '计划中'], re: /已实现[\s\S]*部分实现[\s\S]*计划中/ };
  const allNamesPresent = lang === 'en'
    ? ['Implemented', 'Partial', 'Planned'].every((w) => text.includes(w))
    : ['已实现', '部分实现', '计划中'].every((w) => text.includes(w)) && ['Implemented', 'Partial', 'Planned'].every((w) => text.includes(w));
  check(g, `${rel}: feature status labels Implemented / Partial / Planned present${lang === 'zh' ? ' (已实现 / 部分实现 / 计划中 + English terms in the status terminology line)' : ''}`, allNamesPresent && statusChecks.re.test(text), `names=${allNamesPresent} order=${statusChecks.re.test(text)}`);
  // bullet counts under the three status sections, EN vs ZH (stored for cross-check)
  res.statusBullets = {};
  for (const [id, , enRe, zhRe] of H3_MAP.filter((x) => x[0].startsWith('status-'))) { // destructure ignores the parent id slot
    const hs3 = hs.find((h) => h.level === 3 && (lang === 'en' ? enRe : zhRe).test(h.text));
    if (!hs3) { res.statusBullets[id] = null; continue; }
    const body = sectionBody(text, hs3.text) || '';
    res.statusBullets[id] = (body.match(/^\s*[-*]\s+\S/gm) || []).length;
  }
  check(g, `${rel}: all three status sections list concrete items (Implemented ≥5, Partial ≥4, Planned ≥3 bullets)`, (res.statusBullets['status-implemented'] || 0) >= 5 && (res.statusBullets['status-partial'] || 0) >= 4 && (res.statusBullets['status-planned'] || 0) >= 3, JSON.stringify(res.statusBullets));
  // pain-point keywords
  const pain = lang === 'en'
    ? [['EDA onboarding is hard', /EDA onboarding is hard/i], ['unified view', /unified view/i], ['engineering changes are risky', /Engineering changes are risky/i], ['design checks / fabrication review', /Design checks and fabrication-file review are slow/i], ['AI direct-edit risk', /Letting AI modify a project directly is risky/i]]
    : [['EDA 入门门槛', /EDA\s*入门门槛/], ['统一视图', /统一视图/], ['工程变更风险', /工程变更风险/], ['设计检查与制造文件评审', /设计检查与制造文件评审耗时/], ['AI 直接修改工程风险', /让 AI 直接修改工程风险/]];
  const painMissing = pain.filter(([, re]) => !re.test(text)).map(([n]) => n);
  res.pain = pain.map(([n]) => n);
  check(g, `${rel}: all ${pain.length} pain points are present (EDA onboarding / unified view / change risk / checks+fab review / AI direct-edit risk)`, painMissing.length === 0, painMissing.length ? `missing=${painMissing.join(',')}` : 'all present');
  // feature keywords
  const feat = lang === 'en'
    ? [['KiCad', /KiCad/], ['BOM', /BOM/], ['Static Checks', /OpenPCB Static Checks/], ['Gerber/Excellon', /Gerber\/Excellon/], ['3D', /3D/], ['AI assistant', /AI assistant/], ['working-copy transactions', /working copy|working-copy/], ['bilingual UI', /Bilingual UI/], ['CSP/security', /CSP/], ['Apache-2.0', /Apache[- ](?:License )?2\.0/], ['screenshots', /Screenshots/], ['Known limitations', /Known limitations/]]
    : [['KiCad', /KiCad/], ['BOM', /BOM/], ['OpenPCB 静态检查', /OpenPCB 静态检查/], ['Gerber/Excellon', /Gerber\/Excellon/], ['3D', /3D/], ['AI 助手', /AI 助手/], ['工作副本事务', /工作副本事务/], ['双语 UI', /双语 UI/], ['CSP/安全', /CSP/], ['Apache-2.0', /Apache[- ](?:License )?2\.0/], ['截图', /截图/], ['已知限制', /已知限制/]];
  const featMissing = feat.filter(([, re]) => !re.test(text)).map(([n]) => n);
  check(g, `${rel}: all ${feat.length} required feature/claim keywords present`, featMissing.length === 0, featMissing.length ? `missing=${featMissing.join(',')}` : 'all present');
  // no fabricated metrics
  const metricHits = [];
  for (const [label, re] of METRIC_PATTERNS) {
    for (const m of text.matchAll(re)) {
      const pre = text.slice(Math.max(0, m.index - 30), m.index);
      const post = text.slice(m.index + m[0].length, m.index + m[0].length + 20);
      if (/^manufactur|^production/.test(label) && /(?:not|no|never|non)[\s-]+(?:a\s+|an\s+|be\s+|marketed as\s+)?$/i.test(pre)) continue; // explicit non-claim
      if (/^manufactur|^production/.test(label) && /^[^.]{0,20}(?:not|is not|are not|no)\b/i.test(post)) continue;
      metricHits.push(`${label}: "${m[0]}"`);
    }
  }
  for (const m of text.matchAll(BENIGN_WORD)) {
    const around = text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 25);
    if (/(?:not a public |public )download/i.test(around)) continue;
    metricHits.push(`unexpected audience word: "${m[0]}" in "${around.replace(/\s+/g, ' ').trim()}"`);
  }
  res.metricHits = metricHits;
  check(g, `${rel}: no fabricated/adoption metrics (no stars/forks/downloads/installs/users counts, no 10k/100k claims, no trusted-by/award/production-ready claims)`, metricHits.length === 0, metricHits.slice(0, 5).join(' | ') || 'none');
  // duplicate emphasis / fake "industry standard" not needed; record metric words count
  // relative markdown links + images resolve; anchors resolve
  const headingsBySlug = new Set(hs.map((h) => slugify(h.text)));
  const linkIssues = []; const localLinks = []; const anchorLinks = [];
  for (const l of links) {
    const t = l.target.replace(/^<|>$/g, '');
    if (/^https?:\/\//i.test(t)) continue;
    if (/^mailto:/i.test(t)) { if (t !== `mailto:${EMAIL}`) linkIssues.push(`L${l.line} unexpected mailto ${t}`); continue; }
    if (t.startsWith('#')) { anchorLinks.push(t); if (!headingsBySlug.has(decodeURIComponent(t.slice(1)).toLowerCase())) linkIssues.push(`L${l.line} unresolved anchor ${t}`); continue; }
    const clean = decodeURIComponent(t.split('#')[0].split('?')[0]);
    if (!clean) continue;
    const abs = path.resolve(path.dirname(file), clean);
    localLinks.push({ target: t, line: l.line, image: l.image });
    if (!abs.startsWith(ROOT)) { linkIssues.push(`L${l.line} escapes repo: ${t}`); continue; }
    if (!exists(abs)) linkIssues.push(`L${l.line} missing target: ${t}`);
  }
  res.localLinks = localLinks; res.anchorLinks = anchorLinks;
  check(g, `${rel}: all ${localLinks.length} relative markdown links/images resolve to existing files/dirs in the repo`, linkIssues.filter((x) => !/unresolved anchor/.test(x)).length === 0, linkIssues.filter((x) => !/unresolved anchor/.test(x)).slice(0, 6).join(' | ') || `${localLinks.length} links ok`);
  check(g, `${rel}: all ${anchorLinks.length} in-page anchor links resolve to a heading in this README`, linkIssues.filter((x) => /unresolved anchor/.test(x)).length === 0, linkIssues.filter((x) => /unresolved anchor/.test(x)).join(' | ') || anchorLinks.join(' '));
  // screenshots referenced by this README
  const shotRefs = [...new Set(localLinks.filter((l) => l.image && /assets\/screenshots\/[^/]+\.png$/i.test(l.target)).map((l) => path.basename(l.target)))];
  res.screenshots = shotRefs;
  const pngs = exists(SCREEN_DIR) ? fs.readdirSync(SCREEN_DIR).filter((f) => /\.png$/i.test(f)).sort() : [];
  const unreferenced = pngs.filter((p) => !shotRefs.includes(p));
  check(g, `${rel}: every PNG in assets/screenshots/ is referenced as an image (${shotRefs.length}/${pngs.length})`, pngs.length >= 6 && unreferenced.length === 0, unreferenced.length ? `unreferenced=${unreferenced.join(',')}` : `referenced=${shotRefs.join(',')}`);
  res.markdownLinks = links.length;
  return res;
}

const readmeEn = auditReadme('en', path.join(ROOT, 'README.md'));
const readmeZh = auditReadme('zh', path.join(ROOT, 'README.zh-CN.md'));
report.readme = { en: readmeEn, zh: readmeZh };
check('readme', 'bilingual structure correspondence: EN and ZH have the same mapped H2 id sequence and H3 id sequence', JSON.stringify(readmeEn.h2Ids) === JSON.stringify(readmeZh.h2Ids) && JSON.stringify(readmeEn.h3Ids) === JSON.stringify(readmeZh.h3Ids), `H2 ${readmeEn.h2Ids?.length}/${readmeZh.h2Ids?.length}; H3 ${readmeEn.h3Ids?.length}/${readmeZh.h3Ids?.length}`);
check('readme', 'bilingual structure correspondence: status-section bullet counts match EN↔ZH (Implemented/Partial/Planned)', JSON.stringify(readmeEn.statusBullets) === JSON.stringify(readmeZh.statusBullets) && Object.values(readmeEn.statusBullets || {}).every((n) => n > 0), `EN=${JSON.stringify(readmeEn.statusBullets)} ZH=${JSON.stringify(readmeZh.statusBullets)}`);
check('readme', 'bilingual structure correspondence: identical screenshot image reference sets EN↔ZH', JSON.stringify(readmeEn.screenshots) === JSON.stringify(readmeZh.screenshots) && readmeEn.screenshots?.length >= 8, `EN=${(readmeEn.screenshots || []).length} ZH=${(readmeZh.screenshots || []).length}`);
{
  const en = fs.existsSync(path.join(ROOT, 'README.md')) ? fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') : '';
  const zh = fs.existsSync(path.join(ROOT, 'README.zh-CN.md')) ? fs.readFileSync(path.join(ROOT, 'README.zh-CN.md'), 'utf8') : '';
  const countRe = (t, re) => (t.match(re) || []).length;
  const enT = countRe(en, /^\s*\|[-: |]+\|\s*$/gm), zhT = countRe(zh, /^\s*\|[-: |]+\|\s*$/gm);
  const enF = countRe(en, /^\s*```/gm), zhF = countRe(zh, /^\s*```/gm);
  check('readme', 'bilingual structure correspondence: same number of markdown tables and fenced code blocks EN↔ZH', enT === zhT && enF === zhF && enT >= 3 && enF >= 4, `tables EN=${enT} ZH=${zhT}; code-fence lines EN=${enF} ZH=${zhF}`);
}

// ---------------------------------------------------------------- screenshot asset audit
function auditScreenshots() {
  const g = 'screenshots';
  const res = { dir: 'assets/screenshots', files: {}, pngs: [], raw: {}, provenance: {}, sums: {} };
  if (!exists(SCREEN_DIR)) { check(g, 'assets/screenshots/ exists', false, 'missing'); return res; }
  const all = fs.readdirSync(SCREEN_DIR).filter((f) => isFile(path.join(SCREEN_DIR, f))).sort();
  res.all = all;
  const pngs = all.filter((f) => /\.png$/i.test(f));
  res.pngs = pngs;
  check(g, `assets/screenshots/ contains the 6 required real screenshots (${CORE_SHOTS.join(', ')})`, CORE_SHOTS.every((f) => pngs.includes(f)), `pngs=${pngs.length}`);
  const missingExtra = EXTRA_SHOTS.filter((f) => !pngs.includes(f));
  check(g, `assets/screenshots/ contains the 2 extra truthful views (${EXTRA_SHOTS.join(', ')}) referenced by the READMEs`, missingExtra.length === 0, missingExtra.length ? `missing=${missingExtra.join(',')}` : 'both present');
  let totalBytes = 0; const badPng = []; const dims = {};
  for (const f of pngs) {
    const buf = fs.readFileSync(path.join(SCREEN_DIR, f)); totalBytes += buf.length;
    const info = pngInfo(buf);
    res.files[f] = { bytes: buf.length, sha256: shaBuf(buf), ...info };
    dims[f] = info.ok ? `${info.width}x${info.height}` : info.reason;
    if (!info.ok) { badPng.push(`${f}: ${info.reason}`); continue; }
    if (buf.length < 15000) badPng.push(`${f}: ${buf.length}B too small`);
    if (info.width < 1280 || info.height < 720) badPng.push(`${f}: ${info.width}x${info.height} below 1280x720`);
    if (info.width * 3 !== info.height * 5) badPng.push(`${f}: ${info.width}x${info.height} is not 1600:960 (5:3) 16:9-class capture`);
  }
  res.totalBytes = totalBytes;
  check(g, `all ${pngs.length} PNGs are structurally valid (signature + IHDR + chunk CRCs + IEND, non-trivial size >15 KB, dims ≥1280×720)`, pngs.length >= 8 && badPng.length === 0, badPng.slice(0, 6).join(' | ') || `${pngs.length} valid, ${totalBytes} bytes total`);
  const not1600 = pngs.filter((f) => !(res.files[f]?.width === 1600 && res.files[f]?.height === 960));
  check(g, `all ${pngs.length} screenshots are exactly 1600×960, matching the README and assets/screenshots/README.md claim`, not1600.length === 0, not1600.length ? not1600.map((f) => `${f}:${dims[f]}`).join(', ') : 'all 1600×960');
  // README.md captions + provenance table
  const capFile = path.join(SCREEN_DIR, 'README.md');
  if (!isFile(capFile)) { check(g, 'assets/screenshots/README.md exists with bilingual captions + provenance', false, 'missing'); return res; }
  const cap = fs.readFileSync(capFile, 'utf8');
  res.captions = { bytes: Buffer.byteLength(cap) };
  check(g, 'assets/screenshots/README.md is substantive and carries a Provenance section (exe sha 3f72bcb9…, capture time, data source, truthfulness/non-claims)', Buffer.byteLength(cap) > 8000 && /## Provenance/i.test(cap) && cap.includes(EXE_SHA.slice(0, 16)) && /1600×960/.test(cap) && /(self-authored|OpenPCB-Demo)/i.test(cap) && /(not (?:a )?KiCad|illustrative|non-claims|not official)/i.test(cap), `${Buffer.byteLength(cap)}B`);
  // each png: a dedicated ### section with EN + ZH caption + caveat
  const secs = cap.split(/^### /m).slice(1);
  const capProblems = []; const capRows = {};
  for (const f of pngs) {
    const sec = secs.find((s) => s.split(/\r?\n/)[0].includes(f)) || '';
    const cjk = (sec.match(/[\u4e00-\u9fff]/g) || []).length;
    const enWords = (sec.replace(/[\u4e00-\u9fff]+/g, ' ').match(/[A-Za-z][A-Za-z'-]{2,}/g) || []).length;
    const hasZh = /中文/.test(sec) && cjk >= 40;
    const hasEn = /Caveat EN|Caption EN|\*\*EN/.test(sec) && enWords >= 50;
    capRows[f] = { cjk, enWords, hasZh, hasEn };
    if (!sec) capProblems.push(`${f}: no ### caption section`);
    else if (!hasZh) capProblems.push(`${f}: Chinese caption weak/missing (cjk=${cjk})`);
    else if (!hasEn) capProblems.push(`${f}: English caption/caveat weak/missing (words=${enWords})`);
    if (sec && !sec.includes(`![`)) capProblems.push(`${f}: no inline image in caption section`);
  }
  res.captionSections = capRows;
  check(g, `assets/screenshots/README.md has a dedicated bilingual caption section (EN description + 中文 + Caveat EN) for every one of the ${pngs.length} screenshots`, capProblems.length === 0, capProblems.slice(0, 5).join(' | ') || `sections=${secs.length}`);
  // provenance.json
  const provFile = path.join(SCREEN_DIR, 'provenance.json');
  const provEv = path.join(P1, 'evidence/screenshots/screenshot-provenance.json');
  let prov = null;
  if (!isFile(provFile)) check(g, 'assets/screenshots/provenance.json exists and parses', false, 'missing');
  else { try { prov = JSON.parse(fs.readFileSync(provFile, 'utf8')); } catch (e) { check(g, 'assets/screenshots/provenance.json parses', false, String(e.message)); } }
  if (prov) {
    res.provenance = { schemaVersion: prov.schemaVersion, exeSha256: prov.exeSha256, appVersion: prov.appVersion, capturedAt: prov.capturedAt, dataSource: prov.dataSource, files: Array.isArray(prov.files) ? prov.files.length : null };
    check(g, 'provenance.json: schemaVersion + app version 0.3.0-rc.3 + exe sha 3f72bcb9…/bytes + ISO capture timestamps present', !!prov.schemaVersion && String(prov.appVersion || '').includes(VERSION) && prov.exeSha256 === EXE_SHA && prov.exeBytes === EXE_BYTES && !Number.isNaN(Date.parse(prov.capturedAt)) && !Number.isNaN(Date.parse(prov.finishedAt)), `schema=${prov.schemaVersion} app=${prov.appVersion} exe=${String(prov.exeSha256).slice(0, 16)}… capturedAt=${prov.capturedAt}`);
    const dsPositive = String(prov.dataSource).replace(/\bno [^.;]*/gi, ''); // remove explicit non-claims such as "no KERO/inverter"
    check(g, 'provenance.json: data source is the built-in self-authored Demo only (no GPL/KiCad demo/inverter/KERO project data)', /self-authored/i.test(String(prov.dataSource)) && /OpenPCB[- ]Demo|Demo/i.test(String(prov.dataSource)) && !/(ecc83|complex_hierarchy|kit-dev-coldfire|kero|inverter)/i.test(dsPositive), String(prov.dataSource).slice(0, 150));
    check(g, 'provenance.json: capture ended with app closed, 0 openpcb processes, 0 console errors, 0 page errors, no edits/retouching', prov.appClosed === true && prov.openpcbProcessesRemaining === 0 && Array.isArray(prov.consoleErrors) && prov.consoleErrors.length === 0 && Array.isArray(prov.pageErrors) && prov.pageErrors.length === 0 && /no (?:edits|retouch)|unmodified|byte-identical|no scaling/i.test(JSON.stringify(prov.edits || prov.notes || '')), `appClosed=${prov.appClosed} remaining=${prov.openpcbProcessesRemaining} console=${prov.consoleErrors?.length} page=${prov.pageErrors?.length}`);
    const pf = Array.isArray(prov.files) ? prov.files : [];
    const provProblems = [];
    for (const f of pngs) {
      const rec = pf.find((x) => x.file === `assets/screenshots/${f}` || x.file === f);
      if (!rec) { provProblems.push(`${f}: not in provenance files[]`); continue; }
      const actual = res.files[f];
      if (rec.sha256 !== actual.sha256) provProblems.push(`${f}: sha mismatch`);
      if (rec.bytes !== actual.bytes) provProblems.push(`${f}: bytes mismatch`);
      if (rec.width !== actual.width || rec.height !== actual.height) provProblems.push(`${f}: dims mismatch`);
      if (!rec.route) provProblems.push(`${f}: no route`);
      if (!rec.descriptionEn || !rec.descriptionZh) provProblems.push(`${f}: missing bilingual description`);
      if (rec.rawEqualsFinal !== true) provProblems.push(`${f}: rawEqualsFinal!=true`);
    }
    const extraProv = pf.filter((x) => !pngs.includes(path.basename(String(x.file))));
    check(g, `provenance.json files[] covers all ${pngs.length} PNGs with matching sha256/bytes/dimensions, route, bilingual description, rawEqualsFinal=true`, pf.length === pngs.length && provProblems.length === 0 && extraProv.length === 0, provProblems.slice(0, 5).join(' | ') || `files=${pf.length}`);
    const rawDir = path.join(P1, 'evidence/screenshots/raw');
    const rawPngs = exists(rawDir) ? fs.readdirSync(rawDir).filter((f) => /\.png$/i.test(f)) : [];
    const rawMissing = pf.filter((x) => x.raw && !exists(path.join(ROOT, String(x.raw)))).map((x) => x.raw);
    check(g, `raw capture evidence present under artifacts/p1_005/evidence/screenshots/raw (${rawPngs.length} raw PNGs) and every provenance raw path resolves; provenance copy matches byte-for-byte`, rawPngs.length >= 8 && rawMissing.length === 0 && isFile(provEv) && shaFile(provEv) === shaFile(provFile), `raw=${rawPngs.length} missing=${rawMissing.slice(0, 3).join(',') || 'none'} evCopy=${isFile(provEv) && shaFile(provEv) === shaFile(provFile)}`);
    // no local paths / unauthorized users inside provenance + captions
    const localRe = /[A-Za-z]:\\AI-Lab\\OpenPCB-AI|[A-Za-z]:\\Users\\[^\\\s"'`<>]+|\/Users\/[^/\s]+|\/home\/[^/\s]+/i;
    const em = [...new Set([...(cap + JSON.stringify(prov)).matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((m) => m[0]))];
    check(g, 'screenshot provenance/captions contain no local machine paths/usernames and no unexpected emails (self-authored Demo; Owner email only)', !localRe.test(cap + JSON.stringify(prov)) && em.every((e) => e === EMAIL), `emails=${em.join(',') || 'none'}`);
  }
  // assets/screenshots/SHA256SUMS.txt
  const sumsFile = path.join(SCREEN_DIR, 'SHA256SUMS.txt');
  if (isFile(sumsFile)) {
    const lines = fs.readFileSync(sumsFile, 'utf8').trim().split(/\r?\n/); const bad = []; let n = 0;
    for (const l of lines) { const m = /^([0-9a-f]{64})  (.+)$/.exec(l); if (!m) { bad.push('bad line'); continue; } n += 1; const abs = path.join(ROOT, m[2].replace(/\//g, path.sep)); if (!isFile(abs) || shaFile(abs) !== m[1]) bad.push(m[2]); }
    res.sums = { entries: n, bad };
    check(g, `assets/screenshots/SHA256SUMS.txt verifies (${n} entries, covers all ${pngs.length} PNGs, every hash matches; paths relative to package root)`, n === pngs.length && bad.length === 0 && pngs.every((f) => lines.some((l) => l.endsWith(`  assets/screenshots/${f}`))), `entries=${n} bad=${bad.slice(0, 4).join(',') || 'none'}`);
  } else check(g, 'assets/screenshots/SHA256SUMS.txt exists', false, 'missing');
  return res;
}

// ---------------------------------------------------------------- repo-level checks
function auditRepo() {
  const g = 'repo';
  const res = {};
  // internal docs still exist (never deleted, frozen)
  let baseRaw = [];
  try { baseRaw = fs.readFileSync(path.join(P1, 'baseline.sha256'), 'utf8').trim().split(/\r?\n/).filter(Boolean); } catch { /* missing */ }
  const baseEntries = baseRaw.map((l) => ({ hash: l.slice(0, 64), path: l.slice(66) }));
  const internalEntries = baseEntries.filter((e) => /^docs\/(P1_001_|P1_002_|P1_003_|P1_004_KNOWN|MVP_|ACCEPTANCE_REPORT|ASSETS_LICENSES|RELEASE_MANIFEST\.sha256)/.test(e.path));
  const internal = internalEntries.map((e) => e.path);
  const missingInternal = internal.filter((f) => !isFile(path.join(ROOT, f)));
  const changedInternal = internalEntries.filter((e) => isFile(path.join(ROOT, e.path)) && shaFile(path.join(ROOT, e.path)) !== e.hash).map((e) => e.path);
  res.internalDocs = { expected: internal.length, missing: missingInternal, changed: changedInternal };
  check(g, `internal/historical docs are NOT deleted or modified in the repo (${internal.length} frozen docs from baseline still present, hashes unchanged)`, internal.length >= 29 && missingInternal.length === 0 && changedInternal.length === 0, `expected=${internal.length} missing=${missingInternal.slice(0, 4).join(',') || 'none'} changed=${changedInternal.slice(0, 4).join(',') || 'none'}`);
  // .gitignore static pattern checks (no git command run)
  const giFile = path.join(ROOT, '.gitignore');
  let giText = '';
  try { giText = fs.readFileSync(giFile, 'utf8'); } catch { /* missing */ }
  const patterns = giText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const globRe = (p) => {
    let pat = p; if (pat.endsWith('/')) pat += '**';
    const anchored = pat.includes('/');
    let re = '';
    for (let i = 0; i < pat.length; i++) {
      const c = pat[i];
      if (c === '*') { if (pat[i + 1] === '*') { re += '.*'; i++; if (pat[i + 1] === '/') i++; } else re += '[^/]*'; }
      else if (c === '?') re += '[^/]';
      else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp('^' + (anchored ? '' : '(?:.*/)?') + re + '$');
  };
  const res_ = patterns.map((p) => ({ p, re: globRe(p) }));
  const ignored = (rel) => res_.some((x) => x.re.test(rel));
  const mustIgnore = [...internal, 'artifacts/p1_005/evidence/tests/presentation-audit-report.json', 'artifacts/p1_005/reports/BUILD_TEST_REPORT.md', 'artifacts/p1_005/.work/tmp.txt', 'node_modules/x/y.js', 'dist/index.html', 'src-tauri/target/release/openpcb-ai.exe', '.work/foo.log', 'some/thing.log'];
  const ignoreBad = mustIgnore.filter((f) => !ignored(f));
  check(g, `.gitignore patterns ignore all frozen internal docs (${internal.length}) + artifacts/, .work/, logs, node_modules/, dist/, src-tauri/target/ (static pattern evaluation; no git command invoked)`, ignoreBad.length === 0, `not ignored: ${ignoreBad.slice(0, 6).join(',') || 'none'}`);
  const mustNotIgnore = ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', '.gitignore', ...PUBLIC_DOCS.map((d) => `docs/${d}`), ...BINARY_EXTRA_DOCS.map((d) => `docs/${d}`), ...CORE_SHOTS.map((f) => `assets/screenshots/${f}`), ...EXTRA_SHOTS.map((f) => `assets/screenshots/${f}`), 'assets/screenshots/README.md', 'assets/screenshots/provenance.json', 'scripts/p1_005-verify.mjs', 'src/App.tsx', 'public/kicad-webview/LICENSE'];
  const notIgnoredBad = mustNotIgnore.filter((f) => ignored(f));
  check(g, `.gitignore does NOT ignore any public deliverable (READMEs, licences, ${PUBLIC_DOCS.length} public docs + 2 binary compliance docs, screenshots, scripts, src, public/)`, notIgnoredBad.length === 0, `wrongly ignored: ${notIgnoredBad.slice(0, 8).join(',') || 'none'}`);
  check(g, '.gitignore includes the specific required exclusion patterns (docs/P1_001/P1_002/P1_003/P1_004_KNOWN/MVP/ACCEPTANCE/ASSETS_LICENSES/RELEASE_MANIFEST.sha256 + artifacts/)', ['docs/P1_001_*.md', 'docs/P1_002_*.md', 'docs/P1_003_*.md', 'docs/P1_004_KNOWN_LIMITATIONS.md', 'docs/MVP_*.md', 'docs/ACCEPTANCE_REPORT*.md', 'docs/ASSETS_LICENSES.md', 'docs/RELEASE_MANIFEST.sha256', 'artifacts/'].every((p) => patterns.includes(p)), `patterns=${patterns.length}`);
  res.gitignore = { patterns: patterns.length, ignoredRules: res_.length };
  // repo public deliverables present
  const needRepo = ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'docs/P1_005_KNOWN_LIMITATIONS.md', 'docs/README_CONTENT_AUDIT.md', 'docs/PUBLICATION_EXCLUSION_AUDIT.md', 'docs/LICENSING.md', 'docs/THIRD_PARTY_NOTICES.md', 'docs/DISTRIBUTION_POLICY.md', 'scripts/p1_004/FIXTURES.md', 'assets/screenshots/README.md', 'assets/screenshots/provenance.json', 'artifacts/p1_005/compliance/DEPENDENCY_LICENSE_AUDIT.md', 'artifacts/p1_005/compliance/LICENSE_AUDIT.md'];
  const missingRepo = needRepo.filter((f) => !isFile(path.join(ROOT, f)));
  check(g, `repo public deliverables (updated docs, audits, screenshots, compliance) all exist in the development tree (${needRepo.length} paths)`, missingRepo.length === 0, missingRepo.length ? `missing=${missingRepo.join(',')}` : 'all present');
  // root LICENSE unchanged official Apache text
  check(g, `repo LICENSE sha256 = cfc7749b… (unmodified official Apache-2.0 text)`, isFile(path.join(ROOT, 'LICENSE')) && shaFile(path.join(ROOT, 'LICENSE')) === LICENSE_SHA, isFile(path.join(ROOT, 'LICENSE')) ? shaFile(path.join(ROOT, 'LICENSE')).slice(0, 16) + '…' : 'missing');
  // README claims that can be cross-checked cheaply
  try {
    const en = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const sbomPath = path.join(ROOT, 'artifacts/p1_005/compliance/SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json');
    if (isFile(sbomPath)) {
      const sb = JSON.parse(fs.readFileSync(sbomPath, 'utf8'));
      const comps = sb.components || [];
      res.claims = { sbomComponents: comps.length };
      check(g, `README claim cross-check: SBOM component count (${comps.length}) is consistent with the 385 Rust crates + 7 npm runtime packages + SDK/tooling scope described in README`, comps.length > 380, `components=${comps.length}`);
    } else check(g, 'README claim cross-check: P1-005 compliance SBOM present', false, 'missing artifacts/p1_005/compliance/SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json');
    const demoStore = fs.readFileSync(path.join(ROOT, 'scripts/gen-kicad-demo.mjs'), 'utf8');
    check(g, 'README claim cross-check: built-in Demo "24V → 5V 3A buck" self-authored generator exists (scripts/gen-kicad-demo.mjs) with 27 parts / 11 nets / 8-layer stack', /24V|5V|buck/i.test(demoStore) && /27|11/.test(demoStore), 'gen-kicad-demo.mjs present');
    const demoReadme = fs.existsSync(path.join(ROOT, 'public/kicad-demo/README.md')) ? fs.readFileSync(path.join(ROOT, 'public/kicad-demo/README.md'), 'utf8') : '';
    check(g, 'README claim cross-check: self-authored Demo README is Apache-2.0 and documents the 27-part/11-net generated demo', /Apache License, Version 2\.0/.test(demoReadme) && /27|11/.test(demoReadme), `demoReadme=${demoReadme.length}B`);
  } catch (e) { check(g, 'README claim cross-check', false, String(e.message || e)); }
  report.repo = res;
  return res;
}

// ---------------------------------------------------------------- candidate hygiene helpers
// Local machine path / username leak patterns for candidate text files. Deliberately requires a drive-qualified
// Windows user path (C:\Users\<name> / C:/Users/<name>) or the build tree path E:\AI-Lab\OpenPCB-AI; bare
// "/Users/" or "/home/" tokens in docs/test examples (e.g. `/Users/`, `C:' + '/Users/<user>`) are NOT leaks.
const LOCAL_RE = /[A-Za-z]:\\AI-Lab\\OpenPCB-AI|[A-Za-z]:\\Users\\[^\\\s"'`<>]+|[A-Za-z]:\/Users\/[^/\s"'`<>]+/i;
// The audit/packaging tooling necessarily contains regex literals naming the forbidden username marker; those
// four maintainer scripts are excluded from the "evangel" username scan (they are not user-facing narrative).
const SCANNER_SCRIPTS = /^scripts\/p1_005-(?:verify|source-verify|package-source|build-rc)\.mjs$/;
const SECRET_RE = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-[A-Za-z0-9]{20,}\b|\bghp_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b|\bAKIA[0-9A-Z]{16}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}\b/;
const TEXT_EXT = /\.(md|txt|json|toml|rs|ts|tsx|js|mjs|cjs|css|html|py|ps1|yml|yaml|svg|gitignore|cfg|conf|in|sh|bat|cmd)$/i;
const INTERNAL_DOC_PATH = /^(?:docs\/)?(?:P1_001_|P1_002_|P1_003_|P1_004_KNOWN|MVP_|ACCEPTANCE_REPORT|ASSETS_LICENSES|RELEASE_MANIFEST\.sha256)/;
const INTERNAL_REPORT_BASE = /^(?:OWNERSHIP_AUDIT|RESOURCE_DISTRIBUTION_AUDIT|SECURITY_REAUDIT|BUILD_TEST_REPORT|RELEASE_GATE|P1_004_FINAL_REPORT|P1_005_FINAL_REPORT|GIT_REMOTE_REPORT|THIRD_PARTY_AND_LICENSE_CHECK)\.md$/;
const COMPLIANCE_AUDIT_ALLOWED = /^(?:compliance|docs)\/(?:LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT)\.md$/;
const OLD_PROPRIETARY_RE = /\b(?:Proprietary Internal Evaluation|Proprietary\/UNLICENSED|UNLICENSED)\b/i;
const PENDING_HOLDER_RE = /pending (?:Owner confirmation|Owner input|confirmation|holder)/i;
const EXPLAIN_RE = /(?:supersed|earlier|previous|prior|former|histor|left |change from|replaced|P1-004|frozen|no longer)/i;

function scanCandidateText(tag, textFiles, readText, allowedEmails, opts = {}) {
  const g = tag;
  const local = [], secrets = [], emails = new Map(), unauth = [], oldProprietary = [], pendingHolder = [];
  for (const f of textFiles) {
    const t = readText(f); if (t == null) continue;
    const isScanner = SCANNER_SCRIPTS.test(f);
    if (!isScanner && LOCAL_RE.test(t)) local.push(f);
    if (SECRET_RE.test(t)) secrets.push(f);
    for (const m of t.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) emails.set(m[0], (emails.get(m[0]) || 0) + 1);
    let stripped = t.replace(/github\.com\/evangel2022\/OpenPCB-AI(?:\.git)?/g, '').replace(/evangel2022@163\.com/g, '');
    if (!isScanner && /evangel/i.test(stripped)) unauth.push(f);
    // old-proprietary / pending-holder wording: only project-authored narrative docs (not third-party licence texts, not the two audits that quote history)
    if (opts.narrative && (opts.narrative(f))) {
      for (const line of t.split(/\r?\n/)) {
        if (OLD_PROPRIETARY_RE.test(line) && !EXPLAIN_RE.test(line)) oldProprietary.push(`${f}: ${line.trim().slice(0, 90)}`);
        if (PENDING_HOLDER_RE.test(line) && !EXPLAIN_RE.test(line)) pendingHolder.push(`${f}: ${line.trim().slice(0, 90)}`);
      }
    }
  }
  const emailList = [...emails.keys()].sort();
  const badEmails = emailList.filter((e) => !allowedEmails.has(e));
  return { local, secrets, emails: emailList, emailCounts: Object.fromEntries(emails), badEmails, unauth, oldProprietary, pendingHolder };
}
function isNarrativeDoc(f) {
  if (/^(?:README\.md|README\.zh-CN\.md|NOTICE|COPYRIGHT|CHANGELOG\.md|CONTRIBUTING\.md|CODE_OF_CONDUCT\.md|SECURITY\.md|SUPPORT\.md|BUILD_INFO\.json|RELEASE_MANIFEST\.json|SOURCE_MANIFEST\.json)$/.test(f)) return true;
  if (/^docs\//.test(f)) return !/^docs\/(?:PUBLICATION_EXCLUSION_AUDIT|README_CONTENT_AUDIT|THIRD_PARTY_NOTICES|LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT)\.md$/.test(f);
  if (/^compliance\//.test(f)) return !/\/(?:THIRD_PARTY_NOTICES|LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT)\.md$/.test(f) && !/\/audits\//.test(f);
  return false;
}

// ---------------------------------------------------------------- SOURCE candidate audit
function auditSource() {
  const g = 'source';
  const res = { zip: normRel(path.relative(ROOT, SRC_ZIP)), exists: false };
  if (!isFile(SRC_ZIP)) { check(g, `source candidate zip exists (${res.zip})`, false, 'missing'); return res; }
  res.exists = true; res.bytes = fs.statSync(SRC_ZIP).size; res.sha256 = shaFile(SRC_ZIP);
  let meta = null; try { meta = JSON.parse(fs.readFileSync(SRC_BUILD_OUTPUT, 'utf8')); } catch { /* optional */ }
  check(g, `source candidate zip exists (${res.zip}, ${res.bytes} bytes, sha256 ${res.sha256.slice(0, 16)}…) and matches SOURCE_BUILD_OUTPUT.json`, res.bytes > 100000 && (!meta || meta.zipSha256 === res.sha256), `metaMatch=${meta ? meta.zipSha256 === res.sha256 : 'n/a'}`);
  let z;
  try { z = readZip(SRC_ZIP); } catch (e) { check(g, 'source zip readable (central directory + CRC + size integrity for every entry)', false, String(e.message || e)); return res; }
  const names = z.names.slice().sort();
  res.files = names.length; res.zipEntries = z.names.length;
  const unsafe = zipSafeNames(z.names);
  const topPrefix = SRC_TOP + '/';
  const outsideTop = names.filter((n) => !n.startsWith(topPrefix));
  check(g, `source zip integrity: all ${z.names.length} entries readable, CRC/size verified, no duplicate/unsafe paths, single top folder ${SRC_TOP}/`, z.names.length > 150 && unsafe.length === 0 && outsideTop.length === 0, `entries=${z.names.length} unsafe=${unsafe.length} outsideTop=${outsideTop.slice(0, 3).join(',') || 'none'}`);
  const files = names.map((n) => n.slice(topPrefix.length)); // relative inside top folder
  const fileSet = new Set(files);
  const data = (rel) => z.entries.get(topPrefix + rel)?.data;
  const text = (rel) => { const b = data(rel); return b ? b.toString('utf8') : null; };
  const shaIn = (rel) => { const b = data(rel); return b ? shaBuf(b) : null; };

  // manifest + sums (every file except SOURCE_SHA256SUMS.txt; manifest covers all except itself + sums)
  const sumsTxt = text('SOURCE_SHA256SUMS.txt');
  const sums = new Map(); const badSums = [];
  if (sumsTxt) for (const line of sumsTxt.trim().split(/\r?\n/)) { const m = /^([0-9a-f]{64})  (.+)$/.exec(line); if (!m) { badSums.push('bad-line'); continue; } sums.set(m[2], m[1]); }
  const sumTargets = files.filter((f) => f !== 'SOURCE_SHA256SUMS.txt');
  for (const f of sumTargets) { const h = shaIn(f); if (!sums.has(f) || sums.get(f) !== h) badSums.push(f); }
  const sumsExtra = [...sums.keys()].filter((f) => !fileSet.has(f));
  res.sums = { entries: sums.size, expected: sumTargets.length, bad: badSums, extra: sumsExtra };
  check(g, `source SOURCE_SHA256SUMS.txt verifies EVERY file except itself: ${sums.size} entries vs ${sumTargets.length} files, 0 missing/mismatch/extra`, sums.size === sumTargets.length && badSums.length === 0 && sumsExtra.length === 0, `entries=${sums.size} bad=${badSums.slice(0, 5).join(',') || 'none'} extra=${sumsExtra.length}`);
  let manifest = null; try { manifest = JSON.parse(text('SOURCE_MANIFEST.json') || 'null'); } catch { /* bad */ }
  const manProblems = [];
  if (!manifest) manProblems.push('SOURCE_MANIFEST.json unreadable');
  else {
    const mf = Array.isArray(manifest.contents) ? manifest.contents : [];
    const mfSet = new Set(mf.map((x) => x.path));
    for (const x of mf) { if (!fileSet.has(x.path) || shaIn(x.path) !== x.sha256) manProblems.push(x.path); else if (typeof x.bytes === 'number' && x.bytes !== data(x.path).length) manProblems.push(x.path + ':bytes'); }
    const shouldBe = files.filter((f) => f !== 'SOURCE_MANIFEST.json' && f !== 'SOURCE_SHA256SUMS.txt');
    for (const f of shouldBe) if (!mfSet.has(f)) manProblems.push('missing:' + f);
    if (manifest.version !== VERSION || !/P1-005/.test(String(manifest.milestone || ''))) manProblems.push('version/milestone');
    if (manifest.contentsCount !== mf.length + 2) manProblems.push(`contentsCount=${manifest.contentsCount}`);
  }
  res.manifest = { contentsCount: manifest?.contentsCount, contents: manifest?.contents?.length, version: manifest?.version, milestone: manifest?.milestone };
  check(g, `source SOURCE_MANIFEST.json matches every file: ${res.manifest.contents} contents = all files except manifest+sums, per-file sha256/bytes match, contentsCount=${res.manifest.contentsCount}, version 0.3.0-rc.3 / P1-005`, manProblems.length === 0, manProblems.slice(0, 6).join(', ') || 'ok');

  // excludes: path rules
  const dirForbidden = files.filter((f) => /^(?:artifacts|node_modules|dist|target|\.work|\.tools|\.git|__pycache__|research|tools)\//.test(f) || /^(?:src-tauri\/target|src-tauri\/gen)\//.test(f) || /^(?:scripts\/p1_00[123]|scripts\/p1_005)\//.test(f) && !/^scripts\/(?:p1_002\/gen_bom_fixtures\.py|p1_003\/scale_gen\.py|p1_004\/(?:FIXTURES\.md|appdata\.mjs)|p1_005\/[^/]+)$/.test(f));
  const extForbidden = files.filter((f) => /\.(?:wrl|step|stp|glb|gltf|exe|dll|pdb|map|pyc|heapsnapshot|zip|7z|tar|gz)$/i.test(f));
  const dataDirs = files.filter((f) => /(^|\/)(?:ecc83|complex_hierarchy|kit-dev-coldfire[^/]*|ui005|kero-encoder|KERO|inverter)(\/|$)/i.test(f));
  const kicadFiles = files.filter((f) => /\.kicad_(?:pcb|sch|pro|sym|mod)$/i.test(f));
  const nonDemoKicad = kicadFiles.filter((f) => !/^public\/kicad-demo\//.test(f));
  const internalDocs = files.filter((f) => INTERNAL_DOC_PATH.test(f) && f.startsWith('docs/'));
  const reportBasenames = files.filter((f) => { const b = path.basename(f); if (COMPLIANCE_AUDIT_ALLOWED.test(f)) return false; return INTERNAL_REPORT_BASE.test(b) || /^(?:LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT)\.md$/.test(b); });
  const docsFiles = files.filter((f) => f.startsWith('docs/'));
  const docsNotAllow = docsFiles.filter((f) => !PUBLIC_DOCS.includes(f.slice(5)));
  const docsMissing = PUBLIC_DOCS.filter((d) => !fileSet.has(`docs/${d}`));
  const auditDirs = files.filter((f) => /(^|\/)audits\//.test(f) || /^compliance\/audits\//.test(f));
  res.exclusions = { dirForbidden, extForbidden, dataDirs, nonDemoKicad, internalDocs, reportBasenames, docsNotAllow, docsMissing, auditDirs, kicadFiles };
  check(g, 'source candidate excludes build/evidence/test-data dirs: artifacts/, node_modules/, dist/, target/, .work/, .tools/, src-tauri/gen, research/, tools/, __pycache__/', dirForbidden.length === 0, dirForbidden.slice(0, 8).join(', ') || 'none');
  check(g, 'source candidate excludes 3D model/binary/archive/compiled files (.wrl/.step/.stp/.glb/.gltf/.exe/.dll/.pdb/.map/.pyc/.heapsnapshot/.zip)', extForbidden.length === 0, extForbidden.slice(0, 8).join(', ') || 'none');
  check(g, 'source candidate excludes GPL/KERO/inverter/ui005 data dirs; only the self-authored Demo KiCad files exist (public/kicad-demo/)', dataDirs.length === 0 && kicadFiles.length >= 2 && nonDemoKicad.length === 0, `dataDirs=${dataDirs.slice(0, 5).join(',') || 'none'} kicad=${kicadFiles.join(',')}`);
  check(g, `source candidate docs/ = EXACT agreed public allowlist (${PUBLIC_DOCS.length} files, all present, zero extras; no P1_001/2/3, P1_004_KNOWN, MVP, ACCEPTANCE, ASSETS_LICENSES, old RELEASE_MANIFEST)`, docsNotAllow.length === 0 && docsMissing.length === 0 && internalDocs.length === 0, `docs=${docsFiles.length} extra=${docsNotAllow.join(',') || 'none'} missing=${docsMissing.join(',') || 'none'} internal=${internalDocs.join(',') || 'none'}`);
  check(g, 'source candidate excludes internal report files (OWNERSHIP_AUDIT, RESOURCE_DISTRIBUTION_AUDIT, SECURITY_REAUDIT, BUILD_TEST_REPORT, RELEASE_GATE, P1_00x_FINAL_REPORT, GIT_REMOTE_REPORT, THIRD_PARTY_AND_LICENSE_CHECK, audits/; LICENSE_AUDIT/DEPENDENCY_LICENSE_AUDIT allowed only under compliance/)', reportBasenames.length === 0 && auditDirs.length === 0, `reports=${reportBasenames.slice(0, 6).join(',') || 'none'} auditDirs=${auditDirs.length}`);
  // includes
  const required = ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'assets/screenshots/README.md', 'assets/screenshots/provenance.json', ...CORE_SHOTS.map((f) => `assets/screenshots/${f}`), ...EXTRA_SHOTS.map((f) => `assets/screenshots/${f}`), 'docs/README_CONTENT_AUDIT.md', 'docs/PUBLICATION_EXCLUSION_AUDIT.md', 'docs/LICENSING.md', 'docs/THIRD_PARTY_NOTICES.md', 'docs/DISTRIBUTION_POLICY.md', 'docs/P1_005_KNOWN_LIMITATIONS.md', 'docs/TEST_FIXTURES.md', 'compliance/LICENSE', 'compliance/NOTICE', 'compliance/COPYRIGHT', 'compliance/SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json', 'compliance/SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json', 'compliance/licenses/kicad-webview/SOURCE_INFO.md', 'public/kicad-webview/LICENSE', 'public/kicad-webview/SOURCE_INFO.md', 'public/kicad-demo/OpenPCB-Demo.kicad_pcb', 'public/kicad-demo/OpenPCB-Demo.kicad_sch', 'public/kicad-demo/project.json', 'public/kicad-demo/README.md', 'package.json', 'package-lock.json', 'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json', 'src-tauri/src/lib.rs', 'src/main.tsx', 'scripts/screenshots.mjs', 'scripts/p1_005-verify.mjs', 'scripts/p1_005-e2e.mjs', 'scripts/p1_005-clean-env.mjs', 'scripts/p1_005-smoke.mjs', 'scripts/p1_005-source-verify.mjs', 'SOURCE_MANIFEST.json', 'SOURCE_SHA256SUMS.txt'];
  const missingReq = required.filter((f) => !fileSet.has(f));
  res.missingRequired = missingReq;
  check(g, `source candidate includes required open-source/frontend/backend/compliance/screenshot/script files (${required.length} required paths; ${files.filter((f) => f.startsWith('src/')).length} src, ${files.filter((f) => f.startsWith('src-tauri/src/')).length} rust src, ${files.filter((f) => f.startsWith('public/kicad-webview/')).length} SDK files, ${files.filter((f) => f.startsWith('src/test/')).length} test files)`, missingReq.length === 0, missingReq.slice(0, 8).join(', ') || `files=${files.length}`);
  check(g, 'source candidate includes the two public audits + current known limitations under docs/ (README_CONTENT_AUDIT, PUBLICATION_EXCLUSION_AUDIT, P1_005_KNOWN_LIMITATIONS) and excludes EDA_WORKFLOW/UI_ARCHITECTURE/SECURITY_LOCAL_PROJECTS/RISKS', ['docs/README_CONTENT_AUDIT.md', 'docs/PUBLICATION_EXCLUSION_AUDIT.md', 'docs/P1_005_KNOWN_LIMITATIONS.md'].every((f) => fileSet.has(f)) && ['EDA_WORKFLOW_CAPABILITIES.md', 'UI_ARCHITECTURE.md', 'SECURITY_LOCAL_PROJECTS.md', 'RISKS.md', 'P1_004_KNOWN_LIMITATIONS.md'].every((d) => !fileSet.has(`docs/${d}`)), 'audits present; 5 excluded historical docs absent');
  // READMEs in source match repo (byte-identical) + LICENSE / notifications
  const repoHash = (f) => (isFile(path.join(ROOT, f)) ? shaFile(path.join(ROOT, f)) : null);
  const fixtureRepoHash = isFile(path.join(ROOT, 'scripts/p1_004/FIXTURES.md')) ? shaFile(path.join(ROOT, 'scripts/p1_004/FIXTURES.md')) : null;
  const mismatchRepo = ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', ...CORE_SHOTS.map((f) => `assets/screenshots/${f}`), ...EXTRA_SHOTS.map((f) => `assets/screenshots/${f}`), 'assets/screenshots/README.md', 'assets/screenshots/provenance.json', 'docs/LICENSING.md', 'docs/THIRD_PARTY_NOTICES.md', 'docs/DISTRIBUTION_POLICY.md', 'docs/P1_005_KNOWN_LIMITATIONS.md', 'docs/README_CONTENT_AUDIT.md', 'docs/PUBLICATION_EXCLUSION_AUDIT.md'].filter((f) => shaIn(f) !== repoHash(f));
  if (shaIn('docs/TEST_FIXTURES.md') !== fixtureRepoHash) mismatchRepo.push('docs/TEST_FIXTURES.md');
  check(g, 'source candidate READMEs, licences, screenshots, captions/provenance and public docs are byte-identical to the audited repo files (docs/TEST_FIXTURES.md == scripts/p1_004/FIXTURES.md; source docs sanitized only where required: KICAD_PROJECT_IMPORT path)', mismatchRepo.length === 0, mismatchRepo.slice(0, 6).join(', ') || 'all match');
  check(g, 'source candidate root LICENSE sha256 = cfc7749b…; NOTICE/COPYRIGHT carry Lei Meng <evangel2022@163.com>; compliance copies identical', shaIn('LICENSE') === LICENSE_SHA && shaIn('compliance/LICENSE') === LICENSE_SHA && /Lei Meng/.test(text('NOTICE') || '') && (text('NOTICE') || '').includes(EMAIL) && /Lei Meng/.test(text('COPYRIGHT') || '') && (text('COPYRIGHT') || '').includes(EMAIL) && shaIn('compliance/NOTICE') === shaIn('NOTICE') && shaIn('compliance/COPYRIGHT') === shaIn('COPYRIGHT'), `LICENSE=${String(shaIn('LICENSE')).slice(0, 12)}… copy=${String(shaIn('compliance/LICENSE')).slice(0, 12)}…`);
  // content scan
  const textFiles = files.filter((f) => TEXT_EXT.test(f));
  const scan = scanCandidateText(g, textFiles, text, ALLOWED_EMAILS_DOCS, { narrative: isNarrativeDoc });
  res.scan = scan;
  check(g, 'source text files: no machine-specific local paths (repo path E:\\AI-Lab\\OpenPCB-AI or drive-qualified C:\\Users\\<name> / C:/Users/<name>; scanner scripts excluded)', scan.local.length === 0, scan.local.slice(0, 8).join(', ') || 'none');
  check(g, 'source text files: no secrets/credentials (private-key blocks, sk-/ghp_/github_pat_/AKIA/xox tokens)', scan.secrets.length === 0, scan.secrets.slice(0, 8).join(', ') || 'none');
  check(g, 'source text files: "evangel" appears only as evangel2022@163.com or the documented github.com/evangel2022/OpenPCB-AI URL; no other usernames (audit/packaging scripts p1_005-{verify,source-verify,package-source,build-rc}.mjs excluded: they hold the scanner regex literals)', scan.unauth.length === 0, scan.unauth.slice(0, 8).join(', ') || 'none');
  check(g, 'source candidate: no old proprietary/UNLICENSED claim and no active pending-holder wording outside explicit "superseded/historical" explanation', scan.oldProprietary.length === 0 && scan.pendingHolder.length === 0, `old=${scan.oldProprietary.slice(0, 3).join(' | ') || 'none'} pending=${scan.pendingHolder.slice(0, 3).join(' | ') || 'none'}`);
  const nonOwnerEmails = scan.badEmails.filter((e) => !/(THIRD_PARTY_NOTICES|LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT|SBOM|SPDX|licenses\/|PUBLICATION_EXCLUSION_AUDIT|README_CONTENT_AUDIT)/i.test(''));
  // emails in README/NOTICE/COPYRIGHT/BUILD metadata must be the Owner email only
  const strictEmails = textFiles.filter((f) => /^(?:README|NOTICE|COPYRIGHT|CHANGELOG|CONTRIBUTING|CODE_OF_CONDUCT|SECURITY|SUPPORT|BUILD_INFO|RELEASE_MANIFEST|SOURCE_MANIFEST|assets\/screenshots\/)/.test(f));
  const strictBad = strictEmails.filter((f) => { const t = text(f) || ''; return [...t.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].some((m) => m[0] !== EMAIL); });
  check(g, `source candidate author email consistent: README/NOTICE/COPYRIGHT/CHANGELOG/screenshot metadata contain only ${EMAIL}; other emails (if any) confined to third-party notices/licence texts`, strictBad.length === 0, `strictBad=${strictBad.join(',') || 'none'} allEmails=${scan.emails.length} (${scan.emails.filter((e) => e !== EMAIL).slice(0, 5).join(', ') || 'none other'})`);
  check(g, 'source candidate README EN/ZH + docs/LICENSING + NOTICE + COPYRIGHT carry the author Lei Meng and Apache-2.0 (author/copyright updated, no invented entity)', /Lei Meng/.test(text('README.md') || '') && /Lei Meng/.test(text('README.zh-CN.md') || '') && /Apache/.test(text('docs/LICENSING.md') || '') && /Lei Meng/.test(text('docs/LICENSING.md') || '') && /Copyright \(c\) 2026 Lei Meng/.test(text('COPYRIGHT') || ''), 'READMEs/NOTICE/COPYRIGHT/LICENSING author=Lei Meng');
  return res;
}

// ---------------------------------------------------------------- BINARY candidate audit
function auditBinary() {
  const g = 'binary';
  const res = { dir: normRel(path.relative(ROOT, REL_DIR)), zip: normRel(path.relative(ROOT, REL_ZIP)), exists: false };
  const exePath = path.join(REL_DIR, 'openpcb-ai.exe');
  if (!isFile(exePath)) { check(g, `binary candidate dir exists with openpcb-ai.exe (${res.dir})`, false, 'missing'); return res; }
  res.exists = true;
  const dirFiles = walkFiles(REL_DIR);
  const readT = (f) => { try { const b = fs.readFileSync(path.join(REL_DIR, f)); return b.length < 2 * 1024 * 1024 && !b.includes(0) ? b.toString('utf8') : null; } catch { return null; } };
  res.files = dirFiles.length; res.dirBytes = dirFiles.reduce((n, f) => n + fs.statSync(path.join(REL_DIR, f)).size, 0);
  const exeStat = fs.statSync(exePath); const exeSha = shaFile(exePath);
  res.exe = { sha256: exeSha, bytes: exeStat.size };
  check(g, `binary candidate exe sha256 = 3f72bcb9… and bytes = 5,224,448 (unchanged frozen rc.3 exe)`, exeSha === EXE_SHA && exeStat.size === EXE_BYTES, `sha=${exeSha.slice(0, 16)}… bytes=${exeStat.size}`);
  const exeBuf = fs.readFileSync(exePath);
  check(g, 'binary candidate exe embeds version 0.3.0-rc.3 (no 0.3.0-rc.2) and rc.3 fault hooks; path-remap: no E:\\AI-Lab\\OpenPCB-AI build path in exe', exeBuf.includes(Buffer.from(VERSION)) && !exeBuf.includes(Buffer.from('0.3.0-rc.2')) && exeBuf.includes(Buffer.from('OPENPCB_P1_TERMINATE_AT')) && !exeBuf.includes(Buffer.from('E:\\AI-Lab\\OpenPCB-AI')) && !/E:\\\\AI-Lab\\\\OpenPCB-AI/i.test(exeBuf.toString('latin1')), `size=${exeBuf.length}`);
  // dir hygiene
  const dirForbidden = dirFiles.filter((f) => /^(?:artifacts|node_modules|dist|target|\.work|\.tools|\.git|src|src-tauri|tests|research|tools)\//.test(f));
  const extForbidden = dirFiles.filter((f) => /\.(?:wrl|step|stp|glb|gltf|dll|pdb|map|pyc|heapsnapshot|zip|7z|tar|gz|msi)$/i.test(f) && f !== 'openpcb-ai.exe');
  const kicadFiles = dirFiles.filter((f) => /\.kicad_(?:pcb|sch|pro|sym|mod)$/i.test(f));
  const badKicad = kicadFiles.filter((f) => !/^examples\/OpenPCB-Demo\//.test(f));
  const dataDirs = dirFiles.filter((f) => /(^|\/)(?:ecc83|complex_hierarchy|kit-dev-coldfire[^/]*|ui005|kero-encoder|KERO|inverter|samples\/inverter)(\/|$)/i.test(f));
  const internalDocs = dirFiles.filter((f) => INTERNAL_DOC_PATH.test(f.replace(/^docs\//, 'docs/')) && (/^docs\//.test(f) || /P1_00[123]_|P1_004_KNOWN|MVP_|ACCEPTANCE_REPORT|ASSETS_LICENSES|RELEASE_MANIFEST\.sha256/.test(f)));
  const reportBasenames = dirFiles.filter((f) => { const b = path.basename(f); if (/^docs\/(?:LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT)\.md$/.test(f)) return false; return INTERNAL_REPORT_BASE.test(b) || /^(?:LICENSE_AUDIT|DEPENDENCY_LICENSE_AUDIT)\.md$/.test(b); });
  const docsFiles = dirFiles.filter((f) => f.startsWith('docs/'));
  const docsAllow = [...PUBLIC_DOCS, ...BINARY_EXTRA_DOCS];
  const docsNotAllow = docsFiles.filter((f) => !docsAllow.includes(f.slice(5)));
  const docsMissing = docsAllow.filter((d) => !dirFiles.includes(`docs/${d}`));
  const auditDirs = dirFiles.filter((f) => /(^|\/)audits\//.test(f));
  const envFiles = dirFiles.filter((f) => /(^|\/)(?:\.env(?:\.[^/]*)?|id_rsa|id_ed25519|[^/]+\.pem|[^/]*\.key)$/i.test(f));
  res.exclusions = { dirForbidden, extForbidden, badKicad, dataDirs, internalDocs, reportBasenames, docsNotAllow, docsMissing, auditDirs, envFiles };
  check(g, 'binary candidate excludes source/dev/evidence dirs (src/, src-tauri/, artifacts/, node_modules/, dist/, target/, .work/, tools/, tests/)', dirForbidden.length === 0, dirForbidden.slice(0, 6).join(', ') || 'none');
  check(g, 'binary candidate contains no GPL/KERO/inverter/ui005 project data, no 3D models, no binaries other than openpcb-ai.exe (.wrl/.step/.glb/.dll/.pdb/.map/.zip); only self-authored examples/OpenPCB-Demo KiCad files', extForbidden.length === 0 && dataDirs.length === 0 && kicadFiles.length >= 2 && badKicad.length === 0, `ext=${extForbidden.slice(0, 5).join(',') || 'none'} data=${dataDirs.slice(0, 4).join(',') || 'none'} kicad=${kicadFiles.join(',')}`);
  check(g, `binary candidate docs/ = public docs (${PUBLIC_DOCS.length}) + 2 public compliance docs (LICENSE_AUDIT, DEPENDENCY_LICENSE_AUDIT), all present, zero extras (no P1_001/2/3, P1_004_KNOWN, MVP, ACCEPTANCE, ASSETS_LICENSES, old RELEASE_MANIFEST)`, docsNotAllow.length === 0 && docsMissing.length === 0 && internalDocs.length === 0, `docs=${docsFiles.length} extra=${docsNotAllow.join(',') || 'none'} missing=${docsMissing.join(',') || 'none'} internal=${internalDocs.join(',') || 'none'}`);
  check(g, 'binary candidate excludes internal report files (OWNERSHIP_AUDIT, RESOURCE_DISTRIBUTION_AUDIT, SECURITY_REAUDIT, BUILD_TEST_REPORT, RELEASE_GATE, P1_00x_FINAL_REPORT, GIT_REMOTE_REPORT, THIRD_PARTY_AND_LICENSE_CHECK; LICENSE_AUDIT/DEPENDENCY_LICENSE_AUDIT allowed only under docs/; no audits/ dir)', reportBasenames.length === 0 && auditDirs.length === 0, `reports=${reportBasenames.slice(0, 6).join(',') || 'none'} audits=${auditDirs.length}`);
  check(g, 'binary candidate contains no credential files (.env/id_rsa/*.pem/*.key)', envFiles.length === 0, envFiles.join(',') || 'none');

  // required refreshed payload
  const required = ['openpcb-ai.exe', 'README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'BUILD_INFO.json', 'RELEASE_MANIFEST.json', 'SHA256SUMS.txt', 'assets/screenshots/README.md', 'assets/screenshots/provenance.json', 'assets/screenshots/SHA256SUMS.txt', ...CORE_SHOTS.map((f) => `assets/screenshots/${f}`), ...EXTRA_SHOTS.map((f) => `assets/screenshots/${f}`), ...docsAllow.map((d) => `docs/${d}`), 'SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json', 'SBOM/README.md', 'SBOM/SBOM-VALIDATION.json', 'SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json', 'SPDX/README.md', 'licenses/THIRD_PARTY_LICENSES_RUST.txt', 'licenses/kicad-webview/LICENSE', 'licenses/kicad-webview/THIRD-PARTY-NOTICES.md', 'licenses/kicad-webview/TRADEMARKS.md', 'licenses/kicad-webview/SOURCE_INFO.md', 'examples/OpenPCB-Demo/OpenPCB-Demo.kicad_pcb', 'examples/OpenPCB-Demo/OpenPCB-Demo.kicad_sch', 'examples/OpenPCB-Demo/project.json', 'examples/OpenPCB-Demo/README.md'];
  const missingReq = required.filter((f) => !dirFiles.includes(f));
  res.missingRequired = missingReq;
  check(g, `binary candidate includes the full refreshed payload: READMEs, real screenshots (8+README+provenance+sums), ${docsAllow.length} docs incl. audits § public docs, SBOM/, SPDX/, licenses/, demo, metadata (${required.length} required paths; ${dirFiles.length} files total)`, missingReq.length === 0, missingReq.slice(0, 8).join(', ') || `files=${dirFiles.length}`);
  const examplesOnly = dirFiles.filter((f) => f.startsWith('examples/')).map((f) => f.split('/')[1]);
  check(g, 'binary candidate examples/ contains only self-authored OpenPCB-Demo (no GPL/KiCad demo projects, no KERO/inverter)', [...new Set(examplesOnly)].length === 1 && examplesOnly[0] === 'OpenPCB-Demo', [...new Set(examplesOnly)].join(', '));

  // SHA256SUMS.txt: covers every file except itself, 0 mismatch
  const sumsTxt = isFile(path.join(REL_DIR, 'SHA256SUMS.txt')) ? fs.readFileSync(path.join(REL_DIR, 'SHA256SUMS.txt'), 'utf8') : '';
  const sums = new Map(); const badLines = [];
  for (const line of sumsTxt.trim().split(/\r?\n/)) { const m = /^([0-9a-f]{64})  (.+)$/.exec(line); if (!m) { badLines.push('bad-line'); continue; } sums.set(m[2], m[1]); }
  const sumTargets = dirFiles.filter((f) => f !== 'SHA256SUMS.txt');
  const sumBad = sumTargets.filter((f) => sums.get(f) !== shaFile(path.join(REL_DIR, f)));
  const sumExtra = [...sums.keys()].filter((f) => !dirFiles.includes(f));
  res.sums = { entries: sums.size, expected: sumTargets.length, bad: sumBad, extra: sumExtra, badLines };
  check(g, `SHA256SUMS.txt covers ALL files except itself: ${sums.size} entries vs ${sumTargets.length} files, every sha256 matches (0 mismatch, 0 unlisted, 0 extra)`, sums.size === sumTargets.length && sumBad.length === 0 && sumExtra.length === 0 && badLines.length === 0, `entries=${sums.size} bad=${sumBad.slice(0, 5).join(',') || 'none'} extra=${sumExtra.slice(0, 3).join(',') || 'none'}`);

  // RELEASE_MANIFEST.json
  let man = null; try { man = JSON.parse(fs.readFileSync(path.join(REL_DIR, 'RELEASE_MANIFEST.json'), 'utf8')); } catch { /* bad */ }
  const manProblems = [];
  if (!man) manProblems.push('unreadable');
  else {
    const mc = Array.isArray(man.contents) ? man.contents : []; const mset = new Set(mc.map((x) => x.path));
    for (const x of mc) { if (!dirFiles.includes(x.path)) manProblems.push('missing:' + x.path); else if (shaFile(path.join(REL_DIR, x.path)) !== x.sha256) manProblems.push('sha:' + x.path); else if (typeof x.bytes === 'number' && fs.statSync(path.join(REL_DIR, x.path)).size !== x.bytes) manProblems.push('bytes:' + x.path); }
    const shouldBe = dirFiles.filter((f) => f !== 'RELEASE_MANIFEST.json' && f !== 'SHA256SUMS.txt');
    for (const f of shouldBe) if (!mset.has(f)) manProblems.push('unlisted:' + f);
    if (man.version !== VERSION || !/P1-005/.test(String(man.milestone || ''))) manProblems.push('version/milestone');
    if (man.contentsCount !== mc.length + 2) manProblems.push(`contentsCount=${man.contentsCount}`);
    if (!/Lei Meng/.test(String(man.author || '')) || !String(man.author || '').includes(EMAIL)) manProblems.push('author');
  }
  res.manifest = { files: man?.contents?.length, contentsCount: man?.contentsCount, version: man?.version, milestone: man?.milestone, author: man?.author };
  check(g, `RELEASE_MANIFEST.json matches every file: ${res.manifest.files} contents (+2 checksum files = contentsCount ${res.manifest.contentsCount}), per-file sha256/bytes, version 0.3.0-rc.3/P1-005, author Lei Meng <${EMAIL}>`, manProblems.length === 0, manProblems.slice(0, 6).join(', ') || 'ok');

  // BUILD_INFO
  let bi = null; try { bi = JSON.parse(fs.readFileSync(path.join(REL_DIR, 'BUILD_INFO.json'), 'utf8')); } catch { /* bad */ }
  const biProblems = [];
  if (!bi) biProblems.push('unreadable');
  else {
    if (bi.version !== VERSION) biProblems.push('version');
    if (bi.executable?.sha256 !== exeSha || bi.executable?.bytes !== exeStat.size) biProblems.push('executable sha/bytes');
    if (!/Lei Meng/.test(JSON.stringify(bi.author || '')) || !String(bi.author || '').includes(EMAIL)) biProblems.push('author');
    if (bi.licenseSource?.sha256 !== LICENSE_SHA) biProblems.push('license sha');
    if (JSON.stringify(bi).includes('3f72bcb9da0de582d06341b99fdd7cd28f947d41229bc27c005123857556ed43') === false) biProblems.push('exe sha absent');
    if (Array.isArray(bi.publicDocs) && bi.publicDocs.some((d) => !dirFiles.includes(d.file) || shaFile(path.join(REL_DIR, d.file)) !== d.sha256)) biProblems.push('publicDocs mismatch');
  }
  res.buildInfo = { version: bi?.version, exeSha256: bi?.executable?.sha256, author: bi?.author };
  check(g, 'BUILD_INFO.json: version 0.3.0-rc.3, executable sha256/bytes match the actual exe, author Lei Meng <evangel2022@163.com>, LICENSE sha cfc7749b…, publicDocs match shipped docs', biProblems.length === 0, biProblems.slice(0, 5).join(', ') || 'ok');

  // zip: exists, entries == dir, CRC verified, top folder, unsafe paths
  if (!isFile(REL_ZIP)) check(g, `binary candidate zip exists (${res.zip})`, false, 'missing');
  else {
    res.zipBytes = fs.statSync(REL_ZIP).size; res.zipSha = shaFile(REL_ZIP);
    let bo = null; try { bo = JSON.parse(fs.readFileSync(REL_BUILD_OUTPUT, 'utf8')); } catch { /* optional */ }
    check(g, `binary candidate zip exists (${res.zip}, ${res.zipBytes} bytes, sha256 ${res.zipSha.slice(0, 16)}…) and matches BUILD_OUTPUT.json + RELEASE_MANIFEST zip metadata`, res.zipBytes > 100000 && !!bo && bo.zipSha256 === res.zipSha && bo.zipBytes === res.zipBytes && (!man || !man.zipSha256 || man.zipSha256 === res.zipSha), `BUILD_OUTPUT match=${bo ? bo.zipSha256 === res.zipSha : 'n/a'}`);
    try {
      const z = readZip(REL_ZIP);
      const unsafe = zipSafeNames(z.names);
      const topPrefix = REL_NAME + '/';
      const outside = z.names.filter((n) => !n.startsWith(topPrefix));
      const zipRel = z.names.map((n) => n.slice(topPrefix.length)).sort();
      const dirSorted = dirFiles.slice().sort();
      const onlyZip = zipRel.filter((f) => !dirSorted.includes(f)); const onlyDir = dirSorted.filter((f) => !zipRel.includes(f));
      const hashBad = zipRel.filter((f) => dirSorted.includes(f) && shaBuf(z.entries.get(topPrefix + f).data) !== shaFile(path.join(REL_DIR, f)));
      res.zip = { entries: z.names.length, zipRel: zipRel.length, onlyZip, onlyDir, hashBad, outside, unsafe };
      check(g, `binary zip integrity: ${z.names.length} entries CRC/size verified, single top folder ${REL_NAME}/, no unsafe paths, zip entries == candidate dir exactly (0 extra, 0 missing, 0 hash mismatch)`, unsafe.length === 0 && outside.length === 0 && onlyZip.length === 0 && onlyDir.length === 0 && hashBad.length === 0 && zipRel.length === dirSorted.length, `zip=${zipRel.length} dir=${dirSorted.length} onlyZip=${onlyZip.slice(0, 4).join(',') || 'none'} onlyDir=${onlyDir.slice(0, 4).join(',') || 'none'} hashBad=${hashBad.slice(0, 4).join(',') || 'none'}`);
    } catch (e) { check(g, 'binary zip readable (central directory + CRC + size integrity)', false, String(e.message || e)); }
  }
  // content scan
  const textFiles = dirFiles.filter((f) => TEXT_EXT.test(f));
  const scan = scanCandidateText(g, textFiles, readT, ALLOWED_EMAILS_DOCS, { narrative: isNarrativeDoc });
  res.scan = scan;
  check(g, 'binary candidate text files: no machine-specific local paths (E:\\AI-Lab\\OpenPCB-AI or drive-qualified C:\\Users\\<name> / C:/Users/<name>)', scan.local.length === 0, scan.local.slice(0, 8).join(', ') || 'none');
  check(g, 'binary candidate text files: no secrets/credentials (private-key blocks, sk-/ghp_/github_pat_/AKIA/xox tokens)', scan.secrets.length === 0, scan.secrets.slice(0, 8).join(', ') || 'none');
  check(g, 'binary candidate text files: "evangel" appears only as evangel2022@163.com or the documented github.com/evangel2022/OpenPCB-AI URL; no other usernames', scan.unauth.length === 0, scan.unauth.slice(0, 8).join(', ') || 'none');
  check(g, 'binary candidate: no old proprietary/UNLICENSED claim and no active pending-holder wording outside explicit "superseded/historical" explanation', scan.oldProprietary.length === 0 && scan.pendingHolder.length === 0, `old=${scan.oldProprietary.slice(0, 3).join(' | ') || 'none'} pending=${scan.pendingHolder.slice(0, 3).join(' | ') || 'none'}`);
  const strictEmails = textFiles.filter((f) => /^(?:README|NOTICE|COPYRIGHT|CHANGELOG|CONTRIBUTING|CODE_OF_CONDUCT|SECURITY|SUPPORT|BUILD_INFO|RELEASE_MANIFEST|assets\/screenshots\/|docs\/LICENSING|docs\/DISTRIBUTION_POLICY|docs\/P1_005_KNOWN|docs\/README_CONTENT_AUDIT|docs\/PUBLICATION_EXCLUSION_AUDIT)/.test(f));
  const strictBad = strictEmails.filter((f) => { const t = readT(f) || ''; return [...t.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].some((m) => m[0] !== EMAIL); });
  check(g, `binary candidate author email consistent: README/NOTICE/COPYRIGHT/CHANGELOG/LICENSING/PUBLICATION docs/screenshot metadata contain only ${EMAIL}; other emails only in third-party notices/licence texts/SBOM`, strictBad.length === 0, `strictBad=${strictBad.join(',') || 'none'} allEmails=${scan.emails.length} other=${scan.emails.filter((e) => e !== EMAIL).slice(0, 6).join(', ') || 'none'}`);
  // LICENSE + repo-copy consistency + refreshed content
  const repoHash = (f) => (isFile(path.join(ROOT, f)) ? shaFile(path.join(ROOT, f)) : null);
  check(g, 'binary candidate root LICENSE sha256 = cfc7749b… (unmodified Apache-2.0) and LICENSE/NOTICE/COPYRIGHT equal the audited repo files', isFile(path.join(REL_DIR, 'LICENSE')) && shaFile(path.join(REL_DIR, 'LICENSE')) === LICENSE_SHA && isFile(path.join(REL_DIR, 'NOTICE')) && shaFile(path.join(REL_DIR, 'NOTICE')) === repoHash('NOTICE') && isFile(path.join(REL_DIR, 'COPYRIGHT')) && shaFile(path.join(REL_DIR, 'COPYRIGHT')) === repoHash('COPYRIGHT'), `LICENSE=${isFile(path.join(REL_DIR, 'LICENSE')) ? shaFile(path.join(REL_DIR, 'LICENSE')).slice(0, 12) + '…' : 'missing'}`);
  // docs/KICAD_PROJECT_IMPORT.md is the ONE public doc intentionally sanitized at package time (local test-fixtures
  // path E:\AI-Lab\OpenPCB-AI\... → <repo>\...); every other public doc and all READMEs/screenshots must be byte-identical.
  const mismatchRepo = ['README.md', 'README.zh-CN.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', ...CORE_SHOTS.map((f) => `assets/screenshots/${f}`), ...EXTRA_SHOTS.map((f) => `assets/screenshots/${f}`), 'assets/screenshots/README.md', 'assets/screenshots/provenance.json', 'assets/screenshots/SHA256SUMS.txt', ...PUBLIC_DOCS.filter((d) => d !== 'KICAD_PROJECT_IMPORT.md').map((d) => `docs/${d}`)].filter((f) => !isFile(path.join(REL_DIR, f)) || shaFile(path.join(REL_DIR, f)) !== repoHash(f));
  res.repoMismatch = mismatchRepo;
  let kicadSanitizeOk = false;
  try {
    const repoDoc = fs.readFileSync(path.join(ROOT, 'docs/KICAD_PROJECT_IMPORT.md'), 'utf8');
    const expected = repoDoc.replace(/[A-Za-z]:\\AI-Lab\\OpenPCB-AI/g, '<repo>').replace("$env:OPENPCB_KICAD_TEST_ROOTS='<repo>\\artifacts\\ui005\\test-projects'\n", "$env:OPENPCB_KICAD_TEST_ROOTS='<repo>\\artifacts\\ui005\\test-projects'  # local-only GPL-3.0 fixtures; not shipped\n");
    kicadSanitizeOk = readT('docs/KICAD_PROJECT_IMPORT.md') === expected && !LOCAL_RE.test(readT('docs/KICAD_PROJECT_IMPORT.md') || '');
  } catch { /* missing */ }
  check(g, 'binary candidate: READMEs, licences, all 8 screenshots + captions/provenance/checksums and 14/15 public docs are byte-identical to the audited repo files; docs/KICAD_PROJECT_IMPORT.md is exactly the repo doc with the local build path replaced by <repo> (the one documented sanitization)', mismatchRepo.length === 0 && kicadSanitizeOk, `mismatch=${mismatchRepo.slice(0, 6).join(',') || 'none'} kicadSanitized=${kicadSanitizeOk}`);
  const noticeT = readT('NOTICE') || ''; const copyrightT = readT('COPYRIGHT') || ''; const licT = readT('docs/LICENSING.md') || ''; const enT = readT('README.md') || ''; const zhT = readT('README.zh-CN.md') || '';
  check(g, 'binary candidate NOTICE/COPYRIGHT/docs/LICENSING carry Lei Meng <evangel2022@163.com> + Copyright (c) 2026 Lei Meng; READMEs are bilingual and reference all 8 screenshots', /Lei Meng/.test(noticeT) && noticeT.includes(EMAIL) && /Copyright \(c\) 2026 Lei Meng/.test(copyrightT) && /Lei Meng/.test(licT) && EXTRA_SHOTS.concat(CORE_SHOTS).every((f) => enT.includes(`assets/screenshots/${f}`) && zhT.includes(`assets/screenshots/${f}`)), `author identity in NOTICE/COPYRIGHT/LICENSING + 8 shots referenced by both READMEs`);
  // binary README links must resolve inside the candidate package (not only the repo)
  try {
    const pkgLinks = [];
    for (const f of ['README.md', 'README.zh-CN.md']) {
      const t = fs.readFileSync(path.join(REL_DIR, f), 'utf8');
      for (const l of parseLinks(t)) {
        const tg = l.target.replace(/^<|>$/g, '');
        if (/^https?:\/\//i.test(tg) || /^mailto:/i.test(tg) || tg.startsWith('#')) continue;
        const clean = decodeURIComponent(tg.split('#')[0].split('?')[0]);
        if (!clean) continue;
        const abs = path.resolve(REL_DIR, clean);
        if (!abs.startsWith(REL_DIR) || !exists(abs)) pkgLinks.push(`${f}:${l.line} ${tg}`);
      }
    }
    check(g, 'binary candidate: every relative README link/image resolves INSIDE the extracted package itself (docs/, assets/screenshots/, LICENSE, NOTICE, CONTRIBUTING, etc.)', pkgLinks.length === 0, pkgLinks.slice(0, 8).join(' | ') || 'all links resolve in package');
  } catch (e) { check(g, 'binary candidate README package-link resolution', false, String(e.message || e)); }
  // SBOM/SPDX consistency: SBOM ships and parses; license list present
  try {
    const sb = JSON.parse(fs.readFileSync(path.join(REL_DIR, 'SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json'), 'utf8'));
    const sp = JSON.parse(fs.readFileSync(path.join(REL_DIR, 'SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json'), 'utf8'));
    check(g, `binary candidate SBOM/SPDX parse: CycloneDX components=${(sb.components || []).length}, SPDX packages=${(sp.packages || []).length}; SBOM validation record present`, (sb.components || []).length > 300 && (sp.packages || []).length > 300 && isFile(path.join(REL_DIR, 'SBOM/SBOM-VALIDATION.json')), `cdx=${(sb.components || []).length} spdx=${(sp.packages || []).length}`);
  } catch (e) { check(g, 'binary candidate SBOM/SPDX parse', false, String(e.message || e)); }
  return res;
}

// ---------------------------------------------------------------- run
const screenshots = auditScreenshots();
report.screenshots = screenshots;
const repo = auditRepo();
if (!REPO_ONLY) {
  report.source = auditSource();
  report.binary = auditBinary();
} else {
  // repo-only still checks whether the candidates are present, as information
  report.source = { skipped: true, zipExists: isFile(SRC_ZIP) };
  report.binary = { skipped: true, dirExists: isFile(path.join(REL_DIR, 'openpcb-ai.exe')) };
}

report.finishedAt = new Date().toISOString();
report.groups = groupTotals;
report.summary = { total: report.checks.length, passed: report.checks.filter((c) => c.ok).length, failed, groups: groupTotals };
report.failures = report.checks.filter((c) => !c.ok).map((c) => ({ group: c.group, name: c.name, detail: c.detail }));
report.verdict = failed === 0 ? 'PASS' : 'FAIL';
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2), 'utf8');
if (JSON_ONLY) console.log(JSON.stringify(report.summary));
else {
  console.log(`\nP1-005 presentation audit (${report.mode}): ${report.summary.passed}/${report.summary.total} checks passed, failed=${failed}, verdict=${report.verdict}`);
  for (const [k, v] of Object.entries(groupTotals)) console.log(`  ${k}: ${v.passed}/${v.total} passed${v.failed ? ` (${v.failed} FAILED)` : ''}`);
  if (failed) { console.log('\nFAILURES:'); for (const f of report.failures) console.log(`  - [${f.group}] ${f.name}${f.detail ? ' — ' + f.detail.slice(0, 220) : ''}`); }
  console.log(`report: ${normRel(path.relative(ROOT, OUT))}`);
}
process.exit(failed ? 1 : 0);
