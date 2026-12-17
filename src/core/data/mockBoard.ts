// SPDX-License-Identifier: Apache-2.0
// Demo PCB board: 40 × 30 mm, 2-layer, ~15 components, demo tracks/vias/zones.
// ALL coordinates & rules are illustrative DEMO values (not electrically validated).
import type {
  Board,
  BoardLayer,
  Footprint,
  LayerId,
  LayerStack,
  Net,
  NetClass,
  Pad,
  StackLayer,
  Track,
  Via,
  Zone,
} from '../model/entities';
import { mm } from '../model/geometry';
import { footprintDefById, type FootprintDef } from './mockLibrary';

/* ----------------------------------------------------------------------------
 * Layers
 * -------------------------------------------------------------------------- */

export const boardLayers: BoardLayer[] = [
  { id: 'F.Cu', index: 0, name: 'F.Cu', type: 'copper', typeLabel: 'Copper', color: '#e04848', visible: true, order: 0, thicknessUm: 35, description: 'Top copper layer' },
  { id: 'B.Cu', index: 1, name: 'B.Cu', type: 'copper', typeLabel: 'Copper', color: '#3b82f6', visible: true, order: 1, thicknessUm: 35, description: 'Bottom copper layer' },
  { id: 'F.Silkscreen', index: 2, name: 'F.Silkscreen', type: 'silkscreen', typeLabel: 'Silkscreen', color: '#f5f5f5', visible: true, order: 2, description: 'Top silkscreen' },
  { id: 'B.Silkscreen', index: 3, name: 'B.Silkscreen', type: 'silkscreen', typeLabel: 'Silkscreen', color: '#c9d1d9', visible: true, order: 3, description: 'Bottom silkscreen' },
  { id: 'F.Mask', index: 4, name: 'F.Mask', type: 'solder-mask', typeLabel: 'Solder Mask', color: '#8b5cf6', visible: false, order: 4, description: 'Top solder mask' },
  { id: 'B.Mask', index: 5, name: 'B.Mask', type: 'solder-mask', typeLabel: 'Solder Mask', color: '#6d28d9', visible: false, order: 5, description: 'Bottom solder mask' },
  { id: 'Edge.Cuts', index: 6, name: 'Edge.Cuts', type: 'edge', typeLabel: 'Board Edge', color: '#e8c547', visible: true, order: 6, description: 'Board outline' },
  { id: 'Drill', index: 7, name: 'Drill', type: 'drill', typeLabel: 'Drill', color: '#9aa7b8', visible: true, order: 7, description: 'Drill holes' },
  { id: 'Dwgs.User', index: 8, name: 'Dwgs.User', type: 'user', typeLabel: 'User Drawings', color: '#79c0ff', visible: false, order: 8, description: 'User drawing layer' },
  { id: 'Cmts.User', index: 9, name: 'Cmts.User', type: 'user', typeLabel: 'User Comments', color: '#9aa7b8', visible: false, order: 9, description: 'User comments layer' },
];

/* ----------------------------------------------------------------------------
 * Net classes
 * -------------------------------------------------------------------------- */

