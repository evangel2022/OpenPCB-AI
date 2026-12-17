// SPDX-License-Identifier: Apache-2.0
// Demo component library: symbols, footprints and components.
// ALL data is illustrative. Pin/pad numbers and ratings are DEMO values and are not validated.
import type {
  LibraryComponent,
  LibraryData,
  LibraryFootprint,
  LibrarySymbol,
  Pad,
  Symbol,
  SilkscreenShape,
} from '../model/entities';
import { mm } from '../model/geometry';
import {
  resistorShapes, resistorPins,
  capacitorShapes, capacitorPins,
  capacitorPolShapes, capacitorPolPins,
  inductorShapes, inductorPins,
  diodeShapes, diodePins,
  schottkyShapes, schottkyPins,
  ledShapes, ledPins,
  mosfetShapes, mosfetPins,
  opampShapes, opampPins,
  buckControllerShapes, buckControllerPins,
  connScrewShapes, connScrewPins,
  connHeaderShapes, connHeaderPins,
  testPointShapes, testPointPins,
  fuseShapes, fusePins,
} from './symbolGeometry';

/* ----------------------------------------------------------------------------
 * Symbols — standardized IEC/ANSI-style schematic symbols, project-authored
 * vector geometry (see src/core/data/symbolGeometry.ts and docs/ASSETS_LICENSES.md).
 * -------------------------------------------------------------------------- */

export const symbolDefinitions: Symbol[] = [
  {
    id: 'sym:resistor',
    libraryId: 'lib:device',
    name: 'Device:R',
    referencePrefix: 'R',
    description: 'Resistor, IEC rectangle symbol',
    pins: resistorPins(),
    shapes: resistorShapes(),
    keywords: ['resistor', 'R'],
    defaultFootprintId: 'fp:0603',
  },
  {
    id: 'sym:capacitor',
    libraryId: 'lib:device',
    name: 'Device:C',
    referencePrefix: 'C',
    description: 'Capacitor, non-polarized',
    pins: capacitorPins(),
    shapes: capacitorShapes(),
    keywords: ['capacitor', 'C'],
    defaultFootprintId: 'fp:0603',
  },
  {
    id: 'sym:capacitor-polarized',
    libraryId: 'lib:device',
    name: 'Device:C_Polarized',
    referencePrefix: 'C',
    description: 'Polarized capacitor (electrolytic/tantalum)',
    pins: capacitorPolPins(),
    shapes: capacitorPolShapes(),
    keywords: ['capacitor', 'polarized', 'tantalum', 'C'],
    defaultFootprintId: 'fp:1206',
  },
  {
    id: 'sym:inductor',
    libraryId: 'lib:device',
    name: 'Device:L',
    referencePrefix: 'L',
    description: 'Inductor, 4 half-loop arcs',
    pins: inductorPins(),
    shapes: inductorShapes(),
    keywords: ['inductor', 'L'],
    defaultFootprintId: 'fp:ind-shielded',
  },
  {
    id: 'sym:diode',
    libraryId: 'lib:device',
    name: 'Device:D',
    referencePrefix: 'D',
    description: 'Diode (anode right, cathode left)',
    pins: diodePins(),
    shapes: diodeShapes(),
    keywords: ['diode', 'D'],
    defaultFootprintId: 'fp:sma',
  },
  {
    id: 'sym:schottky',
    libraryId: 'lib:device',
    name: 'Device:D_Schottky',
    referencePrefix: 'D',
    description: 'Schottky diode (hooked cathode bar)',
    pins: schottkyPins(),
    shapes: schottkyShapes(),
    keywords: ['diode', 'schottky', 'rectifier', 'D'],
    defaultFootprintId: 'fp:sma',
  },
  {
    id: 'sym:led',
    libraryId: 'lib:device',
    name: 'Device:LED',
    referencePrefix: 'D',
    description: 'Light-emitting diode',
    pins: ledPins(),
    shapes: ledShapes(),
    keywords: ['led', 'diode', 'D'],
    defaultFootprintId: 'fp:0603',
  },
  {
    id: 'sym:mosfet-n',
    libraryId: 'lib:device',
    name: 'Device:Q_NMOS',
    referencePrefix: 'Q',
    description: 'N-channel MOSFET, enhancement mode',
    pins: mosfetPins(),
    shapes: mosfetShapes(),
    keywords: ['mosfet', 'nmos', 'Q'],
    defaultFootprintId: 'fp:so8',
  },
  {
    id: 'sym:opamp',
    libraryId: 'lib:device',
    name: 'Amplifier_Operational:OpAmp',
    referencePrefix: 'U',
    description: 'Operational amplifier (triangle symbol)',
    pins: opampPins(),
    shapes: opampShapes(),
    keywords: ['opamp', 'amplifier', 'comparator', 'U'],
    defaultFootprintId: 'fp:so8',
  },
  {
    id: 'sym:ic',
    libraryId: 'lib:device',
    name: 'Regulator_Switching:BuckController',
    referencePrefix: 'U',
    description: 'Synchronous buck controller (7 pins)',
    pins: buckControllerPins(),
    shapes: buckControllerShapes(),
    keywords: ['ic', 'buck', 'dc-dc', 'regulator', 'U'],
    defaultFootprintId: 'fp:so8',
  },
  {
    id: 'sym:conn-2',
    libraryId: 'lib:device',
    name: 'Connector:Conn_01x02',
    referencePrefix: 'J',
    description: '2-pin pin header',
    pins: connHeaderPins(),
    shapes: connHeaderShapes(),
    keywords: ['connector', 'J'],
    defaultFootprintId: 'fp:conn-2',
  },
  {
    id: 'sym:conn-2-screw',
    libraryId: 'lib:device',
    name: 'Connector:Screw_Terminal_01x02',
    referencePrefix: 'J',
    description: '2-pin screw terminal',
    pins: connScrewPins(),
    shapes: connScrewShapes(),
    keywords: ['connector', 'screw', 'terminal', 'J'],
    defaultFootprintId: 'fp:conn-2',
  },
  {
    id: 'sym:testpoint',
    libraryId: 'lib:device',
    name: 'Connector:TestPoint',
    referencePrefix: 'TP',
    description: 'Test point',
    pins: testPointPins(),
    shapes: testPointShapes(),
    keywords: ['testpoint', 'TP'],
    defaultFootprintId: 'fp:testpoint',
  },
  {
    id: 'sym:fuse',
    libraryId: 'lib:device',
    name: 'Device:Fuse',
    referencePrefix: 'F',
    description: 'Fuse',
    pins: fusePins(),
    shapes: fuseShapes(),
    keywords: ['fuse', 'F'],
    defaultFootprintId: 'fp:0603',
  },
];

