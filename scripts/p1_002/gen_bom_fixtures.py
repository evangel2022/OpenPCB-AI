# SPDX-License-Identifier: Apache-2.0
"""Generate self-authored synthetic KiCad projects for P1-002 WP2 (BOM/CSV/scale validation).

  artifacts/p1_002/test-projects/bom-special/中文 空格/bom-special.kicad_{pcb,sch,pro}
      15 components (13 PCB + 2 sch-only), special characters, DNP, in_bom no, PCB attrs,
      missing/empty Value, missing Footprint property, library nickname difference.
  artifacts/p1_002/test-projects/bom-large/bom-large.kicad_{pcb,sch,pro}
      1,280 components / 3,020 pads, 4 copper layers, mix of DNP / in_bom no / groups.

Provenance: 100% self-authored, deterministic, test-only; no third-party content; not shipped
in the application. GPL-3.0 third-party tools are NOT used to generate these files.
"""
from __future__ import annotations

import hashlib
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
BASE = os.path.join(ROOT, 'artifacts', 'p1_002', 'test-projects')


def uid(tag: str) -> str:
    h = hashlib.md5(tag.encode('utf-8')).hexdigest()
    return f'{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:32]}'


def q(s: str) -> str:
    return '"' + s.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t') + '"'


# ------------------------------- PCB builder --------------------------------

PCB_LAYERS_2 = ['(0 "F.Cu" signal)', '(1 "F.SilkS" user "F.Silkscreen")', '(2 "B.Cu" signal)', '(31 "B.SilkS" user "B.Silkscreen")', '(44 "Edge.Cuts" user)', '(46 "B.Mask" user)', '(47 "F.Mask" user)']
PCB_LAYERS_4 = ['(0 "F.Cu" signal)', '(1 "F.SilkS" user "F.Silkscreen")', '(2 "B.Cu" signal)', '(4 "In1.Cu" signal)', '(6 "In2.Cu" signal)', '(31 "B.SilkS" user "B.Silkscreen")', '(44 "Edge.Cuts" user)', '(46 "B.Mask" user)', '(47 "F.Mask" user)']


def footprint_sexpr(ref, value, lib_id, x, y, pad_count, attr, description=None, omit_value=False, pad_net=None, fp_props=None):
    """A KiCad 9-style PCB footprint. `pad_net(i, n)` returns net name for pad number (1-based)."""
    lines = []
    lines.append(f'\t(footprint {q(lib_id)} (layer "F.Cu") (uuid {q(uid("fp:" + ref))}) (at {x} {y})')
    lines.append(f'\t\t(property "Reference" {q(ref)} (at 0 -2 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))')
    if not omit_value:
        lines.append(f'\t\t(property "Value" {q(value)} (at 0 2 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))')
    lines.append(f'\t\t(property "Footprint" {q(lib_id)} (at 0 0 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15)) (hide yes)))')
    if description is not None:
        lines.append(f'\t\t(property "Description" {q(description)} (at 0 0 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15)) (hide yes)))')
    if attr:
        lines.append(f'\t\t(attr {attr})')
    for i in range(1, pad_count + 1):
        px = -1.0 + 2.0 * (i - 1)
        net_name = pad_net(i) if pad_net else f'N_{ref}_{i}'
        lines.append(f'\t\t(pad {q(str(i))} smd roundrect (at {px} 0) (size 0.9 0.9) (layers "F.Cu" "F.Paste" "F.Mask") (net {pad_net_id(net_name)} {q(net_name)}))')
    lines.append('\t)')
    return '\n'.join(lines)


_NET_IDS = {}


def net_id(name: str) -> int:
    if name not in _NET_IDS:
        _NET_IDS[name] = len(_NET_IDS) + 1
    return _NET_IDS[name]


def pad_net_id(name: str) -> int:
    return net_id(name)


