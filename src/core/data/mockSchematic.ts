// SPDX-License-Identifier: Apache-2.0
// Demo schematic: two pages (Power_Input, Buck_Converter).
// Wires are explicitly typed as electrical or graphic; all electrical wires carry a Net ID.
// DEMO data only — no real electrical connectivity is established or validated.
//
// Wiring convention (see src/core/data/symbolGeometry.ts):
//   - pin (x, y) is the CONNECTION POINT; the stub runs from the connection point toward the body.
//   - vertical 2-pin devices (R/C/L/fuse): connection at (0, ±3.81); horizontal (D/LED): ±3.81 in x.
//   - U1 buck controller: VIN (-10.16,-5.08), EN (-10.16,0), FB (-10.16,+5.08), GND (-2.54,+12.7),
//     PG (+10.16,-5.08), BOOT (+10.16,0), SW (+10.16,+5.08).
//   - connectors: connection at (0, ±2.54) with body to the right.
import type {
  NetLabel,
  SchematicPage,
  SchematicPowerSymbol,
  SchematicSheet,
  SchematicWire,
  SymbolInstance,
} from '../model/entities';
import { mm } from '../model/geometry';
import { symbolById } from './mockLibrary';

export const SHEET_POWER: SchematicSheet = {
  id: 'sheet:power-input',
  projectId: 'project:demo',
  name: 'Power_Input',
  title: 'Power_Input',
  index: 1,
  componentIds: [],
  demo: 'demo',
};

export const SHEET_BUCK: SchematicSheet = {
  id: 'sheet:buck-converter',
  projectId: 'project:demo',
  name: 'Buck_Converter',
  title: 'Buck_Converter',
  index: 2,
  componentIds: [],
  demo: 'demo',
};

interface InstSpec {
  id: string;
  sheetId: string;
  symbolId: string;
  reference: string;
  value: string;
  x: number; // mm
  y: number; // mm
  rotation?: 0 | 90 | 180 | 270;
  footprintId?: string;
  properties?: Record<string, string>;
}

function makeInstance(spec: InstSpec): SymbolInstance {
  const sym = symbolById(spec.symbolId);
  return {
    id: spec.id,
    name: spec.reference,
    sheetId: spec.sheetId,
    symbolId: spec.symbolId,
    reference: spec.reference,
    value: spec.value,
    x: mm(spec.x),
    y: mm(spec.y),
    rotation: spec.rotation ?? 0,
    mirror: false,
    footprintId: spec.footprintId ?? sym?.defaultFootprintId,
    properties: {
      Manufacturer: 'Demo-Parts',
      ...spec.properties,
    },
    demo: 'demo',
  };
}

/* ----------------------------------------------------------------------------
 * Page 1: Power_Input
 * -------------------------------------------------------------------------- */

const P1_INSTANCES: InstSpec[] = [
  { id: 'cmp:j1', sheetId: SHEET_POWER.id, symbolId: 'sym:conn-2-screw', reference: 'J1', value: '24V IN', x: 30, y: 42, footprintId: 'fp:conn-2', properties: { Description: '24 V screw terminal (demo)', Voltage: '24 V (demo)' } },
  { id: 'cmp:c1', sheetId: SHEET_POWER.id, symbolId: 'sym:capacitor', reference: 'C1', value: '10µF', x: 62, y: 42, footprintId: 'fp:1206', properties: { Voltage: '25 V (demo)' } },
  { id: 'cmp:c2', sheetId: SHEET_POWER.id, symbolId: 'sym:capacitor', reference: 'C2', value: '10µF', x: 82, y: 42, footprintId: 'fp:1206', properties: { Voltage: '25 V (demo)' } },
  { id: 'cmp:r3', sheetId: SHEET_POWER.id, symbolId: 'sym:resistor', reference: 'R3', value: '100k', x: 108, y: 32, footprintId: 'fp:0603', properties: { Purpose: 'EN pull-up (demo)' } },
  { id: 'cmp:r4', sheetId: SHEET_POWER.id, symbolId: 'sym:resistor', reference: 'R4', value: '20k', x: 108, y: 58, footprintId: 'fp:0603', properties: { Purpose: 'Power-good load (demo)' } },
];

