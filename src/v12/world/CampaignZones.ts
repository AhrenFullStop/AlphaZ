import * as THREE from 'three';
import { ensureUv1, type AssetLoader, type SurfaceId } from '../assets/AssetLoader';
import type { GuardDef } from '../sim/GuardAI';
import type { BoxCol, DoorSim, LightSource, RoomBound, V2, WindowPortal, WorldBounds } from '../sim/NavWorld';
import type { CampaignZoneId } from '../state/CampaignStore';
import {
  buildHavenValley,
  GeoBatch,
  makeBushMaterial,
  makeChainlinkMaterial,
  makeGlassMaterial,
  makeSpruceMaterial,
  type MapRectMeta,
  type ValleyData,
  type WorldGear,
} from './ValleyWorld';

function makeSeededRng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

interface BuildingSpec {
  id: string;
  label: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  h: number;
  extMat: string;
  intMat: string;
  roofMat?: string;
  lampColor?: number;
  north?: Array<{ a: number; w: number; h?: number; sill?: number }>;
  south?: Array<{ a: number; w: number; h?: number; sill?: number }>;
  west?: Array<{ a: number; w: number; h?: number; sill?: number }>;
  east?: Array<{ a: number; w: number; h?: number; sill?: number }>;
}

interface ZoneBlueprint {
  zoneId: CampaignZoneId;
  zoneTitle: string;
  seed: number;
  bounds: WorldBounds;
  yard: { x0: number; z0: number; x1: number; z1: number; label: string };
  groundSurface: SurfaceId;
  yardSurface: SurfaceId;
  playerStart: V2;
  playerStartYaw: number;
  titleCamPos: [number, number, number];
  titleCamLook: [number, number, number];
  campfirePos: V2;
  towerPos?: { x: number; z: number; h: number };
  culvertEntry: V2;
  culvertExit: V2;
  startCompanionsEnabled: boolean;
  buildings: BuildingSpec[];
  fences: Array<{ id: string; x0: number; z0: number; x1: number; z1: number; weak?: boolean }>;
  containers: Array<{ x0: number; z0: number; x1: number; z1: number; mat: 'green_metal_rust' | 'rusty_metal_02' }>;
  barriers: Array<{ x: number; z: number; yawDeg: number }>;
  props: Array<{ name: string; x: number; z: number; yawDeg?: number; scale?: number; yOff?: number; col?: boolean | { w: number; d: number; h: number; cover?: boolean } }>;
  extraLamps: Array<{ x: number; y: number; z: number; color?: number; intensity?: number; range?: number; mains?: boolean }>;
  gear: Array<Omit<WorldGear, 'used' | 'mesh' | 'beacon'> & { prop?: string; beaconColor?: number; propYaw?: number }>;
  guards: GuardDef[];
}

