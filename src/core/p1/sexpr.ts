// SPDX-License-Identifier: Apache-2.0
// Minimal, string/comment-aware KiCad S-expression parser (P1-001).
// Pure, framework-free; used for real .kicad_pcb / .kicad_sch / .kicad_pro data analysis.
// Atoms and quoted strings are both returned as JS strings; lists as arrays.

export type SExpr = string | SExpr[];

/** Parse a single KiCad S-expression document and return its root list. */
export function parseSexpr(input: string): SExpr[] {
  let i = 0;
  const n = input.length;
  if (input.charCodeAt(0) === 0xfeff) i = 1;

  const skip = () => {
    while (i < n) {
      const c = input[i];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
        i += 1;
      } else if (c === ';') {
        while (i < n && input[i] !== '\n') i += 1;
      } else {
        break;
      }
    }
  };

  const parseAtom = (): string => {
    if (input[i] === '"') {
      i += 1;
      let out = '';
      while (i < n) {
        const c = input[i];
        if (c === '\\') {
          const nx = input[i + 1];
          if (nx === 'n') out += '\n';
          else if (nx === 't') out += '\t';
          else if (nx === 'r') out += '\r';
          else out += nx ?? '';
          i += 2;
          continue;
        }
        if (c === '"') {
          i += 1;
          break;
        }
        out += c;
        i += 1;
      }
      return out;
    }
    const start = i;
    while (i < n) {
      const c = input[i];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '(' || c === ')') break;
      i += 1;
    }
    return input.slice(start, i);
  };

  const parseExpr = (): SExpr => {
    skip();
    if (i >= n) return '';
    if (input[i] === '(') {
      i += 1;
      const out: SExpr[] = [];
      for (;;) {
        skip();
        if (i >= n) break;
        if (input[i] === ')') {
          i += 1;
          break;
        }
        out.push(parseExpr());
      }
      return out;
    }
    return parseAtom();
  };

  skip();
  if (i < n && input[i] === '(') {
    const root = parseExpr();
    return Array.isArray(root) ? root : [root];
  }
  // Multiple top-level forms (tolerant fallback)
  const out: SExpr[] = [];
  while (i < n) {
    skip();
    if (i >= n) break;
    out.push(parseExpr());
  }
  return out;
}

/* ------------------------------ accessors -------------------------------- */

export function head(node: SExpr | undefined | null): string | null {
  if (Array.isArray(node) && typeof node[0] === 'string') return node[0];
  return null;
}

/** All child lists of `node` (optionally filtered by head). */
export function children(node: SExpr | undefined | null, name?: string): SExpr[][] {
  if (!Array.isArray(node)) return [];
  const out: SExpr[][] = [];
  for (let i = 1; i < node.length; i++) {
    const c = node[i];
    if (Array.isArray(c)) {
      if (!name || head(c) === name) out.push(c);
    }
  }
  return out;
}

/** First child list with the given head. */
export function child(node: SExpr | undefined | null, name: string): SExpr[] | null {
  if (!Array.isArray(node)) return null;
  for (let i = 1; i < node.length; i++) {
    const c = node[i];
    if (Array.isArray(c) && head(c) === name) return c;
  }
  return null;
}

/** Atom/string child at position `idx` (default 1, skipping the head). */
export function atom(node: SExpr | undefined | null, idx = 1): string | null {
  if (!Array.isArray(node)) return null;
  const v = node[idx];
  return typeof v === 'string' ? v : null;
}

/** All string atoms directly under `node` (excluding nested lists). */
export function atoms(node: SExpr | undefined | null, from = 1): string[] {
  if (!Array.isArray(node)) return [];
  const out: string[] = [];
  for (let i = from; i < node.length; i++) {
    const v = node[i];
    if (typeof v === 'string') out.push(v);
  }
  return out;
}

export function num(node: SExpr | undefined | null, idx = 1): number | null {
  const a = atom(node, idx);
  if (a === null) return null;
  const v = Number(a);
  return Number.isFinite(v) ? v : null;
}

export function nums(node: SExpr | undefined | null, from = 1): number[] {
  return atoms(node, from)
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x));
}

export function boolAtom(v: string | null | undefined, dflt = false): boolean {
  if (v === 'yes' || v === 'true' || v === '1') return true;
  if (v === 'no' || v === 'false' || v === '0') return false;
  return dflt;
}

/** Read a `(property "KEY" "value" ...)` map from a block. */
export function propertyMap(block: SExpr[] | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of children(block, 'property')) {
    const k = atom(p, 1);
    const v = atom(p, 2);
    if (k !== null) out[k] = v ?? '';
  }
  return out;
}

/** Read `(at x y [rot])` → {x, y, rot}. */
export function readAt(node: SExpr[] | null | undefined): { x: number; y: number; rot: number } | null {
  const a = child(node, 'at');
  if (!a) return null;
  const x = num(a, 1);
  const y = num(a, 2);
  if (x === null || y === null) return null;
  return { x, y, rot: num(a, 3) ?? 0 };
}

/** Rotate a local point by KiCad's positive (counter-clockwise, screen coords y-down) angle. */
export function rotatePoint(x: number, y: number, deg: number): [number, number] {
  if (!deg) return [x, y];
  const th = (deg * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);
  return [x * c + y * s, -x * s + y * c];
}
