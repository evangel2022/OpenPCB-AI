// SPDX-License-Identifier: Apache-2.0
// Standard electronic schematic symbol geometry (IEC/ANSI-style), project-owned vector
// definitions drawn for OpenPCB AI. Units: mm (converted to nm by the `mm` helper).
//
// These are standardized schematic symbols (resistor, capacitor, inductor, diode, LED,
// MOSFET, op-amp, DC-DC controller IC, connectors, power/GND flags). They are authored
// from public, textbook-standard symbol conventions and are NOT copied from any
// third-party library (see docs/ASSETS_LICENSES.md).
//
// COORDINATE CONVENTION (matches the schematic renderer):
//   - Symbol origin (0,0) is the body centre; +Y is DOWN on screen.
//   - A pin's (x, y) is its CONNECTION POINT (the outer end where a wire attaches).
//   - `orientation` is the direction the pin stub travels FROM the connection point
//     TOWARD the body: 'top' → -X? No: 'top' → -Y (upward), 'bottom' → +Y (downward),
//     'left' → -X (leftward), 'right' → +X (rightward).
//   - `pin.length` is the stub length (body edge sits at connection + length * direction).
import type { Pin, SymbolShape } from '../model/entities';
import { mm } from '../model/geometry';

const R = (x: number, y: number, w: number, h: number, fill = false): SymbolShape => ({ kind: 'rect', x: mm(x), y: mm(y), w: mm(w), h: mm(h), fill });
const PL = (pts: Array<[number, number]>, close = false, fill = false): SymbolShape => ({
  kind: 'polyline',
  points: pts.map(([x, y]) => ({ x: mm(x), y: mm(y) })),
  close,
  fill,
});
const C = (x: number, y: number, r: number, fill = false): SymbolShape => ({ kind: 'circle', x: mm(x), y: mm(y), r: mm(r), fill });
const A = (x: number, y: number, r: number, start: number, end: number): SymbolShape => ({ kind: 'arc', x: mm(x), y: mm(y), r: mm(r), start, end });

export const mkPin = (
  number: string,
  name: string,
  x: number,
  y: number,
  orientation: Pin['orientation'],
  electricalType: Pin['electricalType'] = 'passive',
  length = 2.54,
): Pin => ({
  id: `pin:${number}:${name}:${x}:${y}`,
  number,
  name,
  x: mm(x),
  y: mm(y),
  orientation,
  electricalType,
  length: mm(length),
});

/* ------------------------------------------------------------------------- */
/* Device symbols (connection points = outer ends; stubs point toward body)  */
/* ------------------------------------------------------------------------- */

/** IEC 60617 resistor: rectangular body 1.6 × 4.4 mm, vertical. Pin 1 top (connection y=+3.81), pin 2 bottom (y=-3.81). */
export const resistorShapes = (): SymbolShape[] => [R(-0.8, -2.2, 1.6, 4.4)];
export const resistorPins = (): Pin[] => [mkPin('1', '~', 0, 3.81, 'top'), mkPin('2', '~', 0, -3.81, 'bottom')];

/** Non-polarized capacitor: two parallel plates (gap 0.8 mm), body ±0.45 mm. */
export const capacitorShapes = (): SymbolShape[] => [PL([[-1.7, -0.45], [1.7, -0.45]]), PL([[-1.7, 0.45], [1.7, 0.45]])];
export const capacitorPins = (): Pin[] => [mkPin('1', '~', 0, 3.81, 'top'), mkPin('2', '~', 0, -3.81, 'bottom')];

/** Polarized capacitor: straight plate + curved plate + '+' marker. */
export const capacitorPolShapes = (): SymbolShape[] => [
  PL([[-1.7, -0.45], [1.7, -0.45]]),
  A(0, 1.0, 2.4, Math.PI * 1.2, Math.PI * 1.8),
  PL([[-1.0, -2.6], [-0.2, -2.6]]),
  PL([[-0.6, -3.0], [-0.6, -2.2]]),
];
export const capacitorPolPins = (): Pin[] => [mkPin('1', '+', 0, 3.81, 'top'), mkPin('2', '-', 0, -3.81, 'bottom')];

