// SPDX-License-Identifier: Apache-2.0
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner } from '../app/ui';
import { toMm } from '../core/model/geometry';
import type { Board, Footprint } from '../core/model/entities';
import { buildComponentModel, buildPadMesh } from './viewer3d/models';

interface ViewPreset {
  pos: [number, number, number];
  target?: [number, number, number];
}

const VIEW_PRESETS: Record<'top' | 'bottom' | 'front' | 'iso', ViewPreset> = {
  top: { pos: [0, 0.001, 74] },
  bottom: { pos: [0, 0.001, -74] },
  front: { pos: [0, 74, 10] },
  iso: { pos: [26, 30, 46] },
};

interface ModelSettings {
  components: boolean;
  pads: boolean;
  traces: boolean;
  zones: boolean;
  silkscreen: boolean;
  board: boolean;
}

type AnyCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;

/** Build the board substrate + mask + copper layers with a rounded outline. */
function buildBoardGroup(board: Board, topZ: number, bottomZ: number, topCuZ: number, bottomCuZ: number): THREE.Group {
  const g = new THREE.Group();
  const W = board.widthMm;
  const H = board.heightMm;
  const BT = board.thicknessMm;
  const R = board.outline.cornerRadiusMm;

  // FR-4 substrate: extruded rounded rectangle. ShapeGeometry is in XY; we extrude along Z and
  // then shift so the board is centred at z=0. In three.js, a Shape in the XY plane extruded
  // along +Z from 0..depth — we translate by -depth/2.
  const shape = new THREE.Shape();
  const x0 = -W / 2;
  const y0 = -H / 2;
  const rr = Math.max(0, Math.min(R, W / 2, H / 2));
  shape.moveTo(x0 + rr, y0);
  shape.lineTo(x0 + W - rr, y0);
  shape.quadraticCurveTo(x0 + W, y0, x0 + W, y0 + rr);
  shape.lineTo(x0 + W, y0 + H - rr);
  shape.quadraticCurveTo(x0 + W, y0 + H, x0 + W - rr, y0 + H);
  shape.lineTo(x0 + rr, y0 + H);
  shape.quadraticCurveTo(x0, y0 + H, x0, y0 + H - rr);
  shape.lineTo(x0, y0 + rr);
  shape.quadraticCurveTo(x0, y0, x0 + rr, y0);
  const boardGeo = new THREE.ExtrudeGeometry(shape, { depth: BT - 0.16, bevelEnabled: false, curveSegments: 12 });
  const substrateMat = new THREE.MeshStandardMaterial({ color: 0x1c3b2c, roughness: 0.68, metalness: 0.06 });
  const substrate = new THREE.Mesh(boardGeo, substrateMat);
  substrate.position.z = -(BT - 0.16) / 2;
  g.add(substrate);

  // Solder mask (top & bottom) — slightly inset shape, dark green glossy
  const maskShape = new THREE.Shape();
  const mW = W - 0.5;
  const mH = H - 0.5;
  const mrr = Math.max(0, rr - 0.25);
  maskShape.moveTo(-mW / 2 + mrr, -mH / 2);
  maskShape.lineTo(mW / 2 - mrr, -mH / 2);
  maskShape.quadraticCurveTo(mW / 2, -mH / 2, mW / 2, -mH / 2 + mrr);
  maskShape.lineTo(mW / 2, mH / 2 - mrr);
  maskShape.quadraticCurveTo(mW / 2, mH / 2, mW / 2 - mrr, mH / 2);
  maskShape.lineTo(-mW / 2 + mrr, mH / 2);
  maskShape.quadraticCurveTo(-mW / 2, mH / 2, -mW / 2, mH / 2 - mrr);
  maskShape.lineTo(-mW / 2, -mH / 2 + mrr);
  maskShape.quadraticCurveTo(-mW / 2, -mH / 2, -mW / 2 + mrr, -mH / 2);
  const maskGeo = new THREE.ShapeGeometry(maskShape);
  const maskMat = new THREE.MeshStandardMaterial({ color: 0x16332a, roughness: 0.42, metalness: 0.2, side: THREE.DoubleSide });
  const topMask = new THREE.Mesh(maskGeo, maskMat);
  topMask.position.z = (BT - 0.16) / 2 + 0.02;
  g.add(topMask);
  const bottomMask = new THREE.Mesh(maskGeo, maskMat);
  bottomMask.position.z = -(BT - 0.16) / 2 - 0.02;
  bottomMask.rotation.y = Math.PI;
  g.add(bottomMask);

  // Inner copper layer hint (a warm plane just under the mask so edges read as a 2-layer board)
  const innerShape = new THREE.Shape();
  const iW = W - 1.0;
  const iH = H - 1.0;
  innerShape.moveTo(-iW / 2, -iH / 2);
  innerShape.lineTo(iW / 2, -iH / 2);
  innerShape.lineTo(iW / 2, iH / 2);
  innerShape.lineTo(-iW / 2, iH / 2);
  const innerGeo = new THREE.ShapeGeometry(innerShape);
  const innerMat = new THREE.MeshStandardMaterial({ color: 0x6b3a2a, roughness: 0.7, metalness: 0.3, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  const innerTop = new THREE.Mesh(innerGeo, innerMat);
  innerTop.position.z = (BT - 0.16) / 2 - 0.03;
  g.add(innerTop);
  const innerBot = new THREE.Mesh(innerGeo, innerMat);
  innerBot.position.z = -(BT - 0.16) / 2 + 0.03;
  innerBot.rotation.y = Math.PI;
  g.add(innerBot);

  // Board edge outline on the top face (Edge.Cuts look): follow the rounded-rectangle perimeter.
  const topZEdge = (BT - 0.16) / 2 + 0.05;
  const linePts: THREE.Vector3[] = [];
  const samples = 10;
  const addArc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= samples; i++) {
      const a = a0 + ((a1 - a0) * i) / samples;
      linePts.push(new THREE.Vector3(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, topZEdge));
    }
  };
  const L = -W / 2;
  const Rx = W / 2;
  const B = -H / 2;
  const T = H / 2;
  linePts.push(new THREE.Vector3(L + rr, B, topZEdge));
  addArc(Rx - rr, B + rr, -Math.PI / 2, 0);
  linePts.push(new THREE.Vector3(Rx, T - rr, topZEdge));
  addArc(Rx - rr, T - rr, 0, Math.PI / 2);
  linePts.push(new THREE.Vector3(L + rr, T, topZEdge));
  addArc(L + rr, T - rr, Math.PI / 2, Math.PI);
  linePts.push(new THREE.Vector3(L, B + rr, topZEdge));
  addArc(L + rr, B + rr, Math.PI, Math.PI * 1.5);
  linePts.push(new THREE.Vector3(L + rr, B, topZEdge));
  const edgeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePts), new THREE.LineBasicMaterial({ color: 0xe8c547 }));
  g.add(edgeLine);
  void topCuZ;
  void bottomCuZ;
  void topZ;
  void bottomZ;

  // Measurement-like dimensions: a faint ground grid below the board for depth perception.
  const grid = new THREE.GridHelper(140, 28, 0x243444, 0x141d26);
  grid.position.set(0, 0, -BT / 2 - 8);
  grid.rotation.x = Math.PI / 2;
  grid.material.opacity = 0.55;
  grid.material.transparent = true;
  g.add(grid);
  return g;
}