def build_pcb(name, footprints, layers, nets_extra=None, segments=0):
    """footprints: list of dicts {ref,value,libId,padCount,attr,description,omitValue,padNets:list}."""
    global _NET_IDS
    _NET_IDS = {'': 0}
    # assign net names first (ordered deterministic: by ref order then pad)
    net_order = []
    for fp in footprints:
        for i in range(1, fp['padCount'] + 1):
            nm = fp['padNets'][i - 1] if fp.get('padNets') else f"N_{fp['ref']}_{i}"
            if nm and nm not in _NET_IDS:
                net_id(nm)
                net_order.append(nm)
    out = ['(kicad_pcb', '\t(version 20241229)', '\t(generator "pcbnew")', '\t(generator_version "9.0")', '\t(general', '\t\t(thickness 1.6)', '\t)', '\t(paper "A4")', '\t(layers']
    for l in layers:
        out.append('\t\t' + l)
    out += ['\t)', '\t(setup', '\t\t(pad_to_mask_clearance 0)', '\t)', '\t(net 0 "")']
    for nm in net_order:
        out.append(f'\t(net {net_id(nm)} {q(nm)})')
    for fp in footprints:
        out.append(footprint_sexpr(fp['ref'], fp.get('value', ''), fp['libId'], fp.get('x', 50), fp.get('y', 50), fp['padCount'], fp.get('attr', 'smd'),
                                   description=fp.get('description'), omit_value=fp.get('omitValue', False),
                                   pad_net=(lambda i, f=fp: f['padNets'][i - 1] if f.get('padNets') else f"N_{f['ref']}_{i}")))
    out.append(')')
    return '\n'.join(out) + '\n'


# ------------------------------ schematic builder -----------------------------

LIB_PINS = {
    'R': [('1', '~'), ('2', '~')],
    'C': [('1', '~'), ('2', '~')],
    'D': [('1', 'K'), ('2', 'A')],
    'U': [('1', 'VCC'), ('2', 'IN'), ('3', 'OUT'), ('4', 'GND')],
    'CONN': [('1', 'P1'), ('2', 'P2'), ('3', 'P3'), ('4', 'P4')],
    'CONN2': [('1', 'P1'), ('2', 'P2')],
    'Q': [('1', 'E'), ('2', 'B'), ('3', 'C')],
    'TP': [('1', '1')],
}


def lib_symbol_sexpr(lib_name, kind):
    pins = LIB_PINS[kind]
    out = [f'\t\t(symbol {q(lib_name)}', '\t\t\t(pin_numbers (hide yes))', '\t\t\t(pin_names (offset 0.254))', '\t\t\t(exclude_from_sim no)', '\t\t\t(in_bom yes)', '\t\t\t(on_board yes)',
           f'\t\t\t(property "Reference" {q(kind)} (at 0 0 0) (effects (font (size 1.27 1.27))))', f'\t\t\t(property "Value" {q(kind)} (at 0 0 0) (effects (font (size 1.27 1.27))))', '\t\t\t(property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))',
           f'\t\t\t(symbol {q(kind + "_1_1")}']
    for idx, (num, pname) in enumerate(pins):
        py = 3.81 - 2.54 * idx
        out.append(f'\t\t\t\t(pin passive line (at 0 {py} 270) (length 1.27) (name {q(pname)} (effects (font (size 1.27 1.27)))) (number {q(num)} (effects (font (size 1.27 1.27)))))')
    out += ['\t\t\t)', '\t\t)']
    return '\n'.join(out)