export const netClasses: NetClass[] = [
  {
    id: 'nc:default',
    name: 'Default',
    color: '#9aa7b8',
    trackWidthMm: 0.2,
    clearanceMm: 0.2,
    viaDiameterMm: 0.6,
    viaDrillMm: 0.3,
    netIds: [],
    description: 'Default net class for signal nets (demo)',
    demoConfig: true,
  },
  {
    id: 'nc:power',
    name: 'Power',
    color: '#e8c547',
    trackWidthMm: 0.4,
    clearanceMm: 0.25,
    viaDiameterMm: 0.8,
    viaDrillMm: 0.4,
    netIds: [],
    description: 'Power rails and supply nets (demo)',
    demoConfig: true,
  },
  {
    id: 'nc:signal',
    name: 'Signal',
    color: '#3b9eff',
    trackWidthMm: 0.15,
    clearanceMm: 0.15,
    viaDiameterMm: 0.5,
    viaDrillMm: 0.25,
    netIds: [],
    description: 'Low-current signal nets (demo)',
    demoConfig: true,
  },
  {
    id: 'nc:high-current',
    name: 'High Current',
    color: '#e04848',
    trackWidthMm: 1.2,
    clearanceMm: 0.3,
    viaDiameterMm: 1.0,
    viaDrillMm: 0.5,
    netIds: [],
    description: 'High-current power paths (demo)',
    demoConfig: true,
  },
  {
    id: 'nc:diffpair',
    name: 'Differential Pair',
    color: '#a371f7',
    trackWidthMm: 0.2,
    clearanceMm: 0.2,
    viaDiameterMm: 0.6,
    viaDrillMm: 0.3,
    netIds: [],
    description: 'Reserved for differential pairs (no pairs in this demo) (demo)',
    demoConfig: true,
  },
];

/* ----------------------------------------------------------------------------
 * Nets
 * -------------------------------------------------------------------------- */

export const nets: Net[] = [
  { id: 'net:vin24', name: '+24V', classId: 'nc:power', color: '#f0b429', description: '24 V input rail', routed: true, unconnectedCount: 0, lengthMm: 14.2, isPower: true, voltage: '24 V', demo: 'demo' },
  { id: 'net:gnd', name: 'GND', classId: 'nc:power', color: '#8b98a8', description: 'Ground reference (demo)', routed: true, unconnectedCount: 1, lengthMm: 31.4, isPower: true, voltage: '0 V', demo: 'demo' },
  { id: 'net:sw', name: 'SW', classId: 'nc:power', color: '#2dd4bf', description: 'Switch node', routed: true, unconnectedCount: 0, lengthMm: 6.8, isPower: true, voltage: 'switching', demo: 'demo' },
  { id: 'net:vout5', name: '+5V', classId: 'nc:high-current', color: '#3fb950', description: '5 V output rail (3 A target)', routed: true, unconnectedCount: 0, lengthMm: 12.6, isPower: true, voltage: '5 V', demo: 'demo' },
  { id: 'net:en', name: 'EN', classId: 'nc:signal', color: '#62b6ff', description: 'Enable signal', routed: true, unconnectedCount: 0, lengthMm: 8.1, demo: 'demo' },
  { id: 'net:fb', name: 'FB', classId: 'nc:signal', color: '#c084fc', description: 'Feedback signal', routed: true, unconnectedCount: 0, lengthMm: 9.3, demo: 'demo' },
  { id: 'net:boot', name: 'BOOT', classId: 'nc:signal', color: '#f472b6', description: 'Bootstrap node', routed: false, unconnectedCount: 1, lengthMm: 3.8, demo: 'demo' },
  { id: 'net:pg', name: 'PG', classId: 'nc:signal', color: '#7dd3fc', description: 'Power-good indicator (unrouted in demo)', routed: false, unconnectedCount: 1, lengthMm: 0, demo: 'demo' },
  { id: 'net:gnd_sense', name: 'GND_SENSE', classId: 'nc:signal', color: '#f59e0b', description: 'Ground sense (demo)', routed: true, unconnectedCount: 0, lengthMm: 5.2, demo: 'demo' },
  { id: 'net:vout_sense', name: 'VOUT_SENSE', classId: 'nc:signal', color: '#ec4899', description: 'Output sense (demo)', routed: false, unconnectedCount: 1, lengthMm: 2.1, demo: 'demo' },
];

// Assign nets to classes
const netToClass = new Map(nets.map((n) => [n.id, n.classId]));
for (const nc of netClasses) {
  nc.netIds = nets.filter((n) => n.classId === nc.id).map((n) => n.id);
}

/* ----------------------------------------------------------------------------
 * Board footprints (instances)
 * -------------------------------------------------------------------------- */