function buildFromBlueprint(bp: ZoneBlueprint, assets: AssetLoader): ValleyData {
  const group = new THREE.Group();
  group.name = `zone_${bp.zoneId}`;
  const boxes: BoxCol[] = [];
  const doors: DoorSim[] = [];
  const windows: WindowPortal[] = [];
  const rooms: RoomBound[] = [];
  const lights: LightSource[] = [];
  const lightObjects: ValleyData['lightObjects'] = [];
  const gear: WorldGear[] = [];
  const doorMeshes = new Map<string, THREE.Object3D>();
  const windowMeshes = new Map<string, THREE.Object3D>();
  const mapOutlineRects: MapRectMeta[] = [
    { x0: bp.yard.x0, z0: bp.yard.z0, x1: bp.yard.x1, z1: bp.yard.z1, label: bp.yard.label, fill: '#17191b' },
  ];
  const rnd = makeSeededRng(bp.seed);

  const surf = (id: SurfaceId): THREE.MeshStandardMaterial =>
    assets.getSurfaceSync(id) ?? new THREE.MeshStandardMaterial({ color: 0x555555 });

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a2d2f, roughness: 0.55, metalness: 0.72 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x6b2f1b, roughness: 0.78, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x101112, roughness: 0.95, metalness: 0.05 });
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

  const getGroundY = (_x: number, _z: number): number => 0;
  const roadX = (_z: number): number => 0;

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

  const addBeacon = (x: number, y: number, z: number, colorHex: number): THREE.Mesh => {
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78 })
    );
    m.position.set(x, y, z);
    group.add(m);
    return m;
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
        const winId = `${bp.zoneId}_win_${++winSeq}`;
        const midSpan = o.a + o.w * 0.5;
        const midX = ver ? x0 : x0 + midSpan;
        const midZ = ver ? z0 + midSpan : z0;
        const paneH = Math.max(0.5, topY - o.sill);
        if (ver) {
          B('steel').box(x0 - t * 0.65, o.sill - 0.03, z0 + o.a, x0 + t * 0.65, o.sill + 0.04, z0 + o.a + o.w, 1);
        } else {
          B('steel').box(x0 + o.a, o.sill - 0.03, z0 - t * 0.65, x0 + o.a + o.w, o.sill + 0.04, z0 + t * 0.65, 1);
        }
        const glassMesh = new THREE.Mesh(new THREE.PlaneGeometry(o.w - 0.06, paneH - 0.06), glassMat);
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

  const addFencePanel = (id: string, x0: number, z0: number, x1: number, z1: number, weak: boolean): void => {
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
        const posts = Math.max(1, Math.round(len / 3.2));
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
        const posts = Math.max(1, Math.round(len / 3.2));
        for (let i = 0; i <= posts; i++) {
          const x = xa + (len * i) / posts;
          B('steel').box(x - 0.04, 0, z0 - 0.04, x + 0.04, H + 0.25, z0 + 0.04, 1);
        }
        B('steel').box(xa, H, z0 - 0.03, xb, H + 0.05, z0 + 0.03, 1);
        addCol(xa, z0 - 0.1, xb, z0 + 0.1, H, { see: true });
      }
    }
  };

  const placeProp = (
    name: string,
    x: number,
    z: number,
    yawDeg = 0,
    opts: { yOff?: number; scale?: number; col?: boolean | { w: number; d: number; h: number; cover?: boolean } } = {}
  ): THREE.Group => {
    const g = assets.clonePropSync(name, { scale: opts.scale ?? 1 });
    g.position.set(x, opts.yOff ?? 0, z);
    g.rotation.y = (yawDeg * Math.PI) / 180;
    group.add(g);

    if (opts.col && typeof opts.col === 'object') {
      addCol(x - opts.col.w / 2, z - opts.col.d / 2, x + opts.col.w / 2, z + opts.col.d / 2, opts.col.h, {
        y0: 0,
        cover: opts.col.cover,
      });
      if (opts.col.cover && opts.col.h >= 0.75 && opts.col.h <= 1.25 && opts.col.w >= 1.5) {
        const halfSpan = Math.max(opts.col.d * 0.5 + 0.75, 1.05);
        windows.push({
          id: `${bp.zoneId}_vault_${++winSeq}`,
          label: 'VAULT COVER',
          kind: 'vault',
          mid: { x, z },
          width: opts.col.w,
          sillY: opts.col.h,
          sideA: { x, z: z - halfSpan },
          sideB: { x, z: z + halfSpan },
          broken: true,
        });
      }
    } else if (opts.col === true) {
      g.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(g);
      if (bb.max.y > 0.35) {
        addCol(bb.min.x + 0.08, bb.min.z + 0.08, bb.max.x - 0.08, bb.max.z - 0.08, bb.max.y, {
          y0: 0,
          cover: bb.max.y <= 1.85,
        });
      }
    }
    return g;
  };

  // Ground plane + yard apron
  const groundGeo = new THREE.PlaneGeometry(140, 140, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const gUv = groundGeo.getAttribute('uv');
  for (let k = 0; k < gUv.count; k++) gUv.setXY(k, gUv.getX(k) * 24, gUv.getY(k) * 24);
  ensureUv1(groundGeo);
  const ground = new THREE.Mesh(groundGeo, surf(bp.groundSurface));
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  group.add(ground);

  const yardGeo = new THREE.PlaneGeometry(bp.yard.x1 - bp.yard.x0, bp.yard.z1 - bp.yard.z0, 1, 1);
  yardGeo.rotateX(-Math.PI / 2);
  const yUv = yardGeo.getAttribute('uv');
  for (let k = 0; k < yUv.count; k++) yUv.setXY(k, yUv.getX(k) * 9, yUv.getY(k) * 8);
  ensureUv1(yardGeo);
  const yardMesh = new THREE.Mesh(yardGeo, surf(bp.yardSurface));
  yardMesh.position.set((bp.yard.x0 + bp.yard.x1) / 2, 0.01, (bp.yard.z0 + bp.yard.z1) / 2);
  yardMesh.receiveShadow = true;
  group.add(yardMesh);

  // Campfire / ember focal light (gives Noir selective orange pop!)
  const campfireLight = new THREE.PointLight(0xff7830, 16, 13, 1.5);
  campfireLight.position.set(bp.campfirePos.x, 0.85, bp.campfirePos.z);
  group.add(campfireLight);
  lights.push({ x: bp.campfirePos.x, y: 0.85, z: bp.campfirePos.z, range: 13, intensity: 2.5, on: true, mains: false });
  placeProp('Barrel_01', bp.campfirePos.x, bp.campfirePos.z, 0, { scale: 1.0, col: false });
  const campfireFlames: THREE.Mesh[] = [];
  const fMat = new THREE.MeshBasicMaterial({
    color: 0xff6e24,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (let i = 0; i < 2; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 5), fMat);
    f.position.set(bp.campfirePos.x + (i - 0.5) * 0.08, 1.15, bp.campfirePos.z);
    group.add(f);
    campfireFlames.push(f);
  }

  // Buildings with roofed rooms + climbable shatterable windows
  for (const b of bp.buildings) {
    addWall(b.x0, b.z0, b.x1, b.z0, b.h, b.extMat, b.intMat, b.north ?? []);
    addWall(b.x0, b.z1, b.x1, b.z1, b.h, b.intMat, b.extMat, b.south ?? []);
    addWall(b.x0, b.z0, b.x0, b.z1, b.h, b.extMat, b.intMat, b.west ?? []);
    addWall(b.x1, b.z0, b.x1, b.z1, b.h, b.intMat, b.extMat, b.east ?? []);
    B('concrete_floor_worn_001').box(b.x0, -0.06, b.z0, b.x1, 0.04, b.z1, 2.8);
    B(b.roofMat ?? 'concrete_wall_004').box(b.x0 - 0.3, b.h, b.z0 - 0.3, b.x1 + 0.3, b.h + 0.28, b.z1 + 0.3, 3);
    rooms.push({ id: b.id, x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, roofY: b.h });
    addLamp((b.x0 + b.x1) / 2, b.h - 0.35, (b.z0 + b.z1) / 2, {
      color: b.lampColor ?? 0xffcca0,
      intensity: 14,
      range: 13,
      mains: true,
    });
    mapOutlineRects.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, label: b.label, fill: '#24262b' });
  }

  // Fences & Containers
  for (const f of bp.fences) {
    addFencePanel(f.id, f.x0, f.z0, f.x1, f.z1, !!f.weak);
  }
  for (const c of bp.containers) {
    B(c.mat).box(c.x0, 0, c.z0, c.x1, 2.6, c.z1, 2.4);
    addCol(c.x0, c.z0, c.x1, c.z1, 2.6);
  }

  // Concrete barriers (auto cover-lean + vaultable!)
  for (const bar of bp.barriers) {
    placeProp('concrete_road_barrier_02', bar.x, bar.z, bar.yawDeg, {
      scale: 1.15,
      col: { w: 2.3, d: 0.8, h: 1.1, cover: true },
    });
  }

  // Props & Lamps
  for (const p of bp.props) {
    placeProp(p.name, p.x, p.z, p.yawDeg ?? 0, { scale: p.scale, yOff: p.yOff, col: p.col });
  }
  for (const l of bp.extraLamps) {
    addLamp(l.x, l.y, l.z, l);
  }

  // Watchtower & Searchlight
  const searchlight = new THREE.SpotLight(0xdcebff, 38, 46, 0.28, 0.45, 1.15);
  const searchlightTarget = new THREE.Object3D();
  if (bp.towerPos) {
    const { x: tx, z: tz, h: tH } = bp.towerPos;
    const tw = 1.6;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        B('steel').box(tx + sx * tw - 0.09, 0, tz + sz * tw - 0.09, tx + sx * tw + 0.09, tH + 2.3, tz + sz * tw + 0.09, 1);
        addCol(tx + sx * tw - 0.14, tz + sz * tw - 0.14, tx + sx * tw + 0.14, tz + sz * tw + 0.14, 3.8);
      }
    }
    B('rusty_metal_02').box(tx - 1.95, tH - 0.15, tz - 1.95, tx + 1.95, tH, tz + 1.95, 2);
    B('corrugated_iron_03').box(tx - 2.2, tH + 2.35, tz - 2.2, tx + 2.2, tH + 2.5, tz + 2.2, 2);
    placeProp('portable_searchlight', tx + 0.8, tz + 1.1, 0, { yOff: tH, scale: 1.0, col: false });
    searchlight.position.set(tx, tH + 1.5, tz + 1.2);
    searchlightTarget.position.set(tx, 0, tz + 18);
  } else {
    searchlight.position.set(0, 7.5, bp.yard.z0 + 4);
    searchlightTarget.position.set(0, 0, bp.yard.z1 - 4);
  }
  group.add(searchlight, searchlightTarget);
  searchlight.target = searchlightTarget;

  // Interactive Gear, Pickups & Companion Rescue Stations
  for (const g of bp.gear) {
    let mesh: THREE.Object3D | undefined;
    if (g.prop) {
      mesh = placeProp(g.prop, g.pos.x, g.pos.z, g.propYaw ?? 0, {
        scale: g.kind === 'car_alarm' ? 1.05 : 1.1,
        col: g.kind === 'car_alarm' ? true : false,
      });
    }
    const beaconHex =
      g.beaconColor ??
      (g.kind === 'radio' || g.kind === 'c4_pickup' || g.kind === 'hero_rescue'
        ? 0xd93829
        : g.kind === 'generator' || g.kind === 'alarm'
          ? 0x66b8de
          : 0xefe8d8);
    gear.push({
      id: g.id,
      kind: g.kind,
      label: g.label,
      pos: g.pos,
      y: g.y,
      used: false,
      rescueHero: g.rescueHero,
      mesh,
      beacon: addBeacon(g.pos.x, g.y + 0.75, g.pos.z, beaconHex),
    });
  }

  for (const [k, b] of batches.entries()) {
    const m = b.toMesh(batchMat[k], k !== 'fence', true);
    if (m) group.add(m);
  }

  // Framing spruce treeline around zone perimeter
  const spruceMat = makeSpruceMaterial();
  const bushMat = makeBushMaterial();
  const treeBatch = new GeoBatch();
  const bushBatch = new GeoBatch();
  for (let i = 0, count = 0; i < 420 && count < 120; i++) {
    const x = bp.bounds.x0 - 12 + rnd() * (bp.bounds.x1 - bp.bounds.x0 + 24);
    const z = bp.bounds.z0 - 12 + rnd() * (bp.bounds.z1 - bp.bounds.z0 + 24);
    if (x > bp.yard.x0 - 4 && x < bp.yard.x1 + 4 && z > bp.yard.z0 - 4 && z < bp.yard.z1 + 5) continue;
    const h = 8.5 + rnd() * 6.5;
    const w = h * 0.25;
    const rot = rnd() * Math.PI;
    for (let k = 0; k < 3; k++) {
      const a = rot + (k * Math.PI) / 3;
      const dx = Math.cos(a) * w;
      const dz = Math.sin(a) * w;
      treeBatch.quad(
        [x - dx, -0.25, z - dz],
        [x + dx, -0.25, z + dz],
        [x + dx, h, z + dz],
        [x - dx, h, z - dz],
        [-Math.sin(a), 0.3, Math.cos(a)],
        [[0, 0], [1, 0], [1, 1], [0, 1]]
      );
    }
    count++;
  }
  for (let i = 0, count = 0; i < 80 && count < 28; i++) {
    const x = bp.bounds.x0 + rnd() * (bp.bounds.x1 - bp.bounds.x0);
    const z = bp.bounds.z0 + rnd() * (bp.bounds.z1 - bp.bounds.z0);
    if (x > bp.yard.x0 - 1 && x < bp.yard.x1 + 1 && z > bp.yard.z0 - 1 && z < bp.yard.z1 + 1) continue;
    const s = 1.4 + rnd() * 0.8;
    const r = s * 0.65;
    const rot = rnd() * Math.PI;
    for (let k = 0; k < 3; k++) {
      const a = rot + (k * Math.PI) / 3;
      const dx = Math.cos(a) * r;
      const dz = Math.sin(a) * r;
      bushBatch.quad(
        [x - dx, -0.05, z - dz],
        [x + dx, -0.05, z + dz],
        [x + dx, s, z + dz],
        [x - dx, s, z - dz],
        [0, 1, 0],
        [[0, 0], [1, 0], [1, 1], [0, 1]]
      );
    }
    count++;
  }
  const tm = treeBatch.toMesh(spruceMat, false, true);
  if (tm) group.add(tm);
  const bm = bushBatch.toMesh(bushMat, false, true);
  if (bm) group.add(bm);

  return {
    zoneId: bp.zoneId,
    zoneTitle: bp.zoneTitle,
    group,
    bounds: bp.bounds,
    boxes,
    doors,
    windows,
    rooms,
    lights,
    lightObjects,
    gear,
    guardDefs: bp.guards,
    doorMeshes,
    windowMeshes,
    campfireLight,
    campfireFlames,
    searchlight,
    searchlightTarget,
    culvertEntry: bp.culvertEntry,
    culvertExit: bp.culvertExit,
    playerStart: bp.playerStart,
    playerStartYaw: bp.playerStartYaw,
    titleCamPos: bp.titleCamPos,
    titleCamLook: bp.titleCamLook,
    mapOutlineRects,
    startCompanionsEnabled: bp.startCompanionsEnabled,
    getGroundY,
    roadX,
  };
}

