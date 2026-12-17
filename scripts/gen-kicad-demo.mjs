// SPDX-License-Identifier: Apache-2.0
// Generates OpenPCB AI's own self-authored, project-owned KiCad demo project
// (no third-party design data). Output: public/kicad-demo/*.kicad_pcb|.kicad_sch|project.json
// Run: node scripts/gen-kicad-demo.mjs
//
// Design: "OpenPCB 24V→5V 3A Buck Demo" — a 62 x 40 mm, 2-layer board with:
//   input terminal / fuse / TVS / caps → SOIC-8 buck controller → power inductor +
//   freewheel diode → output caps / terminal, plus EN/FB/BOOT passives, power/PG LEDs,
//   test points, 4 mounting holes, chamfered outline, 45° routed traces and a B.Cu GND pour.
// Everything is authored by this project (project-owned; bundled only with authorized OpenPCB AI releases).
//
// File format: compact KiCad S-expression (header `(version 20241229)`), accepted by KiCad
// WebView 2.0.5. The schematic uses the KiCad 9-style header used by the viewer's demo.
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('public', 'kicad-demo');
fs.mkdirSync(OUT, { recursive: true });

let u = 1;
const nextUuid = () => `00000000-0000-4000-8000-${(u++).toString(16).padStart(12, '0')}`;
const N = (n) => String(Math.round(n * 1000) / 1000);

/* ----------------------------------------------------------------------------
 * Pad registry: P[ref][padNumber] = [absX, absY]  (used by the router)
 * -------------------------------------------------------------------------- */
const P = {};
const reg = (ref, num, x, y) => {
  (P[ref] ||= {})[num] = [x, y];
};

/* ----------------------------------------------------------------------------
 * Footprint helpers (KiCad fp_* silk + pad syntax)
 * -------------------------------------------------------------------------- */
const silkLine = (x1, y1, x2, y2, w = 0.12) => `        (fp_line (start ${N(x1)} ${N(y1)}) (end ${N(x2)} ${N(y2)}) (stroke (width ${w}) (type solid)) (layer "F.SilkS") (uuid "${nextUuid()}"))`;
const silkRect = (x1, y1, x2, y2, w = 0.12) => `        (fp_rect (start ${N(x1)} ${N(y1)}) (end ${N(x2)} ${N(y2)}) (stroke (width ${w}) (type solid)) (fill no) (layer "F.SilkS") (uuid "${nextUuid()}"))`;
const silkCircle = (cx, cy, r, w = 0.12) => `        (fp_circle (center ${N(cx)} ${N(cy)}) (end ${N(cx + r)} ${N(cy)}) (stroke (width ${w}) (type solid)) (fill no) (layer "F.SilkS") (uuid "${nextUuid()}"))`;

function fpProp(name, val, x, y, layer = 'F.SilkS', hide = false, size = 0.9) {
  return `        (property "${name}" "${val}" (at ${N(x)} ${N(y)}) (layer "${layer}")${hide ? ' (hide yes)' : ''} (uuid "${nextUuid()}") (effects (font (size ${size} ${size}) (thickness ${N(size * 0.16)}))))`;
}
const fp = (lib, x, y, body) => `      (footprint "${lib}" (layer "F.Cu") (at ${N(x)} ${N(y)})\n        (uuid "${nextUuid()}")\n${body.join('\n')}\n      )`;

const smd = (num, shape, px, py, w, h, net) =>
  `        (pad "${num}" smd ${shape} (at ${N(px)} ${N(py)}) (size ${N(w)} ${N(h)}) (layers "F.Cu" "F.Mask" "F.Paste")${shape === 'roundrect' ? ' (roundrect_rratio 0.25)' : ''} (net "${net}") (uuid "${nextUuid()}"))`;
const thPad = (num, px, py, w, h, drill, net) =>
  `        (pad "${num}" thru_hole circle (at ${N(px)} ${N(py)}) (size ${N(w)} ${N(h)}) (drill ${N(drill)}) (layers "*.Cu" "*.Mask") (net "${net}") (uuid "${nextUuid()}"))`;

/* ----------------------------------------------------------------------------
 * Component builders
 * -------------------------------------------------------------------------- */

/** 2-pin terminal block, 5.08 mm pitch (through-hole). */
function addTerminal2(ref, val, x, y, nets, refDy = -6.6) {
  reg(ref, '1', x, y - 2.54);
  reg(ref, '2', x, y + 2.54);
  return fp('OpenPCB:TerminalBlock_1x02_P5.08mm', x, y, [
    fpProp('Reference', ref, 0, refDy, 'F.SilkS', false, 1.0),
    fpProp('Value', val, 0, 6.6, 'F.Fab', true, 0.9),
    thPad('1', 0, -2.54, 2.4, 2.4, 1.0, nets[0]),
    thPad('2', 0, 2.54, 2.4, 2.4, 1.0, nets[1]),
    silkRect(-3.4, -4.9, 3.4, 4.9, 0.14),
    silkLine(-3.4, 0, 3.4, 0, 0.12),
    silkCircle(-2.3, -4.0, 0.22, 0.1),
  ]);
}

