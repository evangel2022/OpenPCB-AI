// SPDX-License-Identifier: Apache-2.0
// Independent structural parser/validator for OpenPCB Preview Gerber (RS-274X) and Excellon 2 text.
//
// IMPORTANT: this module parses the emitted *text* only. It does not read the exporter's planning
// structures and it is not a full Gerber/Excellon specification implementation nor a CAM sign-off tool.
// It covers the subset OpenPCB Preview emits (FSLAX46Y46 / MOMM / LPD, C/R/O apertures, G01/G02/G03
// with G75 multi-quadrant arcs, G36/G37 regions, D01/D02/D03, M02; Excellon M48 / FMAT,2 / METRIC,TZ /
// decimal mm coordinates / tool table / M30), plus a few tolerant extras (aperture macros, TF/TA/TO/TD
// attributes) so that files from other tools are not rejected for cosmetic reasons.
//
// Bounds convention: geometric bounds of the plotted geometry in millimetres, i.e. Gerber coordinates
// after Y = -pcbY. Draw endpoints and arc extrema (on the centreline) and region vertices count;
// aperture radius / stroke width are NOT added (so an Edge.Cuts centreline bbox equals the board bbox).
// For Excellon, bounds are the min/max of hit coordinates in mm.

export interface GerberBounds {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GerberValidation {
  ok: boolean;
  issues: string[];
  stats: {
    format: string;
    units: string;
    apertures: number;
    flashes: number;
    draws: number;
    regions: number;
    bounds: GerberBounds | null;
  };
}

export interface ExcellonTool {
  /** Tool code as written in the file, e.g. "T1". */
  code: string;
  /** Tool diameter in millimetres. */
  diameter: number;
}

export interface ExcellonValidation {
  ok: boolean;
  issues: string[];
  stats: {
    tools: ExcellonTool[];
    hits: number;
    bounds: GerberBounds | null;
  };
}

/** Extended Excellon analysis (validator result plus per-tool hit counts); used for exporter cross-checks. */
export interface ExcellonAnalysis extends ExcellonValidation {
  toolHits: Array<{ code: string; diameter: number; hits: number }>;
}

const TAU = Math.PI * 2;
const ARC_END_TOLERANCE_MM = 0.01;

function r6(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

interface BoundsAccumulator {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  any: boolean;
}

function makeBounds(): BoundsAccumulator {
  return { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity, any: false };
}

function includePoint(b: BoundsAccumulator, x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x < b.x1) b.x1 = x;
  if (y < b.y1) b.y1 = y;
  if (x > b.x2) b.x2 = x;
  if (y > b.y2) b.y2 = y;
  b.any = true;
}

function finishBounds(b: BoundsAccumulator): GerberBounds | null {
  if (!b.any) return null;
  return { x1: r6(b.x1), y1: r6(b.y1), x2: r6(b.x2), y2: r6(b.y2) };
}

interface ApertureDef {
  type: string; // 'C' | 'R' | 'O' | 'macro'
  diameter?: number;
  w?: number;
  h?: number;
}

/**
 * Independently parse and structurally validate a single RS-274X Gerber file.
 * Returns ok=false with human-readable issues when the file is malformed or inconsistent.
 */
export function validateGerber(content: string): GerberValidation {
  const issues: string[] = [];
  const bounds = makeBounds();

  if (typeof content !== 'string' || content.trim().length === 0) {
    return {
      ok: false,
      issues: ['Gerber content is empty'],
      stats: { format: 'RS-274X', units: 'unknown', apertures: 0, flashes: 0, draws: 0, regions: 0, bounds: null },
    };
  }

  let fsSeen = false;
  let decX = 6;
  let decY = 6;
  let intX = 4;
  let intY = 4;
  let moSeen = false;
  let units = 'unknown';
  let unitFactor = 1; // mm per declared unit (MOMM → 1, MOIN → 25.4)

  const apertures = new Map<string, ApertureDef>();
  const usedApertures = new Set<string>();
  let currentAperture: string | null = null;

  let interpolation: 1 | 2 | 3 = 1;
  let multiQuadrant = false; // G75; default is single-quadrant (G74)
  let inRegion = false;
  let regionContours: Array<Array<[number, number]>> = [];
  let currentContour: Array<[number, number]> = [];
  let curX = 0;
  let curY = 0;
  let hasPoint = false;
  let modalOp: 0 | 1 | 2 | 3 = 0;

  let flashes = 0;
  let draws = 0;
  let regions = 0;
  let sawM02 = false;

  const normCode = (n: number): string => String(n);

  const toMmX = (raw: number): number => (raw / 10 ** decX) * unitFactor;
  const toMmY = (raw: number): number => (raw / 10 ** decY) * unitFactor;

  const handleExtended = (body: string): void => {
    if (body.startsWith('AM')) {
      // Aperture macro definition: tolerate/ignore. Our exporter never emits macros; a macro used by
      // an ADD is recorded as type 'macro' with unknown extent.
      return;
    }
    const blocks = body.split('*');
    for (const rawBlock of blocks) {
      const block = rawBlock.trim();
      if (!block) continue;
      if (block.startsWith('FS')) {
        const m = /^FS([LT])([AI])X(\d)(\d)Y(\d)(\d)$/.exec(block);
        if (!m) {
          issues.push(`Invalid FS format specification: ${block}`);
          continue;
        }
        if (fsSeen) issues.push('Duplicate FS format specification');
        fsSeen = true;
        intX = Number(m[3]);
        decX = Number(m[4]);
        intY = Number(m[5]);
        decY = Number(m[6]);
        if (m[1] === 'T') issues.push('FS trailing-zero suppression (T) is not supported by this validator');
        if (m[2] === 'I') issues.push('FS incremental coordinates (I) are not supported by this validator');
        if (!(intX > 0 && intY > 0) || !(decX >= 0 && decY >= 0)) issues.push(`Invalid FS digit counts: ${block}`);
      } else if (block.startsWith('MO')) {
        if (block === 'MOMM') {
          if (moSeen) issues.push('Duplicate MO units specification');
          moSeen = true;
          units = 'mm';
          unitFactor = 1;
        } else if (block === 'MOIN') {
          if (moSeen) issues.push('Duplicate MO units specification');
          moSeen = true;
          units = 'inch';
          unitFactor = 25.4;
        } else {
          issues.push(`Unsupported units specification: ${block}`);
        }
      } else if (block.startsWith('LP')) {
        if (block !== 'LPD') {
          issues.push(`Unsupported polarity command: ${block} (only LPD dark polarity is emitted/validated)`);
        }
      } else if (block.startsWith('ADD')) {
        // ADD<code><type>[,<params>]
        const m = /^ADD(\d+)([A-Za-z_][A-Za-z0-9_.$]*)(?:,(.*))?$/.exec(block);
        if (!m) {
          issues.push(`Invalid aperture definition: ${block}`);
          continue;
        }
        const codeN = Number(m[1]);
        const typeRaw = m[2];
        const params = (m[3] ?? '').trim();
        if (!Number.isInteger(codeN) || codeN < 10 || codeN > 9999) {
          issues.push(`Aperture code D${m[1]} is outside the standard D10..D9999 range`);
          continue;
        }
        const key = normCode(codeN);
        if (apertures.has(key)) {
          issues.push(`Duplicate aperture definition D${key}`);
          continue;
        }
        let def: ApertureDef;
        if (typeRaw === 'C') {
          const d = Number(params);
          if (!Number.isFinite(d) || d <= 0) {
            issues.push(`Aperture D${key} (C) has an invalid diameter: "${params}"`);
            continue;
          }
          def = { type: 'C', diameter: d };
        } else if (typeRaw === 'R' || typeRaw === 'O') {
          const parts = params.split('X').map((p) => Number(p));
          if (parts.length !== 2 || parts.some((p) => !Number.isFinite(p) || p <= 0)) {
            issues.push(`Aperture D${key} (${typeRaw}) has invalid width/height: "${params}"`);
            continue;
          }
          def = { type: typeRaw, w: parts[0], h: parts[1] };
        } else {
          // Macro / standard macro name: tolerated, extent unknown.
          def = { type: 'macro' };
        }
        apertures.set(key, def);
      } else if (/^T[FATO]/.test(block)) {
        // TF/TA/TO/TD file/aperture/object attributes — harmless, ignore.
      } else if (block === 'IPPOS') {
        // positive image polarity — default, ignore.
      } else if (block === 'IPNEG') {
        issues.push('Negative image polarity (IPNEG) is not supported by this validator');
      } else if (block.startsWith('G04')) {
        // comment inside an extended block — ignore.
      } else {
        issues.push(`Unsupported extended command: ${block.slice(0, 48)}`);
      }
    }
  };

  const finishContour = (): void => {
    if (currentContour.length > 0) {
      regionContours.push(currentContour);
      currentContour = [];
    }
  };

  const arcBounds = (x0: number, y0: number, x1: number, y1: number, i: number, j: number, ccw: boolean): void => {
    const cx = x0 + i;
    const cy = y0 + j;
    const r = Math.hypot(i, j);
    includePoint(bounds, x0, y0);
    includePoint(bounds, x1, y1);
    if (r <= 1e-12) return;
    const endR = Math.hypot(x1 - cx, y1 - cy);
    if (Math.abs(endR - r) > ARC_END_TOLERANCE_MM) {
      issues.push(
        `Arc end point is not on the arc circle (centre ${r6(cx)},${r6(cy)}; radius ${r6(r)} mm; end radius ${r6(endR)} mm)`,
      );
    }
    const a0 = Math.atan2(y0 - cy, x0 - cx);
    const a1 = Math.atan2(y1 - cy, x1 - cx);
    let sweep: number;
    if (ccw) {
      sweep = (a1 - a0) % TAU;
      if (sweep < 0) sweep += TAU;
    } else {
      sweep = (a0 - a1) % TAU;
      if (sweep < 0) sweep += TAU;
    }
    if (sweep < 1e-9) sweep = TAU; // full circle (start == end)
    const cardinals = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
    for (const th of cardinals) {
      const d = ccw ? (((th - a0) % TAU) + TAU) % TAU : (((a0 - th) % TAU) + TAU) % TAU;
      if (d <= sweep + 1e-9) includePoint(bounds, cx + r * Math.cos(th), cy + r * Math.sin(th));
    }
  };

  const doOperation = (op: 1 | 2 | 3, nx: number | null, ny: number | null, ni: number | null, nj: number | null): void => {
    const targetX = nx ?? curX;
    const targetY = ny ?? curY;
    const hasCoords = nx !== null || ny !== null;

    if (op === 2) {
      if (inRegion) {
        finishContour();
        if (!hasCoords && !hasPoint) {
          issues.push('Region move (D02) without a position');
          return;
        }
        currentContour = [[targetX, targetY]];
        includePoint(bounds, targetX, targetY);
      }
      curX = targetX;
      curY = targetY;
      hasPoint = true;
      return;
    }

    if (op === 1) {
      if (!hasCoords) {
        issues.push('D01 draw without coordinates');
        return;
      }
      if (!hasPoint) {
        issues.push('D01 draw before any current point was established');
        curX = targetX;
        curY = targetY;
        hasPoint = true;
        return;
      }
      if (inRegion) {
        if (interpolation !== 1) {
          issues.push('Arc interpolation inside a G36/G37 region is not supported by this validator');
        }
        if (currentContour.length === 0) currentContour.push([curX, curY]);
        currentContour.push([targetX, targetY]);
        includePoint(bounds, curX, curY);
        includePoint(bounds, targetX, targetY);
        curX = targetX;
        curY = targetY;
        return;
      }
      if (currentAperture === null) {
        issues.push('D01 draw without a selected aperture');
      } else if (!apertures.has(currentAperture)) {
        issues.push(`D01 draw uses undefined aperture D${currentAperture}`);
      } else {
        usedApertures.add(currentAperture);
        const ap = apertures.get(currentAperture)!;
        if (interpolation === 1 && ap.type !== 'C') {
          issues.push(`D01 linear draw uses a non-circular aperture D${currentAperture} (${ap.type})`);
        }
      }
      if (interpolation === 1) {
        includePoint(bounds, curX, curY);
        includePoint(bounds, targetX, targetY);
        draws += 1;
      } else {
        if (ni === null && nj === null) {
          issues.push(`${interpolation === 2 ? 'G02' : 'G03'} arc draw without I/J centre offsets`);
          draws += 1;
        } else {
          if (!multiQuadrant) {
            issues.push('Arc draw in single-quadrant mode (G74); G75 multi-quadrant mode is required for emitted arcs');
          }
          arcBounds(curX, curY, targetX, targetY, ni ?? 0, nj ?? 0, interpolation === 3);
          draws += 1;
        }
      }
      curX = targetX;
      curY = targetY;
      return;
    }

    // op === 3: flash
    if (inRegion) {
      issues.push('D03 flash inside a G36/G37 region');
      return;
    }
    if (currentAperture === null) {
      issues.push('D03 flash without a selected aperture');
    } else if (!apertures.has(currentAperture)) {
      issues.push(`D03 flash uses undefined aperture D${currentAperture}`);
    } else {
      usedApertures.add(currentAperture);
    }
    includePoint(bounds, targetX, targetY);
    flashes += 1;
  };

  // --- Lexer: extended commands are wrapped in %...%, normal commands end with * -----------------
  let i = 0;
  const n = content.length;
  while (i < n) {
    while (i < n && /\s/.test(content[i])) i += 1;
    if (i >= n) break;
    if (content[i] === '%') {
      const end = content.indexOf('%', i + 1);
      if (end < 0) {
        issues.push('Unterminated extended command (missing closing %)');
        break;
      }
      const body = content.slice(i + 1, end);
      i = end + 1;
      if (sawM02) {
        issues.push('Content found after M02 end-of-file command');
        break;
      }
      if (!body.trimEnd().endsWith('*')) {
        issues.push(`Extended command is not terminated by *: ${body.slice(0, 40)}`);
      }
      handleExtended(body);
      continue;
    }
    const end = content.indexOf('*', i);
    if (end < 0) {
      issues.push(`Command is not terminated by *: "${content.slice(i, Math.min(n, i + 24)).trim()}"`);
      break;
    }
    const cmd = content.slice(i, end).trim();
    i = end + 1;
    if (sawM02) {
      if (cmd) issues.push('Content found after M02 end-of-file command');
      break;
    }
    if (!cmd) {
      issues.push('Empty command (*)');
      continue;
    }
    if (cmd.startsWith('G04')) continue;

    // Tokenise the command into letter+number tokens.
    const tokenRe = /([GMDXYIJ])([+-]?\d+)/g;
    let m: RegExpExecArray | null;
    let cursor = 0;
    let nx: number | null = null;
    let ny: number | null = null;
    let ni: number | null = null;
    let nj: number | null = null;
    let dCode: number | null = null;
    let mCode: number | null = null;
    const gCodes: number[] = [];
    let bad = false;

    while ((m = tokenRe.exec(cmd)) !== null) {
      const gap = cmd.slice(cursor, m.index).trim();
      if (gap) {
        issues.push(`Unexpected text "${gap.slice(0, 24)}" in command "${cmd.slice(0, 48)}"`);
        bad = true;
        break;
      }
      cursor = m.index + m[0].length;
      const letter = m[1];
      const value = Number(m[2]);
      if (letter === 'G') gCodes.push(value);
      else if (letter === 'M') mCode = value;
      else if (letter === 'D') dCode = value;
      else if (letter === 'X') {
        if (!Number.isInteger(value)) {
          issues.push(`Coordinate X${m[2]} is not an integer in FS units`);
          bad = true;
        } else nx = toMmX(value);
      } else if (letter === 'Y') {
        if (!Number.isInteger(value)) {
          issues.push(`Coordinate Y${m[2]} is not an integer in FS units`);
          bad = true;
        } else ny = toMmY(value);
      } else if (letter === 'I') ni = toMmX(value);
      else if (letter === 'J') nj = toMmY(value);
    }
    if (bad) continue;
    if (cursor < cmd.length) {
      issues.push(`Unparseable trailing text "${cmd.slice(cursor).trim().slice(0, 24)}" in command "${cmd.slice(0, 48)}"`);
      continue;
    }

    for (const g of gCodes) {
      switch (g) {
        case 1:
        case 2:
        case 3:
          interpolation = g;
          break;
        case 36:
          if (inRegion) {
            issues.push('Nested G36 region start');
          } else {
            inRegion = true;
            regionContours = [];
            currentContour = [];
          }
          break;
        case 37:
          if (!inRegion) {
            issues.push('G37 region end without a matching G36 region start');
          } else {
            finishContour();
            if (regionContours.length === 0) {
              issues.push('Empty G36/G37 region (no contour points)');
            } else {
              for (const c of regionContours) {
                if (c.length < 3) issues.push(`Region contour has fewer than 3 points (${c.length})`);
                // Strict closure: the last D01 vertex must return to the contour start. Some
                // parsers (e.g. KiCad WebView 2.0.5) reject implicitly-closed regions.
                const first = c[0];
                const last = c[c.length - 1];
                if (first && last && (Math.abs(first[0] - last[0]) > 1e-4 || Math.abs(first[1] - last[1]) > 1e-4)) {
                  issues.push('Region contour is not closed (last point != first point)');
                }
              }
            }
            regions += 1;
            inRegion = false;
            regionContours = [];
          }
          break;
        case 54:
          break; // deprecated aperture-select prefix, harmless
        case 74:
          multiQuadrant = false;
          break;
        case 75:
          multiQuadrant = true;
          break;
        case 71:
          break; // metric mode (must also be declared with MOMM; harmless)
        case 90:
          break; // absolute mode, default
        case 70:
          issues.push('G70 (inch mode) is not supported by this validator');
          break;
        case 91:
          issues.push('G91 incremental coordinates are not supported by this validator');
          break;
        default:
          issues.push(`Unsupported G code: G${String(g).padStart(2, '0')}`);
      }
    }

    if (mCode !== null) {
      if (mCode === 2) {
        sawM02 = true;
        if (dCode !== null || nx !== null || ny !== null || ni !== null || nj !== null) {
          issues.push('M02 must be a standalone command');
        }
        continue;
      }
      issues.push(`Unsupported M code: M${String(mCode).padStart(2, '0')}`);
      continue;
    }

    if (dCode !== null) {
      if (dCode >= 10) {
        const key = normCode(dCode);
        if (!apertures.has(key)) issues.push(`Aperture D${key} selected but not defined`);
        currentAperture = key;
        modalOp = 0;
        if (nx !== null || ny !== null || ni !== null || nj !== null) {
          issues.push(`Aperture selection D${key} must not carry coordinate data`);
        }
        continue;
      }
      if (dCode === 1 || dCode === 2 || dCode === 3) {
        modalOp = dCode;
        doOperation(dCode, nx, ny, ni, nj);
        continue;
      }
      issues.push(`Unsupported D code: D${String(dCode).padStart(2, '0')}`);
      continue;
    }

    // No D code: coordinates are modal (use the last operation).
    if (nx !== null || ny !== null || ni !== null || nj !== null) {
      if (modalOp === 0) {
        issues.push(`Coordinate data without an operation (D01/D02/D03) in command "${cmd.slice(0, 48)}"`);
      } else {
        doOperation(modalOp, nx, ny, ni, nj);
      }
    }
  }

  if (inRegion) issues.push('G36 region was not closed with G37 before end of file');
  if (!sawM02) issues.push('Missing M02 end-of-file command');
  if (!fsSeen) issues.push('Missing FS format specification (e.g. %FSLAX46Y46*%)');
  if (!moSeen) issues.push('Missing MO units specification (e.g. %MOMM*%)');
  if (draws + flashes > 0 && apertures.size === 0) {
    issues.push('Draws/flashes are present but no apertures are defined');
  }

  return {
    ok: issues.length === 0,
    issues,
    stats: {
      format: 'RS-274X',
      units,
      apertures: apertures.size,
      flashes,
      draws,
      regions,
      bounds: finishBounds(bounds),
    },
  };
}

/**
 * Independently parse and structurally validate an Excellon 2 drill file (metric, decimal coordinates).
 * Handles the subset OpenPCB Preview emits: M48 header, FMAT,2, METRIC[,TZ], TnCd tool definitions, %,
 * G90, G05, Tn tool selection, X..Y.. hits with decimal mm coordinates, T0, M30.
 */
function analyzeExcellonContent(content: string): ExcellonAnalysis {
  const issues: string[] = [];
  const bounds = makeBounds();
  const tools = new Map<string, { code: string; diameter: number }>();
  const toolOrder: string[] = [];
  const used = new Map<string, number>();

  if (typeof content !== 'string' || content.trim().length === 0) {
    return {
      ok: false,
      issues: ['Excellon content is empty'],
      stats: { tools: [], hits: 0, bounds: null },
      toolHits: [],
    };
  }

  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  let sawM48 = false;
  let headerEnded = false;
  let sawM30 = false;
  let sawMetric = false;
  let currentTool: string | null = null;
  let hits = 0;

  for (let li = 0; li < lines.length; li += 1) {
    const rawLine = lines[li];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith(';')) continue;
    const semi = trimmed.indexOf(';');
    const code = (semi >= 0 ? trimmed.slice(0, semi) : trimmed).trim();
    if (!code) continue;
    const where = `line ${li + 1}`;

    if (sawM30) {
      issues.push(`Content found after M30 end-of-program (${where}: "${code.slice(0, 32)}")`);
      break;
    }

    if (!headerEnded) {
      if (code === 'M48') {
        if (sawM48) issues.push(`${where}: duplicate M48 header start`);
        sawM48 = true;
        continue;
      }
      if (code === '%' || code === 'M95') {
        if (!sawM48) issues.push(`${where}: drill header ended before M48`);
        headerEnded = true;
        continue;
      }
      if (/^FMAT,[12]$/.test(code)) continue;
      if (code === 'METRIC' || code === 'METRIC,TZ' || code === 'METRIC,LZ') {
        sawMetric = true;
        continue;
      }
      if (/^INCH/.test(code)) {
        issues.push(`${where}: INCH units are not supported by this validator (expected METRIC)`);
        continue;
      }
      const tm = /^T0*(\d+)C([0-9]*\.?[0-9]+)(?:[FS][0-9.]+)*$/.exec(code);
      if (tm) {
        const num = Number(tm[1]);
        const diameter = Number(tm[2]);
        const key = String(num);
        if (!(num > 0)) {
          issues.push(`${where}: tool code T${key} is invalid`);
          continue;
        }
        if (tools.has(key)) {
          issues.push(`${where}: duplicate tool definition T${key}`);
          continue;
        }
        if (!Number.isFinite(diameter) || diameter <= 0) {
          issues.push(`${where}: tool T${key} has an invalid diameter "${tm[2]}"`);
          continue;
        }
        tools.set(key, { code: `T${num}`, diameter });
        toolOrder.push(key);
        continue;
      }
      if (code.startsWith('T') && /^T0*\d+/.test(code)) {
        // tool definition with an unexpected suffix
        issues.push(`${where}: malformed tool definition "${code.slice(0, 32)}"`);
        continue;
      }
      if (/^[XY]/.test(code) || /^T0*\d+$/.test(code) || code === 'M30') {
        issues.push(`${where}: drill program content appeared before the % end-of-header marker`);
        // fall through and let the body logic handle it so the rest of the file is still checked
        headerEnded = true;
        if (code === 'M30') sawM30 = true;
        continue;
      }
      issues.push(`${where}: unrecognised header line "${code.slice(0, 40)}"`);
      continue;
    }

    // --- body ------------------------------------------------------------------------------------
    if (code === 'M30') {
      sawM30 = true;
      continue;
    }
    if (code === 'G90' || code === 'G05' || code === 'G01' || code === 'G00') continue;
    if (code === '%' || code === 'M95') {
      issues.push(`${where}: unexpected header terminator inside the drill body`);
      continue;
    }
    const tm = /^T0*(\d+)$/.exec(code);
    if (tm) {
      const num = Number(tm[1]);
      if (num === 0) {
        currentTool = null;
      } else {
        const key = String(num);
        if (!tools.has(key)) issues.push(`${where}: tool T${num} is selected but was not defined in the header`);
        currentTool = key;
      }
      continue;
    }
    const cm = /^X([+-]?\d+(?:\.\d+)?)Y([+-]?\d+(?:\.\d+)?)$/.exec(code);
    if (cm) {
      const x = Number(cm[1]);
      const y = Number(cm[2]);
      if (currentTool === null) {
        issues.push(`${where}: drill hit X${cm[1]}Y${cm[2]} occurs before any tool is selected`);
      } else {
        if (!tools.has(currentTool)) {
          issues.push(`${where}: drill hit uses undefined tool T${currentTool}`);
        }
        used.set(currentTool, (used.get(currentTool) ?? 0) + 1);
      }
      hits += 1;
      includePoint(bounds, x, y);
      continue;
    }
    if (/G85/.test(code)) {
      issues.push(`${where}: routed slots (G85) are not supported by this validator`);
      continue;
    }
    issues.push(`${where}: unrecognised Excellon line "${code.slice(0, 40)}"`);
  }