// =========================================================================
// 5 Distinct Handcrafted Campaign Zone Blueprints (+ Haven Road = 6 Zones!)
// =========================================================================

const ESCAPE_PEN_BP: ZoneBlueprint = {
  zoneId: 'escape_pen',
  zoneTitle: 'CONTAINMENT WING',
  seed: 101,
  bounds: { x0: -32, z0: -26, x1: 32, z1: 32 },
  yard: { x0: -22, z0: -18, x1: 22, z1: 24, label: 'LOCKDOWN YARD' },
  groundSurface: 'brown_mud_leaves_01',
  yardSurface: 'asphalt_04',
  // Cole starts trapped inside the South-West Holding Cell facing a shatterable window!
  playerStart: { x: -12.0, z: 20.6 },
  playerStartYaw: Math.PI,
  titleCamPos: [-12.0, 2.0, 22.2],
  titleCamLook: [-12.0, 1.3, 4.0],
  campfirePos: { x: 14.5, z: 10.5 },
  culvertEntry: { x: -19, z: 8 },
  culvertExit: { x: -19, z: 2 },
  startCompanionsEnabled: false,
  buildings: [
    {
      id: 'holding_cell',
      label: 'CELL BLOCK',
      x0: -17, z0: 17.2, x1: -7, z1: 23.8, h: 3.1,
      extMat: 'concrete_wall_007', intMat: 'damaged_plaster',
      lampColor: 0xffa858,
      // Climbable shatterable window on north wall right in front of Cole!
      north: [{ a: 3.9, w: 2.2, h: 2.15, sill: 0.92 }],
      south: [],
      west: [],
      east: [{ a: 2.2, w: 1.8, h: 2.1, sill: 0.92 }],
    },
    {
      id: 'gatehouse',
      label: 'EXIT GUARDHOUSE',
      x0: -8, z0: -17, x1: 8, z1: -8, h: 3.4,
      extMat: 'concrete_wall_004', intMat: 'damaged_plaster',
      lampColor: 0xffc882,
      north: [{ a: 6.2, w: 2.4, h: 2.1, sill: 0.92 }],
      south: [
        { a: 2.2, w: 2.0, h: 2.1, sill: 0.92 },
        { a: 7.2, w: 1.6, h: 2.3 },
        { a: 11.4, w: 2.0, h: 2.1, sill: 0.92 },
      ],
      west: [{ a: 3.4, w: 1.8, h: 2.1, sill: 0.92 }],
      east: [{ a: 3.4, w: 1.6, h: 2.3 }],
    },
  ],
  fences: [
    { id: 'esc_n', x0: -22, z0: -18, x1: 22, z1: -18 },
    { id: 'esc_w', x0: -22, z0: -18, x1: -22, z1: 24 },
    { id: 'esc_e', x0: 22, z0: -18, x1: 22, z1: 24 },
    { id: 'esc_s', x0: -22, z0: 24, x1: 22, z1: 24 },
    { id: 'pen_weak', x0: 8.5, z0: 2, x1: 8.5, z1: 6.5, weak: true },
  ],
  containers: [
    { x0: -3.5, z0: 6.0, x1: 2.5, z1: 8.6, mat: 'green_metal_rust' },
  ],
  barriers: [
    { x: -11.5, z: 11.4, yawDeg: 4 },
    { x: -2.0, z: 1.5, yawDeg: -8 },
    { x: 6.0, z: -2.2, yawDeg: 10 },
  ],
  props: [
    { name: 'propane_tank', x: 3.8, z: 6.2, col: false },
    { name: 'wooden_military_crate', x: -14.2, z: 13.8, yawDeg: 15, col: { w: 1.3, d: 0.9, h: 0.9, cover: true } },
    { name: 'metal_office_desk', x: 0.0, z: -13.5, col: { w: 1.8, d: 0.85, h: 0.82, cover: true } },
  ],
  extraLamps: [
    { x: -12, y: 3.2, z: 14, color: 0xffb86b, intensity: 14, range: 14, mains: true },
    { x: 8, y: 3.2, z: 4, color: 0xffb86b, intensity: 14, range: 14, mains: true },
  ],
  gear: [
    {
      id: 'stone_cache',
      kind: 'stone_pickup',
      label: 'TAKE STONES',
      pos: { x: -13.6, z: 14.5 },
      y: 0.6,
      prop: 'wooden_crate_02',
      beaconColor: 0xefe8d8,
    },
    {
      id: 'esc_gen',
      kind: 'generator',
      label: 'CUT YARD POWER',
      pos: { x: -16.5, z: 2.5 },
      y: 0.85,
      prop: 'portable_generator',
      propYaw: 90,
      beaconColor: 0x66b8de,
    },
    {
      id: 'rescue_bruce',
      kind: 'hero_rescue',
      label: 'FREE BRUCE',
      rescueHero: 'brute',
      pos: { x: 13.5, z: 4.5 },
      y: 1.0,
      prop: 'utility_box_01',
      beaconColor: 0xd93829,
    },
    {
      id: 'esc_radio',
      kind: 'radio',
      label: 'OPEN EXIT GATE',
      pos: { x: 0.0, z: -13.5 },
      y: 1.0,
      prop: 'vintage_radio_transceiver',
      beaconColor: 0xd93829,
    },
  ],
  guards: [
    { id: 'esc_1', name: 'ORDERLY 1', role: 'guard', zone: 'roadblock', route: [{ x: -10.5, z: 6.5 }, { x: -10.5, z: 12.8 }], yawRad: Math.PI },
    { id: 'esc_2', name: 'YARD SENTRY', role: 'guard', zone: 'compound', route: [{ x: 4.5, z: 11.5 }, { x: 11.5, z: 11.5 }], yawRad: -Math.PI / 2 },
    { id: 'esc_3', name: 'GATE WATCH', role: 'guard', zone: 'compound', route: [{ x: -2.0, z: -4.2 }, { x: 5.5, z: -4.2 }], yawRad: 0 },
    { id: 'esc_4', name: 'WARDEN', role: 'commander', zone: 'barracks', route: [{ x: -2.5, z: -11.5 }, { x: 3.5, z: -11.5 }], yawRad: 0 },
  ],
};