/** 1206 fuse. */
function addFuse(ref, val, x, y, nets) {
  reg(ref, '1', x - 1.6, y);
  reg(ref, '2', x + 1.6, y);
  return fp('OpenPCB:Fuse_1206', x, y, [
    fpProp('Reference', ref, 0, -2.15, 'F.SilkS', false, 0.9),
    fpProp('Value', val, 0, 2.15, 'F.Fab', true, 0.9),
    smd('1', 'roundrect', -1.6, 0, 1.2, 1.6, nets[0]),
    smd('2', 'roundrect', 1.6, 0, 1.2, 1.6, nets[1]),
    silkRect(-0.95, -0.9, 0.95, 0.9, 0.12),
  ]);
}

/** SMA diode (TVS / Schottky). band='left' draws the cathode band at pad 1. */
function addDiodeSMA(ref, val, x, y, nets, band = 'left', refDy = -2.25) {
  reg(ref, '1', x - 2.3, y);
  reg(ref, '2', x + 2.3, y);
  const bx = band === 'left' ? -1.35 : 1.35;
  return fp('OpenPCB:D_SMA', x, y, [
    fpProp('Reference', ref, 0, refDy, 'F.SilkS', false, 0.9),
    fpProp('Value', val, 0, 2.25, 'F.Fab', true, 0.9),
    smd('1', 'roundrect', -2.3, 0, 1.9, 1.6, nets[0]),
    smd('2', 'roundrect', 2.3, 0, 1.9, 1.6, nets[1]),
    silkRect(-1.6, -1.15, 1.6, 1.15, 0.12),
    silkLine(bx, -1.15, bx, 1.15, 0.26),
  ]);
}

/** 1206 capacitor. */
function addCap1206(ref, val, x, y, nets, refDy = -2.2, refDx = 0) {
  reg(ref, '1', x - 1.6, y);
  reg(ref, '2', x + 1.6, y);
  return fp('OpenPCB:C_1206_3216Metric', x, y, [
    fpProp('Reference', ref, refDx, refDy, 'F.SilkS', false, 0.9),
    fpProp('Value', val, 0, 2.2, 'F.Fab', true, 0.9),
    smd('1', 'roundrect', -1.6, 0, 1.2, 1.6, nets[0]),
    smd('2', 'roundrect', 1.6, 0, 1.2, 1.6, nets[1]),
    silkLine(-0.95, -0.9, 0.95, -0.9, 0.12),
    silkLine(-0.95, 0.9, 0.95, 0.9, 0.12),
  ]);
}

/** 0603 resistor or capacitor. refDy lets callers move the reference out of crowded areas. */
function add0603(ref, val, x, y, nets, kind = 'R', refDx = 0, refDy = -1.55) {
  reg(ref, '1', x - 0.8, y);
  reg(ref, '2', x + 0.8, y);
  return fp(`OpenPCB:${kind === 'C' ? 'C' : 'R'}_0603_1608Metric`, x, y, [
    fpProp('Reference', ref, refDx, refDy, 'F.SilkS', false, 0.8),
    fpProp('Value', val, 0, 1.55, 'F.Fab', true, 0.8),
    smd('1', 'roundrect', -0.8, 0, 0.9, 0.9, nets[0]),
    smd('2', 'roundrect', 0.8, 0, 0.9, 0.9, nets[1]),
    silkLine(-0.35, -0.52, -0.35, 0.52, 0.1),
    silkLine(0.35, -0.52, 0.35, 0.52, 0.1),
  ]);
}

/** 0603 LED: pad 1 = anode (left), pad 2 = cathode (right, band). */
function addLed(ref, val, x, y, nets) {
  reg(ref, '1', x - 0.8, y);
  reg(ref, '2', x + 0.8, y);
  return fp('OpenPCB:LED_0603_1608Metric', x, y, [
    fpProp('Reference', ref, 0, -1.55, 'F.SilkS', false, 0.8),
    fpProp('Value', val, 0, 1.55, 'F.Fab', true, 0.8),
    smd('1', 'roundrect', -0.8, 0, 0.9, 0.9, nets[0]),
    smd('2', 'roundrect', 0.8, 0, 0.9, 0.9, nets[1]),
    silkLine(0.42, -0.52, 0.42, 0.52, 0.12),
    silkLine(-0.42, 0, -0.05, 0, 0.1),
  ]);
}