/** Inductor: four half-loop arcs on a vertical axis (body spans y -2.55..2.5). */
export const inductorShapes = (): SymbolShape[] => [
  A(0, -1.9, 0.65, -Math.PI / 2, Math.PI / 2),
  A(0, -0.65, 0.65, -Math.PI / 2, Math.PI / 2),
  A(0, 0.6, 0.65, -Math.PI / 2, Math.PI / 2),
  A(0, 1.85, 0.65, -Math.PI / 2, Math.PI / 2),
];
export const inductorPins = (): Pin[] => [mkPin('1', '~', 0, 3.81, 'top'), mkPin('2', '~', 0, -3.81, 'bottom')];

/** Diode (horizontal): triangle pointing LEFT + cathode bar on the LEFT.
 *  Pin 1 = K (cathode, connection at x=-3.81), pin 2 = A (anode, connection at x=+3.81). */
export const diodeShapes = (): SymbolShape[] => [
  PL([[1.2, -1.4], [1.2, 1.4], [-1.2, 0], [1.2, -1.4]], true, true),
  PL([[-1.2, -1.4], [-1.2, 1.4]]),
];
export const diodePins = (): Pin[] => [mkPin('1', 'K', -3.81, 0, 'left'), mkPin('2', 'A', 3.81, 0, 'right')];

/** LED: diode (triangle pointing left, cathode bar left) + two emission arrows. */
export const ledShapes = (): SymbolShape[] => [
  PL([[1.2, -1.4], [1.2, 1.4], [-1.2, 0], [1.2, -1.4]], true, true),
  PL([[-1.2, -1.4], [-1.2, 1.4]]),
  PL([[0.6, -2.0], [1.8, -3.0]]),
  PL([[1.8, -3.0], [1.2, -2.9]]),
  PL([[1.8, -3.0], [1.9, -2.4]]),
  PL([[1.4, -1.6], [2.6, -2.6]]),
  PL([[2.6, -2.6], [2.0, -2.5]]),
  PL([[2.6, -2.6], [2.7, -2.0]]),
];
export const ledPins = (): Pin[] => [mkPin('1', 'K', -3.81, 0, 'left'), mkPin('2', 'A', 3.81, 0, 'right')];

/** Schottky diode: hooked cathode bar (padlock style hooks at the cathode bar ends). */
export const schottkyShapes = (): SymbolShape[] => [
  PL([[1.2, -1.4], [1.2, 1.4], [-1.2, 0], [1.2, -1.4]], true, true),
  PL([[-1.2, -1.4], [-1.2, 1.4]]),
  PL([[-1.2, -1.4], [-0.7, -1.4]]),
  PL([[-1.2, 1.4], [-1.7, 1.4]]),
];
export const schottkyPins = (): Pin[] => [mkPin('1', 'K', -3.81, 0, 'left'), mkPin('2', 'A', 3.81, 0, 'right')];

/**
 * N-channel MOSFET, enhancement mode. Convention: G on the left, D top, S bottom.
 * Connection points are placed at the gate lead end (left) and the vertical channel ends.
 */
export const mosfetShapes = (): SymbolShape[] => [
  PL([[-2.6, -0.9], [-2.6, 0.9]]), // gate lead
  PL([[-2.6, 0], [-1.6, 0]]), // gate connection
  PL([[-1.6, -1.8], [-1.6, 1.8]]), // gate plate
  PL([[-1.1, 1.8], [-1.1, 2.9]]), // drain channel bar top
  PL([[-1.1, 0.2], [-1.1, -0.2]]), // channel bar middle
  PL([[-1.1, -1.8], [-1.1, -2.9]]), // source channel bar bottom
  PL([[-1.1, 2.9], [0.5, 2.9], [0.5, 2.54]]), // drain lead
  PL([[-1.1, -2.9], [0.5, -2.9], [0.5, -2.54]]), // source lead
  PL([[-1.1, 0], [-0.4, 0.45], [-0.4, -0.45], [-1.1, 0]], true, true),
];
export const mosfetPins = (): Pin[] => [
  // Connection points at the outer ends; stub direction points toward the body.
  // 1 = G (left, stub goes right), 2 = S (bottom, stub goes up), 3 = D (top, stub goes down)
  mkPin('1', 'G', -5.08, 0, 'right', 'input'),
  mkPin('2', 'S', 0.5, 5.08, 'top'),
  mkPin('3', 'D', 0.5, -5.08, 'bottom'),
];