  if (!sawM48) issues.push('Missing M48 header start');
  if (!headerEnded) issues.push('Missing % end-of-header marker');
  if (!sawMetric) issues.push('Missing METRIC units declaration');
  if (!sawM30) issues.push('Missing M30 end-of-program command');
  for (const key of toolOrder) {
    if (!used.has(key)) issues.push(`Tool T${key} is defined but never used`);
  }

  const sortedTools = [...toolOrder]
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => {
      const t = tools.get(key)!;
      return { code: t.code, diameter: t.diameter };
    });

  return {
    ok: issues.length === 0,
    issues,
    stats: {
      tools: sortedTools,
      hits,
      bounds: finishBounds(bounds),
    },
    toolHits: sortedTools.map((t) => ({ code: t.code, diameter: t.diameter, hits: used.get(t.code.slice(1)) ?? 0 })),
  };
}

/**
 * Independently parse and structurally validate an Excellon 2 drill file (metric, decimal coordinates).
 * Handles the subset OpenPCB Preview emits: M48 header, FMAT,2, METRIC[,TZ], TnCd tool definitions, %,
 * G90, G05, Tn tool selection, X..Y.. hits with decimal mm coordinates, T0, M30.
 */
export function validateExcellon(content: string): ExcellonValidation {
  const a = analyzeExcellonContent(content);
  return { ok: a.ok, issues: a.issues, stats: a.stats };
}

/** Same as validateExcellon plus per-tool hit counts (used by the exporter's drill-tool cross-check). */
export function analyzeExcellon(content: string): ExcellonAnalysis {
  return analyzeExcellonContent(content);
}