/** SOIC-8: pins 1-4 down the left side, pins 5-8 up the right side. */
function addSo8(ref, val, x, y, nets) {
  const leftY = [-1.905, -0.635, 0.635, 1.905];
  const rightY = [1.905, 0.635, -0.635, -1.905];
  const body = [
    fpProp('Reference', ref, 0, 4.15, 'F.SilkS', false, 1.0),
    fpProp('Value', val, 0, -4.15, 'F.Fab', true, 0.9),
    silkRect(-2.05, -2.55, 2.05, 2.55, 0.14),
    silkCircle(-1.72, -2.22, 0.2, 0.1),
  ];
  for (let i = 0; i < 4; i++) {
    reg(ref, String(i + 1), x - 2.7, y + leftY[i]);
    body.push(smd(String(i + 1), 'roundrect', -2.7, leftY[i], 1.4, 0.6, nets[i]));
  }
  for (let i = 0; i < 4; i++) {
    reg(ref, String(i + 5), x + 2.7, y + rightY[i]);
    body.push(smd(String(i + 5), 'roundrect', 2.7, rightY[i], 1.4, 0.6, nets[i + 4]));
  }
  return fp('OpenPCB:SOIC-8_3.9x4.9mm_P1.27mm', x, y, body);
}

/** 7 x 7 mm shielded power inductor (2 pads). */
function addInd(ref, val, x, y, nets) {
  reg(ref, '1', x - 2.9, y);
  reg(ref, '2', x + 2.9, y);
  return fp('OpenPCB:L_7x7mm', x, y, [
    fpProp('Reference', ref, 0, -4.9, 'F.SilkS', false, 1.0),
    fpProp('Value', val, 0, 4.9, 'F.Fab', true, 0.9),
    smd('1', 'rect', -2.9, 0, 2.4, 3.2, nets[0]),
    smd('2', 'rect', 2.9, 0, 2.4, 3.2, nets[1]),
    silkRect(-3.4, -3.4, 3.4, 3.4, 0.14),
    silkLine(-3.4, -3.4, -2.7, -2.7, 0.14),
  ]);
}

/** SMD electrolytic capacitor (6.3 mm can). pad 1 = +. */
function addElec(ref, val, x, y, nets) {
  reg(ref, '1', x - 2.6, y);
  reg(ref, '2', x + 2.6, y);
  return fp('OpenPCB:CP_Elec_6.3x5.4mm', x, y, [
    fpProp('Reference', ref, 0, -4.7, 'F.SilkS', false, 0.9),
    fpProp('Value', val, 0, 4.7, 'F.Fab', true, 0.9),
    smd('1', 'rect', -2.6, 0, 2.2, 2.0, nets[0]),
    smd('2', 'rect', 2.6, 0, 2.2, 2.0, nets[1]),
    silkCircle(0, 0, 3.15, 0.14),
    // '+' polarity mark near pad 1
    silkLine(-3.9, -2.5, -3.1, -2.5, 0.18),
    silkLine(-3.5, -2.9, -3.5, -2.1, 0.18),
  ]);
}

/** SMD test point. */
function addTp(ref, val, x, y, net) {
  reg(ref, '1', x, y);
  return fp('OpenPCB:TestPoint_D2.0mm', x, y, [
    fpProp('Reference', ref, 0, -2.15, 'F.SilkS', false, 0.8),
    fpProp('Value', val, 0, 2.15, 'F.Fab', true, 0.8),
    smd('1', 'circle', 0, 0, 2.0, 2.0, net),
    silkCircle(0, 0, 1.35, 0.12),
  ]);
}

/** Non-plated mounting hole. */
function addHole(ref, x, y) {
  return `      (footprint "OpenPCB:MountingHole_3.2mm" (layer "F.Cu") (at ${N(x)} ${N(y)})
        (uuid "${nextUuid()}")
        (property "Reference" "${ref}" (at 0 0) (layer "F.SilkS") (hide yes) (uuid "${nextUuid()}") (effects (font (size 0.8 0.8))))
        (pad "" np_thru_hole circle (at 0 0) (size 5.6 5.6) (drill 3.2) (layers "*.Cu" "*.Mask") (uuid "${nextUuid()}"))
        (fp_circle (center 0 0) (end 3.05 0) (stroke (width 0.14) (type solid)) (fill no) (layer "F.SilkS") (uuid "${nextUuid()}"))
      )`;
}

/* ----------------------------------------------------------------------------
 * Routing helpers
 * -------------------------------------------------------------------------- */
const SEGMENTS = [];
const VIAS = [];