const OAKRIDGE_MILL_BP: ZoneBlueprint = {
  zoneId: 'oakridge_mill',
  zoneTitle: 'OAKRIDGE LUMBER MILL',
  seed: 303,
  bounds: { x0: -38, z0: -30, x1: 38, z1: 38 },
  yard: { x0: -28, z0: -22, x1: 28, z1: 22, label: 'TIMBER YARD' },
  groundSurface: 'brown_mud_leaves_01',
  yardSurface: 'concrete_floor_worn_001',
  playerStart: { x: 0, z: 31 },
  playerStartYaw: Math.PI,
  titleCamPos: [2.5, 2.3, 33],
  titleCamLook: [0, 1.8, -6],
  campfirePos: { x: -4.5, z: 27.5 },
  towerPos: { x: 17, z: -6, h: 4.6 },
  culvertEntry: { x: -26, z: 12 },
  culvertExit: { x: -21, z: 12 },
  startCompanionsEnabled: true,
  buildings: [
    {
      id: 'sawmill_hall',
      label: 'SAWMILL HALL',
      x0: -14, z0: -14, x1: 8, z1: 2, h: 3.8,
      extMat: 'corrugated_iron_03', intMat: 'concrete_wall_007',
      north: [
        { a: 4.0, w: 2.2, h: 2.1, sill: 0.92 },
        { a: 15.0, w: 2.2, h: 2.1, sill: 0.92 },
      ],
      south: [
        { a: 3.5, w: 2.2, h: 2.1, sill: 0.92 },
        { a: 9.8, w: 2.0, h: 2.35 },
        { a: 16.0, w: 2.2, h: 2.1, sill: 0.92 },
      ],
      west: [{ a: 6.5, w: 1.8, h: 2.35 }],
      east: [{ a: 6.5, w: 2.2, h: 2.1, sill: 0.92 }],
    },
    {
      id: 'maint_shed',
      label: 'MAINT SHED',
      x0: -25, z0: 6, x1: -17, z1: 15, h: 3.0,
      extMat: 'concrete_wall_004', intMat: 'damaged_plaster',
      north: [{ a: 3.0, w: 2.0, h: 2.1, sill: 0.92 }],
      south: [{ a: 3.0, w: 1.6, h: 2.3 }],
      west: [],
      east: [{ a: 3.2, w: 2.0, h: 2.1, sill: 0.92 }],
    },
  ],
  fences: [
    { id: 'mill_n', x0: -28, z0: -22, x1: 28, z1: -22 },
    { id: 'mill_w1', x0: -28, z0: -22, x1: -28, z1: 4 },
    { id: 'mill_weak_w', x0: -28, z0: 4, x1: -28, z1: 9, weak: true },
    { id: 'mill_w2', x0: -28, z0: 9, x1: -28, z1: 22 },
    { id: 'mill_e', x0: 28, z0: -22, x1: 28, z1: 22 },
    { id: 'mill_s1', x0: -28, z0: 22, x1: -4, z1: 22 },
    { id: 'mill_s2', x0: 4, z0: 22, x1: 28, z1: 22 },
  ],
  containers: [
    { x0: 14, z0: 7, x1: 20, z1: 9.8, mat: 'rusty_metal_02' },
    { x0: -12, z0: 11, x1: -6, z1: 13.6, mat: 'green_metal_rust' },
  ],
  barriers: [
    { x: -3.2, z: 16.2, yawDeg: 8 },
    { x: 3.8, z: 13.5, yawDeg: -10 },
    { x: 11.5, z: 1.5, yawDeg: 0 },
    { x: -4.0, z: -4.5, yawDeg: 4 },
  ],
  props: [
    { name: 'propane_tank', x: 10.5, z: 4.0, col: false },
    { name: 'wooden_military_crate', x: -1.5, z: 24.5, yawDeg: 20, col: { w: 1.4, d: 0.9, h: 0.9, cover: true } },
    { name: 'metal_office_desk', x: -3, z: -11, col: { w: 1.8, d: 0.85, h: 0.82, cover: true } },
  ],
  extraLamps: [
    { x: 0, y: 3.4, z: 16, color: 0xffc07a, intensity: 18, range: 16, mains: true },
    { x: 14, y: 3.4, z: 2, color: 0xffc07a, intensity: 16, range: 15, mains: true },
  ],
  gear: [
    { id: 'mill_car', kind: 'car_alarm', label: 'TRUCK ALARM', pos: { x: 8.5, z: 17.5 }, y: 0.9, prop: 'covered_car', propYaw: 145, beaconColor: 0xe86a24 },
    { id: 'mill_gen', kind: 'generator', label: 'CUT MILL POWER', pos: { x: -20.5, z: -8.5 }, y: 0.9, prop: 'portable_generator', beaconColor: 0x66b8de },
    { id: 'rescue_vent', kind: 'hero_rescue', label: 'FREE VENT', rescueHero: 'crawler', pos: { x: -21, z: 10.5 }, y: 0.95, prop: 'utility_box_01', beaconColor: 0xd93829 },
    { id: 'mill_ammo', kind: 'ammo', label: '+4 ROUNDS', pos: { x: 4.5, z: -10.5 }, y: 0.85, prop: 'ammo_box', beaconColor: 0xefe8d8 },
    { id: 'mill_radio', kind: 'radio', label: 'SEIZE MILL', pos: { x: -3, z: -11 }, y: 1.0, prop: 'vintage_radio_transceiver', beaconColor: 0xd93829 },
  ],
  guards: [
    { id: 'mill_1', name: 'GATE GUARD', role: 'guard', zone: 'roadblock', route: [{ x: -2.5, z: 18 }, { x: 3.0, z: 18 }], yawRad: 0 },
    { id: 'mill_2', name: 'YARD PATROL', role: 'guard', zone: 'compound', route: [{ x: 12, z: 12 }, { x: 12, z: -2 }], yawRad: Math.PI },
    { id: 'mill_3', name: 'SHED WATCH', role: 'guard', zone: 'compound', route: [{ x: -15, z: 10 }, { x: -15, z: 2 }], yawRad: 0 },
    { id: 'mill_tower', name: 'SPOTTER', role: 'tower', zone: 'compound', route: [{ x: 17, z: -6 }], y: 4.6, yawRad: -0.6 },
    { id: 'mill_heavy', name: 'MILL HEAVY', role: 'heavy', zone: 'compound', route: [{ x: -10, z: -4 }, { x: 3, z: -4 }], yawRad: 0 },
    { id: 'mill_cmd', name: 'FOREMAN', role: 'commander', zone: 'barracks', route: [{ x: -5, z: -10 }, { x: 2, z: -10 }], yawRad: 0 },
  ],
};

