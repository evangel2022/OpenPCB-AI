#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""P1-003 WP4 — deterministic generator for self-authored large / high-layer KiCad projects.

Outputs (all under artifacts/p1_003/test-projects/, test-only, NOT shipped):
  scale-160/        160 components, 120 nets,  4 copper layers, single sheet
  scale-300/        300 components, 300 nets,  6 copper layers, single sheet
  scale-500/        500 components, 500 nets,  8 copper layers, single sheet
  scale-hier-300/   300 PCB components, 300 PCB nets, 6 copper layers,
                    root + `channel.kicad_sch` instantiated TWICE (2 sheet files, 3 instances),
                    hierarchical labels `H_BUS0..3` + sheet pins + root labels.
  README.md         provenance / scope
  manifest.json     expected invariants (counts, 3D model summary, BOM cases, sha256 per file)

Provenance: 100% self-authored, no third-party content, no copied KiCad demo data, no real
product identifiers. All UUIDs derive from md5(tag); all geometry is formula-driven; re-running
the generator reproduces identical bytes. Generated projects are for analysis / BOM / Gerber
scale measurement only. They have NOT been opened in KiCad or the KiCad WebView 3D viewer.

Scope of the generated data:
  - component classes: R/C (2-pad SMD), D (2-pad SMD), Q (3-pad SMD), U (4-pad SMD),
    J (4-pad through-hole header), TP (1-pad through-hole test point)
  - every net has >= 2 pads; exactly `nets` named nets; GND / VCC / NET_xxx (or H_BUSx / CH_LOCAL_xx)
  - DNP: schematic `(dnp yes)` every 37th component; PCB `(attr ... dnp)` every 61st (non-overlapping)
  - Exclude from BOM: schematic `(in_bom no)` every 53rd; PCB `(attr ... exclude_from_bom)` every 67th
  - 3D models: every 25th footprint -> present `.wrl`; %25==1 -> present `.step` placeholder (not
    decodable, manifest status `unsupported-step`); %25==2 -> missing `.wrl` reference
  - PCB: segment loops per component per copper layer + per-pad fanout + per-net L route, one
    through via per net, one filled zone per copper layer (GND), Edge.Cuts rectangle, silk outlines
  - schematic: each pin gets a 3.81 mm wire stub + a label for its net; hierarchical project uses
    `hierarchical_label` in the child for shared nets and a local label at each sheet-pin position
    in the root.

Usage:
    python scripts/p1_003/scale_gen.py            # (re)generate all fixtures + manifest
    python scripts/p1_003/scale_gen.py --check    # regenerate to a temp dir? (not implemented);
                                                  # manifest already contains sha256 for determinism
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
BASE = os.path.join(ROOT, 'artifacts', 'p1_003', 'test-projects')

LIB_PINS = {
    'R': [('1', '~'), ('2', '~')],
    'C': [('1', '~'), ('2', '~')],
    'D': [('1', 'K'), ('2', 'A')],
    'U': [('1', 'VCC'), ('2', 'IN'), ('3', 'OUT'), ('4', 'GND')],
    'CONN': [('1', 'P1'), ('2', 'P2'), ('3', 'P3'), ('4', 'P4')],
    'Q': [('1', 'E'), ('2', 'B'), ('3', 'C')],
    'TP': [('1', '1')],
}


def uid(tag: str) -> str:
    h = hashlib.md5(tag.encode('utf-8')).hexdigest()
    return f'{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:32]}'


def q(s: str) -> str:
    return '"' + s.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t') + '"'


# ---------------------------------- component plan ----------------------------------

PLAN_300 = [('R', 105, 'R'), ('C', 90, 'C'), ('D', 35, 'D'), ('Q', 22, 'Q'), ('U', 24, 'U'), ('J', 18, 'CONN'), ('TP', 6, 'TP')]
PLANS = {
    'scale-160': [('R', 56, 'R'), ('C', 48, 'C'), ('D', 20, 'D'), ('Q', 12, 'Q'), ('U', 10, 'U'), ('J', 10, 'CONN'), ('TP', 4, 'TP')],
    'scale-300': PLAN_300,
    'scale-500': [('R', 175, 'R'), ('C', 150, 'C'), ('D', 60, 'D'), ('Q', 35, 'Q'), ('U', 40, 'U'), ('J', 30, 'CONN'), ('TP', 10, 'TP')],
    'scale-hier-300': PLAN_300,
}

PAD_COUNT = {'R': 2, 'C': 2, 'D': 2, 'Q': 3, 'U': 4, 'CONN': 4, 'TP': 1}

LIB_ID = {
    'R': 'Resistor_SMD:R_0603',
    'C': 'Capacitor_SMD:C_0603',
    'D': 'Diode_SMD:D_SOD-123',
    'Q': 'Package_TO_SOT_SMD:SOT-23',
    'U': 'Package_SO:SOIC-8',
    'CONN': 'Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical',
    'TP': 'TestPoint:TestPoint_Pad_D1.0mm',
}
DESC = {
    'R': 'Resistor, thick film, 1%',
    'C': 'Capacitor, X7R ceramic',
    'D': 'Diode, small signal switching',
    'Q': 'Transistor, NPN, SOT-23',
    'U': 'IC, synthetic logic block',
    'CONN': 'Header, 1x04, 2.54 mm, through-hole',
    'TP': 'Test point, through-hole pad',
}
TH_KINDS = {'CONN', 'TP'}

CU_IDS = {'F.Cu': 0, 'In1.Cu': 4, 'In2.Cu': 6, 'In3.Cu': 8, 'In4.Cu': 10, 'In5.Cu': 12, 'In6.Cu': 14, 'B.Cu': 2}


def copper_names(cu_count: int) -> list[str]:
    inner = cu_count - 2
    return ['F.Cu'] + [f'In{i}.Cu' for i in range(1, inner + 1)] + ['B.Cu']


