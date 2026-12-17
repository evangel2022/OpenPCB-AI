// SPDX-License-Identifier: Apache-2.0
// Parametric 3D component models for the PCB 3D viewer.
//
// IMPORTANT: These are PROJECT-AUTHORED PARAMETRIC PLACEHOLDER MODELS (built from three.js
// primitives sized from the demo footprint dimensions). They are NOT manufacturer STEP/VRML
// models and are NOT mechanically validated. Every component group is tagged with
// userData.modelSource = 'parametric-placeholder' so the UI can label them as such.
//
// Real vendor/KiCad 3D packages were evaluated (KiCad kicad-packages3D, CC-BY-SA 4.0 with the
// KiCad library exception) but were intentionally NOT bundled in this phase: the demo uses
// clearly-labelled parametric placeholders instead of importing large third-party assets.
// See docs/ASSETS_LICENSES.md.

import * as THREE from 'three';
import type { Footprint, Pad } from '../../core/model/entities';
import { toMm } from '../../core/model/geometry';

export interface ModelContext {
  /** Board thickness in mm. */
  thickness: number;
  /** z (mm) of the board's top surface. */
  topZ: number;
}

const matCache = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material): THREE.Material {
  const hit = matCache.get(key);
  if (hit) return hit;
  const m = make();
  matCache.set(key, m);
  return m;
}

const M = {
  bodyBlack: () => mat('bodyBlack', () => new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.55, metalness: 0.15 })),
  bodyDark: () => mat('bodyDark', () => new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.5, metalness: 0.2 })),
  ceramic: () => mat('ceramic', () => new THREE.MeshStandardMaterial({ color: 0xb59563, roughness: 0.55, metalness: 0.05 })),
  tan: () => mat('tan', () => new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.6, metalness: 0.05 })),
  capTop: () => mat('capTop', () => new THREE.MeshStandardMaterial({ color: 0x33383f, roughness: 0.45, metalness: 0.25 })),
  tin: () => mat('tin', () => new THREE.MeshStandardMaterial({ color: 0xc9d1d9, roughness: 0.3, metalness: 0.85 })),
  gold: () => mat('gold', () => new THREE.MeshStandardMaterial({ color: 0xe0b34a, roughness: 0.28, metalness: 0.9 })),
  copper: () => mat('copper', () => new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.35, metalness: 0.8 })),
  silver: () => mat('silver', () => new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.35, metalness: 0.8 })),
  plastic: () => mat('plastic', () => new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7, metalness: 0.05 })),
  whitePlastic: () => mat('whitePlastic', () => new THREE.MeshStandardMaterial({ color: 0xcfd6de, roughness: 0.65, metalness: 0.05 })),
  ferrite: () => mat('ferrite', () => new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.75, metalness: 0.1 })),
  yellow: () => mat('yellow', () => new THREE.MeshStandardMaterial({ color: 0xb9a22c, roughness: 0.55, metalness: 0.2 })),
  glass: () => mat('glass', () => new THREE.MeshStandardMaterial({ color: 0x22303a, roughness: 0.15, metalness: 0.3 })),
};

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  const rr = Math.min(r, w / 2, h / 2);
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.quadraticCurveTo(x + w, y, x + w, y + rr);
  s.lineTo(x + w, y + h - rr);
  s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  s.lineTo(x + rr, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - rr);
  s.lineTo(x, y + rr);
  s.quadraticCurveTo(x, y, x + rr, y);
  return s;
}

/** Extruded rounded box lying in the XY plane, bottom at z=0, top at z=h. */
function roundedBox(w: number, h: number, depth: number, radius: number, material: THREE.Material, bevel = 0.04): THREE.Mesh {
  const shape = roundedRectShape(w, h, radius);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  const mesh = new THREE.Mesh(geo, material);
  return mesh;
}

function addChipBody(group: THREE.Group, w: number, h: number, bodyH: number, material: THREE.Material, topMat?: THREE.Material) {
  // Ceramic chip body sitting on two end terminations (the terminations are drawn by the pads).
  const body = roundedBox(w, h, bodyH, Math.min(w, h) * 0.18, material, 0.03);
  body.position.z = 0.02;
  body.castShadow = true;
  group.add(body);
  if (topMat) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, h * 0.82, 0.02), topMat);
    stripe.position.set(0, 0, bodyH + 0.04);
    group.add(stripe);
  }
  return body;
}