const STRIP_MALL_BP: ZoneBlueprint = {
  zoneId: 'strip_mall',
  zoneTitle: 'CEDAR STRIP MALL',
  seed: 404,
  bounds: { x0: -38, z0: -28, x1: 38, z1: 36 },
  yard: { x0: -28, z0: -20, x1: 28, z1: 22, label: 'PARKING LOT' },
  groundSurface: 'asphalt_04',
  yardSurface: 'asphalt_04',
  playerStart: { x: 0, z: 29 },
  playerStartYaw: Math.PI,
  titleCamPos: [-4, 2.2, 31],
  titleCamLook: [0, 1.8, -6],
  campfirePos: { x: 7.5, z: 26.5 },
  culvertEntry: { x: -25, z: 4 },
  culvertExit: { x: -25, z: -4 },
  startCompanionsEnabled: true,
  buildings: [
    {
      id: 'hardware_bay',
      label: 'HARDWARE',
      x0: -22, z0: -16, x1: -8, z1: -3, h: 3.6,
      extMat: 'painted_concrete', intMat: 'damaged_plaster',
      south: [
        { a: 1.5, w: 3.2, h: 2.25, sill: 0.85 },
        { a: 6.2, w: 1.8, h: 2.35 },
        { a: 9.2, w: 3.2, h: 2.25, sill: 0.85 },
      ],
      north: [{ a: 5.5, w: 2.2, h: 2.1, sill: 0.92 }],
      west: [{ a: 5.0, w: 2.0, h: 2.1, sill: 0.92 }],
      east: [{ a: 5.5, w: 1.8, h: 2.35 }],
    },
    {
      id: 'clinic_bay',
      label: 'CLINIC',
      x0: -7, z0: -16, x1: 7, z1: -3, h: 3.6,
      extMat: 'concrete_wall_004', intMat: 'damaged_plaster',
      south: [
        { a: 1.5, w: 3.2, h: 2.25, sill: 0.85 },
        { a: 6.2, w: 1.8, h: 2.35 },
        { a: 9.2, w: 3.2, h: 2.25, sill: 0.85 },
      ],
      north: [{ a: 5.8, w: 2.2, h: 2.1, sill: 0.92 }],
      west: [{ a: 5.5, w: 1.8, h: 2.35 }],
      east: [{ a: 5.5, w: 1.8, h: 2.35 }],
    },
    {
      id: 'pharmacy_bay',
      label: 'PHARMACY',
      x0: 8, z0: -16, x1: 22, z1: -3, h: 3.6,
      extMat: 'painted_concrete', intMat: 'damaged_plaster',
      south: [
        { a: 1.5, w: 3.2, h: 2.25, sill: 0.85 },
        { a: 6.2, w: 1.8, h: 2.35 },
        { a: 9.2, w: 3.2, h: 2.25, sill: 0.85 },
      ],
      north: [{ a: 5.5, w: 2.2, h: 2.1, sill: 0.92 }],
      west: [{ a: 5.5, w: 1.8, h: 2.35 }],
      east: [{ a: 5.0, w: 2.0, h: 2.1, sill: 0.92 }],
    },
  ],
  fences: [
    { id: 'mall_w', x0: -28, z0: -20, x1: -28, z1: 22 },
    { id: 'mall_e', x0: 28, z0: -20, x1: 28, z1: 22 },
    { id: 'mall_n', x0: -28, z0: -20, x1: 28, z1: -20 },
  ],
  containers: [],
  barriers: [
    { x: -12, z: 12, yawDeg: 0 },
    { x: 0, z: 10.5, yawDeg: 0 },
    { x: 12, z: 12, yawDeg: 0 },
    { x: -6, z: 3, yawDeg: 10 },
    { x: 7, z: 3, yawDeg: -10 },
  ],
  props: [
    { name: 'covered_car', x: -16, z: 16, yawDeg: 90, col: true },
    { name: 'covered_car', x: 16, z: 14, yawDeg: -80, col: true },
    { name: 'propane_tank', x: -2, z: 2.5, col: false },
    { name: 'metal_office_desk', x: 0, z: -12.5, col: { w: 1.8, d: 0.85, h: 0.82, cover: true } },
  ],
  extraLamps: [
    { x: -15, y: 3.6, z: 2, color: 0xffb86b, intensity: 16, range: 16, mains: true },
    { x: 0, y: 3.6, z: 2, color: 0xffb86b, intensity: 18, range: 16, mains: true },
    { x: 15, y: 3.6, z: 2, color: 0xffb86b, intensity: 16, range: 16, mains: true },
  ],
  gear: [
    { id: 'mall_car', kind: 'car_alarm', label: 'SEDAN ALARM', pos: { x: -5, z: 16.5 }, y: 0.9, prop: 'covered_car', propYaw: 18, beaconColor: 0xe86a24 },
    { id: 'mall_gen', kind: 'generator', label: 'CUT PLAZA POWER', pos: { x: -24.5, z: -10 }, y: 0.9, prop: 'portable_generator', beaconColor: 0x66b8de },
    { id: 'c4_crate', kind: 'c4_pickup', label: 'TAKE C4 KIT', pos: { x: -15, z: -10 }, y: 0.85, prop: 'wooden_military_crate', beaconColor: 0xd93829 },
    { id: 'rescue_hound', kind: 'hero_rescue', label: 'FREE HOUND', rescueHero: 'normie', pos: { x: 15, z: -11 }, y: 0.95, prop: 'utility_box_01', beaconColor: 0xd93829 },
    { id: 'mall_ammo', kind: 'ammo', label: '+4 ROUNDS', pos: { x: 11, z: -6 }, y: 0.85, prop: 'ammo_box', beaconColor: 0xefe8d8 },
    { id: 'mall_radio', kind: 'radio', label: 'SEIZE STRIP MALL', pos: { x: 0, z: -12.5 }, y: 1.0, prop: 'vintage_radio_transceiver', beaconColor: 0xd93829 },
  ],
  guards: [
    { id: 'mall_1', name: 'LOT PATROL 1', role: 'guard', zone: 'roadblock', route: [{ x: -14, z: 7 }, { x: 4, z: 7 }], yawRad: 0 },
    { id: 'mall_2', name: 'LOT PATROL 2', role: 'guard', zone: 'roadblock', route: [{ x: 14, z: 7 }, { x: 4, z: 7 }], yawRad: 0 },
    { id: 'mall_3', name: 'HARDWARE GUARD', role: 'guard', zone: 'compound', route: [{ x: -16, z: -8 }, { x: -11, z: -8 }], yawRad: 0 },
    { id: 'mall_4', name: 'PHARMACY GUARD', role: 'guard', zone: 'compound', route: [{ x: 12, z: -8 }, { x: 18, z: -8 }], yawRad: 0 },
    { id: 'mall_heavy', name: 'RIOT HEAVY', role: 'heavy', zone: 'compound', route: [{ x: -2, z: 0 }, { x: 3, z: 0 }], yawRad: 0 },
    { id: 'mall_cmd', name: 'SECTOR LEAD', role: 'commander', zone: 'barracks', route: [{ x: -2, z: -10 }, { x: 3, z: -10 }], yawRad: 0 },
  ],
};