export const symbolById = (id: string): Symbol | undefined => symbolDefinitions.find((s) => s.id === id);

/* ----------------------------------------------------------------------------
 * Footprints (library definitions -> board instances)
 * -------------------------------------------------------------------------- */

export interface FootprintDef {
  id: string;
  name: string;
  description: string;
  reference: string;
  bodyMm: { w: number; h: number };
  heightMm: number;
  pads: Pad[];
  courtyard: { x: number; y: number; w: number; h: number };
  silkscreen: SilkscreenShape[];
  tags: string[];
}

const smdPad = (
  footprintId: string,
  number: string,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: Pad['shape'] = 'roundrect',
  layers: Pad['layers'] = 'F.Cu',
): Pad => ({
  id: `pad:${footprintId}:${number}`,
  footprintId: `fpinst:${footprintId}`,
  number,
  x: mm(x),
  y: mm(y),
  width: mm(w),
  height: mm(h),
  shape,
  shapeRadius: shape === 'roundrect' ? mm(0.25) : undefined,
  type: layers === 'F.Cu' ? 'smd' : 'thru_hole',
  layers,
  drill: layers === 'F.Cu' ? undefined : mm(Math.min(w, h) * 0.6),
});

export const footprintDefs: FootprintDef[] = [
  {
    id: 'fp:0603',
    name: 'R_0603_1608Metric',
    description: 'SMD 0603 (1.6 × 0.8 mm) resistor/capacitor (demo)',
    reference: 'R/C/L',
    bodyMm: { w: 1.6, h: 0.8 },
    heightMm: 0.5,
    pads: [smdPad('R_0603', '1', -0.8, 0, 0.9, 0.9), smdPad('R_0603', '2', 0.8, 0, 0.9, 0.9)],
    courtyard: { x: mm(-1.55), y: mm(-0.75), w: mm(3.1), h: mm(1.5) },
    silkscreen: [{ kind: 'line', x1: mm(-0.3), y1: mm(-0.55), x2: mm(0.3), y2: mm(-0.55) }],
    tags: ['smd', '0603'],
  },
  {
    id: 'fp:0805',
    name: 'C_0805_2012Metric',
    description: 'SMD 0805 (2.0 × 1.25 mm) (demo)',
    reference: 'C',
    bodyMm: { w: 2.0, h: 1.25 },
    heightMm: 0.9,
    pads: [smdPad('C_0805', '1', -1.0, 0, 1.0, 1.2), smdPad('C_0805', '2', 1.0, 0, 1.0, 1.2)],
    courtyard: { x: mm(-1.85), y: mm(-0.95), w: mm(3.7), h: mm(1.9) },
    silkscreen: [{ kind: 'line', x1: mm(-0.35), y1: mm(-0.7), x2: mm(0.35), y2: mm(-0.7) }],
    tags: ['smd', '0805'],
  },
  {
    id: 'fp:1206',
    name: 'C_1206_3216Metric',
    description: 'SMD 1206 (3.2 × 1.6 mm) (demo)',
    reference: 'C/R',
    bodyMm: { w: 3.2, h: 1.6 },
    heightMm: 1.1,
    pads: [smdPad('C_1206', '1', -1.6, 0, 1.2, 1.6), smdPad('C_1206', '2', 1.6, 0, 1.2, 1.6)],
    courtyard: { x: mm(-2.5), y: mm(-1.2), w: mm(5.0), h: mm(2.4) },
    silkscreen: [{ kind: 'line', x1: mm(-0.4), y1: mm(-0.85), x2: mm(0.4), y2: mm(-0.85) }],
    tags: ['smd', '1206'],
  },
  {
    id: 'fp:ind-shielded',
    name: 'L_Sunlord_SWPA6045S',
    description: 'Shielded power inductor 6.0 × 6.0 mm (demo)',
    reference: 'L',
    bodyMm: { w: 6.0, h: 6.0 },
    heightMm: 4.5,
    pads: [smdPad('L_6045', '1', -2.4, 0, 2.4, 3.2, 'rect'), smdPad('L_6045', '2', 2.4, 0, 2.4, 3.2, 'rect')],
    courtyard: { x: mm(-3.7), y: mm(-3.3), w: mm(7.4), h: mm(6.6) },
    silkscreen: [
      { kind: 'rect', x: mm(-2.9), y: mm(-2.9), w: mm(5.8), h: mm(5.8) },
      { kind: 'line', x1: mm(-2.9), y1: mm(-2.9), x2: mm(-2.1), y2: mm(-2.1) },
    ],
    tags: ['inductor', 'power'],
  },
  {
    id: 'fp:so8',
    name: 'SOIC-8_3.9x4.9mm_P1.27mm',
    description: 'SOIC-8, 1.27 mm pitch, 3.9 mm body (demo)',
    reference: 'U',
    bodyMm: { w: 3.9, h: 4.9 },
    heightMm: 1.5,
    pads: [
      smdPad('SO8', '1', -2.7, 1.905, 1.55, 0.6),
      smdPad('SO8', '2', -2.7, 0.635, 1.55, 0.6),
      smdPad('SO8', '3', -2.7, -0.635, 1.55, 0.6),
      smdPad('SO8', '4', -2.7, -1.905, 1.55, 0.6),
      smdPad('SO8', '5', 2.7, -1.905, 1.55, 0.6),
      smdPad('SO8', '6', 2.7, -0.635, 1.55, 0.6),
      smdPad('SO8', '7', 2.7, 0.635, 1.55, 0.6),
      smdPad('SO8', '8', 2.7, 1.905, 1.55, 0.6),
    ],
    courtyard: { x: mm(-4.0), y: mm(-3.0), w: mm(8.0), h: mm(6.0) },
    silkscreen: [
      { kind: 'rect', x: mm(-2.0), y: mm(-2.5), w: mm(4.0), h: mm(5.0) },
      { kind: 'line', x1: mm(-2.0), y1: mm(2.5), x2: mm(-1.4), y2: mm(2.5) },
    ],
    tags: ['smd', 'soic'],
  },
  {
    id: 'fp:sma',
    name: 'D_SMA',
    description: 'SMA diode, 2-pad (demo)',
    reference: 'D',
    bodyMm: { w: 4.3, h: 2.6 },
    heightMm: 1.9,
    pads: [smdPad('D_SMA', '1', -2.3, 0, 1.9, 1.6), smdPad('D_SMA', '2', 2.3, 0, 1.9, 1.6)],
    courtyard: { x: mm(-3.7), y: mm(-1.7), w: mm(7.4), h: mm(3.4) },
    silkscreen: [{ kind: 'rect', x: mm(-1.9), y: mm(-1.2), w: mm(3.8), h: mm(2.4) }],
    tags: ['smd', 'sma'],
  },
  {
    id: 'fp:conn-2',
    name: 'Conn_01x02_P5.08mm',
    description: '2-pin through-hole connector, 5.08 mm pitch (demo)',
    reference: 'J',
    bodyMm: { w: 10.0, h: 7.0 },
    heightMm: 8.0,
    pads: [
      smdPad('CONN2', '1', 0, -2.54, 2.4, 2.4, 'circle', '*.Cu'),
      smdPad('CONN2', '2', 0, 2.54, 2.4, 2.4, 'circle', '*.Cu'),
    ],
    courtyard: { x: mm(-5.6), y: mm(-4.6), w: mm(11.2), h: mm(9.2) },
    silkscreen: [{ kind: 'rect', x: mm(-5.0), y: mm(-4.0), w: mm(10.0), h: mm(8.0) }],
    tags: ['thru-hole', 'connector'],
  },
  {
    id: 'fp:testpoint',
    name: 'TestPoint_Pad_D1.5mm',
    description: 'Test point, 1.5 mm pad (demo)',
    reference: 'TP',
    bodyMm: { w: 1.5, h: 1.5 },
    heightMm: 1.5,
    pads: [smdPad('TP', '1', 0, 0, 1.5, 1.5, 'circle')],
    courtyard: { x: mm(-1.1), y: mm(-1.1), w: mm(2.2), h: mm(2.2) },
    silkscreen: [{ kind: 'circle', x: 0, y: 0, r: mm(0.9) }],
    tags: ['testpoint'],
  },
  /* ---- Additional standardized packages (demo library) ---- */
  {
    id: 'fp:sot23',
    name: 'SOT-23',
    description: 'SOT-23, 3-pin, 2.9 × 1.3 mm body, 0.95 mm pitch (demo)',
    reference: 'Q',
    bodyMm: { w: 2.9, h: 1.3 },
    heightMm: 1.1,
    pads: [
      smdPad('SOT23', '1', -0.95, -1.1, 0.6, 1.0),
      smdPad('SOT23', '2', 0.95, -1.1, 0.6, 1.0),
      smdPad('SOT23', '3', 0, 1.1, 0.6, 1.0),
    ],
    courtyard: { x: mm(-1.8), y: mm(-1.9), w: mm(3.6), h: mm(3.8) },
    silkscreen: [
      { kind: 'rect', x: mm(-1.5), y: mm(-0.65), w: mm(3.0), h: mm(1.3) },
      { kind: 'circle', x: mm(-1.25), y: mm(-0.4), r: mm(0.18) },
    ],
    tags: ['smd', 'sot', 'transistor'],
  },
  {
    id: 'fp:qfn16',
    name: 'QFN-16_3x3mm_P0.5mm',
    description: 'QFN-16, 3 × 3 mm, 0.5 mm pitch (demo)',
    reference: 'U',
    bodyMm: { w: 3.0, h: 3.0 },
    heightMm: 0.9,
    pads: [
      // left side pins 1-4 (top→bottom)
      smdPad('QFN16', '1', -1.55, -0.75, 0.55, 0.3),
      smdPad('QFN16', '2', -1.55, -0.25, 0.55, 0.3),
      smdPad('QFN16', '3', -1.55, 0.25, 0.55, 0.3),
      smdPad('QFN16', '4', -1.55, 0.75, 0.55, 0.3),
      // bottom side pins 5-8
      smdPad('QFN16', '5', -0.75, 1.55, 0.3, 0.55),
      smdPad('QFN16', '6', -0.25, 1.55, 0.3, 0.55),
      smdPad('QFN16', '7', 0.25, 1.55, 0.3, 0.55),
      smdPad('QFN16', '8', 0.75, 1.55, 0.3, 0.55),
      // right side pins 9-12
      smdPad('QFN16', '9', 1.55, 0.75, 0.55, 0.3),
      smdPad('QFN16', '10', 1.55, 0.25, 0.55, 0.3),
      smdPad('QFN16', '11', 1.55, -0.25, 0.55, 0.3),
      smdPad('QFN16', '12', 1.55, -0.75, 0.55, 0.3),
      // top side pins 13-16
      smdPad('QFN16', '13', 0.75, -1.55, 0.3, 0.55),
      smdPad('QFN16', '14', 0.25, -1.55, 0.3, 0.55),
      smdPad('QFN16', '15', -0.25, -1.55, 0.3, 0.55),
      smdPad('QFN16', '16', -0.75, -1.55, 0.3, 0.55),
      // exposed pad
      smdPad('QFN16', 'EP', 0, 0, 1.6, 1.6, 'rect'),
    ],
    courtyard: { x: mm(-2.2), y: mm(-2.2), w: mm(4.4), h: mm(4.4) },
    silkscreen: [
      { kind: 'rect', x: mm(-1.4), y: mm(-1.4), w: mm(2.8), h: mm(2.8) },
      // pin-1 dot (top-left corner)
      { kind: 'circle', x: mm(-1.65), y: mm(-1.65), r: mm(0.22) },
    ],
    tags: ['smd', 'qfn', 'qfn16'],
  },
  {
    id: 'fp:qfp32',
    name: 'QFP-32_5x5mm_P0.5mm',
    description: 'QFP-32 / LQFP-32, 5 × 5 mm body, 0.5 mm pitch (demo)',
    reference: 'U',
    bodyMm: { w: 5.0, h: 5.0 },
    heightMm: 1.4,
    pads: (() => {
      const pads: Pad[] = [];
      const n = 8;
      const off = 1.75; // pad center from body centre (outside the 5mm body)
      const pitch = 0.5;
      for (let i = 0; i < n; i++) {
        const p = -((n - 1) * pitch) / 2 + i * pitch;
        pads.push(smdPad('QFP32', String(i + 1), -off, p, 0.55, 0.3)); // left 1..8
      }
      for (let i = 0; i < n; i++) {
        const p = ((n - 1) * pitch) / 2 - i * pitch;
        pads.push(smdPad('QFP32', String(9 + i), -p, off, 0.3, 0.55)); // bottom 9..16 (left→right)
      }
      for (let i = 0; i < n; i++) {
        const p = -((n - 1) * pitch) / 2 + i * pitch;
        pads.push(smdPad('QFP32', String(17 + i), off, -p, 0.55, 0.3)); // right 17..24 (top→bottom)
      }
      for (let i = 0; i < n; i++) {
        const p = -((n - 1) * pitch) / 2 + i * pitch;
        pads.push(smdPad('QFP32', String(25 + i), p, -off, 0.3, 0.55)); // top 25..32 (left→right)
      }
      return pads;
    })(),
    courtyard: { x: mm(-2.7), y: mm(-2.7), w: mm(5.4), h: mm(5.4) },
    silkscreen: [
      { kind: 'rect', x: mm(-2.5), y: mm(-2.5), w: mm(5.0), h: mm(5.0) },
      { kind: 'circle', x: mm(-2.85), y: mm(-2.85), r: mm(0.25) },
    ],
    tags: ['smd', 'qfp', 'lqfp', 'qfp32'],
  },
  {
    id: 'fp:dip8',
    name: 'DIP-8_W7.62mm',
    description: 'DIP-8 through-hole, 2.54 mm pitch, 7.62 mm row spacing (demo)',
    reference: 'U',
    bodyMm: { w: 7.62, h: 9.4 },
    heightMm: 3.3,
    pads: [
      smdPad('DIP8', '1', -3.81, -3.81, 1.6, 1.6, 'circle', '*.Cu'),
      smdPad('DIP8', '2', -3.81, -1.27, 1.6, 1.6, 'circle', '*.Cu'),
      smdPad('DIP8', '3', -3.81, 1.27, 1.6, 1.6, 'circle', '*.Cu'),
      smdPad('DIP8', '4', -3.81, 3.81, 1.6, 1.6, 'circle', '*.Cu'),
      smdPad('DIP8', '5', 3.81, 3.81, 1.6, 1.6, 'circle', '*.Cu'),
      smdPad('DIP8', '6', 3.81, 1.27, 1.6, 1.6, 'circle', '*.Cu'),
      smdPad('DIP8', '7', 3.81, -1.27, 1.6, 1.6, 'circle', '*.Cu'),
      smdPad('DIP8', '8', 3.81, -3.81, 1.6, 1.6, 'circle', '*.Cu'),
    ],
    courtyard: { x: mm(-5.1), y: mm(-5.8), w: mm(10.2), h: mm(11.6) },
    silkscreen: [
      { kind: 'rect', x: mm(-2.54), y: mm(-4.7), w: mm(5.08), h: mm(9.4) },
      // pin-1 notch
      { kind: 'line', x1: mm(-1.0), y1: mm(-4.7), x2: mm(1.0), y2: mm(-4.7) },
      { kind: 'line', x1: mm(-1.0), y1: mm(-4.7), x2: mm(-0.5), y2: mm(-5.2) },
      { kind: 'line', x1: mm(1.0), y1: mm(-4.7), x2: mm(0.5), y2: mm(-5.2) },
    ],
    tags: ['thru-hole', 'dip', 'dip8'],
  },
  {
    id: 'fp:sot223',
    name: 'SOT-223-4',
    description: 'SOT-223, 4-pin power package (3 pins + tab), 6.5 × 3.5 mm body (demo)',
    reference: 'Q',
    bodyMm: { w: 6.5, h: 3.5 },
    heightMm: 1.7,
    pads: [
      smdPad('SOT223', '1', -2.3, -3.15, 1.0, 1.6),
      smdPad('SOT223', '2', 0, -3.15, 1.0, 1.6),
      smdPad('SOT223', '3', 2.3, -3.15, 1.0, 1.6),
      smdPad('SOT223', '4', 0, 3.15, 3.7, 1.9, 'rect'),
    ],
    courtyard: { x: mm(-3.6), y: mm(-4.4), w: mm(7.2), h: mm(8.8) },
    silkscreen: [
      { kind: 'rect', x: mm(-3.25), y: mm(-1.75), w: mm(6.5), h: mm(3.5) },
      { kind: 'circle', x: mm(-2.9), y: mm(-1.4), r: mm(0.2) },
    ],
    tags: ['smd', 'sot', 'power'],
  },
  {
    id: 'fp:cap-elec',
    name: 'CP_Elec_6.3x5.4mm',
    description: 'SMD electrolytic capacitor 6.3 × 5.4 mm, Ø6.3 mm can (demo)',
    reference: 'C',
    bodyMm: { w: 6.3, h: 6.3 },
    heightMm: 5.4,
    pads: [
      smdPad('CP-ELEC', '1', -2.6, 0, 2.2, 2.0, 'rect'),
      smdPad('CP-ELEC', '2', 2.6, 0, 2.2, 2.0, 'rect'),
    ],
    courtyard: { x: mm(-4.2), y: mm(-3.5), w: mm(8.4), h: mm(7.0) },
    silkscreen: [
      // can outline circle
      { kind: 'circle', x: 0, y: 0, r: mm(2.9) },
      // polarity mark
      { kind: 'circle', x: mm(-3.6), y: mm(-2.4), r: mm(0.25) },
    ],
    tags: ['smd', 'electrolytic', 'capacitor', 'power'],
  },
  {
    id: 'fp:led-0603',
    name: 'LED_0603_1608Metric',
    description: 'LED SMD 0603 (1.6 × 0.8 mm) (demo)',
    reference: 'D',
    bodyMm: { w: 1.6, h: 0.8 },
    heightMm: 0.6,
    pads: [smdPad('LED_0603', '1', -0.8, 0, 0.9, 0.9), smdPad('LED_0603', '2', 0.8, 0, 0.9, 0.9)],
    courtyard: { x: mm(-1.55), y: mm(-0.75), w: mm(3.1), h: mm(1.5) },
    silkscreen: [{ kind: 'rect', x: mm(-0.75), y: mm(-0.35), w: mm(1.5), h: mm(0.7) }],
    tags: ['smd', 'led', '0603'],
  },
  {
    id: 'fp:xtal-3225',
    name: 'Crystal_SMD_3225-4Pin_3.2x2.5mm',
    description: '4-pin SMD crystal 3.2 × 2.5 mm (demo)',
    reference: 'Y',
    bodyMm: { w: 3.2, h: 2.5 },
    heightMm: 0.8,
    pads: [
      smdPad('XTAL3225', '1', -1.1, -0.85, 1.0, 0.7),
      smdPad('XTAL3225', '2', 1.1, -0.85, 1.0, 0.7),
      smdPad('XTAL3225', '3', 1.1, 0.85, 1.0, 0.7),
      smdPad('XTAL3225', '4', -1.1, 0.85, 1.0, 0.7),
    ],
    courtyard: { x: mm(-2.0), y: mm(-1.75), w: mm(4.0), h: mm(3.5) },
    silkscreen: [
      { kind: 'rect', x: mm(-1.6), y: mm(-1.25), w: mm(3.2), h: mm(2.5) },
      { kind: 'circle', x: mm(-1.35), y: mm(-1.0), r: mm(0.18) },
    ],
    tags: ['smd', 'crystal'],
  },
];