/** Build a recognizable parametric model group for a footprint (positioned at the board centre). */
export function buildComponentModel(fp: Footprint, ctx: ModelContext): THREE.Group {
  void ctx;
  const group = new THREE.Group();
  group.name = `model:${fp.reference}`;
  group.userData = { footprintId: fp.id, reference: fp.reference, modelSource: 'parametric-placeholder', footprintName: fp.name };

  const cw = Math.max(0.5, toMm(fp.courtyard.w));
  const ch = Math.max(0.5, toMm(fp.courtyard.h));
  const name = fp.name;
  const ref = fp.reference;

  const addPadCylinders = (r: number) => {
    // placeholder markers are not needed for 3D; pads are drawn separately
    void r;
  };
  void addPadCylinders;

  if (/0603|0805|1206|LED_0603/.test(name) || /^R\d|^C\d|^D\d/.test(ref)) {
    // SMD chip (resistor / capacitor / LED / diode). Body spans the pads' inner region.
    const bodyW = cw * 0.78;
    const bodyH = ch * 0.62;
    const isCap = /c_|capacitor|^C/i.test(name + ref) && /1[02]06|0805/.test(name);
    const isLed = /LED/i.test(name);
    const isDiode = /SMA|D_/i.test(name);
    if (isDiode) {
      const body = roundedBox(Math.min(cw * 0.58, 3.6), Math.min(ch * 0.72, 2.0), Math.min(1.9, fp.heightMm), 0.12, M.bodyDark(), 0.05);
      body.position.z = 0.02;
      group.add(body);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.22, Math.min(ch * 0.72, 2.0) * 0.9, 0.02), M.tin());
      band.position.set(body.position.x - 0.8, 0, body.position.z + Math.min(1.9, fp.heightMm) + 0.05);
      group.add(band);
    } else if (isCap) {
      addChipBody(group, bodyW, bodyH, Math.min(1.1, fp.heightMm), M.ceramic());
      // MLCC end caps (tin)
      for (const sx of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.14, bodyH * 0.94, Math.min(1.1, fp.heightMm) * 0.92), M.tin());
        cap.position.set((sx * bodyW) / 2, 0, Math.min(1.1, fp.heightMm) / 2 + 0.1);
        group.add(cap);
      }
    } else if (isLed) {
      addChipBody(group, bodyW, bodyH, Math.min(0.6, fp.heightMm), M.whitePlastic());
      const lens = new THREE.Mesh(new THREE.SphereGeometry(Math.min(bodyH * 0.42, 0.34), 14, 10), mat('ledGreen', () => new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x164d2a, emissiveIntensity: 0.5, roughness: 0.3, transparent: true, opacity: 0.9 })));
      lens.position.set(0, 0, Math.min(0.6, fp.heightMm) + 0.1);
      lens.scale.z = 0.6;
      group.add(lens);
    } else {
      // resistor: dark body with value band
      addChipBody(group, bodyW, bodyH, Math.min(0.55, fp.heightMm), M.bodyBlack(), mat('band', () => new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.5, metalness: 0.3 })));
      for (const sx of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.13, bodyH * 0.92, Math.min(0.55, fp.heightMm) * 0.94), M.tin());
        cap.position.set((sx * bodyW) / 2, 0, Math.min(0.55, fp.heightMm) / 2 + 0.08);
        group.add(cap);
      }
    }
    return group;
  }

  if (/SWPA|SMD_Power|Inductor|L_/i.test(name) || /^L\d/.test(ref)) {
    // Shielded power inductor: dark ferrite block with a top mark and visible winding gap
    const w = Math.min(cw * 0.86, 6.2);
    const h = Math.min(ch * 0.86, 6.2);
    const bh = Math.min(fp.heightMm, 5.2);
    const body = roundedBox(w, h, bh, Math.min(w, h) * 0.14, M.ferrite(), 0.08);
    body.position.z = 0.02;
    group.add(body);
    // top label plate
    const plate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, h * 0.55, 0.04), M.bodyDark());
    plate.position.set(0, 0, bh + 0.08);
    group.add(plate);
    // winding hint: thin copper rings on the side
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(h * 0.36, 0.06, 6, 20), M.copper());
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-w / 2 - 0.05, 0, bh * 0.5);
      ring.position.x += (i + 0.5) * 0.26;
      group.add(ring);
    }
    return group;
  }

  if (/SOIC|SOP|TSSOP|MSOP|DIP-?8|QFN|QFP|LQFP|SOT-223/i.test(name) || /^U\d/.test(ref)) {
    // IC package: black epoxy body + lead frame + pin-1 dimple.
    const bodyW = Math.min(cw * 0.72, 9.5);
    const bodyH = Math.min(ch * 0.66, 9.5);
    const bodyHt = Math.min(fp.heightMm, 1.8);
    const body = roundedBox(bodyW, bodyH, bodyHt, 0.12, M.bodyBlack(), 0.06);
    body.position.z = 0.06;
    group.add(body);
    // pin-1 dimple
    const dimple = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 14), M.bodyDark());
    dimple.position.set(-bodyW / 2 + 0.6, bodyH / 2 - 0.6, bodyHt + 0.11);
    dimple.rotation.x = 0;
    group.add(dimple);
    // leads: thin tin slabs around the perimeter on the pad sides
    const leadH = 0.22;
    const leadZ = 0.32;
    const isQFP = /QFP|QFN/i.test(name);
    if (isQFP) {
      const nPerSide = Math.max(3, Math.floor(fp.pads.length / 4));
      const span = Math.min(bodyW, bodyH) * 0.7;
      for (let i = 0; i < nPerSide; i++) {
        const t = nPerSide === 1 ? 0 : i / (nPerSide - 1) - 0.5;
        for (const [dx, dy] of [
          [-bodyW / 2 - 0.28, t * span],
          [bodyW / 2 + 0.28, t * span],
          [t * span, -bodyH / 2 - 0.28],
          [t * span, bodyH / 2 + 0.28],
        ]) {
          const isX = Math.abs(dy) < bodyH / 2 && (Math.abs(dx) > bodyW / 2);
          const lead = new THREE.Mesh(new THREE.BoxGeometry(isX ? 0.55 : 0.26, isX ? 0.26 : 0.55, leadH), M.tin());
          lead.position.set(dx, dy, leadZ);
          group.add(lead);
        }
      }
    } else {
      const nPerSide = Math.max(1, Math.ceil(fp.pads.length / 2));
      const span = bodyH * 0.78;
      for (let i = 0; i < nPerSide; i++) {
        const t = nPerSide === 1 ? 0 : i / (nPerSide - 1) - 0.5;
        for (const sx of [-1, 1]) {
          const lead = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.32, leadH), M.tin());
          lead.position.set(sx * (bodyW / 2 + 0.38), t * span, leadZ);
          group.add(lead);
        }
      }
    }
    return group;
  }

  if (/SOT-23|SOT-223/i.test(name)) {
    // SOT-23 / SOT-223: small plastic body + gull-wing leads
    const bodyW = Math.min(cw * 0.62, 4.2);
    const bodyH = Math.min(ch * 0.42, 1.8);
    const bodyHt = Math.min(fp.heightMm, 1.2);
    const body = roundedBox(bodyW, bodyH, bodyHt, 0.1, M.bodyBlack(), 0.05);
    body.position.z = 0.06;
    group.add(body);
    const isSot223 = /SOT-223/i.test(name);
    const leads = isSot223 ? [[-1.6, -1.0], [0, -1.0], [1.6, -1.0], [0, 1.4]] : [[-0.95, -1.0], [0.95, -1.0], [0, 1.0]];
    for (const [lx, ly] of leads) {
      const lead = new THREE.Mesh(new THREE.BoxGeometry(isSot223 && ly > 0 ? 2.0 : 0.9, isSot223 && ly > 0 ? 1.4 : 0.5, 0.24), M.tin());
      lead.position.set(lx, ly, 0.32);
      group.add(lead);
    }
    return group;
  }

  if (/Conn_|Screw_Terminal|PinHeader/i.test(name) || /^J\d/.test(ref) || /TestPoint/i.test(name)) {
    // Connector: for the demo the 2-pin screw terminal is a tall body with two screw heads.
    if (/TP|TestPoint/i.test(name) || /^TP/.test(ref)) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.5, 18), M.gold());
      disc.rotation.x = 0;
      disc.position.z = 0.45;
      group.add(disc);
      return group;
    }
    const bw = Math.min(cw * 0.82, 9.0);
    const bh = Math.min(ch * 0.82, 7.0);
    const bht = Math.min(fp.heightMm, 8.0);
    // Body: a green terminal block with a lighter top so it reads against the dark board.
    const block = roundedBox(bw, bh, bht, 0.25, mat('terminalGreen', () => new THREE.MeshStandardMaterial({ color: 0x2d5d3e, roughness: 0.62, metalness: 0.12 })), 0.08);
    block.position.z = 0.02;
    group.add(block);
    // Recessed top plate (dark) with two screw heads matching the 2 pads
    const topPlate = roundedBox(bw * 0.92, bh * 0.9, 0.12, 0.2, M.bodyDark(), 0.03);
    topPlate.position.z = bht + 0.06;
    group.add(topPlate);
    const pads = fp.pads;
    for (const pad of pads.slice(0, 2)) {
      const px = toMm(pad.x) - toMm(fp.x);
      const py = -(toMm(pad.y) - toMm(fp.y));
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.5, 18), M.silver());
      screw.position.set(px, py, bht + 0.34);
      group.add(screw);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, 0.1), M.bodyBlack());
      slot.position.set(px, py, bht + 0.6);
      group.add(slot);
      // wire entry hole on the front face
      const entry = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, bh * 0.7, 12), M.bodyBlack());
      entry.rotation.x = Math.PI / 2;
      entry.position.set(px, -bh / 2 - 0.02, bht * 0.45);
      group.add(entry);
    }
    return group;
  }

  if (/CP_Elec|electrolytic/i.test(name)) {
    const r = Math.min(cw * 0.42, 3.2);
    const h = Math.min(fp.heightMm, 5.4);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), M.silver());
    can.rotation.x = 0;
    can.position.z = h / 2 + 0.05;
    group.add(can);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.08, 24), M.bodyDark());
    top.position.z = h + 0.1;
    group.add(top);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.3, r * 1.2, 0.03), M.whitePlastic());
    mark.position.set(-r * 0.55, 0, h + 0.14);
    group.add(mark);
    return group;
  }

  if (/Crystal|XTAL/i.test(name)) {
    const w = Math.min(cw * 0.62, 3.0);
    const h = Math.min(ch * 0.62, 2.4);
    const body = roundedBox(w, h, 0.8, 0.12, M.silver(), 0.05);
    body.position.z = 0.05;
    group.add(body);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, h * 0.8, 0.04), M.tin());
    lid.position.z = 0.9;
    group.add(lid);
    return group;
  }

  // Fallback: generic dark package with a height proportional to heightMm.
  const bw = Math.min(cw * 0.7, 5);
  const bh = Math.min(ch * 0.7, 5);
  const bht = Math.max(0.4, Math.min(fp.heightMm, 6));
  const box = roundedBox(bw, bh, bht, 0.15, M.bodyDark(), 0.05);
  box.position.z = 0.02;
  group.add(box);
  return group;
}

/** Build a pad mesh (copper pad + optional solder paste / mask opening) at board-surface level. */
export function buildPadMesh(pad: Pad, boardTopZ: number, boardBottomZ: number): THREE.Mesh {
  const w = toMm(pad.width);
  const h = toMm(pad.height);
  const isHole = pad.type === 'thru_hole' || pad.type === 'np_thru_hole';
  const onBottom = pad.layers === 'B.Cu';
  const z = isHole ? (boardTopZ + boardBottomZ) / 2 : onBottom ? boardBottomZ : boardTopZ;
  const thickness = isHole ? boardTopZ - boardBottomZ + 0.22 : 0.12;
  let geo: THREE.BufferGeometry;
  if (pad.shape === 'circle' || (pad.shape === 'oval' && Math.abs(w - h) < 0.05)) {
    geo = new THREE.CylinderGeometry(w / 2, w / 2, thickness, 20);
  } else {
    geo = new THREE.BoxGeometry(w, h, thickness);
  }
  const mesh = new THREE.Mesh(geo, M.gold());
  if (pad.shape === 'circle') mesh.rotation.x = Math.PI / 2;
  mesh.position.set(0, 0, z);
  mesh.userData.padId = pad.id;
  return mesh;
}
