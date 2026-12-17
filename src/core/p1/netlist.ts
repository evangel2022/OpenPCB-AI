// SPDX-License-Identifier: Apache-2.0
// Real-project netlist & component mapping (P1-001) — OpenPCB's own analysis of saved KiCad files.
//
// What is authoritative / what is derived (must be shown in the UI):
//   * PCB netlist  = net assignments saved in the .kicad_pcb pads/tracks/vias (the board's saved
//                    net data; real KiCad data, parsed by OpenPCB).
//   * Schematic netlist = OpenPCB-derived connectivity from saved schematic wires, junctions,
//                    labels, power symbols and symbol pins. It is NOT KiCad's official netlist
//                    export (no KiCad CLI available in this environment) and bus expansion,
//                    multi-unit edge cases and some hierarchical semantics are limited.
//   * Comparison = pin-set comparison between the two (by REF + pin/pad number) to surface
//                    mapping gaps/inconsistencies. Never presented as KiCad ERC/DRC or official
//                    netlist verification.
import { naturalCompareRef, type PcbData, type PcbPad, type SchData, type SchSymbol } from './model';
import type { KicadProject, KicadSheetNode } from '../kicad/types';

/* ------------------------------ PCB netlist -------------------------------- */

export interface PcbNetPin {
  ref: string;
  pin: string;
  padType: string;
}

export interface PcbNetInfo {
  id: number;
  name: string;
  pins: PcbNetPin[];
  trackCount: number;
  arcTrackCount: number;
  viaCount: number;
  zoneFillCount: number;
  components: string[];
  /** true when the net has ≥2 pads but no track/via/zone-fill copper (heuristic) */
  noRoutingCopper: boolean;
}

export interface PcbNetlist {
  nets: PcbNetInfo[];
  padCount: number;
  padNoNet: PcbNetPin[];
  /** pins whose net id is set but the net name/id is missing in the net table */
  unknownNetRefs: Array<{ ref: string; pin: string; netId: number }>;
}

export function buildPcbNetlist(pcb: PcbData): PcbNetlist {
  const byNet = new Map<number, PcbNetPin[]>();
  const netIdsInTable = new Set(pcb.nets.map((n) => n.id));
  const padNoNet: PcbNetPin[] = [];
  const unknownNetRefs: Array<{ ref: string; pin: string; netId: number }> = [];
  let padCount = 0;
  for (const fp of pcb.footprints) {
    for (const pad of fp.pads) {
      padCount += 1;
      if (pad.netId === null || pad.netId === 0 || !pad.netName) {
        if (pad.type !== 'np_thru_hole') padNoNet.push({ ref: fp.ref, pin: pad.number, padType: pad.type });
        continue;
      }
      if (!netIdsInTable.has(pad.netId)) unknownNetRefs.push({ ref: fp.ref, pin: pad.number, netId: pad.netId });
      const list = byNet.get(pad.netId) ?? [];
      list.push({ ref: fp.ref, pin: pad.number, padType: pad.type });
      byNet.set(pad.netId, list);
    }
  }
  const trackCount = new Map<number, number>();
  for (const t of pcb.tracks) if (t.netId !== null) trackCount.set(t.netId, (trackCount.get(t.netId) ?? 0) + 1);
  const arcCount = new Map<number, number>();
  for (const t of pcb.arcTracks) if (t.netId !== null) arcCount.set(t.netId, (arcCount.get(t.netId) ?? 0) + 1);
  const viaCount = new Map<number, number>();
  for (const v of pcb.vias) if (v.netId !== null) viaCount.set(v.netId, (viaCount.get(v.netId) ?? 0) + 1);
  const zoneFillCount = new Map<number, number>();
  for (const z of pcb.zones) {
    if (z.netId !== null && z.fills.length) zoneFillCount.set(z.netId, (zoneFillCount.get(z.netId) ?? 0) + z.fills.length);
  }
  const nets: PcbNetInfo[] = [];
  const seen = new Set<number>();
  for (const n of pcb.nets) {
    if (n.id === 0 || !n.name) continue;
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    const pins = (byNet.get(n.id) ?? []).slice().sort((a, b) => naturalCompareRef(a.ref, b.ref) || a.pin.localeCompare(b.pin));
    const comps = Array.from(new Set(pins.map((p) => p.ref))).sort(naturalCompareRef);
    const tracksN = trackCount.get(n.id) ?? 0;
    const arcsN = arcCount.get(n.id) ?? 0;
    const viasN = viaCount.get(n.id) ?? 0;
    const zonesN = zoneFillCount.get(n.id) ?? 0;
    nets.push({
      id: n.id,
      name: n.name,
      pins,
      trackCount: tracksN,
      arcTrackCount: arcsN,
      viaCount: viasN,
      zoneFillCount: zonesN,
      components: comps,
      noRoutingCopper: pins.length >= 2 && tracksN === 0 && arcsN === 0 && viasN === 0 && zonesN === 0,
    });
  }
  // nets that pads reference but that are not in the net table (name from pads)
  for (const [id, pins] of byNet) {
    if (seen.has(id)) continue;
    const name = pcb.footprints.flatMap((f) => f.pads).find((p) => p.netId === id)?.netName ?? `net-${id}`;
    nets.push({
      id,
      name,
      pins,
      trackCount: trackCount.get(id) ?? 0,
      arcTrackCount: arcCount.get(id) ?? 0,
      viaCount: viaCount.get(id) ?? 0,
      zoneFillCount: zoneFillCount.get(id) ?? 0,
      components: Array.from(new Set(pins.map((p) => p.ref))).sort(naturalCompareRef),
      noRoutingCopper: pins.length >= 2 && !(trackCount.get(id) ?? 0) && !(arcCount.get(id) ?? 0) && !(viaCount.get(id) ?? 0) && !(zoneFillCount.get(id) ?? 0),
    });
  }
  nets.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  return { nets, padCount, padNoNet, unknownNetRefs };
}