/** Expand waypoints into Manhattan + 45° segments (diagonal first). */
function route(net, width, layer, pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const parts = [];
    if (Math.abs(dx) < 1e-6 || Math.abs(dy) < 1e-6) {
      parts.push([x1, y1, x2, y2]);
    } else {
      const m = Math.min(Math.abs(dx), Math.abs(dy));
      const mx = x1 + Math.sign(dx) * m;
      const my = y1 + Math.sign(dy) * m;
      parts.push([x1, y1, mx, my]);
      parts.push([mx, my, x2, y2]);
    }
    for (const [a, b, c, d] of parts) {
      if (Math.hypot(c - a, d - b) > 1e-4) SEGMENTS.push({ x1: a, y1: b, x2: c, y2: d, w: width, layer, net });
    }
  }
}
function via(net, x, y) {
  VIAS.push({ net, x, y });
}
/** Connect a GND pad to a nearby via (which drops to the B.Cu pour). */
function gndToVia(ref, pad, vx, vy, w = 0.5) {
  const p = P[ref][pad];
  route('GND', w, 'F.Cu', [p, [vx, vy]]);
  via('GND', vx, vy);
}

/* ----------------------------------------------------------------------------
 * Board + components
 * -------------------------------------------------------------------------- */
const BX0 = 10;
const BY0 = 10;
const BW = 62;
const BH = 40;
const CH = 3; // corner chamfer

const nets = ['', 'VIN_IN', 'VIN', 'GND', 'SW', 'VOUT', 'FB', 'EN', 'BOOT', 'PG', 'LED1_A', 'LED2_A'];
const netId = (name) => nets.indexOf(name);

const footprints = [
  // input
  addTerminal2('J1', 'VIN 24V', 14, 33, ['VIN_IN', 'GND']),
  addFuse('F1', '2A', 20, 30.46, ['VIN_IN', 'VIN']),
  addDiodeSMA('D1', 'SMAJ24A', 20, 35.54, ['VIN', 'GND'], 'left', 2.35),
  addCap1206('C1', '10uF', 25, 30.46, ['VIN', 'GND']),
  addElec('C2', '100uF', 26, 39.5, ['VIN', 'GND']),
  // controller + passives
  addSo8('U1', 'OPC-BUCK-3A', 35, 31, ['VIN', 'EN', 'GND', 'GND', 'SW', 'BOOT', 'FB', 'PG']),
  add0603('R3', '100k', 28.5, 30.365, ['VIN', 'EN'], 'R'),
  add0603('C3', '100nF', 41, 30.4, ['BOOT', 'SW'], 'C', 0, 3.6),
  add0603('R1', '24k', 43.5, 25, ['VOUT', 'FB'], 'R'),
  add0603('R2', '8.2k', 43.5, 28.5, ['FB', 'GND'], 'R'),
  // power stage
  addInd('L1', '4.7uH', 47, 32, ['SW', 'VOUT']),
  addDiodeSMA('D2', 'SS34', 48, 42, ['SW', 'GND'], 'left'),
  addCap1206('C4', '22uF', 56, 33, ['VOUT', 'GND'], 2.2),
  addCap1206('C5', '22uF', 56, 37.2, ['VOUT', 'GND'], 2.2, -2.4),
  addElec('C6', '47uF', 58, 44, ['VOUT', 'GND']),
  // output + indicators
  addTerminal2('J2', 'VOUT 5V', 68, 36, ['VOUT', 'GND'], -7.4),
  add0603('R4', '1k', 60, 20.5, ['VOUT', 'LED1_A'], 'R'),
  addLed('LED1', 'PWR', 63.5, 20.5, ['LED1_A', 'GND']),
  add0603('R5', '2.2k', 41, 20, ['PG', 'LED2_A'], 'R'),
  addLed('LED2', 'PG', 44, 20, ['LED2_A', 'GND']),
  // test points
  addTp('TP1', 'VIN', 22, 17, 'VIN'),
  addTp('TP2', 'VOUT', 47, 17, 'VOUT'),
  addTp('TP3', 'GND', 58, 17, 'GND'),
  // mounting holes
  addHole('MH1', 14, 14),
  addHole('MH2', 68, 14),
  addHole('MH3', 14, 46),
  addHole('MH4', 68, 46),
];