def symbol_sexpr(project, root_uuid, ref, value, lib_kind, x, y, dnp=False, in_bom=True, footprint=None, description=None, datasheet=None, has_value=True, has_footprint=True):
    lib = f'special:{lib_kind}'
    pins = LIB_PINS[lib_kind]
    out = [f'\t(symbol (lib_id {q(lib)}) (at {x} {y} 0) (unit 1) (exclude_from_sim no) (in_bom {"yes" if in_bom else "no"}) (on_board yes) (dnp {"yes" if dnp else "no"}) (uuid {q(uid("sym:" + ref))})',
           f'\t\t(property "Reference" {q(ref)} (at 0 0 0) (effects (font (size 1.27 1.27))))']
    if has_value:
        out.append(f'\t\t(property "Value" {q(value)} (at 0 0 0) (effects (font (size 1.27 1.27))))')
    if has_footprint:
        out.append(f'\t\t(property "Footprint" {q(footprint or "")} (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))')
    if datasheet is not None:
        out.append(f'\t\t(property "Datasheet" {q(datasheet)} (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))')
    if description is not None:
        out.append(f'\t\t(property "Description" {q(description)} (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))')
    for num, _ in pins:
        out.append(f'\t\t(pin {q(num)} (uuid {q(uid("pin:" + ref + ":" + num))}))')
    out.append(f'\t\t(instances (project {q(project)} (path {q("/" + root_uuid)} (reference {q(ref)}) (unit 1))))')
    out.append('\t)')
    return '\n'.join(out)


def build_sch(project, symbols, lib_kinds):
    root_uuid = uid('root:' + project)
    out = ['(kicad_sch', '\t(version 20250114)', '\t(generator "eeschema")', '\t(generator_version "9.0")', f'\t(uuid {q(root_uuid)})', '\t(paper "A4")', '\t(title_block', f'\t\t(title {q(project + " (P1-002 synthetic BOM fixture)")})', '\t\t(rev "P1-002")', '\t)', '\t(lib_symbols']
    for kind in lib_kinds:
        out.append(lib_symbol_sexpr(f'special:{kind}', kind))
    out.append('\t)')
    for s in symbols:
        out.append(symbol_sexpr(project, root_uuid, **s))
    out += ['\t(sheet_instances', '\t\t(path "/" (page "1"))', '\t)', '\t(embedded_fonts no)', ')']
    return '\n'.join(out) + '\n', root_uuid