/** Build traces, vias, pads, zones, silkscreen, components. */
function buildContent(groups: Record<keyof ModelSettings, THREE.Group>, board: Board, topZ: number, bottomZ: number, componentMeshes: Array<{ mesh: THREE.Object3D; footprintId: string }>) {
  const BT = board.thicknessMm;
  const W = board.widthMm;
  const H = board.heightMm;
  const toX = (xmm: number) => xmm - W / 2;
  const toY = (ymm: number) => -(ymm - H / 2);

  /* ---------- copper zones ---------- */
  for (const z of board.zones) {
    const shape = new THREE.Shape();
    z.outline.forEach((p, i) => {
      const x = toX(toMm(p.x));
      const y = toY(toMm(p.y));
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    const onTop = z.layer === 'F.Cu';
    const mat = new THREE.MeshStandardMaterial({ color: onTop ? 0xc23b3b : 0x2f6fd0, roughness: 0.42, metalness: 0.55, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = onTop ? topZ + 0.03 : bottomZ - 0.03;
    mesh.rotation.x = onTop ? 0 : 0;
    groups.zones.add(mesh);
  }

  /* ---------- traces ---------- */
  const netColor = new Map(board.layers.map((l) => [l.id, l.color]));
  void netColor;
  const colorByNet = new Map<string, THREE.Color>();
  for (const t of board.tracks) {
    const x1 = toX(toMm(t.x1));
    const y1 = toY(toMm(t.y1));
    const x2 = toX(toMm(t.x2));
    const y2 = toY(toMm(t.y2));
    const onBottom = t.layer === 'B.Cu';
    const z = onBottom ? bottomZ - 0.07 : topZ + 0.07;
    const w = Math.max(0.14, toMm(t.width));
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.01) continue;
    let color = colorByNet.get(t.netId);
    if (!color) {
      // pick a net colour from the actual nets (caller passes nets through closure) — fallback by layer
      color = new THREE.Color(onBottom ? 0x3b82f6 : 0xe04848);
      colorByNet.set(t.netId, color);
    }
    const geo = new THREE.BoxGeometry(len, w, 0.12);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.55 }));
    mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, z);
    mesh.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    groups.traces.add(mesh);
    // small via-size end caps not needed; round joint dots help corners read smoothly
    for (const [px, py] of [
      [x1, y1],
      [x2, y2],
    ]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.12, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.55 }));
      cap.rotation.x = 0;
      cap.position.set(px, py, z);
      groups.traces.add(cap);
    }
  }

  /* ---------- vias ---------- */
  for (const v of board.vias) {
    const x = toX(toMm(v.x));
    const y = toY(toMm(v.y));
    const r = toMm(v.diameter) / 2;
    const dr = toMm(v.drill) / 2;
    // annular copper barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, BT + 0.06, 18), new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.32, metalness: 0.9 }));
    barrel.position.set(x, y, 0);
    groups.pads.add(barrel);
    // drill hole (dark cylinder open at the ends)
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(dr, dr, BT + 0.1, 14), new THREE.MeshBasicMaterial({ color: 0x04060a }));
    hole.position.set(x, y, 0);
    groups.pads.add(hole);
    // top & bottom solder rings
    for (const sz of [topZ + 0.02, bottomZ - 0.02]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(dr, r, 18), new THREE.MeshStandardMaterial({ color: 0xe0b34a, roughness: 0.3, metalness: 0.9, side: THREE.DoubleSide }));
      ring.position.set(x, y, sz);
      if (sz < 0) ring.rotation.x = Math.PI;
      groups.pads.add(ring);
    }
  }

  /* ---------- footprints: pads, silkscreen, models ---------- */
  const modelCtx = { thickness: BT, topZ };
  for (const fp of board.footprints) {
    const fx = toX(toMm(fp.x));
    const fy = toY(toMm(fp.y));

    // pads
    for (const pad of fp.pads) {
      const pm = buildPadMesh(pad, topZ, bottomZ);
      pm.position.x = toX(toMm(pad.x));
      pm.position.y = toY(toMm(pad.y));
      groups.pads.add(pm);
      if (pad.type === 'thru_hole') {
        const dr = Math.max(0.25, toMm(pad.drill ?? 0) / 2);
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(dr, dr, BT + 0.7, 14), new THREE.MeshBasicMaterial({ color: 0x04060a }));
        hole.position.set(pm.position.x, pm.position.y, 0);
        groups.pads.add(hole);
      }
    }

    // silkscreen: outline from footprint silkscreen shapes
    const silkMat = new THREE.LineBasicMaterial({ color: 0xeef3f8 });
    for (const s of fp.silkscreen) {
      if (s.kind === 'line') {
        const pts = [
          new THREE.Vector3(toX(toMm(fp.x) + toMm(s.x1)), toY(toMm(fp.y) + toMm(s.y1)), topZ + 0.05),
          new THREE.Vector3(toX(toMm(fp.x) + toMm(s.x2)), toY(toMm(fp.y) + toMm(s.y2)), topZ + 0.05),
        ];
        groups.silkscreen.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), silkMat));
      } else if (s.kind === 'rect') {
        const ax = toX(toMm(fp.x) + toMm(s.x));
        const ay = toY(toMm(fp.y) + toMm(s.y));
        const bx = toX(toMm(fp.x) + toMm(s.x + s.w));
        const by = toY(toMm(fp.y) + toMm(s.y + s.h));
        const z = topZ + 0.05;
        const pts = [new THREE.Vector3(ax, ay, z), new THREE.Vector3(bx, ay, z), new THREE.Vector3(bx, by, z), new THREE.Vector3(ax, by, z), new THREE.Vector3(ax, ay, z)];
        groups.silkscreen.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), silkMat));
      } else if (s.kind === 'circle') {
        const cx = toX(toMm(fp.x) + toMm(s.x));
        const cy = toY(toMm(fp.y) + toMm(s.y));
        const r = Math.max(0.15, toMm(s.r));
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          pts.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, topZ + 0.05));
        }
        groups.silkscreen.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), silkMat));
      }
    }

    // parametric component model
    const model = buildComponentModel(fp, modelCtx);
    model.position.set(fx, fy, topZ + 0.02);
    groups.components.add(model);
    componentMeshes.push({ mesh: model, footprintId: fp.id });
  }
}