def layer_table(cu_count: int) -> list[str]:
    names = copper_names(cu_count)
    rows = []
    for nm in names:
        rows.append((CU_IDS[nm], nm, 'signal'))
    # KiCad 9-style non-copper ids
    rows += [
        (9, 'F.Adhes', 'user'), (11, 'B.Adhes', 'user'), (13, 'F.Paste', 'user'), (15, 'B.Paste', 'user'),
        (5, 'F.SilkS', 'user'), (7, 'B.SilkS', 'user'), (1, 'F.Mask', 'user'), (3, 'B.Mask', 'user'),
        (17, 'Dwgs.User', 'user'), (19, 'Cmts.User', 'user'), (25, 'Edge.Cuts', 'user'), (27, 'Margin', 'user'),
        (31, 'F.CrtYd', 'user'), (29, 'B.CrtYd', 'user'), (35, 'F.Fab', 'user'), (33, 'B.Fab', 'user'),
    ]
    out = ['\t(layers']
    for lid, nm, typ in rows:
        out.append(f'\t\t({lid} {q(nm)} {typ})')
    out.append('\t)')
    return out


# ---------------------------------- project model ----------------------------------

class Comp:
    def __init__(self, ref: str, kind: str, value: str, lib_id: str, desc: str, x: float, y: float, idx: int, dnp_sch: bool, excl_sch: bool, dnp_pcb: bool, excl_pcb: bool, model: tuple | None):
        self.ref = ref
        self.kind = kind
        self.value = value
        self.lib_id = lib_id
        self.desc = desc
        self.x = x
        self.y = y
        self.idx = idx
        self.dnp_sch = dnp_sch
        self.excl_sch = excl_sch
        self.dnp_pcb = dnp_pcb
        self.excl_pcb = excl_pcb
        self.model = model  # (kind, path) kind in wrl/step/missing or None
        self.pad_nets: list[str] = []
        self.pad_net_ids: list[int] = []

    @property
    def pad_count(self) -> int:
        return PAD_COUNT[self.kind]

    @property
    def th(self) -> bool:
        return self.kind in TH_KINDS

    @property
    def dnp(self) -> bool:
        return self.dnp_sch or self.dnp_pcb

    @property
    def excluded(self) -> bool:
        return self.excl_sch or self.excl_pcb


def make_comps(plan, cu_count: int, start_idx: int = 1) -> list[Comp]:
    comps: list[Comp] = []
    idx = start_idx
    for prefix, count, kind in plan:
        for n in range(1, count + 1):
            if prefix == 'R':
                value = '1k' if n % 5 == 0 else ('4.7k' if n % 3 == 0 else '10k')
            elif prefix == 'C':
                value = '100nF' if n % 2 else '10uF'
            elif prefix == 'D':
                value = 'BAT54' if n % 3 == 0 else '1N4148'
            elif prefix == 'Q':
                value = 'BC847'
            elif prefix == 'U':
                value = 'MCU-A' if n % 2 else 'MCU-B'
            elif prefix == 'J':
                value = 'CONN 4P'
            else:
                value = 'TP'
            ref = f'{prefix}{n}'
            dnp_sch = idx % 37 == 0
            excl_sch = idx % 53 == 0
            dnp_pcb = (idx % 61 == 0) and not dnp_sch
            excl_pcb = (idx % 67 == 0) and not excl_sch
            comps.append(Comp(ref, kind, value, LIB_ID[kind], DESC[kind], 0.0, 0.0, idx, dnp_sch, excl_sch, dnp_pcb, excl_pcb, None))
            idx += 1
    return comps