function powerPage(): SchematicPage {
  const instances = P1_INSTANCES.map(makeInstance);
  const wires: SchematicWire[] = [];
  const labels: NetLabel[] = [];
  const power: SchematicPowerSymbol[] = [];
  let wn = 0;
  const wire = (netId: string, pts: Array<[number, number]>, kind: 'electrical' | 'graphic' = 'electrical') => {
    wn += 1;
    wires.push({
      id: `wire:${SHEET_POWER.id}:${wn}`,
      name: `Wire ${wn}`,
      sheetId: SHEET_POWER.id,
      netId,
      kind,
      points: pts.map(([x, y]) => ({ x: mm(x), y: mm(y) })),
      demo: 'demo',
    });
  };

  // Geometry:
  //   J1 (30,42): pin1 (30,39.46), pin2 (30,44.54)
  //   C1 (62,42): top (62,38.19), bottom (62,45.81)
  //   C2 (82,42): top (82,38.19), bottom (82,45.81)
  //   R3 (108,32): top (108,28.19), bottom (108,35.81)
  //   R4 (108,58): top (108,54.19), bottom (108,61.81)

  // +24V rail (y=30): J1.1 → up → across → C1.top, C2.top, R3.top
  wire('net:vin24', [[30, 39.46], [30, 30], [108, 30], [108, 28.19]]);
  wire('net:vin24', [[62, 30], [62, 38.19]]);
  wire('net:vin24', [[82, 30], [82, 38.19]]);

  // GND rail (y=50): J1.2 → down → across → C1.bottom, C2.bottom → R4.bottom
  wire('net:gnd', [[30, 44.54], [30, 50], [108, 50]]);
  wire('net:gnd', [[62, 50], [62, 45.81]]);
  wire('net:gnd', [[82, 50], [82, 45.81]]);
  wire('net:gnd', [[108, 50], [108, 61.81]]);

  // EN: R3 bottom → label EN
  wire('net:en', [[108, 35.81], [108, 40]]);
  // PG: R4 top → label PG
  wire('net:pg', [[108, 54.19], [108, 46]]);

  // Graphic-only annotation line (not electrical): sheet note underline
  wire('net:none', [[24, 68], [140, 68]], 'graphic');

  labels.push(
    { id: 'label:en', name: 'EN', sheetId: SHEET_POWER.id, netId: 'net:en', x: mm(108), y: mm(41), rotation: 0, kind: 'local', demo: 'demo' },
    { id: 'label:pg', name: 'PG', sheetId: SHEET_POWER.id, netId: 'net:pg', x: mm(108), y: mm(45), rotation: 0, kind: 'local', demo: 'demo' },
  );

  power.push(
    { id: 'pwr:gnd:1', name: 'GND', sheetId: SHEET_POWER.id, kind: 'gnd', label: 'GND', netId: 'net:gnd', x: mm(62), y: mm(52), rotation: 0, demo: 'demo' },
    { id: 'pwr:gnd:2', name: 'GND', sheetId: SHEET_POWER.id, kind: 'gnd', label: 'GND', netId: 'net:gnd', x: mm(108), y: mm(64), rotation: 0, demo: 'demo' },
    { id: 'pwr:vcc', name: '+24V', sheetId: SHEET_POWER.id, kind: 'vcc', label: '+24V', netId: 'net:vin24', x: mm(70), y: mm(30), rotation: 0, demo: 'demo' },
  );

  return {
    sheet: SHEET_POWER,
    instances,
    wires,
    labels,
    powerSymbols: power,
    frame: { x: mm(20), y: mm(20), w: mm(102), h: mm(46) },
  };
}

/* ----------------------------------------------------------------------------
 * Page 2: Buck_Converter
 * -------------------------------------------------------------------------- */