/* ------------------------------- power nets ------------------------------- */
// VIN_IN: J1.1 -> F1.1
route('VIN_IN', 1.0, 'F.Cu', [P.J1['1'], P.F1['1']]);
// VIN trunk: F1.2 -> up -> across -> U1.1
route('VIN', 0.9, 'F.Cu', [P.F1['2'], [21.6, 25.8], [32.3, 25.8], P.U1['1']]);
route('VIN', 0.45, 'F.Cu', [P.R3['1'], [27.7, 25.8]]);
route('VIN', 0.7, 'F.Cu', [P.C1['1'], [23.4, 25.8]]);
route('VIN', 0.7, 'F.Cu', [P.C2['1'], P.C1['1']]);
route('VIN', 0.6, 'F.Cu', [P.D1['1'], [21.6, 31.64], [21.6, 30.46]]);
route('VIN', 0.32, 'F.Cu', [P.TP1['1'], [22, 25.8]]);
// EN: R3.2 -> U1.2
route('EN', 0.28, 'F.Cu', [P.R3['2'], P.U1['2']]);
// SW: U1.5 -> L1.1; C3.2 tap; D2.1
route('SW', 1.2, 'F.Cu', [P.U1['5'], P.L1['1']]);
route('SW', 0.32, 'F.Cu', [P.C3['2'], [41.8, 32]]);
route('SW', 1.0, 'F.Cu', [P.L1['1'], P.D2['1']]);
// VOUT: L1.2 -> C4.1 -> C5.1 -> C6.1; C4.1 -> R4.1; C4.1 -> J2.1; R1.1; TP2
route('VOUT', 1.0, 'F.Cu', [P.L1['2'], P.C4['1']]);
route('VOUT', 0.9, 'F.Cu', [P.C4['1'], [54.4, 20.5], P.R4['1']]);
route('VOUT', 0.8, 'F.Cu', [P.C4['1'], P.C5['1']]);
route('VOUT', 0.9, 'F.Cu', [P.C5['1'], P.C6['1']]);
route('VOUT', 0.9, 'F.Cu', [[54.4, 30], [65, 30], [68, 33], P.J2['1']]);
route('VOUT', 0.35, 'F.Cu', [P.R1['1'], [42.7, 22.2], [54.4, 22.2]]);
route('VOUT', 0.32, 'F.Cu', [P.TP2['1'], [47, 22.2]]);

/* ------------------------------ signal nets ------------------------------ */
// BOOT: U1.6 -> C3.1
route('BOOT', 0.3, 'F.Cu', [P.U1['6'], P.C3['1']]);
// FB: U1.7 -> R2.1 -> R1.2
route('FB', 0.28, 'F.Cu', [P.U1['7'], P.R2['1'], P.R1['2']]);
// PG: U1.8 -> R5.1
route('PG', 0.28, 'F.Cu', [[37.7, 29.095], [38.8, 27.9], [38.8, 21.4], [40.2, 20]]);
// LED series nets
route('LED1_A', 0.28, 'F.Cu', [P.R4['2'], P.LED1['1']]);
route('LED2_A', 0.28, 'F.Cu', [P.R5['2'], P.LED2['1']]);

/* ------------------------------ GND to vias ------------------------------ */
gndToVia('J1', '2', 16.8, 38.4, 0.6);
gndToVia('D1', '2', 22.3, 37.4, 0.6);
gndToVia('C1', '2', 26.6, 33.8, 0.5);
gndToVia('C2', '2', 30.8, 39.5, 0.6);
gndToVia('U1', '3', 30.6, 31.635, 0.5);
gndToVia('U1', '4', 30.6, 32.905, 0.5);
gndToVia('R2', '2', 44.3, 30.4, 0.45);
gndToVia('D2', '2', 52.3, 42, 0.6);
gndToVia('C4', '2', 59.6, 33, 0.6);
gndToVia('C5', '2', 59.6, 37.2, 0.6);
gndToVia('C6', '2', 62.8, 44, 0.6);
gndToVia('J2', '2', 65.6, 38.54, 0.6);
gndToVia('LED1', '2', 66.1, 20.5, 0.4);
gndToVia('LED2', '2', 46.6, 20, 0.4);
route('GND', 0.35, 'F.Cu', [P.TP3['1'], [58, 18.8]]);
via('GND', 58, 18.8);

/* --------------------------- silkscreen / outline -------------------------- */
const silkTexts = [
  ['OPENPCB', 36, 13.0, 1.7, 0.3],
  ['24V / 5V 3A BUCK DEMO', 36, 15.2, 0.85, 0.15],
  ['J1 24V IN', 14, 42.3, 0.8, 0.14],
  ['J2 5V OUT', 68, 42.2, 0.8, 0.14],
  ['4.7uH', 51.2, 37.8, 0.8, 0.14],
  ['REV 1.0', 22, 47.6, 0.75, 0.13],
  ['NOT FOR MANUFACTURE', 40, 47.6, 0.75, 0.13],
];

const outline = [
  [10 + CH, 10],
  [10 + BW - CH, 10],
  [10 + BW, 10 + CH],
  [10 + BW, 10 + BH - CH],
  [10 + BW - CH, 10 + BH],
  [10 + CH, 10 + BH],
  [10, 10 + BH - CH],
  [10, 10 + CH],
];

const pourPts = [
  [13.2, 11.2],
  [68.8, 11.2],
  [70.8, 13.2],
  [70.8, 46.8],
  [68.8, 48.8],
  [13.2, 48.8],
  [11.2, 46.8],
  [11.2, 13.2],
];