def place_comps(comps: list[Comp], cols: int = 20, pitch: float = 14.0, x0: float = 20.0, y0: float = 20.0) -> tuple[float, float]:
    for i, c in enumerate(comps):
        c.x = round(x0 + (i % cols) * pitch, 2)
        c.y = round(y0 + (i // cols) * pitch, 2)
    rows = (len(comps) + cols - 1) // cols
    return round(x0 + (cols - 1) * pitch + 12.0, 2), round(y0 + (rows - 1) * pitch + 12.0, 2)


def pad_local_positions(kind: str) -> list[tuple[float, float]]:
    if kind in ('R', 'C', 'D'):
        return [(-1.0, 0.0), (1.0, 0.0)]
    if kind == 'Q':
        return [(-1.0, 0.0), (1.0, 0.0), (0.0, 1.6)]
    if kind == 'U':
        return [(-1.5, -0.8), (1.5, -0.8), (-1.5, 0.8), (1.5, 0.8)]
    if kind == 'CONN':
        return [(-1.5, -0.8), (1.5, -0.8), (-1.5, 0.8), (1.5, 0.8)]
    return [(0.0, 0.0)]


def assign_models(comps: list[Comp], slug: str) -> dict:
    """Every 25th: present WRL; %25==1: present STEP placeholder; %25==2: missing WRL."""
    wrl, step, missing = [], [], []
    for i, c in enumerate(comps):
        m = i % 25
        if m == 0:
            c.model = ('wrl', f'3dmodels/wrl/part_{i:03d}.wrl')
            wrl.append(c.ref)
        elif m == 1:
            c.model = ('step', f'3dmodels/step/part_{i:03d}.step')
            step.append(c.ref)
        elif m == 2:
            c.model = ('missing', f'3dmodels/missing_abc_{i:03d}.wrl')
            missing.append(c.ref)
    return {'wrlRefs': wrl, 'stepRefs': step, 'missingRefs': missing}


def assign_nets_single(comps: list[Comp], net_count: int) -> list[str]:
    pads: list[tuple[Comp, int]] = []
    for c in comps:
        for p in range(c.pad_count):
            pads.append((c, p))
    names = ['GND', 'VCC'] + [f'NET_{i + 1:03d}' for i in range(2, net_count)]
    assert len(names) == net_count
    assert len(pads) >= 2 * net_count, (len(pads), net_count)
    for i, (c, p) in enumerate(pads[:net_count]):
        c.pad_nets.append(names[i])
    for j in range(net_count):
        c, p = pads[net_count + j]
        c.pad_nets.append(names[j])
    for k in range(2 * net_count, len(pads)):
        c, p = pads[k]
        c.pad_nets.append(names[(k - 2 * net_count) % net_count])
    # pad_nets was appended in pad order per comp already: first loop appended one per pad, then the
    # second loop appended again — rebuild deterministically to keep exactly one net per pad.
    all_names: list[str] = []
    for i, (c, p) in enumerate(pads[:net_count]):
        all_names.append(names[i])
    for j in range(net_count):
        all_names.append(names[j])
    for k in range(2 * net_count, len(pads)):
        all_names.append(names[(k - 2 * net_count) % net_count])
    assert len(all_names) == len(pads)
    for c in comps:
        c.pad_nets = []
    for (c, p), nm in zip(pads, all_names):
        c.pad_nets.append(nm)
    return names


def assign_nets_hier(root_comps: list[Comp], child_comps: list[Comp], shared=4, child_only=26) -> tuple[list[str], list[str]]:
    """Total nets = root-only + shared + child-only. Returns (all names, shared names)."""
    root_only = 270
    net_count = root_only + shared + child_only
    shared_names = [f'H_BUS{i}' for i in range(shared)]
    child_only_names = [f'CH_LOCAL_{i + 1:02d}' for i in range(child_only)]
    names = ['GND', 'VCC'] + [f'NET_{i + 1:03d}' for i in range(2, root_only)] + shared_names + child_only_names
    assert len(names) == net_count
    root_names = names[:root_only + shared]           # 0..273
    child_names = names[root_only:]                     # 274..299
    root_pads = [(c, p) for c in root_comps for p in range(c.pad_count)]
    child_pads = [(c, p) for c in child_comps for p in range(c.pad_count)]
    assert len(root_pads) >= 2 * len(root_names), (len(root_pads), len(root_names))
    assert len(child_pads) >= 2 * len(child_names), (len(child_pads), len(child_names))
    r_assign = []
    for i in range(len(root_names)):
        r_assign.append(root_names[i])
    for j in range(len(root_names)):
        r_assign.append(root_names[j])
    for k in range(2 * len(root_names), len(root_pads)):
        r_assign.append(root_names[(k - 2 * len(root_names)) % len(root_names)])
    c_assign = []
    for i in range(len(child_names)):
        c_assign.append(child_names[i])
    for j in range(len(child_names)):
        c_assign.append(child_names[j])
    for k in range(2 * len(child_names), len(child_pads)):
        c_assign.append(child_names[(k - 2 * len(child_names)) % len(child_names)])
    assert len(r_assign) == len(root_pads) and len(c_assign) == len(child_pads)
    for c in root_comps + child_comps:
        c.pad_nets = []
    for (c, p), nm in zip(root_pads, r_assign):
        c.pad_nets.append(nm)
    for (c, p), nm in zip(child_pads, c_assign):
        c.pad_nets.append(nm)
    return names, shared_names


def assign_net_ids(all_comps: list[Comp], names: list[str]) -> dict[str, int]:
    id_of = {nm: i + 1 for i, nm in enumerate(names)}
    for c in all_comps:
        c.pad_net_ids = [id_of[nm] for nm in c.pad_nets]
    return id_of


# ---------------------------------- PCB builder ----------------------------------

def footprint_sexpr(c: Comp, cu_names: list[str], slug: str) -> list[str]:
    L: list[str] = []
    L.append(f'\t(footprint {q(c.lib_id)} (layer "F.Cu") (uuid {q(uid(f"fp:{slug}:{c.ref}"))}) (at {c.x} {c.y})')
    L.append(f'\t\t(property "Reference" {q(c.ref)} (at 0 -2.4 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))')
    L.append(f'\t\t(property "Value" {q(c.value)} (at 0 2.4 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))')
    L.append(f'\t\t(property "Footprint" {q(c.lib_id)} (at 0 0 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15)) (hide yes)))')
    L.append(f'\t\t(property "Description" {q(c.desc)} (at 0 0 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15)) (hide yes)))')
    attr = 'through_hole' if c.th else 'smd'
    if c.dnp_pcb:
        attr += ' dnp'
    if c.excl_pcb:
        attr += ' exclude_from_bom'
    L.append(f'\t\t(attr {attr})')
    # silk outline (top for all; bottom for every 4th to exercise B.SilkS)
    L.append(f'\t\t(fp_line (start -2.2 -2.2) (end 2.2 -2.2) (stroke (width 0.12) (type solid)) (layer "F.SilkS") (uuid {q(uid(f"fps:{slug}:{c.ref}:t"))}))')
    L.append(f'\t\t(fp_line (start -2.2 2.2) (end 2.2 2.2) (stroke (width 0.12) (type solid)) (layer "F.SilkS") (uuid {q(uid(f"fps:{slug}:{c.ref}:b"))}))')
    if c.idx % 4 == 0:
        L.append(f'\t\t(fp_line (start -2.0 0) (end 2.0 0) (stroke (width 0.12) (type solid)) (layer "B.SilkS") (uuid {q(uid(f"fps:{slug}:{c.ref}:bs"))}))')
    for p, (lx, ly) in enumerate(pad_local_positions(c.kind)):
        net_id = c.pad_net_ids[p]
        net_name = c.pad_nets[p]
        if c.th:
            L.append(f'\t\t(pad {q(str(p + 1))} thru_hole circle (at {lx} {ly}) (size 1.7 1.7) (drill 1.0) (layers "*.Cu" "*.Mask") (net {net_id} {q(net_name)}) (uuid {q(uid(f"pad:{slug}:{c.ref}:{p + 1}"))}))')
        else:
            shape = 'circle' if c.kind == 'TP' else 'roundrect'
            extra = ' (roundrect_rratio 0.25)' if shape == 'roundrect' else ''
            L.append(f'\t\t(pad {q(str(p + 1))} smd {shape} (at {lx} {ly}) (size 0.9 0.9) (layers "F.Cu" "F.Paste" "F.Mask") (net {net_id} {q(net_name)}){extra} (uuid {q(uid(f"pad:{slug}:{c.ref}:{p + 1}"))}))')
    if c.model is not None:
        path = '${KIPRJMOD}/' + c.model[1]
        L.append(f'\t\t(model {q(path)} (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))')
    L.append('\t)')
    return L


def pad_abs(c: Comp, p: int) -> tuple[float, float]:
    lx, ly = pad_local_positions(c.kind)[p]
    return round(c.x + lx, 2), round(c.y + ly, 2)


def build_pcb(slug: str, comps: list[Comp], names: list[str], cu_count: int, board_w: float, board_h: float, seg_per_comp_layer: int = 4) -> tuple[str, dict]:
    cu = copper_names(cu_count)
    out: list[str] = ['(kicad_pcb', '\t(version 20241229)', '\t(generator "pcbnew")', '\t(generator_version "9.0")', '\t(general', '\t\t(thickness 1.6)', '\t)', '\t(paper "A2")']
    out += layer_table(cu_count)
    out += ['\t(setup', '\t\t(pad_to_mask_clearance 0)', '\t\t(track_widths 0.2 0.25)', '\t\t(via_dimensions (via_diameter 0.7) (via_drill 0.3))', '\t)', '\t(net 0 "")']
    id_of = {nm: i + 1 for i, nm in enumerate(names)}
    for nm in names:
        out.append(f'\t(net {id_of[nm]} {q(nm)})')
    for c in comps:
        out += footprint_sexpr(c, cu, slug)

    # --- tracks: per-component loop on every copper layer (4 segments each) ---
    tracks = 0
    for l_idx, layer in enumerate(cu):
        for c in comps:
            net_id = c.pad_net_ids[0]
            net_name = c.pad_nets[0]
            off = round((l_idx % 4) * 0.18, 2)
            x, y = c.x, c.y
            segs = [
                ((x - 2.0, y - 2.0 + off), (x + 2.0, y - 2.0 + off)),
                ((x + 2.0, y - 2.0 + off), (x + 2.0, y + 2.0 + off)),
                ((x + 2.0, y + 2.0 + off), (x - 2.0, y + 2.0 + off)),
                ((x - 2.0, y + 2.0 + off), (x - 2.0, y - 2.0 + off)),
            ]
            for k in range(seg_per_comp_layer):
                (x1, y1), (x2, y2) = segs[k % 4]
                tracks += 1
                out.append(f'\t(segment (start {round(x1, 2)} {round(y1, 2)}) (end {round(x2, 2)} {round(y2, 2)}) (width 0.2) (layer {q(layer)}) (net {net_id}) (uuid {q(uid(f"trk:{slug}:{c.ref}:{l_idx}:{k}"))}))')

    # --- per-pad fanout on F.Cu (2 segments per pad) ---
    for c in comps:
        for p in range(c.pad_count):
            px, py = pad_abs(c, p)
            nid = c.pad_net_ids[p]
            tracks += 2
            out.append(f'\t(segment (start {px} {py}) (end {round(px - 1.5, 2)} {py}) (width 0.25) (layer "F.Cu") (net {nid}) (uuid {q(uid(f"fan:{slug}:{c.ref}:{p}:a"))}))')
            out.append(f'\t(segment (start {round(px - 1.5, 2)} {py}) (end {round(px - 1.5, 2)} {round(py - 1.5, 2)}) (width 0.25) (layer "F.Cu") (net {nid}) (uuid {q(uid(f"fan:{slug}:{c.ref}:{p}:b"))}))')

    # --- one L route per net between its first two pads, cycling copper layers ---
    first_two: dict[str, list[tuple[float, float]]] = {}
    for c in comps:
        for p in range(c.pad_count):
            nm = c.pad_nets[p]
            lst = first_two.setdefault(nm, [])
            if len(lst) < 2:
                lst.append(pad_abs(c, p))
    for n_i, nm in enumerate(names):
        (x1, y1), (x2, y2) = first_two[nm]
        layer = cu[n_i % cu_count]
        nid = id_of[nm]
        tracks += 2
        out.append(f'\t(segment (start {x1} {y1}) (end {x1} {y2}) (width 0.2) (layer {q(layer)}) (net {nid}) (uuid {q(uid(f"route:{slug}:{nm}:a"))}))')
        out.append(f'\t(segment (start {x1} {y2}) (end {x2} {y2}) (width 0.2) (layer {q(layer)}) (net {nid}) (uuid {q(uid(f"route:{slug}:{nm}:b"))}))')

    # --- vias: one through via per net at midpoint of first two pads ---
    vias = 0
    for nm in names:
        (x1, y1), (x2, y2) = first_two[nm]
        vx, vy = round((x1 + x2) / 2, 2), round((y1 + y2) / 2, 2)
        vias += 1
        out.append(f'\t(via (at {vx} {vy}) (size 0.7) (drill 0.3) (layers "F.Cu" "B.Cu") (net {id_of[nm]}) (uuid {q(uid(f"via:{slug}:{nm}"))}))')

    # --- one GND zone with saved fill per copper layer (inset rectangle, 8 vertices) ---
    gnd_id = id_of['GND']
    x1, y1, x2, y2 = 7.5, 7.5, round(board_w - 2.5, 2), round(board_h - 2.5, 2)
    zpts = [(x1, y1), (round((x1 + x2) / 2, 2), y1), (x2, y1), (x2, round((y1 + y2) / 2, 2)), (x2, y2), (round((x1 + x2) / 2, 2), y2), (x1, y2), (x1, round((y1 + y2) / 2, 2))]
    for layer in cu:
        pts = ' '.join(f'(xy {px} {py})' for px, py in zpts)
        u = uid(f'zone:{slug}:{layer}')
        out.append(f'\t(zone (net {gnd_id}) (net_name "GND") (layer {q(layer)}) (uuid {q(u)}) (hatch edge 0.5) (connect_pads (clearance 0.2)) (min_thickness 0.25) (filled_yes) (fill (thermal_gap 0.3) (thermal_bridge_width 0.3)) (polygon (pts {pts})) (filled_polygon (layer {q(layer)}) (pts {pts})))')

    # --- board outline + a border silk line ---
    out.append(f'\t(gr_rect (start 5 5) (end {board_w} {board_h}) (stroke (width 0.1) (type default)) (fill no) (layer "Edge.Cuts") (uuid {q(uid(f"edge:{slug}"))}))')
    out.append(f'\t(gr_line (start 8 8) (end {round(board_w - 3, 2)} 8) (stroke (width 0.12) (type solid)) (layer "F.SilkS") (uuid {q(uid(f"gr_silk:{slug}"))}))')
    out.append(f'\t(gr_line (start 8 {round(board_h - 3, 2)}) (end {round(board_w - 3, 2)} {round(board_h - 3, 2)}) (stroke (width 0.12) (type solid)) (layer "B.SilkS") (uuid {q(uid(f"gr_bsilk:{slug}"))}))')
    out.append(')')
    text = '\n'.join(out) + '\n'
    stats = {
        'tracks': tracks,
        'vias': vias,
        'zones': len(cu),
        'thPads': sum(c.pad_count for c in comps if c.th),
        'drillHits': sum(c.pad_count for c in comps if c.th) + vias,
        'boardBBox': {'x1': 5.0, 'y1': 5.0, 'x2': board_w, 'y2': board_h},
    }
    return text, stats


# ---------------------------------- schematic builder ----------------------------------

def lib_symbol_sexpr(lib_name: str, kind: str) -> list[str]:
    pins = LIB_PINS[kind]
    out = [f'\t\t(symbol {q(lib_name)}', '\t\t\t(pin_numbers (hide yes))', '\t\t\t(pin_names (offset 0.254))', '\t\t\t(exclude_from_sim no)', '\t\t\t(in_bom yes)', '\t\t\t(on_board yes)',
           f'\t\t\t(property "Reference" {q(kind)} (at 0 0 0) (effects (font (size 1.27 1.27))))', f'\t\t\t(property "Value" {q(kind)} (at 0 0 0) (effects (font (size 1.27 1.27))))', '\t\t\t(property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))',
           f'\t\t\t(symbol {q(kind + "_1_1")}']
    for idx, (num, pname) in enumerate(pins):
        py = 3.81 - 2.54 * idx
        out.append(f'\t\t\t\t(pin passive line (at 0 {round(py, 2)} 270) (length 1.27) (name {q(pname)} (effects (font (size 1.27 1.27)))) (number {q(num)} (effects (font (size 1.27 1.27)))))')
    out += ['\t\t\t)', '\t\t)']
    return out


def make_sch(project: str, root_uuid: str, comps: list[Comp], lib_kinds: list[str],
             hier_nets: set[str] | None = None, x0: float = 30.0, y0: float = 40.0,
             per_row: int = 10, dx: float = 28.0, dy: float = 40.0,
             sheets: list[dict] | None = None, title: str = '') -> str:
    """Build one .kicad_sch. Every pin gets a wire stub + label (local or hierarchical)."""
    out: list[str] = ['(kicad_sch', '\t(version 20250114)', '\t(generator "eeschema")', '\t(generator_version "9.0")', f'\t(uuid {q(root_uuid)})', '\t(paper "A2")', '\t(title_block', f'\t\t(title {q(title or project)})', '\t\t(rev "P1-003")', '\t)', '\t(lib_symbols']
    for kind in lib_kinds:
        out += lib_symbol_sexpr(f'p1_003:{kind}', kind)
    out.append('\t)')
    wires: list[str] = []
    labels: list[str] = []
    for i, c in enumerate(comps):
        xx = round(x0 + (i % per_row) * dx, 2)
        yy = round(y0 + (i // per_row) * dy, 2)
        pins = LIB_PINS[c.kind]
        out.append(f'\t(symbol (lib_id {q("p1_003:" + c.kind)}) (at {xx} {yy} 0) (unit 1) (exclude_from_sim no) (in_bom {"no" if c.excl_sch else "yes"}) (on_board yes) (dnp {"yes" if c.dnp_sch else "no"}) (uuid {q(uid(f"sym:{project}:{c.ref}"))})')
        out.append(f'\t\t(property "Reference" {q(c.ref)} (at {xx} {round(yy - 5.5, 2)} 0) (effects (font (size 1.27 1.27))))')
        out.append(f'\t\t(property "Value" {q(c.value)} (at {xx} {round(yy + 5.5, 2)} 0) (effects (font (size 1.27 1.27))))')
        out.append(f'\t\t(property "Footprint" {q(c.lib_id)} (at {xx} {yy} 0) (effects (font (size 1.27 1.27)) (hide yes)))')
        out.append(f'\t\t(property "Description" {q(c.desc)} (at {xx} {yy} 0) (effects (font (size 1.27 1.27)) (hide yes)))')
        for p, (num, _pname) in enumerate(pins):
            out.append(f'\t\t(pin {q(num)} (uuid {q(uid(f"pin:{project}:{c.ref}:{num}"))}))')
        out.append(f'\t\t(instances (project {q(project)} (path {q("/" + root_uuid)} (reference {q(c.ref)}) (unit 1))))')
        out.append('\t)')
        for p, (num, _pname) in enumerate(pins):
            py = round(3.81 - 2.54 * p, 2)
            ax, ay = xx, round(yy - py, 2)
            wx = round(ax + 3.81, 2)
            wires.append(f'\t(wire (pts (xy {ax} {ay}) (xy {wx} {ay})) (stroke (width 0) (type default)) (uuid {q(uid(f"wire:{project}:{c.ref}:{num}"))}))')
            nm = c.pad_nets[p]
            if hier_nets and nm in hier_nets:
                labels.append(f'\t(hierarchical_label {q(nm)} (shape bidirectional) (at {wx} {ay} 0) (effects (font (size 1.27 1.27))) (uuid {q(uid(f"hlab:{project}:{c.ref}:{num}"))}))')
            else:
                labels.append(f'\t(label {q(nm)} (at {wx} {ay} 0) (effects (font (size 1.27 1.27))) (uuid {q(uid(f"lab:{project}:{c.ref}:{num}"))}))')
    out += wires
    out += labels
    if sheets:
        for s in sheets:
            out.append(f'\t(sheet (at {s["x"]} {s["y"]}) (size 60 40) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no) (stroke (width 0) (type solid)) (fill (color 0 0 0 0.0000)) (uuid {q(s["uuid"])})')
            out.append(f'\t\t(property "Sheetname" {q(s["name"])} (at {s["x"]} {round(s["y"] - 0.8, 2)} 0) (effects (font (size 1.524 1.524)) (justify left bottom)))')
            out.append(f'\t\t(property "Sheetfile" {q(s["file"])} (at {s["x"]} {round(s["y"] + 42, 2)} 0) (effects (font (size 1.524 1.524)) (justify left top)))')
            for j, (pin_name, px, py) in enumerate(s['pins']):
                out.append(f'\t\t(pin {q(pin_name)} bidirectional (at {px} {py} 0) (uuid {q(uid(f"shpin:{project}:{s["name"]}:{pin_name}"))}) (effects (font (size 1.27 1.27))))')
                # local label directly on the sheet-pin position -> joins the parent net by name
                labels.append(f'\t(label {q(pin_name)} (at {px} {py} 0) (effects (font (size 1.27 1.27))) (uuid {q(uid(f"shlab:{project}:{s["name"]}:{pin_name}"))}))')
            out.append(f'\t\t(instances (project {q(project)} (path {q("/" + root_uuid)} (page {q(s["page"])}))))')
            out.append('\t)')
        out += labels[-sum(len(s['pins']) for s in sheets):]
    out += ['\t(sheet_instances', '\t\t(path "/" (page "1"))', '\t)', '\t(embedded_fonts no)', ')']
    return '\n'.join(out) + '\n'


# ---------------------------------- write project ----------------------------------

def write_text(path: str, text: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def build_single(slug: str, comp_count: int, net_count: int, cu_count: int) -> dict:
    plan = PLANS[slug]
    assert sum(c for _, c, _ in plan) == comp_count, (slug, sum(c for _, c, _ in plan), comp_count)
    comps = make_comps(plan, cu_count)
    board_w, board_h = place_comps(comps)
    names = assign_nets_single(comps, net_count)
    assign_net_ids(comps, names)
    model_info = assign_models(comps, slug)
    pcb_text, pcb_stats = build_pcb(slug, comps, names, cu_count, board_w, board_h)
    root_uuid = uid('root:' + slug)
    lib_kinds = [k for _, _, k in plan if k in LIB_PINS]
    sch_text = make_sch(slug, root_uuid, comps, lib_kinds, title=f'{slug} (P1-003 synthetic scale fixture)')
    pro = {
        'board': {'design_settings': {'rules': {'min_clearance': 0.2, 'min_track_width': 0.2, 'min_via_diameter': 0.5, 'min_via_annular_width': 0.1, 'min_through_hole_diameter': 0.3, 'min_copper_edge_clearance': 0.5}}},
        'meta': {'filename': f'{slug}.kicad_pro', 'version': 1},
        'sheets': [[root_uuid, 'Root']],
        'schematic': {'settings': {'page_layout_descr_file': ''}},
        'text_variables': {},
    }
    d = os.path.join(BASE, slug)
    write_text(os.path.join(d, f'{slug}.kicad_pcb'), pcb_text)
    write_text(os.path.join(d, f'{slug}.kicad_sch'), sch_text)
    write_text(os.path.join(d, f'{slug}.kicad_pro'), json.dumps(pro, ensure_ascii=False, indent=2) + '\n')
    write_models(d, slug, comps)
    dnp = sum(1 for c in comps if c.dnp)
    excl = sum(1 for c in comps if c.excluded)
    exp = {
        'slug': slug,
        'kind': 'single-page',
        'components': comp_count,
        'pcbFootprints': comp_count,
        'pads': sum(c.pad_count for c in comps),
        'nets': net_count,
        'copperLayers': copper_names(cu_count),
        'copperLayerCount': cu_count,
        'tracks': pcb_stats['tracks'],
        'vias': pcb_stats['vias'],
        'zones': pcb_stats['zones'],
        'thPads': pcb_stats['thPads'],
        'boardBBox': pcb_stats['boardBBox'],
        'sheetFiles': [f'{slug}.kicad_sch'],
        'sheetInstances': 0,
        'schematicSymbols': comp_count,
        'schematicPins': sum(c.pad_count for c in comps),
        'dnpCount': dnp,
        'excludedCount': excl,
        'includedCount': comp_count - excl,
        'mapping': {'matched': comp_count, 'duplicates': 0, 'mismatched': 0, 'pcbOnly': 0, 'schOnly': 0},
        'netlistExpected': {'pcbNets': net_count, 'schNets': net_count, 'exact': net_count, 'subset': 0, 'overlap': 0, 'split': 0, 'unmatched': 0, 'pcbOnlyNets': 0},
        'models': {'total': len(model_info['wrlRefs']) + len(model_info['stepRefs']) + len(model_info['missingRefs']), 'present': len(model_info['wrlRefs']), 'step': len(model_info['stepRefs']), 'missing': len(model_info['missingRefs']), 'unsupported': 0},
        'modelRefs': model_info,
        'expectedGerberFiles': cu_count + 8,
        'expectedDrillHits': pcb_stats['drillHits'],
    }
    return exp


def write_models(d: str, slug: str, comps: list[Comp]) -> None:
    for c in comps:
        if c.model is None:
            continue
        kind, rel = c.model
        if kind == 'missing':
            continue
        path = os.path.join(d, rel.replace('/', os.sep))
        if kind == 'wrl':
            txt = ('#VRML V2.0 utf8\n'
                   f'# P1-003 synthetic placeholder model for {c.ref} ({slug}); test-only, not shipped.\n'
                   'Shape { appearance Appearance { material Material { diffuseColor 0.2 0.6 0.3 } } geometry Box { size 1 1 1 } }\n')
        else:
            txt = ('ISO-10303-21;\n'
                   'HEADER;\n'
                   f"FILE_DESCRIPTION(('P1-003 synthetic STEP placeholder for {c.ref} ({slug}); test-only'),'2;1');\n"
                   "FILE_NAME('placeholder.step','2026-01-01T00:00:00',('P1-003'),('self-authored'),'handwritten','','');\n"
                   "FILE_SCHEMA(('CONFIG_CONTROL_DESIGN'));\n"
                   'ENDSEC;\n'
                   'DATA;\n'
                   "ENDSEC;\n"
                   'END-ISO-10303-21;\n')
        write_text(path, txt)


def build_hier(slug: str, comp_count: int, net_count: int, cu_count: int, root_count: int = 260, shared: int = 4, child_only: int = 26) -> dict:
    plan = PLANS[slug]
    assert sum(c for _, c, _ in plan) == comp_count
    root_only = 270
    comps = make_comps(plan, cu_count)
    root_comps, child_comps = comps[:root_count], comps[root_count:]
    board_w, board_h = place_comps(comps)
    names, shared_names = assign_nets_hier(root_comps, child_comps, shared=shared, child_only=child_only)
    assert len(names) == net_count, (len(names), net_count)
    assign_net_ids(comps, names)
    model_info = assign_models(comps, slug)
    pcb_text, pcb_stats = build_pcb(slug, comps, names, cu_count, board_w, board_h)
    root_uuid = uid('root:' + slug)
    child_uuid = uid('root:' + slug + ':channel')
    lib_kinds = [k for _, _, k in plan if k in LIB_PINS]
    # root: R/C/D/Q + U (8 of 24), child: U (16) + CONN + TP
    sheet_uuid_a = uid(f'sheet:{slug}:a')
    sheet_uuid_b = uid(f'sheet:{slug}:b')
    pin_x_a, pin_x_b, pin_y0 = 720.0, 840.0, 40.0
    pins_a = [(nm, round(pin_x_a + 20.0, 2), round(pin_y0 + j * 10.0, 2)) for j, nm in enumerate(shared_names)]
    pins_b = [(nm, round(pin_x_b + 20.0, 2), round(pin_y0 + j * 10.0, 2)) for j, nm in enumerate(shared_names)]
    root_text = make_sch(slug, root_uuid, root_comps, lib_kinds,
                         sheets=[{'name': 'channel_a', 'file': 'channel.kicad_sch', 'uuid': sheet_uuid_a, 'x': pin_x_a, 'y': pin_y0, 'pins': pins_a, 'page': '2'},
                                 {'name': 'channel_b', 'file': 'channel.kicad_sch', 'uuid': sheet_uuid_b, 'x': pin_x_b, 'y': pin_y0, 'pins': pins_b, 'page': '3'}],
                         title=f'{slug} root (P1-003 synthetic repeated-sheet fixture)')
    child_text = make_sch(slug, child_uuid, child_comps, lib_kinds, hier_nets=set(shared_names),
                          title=f'{slug} channel child (instantiated twice: channel_a / channel_b)')
    pro = {
        'board': {'design_settings': {'rules': {'min_clearance': 0.2, 'min_track_width': 0.2, 'min_via_diameter': 0.5, 'min_via_annular_width': 0.1, 'min_through_hole_diameter': 0.3, 'min_copper_edge_clearance': 0.5}}},
        'meta': {'filename': f'{slug}.kicad_pro', 'version': 1},
        'sheets': [[root_uuid, 'Root'], [sheet_uuid_a, 'channel_a'], [sheet_uuid_b, 'channel_b']],
        'schematic': {'settings': {'page_layout_descr_file': ''}},
        'text_variables': {},
    }
    d = os.path.join(BASE, slug)
    write_text(os.path.join(d, f'{slug}.kicad_pcb'), pcb_text)
    write_text(os.path.join(d, f'{slug}.kicad_sch'), root_text)
    write_text(os.path.join(d, 'channel.kicad_sch'), child_text)
    write_text(os.path.join(d, f'{slug}.kicad_pro'), json.dumps(pro, ensure_ascii=False, indent=2) + '\n')
    write_models(d, slug, comps)
    dnp = sum(1 for c in comps if c.dnp)
    excl = sum(1 for c in comps if c.excluded)
    child_refs = [c.ref for c in child_comps]
    exp = {
        'slug': slug,
        'kind': 'repeated-child-sheet',
        'components': comp_count,
        'pcbFootprints': comp_count,
        'pads': sum(c.pad_count for c in comps),
        'nets': net_count,
        'copperLayers': copper_names(cu_count),
        'copperLayerCount': cu_count,
        'tracks': pcb_stats['tracks'],
        'vias': pcb_stats['vias'],
        'zones': pcb_stats['zones'],
        'thPads': pcb_stats['thPads'],
        'boardBBox': pcb_stats['boardBBox'],
        'sheetFiles': sorted([f'{slug}.kicad_sch', 'channel.kicad_sch']),
        'sheetInstances': 2,
        'schematicSymbols': comp_count + len(child_comps),  # child symbols parsed once per file, counted as source symbols; netlist counts instances
        'schematicSymbolInstanceCount': comp_count + len(child_comps),
        'schematicPins': sum(c.pad_count for c in comps) + sum(c.pad_count for c in child_comps),
        'rootComponents': root_count,
        'childComponents': len(child_comps),
        'childRefs': child_refs,
        'sharedNets': shared_names,
        'childOnlyNets': [f'CH_LOCAL_{i + 1:02d}' for i in range(child_only)],
        'rootOnlyNets': 270,
        'dnpCount': dnp,
        'excludedCount': excl,
        'includedCount': comp_count - excl,
        # The schematics map is keyed by file: the child file is parsed once, and the PCB uses the
        # same refs as the child file's stored Reference properties, so by-ref mapping matches all
        # 300 components. The repeated-instance gap shows up in the netlist (sch symbol/pin counts
        # and child-local nets counted once per instance), not as mapping duplicates.
        'mapping': {'matched': comp_count, 'duplicates': 0, 'mismatched': 0, 'pcbOnly': 0, 'schOnly': 0},
        # Exact is set-based. Root-only (270) + shared (4) + child-only counted once per child instance (26 x 2) = 326.
        # PCB only has 300 nets: the 26 child-only nets are counted twice because both repeated instances
        # expose the same refs and pins; this is the documented repeated-sub-sheet approximation.
        'netlistExpected': {'pcbNets': net_count, 'schNets': root_only + shared + child_only * 2, 'exact': root_only + shared + child_only * 2, 'subset': 0, 'overlap': 0, 'split': 0, 'unmatched': 0, 'pcbOnlyNets': 0},
        'models': {'total': len(model_info['wrlRefs']) + len(model_info['stepRefs']) + len(model_info['missingRefs']), 'present': len(model_info['wrlRefs']), 'step': len(model_info['stepRefs']), 'missing': len(model_info['missingRefs']), 'unsupported': 0},
        'modelRefs': model_info,
        'expectedGerberFiles': cu_count + 8,
        'expectedDrillHits': pcb_stats['drillHits'],
    }
    return exp


# ---------------------------------- readme + main ----------------------------------

README = """# P1-003 WP4 — self-authored synthetic scale fixtures (test-only, NOT shipped)

**Provenance**: every file under this directory is **100% self-authored for P1-003** and produced
deterministically by `scripts/p1_003/scale_gen.py` (md5-derived UUIDs, formula-driven geometry, no
timestamps). No third-party content, no copied KiCad demo data, no real product/company identifiers.
License of this test data: same as the repository (self-authored).

**Scope**: these projects exist ONLY for analysis / BOM / static-check / Gerber-export scale and
memory measurements in Node (`artifacts/p1_003/evidence/performance/`). They are **not** part of the
default test suite, not part of the app or release, and are **not** claimed to open correctly in
KiCad or the KiCad WebView viewer. **Viewer / 3D-render / UI-jank / desktop-memory on these fixtures:
NOT TESTED** unless a separate E2E record says otherwise.

## Projects

| project | components | PCB nets | Cu layers | schematic pages | 3D model refs | notes |
|---|---|---|---|---|---|---|
| `scale-160` | 160 | 120 | 4 (F, In1, In2, B) | 1 | 21 (7 WRL + 7 STEP placeholder + 7 missing) | baseline large |
| `scale-300` | 300 | 300 | 6 (F, In1..In4, B) | 1 | 36 (12 WRL + 12 STEP + 12 missing) | mid scale |
| `scale-500` | 500 | 500 | 8 (F, In1..In6, B) | 1 | 60 (20 WRL + 20 STEP + 20 missing) | max scale |
| `scale-hier-300` | 300 (260 root + 40 child) | 300 | 6 | root + `channel.kicad_sch` instantiated x2 = 3 sheet instances | 36 (12 WRL + 12 STEP + 12 missing) | repeated sub-sheet + hierarchical labels `H_BUS0..3` + sheet pins; 26 child-local nets |

Component classes: R/C/D (2-pad SMD), Q (3-pad SMD), U (4-pad SMD), J (4-pad through-hole
header), TP (1-pad through-hole test point). Every pad belongs to a named net; every net has >= 2
pads. `scale-160/300/500` have 100% matched mapping and exact schematic-vs-PCB netlist comparison
(by construction, see `manifest.json`). `scale-hier-300` intentionally mirrors the known
repeated-sub-sheet limitation (same as the real `complex_hierarchy` fixture): the child file's 40
refs appear in both instances, so mapping reports 40 `duplicate` (260 matched); net comparison is
set-based/approximate for repeated instances (P1-002 documented gap, not fixed here).

3D references per project (deterministic: footprint index % 25): `0 -> present .wrl`,
`1 -> present .step placeholder` (manifest status `unsupported-step`, not decoded),
`2 -> missing .wrl`. The `.step` files are handwritten ISO-10303-21 stubs, NOT valid solid models.

PCB content: `Edge.Cuts` rectangle, silk lines (F/B), per-component 4-segment loop on every copper
layer, per-pad F.Cu fanout, per-net L route, one through via per net, one saved-fill GND zone per
copper layer, footprints with Reference/Value/Footprint/Description properties, DNP and
`exclude_from_bom` attributes. Schematics: every pin has a 3.81 mm wire stub + label (netlist is
explicit, not geometry-inferred); `scale-hier-300` root places a local label at each sheet-pin
position and the child uses `hierarchical_label` for the 4 shared nets.

BOM cases: DNP from schematic `(dnp yes)` every 37th component, DNP from PCB `(attr ... dnp)` every
61st (non-overlapping); Exclude from BOM from schematic `(in_bom no)` every 53rd, from PCB
`(attr ... exclude_from_bom)` every 67th. Exact counts per project are in `manifest.json`.

## Reproduce

```powershell
python scripts/p1_003/scale_gen.py
```

Re-running is byte-deterministic (verify by recomputing SHA-256 against `manifest.json`).
`manifest.json` also lists expected counts (components, nets, pads, tracks, vias, zones, DNP,
excluded, 3D model summary, mapping/netlist/Gerber expectations) used by the benchmark's invariant
checks.
"""


def main() -> int:
    if os.path.isdir(BASE):
        # keep README/manifest regeneration deterministic: remove only the four generated projects
        for slug in PLANS:
            d = os.path.join(BASE, slug)
            if os.path.isdir(d):
                shutil.rmtree(d)
    os.makedirs(BASE, exist_ok=True)
    projects = {}
    projects['scale-160'] = build_single('scale-160', 160, 120, 4)
    projects['scale-300'] = build_single('scale-300', 300, 300, 6)
    projects['scale-500'] = build_single('scale-500', 500, 500, 8)
    projects['scale-hier-300'] = build_hier('scale-hier-300', 300, 300, 6)
    write_text(os.path.join(BASE, 'README.md'), README)
    # file inventory + sha256 (excluding manifest.json itself; README + generated project files)
    files = {}
    for slug in sorted(projects):
        d = os.path.join(BASE, slug)
        for dirpath, _dirs, names in os.walk(d):
            for nm in sorted(names):
                p = os.path.join(dirpath, nm)
                rel = os.path.relpath(p, BASE).replace(os.sep, '/')
                with open(p, 'rb') as f:
                    data = f.read()
                files[rel] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    with open(os.path.join(BASE, 'README.md'), 'rb') as f:
        rdata = f.read()
    files['README.md'] = {'bytes': len(rdata), 'sha256': hashlib.sha256(rdata).hexdigest()}
    manifest = {
        'schema': 'p1_003.scale_fixtures.v1',
        'generatedBy': 'scripts/p1_003/scale_gen.py',
        'provenance': '100% self-authored for P1-003; deterministic md5 UUIDs; test-only, not shipped; no third-party data',
        'scopeNote': 'analysis/BOM/checks/Gerber only; viewer/3D-render/UI NOT TESTED unless a separate E2E record says so',
        'totalFiles': len(files),
        'totalBytes': sum(v['bytes'] for v in files.values()),
        'projects': projects,
        'files': files,
    }
    write_text(os.path.join(BASE, 'manifest.json'), json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    for slug, p in projects.items():
        print(f"{slug}: comps={p['components']} nets={p['nets']} cu={p['copperLayerCount']} pads={p['pads']} tracks={p['tracks']} vias={p['vias']} zones={p['zones']} dnp={p['dnpCount']} excluded={p['excludedCount']} models={p['models']}")
    print(f'files={len(files)} bytes={sum(v["bytes"] for v in files.values())}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