interface FootprintPlacement {
  componentId: string;
  footprintId: string;
  reference: string;
  value: string;
  x: number; // mm
  y: number; // mm
  rotation: 0 | 90 | 180 | 270;
  linked: boolean;
  pinNets?: Record<string, string>; // pad number -> net id
  annotations?: Array<{ kind: 'warning' | 'info'; message: string }>;
}

const J1_NETS: Record<string, string> = { '1': 'net:vin24', '2': 'net:gnd' };
const C1_NETS: Record<string, string> = { '1': 'net:vin24', '2': 'net:gnd' };
const C2_NETS: Record<string, string> = { '1': 'net:vin24', '2': 'net:gnd' };
const U1_NETS: Record<string, string> = { '1': 'net:vin24', '2': 'net:en', '3': 'net:fb', '4': 'net:gnd', '5': 'net:pg', '6': 'net:boot', '7': 'net:sw', '8': 'net:gnd' };
const C3_NETS: Record<string, string> = { '1': 'net:sw', '2': 'net:boot' };
const R3_NETS: Record<string, string> = { '1': 'net:en', '2': 'net:vin24' };
const R4_NETS: Record<string, string> = { '1': 'net:vout5', '2': 'net:gnd' };
const R6_NETS: Record<string, string> = { '1': 'net:pg', '2': 'net:vout_sense' };
const L1_NETS: Record<string, string> = { '1': 'net:sw', '2': 'net:vout5' };
const C4_NETS: Record<string, string> = { '1': 'net:vout5', '2': 'net:gnd' };
const C5_NETS: Record<string, string> = { '1': 'net:vout5', '2': 'net:gnd' };
const D1_NETS: Record<string, string> = { '1': 'net:sw', '2': 'net:gnd' };
const R1_NETS: Record<string, string> = { '1': 'net:vout5', '2': 'net:fb' };
const R2_NETS: Record<string, string> = { '1': 'net:fb', '2': 'net:gnd' };
const C6_NETS: Record<string, string> = { '1': 'net:vout5', '2': 'net:fb' };
const J2_NETS: Record<string, string> = { '1': 'net:vout5', '2': 'net:gnd' };

