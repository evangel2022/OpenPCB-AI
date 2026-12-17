// SPDX-License-Identifier: Apache-2.0
// P1-001 test fixture generator — derives a "known-issues" copy from the local KiCad demo
// `artifacts/ui005/test-projects/ecc83` into `artifacts/p1_001/test-projects/known-issues`.
// The source demo is NEVER modified (this script verifies its SHA-256 before/after).
// The fixture intentionally contains injected defects used by automated tests / screenshots:
//   1. PCB C1 Value 10uF → 22uF            (value mismatch vs schematic)
//   2. PCB C2 Reference C2 → C1            (duplicate PCB reference; C2 becomes schematic-only)
//   3. Schematic R2 Footprint → a different footprint name (footprint mismatch)
//   4. Schematic R3 Footprint → ""         (missing Footprint property)
//   5. Remove all PCB track segments of net 13 (Net-(U1B-K)) → net with pads but no routing copper
// This is derived test data only; it is not part of the shipped application.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const src = path.join(root, 'artifacts/ui005/test-projects/ecc83');
const dst = path.join(root, 'artifacts/p1_001/test-projects/known-issues');
if (!fs.existsSync(src)) {
  console.error('source demo not found:', src);
  process.exit(1);
}
if (!dst.startsWith(path.join(root, 'artifacts/p1_001/test-projects'))) {
  console.error('unsafe destination:', dst);
  process.exit(1);
}

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function treeSha(dir) {
  const h = crypto.createHash('sha256');
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(d, ent.name);
      if (ent.isDirectory()) walk(abs);
      else {
        const rel = path.relative(dir, abs).replace(/\\/g, '/');
        h.update(rel + '\0' + sha(abs) + '\n');
      }
    }
  };
  walk(dir);
  return h.digest('hex');
}

const srcBefore = treeSha(src);

fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });

/* ----------------------------- S-expression helpers ----------------------- */
function topBlocks(text) {
  // returns top-level `(head ...)` blocks as {head, start, end} (end exclusive)
  const out = [];
  let i = 0;
  let depth = 0;
  let inStr = false;
  let blockStart = -1;
  let blockHead = '';
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') { i += 2; continue; }
      if (c === '"') inStr = false;
      i += 1;
      continue;
    }
    if (c === '"') { inStr = true; i += 1; continue; }
    if (c === ';') {
      while (i < n && text[i] !== '\n') i += 1;
      continue;
    }
    if (c === '(') {
      depth += 1;
      if (depth === 2) {
        blockStart = i;
        const m = /^\(([A-Za-z0-9_]+)/.exec(text.slice(i, i + 32));
        blockHead = m ? m[1] : '';
      }
      i += 1;
      continue;
    }
    if (c === ')') {
      if (depth === 2 && blockStart >= 0) {
        out.push({ head: blockHead, start: blockStart, end: i + 1 });
        blockStart = -1;
      }
      depth -= 1;
      i += 1;
      continue;
    }
    i += 1;
  }
  return out;
}

function refOf(block) {
  const m = /\(property "Reference" "((?:[^"\\]|\\.)*)"/.exec(block);
  return m ? m[1] : null;
}

function setPropValue(block, prop, newValue) {
  const re = new RegExp(`(\\(property "${prop}" ")((?:[^"\\\\]|\\\\.)*)(")`);
  if (!re.test(block)) throw new Error(`property ${prop} not found in block`);
  return block.replace(re, `$1${newValue.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}$3`);
}

function transformFile(rel, fn) {
  const file = path.join(dst, rel);
  const before = fs.readFileSync(file, 'utf8');
  const after = fn(before);
  if (before === after) throw new Error(`no change applied to ${rel}`);
  fs.writeFileSync(file, after, 'utf8');
}

const pcbRel = 'ecc83-pp.kicad_pcb';
const schRel = 'ecc83-pp.kicad_sch';

// 1 + 2 + 5: PCB modifications
transformFile(pcbRel, (text) => {
  const blocks = topBlocks(text);
  let out = '';
  let last = 0;
  let didC1 = false;
  let didC2 = false;
  let removedSegs = 0;
  for (const b of blocks) {
    const block = text.slice(b.start, b.end);
    if (b.head === 'footprint') {
      const ref = refOf(block);
      if (ref === 'C1' && !didC1) {
        out += text.slice(last, b.start) + setPropValue(block, 'Value', '22uF');
        last = b.end;
        didC1 = true;
        continue;
      }
      if (ref === 'C2' && !didC2) {
        out += text.slice(last, b.start) + setPropValue(block, 'Reference', 'C1');
        last = b.end;
        didC2 = true;
        continue;
      }
    }
    if (b.head === 'segment' && /\(net\s+13\)/.test(block)) {
      out += text.slice(last, b.start);
      last = b.end;
      removedSegs += 1;
      continue;
    }
  }
  out += text.slice(last);
  if (!didC1 || !didC2) throw new Error(`PCB injection failed c1=${didC1} c2=${didC2}`);
  if (removedSegs !== 2) throw new Error(`expected to remove 2 segments for net 13, removed ${removedSegs}`);
  console.log(`PCB: C1 Value→22uF, C2 Reference→C1, removed ${removedSegs} segments (net 13)`);
  return out;
});

// 3 + 4: schematic modifications
transformFile(schRel, (text) => {
  const blocks = topBlocks(text);
  let out = '';
  let last = 0;
  let didR2 = false;
  let didR3 = false;
  for (const b of blocks) {
    if (b.head !== 'symbol') continue;
    const block = text.slice(b.start, b.end);
    const ref = refOf(block);
    if (ref === 'R2' && !didR2) {
      out += text.slice(last, b.start) + setPropValue(block, 'Footprint', 'Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal');
      last = b.end;
      didR2 = true;
      continue;
    }
    if (ref === 'R3' && !didR3) {
      out += text.slice(last, b.start) + setPropValue(block, 'Footprint', '');
      last = b.end;
      didR3 = true;
      continue;
    }
  }
  out += text.slice(last);
  if (!didR2 || !didR3) throw new Error(`SCH injection failed r2=${didR2} r3=${didR3}`);
  console.log('SCH: R2 Footprint→different footprint, R3 Footprint→""');
  return out;
});

fs.writeFileSync(
  path.join(dst, 'KNOWN_ISSUES.md'),
  [
    '# known-issues — derived P1-001 test fixture (NOT an original KiCad project)',
    '',
    'Derived from `artifacts/ui005/test-projects/ecc83` (KiCad official demo, GPL-3.0, local test data only).',
    'Generated by `scripts/gen-p1-fixtures.mjs`. The source demo is never modified.',
    '',
    'Intentional defects (for OpenPCB Static Checks / mapping / netlist diagnostics tests):',
    '1. PCB C1 Value changed 10uF → 22uF (value mismatch vs schematic).',
    '2. PCB footprint C2 Reference changed C2 → C1 (duplicate PCB reference; schematic C2 has no PCB footprint).',
    '3. Schematic R2 Footprint changed to a different footprint name (footprint mismatch).',
    '4. Schematic R3 Footprint set to "" (missing Footprint property).',
    '5. PCB track segments of net 13 (Net-(U1B-K), 2 segments) removed (pads remain, no routing copper on that net).',
    '',
    'Not for production or manufacturing; test-only.',
    '',
  ].join('\n'),
  'utf8'
);

const srcAfter = treeSha(src);
if (srcBefore !== srcAfter) {
  console.error('ERROR: source demo changed!', srcBefore, srcAfter);
  process.exit(1);
}
console.log('fixture written:', path.relative(root, dst));
console.log('source tree SHA unchanged:', srcBefore);