const pcb = `(kicad_pcb (version 20241229) (generator "pcbnew")
      (general (thickness 1.6)) (paper "A4")
      (title_block (title "OpenPCB 24V/5V 3A Buck Demo Board") (date "2026-12-16") (rev "1.0") (company "OpenPCB AI Demo"))
      (layers (0 "F.Cu" signal) (31 "B.Cu" signal)
        (36 "B.SilkS" user "b.silkscreen") (37 "F.SilkS" user "f.silkscreen")
        (34 "B.Mask" user) (35 "F.Mask" user) (44 "Edge.Cuts" user) (46 "F.CrtYd" user))
      (setup (pad_to_mask_clearance 0))
      (net 0 "")${nets.slice(1).map((n) => ` (net ${netId(n)} "${n}")`).join('')}
${outline.map(([x, y], i) => {
  const [nx, ny] = outline[(i + 1) % outline.length];
  return `      (gr_line (start ${N(x)} ${N(y)}) (end ${N(nx)} ${N(ny)}) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts") (uuid "${nextUuid()}"))`;
}).join('\n')}
${silkTexts.map(([txt, x, y, sz, th]) => `      (gr_text "${txt}" (at ${N(x)} ${N(y)}) (layer "F.SilkS") (uuid "${nextUuid()}") (effects (font (size ${sz} ${sz}) (thickness ${th}))))`).join('\n')}
${footprints.join('\n')}
${SEGMENTS.map((s) => `      (segment (start ${N(s.x1)} ${N(s.y1)}) (end ${N(s.x2)} ${N(s.y2)}) (width ${N(s.w)}) (layer "${s.layer}") (net ${netId(s.net)}) (uuid "${nextUuid()}"))`).join('\n')}
${VIAS.map((v) => `      (via (at ${N(v.x)} ${N(v.y)}) (size 0.7) (drill 0.35) (layers "F.Cu" "B.Cu") (net ${netId(v.net)}) (uuid "${nextUuid()}"))`).join('\n')}
      (zone (net ${netId('GND')}) (net_name "GND") (layer "B.Cu") (uuid "${nextUuid()}")
        (hatch edge 0.5)
        (connect_pads (clearance 0.3))
        (min_thickness 0.3)
        (filled_areas_thickness no)
        (fill yes (thermal_gap 0.4) (thermal_bridge_width 0.5))
        (polygon (pts ${pourPts.map(([x, y]) => `(xy ${N(x)} ${N(y)})`).join(' ')}))
        (filled_polygon (layer "B.Cu") (pts ${pourPts.map(([x, y]) => `(xy ${N(x)} ${N(y)})`).join(' ')}))
      ))