const placements: FootprintPlacement[] = [
  { componentId: 'cmp:j1', footprintId: 'fp:conn-2', reference: 'J1', value: 'VIN 24V', x: 5.0, y: 15.0, rotation: 0, linked: true, pinNets: J1_NETS },
  { componentId: 'cmp:c1', footprintId: 'fp:1206', reference: 'C1', value: '10µF', x: 13.5, y: 6.6, rotation: 0, linked: true, pinNets: C1_NETS },
  { componentId: 'cmp:c2', footprintId: 'fp:1206', reference: 'C2', value: '10µF', x: 13.5, y: 23.4, rotation: 180, linked: true, pinNets: C2_NETS },
  { componentId: 'cmp:u1', footprintId: 'fp:so8', reference: 'U1', value: 'BUCK-CTRL-01', x: 13.0, y: 15.0, rotation: 0, linked: true, pinNets: U1_NETS },
  { componentId: 'cmp:c3', footprintId: 'fp:0603', reference: 'C3', value: '100nF', x: 18.6, y: 8.4, rotation: 0, linked: true, pinNets: C3_NETS },
  { componentId: 'cmp:r3', footprintId: 'fp:0603', reference: 'R3', value: '100k', x: 18.6, y: 21.6, rotation: 0, linked: true, pinNets: R3_NETS },
  { componentId: 'cmp:r4', footprintId: 'fp:0603', reference: 'R4', value: '20k', x: 10.0, y: 2.2, rotation: 90, linked: true, pinNets: R4_NETS },
  { componentId: 'cmp:r6', footprintId: 'fp:0603', reference: 'R6', value: '10k', x: 6.5, y: 27.5, rotation: 0, linked: true, pinNets: R6_NETS },
  { componentId: 'cmp:l1', footprintId: 'fp:ind-shielded', reference: 'L1', value: '4.7µH', x: 24.0, y: 15.0, rotation: 0, linked: true, pinNets: L1_NETS },
  { componentId: 'cmp:c4', footprintId: 'fp:1206', reference: 'C4', value: '22µF', x: 31.0, y: 9.4, rotation: 0, linked: true, pinNets: C4_NETS },
  { componentId: 'cmp:c5', footprintId: 'fp:1206', reference: 'C5', value: '22µF', x: 31.0, y: 20.6, rotation: 180, linked: true, pinNets: C5_NETS },
  { componentId: 'cmp:d1', footprintId: 'fp:sma', reference: 'D1', value: 'SS34', x: 20.6, y: 25.6, rotation: 0, linked: true, pinNets: D1_NETS },
  { componentId: 'cmp:r1', footprintId: 'fp:0603', reference: 'R1', value: '10k', x: 36.0, y: 12.6, rotation: 90, linked: true, pinNets: R1_NETS },
  { componentId: 'cmp:r2', footprintId: 'fp:0603', reference: 'R2', value: '2.2Ω', x: 36.0, y: 17.4, rotation: 90, linked: true, pinNets: R2_NETS },
  { componentId: 'cmp:c6', footprintId: 'fp:0603', reference: 'C6', value: '4.7nF', x: 26.4, y: 25.4, rotation: 0, linked: true, pinNets: C6_NETS },
  { componentId: 'cmp:j2', footprintId: 'fp:conn-2', reference: 'J2', value: 'VOUT 5V', x: 38.0, y: 15.0, rotation: 0, linked: true, pinNets: J2_NETS },
];

function transformPad(_def: FootprintDef, placement: FootprintPlacement, pad: Pad, index: number): Pad {
  // rotate and translate pad center; keep pad size in footprint frame (90° swap)
  const rot = placement.rotation;
  const cos = rot === 0 ? 1 : rot === 180 ? -1 : 0;
  const sin = rot === 0 ? 0 : rot === 90 ? 1 : rot === 180 ? 0 : -1;
  const rx = pad.x * cos - pad.y * sin;
  const ry = pad.x * sin + pad.y * cos;
  const w = rot === 90 || rot === 270 ? pad.height : pad.width;
  const h = rot === 90 || rot === 270 ? pad.width : pad.height;
  const netId = placement.pinNets?.[pad.number];
  return {
    ...pad,
    id: `pad:${placement.reference}:${pad.number}:${index}`,
    footprintId: `fpinst:${placement.reference}`,
    x: mm(placement.x) + rx,
    y: mm(placement.y) + ry,
    width: w,
    height: h,
    rotation: rot,
    netId,
  };
}

export function buildFootprints(): Footprint[] {
  return placements.map((pl) => {
    const def = footprintDefById(pl.footprintId);
    if (!def) throw new Error(`Unknown footprint ${pl.footprintId}`);
    const pads = def.pads.map((pad, i) => transformPad(def, pl, pad, i));
    return {
      id: `fpinst:${pl.reference}`,
      name: def.name,
      libraryId: `libfp:${def.id}`,
      reference: pl.reference,
      value: pl.value,
      x: mm(pl.x),
      y: mm(pl.y),
      rotation: pl.rotation,
      side: 'top' as const,
      pads,
      courtyard: def.courtyard,
      silkscreen: def.silkscreen,
      heightMm: def.heightMm,
      linked: pl.linked,
      componentId: pl.componentId,
      annotations: pl.annotations,
      demo: 'demo' as const,
    };
  });
}

export const footprintPlacements = placements;

/* ----------------------------------------------------------------------------
 * Tracks & vias
 * -------------------------------------------------------------------------- */

type Seg = [number, number, number, number]; // mm coords