export const footprintDefById = (id: string): FootprintDef | undefined => footprintDefs.find((f) => f.id === id);

/* ----------------------------------------------------------------------------
 * Library components (symbol + footprint + attributes)
 * -------------------------------------------------------------------------- */

const comp = (
  id: string,
  name: string,
  symbolId: string,
  footprintId: string,
  category: LibraryComponent['category'],
  categoryLabel: string,
  value: string,
  manufacturer: string,
  mpn: string,
  description: string,
  tags: string[],
  flags: Partial<Pick<LibraryComponent, 'favorite' | 'recentlyUsed' | 'preferred'>> = {},
): LibraryComponent => ({
  id,
  name,
  symbolId,
  footprintId,
  category,
  categoryLabel,
  value,
  manufacturer,
  mpn,
  description,
  tags,
  favorite: flags.favorite ?? false,
  recentlyUsed: flags.recentlyUsed ?? false,
  preferred: flags.preferred,
  demo: 'demo',
});

export const libraryComponents: LibraryComponent[] = [
  comp('lib:r-10k', 'Resistor 10k', 'sym:resistor', 'fp:0603', 'resistor', 'Resistor', '10k', 'Demo-Parts', 'DP-R-10K-0603', 'Thick film resistor 10 kΩ 1% 0603 (demo)', ['resistor', 'feedback'], { favorite: true, recentlyUsed: true }),
  comp('lib:r-100k', 'Resistor 100k', 'sym:resistor', 'fp:0603', 'resistor', 'Resistor', '100k', 'Demo-Parts', 'DP-R-100K-0603', 'Thick film resistor 100 kΩ 1% 0603 (demo)', ['resistor', 'feedback'], {}),
  comp('lib:r-20k', 'Resistor 20k', 'sym:resistor', 'fp:0603', 'resistor', 'Resistor', '20k', 'Demo-Parts', 'DP-R-20K-0603', 'Thick film resistor 20 kΩ 1% 0603 (demo)', ['resistor', 'feedback'], {}),
  comp('lib:r-2r2', 'Resistor 2.2Ω', 'sym:resistor', 'fp:0603', 'resistor', 'Resistor', '2.2Ω', 'Demo-Parts', 'DP-R-2R2-0603', 'Current-limit resistor 2.2 Ω (demo)', ['resistor', 'gate'], {}),
  comp('lib:c-100n', 'Capacitor 100nF', 'sym:capacitor', 'fp:0603', 'capacitor', 'Capacitor', '100nF', 'Demo-Parts', 'DP-C-100N-0603', 'X7R 100 nF 50 V 0603 (demo)', ['capacitor', 'decoupling'], { favorite: true, recentlyUsed: true }),
  comp('lib:c-10u', 'Capacitor 10µF', 'sym:capacitor', 'fp:1206', 'capacitor', 'Capacitor', '10µF', 'Demo-Parts', 'DP-C-10U-1206', 'MLCC 10 µF 25 V 1206 (demo)', ['capacitor', 'input'], { recentlyUsed: true }),
  comp('lib:c-22u', 'Capacitor 22µF', 'sym:capacitor', 'fp:1206', 'capacitor', 'Capacitor', '22µF', 'Demo-Parts', 'DP-C-22U-1206', 'MLCC 22 µF 10 V 1206 (demo)', ['capacitor', 'output'], { favorite: true, recentlyUsed: true }),
  comp('lib:c-4n7', 'Capacitor 4.7nF', 'sym:capacitor', 'fp:0603', 'capacitor', 'Capacitor', '4.7nF', 'Demo-Parts', 'DP-C-4N7-0603', 'C0G 4.7 nF 50 V 0603 (demo)', ['capacitor', 'feedforward'], {}),
  comp('lib:l-4u7', 'Inductor 4.7µH', 'sym:inductor', 'fp:ind-shielded', 'inductor', 'Inductor', '4.7µH', 'Demo-Parts', 'DP-L-4U7-6045', 'Shielded power inductor 4.7 µH, sat ≥ 6 A (demo)', ['inductor', 'power'], { favorite: true, recentlyUsed: true }),
  comp('lib:q-nmos', 'N-MOSFET 40V', 'sym:mosfet-n', 'fp:so8', 'mosfet', 'MOSFET', 'N-MOSFET 40V', 'Demo-Parts', 'DP-Q-NMOS40', 'N-channel MOSFET 40 V logic-level SO-8 (demo)', ['mosfet', 'power'], {}),
  comp('lib:d-schottky', 'Schottky Diode 3A', 'sym:diode', 'fp:sma', 'diode', 'Diode', 'SS34', 'Demo-Parts', 'DP-D-SS34', 'Schottky diode 40 V 3 A SMA (demo)', ['diode', 'freewheel'], {}),
  comp('lib:ic-buck', 'Buck Controller IC', 'sym:ic', 'fp:so8', 'ic', 'IC', 'BUCK-CTRL-01', 'Demo-Parts', 'DP-IC-BUCK01', 'Synchronous buck controller, 24 V input class (demo)', ['ic', 'controller'], { favorite: true, recentlyUsed: true }),
  comp('lib:conn-2', 'Screw Terminal 2P', 'sym:conn-2-screw', 'fp:conn-2', 'connector', 'Connector', '2P 5.08mm', 'Demo-Parts', 'DP-J-2P-508', '2-pin screw terminal 5.08 mm pitch (demo)', ['connector', 'input/output'], { favorite: true }),
  comp('lib:conn-2-pin', 'Pin Header 2P', 'sym:conn-2', 'fp:conn-2', 'connector', 'Connector', '2P 2.54mm', 'Demo-Parts', 'DP-J-2P-254', '2-pin pin header 2.54 mm pitch (demo)', ['connector'], {}),
  // Standard package & symbol showcase components (demo library)
  comp('lib:q-sot23', 'MOSFET SOT-23', 'sym:mosfet-n', 'fp:sot23', 'mosfet', 'MOSFET', 'AO3400A', 'Demo-Parts', 'DP-Q-SOT23', 'N-channel MOSFET 30 V SOT-23 (demo)', ['mosfet', 'sot23', 'power'], {}),
  comp('lib:c-elec-100u', 'Electrolytic 100µF', 'sym:capacitor-polarized', 'fp:cap-elec', 'capacitor', 'Capacitor', '100µF', 'Demo-Parts', 'DP-C-ELEC-100U', 'SMD electrolytic 100 µF 25 V (demo)', ['capacitor', 'electrolytic', 'power'], { favorite: true }),
  comp('lib:d-led-green', 'LED Green 0603', 'sym:led', 'fp:led-0603', 'diode', 'Diode', 'GREEN', 'Demo-Parts', 'DP-LED-GRN-0603', 'Green indicator LED 0603 (demo)', ['led', 'indicator'], {}),
  comp('lib:u-qfn16', 'Buck Controller QFN-16', 'sym:ic', 'fp:qfn16', 'ic', 'IC', 'BUCK-QFN-16', 'Demo-Parts', 'DP-IC-QFN16', 'Synchronous buck controller QFN-16 3×3 mm (demo)', ['ic', 'qfn', 'controller'], {}),
  comp('lib:u-opamp', 'Op-Amp SO-8', 'sym:opamp', 'fp:so8', 'ic', 'IC', 'OPA-DEMO', 'Demo-Parts', 'DP-IC-OPAMP', 'Low-noise operational amplifier SO-8 (demo)', ['opamp', 'amplifier', 'ic'], {}),
  comp('lib:u-qfp32', 'MCU QFP-32', 'sym:ic', 'fp:qfp32', 'ic', 'IC', 'MCU-QFP-32', 'Demo-Parts', 'DP-IC-QFP32', 'Generic 32-bit MCU, LQFP-32 5×5 mm (demo)', ['ic', 'mcu', 'qfp'], {}),
  comp('lib:u-dip8', 'Timer DIP-8', 'sym:ic', 'fp:dip8', 'ic', 'IC', 'NE555', 'Demo-Parts', 'DP-IC-DIP8', 'Timer IC DIP-8 (demo)', ['ic', 'dip', 'timer'], {}),
  comp('lib:q-sot223', 'LDO SOT-223', 'sym:ic', 'fp:sot223', 'ic', 'IC', 'LDO-5V', 'Demo-Parts', 'DP-IC-SOT223', 'Linear regulator 5 V SOT-223 (demo)', ['ic', 'sot223', 'ldo'], {}),
  comp('lib:y-xtal', 'Crystal 3225', 'sym:fuse', 'fp:xtal-3225', 'ic', 'Other', '16MHz', 'Demo-Parts', 'DP-Y-16M', '16 MHz SMD crystal 3.2×2.5 mm (demo)', ['crystal', 'clock'], {}),
];

/* ----------------------------------------------------------------------------
 * Library public API
 * -------------------------------------------------------------------------- */

export function buildLibraryData(): LibraryData {
  const symbols: LibrarySymbol[] = symbolDefinitions.map((s) => ({
    id: `libsym:${s.id}`,
    name: s.name,
    referencePrefix: s.referencePrefix,
    description: s.description,
    pinCount: s.pins.length,
    tags: s.keywords,
    demo: 'demo',
  }));
  const footprints: LibraryFootprint[] = footprintDefs.map((f) => ({
    id: `libfp:${f.id}`,
    name: f.name,
    reference: f.reference,
    description: f.description,
    padCount: f.pads.length,
    bodyMm: f.bodyMm,
    tags: f.tags,
    demo: 'demo',
  }));
  return {
    symbols,
    footprints,
    components: libraryComponents.map((c) => ({ ...c })),
    libraryVersion: 'Demo-Lib 2026.12',
  };
}