`;
fs.writeFileSync(path.join(OUT, 'OpenPCB-Demo.kicad_pcb'), pcb, 'utf8');

/* ----------------------------------------------------------------------------
 * Schematic (single sheet)
 * -------------------------------------------------------------------------- */

const libSymbols = `
  (symbol "Demo:R" (pin_numbers (hide yes)) (pin_names (offset 0)) (in_bom yes) (on_board yes)
    (property "Reference" "R" (at 2.032 0 90) (effects (font (size 1.27 1.27))))
    (property "Value" "R" (at 0 0 90) (effects (font (size 1.27 1.27))))
    (symbol "R_0_1" (rectangle (start -1.016 -2.54) (end 1.016 2.54) (stroke (width 0.254) (type default)) (fill (type none))))
    (symbol "R_1_1"
      (pin passive line (at 0 3.81 270) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin passive line (at 0 -3.81 90) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
  (symbol "Demo:C" (pin_numbers (hide yes)) (pin_names (offset 0)) (in_bom yes) (on_board yes)
    (property "Reference" "C" (at 2.54 0 90) (effects (font (size 1.27 1.27))))
    (property "Value" "C" (at 0 0 90) (effects (font (size 1.27 1.27))))
    (symbol "C_0_1" (polyline (pts (xy -2.032 0.762) (xy 2.032 0.762)) (stroke (width 0.508) (type default)) (fill (type none)))
      (polyline (pts (xy -2.032 -0.762) (xy 2.032 -0.762)) (stroke (width 0.508) (type default)) (fill (type none))))
    (symbol "C_1_1"
      (pin passive line (at 0 3.81 270) (length 2.794) (name "~" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin passive line (at 0 -3.81 90) (length 2.794) (name "~" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
  (symbol "Demo:L" (pin_numbers (hide yes)) (pin_names (offset 0)) (in_bom yes) (on_board yes)
    (property "Reference" "L" (at 0 0 90) (effects (font (size 1.27 1.27))))
    (property "Value" "L" (at 2.54 0 90) (effects (font (size 1.27 1.27))))
    (symbol "L_0_1" (arc (start -2.54 0) (mid 0 1.27) (end 2.54 0) (stroke (width 0.254) (type default)) (fill (type none))))
    (symbol "L_1_1"
      (pin passive line (at 0 3.81 270) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin passive line (at 0 -3.81 90) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
  (symbol "Demo:D" (pin_numbers (hide yes)) (pin_names (offset 0)) (in_bom yes) (on_board yes)
    (property "Reference" "D" (at 0 2.54 0) (effects (font (size 1.27 1.27))))
    (property "Value" "D" (at 0 -2.54 0) (effects (font (size 1.27 1.27))))
    (symbol "D_0_1" (polyline (pts (xy -1.27 1.27) (xy 1.27 0) (xy -1.27 -1.27) (xy -1.27 1.27)) (stroke (width 0.254) (type default)) (fill (type none)))
      (polyline (pts (xy 1.27 1.27) (xy 1.27 -1.27)) (stroke (width 0.254) (type default)) (fill (type none))))
    (symbol "D_1_1"
      (pin passive line (at 0 3.81 270) (length 2.54) (name "~" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin passive line (at 0 -3.81 90) (length 2.54) (name "~" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
  (symbol "Demo:U" (pin_names (offset 1.016)) (in_bom yes) (on_board yes)
    (property "Reference" "U" (at 0 6.35 0) (effects (font (size 1.27 1.27))))
    (property "Value" "U" (at 0 -6.35 0) (effects (font (size 1.27 1.27))))
    (symbol "U_0_1" (rectangle (start -7.62 -5.08) (end 7.62 5.08) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "U_1_1"
      (pin input line (at -11.43 2.54 0) (length 3.81) (name "VIN" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin input line (at -11.43 -2.54 0) (length 3.81) (name "EN" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))
      (pin input line (at 11.43 2.54 180) (length 3.81) (name "SW" (effects (font (size 1.27 1.27)))) (number "3" (effects (font (size 1.27 1.27)))))
      (pin output line (at 11.43 -2.54 180) (length 3.81) (name "VOUT" (effects (font (size 1.27 1.27)))) (number "4" (effects (font (size 1.27 1.27)))))
      (pin power_in line (at 0 -9.144 90) (length 4.064) (name "GND" (effects (font (size 1.27 1.27)))) (number "5" (effects (font (size 1.27 1.27)))))))
  (symbol "Demo:Conn" (pin_names (offset 1.016)) (in_bom yes) (on_board yes)
    (property "Reference" "J" (at 0 2.54 0) (effects (font (size 1.27 1.27))))
    (property "Value" "J" (at 0 -2.54 0) (effects (font (size 1.27 1.27))))
    (symbol "Conn_0_1" (rectangle (start -1.27 -2.54) (end 1.27 2.54) (stroke (width 0.254) (type default)) (fill (type none))))
    (symbol "Conn_1_1"
      (pin passive line (at -3.81 1.27 0) (length 2.54) (name "1" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin passive line (at -3.81 -1.27 0) (length 2.54) (name "2" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
`;

function sym(libId, ref, value, x, y, fpPath = '') {
  return `  (symbol (lib_id "Demo:${libId}") (at ${x} ${y} 0) (unit 1) (in_bom yes) (on_board yes) (dnp no) (uuid "${nextUuid()}")
    (property "Reference" "${ref}" (at ${x} ${y - 6} 0) (effects (font (size 1.27 1.27))))
    (property "Value" "${value}" (at ${x} ${y + 6} 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "${fpPath}" (at ${x} ${y} 0) (effects (font (size 1.27 1.27)) (hide yes)))
    (property "Datasheet" "" (at ${x} ${y} 0) (effects (font (size 1.27 1.27)) (hide yes)))
    (pin "1" (uuid "${nextUuid()}"))
    (pin "2" (uuid "${nextUuid()}"))
    (pin "3" (uuid "${nextUuid()}"))
    (pin "4" (uuid "${nextUuid()}"))
    (pin "5" (uuid "${nextUuid()}"))
    (instances (project "OpenPCB-Demo" (path "/" (reference "${ref}") (unit 1))))
  )`;
}

const wires = [
  ['48.19', '55.27', '60.57', '55.27'],
  ['60.57', '55.27', '60.57', '46.27'],
  ['60.57', '46.27', '72.57', '46.27'],
  ['72.57', '51.35', '60.57', '51.35'],
  ['60.57', '51.35', '60.57', '30.0'],
  ['60.57', '30.0', '48.0', '30.0'],
  ['95.43', '46.27', '106.0', '46.27'],
  ['106.0', '46.27', '106.0', '30.0'],
  ['106.0', '30.0', '110.0', '30.0'],
  ['95.43', '51.35', '106.0', '51.35'],
  ['106.0', '51.35', '106.0', '70.0'],
  ['106.0', '70.0', '150.0', '70.0'],
  ['84.0', '60.29', '84.0', '66.0'],
  ['130.0', '50.0', '130.0', '70.0'],
  ['130.0', '30.0', '142.0', '30.0'],
];
const labels = [
  ['VIN', '48.19', '55.27'],
  ['EN', '48.0', '30.0'],
  ['SW', '110.0', '30.0'],
  ['VOUT', '142.0', '30.0'],
  ['GND', '84.0', '66.0'],
];

const sch = `(kicad_sch
  (version 20250114)
  (generator "eeschema")
  (uuid "${nextUuid()}")
  (paper "A5")
  (title_block (title "OpenPCB 24V/5V 3A Buck Demo") (date "2026-12-16") (rev "1.0") (company "OpenPCB AI Demo"))
  (lib_symbols
${libSymbols}
  )
${sym('Conn', 'J1', 'VIN 24V', 44.38, 56.54, 'OpenPCB:TerminalBlock_1x02_P5.08mm')}
${sym('U', 'U1', 'OPC-BUCK-3A', 84.0, 49.3, 'OpenPCB:SOIC-8_3.9x4.9mm_P1.27mm')}
${sym('C', 'C1', '10uF', 60.57, 46.27, 'OpenPCB:C_1206_3216Metric')}
${sym('C', 'C2', '22uF', 130.0, 52.0, 'OpenPCB:C_1206_3216Metric')}
${sym('R', 'R1', '100k', 48.0, 26.0, 'OpenPCB:R_0603_1608Metric')}
${sym('R', 'R2', '20k', 120.0, 30.0, 'OpenPCB:R_0603_1608Metric')}
${sym('L', 'L1', '4.7uH', 110.0, 26.0, 'OpenPCB:L_7x7mm')}
${sym('D', 'D1', 'SS34', 120.0, 46.27, 'OpenPCB:D_SMA')}
${sym('Conn', 'J2', 'VOUT 5V', 152.62, 70.0, 'OpenPCB:TerminalBlock_1x02_P5.08mm')}
${wires.map(([x1, y1, x2, y2]) => `  (wire (pts (xy ${x1} ${y1}) (xy ${x2} ${y2})) (stroke (width 0) (type default)) (uuid "${nextUuid()}"))`).join('\n')}
${labels.map(([n, x, y]) => `  (label "${n}" (at ${x} ${y} 0) (effects (font (size 1.27 1.27)) (justify left bottom)) (uuid "${nextUuid()}"))`).join('\n')}
  (sheet_instances (path "/" (page "1")))
)`;
fs.writeFileSync(path.join(OUT, 'OpenPCB-Demo.kicad_sch'), sch, 'utf8');

const manifest = {
  entry: 'OpenPCB-Demo.kicad_pcb',
  files: [
    { path: 'OpenPCB-Demo.kicad_pcb', url: './OpenPCB-Demo.kicad_pcb' },
    { path: 'OpenPCB-Demo.kicad_sch', url: './OpenPCB-Demo.kicad_sch' },
  ],
};
fs.writeFileSync(path.join(OUT, 'project.json'), JSON.stringify(manifest, null, 2), 'utf8');

fs.writeFileSync(
  path.join(OUT, 'README.md'),
  `# OpenPCB Demo Board (self-authored, project-owned)

A 62 x 40 mm, 2-layer "24V → 5V 3A buck converter" demo board authored by the OpenPCB AI
project itself (generated by \`scripts/gen-kicad-demo.mjs\`). It is **not** derived from any
third-party design.

- \`OpenPCB-Demo.kicad_pcb\`: 27 parts (2 terminal blocks, fuse, 2 SMA diodes, 6 capacitors,
  1 power inductor, 1 SOIC-8 controller, 5 resistors, 2 LEDs, 3 test points, 4 mounting
  holes); 45-degree routed F.Cu traces, B.Cu GND pour (filled), vias, chamfered outline,
  silkscreen reference designators, polarity marks and title text.
- \`OpenPCB-Demo.kicad_sch\`: A5 single-sheet schematic (connectors, U1, R/C/L/D, wires, labels).
- \`project.json\`: project manifest for the KiCad WebView viewer.

SPDX-License-Identifier: Apache-2.0

License: project-owned OpenPCB AI demo asset, licensed under the Apache License, Version 2.0
(see root LICENSE and NOTICE). It is not a third-party asset and is bundled with OpenPCB AI
releases as an example. It is **UI demo data** — not a validated electronic design and not for
manufacturing.
`,
  'utf8',
);

console.log('generated public/kicad-demo/:');
for (const f of fs.readdirSync(OUT)) console.log(' ', f, fs.statSync(path.join(OUT, f)).size);