/* --------------------------- Schematic netlist ----------------------------- */

export interface SchNetPin {
  ref: string;
  pin: string;
  instance: string;
}

export interface SchNet {
  name: string;
  pins: SchNetPin[];
  instances: string[];
  /** net involves bus notation / bus wire — bus members were not expanded */
  bus: boolean;
  autoNamed: boolean;
  names: string[];
  conflicts: string[];
}

export interface SchNetlist {
  nets: SchNet[];
  pinCount: number;
  symbolCount: number;
  instanceCount: number;
  /** sheet file names that appear in more than one non-root instance (repeated sub-sheets) */
  repeatedInstanceFiles: string[];
  busCount: number;
  busEntryCount: number;
  /** count of bus-related labels/sheet pins; these nets are not fully expanded */
  unresolvedBusCount: number;
  diagnostics: string[];
}

interface SheetInstance {
  key: string;
  file: string;
  pathLabel: string; // '' for root; sheetname/path for children
  parentKey: string | null;
  /** index of the matching (sheet ...) block in the parent's schematic */
  parentSheetIndex: number | null;
}

function collectInstances(project: Pick<KicadProject, 'sheetTree' | 'schematicRoot' | 'sheetFiles'>): SheetInstance[] {
  const out: SheetInstance[] = [];
  const walkChildren = (node: KicadSheetNode, key: string, pathLabel: string) => {
    let idx = 0;
    for (const child of node.children) {
      const blockIndex = idx;
      idx += 1;
      let childPath = child.title || child.file;
      const nextCandidate = pathLabel ? `${pathLabel}/${childPath}` : childPath;
      if (out.some((i) => i.pathLabel === nextCandidate)) childPath = `${childPath}#${idx}`;
      const nextPath = pathLabel ? `${pathLabel}/${childPath}` : childPath;
      const ck = `${key}>${blockIndex}:${child.file}`;
      out.push({ key: ck, file: child.file, pathLabel: nextPath, parentKey: key, parentSheetIndex: blockIndex });
      if (child.children.length) walkChildren(child, ck, nextPath);
    }
  };
  if (project.sheetTree) {
    const rootKey = `root:${project.sheetTree.file}`;
    out.push({ key: rootKey, file: project.sheetTree.file, pathLabel: '', parentKey: null, parentSheetIndex: null });
    walkChildren(project.sheetTree, rootKey, '');
  }
  return out;
}

class DSU {
  private p = new Map<string, string>();
  find(x: string): string {
    let r = x;
    while (this.p.has(r) && this.p.get(r) !== r) r = this.p.get(r)!;
    let c = x;
    while (this.p.has(c) && this.p.get(c) !== c && this.p.get(c) !== r) {
      const n = this.p.get(c)!;
      this.p.set(c, r);
      c = n;
    }
    if (!this.p.has(r)) this.p.set(r, r);
    return r;
  }
  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.p.set(rb, ra);
  }
}