export function buildTracks(): Track[] {
  const out: Track[] = [];
  let n = 0;
  const add = (netId: string, layer: LayerId, widthMm: number, segs: Seg[]) => {
    for (const [x1, y1, x2, y2] of segs) {
      n += 1;
      out.push({
        id: `trk:${n}`,
        name: `Track ${n}`,
        layer,
        netId,
        width: mm(widthMm),
        x1: mm(x1),
        y1: mm(y1),
        x2: mm(x2),
        y2: mm(y2),
        demo: 'demo',
      });
    }
  };

  // +24V rail: J1 pad1 → C1 pad1 → U1 pin1 → C2 pad1
  add('net:vin24', 'F.Cu', 0.6, [
    [5.0, 12.46, 11.9, 12.46],
    [11.9, 12.46, 11.9, 6.6],
    [11.9, 6.6, 12.5, 6.6],
    [11.9, 6.6, 11.9, 13.095],
    [11.9, 13.095, 10.3, 13.095],
    [11.9, 13.095, 11.9, 23.4],
    [11.9, 23.4, 12.5, 23.4],
  ]);

  // GND: J1 pad2 → C1 → C2 → U1 pin4/8 → J2 pad2 (B.Cu)
  add('net:gnd', 'B.Cu', 0.8, [
    [5.0, 17.54, 8.5, 17.54],
    [8.5, 17.54, 8.5, 6.6],
    [8.5, 6.6, 14.5, 6.6],
    [8.5, 17.54, 8.5, 23.4],
    [8.5, 23.4, 14.5, 23.4],
    [8.5, 17.54, 10.46, 17.54],
    [10.46, 17.54, 10.46, 15.0],
    [10.46, 15.0, 10.3, 15.0],
    [30.0, 17.54, 36.0, 18.545],
    [30.0, 17.54, 30.0, 10.0],
    [30.0, 10.0, 36.0, 10.0],
  ]);

  // SW node: U1 pin7 → L1 → D1 → C3
  add('net:sw', 'F.Cu', 0.5, [
    [15.7, 14.365, 18.26, 14.365],
    [18.26, 14.365, 18.26, 15.0],
    [18.26, 15.0, 21.6, 15.0],
    [18.26, 15.0, 18.26, 25.6],
    [18.26, 25.6, 18.3, 25.6],
    [18.6, 10.94, 18.6, 10.04],
    [18.6, 10.04, 18.26, 10.04],
    [18.26, 10.04, 18.26, 15.0],
  ]);

  // +5V output rail (high current 1.2 mm): L1 pad2 → C4 → J2 pad1 → C5 → R1/R4/C6
  add('net:vout5', 'F.Cu', 1.2, [
    [26.4, 14.4, 29.9, 14.4],
    [29.9, 14.4, 29.9, 9.4],
    [29.9, 9.4, 30.0, 9.4],
    [29.9, 14.4, 29.9, 20.6],
    [29.9, 20.6, 31.0, 20.6],
    [39.0, 20.6, 39.0, 12.46],
    [39.0, 20.6, 39.0, 17.54],
    [39.0, 12.46, 39.0, 17.54],
    [39.0, 17.54, 36.0, 13.5],
    [36.0, 13.5, 36.0, 10.0],
    [36.0, 10.0, 31.0, 10.0],
    [26.4, 25.4, 36.0, 25.4],
    [36.0, 25.4, 36.0, 13.5],
  ]);

  // EN: U1 pin2 → R3
  add('net:en', 'F.Cu', 0.2, [
    [10.3, 15.0, 9.2, 15.0],
    [9.2, 15.0, 9.2, 21.6],
    [9.2, 21.6, 17.8, 21.6],
  ]);

  // FB: U1 pin3 ← R1/R2/C6 (B.Cu)
  add('net:fb', 'B.Cu', 0.2, [
    [10.3, 17.54, 8.0, 17.54],
    [8.0, 17.54, 8.0, 12.6],
    [8.0, 12.6, 36.0, 12.6],
    [36.0, 12.6, 36.0, 17.4],
    [36.0, 17.4, 27.2, 17.4],
    [27.2, 17.4, 27.2, 25.4],
    [27.2, 25.4, 27.2, 25.4],
  ]);

  // BOOT: U1 pin6 → C3 pad2 (B.Cu) — demo partial, still shows 1 unconnected
  add('net:boot', 'B.Cu', 0.2, [
    [15.7, 15.635, 17.0, 15.635],
    [17.0, 15.635, 17.0, 8.4],
    [17.0, 8.4, 17.8, 8.4],
  ]);

  // GND_SENSE (B.Cu)
  add('net:gnd_sense', 'B.Cu', 0.2, [
    [6.5, 27.5, 6.5, 29.0],
    [6.5, 29.0, 10.46, 29.0],
  ]);

  // VOUT_SENSE (B.Cu)
  add('net:vout_sense', 'B.Cu', 0.2, [
    [5.7, 27.5, 5.7, 29.3],
    [5.7, 29.3, 8.0, 29.3],
  ]);

  return out;
}