const P2_INSTANCES: InstSpec[] = [
  { id: 'cmp:u1', sheetId: SHEET_BUCK.id, symbolId: 'sym:ic', reference: 'U1', value: 'BUCK-CTRL-01', x: 46, y: 42, footprintId: 'fp:so8', properties: { Description: 'Synchronous buck controller (demo)', InputClass: '24 V (demo)' } },
  { id: 'cmp:l1', sheetId: SHEET_BUCK.id, symbolId: 'sym:inductor', reference: 'L1', value: '4.7µH', x: 86, y: 42, footprintId: 'fp:ind-shielded', properties: { Saturation: '≥ 6 A (demo)' } },
  { id: 'cmp:d1', sheetId: SHEET_BUCK.id, symbolId: 'sym:diode', reference: 'D1', value: 'SS34', x: 72, y: 52, footprintId: 'fp:sma', properties: { Purpose: 'Freewheel (demo)' } },
  { id: 'cmp:c3', sheetId: SHEET_BUCK.id, symbolId: 'sym:capacitor', reference: 'C3', value: '100nF', x: 62, y: 26, footprintId: 'fp:0603', properties: { Purpose: 'Bootstrap (demo)' } },
  { id: 'cmp:r1', sheetId: SHEET_BUCK.id, symbolId: 'sym:resistor', reference: 'R1', value: '10k', x: 116, y: 30, footprintId: 'fp:0603', properties: { Purpose: 'FB upper (demo)' } },
  { id: 'cmp:r2', sheetId: SHEET_BUCK.id, symbolId: 'sym:resistor', reference: 'R2', value: '2.2Ω', x: 116, y: 50, footprintId: 'fp:0603', properties: { Purpose: 'FB lower (demo)' } },
  { id: 'cmp:c4', sheetId: SHEET_BUCK.id, symbolId: 'sym:capacitor', reference: 'C4', value: '22µF', x: 94, y: 56, footprintId: 'fp:1206', properties: { Voltage: '10 V (demo)' } },
  { id: 'cmp:c5', sheetId: SHEET_BUCK.id, symbolId: 'sym:capacitor', reference: 'C5', value: '22µF', x: 106, y: 56, footprintId: 'fp:1206', properties: { Voltage: '10 V (demo)' } },
  { id: 'cmp:c6', sheetId: SHEET_BUCK.id, symbolId: 'sym:capacitor', reference: 'C6', value: '4.7nF', x: 126, y: 42, footprintId: 'fp:0603', properties: { Purpose: 'Feedforward (demo)' } },
  { id: 'cmp:r6', sheetId: SHEET_BUCK.id, symbolId: 'sym:resistor', reference: 'R6', value: '10k', x: 30, y: 60, footprintId: 'fp:0603', properties: { Purpose: 'PG pull-up (demo)' } },
  { id: 'cmp:j2', sheetId: SHEET_BUCK.id, symbolId: 'sym:conn-2', reference: 'J2', value: '5V OUT', x: 152, y: 42, footprintId: 'fp:conn-2', properties: { Current: '3 A target (demo)' } },
  { id: 'cmp:tp1', sheetId: SHEET_BUCK.id, symbolId: 'sym:testpoint', reference: 'TP1', value: 'VOUT_SENSE', x: 140, y: 58, rotation: 0, properties: { Note: 'No PCB footprint in demo (missing footprint)' } },
];

import type { Symbol } from '../model/entities';

/** Resolve a symbol id used by schematic instances (all symbols live in the library). */
export const schematicSymbolResolver = (id: string): Symbol | undefined => symbolById(id);