const COORD_Q = 100; // 0.01 mm grid
export function pointKey(x: number, y: number): string {
  return `${Math.round(x * COORD_Q)}:${Math.round(y * COORD_Q)}`;
}

function pointOnSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number, tol = 0.02): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return Math.hypot(px - x1, py - y1) <= tol;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)) <= tol;
}

/**
 * Derive a schematic netlist (OpenPCB-derived) from parsed schematics + saved hierarchy.
 * Connectivity model: wires connect their endpoints; any pin / label / junction / wire-end lying
 * on a wire (endpoint or interior) joins that wire; crossing wires without a junction do not
 * connect; power symbols with the same value are global; hierarchical labels join the parent
 * sheet pin of the same name; global labels are global; same-name non-bus local/hierarchical
 * labels connect within the SAME sheet instance even without wire geometry (KiCad label-scope
 * semantics; not across instances). Buses are recognised but NOT expanded.
 */
export function buildSchematicNetlist(schematics: Map<string, SchData>, project: Pick<KicadProject, 'sheetTree' | 'schematicRoot' | 'sheetFiles'>): SchNetlist {
  const diagnostics: string[] = [];
  const instances = collectInstances(project);
  const dsu = new DSU();
  // per-instance point + wire bookkeeping
  interface InstData {
    inst: SheetInstance;
    sch: SchData;
    wireNodes: string[];
    points: Array<{ key: string; kind: 'pin' | 'label' | 'power' | 'junction' | 'nc'; ref?: string; pin?: string; name?: string; labelKind?: string; bus?: boolean }>;
  }
  const instDatas: InstData[] = [];
  for (const inst of instances) {
    const sch = schematics.get(inst.file);
    if (!sch) continue;
    const wireNodes: string[] = [];
    sch.wires.forEach((w, i) => {
      const wn = `${inst.key}::w:${i}`;
      wireNodes.push(wn);
      dsu.union(wn, `${inst.key}::p:${pointKey(w.x1, w.y1)}`);
      dsu.union(wn, `${inst.key}::p:${pointKey(w.x2, w.y2)}`);
    });
    const points: InstData['points'] = [];
    const addPoint = (x: number, y: number, data: Omit<InstData['points'][number], 'key'>) => {
      const key = `${inst.key}::p:${pointKey(x, y)}`;
      points.push({ key, ...data });
      // connect to any wire that contains this point
      sch.wires.forEach((w, i) => {
        if (pointOnSegment(x, y, w.x1, w.y1, w.x2, w.y2)) dsu.union(key, `${inst.key}::w:${i}`);
      });
    };
    for (const s of sch.symbols) {
      const isPower = s.ref.startsWith('#');
      for (const p of s.pins) {
        addPoint(p.x, p.y, { kind: isPower ? 'power' : 'pin', ref: s.ref, pin: p.number, name: isPower ? s.value : undefined });
      }
    }
    for (const l of sch.labels) {
      addPoint(l.x, l.y, { kind: 'label', name: l.name, labelKind: l.kind, bus: /\[|\.\./.test(l.name) || l.kind === 'hierarchical_label' && /\[/.test(l.name) });
    }
    for (const j of sch.junctions) addPoint(j[0], j[1], { kind: 'junction' });
    for (const n of sch.noConnects) addPoint(n[0], n[1], { kind: 'nc' });
    instDatas.push({ inst, sch, wireNodes, points });
  }

  // Global nets: power symbols (same value) and global labels
  const powerKey = (value: string) => `GLOBAL::power:${value}`;
  const globalLabelKey = (name: string) => `GLOBAL::glabel:${name}`;
  for (const d of instDatas) {
    for (const p of d.points) {
      if (p.kind === 'power' && p.name) {
        if (p.name === 'PWR_FLAG') continue;
        dsu.union(p.key, powerKey(p.name));
      }
      if (p.kind === 'label' && p.labelKind === 'global_label' && p.name) dsu.union(p.key, globalLabelKey(p.name));
    }
  }

  // P1-002 WP1 fix: same-name non-bus local / hierarchical labels on the SAME sheet instance are
  // one net in KiCad label-scope semantics, even when they are not joined by wire geometry.
  // (Independent validation found kit's repeated `BKPT-` / `RSTI-` labels were split into multiple
  // nets, under-reporting 1 pin-swap mismatch.) Labels never merge across sheet instances; global
  // labels are already merged globally above; bus labels remain unexpanded/approximate.
  for (const d of instDatas) {
    const byName = new Map<string, string[]>();
    for (const p of d.points) {
      if (p.kind === 'label' && p.name && !p.bus && p.labelKind !== 'global_label') {
        const arr = byName.get(p.name);
        if (arr) arr.push(p.key);
        else byName.set(p.name, [p.key]);
      }
    }
    for (const keys of byName.values()) {
      for (let i = 1; i < keys.length; i += 1) dsu.union(keys[0], keys[i]);
    }
  }

  // Cross-sheet: parent sheet pin ↔ child hierarchical label (same name)
  const byKey = new Map(instDatas.map((d) => [d.inst.key, d]));
  for (const d of instDatas) {
    if (!d.inst.parentKey || d.inst.parentSheetIndex === null) continue;
    const parent = byKey.get(d.inst.parentKey);
    if (!parent) continue;
    const sheetBlock = parent.sch.sheets[d.inst.parentSheetIndex];
    if (!sheetBlock) continue;
    for (const pin of sheetBlock.pins) {
      const hierLabels = d.points.filter((p) => p.kind === 'label' && p.labelKind === 'hierarchical_label' && p.name === pin.name);
      const parentPoint = `${parent.inst.key}::p:${pointKey(pin.x, pin.y)}`;
      for (const hl of hierLabels) dsu.union(parentPoint, hl.key);
    }
  }

  // Collect components
  interface Comp {
    pins: Array<{ ref: string; pin: string; instance: string }>;
    power: string[];
    labels: Array<{ name: string; kind: string }>;
    bus: boolean;
    instances: Set<string>;
  }
  const comps = new Map<string, Comp>();
  const getComp = (key: string): Comp => {
    const root = dsu.find(key);
    let c = comps.get(root);
    if (!c) {
      c = { pins: [], power: [], labels: [], bus: false, instances: new Set() };
      comps.set(root, c);
    }
    return c;
  };
  for (const d of instDatas) {
    for (const p of d.points) {
      if (p.kind === 'pin' && p.ref && p.pin !== undefined) {
        const c = getComp(p.key);
        c.pins.push({ ref: p.ref, pin: p.pin, instance: d.inst.key });
        c.instances.add(d.inst.key);
      } else if (p.kind === 'power' && p.name) {
        const c = getComp(p.key);
        if (p.name !== 'PWR_FLAG') c.power.push(p.name);
        c.instances.add(d.inst.key);
      } else if (p.kind === 'label' && p.name) {
        const c = getComp(p.key);
        c.labels.push({ name: p.name, kind: p.labelKind ?? 'label' });
        if (p.bus) c.bus = true;
        c.instances.add(d.inst.key);
      }
    }
  }

  const instByKey = new Map(instances.map((i) => [i.key, i]));
  let busCount = 0;
  let busEntryCount = 0;
  let unresolvedBusCount = 0;
  for (const d of instDatas) {
    busCount += d.sch.buses.length;
    busEntryCount += d.sch.busEntryCount;
    for (const p of d.points) {
      if (p.kind === 'label' && p.bus) unresolvedBusCount += 1;
    }
    for (const sh of d.sch.sheets) for (const pin of sh.pins) if (/\[/.test(pin.name)) unresolvedBusCount += 1;
  }
  if (unresolvedBusCount > 0) {
    diagnostics.push(`检测到 ${unresolvedBusCount} 个总线/总线标签相关项：OpenPCB 未展开总线成员（总线相关网络仅按字面名近似连接）`);
  }

  const nets: SchNet[] = [];
  let pinCount = 0;
  for (const c of comps.values()) {
    const pinsSorted = c.pins.slice().sort((a, b) => naturalCompareRef(a.ref, b.ref) || a.pin.localeCompare(b.pin));
    pinCount += pinsSorted.length;
    const powerNames = Array.from(new Set(c.power)).sort();
    const labelNames = Array.from(new Set(c.labels.map((l) => l.name))).sort();
    const allNames = Array.from(new Set([...powerNames, ...labelNames])).sort();
    let name: string;
    let autoNamed = false;
    let conflicts: string[] = [];
    let chosenKind = '';
    if (powerNames.length) {
      name = powerNames[0];
      chosenKind = 'power';
      if (powerNames.length > 1) conflicts = powerNames;
    } else if (labelNames.length) {
      const global = c.labels.filter((l) => l.kind === 'global_label').map((l) => l.name).sort();
      const hier = c.labels.filter((l) => l.kind === 'hierarchical_label').map((l) => l.name).sort();
      if (global.length) {
        name = global[0];
        chosenKind = 'global';
      } else if (hier.length) {
        name = hier[0];
        chosenKind = 'hier';
      } else {
        name = labelNames[0];
        chosenKind = 'local';
      }
      if (allNames.length > 1) conflicts = allNames;
    } else if (pinsSorted.length) {
      autoNamed = true;
      name = `Net-(${pinsSorted[0].ref}-Pad${pinsSorted[0].pin})`;
    } else {
      continue; // component without pins or names (e.g. orphan PWR_FLAG)
    }
    // Disambiguate local nets in sub-sheet instances
    let displayName = name;
    if ((chosenKind === 'local' || chosenKind === 'hier' || autoNamed) && c.instances.size === 1) {
      const only = instByKey.get(Array.from(c.instances)[0]);
      if (only && only.pathLabel) displayName = `${only.pathLabel}/${name}`;
    }
    const net: SchNet = {
      name: displayName,
      pins: pinsSorted,
      instances: Array.from(c.instances).sort(),
      bus: c.bus,
      autoNamed,
      names: allNames,
      conflicts,
    };
    nets.push(net);
  }
  nets.sort((a, b) => a.name.localeCompare(b.name));
  const symbolCount = instDatas.reduce((n, d) => n + d.sch.symbols.length, 0);
  const fileCounts = new Map<string, number>();
  for (const inst of instances) {
    if (inst.parentKey === null) continue;
    fileCounts.set(inst.file, (fileCounts.get(inst.file) ?? 0) + 1);
  }
  const repeatedInstanceFiles = Array.from(fileCounts.entries())
    .filter(([, n]) => n > 1)
    .map(([f]) => f)
    .sort();
  return {
    nets,
    pinCount,
    symbolCount,
    instanceCount: instances.length,
    repeatedInstanceFiles,
    busCount,
    busEntryCount,
    unresolvedBusCount,
    diagnostics,
  };
}

/* ----------------------------- Netlist comparison --------------------------- */

export type NetCompareStatus = 'exact' | 'subset' | 'overlap' | 'split' | 'unmatched';

export interface NetPair {
  schNet: string;
  pcbNet: string | null;
  status: NetCompareStatus;
  schPins: number;
  pcbPins: number;
  missingPcbPins: string[];
  extraPcbPins: string[];
}

export interface NetlistComparison {
  partial: boolean;
  partialReasons: string[];
  /** schematic nets with ≥1 pin */
  schNets: number;
  pcbNets: number;
  exact: number;
  subset: number;
  overlap: number;
  split: number;
  unmatched: number;
  pcbOnlyNets: Array<{ name: string; pins: number }>;
  pairs: NetPair[];
  mismatchedPins: Array<{ ref: string; pin: string; schNet: string; pcbNet: string | null }>;
  pinsInSch: number;
  pinsInPcb: number;
  pinsMapped: number;
  summary: string;
}

const pinKey = (ref: string, pin: string) => `${ref}\u0000${pin}`;

export function compareNetlists(pcbNetlist: PcbNetlist, schNetlist: SchNetlist): NetlistComparison {
  // map pin -> pcb net
  const pinToPcb = new Map<string, string>();
  const pcbNetPins = new Map<string, Set<string>>();
  for (const n of pcbNetlist.nets) {
    const set = new Set<string>();
    for (const p of n.pins) {
      set.add(pinKey(p.ref, p.pin));
      pinToPcb.set(pinKey(p.ref, p.pin), n.name);
    }
    pcbNetPins.set(n.name, set);
  }
  const schNets = schNetlist.nets.filter((n) => n.pins.length > 0);
  const pairs: NetPair[] = [];
  const mismatchedPins: Array<{ ref: string; pin: string; schNet: string; pcbNet: string | null }> = [];
  const matchedPcbNets = new Set<string>();
  let exact = 0;
  let subset = 0;
  let overlap = 0;
  let split = 0;
  let unmatched = 0;
  let pinsInSch = 0;
  let pinsMapped = 0;
  const pinRef = (k: string): { ref: string; pin: string } => {
    const [ref, pin] = k.split('\u0000');
    return { ref, pin };
  };
  for (const sn of schNets) {
    const schKeys = new Set(sn.pins.map((p) => pinKey(p.ref, p.pin)));
    const pcbNames = new Map<string, number>();
    for (const k of schKeys) {
      const pn = pinToPcb.get(k);
      if (pn) {
        pcbNames.set(pn, (pcbNames.get(pn) ?? 0) + 1);
        pinsMapped += 1;
      } else {
        const { ref, pin } = pinRef(k);
        mismatchedPins.push({ ref, pin, schNet: sn.name, pcbNet: null });
      }
    }
    pinsInSch += schKeys.size;
    const sortedPcb = Array.from(pcbNames.entries()).sort((a, b) => b[1] - a[1]);
    let status: NetCompareStatus;
    let pcbNet: string | null = null;
    if (sortedPcb.length === 0) {
      status = 'unmatched';
      unmatched += 1;
    } else if (sortedPcb.length > 1) {
      status = 'split';
      split += 1;
      pcbNet = sortedPcb[0][0];
      for (const k of schKeys) {
        const pn = pinToPcb.get(k) ?? null;
        if (pn !== pcbNet && pn !== null) {
          const { ref, pin } = pinRef(k);
          mismatchedPins.push({ ref, pin, schNet: sn.name, pcbNet: pn });
        }
      }
    } else {
      pcbNet = sortedPcb[0][0];
      const pcbSet = pcbNetPins.get(pcbNet) ?? new Set<string>();
      const missingInPcb = Array.from(schKeys).filter((k) => !pcbSet.has(k));
      const extraInPcb = Array.from(pcbSet).filter((k) => !schKeys.has(k));
      if (missingInPcb.length === 0 && extraInPcb.length === 0) status = 'exact';
      else if (missingInPcb.length === 0) status = 'subset';
      else status = 'overlap';
      if (status === 'exact') exact += 1;
      else if (status === 'subset') subset += 1;
      else overlap += 1;
      for (const k of missingInPcb) {
        const { ref, pin } = pinRef(k);
        mismatchedPins.push({ ref, pin, schNet: sn.name, pcbNet: null });
      }
    }
    if (pcbNet) matchedPcbNets.add(pcbNet);
    const pcbSet = pcbNet ? (pcbNetPins.get(pcbNet) ?? new Set<string>()) : new Set<string>();
    const missingPcbPins = Array.from(schKeys)
      .filter((k) => !pcbSet.has(k))
      .map((k) => {
        const { ref, pin } = pinRef(k);
        return `${ref}.${pin}`;
      });
    const extraPcbPins = Array.from(pcbSet)
      .filter((k) => !schKeys.has(k))
      .map((k) => {
        const { ref, pin } = pinRef(k);
        return `${ref}.${pin}`;
      });
    pairs.push({
      schNet: sn.name,
      pcbNet,
      status,
      schPins: schKeys.size,
      pcbPins: pcbSet.size,
      missingPcbPins,
      extraPcbPins,
    });
  }
  const pcbOnlyNets: Array<{ name: string; pins: number }> = [];
  for (const n of pcbNetlist.nets) {
    if (n.pins.length === 0) continue;
    if (!matchedPcbNets.has(n.name)) pcbOnlyNets.push({ name: n.name, pins: n.pins.length });
  }
  pcbOnlyNets.sort((a, b) => b.pins - a.pins || a.name.localeCompare(b.name));
  const partialReasons: string[] = [];
  if (schNetlist.unresolvedBusCount > 0) partialReasons.push(`总线未展开（${schNetlist.unresolvedBusCount} 项）`);
  if (schNetlist.instanceCount > 1) partialReasons.push('多页层级连接按名称近似映射（Sheet pin ↔ 层次标签；重复子页按实例区分）');
  const partial = partialReasons.length > 0;
  const pinsInPcb = pcbNetlist.nets.reduce((n, x) => n + x.pins.length, 0);
  const summary =
    `OpenPCB 解析对比（非 KiCad 官方网表）：原理图派生网络 ${schNets.length} 个 / PCB 保存网络 ${pcbNetlist.nets.length} 个；` +
    `一致 ${exact}，子集 ${subset}，重叠 ${overlap}，跨网 ${split}，仅原理图 ${unmatched}；` +
    `PCB 独有网络 ${pcbOnlyNets.length} 个；引脚映射 ${pinsMapped}/${pinsInSch}`;
  return {
    partial,
    partialReasons,
    schNets: schNets.length,
    pcbNets: pcbNetlist.nets.length,
    exact,
    subset,
    overlap,
    split,
    unmatched,
    pcbOnlyNets,
    pairs,
    mismatchedPins: dedupePins(mismatchedPins),
    pinsInSch,
    pinsInPcb,
    pinsMapped,
    summary,
  };
}

function dedupePins(list: Array<{ ref: string; pin: string; schNet: string; pcbNet: string | null }>): Array<{ ref: string; pin: string; schNet: string; pcbNet: string | null }> {
  const seen = new Set<string>();
  const out: typeof list = [];
  for (const x of list) {
    const k = `${x.ref}.${x.pin}|${x.schNet}|${x.pcbNet ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out;
}

/* -------------------------- Component association --------------------------- */

export type MappingStatus = 'matched' | 'pcb-only' | 'sch-only' | 'mismatch' | 'duplicate';

export interface ComponentMapping {
  ref: string;
  value: string;
  pcbValue: string;
  schValue: string;
  footprint: string;
  schFootprint: string;
  pcbFootprint: string;
  status: MappingStatus;
  issues: string[];
  footprintMismatch: boolean;
  valueMismatch: boolean;
  dnp: boolean;
  inBom: boolean;
  units: number[];
  sheets: string[];
  nets: string[];
  padCount: number;
  pinCount: number;
  properties: Record<string, string>;
}

export interface MappingResult {
  components: ComponentMapping[];
  matched: number;
  pcbOnly: number;
  schOnly: number;
  mismatched: number;
  duplicates: number;
  issues: Array<{ ref: string; issue: string }>;
  summary: string;
}

export function buildComponentMapping(pcb: PcbData | null, schemas: Map<string, SchData>, instances?: Array<{ file: string; label: string }>): MappingResult {
  const pcbByRef = new Map<string, PcbData['footprints'][number][]>();
  for (const f of pcb?.footprints ?? []) {
    const key = f.ref || `(no-ref:${f.libId || 'footprint'})`;
    const list = pcbByRef.get(key) ?? [];
    list.push(f);
    pcbByRef.set(key, list);
  }
  const schByRef = new Map<string, SchSymbol[]>();
  const schSheetByRef = new Map<string, Set<string>>();
  for (const [file, sch] of schemas) {
    for (const s of sch.symbols) {
      if (!s.ref || s.ref.startsWith('#')) continue;
      const list = schByRef.get(s.ref) ?? [];
      list.push(s);
      schByRef.set(s.ref, list);
      const set = schSheetByRef.get(s.ref) ?? new Set<string>();
      set.add(file);
      schSheetByRef.set(s.ref, set);
    }
  }
  const refs = Array.from(new Set([...pcbByRef.keys(), ...schByRef.keys()])).sort(naturalCompareRef);
  const pcbNetMap = new Map<string, string[]>();
  if (pcb) {
    for (const fp of pcb.footprints) {
      const nets = Array.from(new Set(fp.pads.map((p) => p.netName).filter(Boolean))).sort();
      pcbNetMap.set(fp.ref, nets);
    }
  }
  const components: ComponentMapping[] = [];
  const issues: MappingResult['issues'] = [];
  for (const ref of refs) {
    const pcbFps = pcbByRef.get(ref) ?? [];
    const schSyms = schByRef.get(ref) ?? [];
    const pcbFp = pcbFps[0];
    const schSym = schSyms[0];
    const pcbValue = pcbFp?.value ?? '';
    const schValue = schSym?.value ?? '';
    const pcbFootprint = pcbFp?.libId ?? '';
    const schFootprint = schSym?.footprint ?? '';
    const value = pcbValue || schValue;
    const footprint = pcbFootprint || schFootprint;
    const dnp = schSyms.some((s) => s.dnp) || (pcbFp?.attrs ?? []).includes('dnp');
    const inBom = schSyms.length ? schSyms.some((s) => s.inBom) && !(pcbFp?.attrs ?? []).includes('exclude_from_bom') : !(pcbFp?.attrs ?? []).includes('exclude_from_bom');
    const issuesRef: string[] = [];
    let status: MappingStatus;
    if (pcbFps.length > 1 || schSyms.length > 1) {
      // multiple symbol units share one reference — that is normal for multi-unit symbols; duplicate only counts
      // repeated PCB footprints or repeated identical unit numbers.
      const units = schSyms.map((s) => s.unit);
      const dupUnits = units.length !== new Set(units).size;
      if (pcbFps.length > 1 || dupUnits) {
        status = 'duplicate';
        issuesRef.push(pcbFps.length > 1 ? `PCB 中存在 ${pcbFps.length} 个相同位号` : '原理图中存在重复单元位号');
      } else if (!pcbFp) {
        status = 'sch-only';
        issuesRef.push('仅原理图存在（PCB 无对应封装）');
      } else if (!schSyms.length) {
        status = 'pcb-only';
        issuesRef.push('仅 PCB 存在（原理图无对应器件）');
      } else {
        status = 'matched';
      }
    } else if (pcbFp && schSym) status = 'matched';
    else if (pcbFp) {
      status = 'pcb-only';
      issuesRef.push('仅 PCB 存在（原理图无对应器件）');
    } else {
      status = 'sch-only';
      issuesRef.push('仅原理图存在（PCB 无对应封装）');
    }
    // KiCad links a schematic footprint to the PCB footprint by the footprint NAME; the library
    // nickname may legitimately differ (e.g. standard lib vs board-local lib), so compare the
    // part after ':'.
    const fpName = (s: string): string => (s.includes(':') ? s.slice(s.indexOf(':') + 1) : s);
    let footprintMismatch = false;
    let valueMismatch = false;
    if (pcbFp && schSym) {
      if (schFootprint && pcbFootprint && fpName(schFootprint).toLowerCase() !== fpName(pcbFootprint).toLowerCase()) {
        footprintMismatch = true;
        issuesRef.push(`封装不一致：原理图 ${schFootprint} ≠ PCB ${pcbFootprint}`);
        if (status === 'matched') status = 'mismatch';
      }
      if (!schFootprint) issuesRef.push('原理图器件缺少 Footprint 属性');
      if (pcbValue && schValue && pcbValue !== schValue) {
        valueMismatch = true;
        issuesRef.push(`Value 不一致：原理图 ${schValue} ≠ PCB ${pcbValue}`);
      }
    }
    if (!value) issuesRef.push('缺少 Value');
    if (!footprint) issuesRef.push('缺少 Footprint');
    const nets = pcbNetMap.get(ref) ?? [];
    const schNets: string[] = [];
    for (const s of schSyms) for (const p of s.pins) schNets.push(`${s.ref}.${p.number}`);
    components.push({
      ref,
      value,
      pcbValue,
      schValue,
      footprint,
      schFootprint,
      pcbFootprint,
      status,
      issues: issuesRef,
      footprintMismatch,
      valueMismatch,
      dnp,
      inBom,
      units: schSyms.map((s) => s.unit).sort((a, b) => a - b),
      sheets: Array.from(schSheetByRef.get(ref) ?? []).sort(),
      nets,
      padCount: pcbFp?.pads.length ?? 0,
      pinCount: schSyms.reduce((n, s) => n + s.pins.length, 0),
      properties: { ...(schSym?.properties ?? {}), ...(pcbFp?.properties ?? {}) },
    });
    for (const i of issuesRef) issues.push({ ref, issue: i });
    void instances;
  }
  const counts = {
    matched: components.filter((c) => c.status === 'matched').length,
    pcbOnly: components.filter((c) => c.status === 'pcb-only').length,
    schOnly: components.filter((c) => c.status === 'sch-only').length,
    mismatched: components.filter((c) => c.status === 'mismatch').length,
    duplicates: components.filter((c) => c.status === 'duplicate').length,
  };
  const summary = `器件映射（OpenPCB 解析）：共 ${components.length} 个位号 — 匹配 ${counts.matched}，仅PCB ${counts.pcbOnly}，仅原理图 ${counts.schOnly}，封装/属性不一致 ${counts.mismatched}，重复位号 ${counts.duplicates}；问题 ${issues.length} 条`;
  return { components, ...counts, issues, summary };
}

/** Pads with no net (for mapping diagnostics / checks). */
export function unconnectedPads(pcb: PcbData | null): PcbPad[] {
  if (!pcb) return [];
  const out: PcbPad[] = [];
  for (const fp of pcb.footprints) {
    for (const p of fp.pads) {
      if (p.type === 'np_thru_hole') continue;
      if (p.netId === null || p.netId === 0 || !p.netName) out.push(p);
    }
  }
  return out;
}