export function buildVias(): Via[] {
  const v = (netId: string, x: number, y: number, diameterMm = 0.7, drillMm = 0.35): Via => ({
    id: `via:${netId.replace('net:', '')}:${x.toFixed(2)}:${y.toFixed(2)}`,
    name: `Via ${netId} @ ${x},${y}`,
    netId,
    x: mm(x),
    y: mm(y),
    diameter: mm(diameterMm),
    drill: mm(drillMm),
    type: 'through',
    layers: ['F.Cu', 'B.Cu'],
    demo: 'demo',
  });
  return [
    v('net:vin24', 11.9, 17.0, 0.8, 0.4),
    v('net:gnd', 8.5, 16.0, 0.9, 0.45),
    v('net:gnd', 30.0, 14.0, 0.9, 0.45),
    v('net:sw', 18.26, 20.0, 0.8, 0.4),
    v('net:vout5', 33.0, 10.0, 1.0, 0.5),
    v('net:vout5', 34.0, 20.6, 1.0, 0.5),
    v('net:fb', 36.0, 12.6, 0.6, 0.3),
    v('net:fb', 20.0, 17.4, 0.6, 0.3),
    v('net:boot', 17.0, 8.4, 0.6, 0.3),
  ];
}

export function buildZones(): Zone[] {
  return [
    {
      id: 'zone:gnd-top',
      name: 'GND Pour (F.Cu)',
      layer: 'F.Cu',
      netId: 'net:gnd',
      priority: 1,
      fill: 'solid',
      clearance: mm(0.3),
      minThickness: mm(0.2),
      outline: [
        { x: mm(2.0), y: mm(2.0) },
        { x: mm(38.0), y: mm(2.0) },
        { x: mm(38.0), y: mm(28.0) },
        { x: mm(2.0), y: mm(28.0) },
      ],
      filled: true,
      thermalRelief: true,
      demo: 'demo',
    },
    {
      id: 'zone:gnd-bot',
      name: 'GND Pour (B.Cu)',
      layer: 'B.Cu',
      netId: 'net:gnd',
      priority: 1,
      fill: 'solid',
      clearance: mm(0.3),
      minThickness: mm(0.2),
      outline: [
        { x: mm(2.0), y: mm(2.0) },
        { x: mm(38.0), y: mm(2.0) },
        { x: mm(38.0), y: mm(28.0) },
        { x: mm(2.0), y: mm(28.0) },
      ],
      filled: true,
      thermalRelief: true,
      demo: 'demo',
    },
  ];
}

/* ----------------------------------------------------------------------------
 * Board
 * -------------------------------------------------------------------------- */

export const BOARD_W_MM = 40;
export const BOARD_H_MM = 30;