function buckPage(): SchematicPage {
  const instances = P2_INSTANCES.map(makeInstance);
  // TP1 has no mapped footprint in the board (demo "missing footprint" case)
  const tp = instances.find((i) => i.id === 'cmp:tp1');
  if (tp) tp.footprintId = undefined;
  const wires: SchematicWire[] = [];
  let wn = 0;
  const wire = (netId: string, pts: Array<[number, number]>, kind: 'electrical' | 'graphic' = 'electrical') => {
    wn += 1;
    wires.push({
      id: `wire:${SHEET_BUCK.id}:${wn}`,
      name: `Wire ${wn}`,
      sheetId: SHEET_BUCK.id,
      netId,
      kind,
      points: pts.map(([x, y]) => ({ x: mm(x), y: mm(y) })),
      demo: 'demo',
    });
  };

  // Geometry:
  //   U1 (46,42): VIN (35.84,36.92), EN (35.84,42), FB (35.84,47.08), GND (43.46,54.7),
  //               PG (56.16,36.92), BOOT (56.16,42), SW (56.16,47.08)
  //   L1 (86,42): top (86,38.19), bottom (86,45.81)
  //   D1 (72,52): K (68.19,52), A (75.81,52)
  //   C3 (62,26): top (62,22.19), bottom (62,29.81)
  //   R1 (116,30): top (116,26.19), bottom (116,33.81)
  //   R2 (116,50): top (116,46.19), bottom (116,53.81)
  //   C4 (94,56): top (94,52.19), bottom (94,59.81)
  //   C5 (106,56): top (106,52.19), bottom (106,59.81)
  //   C6 (126,42): top (126,38.19), bottom (126,45.81)
  //   R6 (38,62): top (38,58.19), bottom (38,65.81)
  //   J2 (152,42): pin1 (152,39.46), pin2 (152,44.54)
  //   TP1 (140,58): pin (140,60.54)

  // VIN rail: from VCC flag at left into U1.VIN
  wire('net:vin24', [[26, 36.92], [35.84, 36.92]]);

  // EN: U1.EN → label EN (left)
  wire('net:en', [[35.84, 42], [30, 42]]);

  // FB: U1.FB → down-left → FB label net (routed to the divider via the FB label)
  wire('net:fb', [[35.84, 47.08], [30, 47.08]]);

  // GND rail (y=66): U1.GND → down → rail across to R2.bottom, C4.bottom, C5.bottom, J2.2
  wire('net:gnd', [[43.46, 54.7], [43.46, 66]]);
  wire('net:gnd', [[43.46, 66], [152, 66]]);
  wire('net:gnd', [[116, 53.81], [116, 66]]);
  wire('net:gnd', [[94, 59.81], [94, 66]]);
  wire('net:gnd', [[106, 59.81], [106, 66]]);
  wire('net:gnd', [[152, 66], [152, 44.54]]);

  // PG: U1.PG → down/left → R6.top
  wire('net:pg', [[56.16, 36.92], [60, 36.92], [60, 56.19], [30, 56.19]]);

  // BOOT: U1.BOOT → C3.bottom (bootstrap cap)
  wire('net:boot', [[56.16, 42], [62, 42], [62, 29.81]]);

  // SW: U1.SW → right → down to SW net (D1.A, L1.top)
  wire('net:sw', [[56.16, 47.08], [66, 47.08], [66, 52], [75.81, 52]]);
  wire('net:sw', [[66, 47.08], [86, 47.08]]);
  wire('net:sw', [[86, 47.08], [86, 45.81]]);

  // +5V output rail: L1.top → right → J2.1, and to C4/C5/R1/C6
  wire('net:vout5', [[86, 38.19], [86, 34], [152, 34], [152, 39.46]]);
  wire('net:vout5', [[94, 34], [94, 52.19]]);
  wire('net:vout5', [[106, 34], [106, 52.19]]);
  wire('net:vout5', [[116, 34], [116, 26.19]]);
  wire('net:vout5', [[126, 34], [126, 38.19]]);

  // Feedback divider net FB: R1.bottom → R2.top → C6.bottom
  wire('net:fb', [[116, 33.81], [124, 33.81]]);
  wire('net:fb', [[124, 33.81], [124, 46.19]]);
  wire('net:fb', [[124, 46.19], [116, 46.19]]);
  wire('net:fb', [[126, 45.81], [126, 49], [124, 49]]);

  // VOUT_SENSE: TP1 → label (net not in PCB)
  wire('net:vout_sense', [[140, 60.54], [140, 63]]);

  // Graphic-only annotation line (not electrical)
  wire('net:none', [[22, 70], [160, 70]], 'graphic');

  const power: SchematicPowerSymbol[] = [
    { id: 'pwr:gnd:b1', name: 'GND', sheetId: SHEET_BUCK.id, kind: 'gnd', label: 'GND', netId: 'net:gnd', x: mm(43.46), y: mm(68), rotation: 0, demo: 'demo' },
    { id: 'pwr:gnd:b2', name: 'GND', sheetId: SHEET_BUCK.id, kind: 'gnd', label: 'GND', netId: 'net:gnd', x: mm(152), y: mm(68), rotation: 0, demo: 'demo' },
    { id: 'pwr:vcc:b1', name: '+24V', sheetId: SHEET_BUCK.id, kind: 'vcc', label: '+24V', netId: 'net:vin24', x: mm(26), y: mm(34.5), rotation: 0, demo: 'demo' },
    { id: 'pwr:vcc:b2', name: '+5V', sheetId: SHEET_BUCK.id, kind: 'vcc', label: '+5V', netId: 'net:vout5', x: mm(78), y: mm(32), rotation: 0, demo: 'demo' },
  ];

  const labels: NetLabel[] = [
    { id: 'label:en', name: 'EN', sheetId: SHEET_BUCK.id, netId: 'net:en', x: mm(30), y: mm(42), rotation: 0, kind: 'local', demo: 'demo' },
    { id: 'label:fb', name: 'FB', sheetId: SHEET_BUCK.id, netId: 'net:fb', x: mm(30), y: mm(47.08), rotation: 0, kind: 'local', demo: 'demo' },
    { id: 'label:sw', name: 'SW', sheetId: SHEET_BUCK.id, netId: 'net:sw', x: mm(66), y: mm(45.5), rotation: 0, kind: 'local', demo: 'demo' },
    { id: 'label:boot', name: 'BOOT', sheetId: SHEET_BUCK.id, netId: 'net:boot', x: mm(62), y: mm(38), rotation: 0, kind: 'local', demo: 'demo' },
    { id: 'label:vout_sense', name: 'VOUT_SENSE', sheetId: SHEET_BUCK.id, netId: 'net:vout_sense', x: mm(140), y: mm(64), rotation: 0, kind: 'local', demo: 'demo' },
  ];

  return {
    sheet: SHEET_BUCK,
    instances,
    wires,
    labels,
    powerSymbols: power,
    frame: { x: mm(20), y: mm(22), w: mm(142), h: mm(50) },
  };
}

export function buildSchematicPages(): SchematicPage[] {
  return [powerPage(), buckPage()];
}


