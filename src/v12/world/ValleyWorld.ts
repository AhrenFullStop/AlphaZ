import * as THREE from 'three';
import { ensureUv1, type AssetLoader, type SurfaceId } from '../assets/AssetLoader';
import type { BoxCol, DoorSim, LightSource, RoomBound, V2, WindowPortal, WorldBounds } from '../sim/NavWorld';
import type { GuardDef } from '../sim/GuardAI';
import type { HeroClassId } from '../sim/CompanionAI';
import type { CampaignZoneId } from '../state/CampaignStore';

export type GearKind =
  | 'generator'
  | 'alarm'
  | 'car_alarm'
  | 'cage'
  | 'radio'
  | 'ammo'
  | 'rifle_pickup'
  | 'pistol_pickup'
  | 'stone_pickup'
  | 'c4_pickup'
  | 'hero_rescue'
  | 'camp_station';

export interface WorldGear {
  id: string;
  kind: GearKind;
  label: string;
  pos: V2;
  y: number;
  used: boolean;
  rescueHero?: HeroClassId;
  mesh?: THREE.Object3D;
  beacon?: THREE.Mesh;
}

export interface MapRectMeta {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  label?: string;
  fill?: string;
}

export interface ValleyData {
  zoneId: CampaignZoneId;
  zoneTitle: string;
  group: THREE.Group;
  bounds: WorldBounds;
  boxes: BoxCol[];
  doors: DoorSim[];
  windows: WindowPortal[];
  rooms: RoomBound[];
  lights: LightSource[];
  lightObjects: Array<{ sim: LightSource; light: THREE.Light; bulb?: THREE.MeshStandardMaterial }>;
  gear: WorldGear[];
  guardDefs: GuardDef[];
  doorMeshes: Map<string, THREE.Object3D>;
  windowMeshes: Map<string, THREE.Object3D>;
  campfireLight: THREE.PointLight;
  campfireFlames: THREE.Mesh[];
  searchlight: THREE.SpotLight;
  searchlightTarget: THREE.Object3D;
  culvertEntry: V2;
  culvertExit: V2;
  playerStart: V2;
  playerStartYaw: number;
  titleCamPos: [number, number, number];
  titleCamLook: [number, number, number];
  mapOutlineRects: MapRectMeta[];
  startCompanionsEnabled: boolean;
  getGroundY: (x: number, z: number) => number;
  roadX: (z: number) => number;
}

export const VALLEY_BOUNDS: WorldBounds = {
  x0: -48,
  z0: -28,
  x1: 48,
  z1: 68,
};

const YARD = { x0: -28, x1: 26, z0: -22, z1: 14 };
const GATE_X = 6;

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function roadCenterX(z: number): number {
  if (z <= 14) return GATE_X;
  const k = smooth(14, 24, z);
  return GATE_X + Math.sin((z - 14) * 0.055) * 2.2 * k;
}

export function sampleValleyGroundY(x: number, z: number): number {
  // Flat yard inside compound + gently sloped staging camp & road corridor
  if (x > YARD.x0 - 2 && x < YARD.x1 + 2 && z > YARD.z0 - 2 && z < 16) return 0;

  const rx = roadCenterX(z);
  const roadDist = Math.abs(x - rx);
  const roadFlatten = smooth(3.2, 8.5, roadDist);
  const westCulvertFlat = smooth(4, 10, Math.hypot(x - -21, z - 16));
  const campFlat = smooth(5, 11, Math.hypot(x - 4, z - 56));
  const flatMask = roadFlatten * westCulvertFlat * campFlat;

  const n = Math.sin(x * 0.11 + 0.5) * Math.cos(z * 0.09) * 0.45 + Math.sin(x * 0.23) * Math.sin(z * 0.19) * 0.2;
  const edgeX = Math.max(0, Math.abs(x) - 34);
  const edgeZ = Math.max(0, -24 - z, z - 64);
  const bank = (smooth(0, 14, edgeX) + smooth(0, 12, edgeZ)) * 9.5;
  return (n * 0.7 + bank * (0.78 + 0.22 * Math.sin(x * 0.14 + z * 0.12))) * (edgeX > 2 || edgeZ > 2 ? 1 : flatMask);
}

function makeSeededRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export class GeoBatch {
  p: number[] = [];
  n: number[] = [];
  u: number[] = [];
  i: number[] = [];

  quad(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    nrm: [number, number, number],
    uvs: Array<[number, number]>
  ): void {
    const k = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    for (let j = 0; j < 4; j++) this.n.push(...nrm);
    for (const uv of uvs) this.u.push(uv[0], uv[1]);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    tile = 3,
    faces = 'xXyYzZ'
  ): void {
    const add = (
      f: string,
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number],
      nrm: [number, number, number],
      proj: (v: [number, number, number]) => [number, number]
    ) => {
      if (!faces.includes(f)) return;
      this.quad(a, b, c, d, nrm, [a, b, c, d].map((v) => {
        const uv = proj(v);
        return [uv[0] / tile, uv[1] / tile];
      }));
    };
    add('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], (v) => [-v[2], v[1]]);
    add('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], (v) => [v[2], v[1]]);
    add('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], (v) => [v[0], v[1]]);
    add('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], (v) => [-v[0], v[1]]);
    add('Y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], (v) => [v[0], -v[2]]);
    add('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], (v) => [v[0], v[2]]);
  }

  toMesh(mat: THREE.Material, castShadow = true, receiveShadow = true): THREE.Mesh | null {
    if (this.i.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    geo.setIndex(this.i);
    ensureUv1(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }
}

export function makeGlassMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xa8c6d8,
    roughness: 0.14,
    metalness: 0.2,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

export function makeChainlinkMaterial(): THREE.MeshStandardMaterial {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);
  ctx.lineCap = 'round';
  for (const [w, s] of [
    [13, '#252726'],
    [7, '#878b88'],
    [3, '#b8bcb7'],
  ] as const) {
    ctx.lineWidth = w;
    ctx.strokeStyle = s;
    ctx.beginPath();
    for (const o of [-S, 0, S]) {
      ctx.moveTo(o, 0);
      ctx.lineTo(o + S, S);
      ctx.moveTo(o + S, 0);
      ctx.lineTo(o, S);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.55,
    metalness: 0.45,
  });
}

export function makeSpruceMaterial(): THREE.MeshStandardMaterial {
  const W = 256;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rnd = makeSeededRng(5);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2a211a';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(W / 2, H);
  ctx.lineTo(W / 2 + 2, 36);
  ctx.stroke();
  for (let y = 26; y < H - 56; y += 5) {
    const w = Math.pow((y - 10) / (H - 54), 0.8) * W * 0.47;
    for (const d of [-1, 1]) {
      const L = w * (0.55 + rnd() * 0.5);
      const dr = 8 + L * 0.28 + rnd() * 9;
      const g = Math.floor(36 + rnd() * 34);
      ctx.strokeStyle = `rgb(${Math.floor(g * 0.62)},${g},${Math.floor(g * 0.68)})`;
      for (let k = 0; k < 13; k++) {
        const t = k / 12;
        const px = W / 2 + d * L * t;
        const py = y + dr * t * t;
        ctx.lineWidth = 2.6 - t * 1.1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + d * (3 + rnd() * 9), py + 6 + rnd() * 14 * (1 - t * 0.45));
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
  });
}

export function makeBushMaterial(): THREE.MeshStandardMaterial {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const rnd = makeSeededRng(23);
  for (let i = 0; i < 85; i++) {
    const k = i / 85;
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * (1 - k * 0.38) * S * 0.36;
    const px = S / 2 + Math.cos(a) * d;
    const py = S / 2 + Math.sin(a) * d * 0.92;
    const L = 24 + rnd() * 32;
    const W = L * (0.45 + rnd() * 0.2);
    const g = Math.floor((26 + 34 * k) * (0.85 + rnd() * 0.28));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a + (rnd() - 0.5) * 1.2);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.78)},${Math.floor(g * 0.96)},${Math.floor(g * 0.52)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.5, W * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
}

export function buildHavenValley(assets: AssetLoader): ValleyData {
  const group = new THREE.Group();
  group.name = 'haven_valley_world';
  const boxes: BoxCol[] = [];
  const doors: DoorSim[] = [];
  const windows: WindowPortal[] = [];
  const rooms: RoomBound[] = [];
  const lights: LightSource[] = [];
  const lightObjects: ValleyData['lightObjects'] = [];
  const gear: WorldGear[] = [];
  const doorMeshes = new Map<string, THREE.Object3D>();
  const windowMeshes = new Map<string, THREE.Object3D>();
  const rnd = makeSeededRng(109);

  const surf = (id: SurfaceId): THREE.MeshStandardMaterial =>
    assets.getSurfaceSync(id) ?? new THREE.MeshStandardMaterial({ color: 0x555555 });

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c2f30, roughness: 0.55, metalness: 0.72 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x62301b, roughness: 0.78, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x101111, roughness: 0.95, metalness: 0.05 });
  const fenceMat = makeChainlinkMaterial();
  const glassMat = makeGlassMaterial();
  const batches = new Map<string, GeoBatch>();
  const batchMat: Record<string, THREE.Material> = {
    concrete_wall_007: surf('concrete_wall_007'),
    concrete_wall_004: surf('concrete_wall_004'),
    concrete_floor_worn_001: surf('concrete_floor_worn_001'),
    corrugated_iron_03: surf('corrugated_iron_03'),
    green_metal_rust: surf('green_metal_rust'),
    rusty_metal_02: surf('rusty_metal_02'),
    damaged_plaster: surf('damaged_plaster'),
    painted_concrete: surf('painted_concrete'),
    steel: steelMat,
    rust: rustMat,
    black: darkMat,
    fence: fenceMat,
  };
  const B = (k: string): GeoBatch => {
    let g = batches.get(k);
    if (!g) {
      g = new GeoBatch();
      batches.set(k, g);
    }
    return g;
  };

  const addCol = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h: number,
    opts: { y0?: number; see?: boolean; cover?: boolean; tag?: string; id?: string } = {}
  ): BoxCol => {
    const b: BoxCol = {
      x0: Math.min(x0, x1),
      z0: Math.min(z0, z1),
      x1: Math.max(x0, x1),
      z1: Math.max(z0, z1),
      h,
      ...opts,
    };
    boxes.push(b);
    return b;
  };

  let winSeq = 0;
  const addWall = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h: number,
    extMat: string,
    intMat: string,
    ops: Array<{ a: number; w: number; h?: number; sill?: number }> = [],
    t = 0.3
  ): void => {
    const ver = Math.abs(x1 - x0) < 0.01;
    const len = ver ? z1 - z0 : x1 - x0;
    const part = (a: number, b: number, y0: number, y1: number) => {
      if (b - a < 0.02) return;
      const e = t / 2;
      const ax0 = ver ? x0 - e : x0 + a;
      const az0 = ver ? z0 + a : z0 - e;
      const ax1 = ver ? x0 + e : x0 + b;
      const az1 = ver ? z0 + b : z0 + e;
      if (ver) {
        B(extMat).box(ax0, y0, az0, ax1, y1, az1, 3, 'xzZyY');
        B(intMat).box(ax0, y0, az0, ax1, y1, az1, 3, 'X');
      } else {
        B(extMat).box(ax0, y0, az0, ax1, y1, az1, 3, 'zxXyY');
        B(intMat).box(ax0, y0, az0, ax1, y1, az1, 3, 'Z');
      }
      if (y0 < 1.8) {
        addCol(ax0, az0, ax1, az1, y1, { y0, cover: y1 <= 1.8 });
      }
    };
    let cursor = 0;
    for (const o of [...ops].sort((p, q) => p.a - q.a)) {
      part(cursor, o.a, 0, h);
      const topY = o.h ?? 2.3;
      part(o.a, o.a + o.w, topY, h);
      if (o.sill) {
        part(o.a, o.a + o.w, 0, o.sill);
        // Emit real climbable + shatterable WindowPortal & translucent glass pane!
        const winId = `win_${++winSeq}`;
        const midSpan = o.a + o.w * 0.5;
        const midX = ver ? x0 : x0 + midSpan;
        const midZ = ver ? z0 + midSpan : z0;
        const paneH = Math.max(0.5, topY - o.sill);
        // Crisp dark steel window sill trim
        if (ver) {
          B('steel').box(x0 - t * 0.65, o.sill - 0.03, z0 + o.a, x0 + t * 0.65, o.sill + 0.04, z0 + o.a + o.w, 1);
        } else {
          B('steel').box(x0 + o.a, o.sill - 0.03, z0 - t * 0.65, x0 + o.a + o.w, o.sill + 0.04, z0 + t * 0.65, 1);
        }
        const glassMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(o.w - 0.06, paneH - 0.06),
          glassMat
        );
        glassMesh.position.set(midX, o.sill + paneH * 0.5, midZ);
        if (ver) glassMesh.rotation.y = Math.PI / 2;
        group.add(glassMesh);
        windowMeshes.set(winId, glassMesh);
        windows.push({
          id: winId,
          label: 'CLIMB WINDOW',
          kind: 'window',
          mid: { x: midX, z: midZ },
          width: o.w,
          sillY: o.sill,
          sideA: ver ? { x: midX - 1.15, z: midZ } : { x: midX, z: midZ - 1.15 },
          sideB: ver ? { x: midX + 1.15, z: midZ } : { x: midX, z: midZ + 1.15 },
          broken: false,
        });
      }
      cursor = o.a + o.w;
    }
    part(cursor, len, 0, h);
  };

  const addLamp = (
    x: number,
    y: number,
    z: number,
    opts: { color?: number; intensity?: number; range?: number; mains?: boolean; castShadow?: boolean } = {}
  ): void => {
    const color = opts.color ?? 0xffb366;
    const intensity = opts.intensity ?? 18;
    const range = opts.range ?? 18;
    const mains = opts.mains !== false;
    const sim: LightSource = { x, y, z, range, intensity: intensity / 6, on: true, mains };
    lights.push(sim);

    const pt = new THREE.PointLight(color, intensity, range, 1.55);
    pt.position.set(x, y, z);
    pt.castShadow = !!opts.castShadow;
    group.add(pt);

    const bulbMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 3.2,
      roughness: 0.4,
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.52), bulbMat);
    bulb.position.set(x, y + 0.14, z);
    group.add(bulb);

    lightObjects.push({ sim, light: pt, bulb: bulbMat });
  };

  const placeProp = (
    name: string,
    x: number,
    z: number,
    yawDeg = 0,
    opts: { yOff?: number; scale?: number; col?: boolean | { w: number; d: number; h: number; cover?: boolean } } = {}
  ): THREE.Group => {
    const g = assets.clonePropSync(name, { scale: opts.scale ?? 1 });
    const gy = sampleValleyGroundY(x, z);
    g.position.set(x, gy + (opts.yOff ?? 0), z);
    g.rotation.y = (yawDeg * Math.PI) / 180;
    group.add(g);

    if (opts.col && typeof opts.col === 'object') {
      addCol(
        x - opts.col.w / 2,
        z - opts.col.d / 2,
        x + opts.col.w / 2,
        z + opts.col.d / 2,
        gy + opts.col.h,
        { y0: gy, cover: opts.col.cover }
      );
      if (opts.col.cover && opts.col.h >= 0.75 && opts.col.h <= 1.25 && opts.col.w >= 1.6) {
        const halfSpan = Math.max(opts.col.d * 0.5 + 0.75, 1.05);
        windows.push({
          id: `vault_${++winSeq}`,
          label: 'VAULT COVER',
          kind: 'vault',
          mid: { x, z },
          width: opts.col.w,
          sillY: gy + opts.col.h,
          sideA: { x, z: z - halfSpan },
          sideB: { x, z: z + halfSpan },
          broken: true,
        });
      }
    } else if (opts.col === true) {
      g.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(g);
      if (bb.max.y - gy > 0.35) {
        addCol(bb.min.x + 0.08, bb.min.z + 0.08, bb.max.x - 0.08, bb.max.z - 0.08, bb.max.y, {
          y0: gy,
          cover: bb.max.y - gy <= 1.85,
        });
      }
    }
    return g;
  };

  const addBeacon = (x: number, y: number, z: number, colorHex: number): THREE.Mesh => {
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.085, 0),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.72 })
    );
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  const addFencePanel = (
    id: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    weak: boolean
  ): void => {
    const ver = Math.abs(x1 - x0) < 0.01;
    const len = ver ? Math.abs(z1 - z0) : Math.abs(x1 - x0);
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const H = 2.75;
    if (weak) {
      const panelGrp = new THREE.Group();
      const fg = new GeoBatch();
      const s = 0.34;
      fg.quad([0, 0, 0], [len, 0, 0], [len, H, 0], [0, H, 0], [0, 0, 1], [
        [0, 0],
        [len / s, 0],
        [len / s, H / s],
        [0, H / s],
      ]);
      const fm = fg.toMesh(fenceMat, false, true);
      if (fm) panelGrp.add(fm);
      const rg = new GeoBatch();
      for (const tx of [0, len / 2, len]) rg.box(tx - 0.04, 0, -0.04, tx + 0.04, H + 0.08, 0.04, 1);
      for (const ty of [0.1, H]) rg.box(0, ty - 0.04, -0.04, len, ty + 0.04, 0.04, 1);
      const rm = rg.toMesh(rustMat, true, true);
      if (rm) panelGrp.add(rm);

      panelGrp.position.set(Math.min(x0, x1), 0, Math.min(z0, z1));
      if (ver) panelGrp.rotation.y = -Math.PI / 2;
      group.add(panelGrp);
      doorMeshes.set(id, panelGrp);

      const box = addCol(
        ver ? mx - 0.1 : Math.min(x0, x1),
        ver ? Math.min(z0, z1) : mz - 0.1,
        ver ? mx + 0.1 : Math.max(x0, x1),
        ver ? Math.max(z0, z1) : mz + 0.1,
        H,
        { see: true, id, tag: `door:${id}` }
      );
      doors.push({
        id,
        x0: box.x0,
        z0: box.z0,
        x1: box.x1,
        z1: box.z1,
        mid: { x: mx, z: mz },
        kind: 'wire',
        open: false,
        broken: false,
        hp: 2,
        maxHp: 2,
        box,
      });
    } else {
      const s = 0.34;
      if (ver) {
        const za = Math.min(z0, z1);
        const zb = Math.max(z0, z1);
        B('fence').quad([x0, 0, za], [x0, 0, zb], [x0, H, zb], [x0, H, za], [1, 0, 0], [
          [0, 0],
          [len / s, 0],
          [len / s, H / s],
          [0, H / s],
        ]);
        const posts = Math.max(1, Math.round(len / 3));
        for (let i = 0; i <= posts; i++) {
          const z = za + (len * i) / posts;
          B('steel').box(x0 - 0.04, 0, z - 0.04, x0 + 0.04, H + 0.25, z + 0.04, 1);
        }
        B('steel').box(x0 - 0.03, H, za, x0 + 0.03, H + 0.05, zb, 1);
        addCol(x0 - 0.1, za, x0 + 0.1, zb, H, { see: true });
      } else {
        const xa = Math.min(x0, x1);
        const xb = Math.max(x0, x1);
        B('fence').quad([xa, 0, z0], [xb, 0, z0], [xb, H, z0], [xa, H, z0], [0, 0, 1], [
          [0, 0],
          [len / s, 0],
          [len / s, H / s],
          [0, H / s],
        ]);
        const posts = Math.max(1, Math.round(len / 3));
        for (let i = 0; i <= posts; i++) {
          const x = xa + (len * i) / posts;
          B('steel').box(x - 0.04, 0, z0 - 0.04, x + 0.04, H + 0.25, z0 + 0.04, 1);
        }
        B('steel').box(xa, H, z0 - 0.03, xb, H + 0.05, z0 + 0.03, 1);
        addCol(xa, z0 - 0.1, xb, z0 + 0.1, H, { see: true });
      }
    }
  };

  // =====================================================================
  // 1. Sculpted Valley Terrain + Asphalt Yard + Winding Haven Road
  // =====================================================================
  const NX = 76;
  const NZ = 80;
  const tPos: number[] = [];
  const tNrm: number[] = [];
  const tUv: number[] = [];
  const tIdx: number[] = [];
  const minX = -62;
  const maxX = 62;
  const minZ = -44;
  const maxZ = 82;
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = minX + ((maxX - minX) * i) / NX;
      const z = minZ + ((maxZ - minZ) * j) / NZ;
      let y = sampleValleyGroundY(x, z);
      // Tuck terrain slightly under concrete yard so asphalt sits clean
      if (x > YARD.x0 && x < YARD.x1 && z > YARD.z0 && z < YARD.z1) y -= 0.12;
      const hx = sampleValleyGroundY(x + 1, z) - sampleValleyGroundY(x - 1, z);
      const hz = sampleValleyGroundY(x, z + 1) - sampleValleyGroundY(x, z - 1);
      const nl = Math.hypot(-hx, 2, -hz) || 1;
      tPos.push(x, y, z);
      tNrm.push(-hx / nl, 2 / nl, -hz / nl);
      tUv.push(x / 4.2, z / 4.2);
    }
  }
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const k = j * (NX + 1) + i;
      tIdx.push(k, k + NX + 1, k + 1, k + 1, k + NX + 1, k + NX + 2);
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  terrainGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNrm, 3));
  terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  terrainGeo.setIndex(tIdx);
  ensureUv1(terrainGeo);
  const terrain = new THREE.Mesh(terrainGeo, surf('brown_mud_leaves_01'));
  terrain.receiveShadow = true;
  group.add(terrain);

  // Compound asphalt apron
  const yardGeo = new THREE.PlaneGeometry(YARD.x1 - YARD.x0, YARD.z1 - YARD.z0, 1, 1);
  yardGeo.rotateX(-Math.PI / 2);
  const yardUv = yardGeo.getAttribute('uv');
  for (let k = 0; k < yardUv.count; k++) {
    yardUv.setXY(k, yardUv.getX(k) * 10, yardUv.getY(k) * 7);
  }
  ensureUv1(yardGeo);
  const yard = new THREE.Mesh(yardGeo, surf('asphalt_04'));
  yard.position.set((YARD.x0 + YARD.x1) / 2, 0.01, (YARD.z0 + YARD.z1) / 2);
  yard.receiveShadow = true;
  group.add(yard);

  // Winding Haven Road from z=14 to z=68
  const rSegs = 56;
  const rPos: number[] = [];
  const rNrm: number[] = [];
  const rUv: number[] = [];
  const rIdx: number[] = [];
  const halfW = 3.1;
  for (let i = 0; i <= rSegs; i++) {
    const z = 14 + (54 * i) / rSegs;
    const cx = roadCenterX(z);
    for (let s = -1; s <= 1; s++) {
      const px = cx + s * halfW;
      const py = sampleValleyGroundY(px, z) + (s === 0 ? 0.055 : 0.025);
      rPos.push(px, py, z);
      rNrm.push(0, 1, 0);
      rUv.push((s + 1) * 0.85, z / 4.0);
    }
    if (i > 0) {
      const k = i * 3;
      rIdx.push(k - 3, k, k - 2, k - 2, k, k + 1, k - 2, k + 1, k - 1, k - 1, k + 1, k + 2);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(rNrm, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
  roadGeo.setIndex(rIdx);
  ensureUv1(roadGeo);
  const road = new THREE.Mesh(roadGeo, surf('asphalt_04'));
  road.receiveShadow = true;
  group.add(road);

  // =====================================================================
  // 2. Zone 1 — Ridge Campfire Staging (z = +54..+64)
  // =====================================================================
  const fireX = 3.4;
  const fireZ = 56.2;
  const fireY = sampleValleyGroundY(fireX, fireZ);
  placeProp('stone_fire_pit', fireX, fireZ, 12, { scale: 1.05, col: false });
  const campfireLight = new THREE.PointLight(0xff8c36, 20, 14, 1.5);
  campfireLight.position.set(fireX, fireY + 0.85, fireZ);
  group.add(campfireLight);
  lights.push({ x: fireX, y: fireY + 0.85, z: fireZ, range: 14, intensity: 3.0, on: true, mains: false });

  const campfireFlames: THREE.Mesh[] = [];
  const fCanvas = document.createElement('canvas');
  fCanvas.width = fCanvas.height = 64;
  const fctx = fCanvas.getContext('2d')!;
  const fg = fctx.createRadialGradient(32, 42, 4, 32, 34, 30);
  fg.addColorStop(0.0, 'rgba(255,244,195,1)');
  fg.addColorStop(0.35, 'rgba(255,148,42,0.85)');
  fg.addColorStop(0.75, 'rgba(210,60,12,0.32)');
  fg.addColorStop(1.0, 'rgba(0,0,0,0)');
  fctx.fillStyle = fg;
  fctx.fillRect(0, 0, 64, 64);
  const fTex = new THREE.CanvasTexture(fCanvas);
  fTex.colorSpace = THREE.SRGBColorSpace;
  const fMat = new THREE.MeshBasicMaterial({
    map: fTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.85 - i * 0.14, 0.95 - i * 0.12), fMat);
    f.position.set(fireX + (i - 1) * 0.08, fireY + 0.48, fireZ);
    f.rotation.y = (i * Math.PI) / 3;
    group.add(f);
    campfireFlames.push(f);
  }

  placeProp('covered_car', 11.4, 58.6, 155, { scale: 1.05, col: true });
  placeProp('wooden_military_crate', 0.5, 57.5, 24, { scale: 1.0, col: true });
  placeProp('ammo_box', 0.5, 57.5, 36, { yOff: 0.52, scale: 1.05, col: false });
  const campRadio = placeProp('vintage_radio_transceiver', 0.9, 57.1, 140, { yOff: 0.52, scale: 1.0, col: false });
  gear.push({
    id: 'camp_station',
    kind: 'camp_station',
    label: 'PACK & GEAR',
    pos: { x: 0.7, z: 57.2 },
    y: fireY + 0.65,
    used: false,
    mesh: campRadio,
    beacon: addBeacon(0.7, fireY + 1.25, 57.2, 0xe4dccb),
  });
  placeProp('metal_jerrycan_green', 2.1, 58.2, 42, { scale: 1.0, col: false });

  // =====================================================================
  // 3. Zone 2 — Highway Roadblock (z = +24..+38)
  // =====================================================================
  const rbX = roadCenterX(30);
  // Concrete barriers positioned for Auto Cover-Lean flanking right down the road!
  placeProp('concrete_road_barrier_02', rbX - 2.3, 33.4, 8, { scale: 1.15, col: { w: 2.3, d: 0.8, h: 1.12, cover: true } });
  placeProp('concrete_road_barrier_02', rbX + 2.5, 31.2, -10, { scale: 1.15, col: { w: 2.3, d: 0.8, h: 1.12, cover: true } });
  placeProp('concrete_road_barrier_02', rbX - 1.6, 26.8, 0, { scale: 1.15, col: { w: 2.3, d: 0.8, h: 1.12, cover: true } });
  placeProp('concrete_road_barrier_02', rbX + 3.2, 23.8, 12, { scale: 1.15, col: { w: 2.3, d: 0.8, h: 1.12, cover: true } });

  // Sabotageable Car Alarm right off the west shoulder!
  const carAlarmMesh = placeProp('covered_car', rbX - 6.8, 30.8, 18, { scale: 1.05, col: true });
  gear.push({
    id: 'car_alarm',
    kind: 'car_alarm',
    label: 'CAR ALARM',
    pos: { x: rbX - 6.8, z: 30.8 },
    y: sampleValleyGroundY(rbX - 6.8, 30.8) + 0.9,
    used: false,
    mesh: carAlarmMesh,
    beacon: addBeacon(rbX - 6.8, sampleValleyGroundY(rbX - 6.8, 30.8) + 1.95, 30.8, 0xe2762b),
  });

  // Guard booth on West side of Roadblock with interior ammo box
  const bx0 = rbX - 10.6;
  const bx1 = rbX - 5.2;
  const bz0 = 18.6;
  const bz1 = 23.2;
  addWall(bx0, bz0, bx1, bz0, 2.85, 'concrete_wall_004', 'damaged_plaster', [{ a: 1.8, w: 1.8, h: 1.85, sill: 0.98 }]);
  addWall(bx0, bz1, bx1, bz1, 2.85, 'damaged_plaster', 'concrete_wall_004', [{ a: 1.6, w: 2.0, h: 1.85, sill: 0.98 }]);
  addWall(bx0, bz0, bx0, bz1, 2.85, 'concrete_wall_004', 'damaged_plaster', []);
  addWall(bx1, bz0, bx1, bz1, 2.85, 'damaged_plaster', 'concrete_wall_004', [{ a: 1.7, w: 1.25, h: 2.25 }]);
  B('concrete_floor_worn_001').box(bx0, -0.1, bz0, bx1, 0.04, bz1, 2.5);
  B('concrete_wall_007').box(bx0 - 0.3, 2.85, bz0 - 0.3, bx1 + 0.3, 3.08, bz1 + 0.3, 3);
  rooms.push({ id: 'booth', x0: bx0, x1: bx1, z0: bz0, z1: bz1, roofY: 2.85 });
  addLamp((bx0 + bx1) / 2, 2.55, (bz0 + bz1) / 2, { color: 0x9fe0b0, intensity: 9, range: 9, mains: true });

  placeProp('Barrel_01', bx0 - 0.9, bz0 + 1.2, 20, { scale: 1.0, col: { w: 0.7, d: 0.7, h: 0.95, cover: true } });
  placeProp('propane_tank', bx1 + 0.85, bz1 - 0.7, 0, { scale: 1.05, col: false });
  placeProp('metal_office_desk', bx0 + 1.5, bz0 + 1.1, 0, { scale: 1.0, col: false });
  const rbAmmo = placeProp('ammo_box', bx0 + 1.5, bz0 + 1.1, 25, { yOff: 0.78, scale: 1.15, col: false });
  gear.push({
    id: 'roadblock_ammo',
    kind: 'ammo',
    label: '+3 ROUNDS',
    pos: { x: bx0 + 1.5, z: bz0 + 1.1 },
    y: 0.95,
    used: false,
    mesh: rbAmmo,
    beacon: addBeacon(bx0 + 1.5, 1.35, bz0 + 1.1, 0xe4dccb),
  });

  // Rust shipping container on East side of road matching road.jpg composition
  const contX = rbX + 8.6;
  const contZ = 21.6;
  B('green_metal_rust').box(contX - 1.4, 0.08, contZ - 3.2, contX + 1.4, 2.65, contZ + 3.2, 2.4);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      B('steel').box(contX + sx * 1.4 - 0.08, 0, contZ + sz * 3.2 - 0.08, contX + sx * 1.4 + 0.08, 2.7, contZ + sz * 3.2 + 0.08, 1);
    }
  }
  for (let rz = -2.6; rz <= 2.6; rz += 0.52) {
    for (const sx of [-1, 1]) {
      B('green_metal_rust').box(contX + sx * 1.4 - 0.04, 0.16, contZ + rz - 0.08, contX + sx * 1.4 + 0.04, 2.56, contZ + rz + 0.08, 2.4);
    }
  }
  addCol(contX - 1.4, contZ - 3.2, contX + 1.4, contZ + 3.2, 2.65);

  // =====================================================================
  // 4. Zone 3 — West Culvert & Generator Yard
  // =====================================================================
  const culvertEntry: V2 = { x: -21, z: 16.4 };
  const culvertExit: V2 = { x: -21, z: 11.4 };
  B('concrete_wall_007').box(-22.2, 0, 14.0, -21.75, 1.65, 16.0, 2);
  B('concrete_wall_007').box(-20.25, 0, 14.0, -19.8, 1.65, 16.0, 2);
  B('concrete_wall_007').box(-22.2, 1.35, 14.0, -19.8, 1.75, 16.0, 2);
  B('black').box(-21.75, 0, 14.05, -20.25, 1.35, 14.3, 1);
  for (let i = -3; i <= 3; i++) {
    B('steel').box(-21 + i * 0.2 - 0.018, 0, 15.85, -21 + i * 0.2 + 0.018, 1.35, 15.9, 1);
  }
  placeProp('wooden_crate_01', -24.2, 18.8, 22, { scale: 1.0, col: { w: 1.2, d: 1.2, h: 1.1, cover: true } });

  const genX = -18.5;
  const genZ = 4.2;
  const genMesh = placeProp('portable_generator', genX, genZ, 90, { scale: 1.1, col: { w: 1.6, d: 1.0, h: 1.15, cover: true } });
  placeProp('power_box_01', genX - 1.5, genZ - 1.2, 0, { scale: 1.1, col: false });
  gear.push({
    id: 'generator',
    kind: 'generator',
    label: 'CUT POWER',
    pos: { x: genX, z: genZ },
    y: 0.9,
    used: false,
    mesh: genMesh,
    beacon: addBeacon(genX, 1.85, genZ, 0x8dbbdc),
  });

  // =====================================================================
  // 5. Zone 4 — Haven Checkpoint Compound
  // =====================================================================
  // Perimeter wire fence with 2 destructible weak panels (West & East) and Main Gate at x=GATE_X
  addFencePanel('n_west', YARD.x0, YARD.z0, -8, YARD.z0, false);
  addFencePanel('n_east', -8, YARD.z0, YARD.x1, YARD.z0, false);
  addFencePanel('w_north', YARD.x0, YARD.z0, YARD.x0, 2, false);
  addFencePanel('weak_west', YARD.x0, 2, YARD.x0, 6.2, true);
  addFencePanel('w_south', YARD.x0, 6.2, YARD.x0, YARD.z1, false);
  addFencePanel('e_north', YARD.x1, YARD.z0, YARD.x1, -2, false);
  addFencePanel('weak_east', YARD.x1, -2, YARD.x1, 2.2, true);
  addFencePanel('e_south', YARD.x1, 2.2, YARD.x1, YARD.z1, false);
  addFencePanel('s_west', YARD.x0, YARD.z1, GATE_X - 3.2, YARD.z1, false);
  addFencePanel('s_east', GATE_X + 3.2, YARD.z1, YARD.x1, YARD.z1, false);

  // Heavy concrete gate pillars + warm gate floodlights (matching road.jpg)
  for (const px of [GATE_X - 3.4, GATE_X + 3.4]) {
    B('concrete_wall_007').box(px - 0.35, 0, YARD.z1 - 0.35, px + 0.35, 3.3, YARD.z1 + 0.35, 2.4);
    addCol(px - 0.35, YARD.z1 - 0.35, px + 0.35, YARD.z1 + 0.35, 3.3);
  }
  B('concrete_wall_007').box(GATE_X - 3.7, 3.1, YARD.z1 - 0.45, GATE_X + 3.7, 3.65, YARD.z1 + 0.45, 3);
  addLamp(GATE_X - 1.5, 2.95, YARD.z1 - 0.5, { color: 0xffb86a, intensity: 22, range: 18, mains: true, castShadow: true });
  addLamp(GATE_X + 1.5, 2.95, YARD.z1 + 0.6, { color: 0xffb86a, intensity: 18, range: 16, mains: true });

  // Destructible iron main gate
  const gateGroup = new THREE.Group();
  const gateGeo = new GeoBatch();
  const gw = 5.9;
  for (let t = 0; t <= gw; t += 0.24) {
    gateGeo.box(t - 0.025, 0.06, -0.025, t + 0.025, 2.8, 0.025, 1);
  }
  for (const gy of [0.15, 1.45, 2.75]) {
    gateGeo.box(0, gy - 0.04, -0.04, gw, gy + 0.04, 0.04, 1);
  }
  const gMesh = gateGeo.toMesh(rustMat, true, true);
  if (gMesh) gateGroup.add(gMesh);
  gateGroup.position.set(GATE_X - gw / 2, 0, YARD.z1);
  group.add(gateGroup);
  doorMeshes.set('main_gate', gateGroup);
  const gateBox = addCol(GATE_X - gw / 2, YARD.z1 - 0.12, GATE_X + gw / 2, YARD.z1 + 0.12, 2.85, {
    see: true,
    id: 'main_gate',
    tag: 'door:main_gate',
  });
  doors.push({
    id: 'main_gate',
    x0: gateBox.x0,
    z0: gateBox.z0,
    x1: gateBox.x1,
    z1: gateBox.z1,
    mid: { x: GATE_X, z: YARD.z1 },
    kind: 'gate',
    open: false,
    broken: false,
    hp: 3,
    maxHp: 3,
    box: gateBox,
  });

  // Steel Watchtower (x=0, z=-4, platform y=4.6m) + sweeping searchlight
  const tx = 2;
  const tz = -3;
  const tw = 1.65;
  const tH = 4.6;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      B('steel').box(tx + sx * tw - 0.09, 0, tz + sz * tw - 0.09, tx + sx * tw + 0.09, tH + 2.4, tz + sz * tw + 0.09, 1);
      addCol(tx + sx * tw - 0.14, tz + sz * tw - 0.14, tx + sx * tw + 0.14, tz + sz * tw + 0.14, 4.0);
    }
  }
  for (const ly of [1.5, 3.1]) {
    for (const s of [-1, 1]) {
      B('steel').box(tx - tw, ly - 0.05, tz + s * tw - 0.05, tx + tw, ly + 0.05, tz + s * tw + 0.05, 1);
      B('steel').box(tx + s * tw - 0.05, ly - 0.05, tz - tw, tx + s * tw + 0.05, ly + 0.05, tz + tw, 1);
    }
  }
  B('rusty_metal_02').box(tx - 2.0, tH - 0.16, tz - 2.0, tx + 2.0, tH, tz + 2.0, 2);
  for (const s of [-1, 1]) {
    B('corrugated_iron_03').box(tx - 1.95, tH, tz + s * 1.95 - 0.04, tx + 1.95, tH + 1.05, tz + s * 1.95 + 0.04, 2);
    B('corrugated_iron_03').box(tx + s * 1.95 - 0.04, tH, tz - 1.95, tx + s * 1.95 + 0.04, tH + 1.05, tz + 1.95, 2);
  }
  B('corrugated_iron_03').box(tx - 2.25, tH + 2.45, tz - 2.25, tx + 2.25, tH + 2.6, tz + 2.25, 2);
  placeProp('portable_searchlight', tx + 0.9, tz + 1.3, 0, { yOff: tH, scale: 1.0, col: false });

  const searchlight = new THREE.SpotLight(0xdcebff, 42, 48, 0.28, 0.45, 1.15);
  searchlight.position.set(tx, tH + 1.5, tz + 1.4);
  const searchlightTarget = new THREE.Object3D();
  searchlightTarget.position.set(GATE_X, 0, 24);
  group.add(searchlight, searchlightTarget);
  searchlight.target = searchlightTarget;

  // Shipping Containers & Cover inside compound
  B('green_metal_rust').box(13.5, 0, 4.2, 16.0, 2.6, 10.4, 2.4);
  addCol(13.5, 4.2, 16.0, 10.4, 2.6);
  B('rusty_metal_02').box(-9.2, 0, 4.0, -3.0, 2.6, 6.5, 2.4);
  addCol(-9.2, 4.0, -3.0, 6.5, 2.6);

  placeProp('concrete_road_barrier_02', 4.5, 7.6, 6, { scale: 1.15, col: { w: 2.3, d: 0.8, h: 1.12, cover: true } });
  placeProp('concrete_road_barrier_02', 10.2, 2.2, -25, { scale: 1.15, col: { w: 2.3, d: 0.8, h: 1.12, cover: true } });
  placeProp('wooden_military_crate', -4.5, 1.8, 12, { scale: 1.1, col: { w: 1.4, d: 0.9, h: 0.85, cover: true } });
  placeProp('Barrel_02', 11.4, -3.2, 0, { scale: 1.0, col: { w: 0.7, d: 0.7, h: 0.95, cover: true } });
  placeProp('propane_tank', 12.1, -3.6, 40, { scale: 1.05, col: false });
  placeProp('old_military_crate', 17.5, -6.5, 14, { scale: 1.1, col: { w: 1.4, d: 0.9, h: 0.9, cover: true } });
  placeProp('trashbag', 18.8, -5.2, 0, { scale: 1.0, col: false });

  // Alarm Box (East wall of courtyard)
  const alarmX = 16.6;
  const alarmZ = 5.4;
  const alarmMesh = placeProp('utility_box_01', alarmX, alarmZ, -90, { scale: 1.1, col: false });
  gear.push({
    id: 'alarm',
    kind: 'alarm',
    label: 'MUTE ALARM',
    pos: { x: alarmX, z: alarmZ },
    y: 1.1,
    used: false,
    mesh: alarmMesh,
    beacon: addBeacon(alarmX, 2.0, alarmZ, 0x8dbbdc),
  });

  // Feral Cage on East Compound Side
  const cx0 = 18.5;
  const cx1 = 23.2;
  const cz0 = -16.8;
  const cz1 = -12.2;
  for (let bx = cx0; bx <= cx1; bx += 0.25) {
    B('steel').box(bx - 0.015, 0, cz1 - 0.015, bx + 0.015, 2.5, cz1 + 0.015, 1);
  }
  addWall(cx0, cz0, cx1, cz0, 2.6, 'concrete_wall_007', 'concrete_wall_004');
  addWall(cx0, cz0, cx0, cz1, 2.6, 'concrete_wall_007', 'concrete_wall_004');
  addWall(cx1, cz0, cx1, cz1, 2.6, 'concrete_wall_007', 'concrete_wall_004');
  addCol(cx0, cz1 - 0.1, cx1, cz1 + 0.1, 2.5, { see: true });
  gear.push({
    id: 'cage',
    kind: 'cage',
    label: 'OPEN CAGE',
    pos: { x: (cx0 + cx1) / 2, z: cz1 + 0.7 },
    y: 1.0,
    used: false,
    beacon: addBeacon((cx0 + cx1) / 2, 1.9, cz1 + 0.2, 0xe2762b),
  });

  // Command Barracks Building (properly roofed -> blocks Watchtower LOS!)
  const rx0 = -22;
  const rx1 = -8;
  const rz0 = -18;
  const rz1 = -6;
  addWall(rx0, rz0, rx1, rz0, 3.6, 'concrete_wall_007', 'damaged_plaster', [{ a: 5.2, w: 2.2, h: 1.9, sill: 0.95 }]);
  addWall(rx0, rz1, rx1, rz1, 3.6, 'damaged_plaster', 'concrete_wall_007', [
    { a: 2.8, w: 1.6, h: 2.3 },
    { a: 8.6, w: 2.2, h: 1.9, sill: 0.95 },
  ]);
  addWall(rx0, rz0, rx0, rz1, 3.6, 'concrete_wall_007', 'damaged_plaster', [{ a: 4.8, w: 1.5, h: 2.3 }]);
  addWall(rx1, rz0, rx1, rz1, 3.6, 'damaged_plaster', 'concrete_wall_007', [{ a: 4.4, w: 1.6, h: 2.3 }]);
  B('concrete_floor_worn_001').box(rx0, -0.08, rz0, rx1, 0.04, rz1, 2.8);
  B('concrete_wall_004').box(rx0 - 0.35, 3.6, rz0 - 0.35, rx1 + 0.35, 3.88, rz1 + 0.35, 3);
  rooms.push({ id: 'barracks', x0: rx0, x1: rx1, z0: rz0, z1: rz1, roofY: 3.6 });

  addLamp((rx0 + rx1) / 2, 3.25, (rz0 + rz1) / 2, { color: 0xffd5a0, intensity: 16, range: 14, mains: true });
  addLamp(-10, 3.2, -3.6, { color: 0xffb36b, intensity: 16, range: 15, mains: true });
  addLamp(16, 3.2, -8.5, { color: 0xffb36b, intensity: 14, range: 14, mains: true });

  placeProp('metal_office_desk', -15, -14.8, 0, { scale: 1.05, col: { w: 1.8, d: 0.85, h: 0.82, cover: true } });
  placeProp('classic_laptop', -15.4, -14.8, 12, { yOff: 0.78, scale: 1.0, col: false });
  const radioMesh = placeProp('vintage_radio_transceiver', -14.4, -14.8, -10, { yOff: 0.78, scale: 1.15, col: false });
  gear.push({
    id: 'command_radio',
    kind: 'radio',
    label: 'CAPTURE RADIO',
    pos: { x: -14.4, z: -14.5 },
    y: 1.05,
    used: false,
    mesh: radioMesh,
    beacon: addBeacon(-14.4, 1.85, -14.5, 0xe2762b),
  });

  // Armory pickup: Bolt Action Rifle 7.62 inside barracks
  const rifleMesh = placeProp('bolt_action_rifle_7_62', -10.5, -15.4, 90, { yOff: 0.75, scale: 1.0, col: false });
  placeProp('wooden_crate_02', -10.5, -15.4, 0, { scale: 1.05, col: false });
  gear.push({
    id: 'rifle_pickup',
    kind: 'rifle_pickup',
    label: 'TAKE RIFLE (4)',
    pos: { x: -10.5, z: -15.4 },
    y: 0.85,
    used: false,
    mesh: rifleMesh,
    beacon: addBeacon(-10.5, 1.55, -15.4, 0xe4dccb),
  });

  // Flush all batched static architectural geometry
  for (const [k, b] of batches.entries()) {
    const m = b.toMesh(batchMat[k], k !== 'fence', true);
    if (m) group.add(m);
  }

  // =====================================================================
  // 6. Natural Valley Framing: Boulders, Dead Trees, Shrubs & Spruce Forest
  // =====================================================================
  const spruceMat = makeSpruceMaterial();
  const bushMat = makeBushMaterial();
  const treeBatch = new GeoBatch();
  const bushBatch = new GeoBatch();

  const addSpruce = (x: number, z: number, h: number, rot: number) => {
    const y = sampleValleyGroundY(x, z) - 0.35;
    const w = h * 0.25;
    for (let i = 0; i < 3; i++) {
      const a = rot + (i * Math.PI) / 3;
      const dx = Math.cos(a) * w;
      const dz = Math.sin(a) * w;
      const nx = -Math.sin(a);
      const nz = Math.cos(a);
      treeBatch.quad(
        [x - dx, y, z - dz],
        [x + dx, y, z + dz],
        [x + dx, y + h, z + dz],
        [x - dx, y + h, z - dz],
        [nx, 0.3, nz],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]
      );
    }
  };

  const addBush = (x: number, z: number, size: number, rot: number) => {
    const y = sampleValleyGroundY(x, z) - 0.1;
    const r = size * 0.65;
    for (let i = 0; i < 3; i++) {
      const a = rot + (i * Math.PI) / 3;
      const dx = Math.cos(a) * r;
      const dz = Math.sin(a) * r;
      bushBatch.quad(
        [x - dx, y, z - dz],
        [x + dx, y, z + dz],
        [x + dx, y + size, z + dz],
        [x - dx, y + size, z - dz],
        [0, 1, 0],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]
      );
    }
  };

  for (let i = 0, count = 0; i < 900 && count < 220; i++) {
    const x = -54 + rnd() * 108;
    const z = -38 + rnd() * 112;
    const inYard = x > YARD.x0 - 4 && x < YARD.x1 + 4 && z > YARD.z0 - 4 && z < 18;
    const onRoad = z >= 12 && Math.abs(x - roadCenterX(z)) < 9.5;
    const nearCamp = Math.hypot(x - fireX, z - fireZ) < 10;
    const nearCulvert = Math.hypot(x - -21, z - 16) < 7;
    if (inYard || onRoad || nearCamp || nearCulvert) continue;
    addSpruce(x, z, 8.5 + rnd() * 7.5, rnd() * Math.PI);
    count++;
  }

  for (let i = 0, count = 0; i < 240 && count < 68; i++) {
    const x = -40 + rnd() * 80;
    const z = 15 + rnd() * 52;
    if (Math.abs(x - roadCenterX(z)) < 5.6 || Math.hypot(x - fireX, z - fireZ) < 6) continue;
    if (Math.abs(x - (rbX - 7.9)) < 6.8 && Math.abs(z - 21) < 6.2) continue;
    if (Math.abs(x - contX) < 3.6 && Math.abs(z - contZ) < 5.0) continue;
    if (Math.abs(x - (rbX - 6.8)) < 3.5 && Math.abs(z - 30.8) < 3.5) continue;
    addBush(x, z, 1.35 + rnd() * 0.9, rnd() * Math.PI);
    count++;
  }

  const treeMesh = treeBatch.toMesh(spruceMat, false, true);
  if (treeMesh) group.add(treeMesh);
  const bushMesh = bushBatch.toMesh(bushMat, false, true);
  if (bushMesh) group.add(bushMesh);

  // Sculptural boulders lining the valley slopes & shoulders
  for (let i = 0; i < 26; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (16 + rnd() * 20);
    const z = -10 + rnd() * 74;
    if (x > YARD.x0 - 2 && x < YARD.x1 + 2 && z > YARD.z0 - 2 && z < YARD.z1 + 2) continue;
    placeProp(i % 3 === 0 ? 'rock_09' : 'rock_07', x, z, rnd() * 360, {
      scale: i % 3 === 0 ? 11 + rnd() * 8 : 5.5 + rnd() * 4,
      yOff: -0.25,
      col: false,
    });
  }
  placeProp('dead_tree_trunk', -13, 39, 32, { scale: 1.1, col: false });
  placeProp('dead_tree_trunk', 17, 36, 118, { scale: 1.05, col: false });

  // =====================================================================
  // 7. Interlocking Guard Garrison (8 Guards across 3 tactical layers)
  // =====================================================================
  const guardDefs: GuardDef[] = [
    // Roadblock pair (designed for Sync Takedown OR Cover-Lean headshot OR Car Alarm pull!)
    {
      id: 'rb_1',
      name: 'ROADBLOCK 1',
      role: 'guard',
      zone: 'roadblock',
      route: [
        { x: rbX - 0.8, z: 29.0 },
        { x: rbX + 3.0, z: 28.0 },
      ],
      yawRad: 0.1,
    },
    {
      id: 'rb_2',
      name: 'ROADBLOCK 2',
      role: 'guard',
      zone: 'roadblock',
      route: [{ x: rbX - 3.6, z: 21.8 }],
      yawRad: 0.4,
    },
    // Compound Gate pair (facing down Haven Road)
    {
      id: 'gate_w',
      name: 'GATE WEST',
      role: 'guard',
      zone: 'compound',
      route: [{ x: GATE_X - 2.2, z: 10.6 }],
      yawRad: 0,
    },
    {
      id: 'gate_e',
      name: 'GATE EAST',
      role: 'guard',
      zone: 'compound',
      route: [{ x: GATE_X + 2.4, z: 10.4 }],
      yawRad: 0,
    },
    // Elevated Watchtower Overwatch (cannot see inside roofed barracks!)
    {
      id: 'tower_1',
      name: 'WATCHTOWER',
      role: 'tower',
      zone: 'compound',
      route: [{ x: tx, z: tz }],
      y: tH,
      yawRad: 0,
    },
    // Courtyard Patrol
    {
      id: 'yard_1',
      name: 'PATROL',
      role: 'guard',
      zone: 'compound',
      route: [
        { x: 10.0, z: -2.0 },
        { x: -3.5, z: -2.0 },
        { x: -3.5, z: 7.5 },
      ],
      yawRad: Math.PI / 2,
    },
    // Armored Heavy guarding Generator / West approach
    {
      id: 'heavy_1',
      name: 'HEAVY',
      role: 'heavy',
      zone: 'compound',
      route: [
        { x: -13.2, z: 2.0 },
        { x: -13.2, z: -3.0 },
      ],
      yawRad: Math.PI,
    },
    // Commander inside roofed Command Barracks
    {
      id: 'cmd_1',
      name: 'COMMANDER',
      role: 'commander',
      zone: 'barracks',
      route: [
        { x: -14.8, z: -12.0 },
        { x: -17.5, z: -10.5 },
      ],
      yawRad: 0,
    },
  ];

  return {
    zoneId: 'haven_road',
    zoneTitle: 'HAVEN ROADBLOCK',
    group,
    bounds: VALLEY_BOUNDS,
    boxes,
    doors,
    windows,
    rooms,
    lights,
    lightObjects,
    gear,
    guardDefs,
    doorMeshes,
    windowMeshes,
    campfireLight,
    campfireFlames,
    searchlight,
    searchlightTarget,
    culvertEntry,
    culvertExit,
    playerStart: { x: 4.5, z: 59.5 },
    playerStartYaw: Math.PI,
    titleCamPos: [3.6, 2.35, 61.5],
    titleCamLook: [5.5, 1.5, 14],
    mapOutlineRects: [
      { x0: YARD.x0, z0: YARD.z0, x1: YARD.x1, z1: YARD.z1, label: 'COMPOUND', fill: '#17191b' },
      { x0: rx0, z0: rz0, x1: rx1, z1: rz1, label: 'BARRACKS', fill: '#222428' },
      { x0: bx0, z0: bz0, x1: bx1, z1: bz1, label: 'BOOTH', fill: '#222428' },
    ],
    startCompanionsEnabled: true,
    getGroundY: sampleValleyGroundY,
    roadX: roadCenterX,
  };
}