def write_project(project, dirname, pcb_text, sch_text, root_uuid, extra_pro=None, provenance=None):
    d = os.path.join(BASE, dirname)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, f'{project}.kicad_pcb'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(pcb_text)
    with open(os.path.join(d, f'{project}.kicad_sch'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(sch_text)
    pro = {'board': {'design_settings': {}}, 'meta': {'filename': f'{project}.kicad_pro', 'version': 1}, 'sheets': [[root_uuid, 'Root']], 'schematic': {}, 'text_variables': {}}
    if extra_pro:
        pro.update(extra_pro)
    with open(os.path.join(d, f'{project}.kicad_pro'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(pro, f, ensure_ascii=False, indent=2)
    return d


# ------------------------------- bom-special -----------------------------------

def gen_bom_special():
    # 15 schematic components (13 with PCB footprints + 2 schematic-only); 13 PCB footprints.
    # (ref, value, kind, footprint, dnp, in_bom, description, datasheet, has_value, has_footprint, pcb {libId, value, attr, omitValue, include})
    comps = [
        dict(ref='R1', value='10k', kind='R', footprint='Resistor_SMD:R_0603', description='Resistor, 1% "precision"', pcb=dict(libId='Resistor_SMD:R_0603', attr='smd')),
        dict(ref='R2', value='10k', kind='R', footprint='Resistor_SMD:R_0603', description='Resistor, 1% "precision"', pcb=dict(libId='Resistor_SMD:R_0603', attr='smd')),
        dict(ref='R3', value='4.7k, 1% "precision"\n第二行', kind='R', footprint='Resistor_SMD:R_0805', description='Resistor with comma, and "quotes"', pcb=dict(libId='Resistor_SMD:R_0805', attr='smd')),
        dict(ref='R4', value='10k', kind='R', footprint='Resistor_SMD:R_0603', description='Resistor, 1% "precision"', dnp=True, pcb=dict(libId='Resistor_SMD:R_0603', attr='smd')),
        dict(ref='R5', value='10k', kind='R', footprint='Resistor_SMD:R_0603', description='Resistor, 1% "precision"', in_bom=False, pcb=dict(libId='Resistor_SMD:R_0603', attr='smd')),
        dict(ref='C1', value='100nF', kind='C', footprint='Capacitor_SMD:C_0603_1608Metric', description='Capacitor, 100nF "X7R"', pcb=dict(libId='Capacitor_SMD:C_0603_1608Metric', attr='smd')),
        # library nickname differs (Capacitor_SMD vs board-local Local_Caps); footprint NAME is the same -> NOT a mismatch
        dict(ref='C2', value='100nF', kind='C', footprint='Capacitor_SMD:C_0805_2012Metric', description='Capacitor, 100nF "X7R"', pcb=dict(libId='Local_Caps:C_0805_2012Metric', attr='smd')),
        dict(ref='C3', value='22uF, "tantalum"', kind='C', footprint='Capacitor_SMD:C_1206_3216Metric', description='Capacitor, tantalum "case A"', pcb=dict(libId='Capacitor_SMD:C_1206_3216Metric', attr='smd')),
        # DNP comes from the PCB attr (sch dnp no)
        dict(ref='D1', value='1N4148', kind='D', footprint='Diode_SMD:D_SOD-123', description='Diode, switching "fast"', datasheet='https://example.com/d1?a=1,2', pcb=dict(libId='Diode_SMD:D_SOD-123', attr='smd dnp')),
        dict(ref='U1', value='MCU "special", 32-bit\n中文 版', kind='U', footprint='Package_SO:SOIC-8_3.9x4.9mm_P1.27mm', description='IC, MCU "special" 中文描述', datasheet='https://example.com/a,b?x="1"', pcb=dict(libId='Package_SO:SOIC-8_3.9x4.9mm_P1.27mm', attr='smd', padCount=4)),
        # absent Value on PCB and empty Value on schematic -> missing-value
        dict(ref='J1', value='', kind='CONN2', footprint='Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical', description='Header, 1x02 "vertical"', pcb=dict(libId='Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical', attr='through_hole', omitValue=True)),
        # schematic has no Footprint property; in_bom no comes from PCB attr exclude_from_bom
        dict(ref='J2', value='CONN 2P', kind='CONN2', footprint='Connector:Screw_Terminal', description=None, has_footprint=False, pcb=dict(libId='Connector:Screw_Terminal', attr='through_hole exclude_from_bom')),
        dict(ref='J3', value='USB, "Type-C" 接口', kind='CONN2', footprint='Connector_USB:USB_C_Receptacle', description='Receptacle, USB "Type-C" 接口', pcb=dict(libId='Connector_USB:USB_C_Receptacle', attr='smd')),
        # schematic-only with footprint -> no-pcb
        dict(ref='TP1', value='TEST, "point"', kind='TP', footprint='TestPoint:TestPoint_Pad_D1.0mm', description='Test point 测试点', pcb=None),
        # schematic-only, no Footprint property, no value group partner -> missing-footprint + no-pcb
        dict(ref='TP2', value='TP, "no footprint"', kind='TP', footprint='', description=None, has_footprint=False, pcb=None),
    ]
    footprints = []
    symbols = []
    px = 40.0
    for c in comps:
        pcb = c.get('pcb')
        pad_count = 4 if c['kind'] == 'U' else 2
        if pcb:
            pad_count = pcb.get('padCount', pad_count)
            footprints.append({'ref': c['ref'], 'value': c['value'], 'libId': pcb['libId'], 'padCount': pad_count, 'attr': pcb.get('attr', 'smd'),
                               'description': c.get('description'), 'omitValue': pcb.get('omitValue', False), 'x': round(px, 2), 'y': 60.0})
            px += 18.0
        symbols.append({'ref': c['ref'], 'value': c['value'], 'lib_kind': c['kind'], 'x': 40.0 + 18.0 * len(symbols), 'y': 110.0,
                        'dnp': c.get('dnp', False), 'in_bom': c.get('in_bom', True), 'footprint': c.get('footprint', ''),
                        'description': c.get('description'), 'datasheet': c.get('datasheet'),
                        'has_value': c.get('has_value', True), 'has_footprint': c.get('has_footprint', True)})
    pcb_text = build_pcb('bom-special', footprints, PCB_LAYERS_2)
    sch_text, root_uuid = build_sch('bom-special', symbols, ['R', 'C', 'D', 'U', 'CONN2', 'TP'])
    d = write_project('bom-special', os.path.join('bom-special', '中文 空格'), pcb_text, sch_text, root_uuid)
    # provenance / README (self-authored, test-only)
    readme = '\n'.join([
        '# bom-special — P1-002 self-authored synthetic BOM fixture',
        '',
        'Provenance: 100% self-authored for P1-002 (generated by `scripts/p1_002/gen_bom_fixtures.py`); no third-party data;',
        'test-only, local, not shipped in the release. License of this test data: same as the repository (self-authored).',
        '',
        'Location deliberately contains a `中文 空格` folder to exercise Unicode/space project paths.',
        '',
        'Coverage (15 schematic components, 13 PCB footprints):',
        '- R1/R2: same Value+Footprint -> one BOM group (qty 2)',
        '- R3: Value `4.7k, 1% "precision"` + newline + `第二行`; Description with comma/quotes -> CSV quoting/newline',
        '- R4: `(dnp yes)` on schematic -> DNP=yes, included by default',
        '- R5: `(in_bom no)` on schematic -> ExcludeFromBOM=yes, excluded by default',
        '- C1/C2: same Value but different footprint (C2 uses board-local library nickname `Local_Caps:`); nickname difference alone must NOT be a mismatch',
        '- C3: Value `22uF, "tantalum"`',
        '- D1: DNP via PCB `(attr smd dnp)`; Datasheet with comma/quote',
        '- U1: Value with comma, quote, newline, Chinese; 4 pads; Datasheet `https://example.com/a,b?x="1"`',
        '- J1: PCB Value property absent + schematic Value empty -> missing-value; PCB footprint present',
        '- J2: schematic Footprint property absent; PCB attr `exclude_from_bom` -> ExcludeFromBOM=yes; no Description',
        '- J3: Value `USB, "Type-C" 接口`',
        '- TP1: schematic-only with footprint -> no-pcb',
        '- TP2: schematic-only, absent Footprint property -> missing-footprint + no-pcb',
        '',
        'Every PCB pad is on its own net `N_<ref>_<pad>` so the netlist comparison is trivial and does not distract from BOM tests.',
        'Expected BOM (computed independently by `scripts/p1_002/bom_independent.py`): 15 components, 2 excluded (R5, J2), 2 DNP (R4, D1),',
        '14 groups total; default export 12 groups / 13 included components; missing fields: J1 missing-value, TP2 missing-footprint (2).',
    ]) + '\n'
    with open(os.path.join(os.path.dirname(d), 'README.md'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(readme)
    return d


# -------------------------------- bom-large -----------------------------------

def gen_bom_large():
    footprints = []
    symbols = []
    plan = []  # (prefix, count, kind, padCount, values, libId, desc, dnp_rule, excl_rule)
    plan.append(('R', 400, 'R', 2, ['10k' if n % 4 != 3 else '4.7k' for n in range(1, 401)] if False else None, 'Resistor_SMD:R_0603', 'Resistor, 1%', lambda n: n % 37 == 0, lambda n: n % 53 == 0))
    plan.append(('C', 400, 'C', 2, None, 'Capacitor_SMD:C_0603', 'Capacitor, "X7R"', lambda n: n % 41 == 0, lambda n: n % 59 == 0))
    plan.append(('D', 200, 'D', 2, None, 'Diode_SMD:D_SOD-123', 'Diode, switching', lambda n: n % 43 == 0, lambda n: n % 67 == 0))
    plan.append(('U', 100, 'U', 4, None, 'Package_SO:SOIC-8', 'IC, "MCU"', lambda n: n % 17 == 0, lambda n: n % 29 == 0))
    plan.append(('J', 80, 'CONN', 4, None, 'Connector:PinHeader_1x04', 'Header, 1x04', lambda n: n % 19 == 0, lambda n: n % 23 == 0))
    plan.append(('Q', 100, 'Q', 3, None, 'Package_TO_SOT_SMD:SOT-23', 'Transistor, NPN', lambda n: n % 31 == 0, lambda n: n % 47 == 0))
    for prefix, count, kind, pads, _values, libid, desc, dnp_rule, excl_rule in plan:
        for n in range(1, count + 1):
            ref = f'{prefix}{n}'
            if prefix == 'R':
                value = '10k' if n % 4 != 3 else '4.7k'
            elif prefix == 'C':
                value = '100nF' if n % 2 == 0 else '10uF'
            elif prefix == 'D':
                value = '1N4148'
            elif prefix == 'U':
                value = 'MCU-A' if n % 2 == 0 else 'MCU-B'
            elif prefix == 'J':
                value = 'CONN 4P'
            else:
                value = 'BC847'
            dnp = bool(dnp_rule(n))
            in_bom = not bool(excl_rule(n))
            footprints.append({'ref': ref, 'value': value, 'libId': libid, 'padCount': pads, 'attr': 'smd', 'description': desc, 'x': 40.0 + (len(footprints) % 40) * 12.0, 'y': 40.0 + (len(footprints) // 40) * 12.0})
            symbols.append({'ref': ref, 'value': value, 'lib_kind': kind if kind in LIB_PINS else 'CONN', 'x': 40.0 + (len(symbols) % 40) * 12.0, 'y': 220.0 + (len(symbols) // 40) * 12.0,
                            'dnp': dnp, 'in_bom': in_bom, 'footprint': libid, 'description': desc})
    pcb_text = build_pcb('bom-large', footprints, PCB_LAYERS_4)
    sch_text, root_uuid = build_sch('bom-large', symbols, ['R', 'C', 'D', 'U', 'CONN', 'Q', 'TP'])
    d = write_project('bom-large', 'bom-large', pcb_text, sch_text, root_uuid)
    readme = '\n'.join([
        '# bom-large — P1-002 self-authored synthetic scale fixture',
        '',
        'Provenance: 100% self-authored (generated by `scripts/p1_002/gen_bom_fixtures.py`), deterministic; test-only, not shipped. No third-party data.',
        '',
        'Scale: 1,280 components / 3,020 pads / 4 copper layers (F.Cu, In1.Cu, In2.Cu, B.Cu); single sheet.',
        '- R1..R400 (2 pads; 10k / 4.7k), C1..C400 (2 pads; 100nF / 10uF), D1..D200 (2 pads; 1N4148),',
        '- U1..U100 (4 pads; MCU-A / MCU-B), J1..J80 (4 pads; CONN 4P), Q1..Q100 (3 pads; BC847).',
        '- DNP: every 37th R, 41st C, 43rd D, 17th U, 19th J, 31st Q; in_bom no: every 53rd R, 59th C, 67th D, 29th U, 23rd J, 47th Q.',
        '- Purpose: analysis time, BOM grouping/quantity/reference completeness, CSV size. Viewer/render/export-to-disk are NOT tested on this synthetic fixture (analysis + BOM only).',
    ]) + '\n'
    with open(os.path.join(d, 'README.md'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(readme)
    return d


if __name__ == '__main__':
    d1 = gen_bom_special()
    print('bom-special ->', d1)
    d2 = gen_bom_large()
    print('bom-large ->', d2)