export function Viewer3DPage() {
  const { t } = useT();
  const board = useStore((s) => s.data.board);
  const nets = useStore((s) => s.data.nets);
  const selectedId = useStore((s) => s.ui.viewer3dSelectedId);
  const setViewer3dSelected = useStore((s) => s.setViewer3dSelected);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<AnyCamera | null>(null);
  const perspRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const groupsRef = useRef<Record<keyof ModelSettings, THREE.Group> | null>(null);
  const componentMeshesRef = useRef<Array<{ mesh: THREE.Object3D; footprintId: string }>>([]);
  const raycasterRef = useRef(new THREE.Raycaster());
  const [webglError, setWebglError] = useState<string | null>(null);
  const [settings, setSettings] = useState<ModelSettings>({ components: true, pads: true, traces: true, zones: true, silkscreen: true, board: true });
  const [perspective, setPerspective] = useState<'perspective' | 'ortho'>('perspective');
  const initialPerspectiveRef = useRef<'perspective' | 'ortho'>('perspective');
  const applyPresetRef = useRef<((p: keyof typeof VIEW_PRESETS) => void) | null>(null);
  const componentList = board.footprints;

  const selectedFp = componentList.find((f) => f.id === selectedId);

  /* Build scene on mount (and when board changes) */
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    } catch (e) {
      const msg = (e as Error).message || 'WebGL unavailable';
      queueMicrotask(() => setWebglError(msg));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 800, host.clientHeight || 500);
    renderer.setClearColor(0x0a0d11, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d11);
    scene.fog = new THREE.Fog(0x0a0d11, 120, 320);
    sceneRef.current = scene;

    // Cameras: perspective + orthographic (toggle). Both look at the board centre.
    const aspect = (host.clientWidth || 800) / (host.clientHeight || 500);
    const persp = new THREE.PerspectiveCamera(40, aspect, 0.1, 3000);
    persp.position.set(...VIEW_PRESETS.iso.pos);
    persp.lookAt(0, 0, 0);
    perspRef.current = persp;
    const viewSize = 34;
    const ortho = new THREE.OrthographicCamera((-viewSize * aspect) / 2, (viewSize * aspect) / 2, viewSize / 2, -viewSize / 2, 0.1, 3000);
    ortho.position.set(...VIEW_PRESETS.iso.pos);
    ortho.lookAt(0, 0, 0);
    orthoRef.current = ortho;
    const camera: AnyCamera = initialPerspectiveRef.current === 'ortho' ? ortho : persp;
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0, 0);
    controls.minDistance = 8;
    controls.maxDistance = 260;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controlsRef.current = controls;

    // Studio lighting
    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x141b24, 0.65));
    scene.add(new THREE.AmbientLight(0xffffff, 0.28));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(30, 40, 60);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 200;
    key.shadow.camera.left = -40;
    key.shadow.camera.right = 40;
    key.shadow.camera.top = 40;
    key.shadow.camera.bottom = -40;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.55);
    fill.position.set(-45, 20, 30);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0x88aaff, 0.5);
    rim.position.set(-35, 15, -40);
    scene.add(rim);
    const under = new THREE.DirectionalLight(0xffffff, 0.35);
    under.position.set(10, -40, -30);
    scene.add(under);

    // Groups
    const groups: Record<keyof ModelSettings, THREE.Group> = {
      board: new THREE.Group(),
      components: new THREE.Group(),
      pads: new THREE.Group(),
      traces: new THREE.Group(),
      zones: new THREE.Group(),
      silkscreen: new THREE.Group(),
    };
    const root = new THREE.Group();
    root.name = 'root';
    Object.values(groups).forEach((g) => root.add(g));
    scene.add(root);
    groupsRef.current = groups;
    componentMeshesRef.current = [];

    // The board lies in the XY plane (X = board x, Y = -board y) with thickness along Z.
    const BT = board.thicknessMm;
    // extrude geometry thickness: BT - 0.16 centred at 0 → faces at ±(BT-0.16)/2
    const half = (BT - 0.16) / 2;
    const topZ = half + 0.02;
    const bottomZ = -half - 0.02;
    groups.board.add(buildBoardGroup(board, topZ, bottomZ, topZ, bottomZ));
    buildContent(groups, board, topZ, bottomZ, componentMeshesRef.current);

    // Soft contact shadow on the "desk" below the board
    const shadowCatch = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ opacity: 0.35 }));
    shadowCatch.position.z = -BT / 2 - 8;
    shadowCatch.receiveShadow = true;
    groups.board.add(shadowCatch);

    // Apply visibility
    Object.entries(groups).forEach(([k, g]) => {
      g.visible = settings[k as keyof ModelSettings];
    });

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, cameraRef.current ?? camera);
    };
    animate();

    const onResize = () => {
      if (!hostRef.current || !rendererRef.current) return;
      const w = hostRef.current.clientWidth || 800;
      const h = hostRef.current.clientHeight || 500;
      if (perspRef.current) {
        perspRef.current.aspect = w / h;
        perspRef.current.updateProjectionMatrix();
      }
      if (orthoRef.current) {
        const vs = 34;
        const a = w / h;
        orthoRef.current.left = (-vs * a) / 2;
        orthoRef.current.right = (vs * a) / 2;
        orthoRef.current.top = vs / 2;
        orthoRef.current.bottom = -vs / 2;
        orthoRef.current.updateProjectionMatrix();
      }
      rendererRef.current.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      if (host.contains(renderer.domElement)) host.removeChild(renderer.domElement);
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      perspRef.current = null;
      orthoRef.current = null;
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board]);

  // switch camera when the perspective/ortho toggle changes
  useEffect(() => {
    const cam = perspective === 'ortho' ? orthoRef.current : perspRef.current;
    const prev = cameraRef.current;
    if (!cam || !controlsRef.current) return;
    // preserve position and target across the switch
    if (prev) {
      cam.position.copy(prev.position);
      controlsRef.current.object = cam;
      if (perspective === 'ortho' && prev instanceof THREE.PerspectiveCamera) {
        // keep a sensible ortho zoom
        cam.zoom = 34 / 46;
        cam.updateProjectionMatrix();
      }
    }
    cameraRef.current = cam;
    controlsRef.current.update();
  }, [perspective]);

  // visibility settings
  useEffect(() => {
    const groups = groupsRef.current;
    if (!groups) return;
    (Object.keys(groups) as Array<keyof ModelSettings>).forEach((k) => {
      groups[k].visible = settings[k];
    });
  }, [settings]);

  // global F reset
  useEffect(() => {
    const handler = () => {
      applyPresetRef.current?.('iso');
    };
    window.addEventListener('openpcb:viewer3d-reset', handler);
    return () => window.removeEventListener('openpcb:viewer3d-reset', handler);
  }, []);

  // highlight selected component: emissive on its model materials (clone materials per model so
  // highlighting one does not affect shared materials of other components).
  useEffect(() => {
    const list = componentMeshesRef.current;
    for (const item of list) {
      const on = item.footprintId === selectedId;
      item.mesh.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (on) {
          const src = mesh.material as THREE.MeshStandardMaterial;
          if (!mesh.userData.origEmissive) mesh.userData.origEmissive = src.emissive?.getHex?.() ?? 0;
          if (src.emissive) {
            src.emissive.setHex(0xffb020);
            src.emissiveIntensity = 0.55;
          }
        } else if (mesh.userData.origEmissive !== undefined) {
          const src = mesh.material as THREE.MeshStandardMaterial;
          if (src.emissive) {
            src.emissive.setHex(mesh.userData.origEmissive as number);
            src.emissiveIntensity = 0;
          }
        }
      });
    }
  }, [selectedId]);

  // subtle hover effect on components
  const hoverRef = useRef<string | null>(null);
  const onPointerMove = (e: React.MouseEvent) => {
    const host = hostRef.current;
    const cam = cameraRef.current;
    const renderer = rendererRef.current;
    if (!host || !cam || !renderer) return;
    const rect = host.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycasterRef.current.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const groups = groupsRef.current;
    if (!groups) return;
    const hits = raycasterRef.current.intersectObjects(groups.components.children, true);
    let found: string | null = null;
    for (const h of hits) {
      let obj: THREE.Object3D | null = h.object;
      while (obj) {
        if (obj.userData?.footprintId) {
          found = obj.userData.footprintId as string;
          break;
        }
        obj = obj.parent;
      }
      if (found) break;
    }
    if (found !== hoverRef.current) {
      hoverRef.current = found;
      host.style.cursor = found ? 'pointer' : 'grab';
    }
  };

  const applyPreset = useCallback((preset: keyof typeof VIEW_PRESETS) => {
    const persp = perspRef.current;
    const ortho = orthoRef.current;
    const controls = controlsRef.current;
    if (!persp || !ortho || !controls) return;
    const target = VIEW_PRESETS[preset];
    persp.position.set(...target.pos);
    ortho.position.set(...target.pos);
    const tgt = target.target ?? [0, 0, 0];
    controls.target.set(...tgt);
    persp.lookAt(...(tgt as [number, number, number]));
    ortho.lookAt(...(tgt as [number, number, number]));
    // Fit the board (≈ diagonal 50 mm) inside the ortho frustum: visible height = viewSize / zoom.
    ortho.zoom = 34 / 46;
    ortho.updateProjectionMatrix();
    controls.update();
  }, []);

  useEffect(() => {
    applyPresetRef.current = applyPreset;
  }, [applyPreset]);

  const resetView = () => {
    applyPreset('iso');
  };

  const onCanvasClick = (e: React.MouseEvent) => {
    const host = hostRef.current;
    const cam = cameraRef.current;
    const renderer = rendererRef.current;
    if (!host || !cam || !renderer) return;
    const rect = host.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const ray = raycasterRef.current;
    ray.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const groups = groupsRef.current;
    if (!groups) return;
    const hits = ray.intersectObjects(groups.components.children, true);
    for (const h of hits) {
      let obj: THREE.Object3D | null = h.object;
      while (obj) {
        if (obj.userData?.footprintId) {
          setViewer3dSelected(obj.userData.footprintId as string);
          useStore.getState().toast('info', 'viewer3d.componentSelected', { ref: obj.userData.reference });
          return;
        }
        obj = obj.parent;
      }
    }
  };

  const selectByRef = (fp: Footprint) => {
    setViewer3dSelected(fp.id);
    useStore.getState().toast('info', 'viewer3d.componentSelected', { ref: fp.reference });
  };

  const netCount = nets.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="viewer3d-page">
      <div className="tool-strip" data-testid="viewer3d-toolbar">
        <span className="tool-group-label">
          <Icon name="Box" size={13} /> {t('viewer3d.title')}
        </span>
        <span className="sep" />
        {(
          [
            ['top', 'viewer3d.top', 'ArrowDownToLine'],
            ['bottom', 'viewer3d.bottom', 'ArrowUpFromLine'],
            ['front', 'viewer3d.front', 'Square'],
            ['iso', 'viewer3d.iso', 'Box'],
          ] as const
        ).map(([p, key, icon]) => (
          <button key={p} className="tool-btn" data-testid={`viewer3d-view-${p}`} onClick={() => applyPreset(p)}>
            <Icon name={icon} size={13} /> {t(key)}
          </button>
        ))}
        <span className="sep" />
        <button className="tool-btn" data-testid="viewer3d-reset" onClick={resetView}>
          <Icon name="RotateCw" size={13} /> {t('viewer3d.resetView')}
        </button>
        <div className="segmented" style={{ marginLeft: 4 }} data-testid="viewer3d-projection">
          <button className={perspective === 'perspective' ? 'active' : ''} data-testid="viewer3d-persp" onClick={() => setPerspective('perspective')}>{t('viewer3d.perspective')}</button>
          <button className={perspective === 'ortho' ? 'active' : ''} data-testid="viewer3d-ortho" onClick={() => setPerspective('ortho')}>{t('viewer3d.ortho')}</button>
        </div>
        <span style={{ flex: 1 }} />
        <span className="badge demo">{t('viewer3d.notValidated')}</span>
      </div>

      <DemoBanner text={t('viewer3d.banner')} tone="info" icon="Info" testId="viewer3d-banner" />

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0, background: '#0a0d11' }}>
          <div ref={hostRef} data-testid="viewer3d-canvas" style={{ position: 'absolute', inset: 0, cursor: 'grab' }} onClick={onCanvasClick} onMouseMove={onPointerMove} />
          {webglError && (
            <div className="empty-state" style={{ position: 'absolute', inset: 0 }} data-testid="viewer3d-error">
              <Icon name="AlertTriangle" size={22} />
              <div>{t('viewer3d.webglUnavailable')}</div>
              <div className="hint">{webglError}</div>
            </div>
          )}
          <div style={{ position: 'absolute', left: 10, top: 10, display: 'flex', flexDirection: 'column', gap: 5, pointerEvents: 'none' }}>
            <span className="badge" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
              <Icon name="Info" size={10} /> {t('viewer3d.rotate')} · {t('viewer3d.pan')} · {t('viewer3d.zoom')}
            </span>
            <span className="badge" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
              <Icon name="MousePointer2" size={10} /> {t('viewer3d.selectHint')}
            </span>
          </div>
          <div style={{ position: 'absolute', right: 10, top: 10, display: 'flex', gap: 5 }}>
            <span className="badge demo">Demo 3D · parametric placeholders</span>
            <span className="badge info">{t('viewer3d.count', { n: board.footprints.length })}</span>
          </div>
        </div>

        <aside style={{ width: 280, minWidth: 280, borderLeft: '1px solid var(--border)', background: 'var(--bg-2)', overflowY: 'auto' }} data-testid="viewer3d-side">
          <div className="insp-section">
            <div className="insp-title">
              <span className="ico"><Icon name="Box" size={12} /></span> {t('viewer3d.componentInfo')}
            </div>
            {selectedFp ? (
              <>
                <div className="prop-row"><span className="k">{t('inspector.reference')}</span><span className="v mono" style={{ fontWeight: 600 }}>{selectedFp.reference}</span></div>
                <div className="prop-row"><span className="k">{t('inspector.value')}</span><span className="v">{selectedFp.value}</span></div>
                <div className="prop-row"><span className="k">{t('inspector.footprint')}</span><span className="v mono" style={{ fontSize: 'var(--fs-xs)' }}>{selectedFp.name}</span></div>
                <div className="prop-row"><span className="k">{t('inspector.position')}</span><span className="v mono">({toMm(selectedFp.x).toFixed(1)}, {toMm(selectedFp.y).toFixed(1)}) mm</span></div>
                <div className="prop-row"><span className="k">{t('inspector.rotation')}</span><span className="v mono">{selectedFp.rotation}°</span></div>
                <div className="prop-row"><span className="k">Height</span><span className="v mono">{selectedFp.heightMm} mm (demo)</span></div>
                <div className="prop-row"><span className="k">Pads</span><span className="v mono">{selectedFp.pads.length}</span></div>
                <div className="prop-row"><span className="k">Model</span><span className="v mono" style={{ fontSize: 'var(--fs-xs)' }}>parametric placeholder (not vendor)</span></div>
                <button
                  className="btn sm"
                  style={{ marginTop: 6 }}
                  onClick={() => {
                    useStore.getState().openDocument('pcb');
                    useStore.getState().select({ type: 'footprint', ids: [selectedFp.id] });
                    useStore.getState().focusObject('footprint', selectedFp.id);
                  }}
                >
                  <Icon name="Crosshair" size={12} /> {t('eco.locate')}
                </button>
              </>
            ) : (
              <div className="dim" style={{ fontSize: 'var(--fs-sm)' }}>{t('viewer3d.selectEmpty')}</div>
            )}
            <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>{t('viewer3d.notValidated')}</div>
          </div>

          <div className="insp-section">
            <div className="insp-title">
              <span className="ico"><Icon name="Settings2" size={12} /></span> {t('viewer3d.modelSettings')}
            </div>
            {(
              [
                ['components', 'viewer3d.showComponents'],
                ['pads', 'viewer3d.showPads'],
                ['traces', 'viewer3d.showTraces'],
                ['zones', 'viewer3d.showZones'],
                ['silkscreen', 'viewer3d.showSilkscreen'],
                ['board', 'viewer3d.showBoard'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="row gap-6" style={{ height: 24, fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <input type="checkbox" checked={settings[k]} data-testid={`viewer3d-setting-${k}`} onChange={(e) => setSettings((s) => ({ ...s, [k]: e.target.checked }))} />
                {t(label)}
              </label>
            ))}
            <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>
              {t('viewer3d.layerHint')}
            </div>
          </div>

          <div className="insp-section">
            <div className="insp-title">
              <span className="ico"><Icon name="Boxes" size={12} /></span> {t('viewer3d.overview')}
            </div>
            <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginBottom: 4 }}>
              {t('viewer3d.overviewHint', { n: board.footprints.length, m: netCount })}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {[...componentList]
                .sort((a, b) => a.reference.localeCompare(b.reference))
                .map((fp) => {
                  const isSel = fp.id === selectedId;
                  return (
                    <button
                      key={fp.id}
                      className={`list-row clickable ${isSel ? 'selected' : ''}`}
                      style={{ background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-soft)', textAlign: 'left', borderRadius: 0, width: '100%' }}
                      data-testid={`viewer3d-comp-${fp.reference}`}
                      onClick={() => selectByRef(fp)}
                    >
                      <span className="mono" style={{ fontWeight: 600, width: 34 }}>{fp.reference}</span>
                      <span className="grow dim nowrap" style={{ fontSize: 'var(--fs-xs)' }}>{fp.value}</span>
                      {fp.heightMm >= 4 ? <span className="badge warning" style={{ height: 15 }}>TALL</span> : null}
                    </button>
                  );
                })}
            </div>
            <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>{selectedFp ? `— ${selectedFp.reference}` : ''}</div>
          </div>
        </aside>
      </div>
    </div>
  );
}