/** Operational amplifier (triangle). Pins: 1=-IN, 2=+IN, 3=OUT. */
export const opampShapes = (): SymbolShape[] => [PL([[-3.2, -3.8], [-3.2, 3.8], [3.8, 0], [-3.2, -3.8]], true, true)];
export const opampPins = (): Pin[] => [
  mkPin('1', '-', -7.62, -2.54, 'right', 'input'),
  mkPin('2', '+', -7.62, 2.54, 'right', 'input'),
  mkPin('3', 'OUT', 7.62, 0, 'left', 'output'),
];

/** DC-DC synchronous buck controller (7 pins: VIN, EN, FB, GND, PG, BOOT, SW). Body 20.32 × 15.24 mm. */
export const buckControllerShapes = (): SymbolShape[] => [R(-10.16, -7.62, 20.32, 15.24)];
export const buckControllerPins = (): Pin[] => [
  // Connection points = where the existing demo wires attach (U1 @ 46,40):
  // VIN (35.84, 34.92) top-left, EN (35.84, 40), FB (35.84, 45.08) bottom-left,
  // GND (43.46, 52.7) bottom, PG (56.16, 34.92) top-right, BOOT (56.16, 40), SW (56.16, 45.08).
  mkPin('1', 'VIN', -10.16, -5.08, 'right', 'power'),
  mkPin('2', 'EN', -10.16, 0, 'right', 'input'),
  mkPin('3', 'FB', -10.16, 5.08, 'right', 'input'),
  mkPin('4', 'GND', -2.54, 12.7, 'top', 'power'),
  mkPin('5', 'PG', 10.16, -5.08, 'left', 'output'),
  mkPin('6', 'BOOT', 10.16, 0, 'left', 'output'),
  mkPin('7', 'SW', 10.16, 5.08, 'left', 'output'),
];

/** 2-pin screw terminal connector (2 poles, pitch 5.08 mm). Connection points sit at
 *  (0, ±2.54); the stub runs right to the body (x 2.54..7.62). */
export const connScrewShapes = (): SymbolShape[] => [
  R(2.54, -3.81, 5.08, 7.62),
  C(5.08, -2.54, 0.85),
  C(5.08, 2.54, 0.85),
  PL([[4.73, -2.54], [5.43, -2.54]]),
  PL([[5.08, -2.89], [5.08, -2.19]]),
  PL([[4.73, 2.54], [5.43, 2.54]]),
  PL([[5.08, 2.19], [5.08, 2.89]]),
];
export const connScrewPins = (): Pin[] => [mkPin('1', 'Pin_1', 0, -2.54, 'right'), mkPin('2', 'Pin_2', 0, 2.54, 'right')];

/** 2-pin pin header connector (2 poles). Connection points at (0, ±2.54), body x 2.54..7.62. */
export const connHeaderShapes = (): SymbolShape[] => [
  R(2.54, -3.81, 5.08, 7.62),
  R(2.84, -3.33, 1.3, 1.3),
  R(2.84, 2.03, 1.3, 1.3),
  PL([[4.14, -2.68], [6.14, -2.68]]),
  PL([[4.14, 2.68], [6.14, 2.68]]),
];
export const connHeaderPins = (): Pin[] => [mkPin('1', 'Pin_1', 0, -2.54, 'right'), mkPin('2', 'Pin_2', 0, 2.54, 'right')];

/** Test point: circle with a small cross; pin connects from below. */
export const testPointShapes = (): SymbolShape[] => [C(0, 0, 1.1), PL([[-0.5, 0], [0.5, 0]]), PL([[0, -0.5], [0, 0.5]])];
export const testPointPins = (): Pin[] => [mkPin('1', 'TP', 0, 2.54, 'top')];

/** Fuse: rectangular body with end bars. */
export const fuseShapes = (): SymbolShape[] => [R(-0.8, -2.2, 1.6, 4.4)];
export const fusePins = (): Pin[] => [mkPin('1', '~', 0, 3.81, 'top'), mkPin('2', '~', 0, -3.81, 'bottom')];