export function buildBoard(): Board {
  return {
    id: 'board:main',
    name: '24V-to-5V-3A-Demo Board',
    projectId: 'project:demo',
    widthMm: BOARD_W_MM,
    heightMm: BOARD_H_MM,
    outline: {
      points: [
        { x: mm(0), y: mm(0) },
        { x: mm(40), y: mm(0) },
        { x: mm(40), y: mm(30) },
        { x: mm(0), y: mm(30) },
      ],
      cornerRadiusMm: 1.5,
    },
    origin: { x: 0, y: 0 },
    gridMm: 0.5,
    layers: boardLayers.map((l) => ({ ...l })),
    footprints: buildFootprints(),
    tracks: buildTracks(),
    vias: buildVias(),
    zones: buildZones(),
    activeLayer: 'F.Cu',
    edgeClearanceMm: 0.5,
    thicknessMm: 1.6,
    demo: 'demo',
  };
}

/* ----------------------------------------------------------------------------
 * Layer stack
 * -------------------------------------------------------------------------- */

export function buildLayerStack(): LayerStack {
  const stack: StackLayer[] = [
    { id: 'stack:1', order: 1, layerId: 'F.Silkscreen', name: 'F.Silkscreen', type: 'silkscreen', typeLabel: 'Silkscreen', color: '#f5f5f5', material: 'Legend ink (white)', demo: 'demo' },
    { id: 'stack:2', order: 2, layerId: 'F.Mask', name: 'F.Mask', type: 'mask', typeLabel: 'Solder Mask', color: '#8b5cf6', material: 'Photoimageable solder mask (demo)', demo: 'demo' },
    { id: 'stack:3', order: 3, layerId: 'F.Cu', name: 'F.Cu', type: 'copper', typeLabel: 'Copper', copperThicknessUm: 35, color: '#e04848', material: 'Copper (1 oz)', demo: 'demo' },
    { id: 'stack:4', order: 4, layerId: 'B.Cu', name: 'Core (Dielectric)', type: 'dielectric', typeLabel: 'Dielectric', dielectricThicknessUm: 1500, color: '#20303a', material: 'FR-4 (demo)', demo: 'demo' },
    { id: 'stack:5', order: 5, layerId: 'B.Cu', name: 'B.Cu', type: 'copper', typeLabel: 'Copper', copperThicknessUm: 35, color: '#3b82f6', material: 'Copper (1 oz)', demo: 'demo' },
    { id: 'stack:6', order: 6, layerId: 'B.Mask', name: 'B.Mask', type: 'mask', typeLabel: 'Solder Mask', color: '#6d28d9', material: 'Photoimageable solder mask (demo)', demo: 'demo' },
    { id: 'stack:7', order: 7, layerId: 'B.Silkscreen', name: 'B.Silkscreen', type: 'silkscreen', typeLabel: 'Silkscreen', color: '#c9d1d9', material: 'Legend ink (white)', demo: 'demo' },
  ];
  const total = stack.reduce((sum, l) => sum + (l.copperThicknessUm ?? l.dielectricThicknessUm ?? 0), 0);
  return {
    layers: stack,
    totalThicknessMm: +(total / 1000).toFixed(3),
    boardThicknessMm: 1.6,
    surfaceFinish: 'ENIG (demo)',
    demoConfig: true,
  };
}

/** Recompute the stack total thickness from layer thicknesses (demo arithmetic only). */
export function recomputeStackTotal(stack: LayerStack): LayerStack {
  const total = stack.layers.reduce((sum, l) => sum + (l.copperThicknessUm ?? l.dielectricThicknessUm ?? 0), 0);
  return { ...stack, totalThicknessMm: +(total / 1000).toFixed(3) };
}

export const netById = (id: string): Net | undefined => nets.find((n) => n.id === id);
export const netClassById = (id: string): NetClass | undefined => netClasses.find((n) => n.id === id);
export { netToClass };