const SUBSTATION_BP: ZoneBlueprint = {
  zoneId: 'substation',
  zoneTitle: 'PINE RIDGE SUBSTATION',
  seed: 505,
  bounds: { x0: -38, z0: -30, x1: 38, z1: 36 },
  yard: { x0: -26, z0: -22, x1: 26, z1: 20, label: 'TRANSFORMER YARD' },
  groundSurface: 'brown_mud_leaves_01',
  yardSurface: 'concrete_floor_worn_001',
  playerStart: { x: 0, z: 29 },
  playerStartYaw: Math.PI,
  titleCamPos: [3, 2.3, 31],
  titleCamLook: [0, 1.8, -6],
  campfirePos: { x: -6, z: 26 },
  towerPos: { x: 0, z: -6, h: 4.8 },
  culvertEntry: { x: -23, z: 22 },
  culvertExit: { x: -23, z: 16 },
  startCompanionsEnabled: true,
  buildings: [
    {
      id: 'control_room',
      label: 'CONTROL ROOM',
      x0: -20, z0: -18, x1: -6, z1: -7, h: 3.6,
      extMat: 'concrete_wall_007', intMat: 'damaged_plaster',
      south: [
        { a: 2.0, w: 2.2, h: 2.1, sill: 0.92 },
        { a: 6.2, w: 1.6, h: 2.3 },
        { a: 9.8, w: 2.2, h: 2.1, sill: 0.92 },
      ],
      north: [{ a: 5.5, w: 2.2, h: 2.1, sill: 0.92 }],
      east: [{ a: 4.5, w: 1.6, h: 2.3 }],
      west: [{ a: 4.2, w: 2.0, h: 2.1, sill: 0.92 }],
    },
    {
      id: 'turbine_bay',
      label: 'TURBINE BAY',
      x0: 8, z0: -16, x1: 22, z1: -4, h: 3.8,
      extMat: 'corrugated_iron_03', intMat: 'concrete_wall_004',
      south: [
        { a: 2.2, w: 2.4, h: 2.1, sill: 0.92 },
        { a: 9.2, w: 1.8, h: 2.35 },
      ],
      west: [{ a: 4.8, w: 2.2, h: 2.1, sill: 0.92 }],
      north: [],
      east: [],
    },
  ],
  fences: [
    { id: 'sub_n', x0: -26, z0: -22, x1: 26, z1: -22 },
    { id: 'sub_w1', x0: -26, z0: -22, x1: -26, z1: 2 },
    { id: 'sub_weak_w', x0: -26, z0: 2, x1: -26, z1: 7, weak: true },
    { id: 'sub_w2', x0: -26, z0: 7, x1: -26, z1: 20 },
    { id: 'sub_e1', x0: 26, z0: -22, x1: 26, z1: 4 },
    { id: 'sub_weak_e', x0: 26, z0: 4, x1: 26, z1: 9, weak: true },
    { id: 'sub_e2', x0: 26, z0: 9, x1: 26, z1: 20 },
    { id: 'sub_s1', x0: -26, z0: 20, x1: -3.5, z1: 20 },
    { id: 'sub_s2', x0: 3.5, z0: 20, x1: 26, z1: 20 },
  ],
  containers: [
    { x0: -16, z0: 5, x1: -10, z1: 8, mat: 'rusty_metal_02' },
    { x0: 10, z0: 6, x1: 16, z1: 9, mat: 'green_metal_rust' },
  ],
  barriers: [
    { x: -3.2, z: 14, yawDeg: 5 },
    { x: 3.2, z: 14, yawDeg: -5 },
    { x: -7, z: 0, yawDeg: 14 },
    { x: 6, z: 1, yawDeg: -14 },
  ],
  props: [
    { name: 'propane_tank', x: 11, z: 4, col: false },
    { name: 'propane_tank', x: -11, z: 4, col: false },
    { name: 'metal_office_desk', x: -13, z: -14.5, col: { w: 1.8, d: 0.85, h: 0.82, cover: true } },
  ],
  extraLamps: [
    { x: -12, y: 3.6, z: 12, color: 0xa0d8ff, intensity: 18, range: 16, mains: true },
    { x: 12, y: 3.6, z: 12, color: 0xa0d8ff, intensity: 18, range: 16, mains: true },
    { x: 0, y: 3.6, z: 3, color: 0xffb86b, intensity: 16, range: 15, mains: true },
  ],
  gear: [
    { id: 'sub_gen', kind: 'generator', label: 'KILL TRANSFORMER', pos: { x: 15, z: -10 }, y: 0.9, prop: 'portable_generator', beaconColor: 0x66b8de },
    { id: 'sub_alarm', kind: 'alarm', label: 'MUTE GRID ALARM', pos: { x: -4, z: 12 }, y: 1.0, prop: 'utility_box_01', beaconColor: 0x66b8de },
    { id: 'rescue_fuse', kind: 'hero_rescue', label: 'FREE FUSE', rescueHero: 'kamikaze', pos: { x: -20.5, z: 10 }, y: 0.95, prop: 'utility_box_01', beaconColor: 0xd93829 },
    { id: 'sub_rifle', kind: 'rifle_pickup', label: 'TAKE 7.62 RIFLE', pos: { x: -9, z: -14 }, y: 0.85, prop: 'bolt_action_rifle_7_62', beaconColor: 0xefe8d8 },
    { id: 'sub_radio', kind: 'radio', label: 'SEIZE SUBSTATION', pos: { x: -13, z: -14.5 }, y: 1.0, prop: 'vintage_radio_transceiver', beaconColor: 0xd93829 },
  ],
  guards: [
    { id: 'sub_1', name: 'GATE GUARD W', role: 'guard', zone: 'roadblock', route: [{ x: -4, z: 17 }, { x: -10, z: 17 }], yawRad: 0 },
    { id: 'sub_2', name: 'GATE GUARD E', role: 'guard', zone: 'roadblock', route: [{ x: 4, z: 17 }, { x: 10, z: 17 }], yawRad: 0 },
    { id: 'sub_tower', name: 'GRID SPOTTER', role: 'tower', zone: 'compound', route: [{ x: 0, z: -6 }], y: 4.8, yawRad: 0 },
    { id: 'sub_h1', name: 'GRID HEAVY W', role: 'heavy', zone: 'compound', route: [{ x: -10, z: 1 }, { x: -10, z: -4 }], yawRad: 0 },
    { id: 'sub_h2', name: 'GRID HEAVY E', role: 'heavy', zone: 'compound', route: [{ x: 12, z: 1 }, { x: 12, z: -9 }], yawRad: Math.PI },
    { id: 'sub_cmd', name: 'CHIEF ENGINEER', role: 'commander', zone: 'barracks', route: [{ x: -15, z: -11 }, { x: -9, z: -11 }], yawRad: 0 },
  ],
};

const CIVIC_HQ_BP: ZoneBlueprint = {
  zoneId: 'civic_hq',
  zoneTitle: 'CIVIC QUARANTINE HQ',
  seed: 606,
  bounds: { x0: -42, z0: -34, x1: 42, z1: 40 },
  yard: { x0: -32, z0: -26, x1: 32, z1: 24, label: 'CIVIC PLAZA' },
  groundSurface: 'brown_mud_leaves_01',
  yardSurface: 'asphalt_04',
  playerStart: { x: 0, z: 33 },
  playerStartYaw: Math.PI,
  titleCamPos: [-4, 2.4, 35],
  titleCamLook: [0, 2.2, -10],
  campfirePos: { x: 6.5, z: 30 },
  towerPos: { x: 0, z: 2, h: 5.0 },
  culvertEntry: { x: -29, z: 16 },
  culvertExit: { x: -24, z: 16 },
  startCompanionsEnabled: true,
  buildings: [
    {
      id: 'hq_west_wing',
      label: 'WEST BARRACKS',
      x0: -28, z0: -6, x1: -16, z1: 10, h: 3.6,
      extMat: 'concrete_wall_007', intMat: 'damaged_plaster',
      east: [
        { a: 2.5, w: 2.2, h: 2.1, sill: 0.92 },
        { a: 7.2, w: 1.8, h: 2.35 },
        { a: 11.5, w: 2.2, h: 2.1, sill: 0.92 },
      ],
      south: [{ a: 4.5, w: 2.2, h: 2.1, sill: 0.92 }],
      north: [{ a: 4.5, w: 1.8, h: 2.35 }],
      west: [],
    },
    {
      id: 'hq_east_wing',
      label: 'EAST ARMORY',
      x0: 16, z0: -6, x1: 28, z1: 10, h: 3.6,
      extMat: 'concrete_wall_007', intMat: 'damaged_plaster',
      west: [
        { a: 2.5, w: 2.2, h: 2.1, sill: 0.92 },
        { a: 7.2, w: 1.8, h: 2.35 },
        { a: 11.5, w: 2.2, h: 2.1, sill: 0.92 },
      ],
      south: [{ a: 4.5, w: 2.2, h: 2.1, sill: 0.92 }],
      north: [{ a: 4.5, w: 1.8, h: 2.35 }],
      east: [],
    },
    {
      id: 'hq_command',
      label: 'COMMAND DECK',
      x0: -14, z0: -24, x1: 14, z1: -12, h: 4.0,
      extMat: 'concrete_wall_004', intMat: 'damaged_plaster',
      south: [
        { a: 3.2, w: 2.4, h: 2.15, sill: 0.92 },
        { a: 12.6, w: 2.8, h: 2.4 },
        { a: 22.0, w: 2.4, h: 2.15, sill: 0.92 },
      ],
      west: [{ a: 4.6, w: 2.2, h: 2.15, sill: 0.92 }],
      east: [{ a: 4.6, w: 2.2, h: 2.15, sill: 0.92 }],
      north: [],
    },
  ],
  fences: [
    { id: 'hq_n', x0: -32, z0: -26, x1: 32, z1: -26 },
    { id: 'hq_w1', x0: -32, z0: -26, x1: -32, z1: 12 },
    { id: 'hq_weak_w', x0: -32, z0: 12, x1: -32, z1: 17, weak: true },
    { id: 'hq_w2', x0: -32, z0: 17, x1: -32, z1: 24 },
    { id: 'hq_e1', x0: 32, z0: -26, x1: 32, z1: 12 },
    { id: 'hq_weak_e', x0: 32, z0: 12, x1: 32, z1: 17, weak: true },
    { id: 'hq_e2', x0: 32, z0: 17, x1: 32, z1: 24 },
    { id: 'hq_s1', x0: -32, z0: 24, x1: -4.2, z1: 24 },
    { id: 'hq_s2', x0: 4.2, z0: 24, x1: 32, z1: 24 },
  ],
  containers: [],
  barriers: [
    { x: -5.5, z: 17.5, yawDeg: 8 },
    { x: 5.5, z: 17.5, yawDeg: -8 },
    { x: -9.5, z: 6.5, yawDeg: 18 },
    { x: 9.5, z: 6.5, yawDeg: -18 },
    { x: -6.5, z: -6.5, yawDeg: 0 },
    { x: 6.5, z: -6.5, yawDeg: 0 },
  ],
  props: [
    { name: 'propane_tank', x: -8, z: -7.5, col: false },
    { name: 'propane_tank', x: 8, z: -7.5, col: false },
    { name: 'metal_office_desk', x: 0, z: -20.5, col: { w: 2.0, d: 0.9, h: 0.85, cover: true } },
    { name: 'classic_laptop', x: -0.4, z: -20.5, yOff: 0.82, col: false },
  ],
  extraLamps: [
    { x: -12, y: 3.6, z: 16, color: 0xffb86b, intensity: 18, range: 16, mains: true },
    { x: 12, y: 3.6, z: 16, color: 0xffb86b, intensity: 18, range: 16, mains: true },
    { x: 0, y: 3.8, z: -10, color: 0xff9a62, intensity: 22, range: 18, mains: true },
  ],
  gear: [
    { id: 'hq_gen', kind: 'generator', label: 'CUT HQ POWER', pos: { x: -22, z: -14 }, y: 0.9, prop: 'portable_generator', beaconColor: 0x66b8de },
    { id: 'hq_alarm', kind: 'alarm', label: 'MUTE HQ SIREN', pos: { x: 22, z: -14 }, y: 1.0, prop: 'utility_box_01', beaconColor: 0x66b8de },
    { id: 'hq_ammo_w', kind: 'ammo', label: '+5 ROUNDS', pos: { x: -22, z: 2 }, y: 0.85, prop: 'ammo_box', beaconColor: 0xefe8d8 },
    { id: 'hq_ammo_e', kind: 'ammo', label: '+5 ROUNDS', pos: { x: 22, z: 2 }, y: 0.85, prop: 'ammo_box', beaconColor: 0xefe8d8 },
    { id: 'hq_radio', kind: 'radio', label: 'LIBERATE HAVEN', pos: { x: 0, z: -20.5 }, y: 1.0, prop: 'vintage_radio_transceiver', beaconColor: 0xd93829 },
  ],
  guards: [
    { id: 'hq_1', name: 'PLAZA GUARD W', role: 'guard', zone: 'roadblock', route: [{ x: -8, z: 15 }, { x: -2, z: 15 }], yawRad: 0 },
    { id: 'hq_2', name: 'PLAZA GUARD E', role: 'guard', zone: 'roadblock', route: [{ x: 8, z: 15 }, { x: 2, z: 15 }], yawRad: 0 },
    { id: 'hq_tower', name: 'HQ OVERWATCH', role: 'tower', zone: 'compound', route: [{ x: 0, z: 2 }], y: 5.0, yawRad: 0 },
    { id: 'hq_w', name: 'BARRACKS PATROL', role: 'guard', zone: 'compound', route: [{ x: -21, z: 6 }, { x: -21, z: -2 }], yawRad: Math.PI / 2 },
    { id: 'hq_e', name: 'ARMORY PATROL', role: 'guard', zone: 'compound', route: [{ x: 21, z: 6 }, { x: 21, z: -2 }], yawRad: -Math.PI / 2 },
    { id: 'hq_h1', name: 'VANGUARD W', role: 'heavy', zone: 'compound', route: [{ x: -9, z: -4 }, { x: -2, z: -8 }], yawRad: 0 },
    { id: 'hq_h2', name: 'VANGUARD E', role: 'heavy', zone: 'compound', route: [{ x: 9, z: -4 }, { x: 2, z: -8 }], yawRad: 0 },
    { id: 'hq_vance', name: 'CMDR. VANCE', role: 'commander', zone: 'barracks', route: [{ x: -5, z: -17 }, { x: 5, z: -17 }], yawRad: 0 },
  ],
};

export function buildCampaignZone(zoneId: CampaignZoneId, assets: AssetLoader): ValleyData {
  switch (zoneId) {
    case 'escape_pen':
      return buildFromBlueprint(ESCAPE_PEN_BP, assets);
    case 'haven_road':
      return buildHavenValley(assets);
    case 'oakridge_mill':
      return buildFromBlueprint(OAKRIDGE_MILL_BP, assets);
    case 'strip_mall':
      return buildFromBlueprint(STRIP_MALL_BP, assets);
    case 'substation':
      return buildFromBlueprint(SUBSTATION_BP, assets);
    case 'civic_hq':
      return buildFromBlueprint(CIVIC_HQ_BP, assets);
  }
}
